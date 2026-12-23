//! Which copies of models change at once, from one picture to the next. For each copy it works out
//! what `cut_copies.wgsl` makes of it, with the brain's own weights and a zone's own file, and how
//! many pixels that is away from the picture before. crates/gpu/tests/parting.rs holds the shader
//! against the same rules.

use super::page::{Eye, MOVE, PageFile, in_view, planes};
use crate::brain::{Brain, COPIES, FIXED, ON, Softness, USED, whole_near};
use crate::costs::{Costs, carry};
use crate::pos::{V3, dot, len};
use format::NEVER;
use std::collections::{HashMap, HashSet};

/// How much of a copy stands that has nothing to replace it far away. `far`: metres to its place,
/// `rank`: its place in the order in which they leave, `batch`: the weight of its batch.
/// `whole`: each grows over all of the batch's slide, and not over a tenth of it.
pub fn grown(far: f32, [thin_from, gone_at]: [f32; 2], rank: f32, batch: f32, whole: bool) -> f32 {
    let share = (gone_at - far) / (gone_at - thin_from).max(1.0e-3);
    let own = |share: f32| ((share * 1.1 - rank) * 10.0).clamp(0.0, 1.0);
    if whole {
        own(share).min(batch)
    } else {
        own(share.min(batch))
    }
}

/// `ws_reach`.
fn reach_of(full: f32, soft: &Softness) -> f32 {
    let far = full * soft.all * (-soft.far.min(0.5 * (full / soft.start).max(1.0).log2())).exp2();
    far.max(whole_near(full))
}

/// How a kind of copy comes and goes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Way {
    /// Through its coarser forms.
    #[default]
    Forms,
    /// It grows out of nothing.
    Grows,
    /// The land shows it, and it has no coarser form: all at once.
    AtOnce,
}

#[derive(Clone, Copy, Debug, Default)]
struct Look {
    /// How much of it stands, or how wrong the form is that shows, in metres.
    size: f32,
    wrong: f32,
}

/// A change from one picture to the next.
#[derive(Clone, Copy, Debug)]
pub struct Change {
    pub t: f64,
    pub cell: u32,
    pub group: u32,
    pub copy: u32,
    pub file: u32,
    pub model: u32,
    pub way: Way,
    /// By so many pixels, and for what grows by what part of its size.
    pub px: f32,
    pub part: f32,
    /// Across and down the picture, 0 to 1, and how far away.
    pub at: [f32; 2],
    pub far: f32,
    pub leaves: [f32; 2],
    /// The weight of its batch, now and before. -1 if it wasn't there.
    pub weight: [f32; 2],
}

#[derive(Default)]
pub struct Parting {
    looks: HashMap<(u32, u32, u32), Look>,
    batches: HashMap<(u32, u32), f32>,
    /// By file and model: the way it goes, and how often it was seen to change its weight.
    pub kinds: HashMap<(u32, u32), (Way, u32)>,
    pub changes: Vec<Change>,
    /// Smaller changes aren't kept.
    pub least_px: f32,
    whole: bool,
}

/// The batches of each file that place copies which thin out, by what the file itself says: how many such
/// copies, and whether all in the batch do.
pub fn thinning(files: &[PageFile]) -> HashMap<(u32, u32), (usize, bool)> {
    let mut all = HashMap::new();
    for (f, zone) in files.iter().enumerate() {
        for (g, group) in zone.groups.iter().enumerate().filter(|(_, g)| g.batch) {
            let thin = group.copies.iter().filter(|c| c.gone_at > 0.0).count();
            if thin > 0 {
                all.insert((f as u32, g as u32), (thin, thin == group.copies.len()));
            }
        }
    }
    all
}

/// Of the groups that the brain has linked, those that it lets grow, by file.
pub fn growing(b: &Brain) -> HashSet<(u32, u32)> {
    let nodes = b
        .nodes
        .iter()
        .filter(|n| n.is(USED) && !n.is(FIXED) && b.grows(n));
    nodes
        .map(|n| (b.places[n.cell as usize].content, n.group))
        .collect()
}

