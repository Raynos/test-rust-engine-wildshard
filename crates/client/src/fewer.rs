//! No more triangles than a picture can show. How far off a shape gives way to its coarser form goes by what
//! would look wrong nearer, in metres. That says nothing of how many triangles it takes: a railing of 3,800 of them
//! stood 25 pixels high and gave way only where nobody saw it any more. So a copied shape also gives way as soon as it has
//! more than so many triangles for each pixel of the disc round it.
//!
//! It is worked out from a zone's tables when the zone opens. The file and its tables stay as they are.

use format::lod::K_OVER_LIMIT;
use format::types::{Group, group_flags, model_kind};
use format::{NEVER, read::Tables};
use stream::costs::{Clump, GroupCost, Rise, STEPS};
use stream::meta::BAND;

/// Pixels that a coarser form may be wrong by where it takes over, on the large canvas: what an error in
/// metres means in `lod::K_OVER_LIMIT`.
const WRONG: f32 = 1.7;

/// What a copy of a model costs less from one step of `Costs` on, up to another: clusters and triangles.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Less {
    model: u16,
    steps: [u8; 2],
    by: [f32; 2],
}

/// By group number: what is left of its error, 1 for most. Nothing if no group gives way sooner. `dense`: triangles for each
/// pixel, or 0 for as many as there are. And what that saves, by model.
pub fn fewer(t: &Tables, dense: f32) -> (Vec<f32>, Vec<Less>) {
    if dense <= 0.0 {
        return Default::default();
    }
    let groups: Vec<&Group> = t.groups.iter().collect();
    let same = |g: &Group, list: &[u32]| -> Vec<u32> {
        let own = |k: &u32| groups.get(*k as usize).is_some_and(|k| k.model == g.model);
        list.iter().copied().filter(own).collect()
    };
    let left = sooner(&groups, dense, |g| [same(g, t.parents(g)), same(g, t.children(g))]);
    if left.iter().all(|&l| l == 1.0) {
        return Default::default();
    }
    let of = |g: &Group| [f32::from(g.cluster_count), g.triangle_count as f32];
    let mut less = Vec::new();
    for (g, &left) in groups.iter().zip(&left).filter(|(_, l)| **l < 1.0) {
        let steps = [left, 1.0].map(|l| step(g.error * l + g.sphere[3] / K_OVER_LIMIT));
        if steps[0] == steps[1] {
            continue;
        }
        // Its coarser form comes for it. Where that is made of several groups, each has its share.
        let mut by = of(g);
        for up in same(g, t.parents(g)).iter().filter_map(|&u| groups.get(u as usize)) {
            let all: f32 = same(up, t.children(up)).iter().map(|&k| groups[k as usize].triangle_count as f32).sum();
            let share = g.triangle_count as f32 / all.max(1.0);
            by = std::array::from_fn(|k| by[k] - of(up)[k] * share);
        }
        less.push(Less { model: g.model, steps, by });
    }
    less.sort_by_key(|l| l.model);
    (left, less)
}

/// The last forms of many crowns are boxes. On a lean computer the shaders never draw those of a tree over 37 dots, `ws_no_box`, but only if the
/// form before them is in the store. The streamer goes by errors, and of a crown that stands there once it let go of that form at 400 m, while
/// it still was 180 dots wide: a giant tree ended in blocks. A ball of radius 1 is 37 dots wide 105 m away, and a lean computer sees
/// a metre of error from about 250 m: so this is the error, for each metre of the radius, with which that form stays.
const CROWN_STAYS: f32 = 105.0 / 250.0;
/// As `BOX_ERROR` in the shaders: a last form that is off by less, for each metre across, is no box.
const BOX_ERROR: f32 = 0.045;
/// Metres: only a batch whose ball has this radius or more stays for its boxes. That is what stands in the sky far off, the boughs of a giant tree.
const LARGE_BATCH: f32 = 25.0;

