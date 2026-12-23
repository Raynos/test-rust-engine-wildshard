//! Where the copies of each model stand, so that a part of a model counts by the nearest of them. Its
//! box holds all copies in the zone: whoever stands among them is in it, and by the box alone all
//! detail of every model would be needed at once.

use crate::brain::Brain;
use crate::costs::Costs;
use crate::pos::{Box3, V3, box_dist, len, sub};
use format::{NONE, Shard};
use std::cell::Cell;

/// One zone's. The clumps are those of its [`Costs`].
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Stands {
    /// By group: the model it is a part of. 0 for the land, and for what goes by its box.
    model: Vec<u16>,
    /// By model, and one more: where its clumps begin in `clumps`.
    first: Vec<u32>,
    /// Numbers in [`Costs::clumps`], or with `MOVES` in `boxes`.
    clumps: Vec<u32>,
    /// As far as movers go that may carry a clump.
    boxes: Vec<Box3>,
}

const MOVES: u32 = 1 << 31;

impl Stands {
    pub fn of(shard: &Shard<'_>, costs: &Costs) -> Self {
        let t = &shard.tables;
        let mut model: Vec<u16> = t.groups.iter().map(|g| g.model).collect();
        // Batches wait for the last group of each model they place, so that one goes by its box.
        for m in t.models.iter().filter(|m| m.top != NONE) {
            model[m.top as usize] = 0;
        }
        let mut first = vec![0u32; t.models.len() + 1];
        for c in &costs.clumps {
            first[c.curve as usize + 1] += 1;
        }
        for m in 0..t.models.len() {
            first[m + 1] += first[m];
        }
        let mut next = first.clone();
        let mut clumps = vec![0; costs.clumps.len()];
        // What moves is counted where it starts, so then all of its way counts. A mover's box holds all that
        // it carries. Who else stands in there isn't known to stand still.
        let ways: Vec<Box3> = shard
            .movers
            .iter()
            .map(|m| {
                std::array::from_fn(|k| {
                    if k < 3 {
                        m.swept_min[k]
                    } else {
                        m.swept_max[k - 3]
                    }
                })
            })
            .collect();
        let mut boxes = Vec::new();
        for (i, c) in costs.clumps.iter().enumerate() {
            let on = ways.iter().filter(|w| box_dist(c.at, w) <= 0.1);
            let way = on.copied().reduce(|a, b| {
                std::array::from_fn(|k| {
                    if k < 3 {
                        a[k].min(b[k])
                    } else {
                        a[k].max(b[k])
                    }
                })
            });
            clumps[next[c.curve as usize] as usize] = way.map_or(i as u32, |w| {
                boxes.push(w);
                MOVES | (boxes.len() - 1) as u32
            });
            next[c.curve as usize] += 1;
        }
        Self {
            model,
            first,
            clumps,
            boxes,
        }
    }

    /// For a report: groups that are parts of models, those of them that go by the nearest copy, and clumps
    /// that may move.
    pub fn told(&self, shard: &Shard<'_>) -> [usize; 3] {
        let parts = shard.tables.groups.iter().filter(|g| g.model > 0).count();
        [
            parts,
            self.model.iter().filter(|&&m| m > 0).count(),
            self.boxes.len(),
        ]
    }

    /// As words, to pass on from a worker.
    pub fn to_words(&self) -> Vec<u32> {
        let mut out = vec![
            self.model.len() as u32,
            self.first.len() as u32,
            self.boxes.len() as u32,
        ];
        out.extend(self.boxes.iter().flatten().map(|x| x.to_bits()));
        out.extend(self.model.iter().map(|&m| u32::from(m)));
        out.extend_from_slice(&self.first);
        out.extend_from_slice(&self.clumps);
        out
    }

    pub fn from_words(words: &[u32]) -> Option<Self> {
        let [groups, models, boxes, rest @ ..] = words else {
            return None;
        };
        let (boxes, rest) = rest.split_at_checked(*boxes as usize * 6)?;
        let boxes: Vec<Box3> = boxes
            .as_chunks::<6>()
            .0
            .iter()
            .map(|b| b.map(f32::from_bits))
            .collect();
        let (model, rest) = rest.split_at_checked(*groups as usize)?;
        let (first, clumps) = rest.split_at_checked(*models as usize)?;
        let good = first.is_sorted()
            && first.last().is_none_or(|&n| n as usize == clumps.len())
            && model
                .iter()
                .all(|&m| m == 0 || (m as usize) + 1 < first.len());
        let good = good
            && clumps
                .iter()
                .all(|&c| c & MOVES == 0 || ((c & !MOVES) as usize) < boxes.len());
        good.then(|| Self {
            model: model.iter().map(|&m| m as u16).collect(),
            first: first.to_vec(),
            clumps: clumps.to_vec(),
            boxes,
        })
    }

    #[inline]
    fn model(&self, group: u32) -> usize {
        self.model
            .get(group as usize)
            .map_or(0, |&m| usize::from(m))
    }

