//! Whether a body gets along somewhere, asked a little in each step: where it grazes one edge after another, all of it at
//! once would take a step ten times as long as any other.

use crate::body::Body;
use crate::free::{CAST, LOOK, NEXT_TO, Shape, rounds_cost};
use crate::pool::{Here, Near};
use crate::walk::Line;
use glam::Vec3;
use std::cell::Cell;

/// So much is done in one step, by 100 instructions as they were measured. It is counted and not timed, so that everybody
/// finds the same at the same step. One more triangle may come on top.
const AT_ONCE: u32 = 8_000;

/// A question that may take more than one step: whether a body gets from one place to another, both of its middle.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Question {
    pub from: Vec3,
    pub to: Vec3,
    /// So many of the triangles near that way let it by, and so many pages had come and loose things gone by
    /// then: as long as that is the same, so is their order.
    done: u32,
    came: (u32, usize),
}
impl Question {
    pub fn new(from: Vec3, to: Vec3) -> Question {
        Question {
            from,
            to,
            done: 0,
            came: (0, 0),
        }
    }
    /// Goes on with it. None: that wasn't all yet.
    pub fn go(&mut self, touch: Here, near: &[Near], body: &Body) -> Option<bool> {
        let came = (touch.pages.pages_came(), touch.pages.things.gone());
        if came != self.came {
            (self.done, self.came) = (0, came);
        }
        let (from, way) = (self.from, self.to - self.from);
        let line = Line {
            from,
            way,
            wide: body.half.abs() + Vec3::splat(body.radius + 0.001),
        };
        let aside = Vec3::new(-way.z, 0.0, way.x).normalize_or_zero();
        let (mut work, mut seen) = (LOOK, 0);
        let (mut met, mut full) = (false, false);
        let close = touch.pages.close(near, &line);
        touch.pages.still(near, &close, &line, &mut |tri, _| {
            seen += 1;
            if met || full || seen <= self.done {
                return;
            }
            if work > AT_ONCE {
                full = true;
                return;
            }
            self.done = seen;
            work += NEXT_TO;
            if Shape::new(tri).is_passed(body, from, way, aside) {
                return;
            }
            let rounds = Cell::new(0);
            met = body.meets_in(from, way, tri, &mut 1.0, &rounds).is_some();
            work += CAST + rounds_cost(rounds.get());
        });
        if met {
            return Some(false);
        }
        if full {
            return None;
        }
        // What moves is somewhere else in the next step, so all of that is asked at the end.
        touch.pages.loose(near, &line, &mut |tri, _| {
            met = met
                || body
                    .meets_in(from, way, tri, &mut 1.0, &Cell::new(0))
                    .is_some();
        });
        Some(!met && touch.movers().sweep(near, body, from, way).is_none())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::free::PASSES;
    use crate::made::{HERE, Tri, land};

    /// Numbers from 0 to 1, the same in every run.
    struct Dice(u32);
    impl Dice {
        fn next(&mut self) -> f32 {
            self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (self.0 >> 8) as f32 / (1 << 24) as f32
        }
        fn within(&mut self, wide: f32) -> Vec3 {
            (Vec3::new(self.next(), self.next(), self.next()) - 0.5) * wide
        }
    }
    /// The answer, and after how many steps.
    fn asked(t: &crate::Touch, from: Vec3, to: Vec3) -> (bool, u32) {
        let mut question = Question::new(from, to);
        for steps in 1..1000 {
            if let Some(open) = question.go(t.here(), &HERE, &PASSES) {
                return (open, steps);
            }
        }
        panic!("no end from {from} to {to}");
    }

    #[test]
    fn it_finds_what_a_sweep_finds() {
        let mut dice = Dice(7);
        let mut seen = [0; 2];
        for _ in 0..40 {
            // Leaves that hang about, each with two sides.
            let list: Vec<Tri> = (0..60)
                .map(|_| {
                    let at = dice.within(8.0) + Vec3::Y * 5.0;
                    [0; 3].map(|_| at + dice.within(1.5))
                })
                .collect();
            let t = land(&list, true);
            for _ in 0..25 {
                let from = dice.within(6.0) + Vec3::Y * 5.0;
                let to = from + dice.within(4.0);
                let open = t.sweep(&HERE, &PASSES, from, to - from).is_none();
                assert_eq!(asked(&t, from, to).0, open, "from {from} to {to}");
                seen[usize::from(open)] += 1;
            }
        }
        assert!(seen.iter().all(|n| *n > 50), "{seen:?} shut and open");
    }

    #[test]
    fn many_grazed_edges_take_more_than_one_step() {
        // Slats at one side, whose edges it all but touches on its way.
        let x = PASSES.radius + 0.0015;
        let list: Vec<Tri> = (0..400)
            .map(|k| {
                let z = k as f32 * 0.01 - 2.0;
                [
                    [x, 4.9, z],
                    [x + 1.0, 5.3, z + 0.3],
                    [x + 1.0, 4.6, z - 0.3],
                ]
                .map(Vec3::from_array)
            })
            .collect();
        let t = land(&list, true);
        let (from, to) = (Vec3::new(0.0, 5.0, -1.5), Vec3::new(0.0, 5.0, 1.5));
        let (open, steps) = asked(&t, from, to);
        assert!(open && steps > 1, "open: {open}, after {steps}");
    }
}