/// By group number: what the streamer hears of its error, as a share of what the file says. As `left`, but of trees the last form without boxes and
/// those after it stay longer, and large batches that the land would show as boxes. What the card goes by is `left` alone. `errors`: the streamer's, for the largest copy.
pub fn told(t: &Tables, errors: &[f32], left: &[f32]) -> Vec<f32> {
    let groups: Vec<&Group> = t.groups.iter().collect();
    let mut of_model = vec![Vec::new(); t.models.len()];
    for (i, g) in groups.iter().enumerate().filter(|(_, g)| g.model != 0 && g.flags & group_flags::BATCH == 0) {
        of_model[usize::from(g.model)].push(i);
    }
    let mut out = left.to_vec();
    out.resize(groups.len(), 1.0);
    for (m, own) in t.models.iter().zip(&of_model).filter(|(m, _)| m.kind == model_kind::TREE) {
        let forms: Vec<_> = own.iter().map(|&i| [groups[i].error * out[i], errors[i] * out[i]]).collect();
        for (&i, more) in own.iter().zip(stays(&forms, m.sphere[3])) {
            out[i] *= more;
        }
    }
    // Where a batch is closed the land shows its copies, each in its last form, and no form of theirs helps.
    for (i, g) in groups.iter().enumerate().filter(|(_, g)| g.flags & (group_flags::BATCH | group_flags::FADES) == group_flags::BATCH) {
        let above = t.parents(g).iter().filter_map(|&p| groups.get(p as usize)).map(|p| p.error).fold(NEVER, f32::min);
        out[i] *= opens(g.error, errors[i] * out[i], above, g.sphere[3]);
    }
    out
}

/// How many times its error a batch is told with: `error` in the file, `streamed` in the streamer. `above`: the least error of the land it hangs from.
fn opens(error: f32, streamed: f32, above: f32, radius: f32) -> f32 {
    if error == NEVER || !streamed.is_finite() || radius < LARGE_BATCH || error < BOX_ERROR * 2.0 * radius {
        return 1.0;
    }
    ((CROWN_STAYS * radius).min(above * BAND) / streamed).max(1.0)
}

/// How many times its error each form of a crown is told with. `forms`: the errors of its groups, in the file and in the streamer.
fn stays(forms: &[[f32; 2]], radius: f32) -> Vec<f32> {
    let below = |most: f32| forms.iter().map(|f| f[0]).filter(|&e| e != NEVER && e <= most).fold(0.0, f32::max);
    let last = below(f32::MAX);
    let none = vec![1.0; forms.len()];
    if last < BOX_ERROR * 2.0 * radius {
        return none;
    }
    // As the shaders find it: a step's error is at most half of the one before it.
    let whole = match below(0.55 * last) {
        0.0 => last,
        e => e,
    };
    let Some(size) = forms.iter().find(|f| f[0] == whole).map(|f| f[1] / f[0]).filter(|s| s.is_finite()) else { return none };
    let least = CROWN_STAYS * radius * size;
    let more = |&[error, streamed]: &[f32; 2]| {
        let wants = match error {
            // Coarser ones come first, so they have to reach further.
            NEVER => 2.0 * least * 1.01 / BAND,
            e if e > 1.1 * whole => 2.0 * least,
            // Groups of one step differ a little.
            e if e > 0.9 * whole => least,
            _ => return 1.0,
        };
        (wants / streamed).max(1.0)
    };
    forms.iter().map(more).collect()
}

/// The step of `Costs` from which an error is allowed.
fn step(error: f32) -> u8 {
    ((error.max(1.0e-9).log2() + 14.0) * 2.0).clamp(0.0, STEPS as f32).ceil() as u8
}

