//! From how far away on the plain shapes are drawn that stand in for fuller things.
//!
//! A tree that leaves with distance has a plain shape at its place, which stays. Nearer than the distance that its author gives
//! (`starts` in a pack, `thin_from` of a run without `gone_at` in a file: `format::batch::starts`) that shape isn't drawn, but
//! only as long as the tree itself is wholly there. [`Brain::whole_to`] says up to where that is so, one number for each picture:
//! no thing that such a shape stands for is missing nearer than this. `cut_copies.wgsl` draws the shapes from the lesser of the two.
//!
//! All that can leave out a tree stands in this one place:
//! - Its group isn't on: it is on its way, it found no room, it was let go behind the camera, or at this quality nobody wants it
//!   that far off. Or it is still sliding in.
//! - The client had no room for the parts of its model, or got it only just now, so that it is growing in. Only the client knows
//!   that, and tells it through `there`.
//! - All copies leave nearer by, because the card's lists are full. That is no matter of this number: the shader shortens
//!   `starts` by the same share as the distances of the trees.

use crate::brain::{Brain, ON, Sabotage, key};
use crate::costs::{Clump, Costs};
use crate::pos::V3;

/// Metres a second that the number grows by at most, when it stands at so many metres. It falls at once. A shape shrinks over 5 m, so
/// close by it takes half a second to go. Further off it looks smaller and may go faster: from nothing to 95 m in 3.5 s. At
/// 10 m a second all the way it was 9.5 s after each jump, and up to then the plain shapes stood inside their trees.
pub fn rises(whole_to: f32) -> f32 {
    10.0 + 0.5 * whole_to
}
/// Nothing is missing. Further than any stand-in may start: 500 m, says the cook.
pub const ALL: f32 = 1_000.0;
/// A tree may begin to thin out so much further off than its stand-in starts: the cook allows a tenth, and this is for rounding.
const LATER: [f32; 2] = [0.999, 1.112];

/// A copy of at least so many metres from its middle stays in a store that is too full: walls, stairs, trunks, rocks, but no grass.
pub(crate) const LARGE: f32 = 0.8;
/// In `Brain::staying`, for a coarsest form from which only copies hang that may go.
pub(crate) const NONE_STAY: f32 = -1.0;

/// Copies in a clump of [`Costs`] that stand-ins with a distance stand for.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Full {
    pub group: u32,
    pub model: u32,
    pub at: V3,
    pub radius: f32,
    /// They begin to go so many metres off. Their stand-ins start there, or up to a tenth nearer by.
    pub starts: f32,
}

impl Full {
    /// Metres from the eye that no foot of any of its copies is nearer than. The balls lie round their shapes, and the shader
    /// measures to the foot, which lies under them or inside: no higher than their top, and no further to the side.
    pub(crate) fn away(&self, eye: V3) -> f32 {
        let side = (self.at[0] - eye[0]).hypot(self.at[2] - eye[2]) - self.radius;
        side.max(0.0).hypot((eye[1] - self.at[1] - self.radius).max(0.0))
    }
}

impl Costs {
    /// What of a batch has a stand-in.
    pub(crate) fn stood_for(&self, group: u32) -> &[Full] {
        let from = self.full.partition_point(|f| f.group < group);
        let many = self.full[from..].partition_point(|f| f.group == group);
        &self.full[from..from + many]
    }

    /// How many metres the largest copy of each group is across that has to be there as far as its author said: one that ends by itself, is
    /// at least `LARGE` and has no stand-in. 0: it has none. Grass, flowers and small stones may go sooner, and in place of a tree with a
    /// stand-in that one is drawn.
    pub(crate) fn staying(&self) -> Vec<f32> {
        let balls = self.balls();
        let of = |g: usize, c: &Clump| {
            let ball = balls[c.curve as usize] * c.big.exp2();
            let stays = c.gone_at > 0.0 && c.rides == 0 && ball >= LARGE && !self.stood_for(g as u32).iter().any(|f| f.model == c.curve);
            if stays { 2.0 * ball } else { 0.0 }
        };
        self.groups.iter().enumerate().map(|(i, g)| self.clumps.iter().skip(g.first_clump as usize).take(usize::from(g.clumps)).map(|c| of(i, c)).fold(0.0, f32::max)).collect()
    }

