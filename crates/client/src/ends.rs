//! In a zone with far too many shapes the small and near ones end sooner. How far off a copy goes for good is the author's
//! number, made for a store that holds all of them. In a dense city their last steps alone fill a lean computer's store:
//! 10,000 pages where 9,760 fit, and then streets are missing. Most of them are fronts, stalls and goods before a wall that is there at
//! every distance, with all of that painted on it.
//!
//! It is worked out where a page of copies is unpacked, and in the costs, by which the streamer asks. Both have to say the same. The file
//! and its tables stay as they are.

use bytemuck::{cast_slice, cast_slice_mut};
use format::read::Tables;
use format::types::{InstanceRun, PageHeader, page_kind};
use format::{NEVER, PAGE_SIZE};
use stream::costs::{Clump, GroupCost};

/// Pages that the last steps of all a zone's shapes take. With fewer of them everything stands as far off as it says.
const CROWDED: u32 = 12_000;
/// Metres: what stays longer than this makes the outline, and nothing else stands for it.
const OUTLINE: f32 = 300.0;
/// Metres: a shape with so large a ball fills a good part of the picture as far off as it goes. In a city those are the bridges, streets and
/// steel towers, a third of which has no wall behind it. So they stay as well.
const LARGE: f32 = 42.0;
/// Metres from a shape's rim: nothing begins to thin out nearer than this because of its zone, so stairs and walls close by stay.
const AT_HAND: f32 = 60.0;

/// How much is left of the distances in this zone. `wanted`: `Params::ends`.
pub fn share(t: &Tables, wanted: f32) -> f32 {
    let last: u32 = t.groups.iter().filter(|g| g.model != 0 && g.error == NEVER).map(|g| u32::from(g.page_count)).sum();
    if last > CROWDED { wanted } else { 1.0 }
}

/// Where copies begin to thin out and where the last is gone, for a shape with so large a ball. What counts is how far off its rim is, so
/// what is large stays longer.
fn sooner([from, gone]: [f32; 2], ball: f32, share: f32) -> [f32; 2] {
    if gone <= AT_HAND || gone >= OUTLINE || ball >= LARGE {
        return [from, gone];
    }
    let rim = ball.min(0.8 * gone);
    let begins = if from > 0.0 { from } else { gone };
    let left = ((rim + (gone - rim) * share) / gone).max((rim + AT_HAND) / begins).min(1.0);
    [from * left, gone * left]
}

/// In a page of copies as the card gets it. `balls`: round each model.
pub fn in_page(page: &mut [u32], balls: &[[f32; 4]], share: f32) {
    let head: PageHeader = cast_slice(&page[..size_of::<PageHeader>() / 4])[0];
    if share >= 1.0 || head.kind != page_kind::INSTANCES {
        return;
    }
    let at = head.cluster_offset as usize / 4;
    let runs = &mut page[at..at + head.cluster_count as usize * (size_of::<InstanceRun>() / 4)];
    for run in cast_slice_mut::<u32, InstanceRun>(runs) {
        let ball = balls.get(usize::from(run.model)).map_or(0.0, |b| b[3]);
        [run.thin_from, run.gone_at] = sooner([run.thin_from, run.gone_at], ball, share);
    }
}

/// The same in the costs, as `Costs::to_words` has them.
pub fn in_costs(costs: &mut [u32], balls: &[[f32; 4]], share: f32) {
    let &[groups, clumps, ..] = &*costs else { return };
    let at = 4 + groups as usize * (size_of::<GroupCost>() / 4);
    let Some(words) = costs.get_mut(at..at + clumps as usize * (size_of::<Clump>() / 4)).filter(|_| share < 1.0) else { return };
    for c in cast_slice_mut::<u32, Clump>(words) {
        let ball = balls.get(c.curve as usize).map_or(0.0, |b| b[3]);
        [c.thin_from, c.gone_at] = sooner([c.thin_from, c.gone_at], ball, share);
    }
}

const _: () = assert!(size_of::<PageHeader>() < PAGE_SIZE);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_is_near_ends_sooner_and_the_outline_stays() {
        assert_eq!(sooner([160.0, 200.0], 0.0, 0.5), [80.0, 100.0]);
        assert_eq!(sooner([160.0, 200.0], 30.0, 0.5), [92.0, 115.0], "a front stays longer than a crate");
        assert_eq!(sooner([160.0, 200.0], 60.0, 0.5), [160.0, 200.0], "a bridge stays");
        assert_eq!(sooner([30.0, 38.0], 1.0, 0.5), [30.0, 38.0], "at hand all is as it was");
        assert_eq!(sooner([80.0, 100.0], 0.0, 0.4), [60.0, 75.0], "within 60 m of its rim nothing begins to go");
        assert_eq!(sooner([60.0, 90.0], 10.0, 0.4), [60.0, 90.0]);
        assert_eq!(sooner([700.0, 900.0], 60.0, 0.5), [700.0, 900.0]);
        assert_eq!(sooner([95.0, 0.0], 5.0, 0.5), [95.0, 0.0], "what stands in from afar begins where it did");
        assert_eq!(sooner([160.0, 200.0], 20.0, 1.0), [160.0, 200.0]);
    }

    #[test]
    fn the_streamer_hears_of_the_same_ends() {
        let clump = Clump { curve: 1, thin_from: 160.0, gone_at: 200.0, ..Clump::default() };
        let mut costs = vec![1, 1, 0, 0];
        costs.extend_from_slice(cast_slice(&[GroupCost::default()]));
        costs.extend_from_slice(cast_slice(&[clump]));
        let balls = [[0.0; 4], [0.0, 0.0, 0.0, 30.0]];
        let was = costs.clone();
        in_costs(&mut costs, &balls, 1.0);
        assert_eq!(costs, was);
        in_costs(&mut costs, &balls, 0.5);
        let at = costs.len() - size_of::<Clump>() / 4;
        let now: Clump = cast_slice(&costs[at..])[0];
        assert_eq!([now.thin_from, now.gone_at], [92.0, 115.0]);

        let mut page = vec![0u32; PAGE_SIZE / 4];
        let head = PageHeader { kind: page_kind::INSTANCES, cluster_count: 1, cluster_offset: 64, ..bytemuck::Zeroable::zeroed() };
        page[..size_of::<PageHeader>() / 4].copy_from_slice(cast_slice(&[head]));
        let run = InstanceRun { model: 1, thin_from: 160.0, gone_at: 200.0, ..bytemuck::Zeroable::zeroed() };
        page[16..20].copy_from_slice(cast_slice(&[run]));
        in_page(&mut page, &balls, 0.5);
        let now: InstanceRun = cast_slice(&page[16..20])[0];
        assert_eq!([now.thin_from, now.gone_at], [92.0, 115.0]);
    }
}