    /// Metres to the nearest copy of a model, or a little less.
    fn nearest(&self, costs: &Costs, model: usize, at: V3) -> f32 {
        let (from, to) = (self.first[model] as usize, self.first[model + 1] as usize);
        let away = |&i: &u32| {
            if i & MOVES != 0 {
                return box_dist(at, &self.boxes[(i & !MOVES) as usize]);
            }
            costs
                .clumps
                .get(i as usize)
                .map_or(0.0, |c| (len(sub(c.at, at)) - c.radius).max(0.0))
        };
        self.clumps[from..to]
            .iter()
            .map(away)
            .fold(f32::MAX, f32::min)
    }
}

/// The last distance that was worked out for a model in a placed zone, and from where.
#[derive(Clone, Copy)]
struct Known {
    key: u64,
    at: V3,
    away: f32,
}

/// Many groups ask for the same model in a frame, and the camera moves little between two frames.
pub(crate) struct Nearest {
    known: Vec<Cell<Known>>,
}

/// Room for that many. A power of two.
const KNOWN: usize = 8192;
/// How far the eye may move before a distance is worked out anew, in metres and as a share of it.
const STALE: [f32; 2] = [0.25, 0.02];

impl Nearest {
    pub fn new() -> Self {
        Self {
            known: vec![
                Cell::new(Known {
                    key: u64::MAX,
                    at: [0.0; 3],
                    away: 0.0
                });
                KNOWN
            ],
        }
    }

    /// The distances may no longer hold.
    pub fn forget(&self) {
        self.known.iter().for_each(|k| {
            k.set(Known {
                key: u64::MAX,
                ..k.get()
            })
        });
    }

    pub fn bytes(&self) -> usize {
        size_of_val(&self.known[..])
    }
}

impl Brain {
    /// A part of a model is at least so far from `at`, in metres of its zone. 0 where only its box is known.
    /// `ahead`: for the count of where the camera will be, which has its own memory.
    #[inline]
    pub(crate) fn nearest(&self, at: V3, cell: u32, group: u32, ahead: bool) -> f32 {
        let content = self.places[cell as usize].content as usize;
        let stands = &self.stands[content];
        let model = stands.model(group);
        if model == 0 {
            return 0.0;
        }
        let key = u64::from(cell) << 17 | (model as u64) << 1 | u64::from(ahead);
        let place =
            &self.nearest.known[(key.wrapping_mul(0x9E37_79B9_7F4A_7C15) >> 51) as usize % KNOWN];
        let k = place.get();
        if k.key == key {
            let moved = len(sub(at, k.at));
            if moved <= STALE[0].max(k.away * STALE[1]) {
                return (k.away - moved).max(0.0);
            }
        }
        let away = stands.nearest(&self.costs[content], model, at);
        place.set(Known { key, at, away });
        away
    }

    /// Where the copies of a kind's models stand. They go with its costs, and count only with them.
    pub fn set_stands(&mut self, content: u32, stands: Stands) {
        self.stands[content as usize] = stands;
        self.nearest.forget();
        self.wake(true, true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::costs::Clump;

    /// Two models. The first stands at three places, the second rides on a mover.
    fn wood() -> (Stands, Costs) {
        let clump = |x: f32, curve| Clump {
            at: [x, 0.0, 0.0],
            radius: 2.0,
            count: 1.0,
            curve,
            ..Clump::default()
        };
        let costs = Costs {
            clumps: vec![
                clump(0.0, 1),
                clump(100.0, 1),
                clump(-50.0, 1),
                clump(20.0, 2),
            ],
            ..Costs::default()
        };
        let stands = Stands {
            model: vec![0, 1, 1, 2],
            first: vec![0, 0, 3, 4],
            clumps: vec![0, 1, 2, MOVES],
            boxes: vec![[10.0, -5.0, -5.0, 200.0, 5.0, 5.0]],
        };
        (stands, costs)
    }

    #[test]
    fn the_nearest_copy_counts_and_a_mover_all_along_its_way() {
        let (s, costs) = wood();
        assert_eq!(s.nearest(&costs, 1, [60.0, 0.0, 0.0]), 38.0);
        assert_eq!(s.nearest(&costs, 1, [101.0, 0.0, 0.0]), 0.0);
        assert_eq!(
            s.nearest(&costs, 2, [150.0, 0.0, 0.0]),
            0.0,
            "it may be there by now"
        );
        assert_eq!(s.nearest(&costs, 2, [0.0, 0.0, 0.0]), 10.0);
        assert_eq!(
            s.nearest(&Costs::default(), 1, [60.0, 0.0, 0.0]),
            0.0,
            "without the clumps nobody knows"
        );
    }

    #[test]
    fn it_survives_the_way_as_words_and_crooked_ones_are_refused() {
        let (s, _) = wood();
        let words = s.to_words();
        assert_eq!(Stands::from_words(&words), Some(s));
        assert_eq!(Stands::from_words(&words[..words.len() - 1]), None);
        for i in 0..words.len() {
            for bad in [0, 1, 9, MOVES | 7, u32::MAX] {
                let mut w = words.clone();
                w[i] = bad;
                // Refused, or harmless.
                if let Some(s) = Stands::from_words(&w) {
                    (0..s.model.len() as u32)
                        .map(|g| s.model(g))
                        .filter(|&m| m > 0)
                        .for_each(|m| _ = s.nearest(&wood().1, m, [1.0; 3]));
                }
            }
        }
    }
}
