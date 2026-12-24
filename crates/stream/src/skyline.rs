//! What stands against the sky.
//!
//! In front of the sky every wrong outline shows, and in front of a wood hardly any does. So the streamer keeps a rough
//! skyline: how high things reach in each direction, and how far off they are. What rises above all that is behind it
//! has the sky behind its top.

use crate::pos::{Box3, V3};
use std::f32::consts::{PI, TAU};

/// Directions all round, 3.75 degrees each.
const WAYS: usize = 96;
/// Distances, two for each doubling from 8 metres on: up to 16 km.
const RINGS: usize = 22;
const FIRST_M: f32 = 8.0;
/// Whatever ends lower than this below the eye, as metres for each metre away, has land behind it.
const LOW: f32 = -0.02;
/// So much higher than what is behind it, by the same measure, is higher: 0.3 degrees.
const HIGHER: f32 = 0.005;

type Tops = [[f32; RINGS]; WAYS];
/// What it takes: this round's and the last one's.
pub(crate) const BYTES: usize = 2 * size_of::<Tops>();
const NONE: Tops = [[f32::NEG_INFINITY; RINGS]; WAYS];

pub struct Skyline {
    /// The highest that anything reaches in each direction from each distance on.
    tops: Box<Tops>,
    /// The next one, while it is gathered.
    next: Box<Tops>,
    known: bool,
}

/// How something stands in the round: directions from and to, and metres away.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sight {
    pub from: f32,
    pub to: f32,
    pub away: f32,
}

impl Sight {
    /// None for what stands above, below or round the eye.
    pub fn of(at: V3, bx: &Box3) -> Option<Sight> {
        stands(at, bx).map(|(from, to, away, _)| Sight { from, to, away })
    }

    /// Is one of them in front of a part of the other?
    pub fn meets(&self, other: &Sight) -> bool {
        let [a, b] = [self, other].map(|s| ((s.from + s.to) * 0.5, (s.to - s.from) * 0.5));
        let between = (a.0 - b.0).rem_euclid(TAU);
        between.min(TAU - between) < a.1 + b.1
    }
}

/// Where a box stands, seen from `at`: directions from and to, distance, and how high it reaches. None for one that is
/// above, below or round the eye: nobody sees the outline of what they stand on.
fn stands(at: V3, bx: &Box3) -> Option<(f32, f32, f32, f32)> {
    let [x, z] = [0, 2].map(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]);
    let [w, d] = [0, 2].map(|k| (bx[k + 3] - bx[k]) * 0.5);
    let (away, half) = (x.hypot(z), w.hypot(d));
    if away <= half.max(1.0) {
        return None;
    }
    let (middle, wide) = (x.atan2(z), (half / away).asin());
    Some((middle - wide, middle + wide, away, (bx[4] - at[1]) / away))
}

fn ways(from: f32, to: f32) -> impl Iterator<Item = usize> {
    let way = |a: f32| ((a + PI) / TAU * WAYS as f32).floor() as i32;
    (way(from)..=way(to)).map(|w| w.rem_euclid(WAYS as i32) as usize)
}

fn ring(away: f32) -> usize {
    ((away / FIRST_M).log2() * 2.0).clamp(0.0, (RINGS - 1) as f32) as usize
}

impl Default for Skyline {
    fn default() -> Self {
        Skyline { tops: Box::new(NONE), next: Box::new(NONE), known: false }
    }
}

impl Skyline {
    /// Something is drawn there.
    pub fn add(&mut self, at: V3, bx: &Box3) {
        let Some((from, to, away, top)) = stands(at, bx) else { return };
        let r = ring(away);
        for w in ways(from, to) {
            self.next[w][r] = self.next[w][r].max(top);
        }
    }

    /// All that is drawn has been added once.
    pub fn done(&mut self) {
        for way in self.next.iter_mut() {
            for r in (1..RINGS).rev() {
                way[r - 1] = way[r - 1].max(way[r]);
            }
        }
        std::mem::swap(&mut self.tops, &mut self.next);
        *self.next = NONE;
        self.known = true;
    }

    /// The eye is somewhere else, and nothing of this is so any more.
    pub fn forget(&mut self) {
        (*self.next, self.known) = (NONE, false);
    }

    pub fn known(&self) -> bool {
        self.known
    }