    /// How many metres the largest copy of each model is across. 0: it has none.
    pub(crate) fn across(&self) -> Vec<f32> {
        let balls = self.balls();
        let mut out = vec![0.0f32; balls.len()];
        for c in &self.clumps {
            let a = &mut out[c.curve as usize];
            *a = a.max(2.0 * balls[c.curve as usize] * c.big.exp2());
        }
        out
    }

    /// About how large each model is, in metres from its middle. Nobody wrote it down, but a clump holds its copies: the tightest one of
    /// all, which mostly holds a single copy, says it. Never too little.
    pub(crate) fn balls(&self) -> Vec<f32> {
        let mut out = vec![f32::MAX; self.curves.len()];
        for c in &self.clumps {
            let b = &mut out[c.curve as usize];
            *b = b.min(c.radius / c.big.exp2());
        }
        out
    }

    /// Finds what the stand-ins of the file stand for: [`Costs::full`]. The file has no word for it. But the cook lets a stand-in
    /// start only where everything at its place begins to thin out. So that is what thins out from there on and
    /// reaches into the same patch of land. Something else may be among it, and then a shape is drawn that needn't be.
    pub fn mark(&mut self) {
        let plain: Vec<Clump> = self.clumps.iter().filter(|c| c.gone_at <= 0.0 && c.thin_from > 0.0).copied().collect();
        self.full.clear();
        if plain.is_empty() {
            return;
        }
        for (group, g) in (0..).zip(&self.groups) {
            for c in &self.clumps[g.first_clump as usize..][..usize::from(g.clumps)] {
                let stands_for = |p: &Clump| {
                    let far = (0..3).map(|k| (c.at[k] - p.at[k]).powi(2)).sum::<f32>().sqrt();
                    (p.thin_from * LATER[0]..=p.thin_from * LATER[1]).contains(&c.thin_from) && far <= c.radius + p.radius
                };
                if c.gone_at > 0.0 && plain.iter().any(stands_for) {
                    self.full.push(Full { group, model: c.curve, at: c.at, radius: c.radius, starts: c.thin_from });
                }
            }
        }
    }
}

impl Brain {
    /// Up to so many metres every thing in view that has a stand-in with a distance is wholly there. Once for each picture, after
    /// [`Brain::update`]. `there`: does the client show this model of this placed zone, in its full size? `at_once`: for pictures
    /// that are compared, in which the time stands still.
    pub fn whole_to(&mut self, there: impl Fn(u32, u32) -> bool, at_once: bool) -> f32 {
        let to = if self.cfg.sabotage == Sabotage::TrustFulls { ALL } else { self.nearest_lack(there) };
        let slowly = if at_once || self.jump { ALL } else { self.whole_to + rises(self.whole_to) * self.dt };
        self.whole_to = to.min(slowly);
        self.whole_to
    }

    fn nearest_lack(&self, there: impl Fn(u32, u32) -> bool) -> f32 {
        let mut near = ALL;
        for &cell in &self.fulls_in {
            let p = &self.places[cell as usize];
            // A cell further on is 562 m away at least, and no stand-in starts there.
            if (0..2).any(|k| (p.origin.cell[k] - self.cam.cell[k]).abs() > 1) {
                continue;
            }
            let eye = self.local(cell);
            for f in &self.costs[p.content as usize].full {
                let away = f.away(eye);
                // What is out of view isn't drawn, nor is its stand-in. It counts in the very picture in which it comes into view.
                if away >= near || !self.sizes.in_view(std::array::from_fn(|k| f.at[k] - eye[k]), f.radius + 2.0) {
                    continue;
                }
                let node = self.by_key.get(key(cell, f.group)).map(|n| &self.nodes[n as usize]);
                if !(node.is_some_and(|n| n.is(ON) && n.w >= 1.0) && there(cell, f.model)) {
                    near = away;
                }
            }
        }
        near
    }