/// `costs`: as `Costs::to_words` has them. The models that cost less get curves of their own at the end. Without this the streamer
/// would take the detail down for triangles that nobody draws.
pub fn cheaper(mut costs: Vec<u32>, less: &[Less]) -> Vec<u32> {
    let &[groups, clumps, curves, rises, ..] = &costs[..] else { return costs };
    let first = 4 + (groups as usize * size_of::<GroupCost>() + clumps as usize * size_of::<Clump>()) / 4;
    let from = first + curves as usize;
    const RISE: usize = size_of::<Rise>() / 4;
    if costs.len() != from + rises as usize * RISE {
        return costs;
    }
    for of_one in less.chunk_by(|a, b| a.model == b.model) {
        let at = first + usize::from(of_one[0].model);
        if at >= from {
            break;
        }
        let mut curve = [[0.0f32; 2]; STEPS];
        let old: &[Rise] = bytemuck::cast_slice(&costs[from..]);
        for r in &old[costs[at] as usize..] {
            curve[usize::from(r.from)..].fill(r.costs);
            if r.last == 1 {
                break;
            }
        }
        for l in of_one {
            for c in &mut curve[usize::from(l.steps[0])..usize::from(l.steps[1])] {
                *c = std::array::from_fn(|k| (c[k] - l.by[k]).max(0.0));
            }
        }
        costs[at] = ((costs.len() - from) / RISE) as u32;
        let rises = (0..STEPS).filter(|&k| k == 0 || curve[k] != curve[k - 1]);
        for k in rises {
            let last = u16::from(curve[k..].iter().all(|c| *c == curve[k]));
            let rise = Rise { from: k as u16, last, costs: curve[k] };
            costs.extend_from_slice(bytemuck::cast_slice(&[rise]));
        }
    }
    costs[3] = ((costs.len() - from) / RISE) as u32;
    costs
}