    /// Does its top have the sky behind it, anywhere along its width? No, as long as nobody knows.
    pub fn is_behind(&self, at: V3, bx: &Box3) -> bool {
        let Some((from, to, away, top)) = stands(at, bx).filter(|s| self.known && s.3 > LOW) else { return false };
        // Its own ring and the next may hold the thing itself, or its other half.
        let behind = ring(away) + 2;
        ways(from, to).any(|w| self.tops[w].get(behind).is_none_or(|&t| top > t + HIGHER))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EYE: V3 = [10.0, 2.0, -5.0];

    /// A box so wide and so high, so far ahead of the eye, `aside` to the right, from `low` on.
    fn thing(away: f32, aside: f32, wide: f32, low: f32, high: f32) -> Box3 {
        let (x, z) = (EYE[0] + aside, EYE[2] + away);
        [x - wide * 0.5, low, z - wide * 0.5, x + wide * 0.5, high, z + wide * 0.5]
    }

    #[test]
    fn what_rises_above_all_behind_it_has_the_sky_behind_it() {
        let (house, cliff, island) = (thing(30.0, 0.0, 10.0, 0.0, 9.0), thing(400.0, 0.0, 200.0, 0.0, 300.0), thing(900.0, 700.0, 90.0, 200.0, 260.0));
        let mut s = Skyline::default();
        assert!(!s.known() && !s.is_behind(EYE, &cliff), "nobody knows yet");
        [house, cliff, island].iter().for_each(|b| s.add(EYE, b));
        s.done();
        assert!(!s.is_behind(EYE, &house), "the cliff is behind it");
        assert!(s.is_behind(EYE, &cliff) && s.is_behind(EYE, &island));
        // The next time the cliff is gone.
        [house, island].iter().for_each(|b| s.add(EYE, b));
        s.done();
        assert!(s.is_behind(EYE, &house));
        s.forget();
        assert!(!s.known() && !s.is_behind(EYE, &house));
    }

    #[test]
    fn the_ground_and_what_lies_below_the_eye_have_none() {
        let mut s = Skyline::default();
        s.done();
        assert!(!s.is_behind(EYE, &thing(0.0, 0.0, 500.0, -9.0, 40.0)), "one stands in it");
        assert!(!s.is_behind(EYE, &thing(100.0, 0.0, 20.0, -30.0, -8.0)), "a valley");
        assert!(s.is_behind(EYE, &thing(100.0, 0.0, 20.0, -30.0, 3.0)), "a bank just above the eye");
    }

    #[test]
    fn two_that_stand_in_one_direction_meet() {
        let s = |from, to| Sight { from, to, away: 1.0 };
        assert!(s(-0.2, 0.2).meets(&s(0.1, 0.5)) && !s(-0.2, 0.2).meets(&s(0.3, 0.5)));
        assert!(s(PI - 0.1, PI + 0.1).meets(&s(-PI - 0.1, -PI + 0.1)), "straight behind the eye too");
    }

    /// Straight behind the eye the directions begin again from the other side.
    #[test]
    fn it_goes_all_the_way_round() {
        for k in 0..64 {
            let a = k as f32 / 64.0 * TAU;
            let put = |away: f32, high: f32| {
                let (x, z) = (EYE[0] + a.sin() * away, EYE[2] + a.cos() * away);
                [x - 4.0, 0.0, z - 4.0, x + 4.0, high, z + 4.0]
            };
            let (tree, tower) = (put(40.0, 9.0), put(300.0, 200.0));
            let mut s = Skyline::default();
            [tree, tower].iter().for_each(|b| s.add(EYE, b));
            s.done();
            // The tower is much narrower than the tree in the picture, so the sky is beside it.
            assert!(s.is_behind(EYE, &tower) && s.is_behind(EYE, &tree), "{k}");
            let wall: Vec<Box3> = (-9..=9).map(|w| put_at(a + w as f32 * 0.02, 300.0)).collect();
            wall.iter().for_each(|b| s.add(EYE, b));
            s.done();
            assert!(!s.is_behind(EYE, &tree), "{k}: a wall behind it");
        }
    }

    fn put_at(a: f32, away: f32) -> Box3 {
        let (x, z) = (EYE[0] + a.sin() * away, EYE[2] + a.cos() * away);
        [x - 5.0, 0.0, z - 5.0, x + 5.0, 200.0, z + 5.0]
    }
}