/// The weight of each batch that grows out of nothing and is in view, by cell and group.
pub fn weights(b: &Brain) -> HashMap<(u32, u32), f32> {
    let nodes = b
        .nodes
        .iter()
        .filter(|n| n.is(USED) && n.is(ON) && !n.is(FIXED) && b.grows(n) && b.sees(n.cell, &n.bx));
    nodes.map(|n| ((n.cell, n.group), n.w)).collect()
}

/// The same for all that is linked, nothing for what isn't drawn, and whether it is in view.
pub fn all_weights(b: &Brain) -> HashMap<(u32, u32), (f32, bool)> {
    let nodes = b
        .nodes
        .iter()
        .filter(|n| n.is(USED) && !n.is(FIXED) && b.grows(n));
    nodes
        .map(|n| {
            (
                (n.cell, n.group),
                (if n.is(ON) { n.w } else { 0.0 }, b.sees(n.cell, &n.bx)),
            )
        })
        .collect()
}

/// Of the groups of copies that are drawn: how many thin out by `truth`, the costs of each file, how many of
/// those have no mark, and how many of all that are linked came before the costs of their kind.
pub fn unmarked(b: &Brain, truth: &[Costs]) -> [u32; 3] {
    let mut out = [0; 3];
    for n in b
        .nodes
        .iter()
        .filter(|n| n.is(USED) && !n.is(FIXED) && n.is(COPIES))
    {
        let content = b.places[n.cell as usize].content as usize;
        out[2] += u32::from(b.costs[content].groups.is_empty());
        if n.is(ON) && truth[content].thins(n.group) {
            out[0] += 1;
            out[1] += u32::from(!n.thins);
        }
    }
    out
}

/// And all that it has linked.
pub fn linked(b: &Brain) -> HashSet<(u32, u32)> {
    let nodes = b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED));
    nodes
        .map(|n| (b.places[n.cell as usize].content, n.group))
        .collect()
}

impl Parting {
    pub fn new(least_px: f32, whole: bool) -> Self {
        Self {
            least_px,
            whole,
            ..Self::default()
        }
    }