/// `around`: the coarser and the finer groups of the same shape.
fn sooner(groups: &[&Group], dense: f32, around: impl Fn(&Group) -> [Vec<u32>; 2]) -> Vec<f32> {
    let mut errors: Vec<f32> = groups.iter().map(|g| g.error).collect();
    // Coarser groups come first in a file, so from the end on all that is finer is done.
    for (i, g) in groups.iter().enumerate().rev() {
        // The zone's own land has its borders to keep, and copies are places and no shapes.
        if g.model == 0 || g.flags & group_flags::BATCH != 0 || g.error == NEVER || g.triangle_count == 0 {
            continue;
        }
        let [coarser, finer] = around(g);
        // It would be gone, and nothing in its place.
        if coarser.is_empty() {
            continue;
        }
        let enough = WRONG * g.sphere[3] * (std::f32::consts::PI * dense / g.triangle_count as f32).sqrt();
        // The cut needs twice the error of all that is finer.
        let least = finer.iter().map(|&k| 2.0 * errors[k as usize]).fold(0.0, f32::max);
        errors[i] = g.error.min(enough.max(least));
    }
    groups.iter().zip(errors).map(|(g, e)| if e < g.error { e / g.error } else { 1.0 }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn group(error: f32, triangle_count: u32, model: u16) -> Group {
        Group { sphere: [0.0, 0.0, 0.0, 1.0], error, triangle_count, model, ..bytemuck::Zeroable::zeroed() }
    }

    #[test]
    fn a_crown_keeps_the_form_before_its_boxes() {
        // A bough of the giant tree in the high wood: 8 triangles, 12 boxes, and leaves. Its copy is twice as large as its shape.
        let forms = [[NEVER, 8.08], [3.0, 6.0], [1.5, 3.0], [1.48, 2.96], [0.7, 1.4]];
        let told: Vec<f32> = stays(&forms, 20.0).iter().zip(&forms).map(|(more, f)| more * f[1]).collect();
        // 37 dots are 105 m for each metre of its radius, which is 40 m.
        assert!((told[2] * 250.0 - 105.0 * 40.0).abs() < 1.0 && (told[3] - told[2]).abs() < 1.0e-3, "{told:?}");
        assert!(told[1] * BAND >= told[2] && told[0] * BAND >= told[1], "each coarser one is there before: {told:?}");
        assert_eq!(told[4], 1.4, "what is finer goes as it did");
        // Wood, whose last form is as good as the one before, and a crown that has no other form.
        assert_eq!(stays(&[[NEVER, 2.0], [0.4, 0.4], [0.05, 0.05]], 6.0), [1.0; 3]);
        assert_eq!(stays(&[[NEVER, 2.0]], 6.0), [1.0]);
        // Nothing before the boxes: then the first of them stays.
        let one = stays(&[[NEVER, 4.0], [3.0, 3.0]], 20.0);
        assert!((one[1] * 3.0 - 8.4).abs() < 1.0e-3, "{one:?}");
        // One that stays long enough by itself isn't cut.
        assert_eq!(stays(&[[NEVER, 90.0], [40.0, 40.0], [20.0, 20.0]], 20.0), [1.0; 3]);
    }

    #[test]
    fn a_batch_that_would_be_boxes_opens_as_far_off_as_its_crowns_stay() {
        // A bough of a giant tree, 1,560 m away and 118 dots wide. At a third of the land's detail 4.58 m reach 1,445 m.
        let more = opens(4.58, 4.58, 18.18, 47.4);
        assert!((4.58 * more - 18.18 * BAND).abs() < 1.0e-3, "never further than its land: {more}");
        assert!((opens(4.58, 4.58, NEVER, 47.4) * 4.58 - CROWN_STAYS * 47.4).abs() < 1.0e-3);
        // A wood whose joined form is good, small things, one without a joined form, and one that already reaches further.
        assert_eq!(opens(3.8, 3.8, 8.0, 287.0), 1.0);
        assert_eq!(opens(1.45, 1.45, 8.0, 7.1), 1.0);
        assert_eq!(opens(NEVER, f32::INFINITY, NEVER, 47.4), 1.0);
        assert_eq!(opens(30.0, 30.0, 90.0, 50.0), 1.0);
    }

    #[test]
    fn a_dense_shape_gives_way_sooner_and_never_to_nothing() {
        // The coarsest, two steps of the same shape, a shape without a coarser form, and the zone's own land.
        let all = [group(NEVER, 54, 1), group(0.25, 400, 1), group(0.12, 4_000, 1), group(0.17, 4_000, 2), group(0.2, 9_000, 0)];
        let list: Vec<&Group> = all.iter().collect();
        let around = |g: &Group| match (g.model, g.triangle_count) {
            (1, 54) => [vec![], vec![1]],
            (1, 400) => [vec![0], vec![2]],
            (1, _) => [vec![1], vec![]],
            _ => [vec![], vec![]],
        };
        let left = sooner(&list, 0.5, around);
        assert_eq!([left[0], left[3], left[4]], [1.0; 3], "nothing takes their place");
        let [far, near] = [1, 2].map(|i| left[i] * all[i].error);
        assert!((near - 1.7 * (0.5 * std::f32::consts::PI / 4_000.0).sqrt()).abs() < 1.0e-4, "{near}");
        assert!(far >= 2.0 * near * 0.9999 && far < 0.25, "{far} and {near}");
        assert!(sooner(&list, 1.0e6, around).iter().all(|&l| l == 1.0));
    }

    #[test]
    fn what_gives_way_sooner_costs_less_in_between() {
        // Two models: 4,000 triangles up to step 20, then 54. The second one is left alone.
        let curve: stream::costs::Curve = std::array::from_fn(|k| if k < 20 { [40.0, 4_000.0] } else { [1.0, 54.0] });
        let costs = stream::Costs { curves: stream::costs::Curves::of(&[curve, curve]), ..Default::default() };
        let less = [Less { model: 1, steps: [12, 20], by: [39.0, 3_946.0] }];
        let new = stream::Costs::from_words(&cheaper(costs.to_words(), &less)).expect("whole");
        let at = |model, k: usize| stream::costs::cost(new.curves.get(model), (k as f32 + 0.01) / 2.0 - 14.0)[1];
        assert_eq!([at(0, 13), at(1, 5), at(1, 13), at(1, 19), at(1, 25)], [4_000.0, 4_000.0, 54.0, 54.0, 54.0]);
        assert_eq!(cheaper(costs.to_words(), &[]), costs.to_words());
    }
}
