//! Whether a body gets along somewhere, asked a little in each step: where it grazes one edge after another, all of it at
//! once would take a step ten times as long as any other.

use crate::body::Body;
use crate::free::{CAST, LOOK, NEXT_TO, PASSED, Shape, rounds_cost};
use crate::pool::{Here, Near};
use crate::walk::Line;
use glam::Vec3;
use std::cell::Cell;

/// So much is done in one step, by 100 instructions as they were measured. It is counted and not timed, so that everybody
/// finds the same at the same step. One more triangle may come on top, and in each step at least one is asked, or a question among
/// very many would never end. The dearest that there can be is one at whose edge a cast gives up, after 100 rounds: 5,334. So no
/// step does more than 13,334 while fewer than 570 triangles lie near the way. Each one beyond that costs 14 more, as all of them
/// come by in every step.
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
    /// Goes on with it. None: that wasn't all yet. Who asks again after a yes hears whether something has come in between since.
    pub fn go(&mut self, touch: Here, near: &[Near], body: &Body) -> Option<bool> {
        self.goes(touch, near, body).0
    }
    /// And how much that was.
    fn goes(&mut self, touch: Here, near: &[Near], body: &Body) -> (Option<bool>, u32) {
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
        let (mut work, mut seen, before) = (LOOK, 0, self.done);
        let (mut met, mut full) = (false, false);
        let close = touch.pages.close(near, &line);
        touch.pages.still(near, &close, &line, &mut |tri, most| {
            if met || full {
                return;
            }
            // Those that were asked before come by again, and that costs too.
            seen += 1;
            work += PASSED;
            if seen <= self.done {
                return;
            }
            if work > AT_ONCE && self.done > before {
                // Nobody has to bring the others any more.
                (full, *most) = (true, 0.0);
                return;
            }
            work += NEXT_TO;
            if !Shape::new(tri).is_passed(body, from, way, aside) {
                let rounds = Cell::new(0);
                met = body.meets_in(from, way, tri, &mut 1.0, &rounds).is_some();
                work += CAST + rounds_cost(rounds.get());
                if met {
                    *most = 0.0;
                    return;
                }
            }
            self.done = seen;
        });
        if met {
            return (Some(false), work);
        }
        if full {
            return (None, work);
        }
        // What moves is somewhere else in the next step, so all of that is asked at the end.
        touch.pages.moved_things(near, &line, &mut |tri, _| {
            met = met
                || body
                    .meets_in(from, way, tri, &mut 1.0, &Cell::new(0))
                    .is_some();
        });
        (Some(!met && touch.movers().sweep(near, body, from, way).is_none()), work)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::free::PASSES;
    use crate::made;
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
    /// The answer, and after how many steps. In none of them is more done than may be, and each gets on.
    fn asked(t: &crate::Touch, from: Vec3, to: Vec3) -> (bool, u32) {
        let mut question = Question::new(from, to);
        let dearest = PASSED + NEXT_TO + CAST + rounds_cost(101);
        assert_eq!((dearest, AT_ONCE + dearest), (5_334, 13_334), "as `AT_ONCE` says");
        for steps in 1..1000 {
            let done = question.done;
            let (open, work) = question.goes(t.here(), &HERE, &PASSES);
            assert!(work <= AT_ONCE + dearest, "step {steps} does {work}");
            if let Some(open) = open {
                return (open, steps);
            }
            assert!(question.done > done, "step {steps} asks nothing");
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
        let t = land(&made::slats(5.0, 400), true);
        let x = made::beside_slats(PASSES.radius);
        let (from, to) = (Vec3::new(x, 5.0, -1.5), Vec3::new(x, 5.0, 1.5));
        let (open, steps) = asked(&t, from, to);
        assert!(open && steps > 1, "open: {open}, after {steps}");
    }

    #[test]
    fn what_stands_in_the_way_is_found_again() {
        // The same slats, with a wall across the end of the way. Whoever asks once more hears the same.
        let mut list = made::slats(5.0, 400);
        list.extend(made::block(Vec3::new(-3.0, 3.0, 1.0), Vec3::new(3.0, 7.0, 1.2)));
        let t = land(&list, true);
        let x = made::beside_slats(PASSES.radius);
        let mut question = Question::new(Vec3::new(x, 5.0, -1.5), Vec3::new(x, 5.0, 1.5));
        let mut heard = (0..1000).filter_map(|_| question.go(t.here(), &HERE, &PASSES));
        assert_eq!([heard.next(), heard.next()], [Some(false); 2]);
    }
}