    pub fn look(&mut self, b: &Brain, files: &[PageFile], eye: &Eye, t: f64) {
        let sides = planes(eye);
        let (reach, soft) = (b.cfg.reach(), b.softness_of_models());
        let per_metre = reach * b.cfg.limit_px;
        let now: HashMap<(u32, u32), f32> = b
            .nodes
            .iter()
            .filter(|n| n.is(USED) && n.is(ON) && !n.is(FIXED))
            .filter(|n| {
                files[b.places[n.cell as usize].content as usize].groups[n.group as usize].batch
            })
            .map(|n| ((n.cell, n.group), n.w))
            .collect();
        let mut looks = HashMap::new();
        let all: HashSet<_> = now.keys().chain(self.batches.keys()).copied().collect();
        for (cell, group) in all {
            let (w, was) = (
                now.get(&(cell, group)).copied(),
                self.batches.get(&(cell, group)).copied(),
            );
            let file = b.places[cell as usize].content;
            let zone = &files[file as usize];
            let batch = &zone.groups[group as usize];
            let stands: V3 = b.places[cell as usize].origin.rel(&eye.at);
            let middle: V3 = std::array::from_fn(|k| batch.ball[k] + stands[k]);
            if !in_view(&sides, middle, batch.ball[3] + MOVE) {
                continue;
            }
            for (which, i) in batch.copies.iter().enumerate() {
                let (ball, parts) = &zone.models[i.model as usize];
                let c = carry(&i.rows, [ball[0], ball[1], ball[2]]);
                let at: V3 = std::array::from_fn(|k| c[k] + stands[k]);
                if !in_view(&sides, at, ball[3] * i.big) {
                    continue;
                }
                let coarsest = parts
                    .iter()
                    .map(|&g| zone.groups[g as usize].error)
                    .filter(|e| *e < NEVER)
                    .fold(0.0, f32::max);
                let way = match (i.gone_at > 0.0, coarsest > 0.0) {
                    (true, _) => Way::Grows,
                    (_, true) => Way::Forms,
                    _ => Way::AtOnce,
                };
                let far = len(at);
                let near = (far - ball[3] * i.big).max(0.1);
                let look = |w: Option<f32>| match way {
                    Way::Grows => {
                        let from_eye: V3 = std::array::from_fn(|k| i.rows[k][3] + stands[k]);
                        Look {
                            size: w.map_or(0.0, |w| {
                                grown(
                                    len(from_eye),
                                    [i.thin_from, i.gone_at],
                                    i.rank,
                                    w,
                                    self.whole,
                                )
                            }),
                            wrong: 0.0,
                        }
                    }
                    // The land shows what the batch takes the place of.
                    Way::AtOnce => Look {
                        size: 1.0,
                        wrong: if w.is_some() { 0.0 } else { batch.error },
                    },
                    Way::Forms => {
                        let top = coarsest * i.big * reach;
                        let Some(w) = w.filter(|w| *w > 0.0) else {
                            return Look {
                                size: 1.0,
                                wrong: coarsest * i.big,
                            };
                        };
                        let away = if w < 1.0 {
                            (reach_of(top, &soft) / near * (1.0 - w) + w).clamp(1.0, 6.0e4)
                        } else {
                            1.0
                        };
                        let (mut lo, mut hi) = (0.0, top);
                        for _ in 0..16 {
                            let mid = 0.5 * (lo + hi);
                            if reach_of(mid, &soft) > near * away {
                                hi = mid
                            } else {
                                lo = mid
                            }
                        }
                        Look {
                            size: 1.0,
                            wrong: hi / reach,
                        }
                    }
                };
                let to = look(w);
                let key = (cell, group, which as u32);
                if w.is_some() {
                    looks.insert(key, to);
                }
                let from = match was {
                    // It was out of the picture.
                    Some(_) if !self.looks.contains_key(&key) => continue,
                    Some(_) => self.looks[&key],
                    None => look(None),
                };
                let kind = self.kinds.entry((file, i.model)).or_default();
                kind.0 = way;
                kind.1 += u32::from(w != was);
                if w == was {
                    continue;
                }
                let part = to.size - from.size;
                let metres = part.abs() * 2.0 * ball[3] * i.big + (to.wrong - from.wrong).abs();
                let px = metres * per_metre / far.max(1.0);
                if px < self.least_px {
                    continue;
                }
                let ((sy, cy), (sp, cp)) = (eye.yaw.sin_cos(), eye.pitch.sin_cos());
                let (right, up) = ([cy, 0.0, -sy], [sy * sp, cp, cy * sp]);
                let deep = dot(eye.dir(), at).max(0.1);
                let f = 1.0 / (0.5 * b.cfg.fov_y).tan();
                self.changes.push(Change {
                    t,
                    cell,
                    group,
                    copy: which as u32,
                    file,
                    model: i.model,
                    way,
                    px,
                    part,
                    at: [
                        0.5 + 0.5 * f / eye.aspect * dot(right, at) / deep,
                        0.5 - 0.5 * f * dot(up, at) / deep,
                    ],
                    far,
                    leaves: [i.thin_from, i.gone_at],
                    weight: [w.unwrap_or(-1.0), was.unwrap_or(-1.0)],
                });
            }
        }
        (self.looks, self.batches) = (looks, now);
    }

    /// How large a kind is: its ball, and the clusters of its finest form.
    pub fn size_of(files: &[PageFile], file: u32, model: u32) -> f32 {
        files[file as usize].models[model as usize].0[3]
    }
}