    /// After the costs of a kind came or went: which placed zones have such things, and which batches stay.
    pub(crate) fn count_fulls(&mut self) {
        if self.cfg.copies_stay {
            for (s, c) in self.staying.iter_mut().zip(&self.costs).filter(|(s, c)| s.len() != c.groups.len()) {
                *s = c.staying();
            }
            for (a, c) in self.model_across.iter_mut().zip(&self.costs).filter(|(a, c)| a.len() != c.curves.len()) {
                *a = c.across();
            }
        }
        self.fulls_in.clear();
        for (i, p) in self.places.iter().enumerate() {
            if !self.costs[p.content as usize].full.is_empty() {
                self.fulls_in.push(i as u32);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::costs::{Curves, GroupCost, STEPS};

    #[test]
    fn what_a_stand_in_stands_for_is_found_by_its_distance_and_place() {
        let clump = |x: f32, thin_from: f32, gone_at: f32| Clump { at: [x, 5.0, 0.0], radius: 10.0, count: 3.0, thin_from, gone_at, ..Clump::default() };
        let group = |first_clump: u32, clumps: u16| GroupCost { first_clump, clumps, ..GroupCost::default() };
        let costs = |starts: f32| {
            let clumps = vec![clump(0.0, 95.0, 128.0), clump(0.0, 200.0, 430.0), clump(15.0, starts, 0.0), clump(300.0, 95.0, 128.0), clump(5.0, 95.0, 128.0)];
            let mut c = Costs { groups: vec![group(0, 2), group(2, 1), group(3, 1), group(4, 1)], clumps, curves: Curves::of(&[[[1.0, 9.0]; STEPS]]), ..Costs::default() };
            c.mark();
            c
        };
        let found = |c: &Costs| c.full.iter().map(|f| (f.group, f.at[0])).collect::<Vec<_>>();
        assert_eq!(found(&costs(95.0)), [(0, 0.0), (3, 5.0)]);
        assert_eq!(found(&costs(86.0)), [(0, 0.0), (3, 5.0)], "it may start a tenth before");
        // An older file, or a zone whose author gave no distance.
        assert!(costs(0.0).full.is_empty());
        // From a worker it comes back the same.
        assert_eq!(Costs::from_words(&costs(95.0).to_words()), Some(costs(95.0)));
    }

    #[test]
    fn a_wall_counts_at_its_real_size() {
        // The file gives a size as a power of two: 0 is as it was made, 1 is twice that, -1 is half.
        let wall = |big: f32| {
            let clumps = vec![Clump { radius: 60.0 * big.exp2(), count: 1.0, big, thin_from: 220.0, gone_at: 220.0, ..Clump::default() }];
            Costs { groups: vec![GroupCost { clumps: 1, ..GroupCost::default() }], clumps, curves: Curves::of(&[[[1.0, 9.0]; STEPS]]), ..Costs::default() }
        };
        assert_eq!([0.0, 1.0, -1.0].map(|big| wall(big).staying()), [vec![120.0], vec![240.0], vec![60.0]]);
        assert_eq!((wall(-1.0).balls(), wall(1.0).across()), (vec![60.0], vec![240.0]));
    }

    #[test]
    fn no_foot_is_nearer_than_it_says() {
        let f = Full { at: [20.0, 8.0, 0.0], radius: 6.0, ..Full::default() };
        assert_eq!(f.away([0.0, 1.6, 0.0]), 14.0);
        assert_eq!(f.away([20.0, 54.0, 0.0]), 40.0);
        assert_eq!(f.away([18.0, 9.0, 1.0]), 0.0);
        for foot in [[15.0, 0.0, 0.0], [20.0, 2.0, 5.0], [26.0, 8.0, 0.0]] {
            for eye in [[0.0, 1.6, 0.0], [20.0, 54.0, 0.0], [90.0, 70.0, -40.0]] {
                assert!(f.away(eye) <= crate::pos::len(crate::pos::sub(foot, eye)) + 1e-4, "{foot:?} {eye:?}");
            }
        }
    }
}
