//! What stands against the sky and hasn't its right outline yet stays in mist, and comes out of it once that is there.
//!
//! The mist is decided zone by zone while the player waits to fly, when nobody sees the picture. From the moment they
//! fly it only ever lifts: whatever was seen once stays. A zone right beside the start never has any.

use crate::pos::V3;
use crate::skyline::Sight;

/// Seconds a zone takes to come out.
const LIFTS_S: f32 = 2.5;
/// Mist that is still there after so many seconds of flight lifts, whatever is behind it: a loader may have died.
const LONGEST_S: f32 = 30.0;
/// Nearer to the start than this, in metres, nothing is hidden. And whatever the flight comes near to comes out, so early
/// that at 100 m a second it's done before one is there.
pub(crate) const FROM_M: f32 = 150.0;
const COMES_M: f32 = 450.0;
/// If it wasn't that near from the start: then it must have come so much nearer, as a share.
const COMES: f32 = 0.7;
/// Cells each way from the start that may have mist, and the side of the table that the picture gets. Zones further out
/// are drawn many at a time and have none.
pub(crate) const AROUND: i32 = 7;
pub(crate) const SIDE: i32 = 16;
/// A byte for each of these cells, row by row to the south.
pub type Table = [[u32; 4]; 16];

/// What it takes for each place.
pub(crate) const BYTES: usize = 4 + 1 + 1 + 4 + 8 + 4;

#[derive(Default)]
pub struct Mist {
    /// So much of the picture's height an outline may be wrong by. 0: there is no mist.
    share: f32,
    /// By kind: how many metres its far shape is off.
    pub(crate) errors: Vec<f32>,
    /// By place: 1 is all mist, 0 is none.
    veils: Vec<f32>,
    lifts: Vec<bool>,
    /// By place: it was seen, or began to come out. A short jump, back onto the road or so, doesn't change that.
    seen: Vec<bool>,
    /// By place: the most that an outline was wrong by, in pixels, so far in this round and in the last one.
    worst: Vec<f32>,
    said: Vec<Option<f32>>,
    /// By place: how many metres off it was from the start.
    was: Vec<f32>,
    /// Seconds since the flight began.
    flown: Option<f32>,
    /// The cell where the player waited.
    pub(crate) start: [i32; 2],
    /// Where their eyes were, in metres in it. What had mist from there goes by this place, not by where they are now:
    /// or whatever was seen would go back into mist as one comes down or flies away.
    pub(crate) eye: V3,
    /// And the one where they are.
    pub(crate) here: [i32; 2],
}

impl Mist {
    pub fn new(share: f32, errors: Vec<f32>, places: usize) -> Mist {
        let mut m = Mist { share, errors, ..Default::default() };
        (m.lifts, m.worst) = (vec![false; places], vec![0.0; places]);
        m.anew([0; 2]);
        m
    }

    /// The player was put into this cell. If that is close by, they still see what they saw before.
    pub fn jumped(&mut self, to: [i32; 2], eye: V3) {
        if self.seen.contains(&true) && (0..2).all(|k| (to[k] - self.here[k]).abs() <= 1) {
            self.said.fill(None);
            self.worst.fill(0.0);
        } else {
            self.anew(to);
            self.eye = eye;
        }
    }

    fn anew(&mut self, start: [i32; 2]) {
        let places = self.worst.len();
        (self.flown, self.start, self.here) = (None, start, start);
        (self.seen, self.was) = (vec![false; places], vec![0.0; places]);
        self.veils = vec![if self.share > 0.0 { 1.0 } else { 0.0 }; places];
        self.said = vec![None; places];
        self.lifts.fill(false);
        self.worst.fill(0.0);
    }

    pub fn flies(&mut self, flies: bool) {
        self.flown = if flies { self.flown.or(Some(0.0)) } else { None };
    }

    /// Is there any, or may there still be some?
    pub fn is_on(&self) -> bool {
        self.share > 0.0 && (self.flown.is_none() || self.veils.iter().any(|&v| v > 0.0))
    }

    /// Of this place nobody has to look any more.
    pub fn is_clear(&self, place: usize) -> bool {
        self.flown.is_some() && (self.lifts[place] || self.veils[place] == 0.0)
    }

    pub fn wrong(&mut self, place: usize, px: f32) {
        self.worst[place] = self.worst[place].max(px);
    }

    /// All that is drawn has been looked at once. `counts`: the skyline was known all the while.
    pub fn done(&mut self, counts: bool) {
        for (said, worst) in self.said.iter_mut().zip(&mut self.worst) {
            let px = std::mem::take(worst);
            *said = counts.then_some(px).or(*said);
        }
    }

    /// `sights`: by place, how it stands in the picture's round. None for one that is near or too far off for mist.
    pub fn step(&mut self, dt: f32, rows: f32, sights: &[Option<Sight>]) {
        if !self.is_on() {
            return;
        }
        let most = self.share * rows;
        let late = self.flown.is_some_and(|s| s > LONGEST_S);
        // Most zones are too far off for mist, and a few too near.
        for (i, _) in sights.iter().enumerate().filter(|(_, s)| s.is_none()) {
            match self.flown {
                None => self.veils[i] = 0.0,
                Some(_) => self.lifts[i] = true,
            }
        }
        // Mist has the sky's colours, so whatever is behind a zone in mist waits for it, or there would be a hole in it.
        let mut order: Vec<usize> = (0..sights.len()).filter(|&i| sights[i].is_some() && (self.flown.is_none() || self.veils[i] > 0.0)).collect();
        order.sort_unstable_by(|&a, &b| {
            let away = |i: usize| sights[i].map_or(0.0, |s| s.away);
            away(a).total_cmp(&away(b)).then(a.cmp(&b))
        });
        let mut hidden: Vec<Sight> = Vec::new();
        for i in order {
            let is_out = self.seen[i];
            let near = self.flown.is_some() && sights[i].is_some_and(|s| s.away < COMES_M.min(self.was[i] * COMES));
            let fits = late || near || self.said[i].is_some_and(|px| px <= most);
            let free = is_out || near || fits && sights[i].is_none_or(|s| hidden.iter().all(|h| !h.meets(&s)));
            match self.flown {
                None => {
                    self.veils[i] = if free { 0.0 } else { 1.0 };
                    self.was[i] = sights[i].map_or(0.0, |s| s.away);
                }
                Some(_) => self.lifts[i] = free,
            }
            if !free {
                hidden.extend(sights[i]);
            }
        }
        if let Some(flown) = &mut self.flown {
            *flown += dt;
            for i in 0..sights.len() {
                self.seen[i] |= self.lifts[i] || self.veils[i] == 0.0;
            }
            for (veil, _) in self.veils.iter_mut().zip(&self.lifts).filter(|(_, lifts)| **lifts) {
                *veil = (*veil - dt / LIFTS_S).max(0.0);
            }
        }
    }

    /// 0 to 255 for a place. It begins and ends gently.
    pub fn amount(&self, place: usize) -> u8 {
        let v = self.veils[place];
        (v * v * (3.0 - 2.0 * v) * 255.0).ceil() as u8
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROWS: f32 = 1000.0;
    const DT: f32 = 1.0 / 60.0;

    fn sight(from: f32, to: f32, away: f32) -> Option<Sight> {
        Some(Sight { from, to, away })
    }

    /// Three zones: one near by, one far to the left and one far to the right.
    fn three() -> ([Option<Sight>; 3], Mist) {
        ([None, sight(-1.0, -0.5, 700.0), sight(0.5, 1.0, 900.0)], Mist::new(0.01, vec![], 3))
    }

    fn round(m: &mut Mist, px: [f32; 3]) {
        px.into_iter().enumerate().for_each(|(i, px)| m.wrong(i, px));
        m.done(true);
    }

    #[test]
    fn only_what_is_wrong_and_far_waits_in_mist_and_it_comes_out_slowly() {
        let (sights, mut m) = three();
        m.done(false);
        m.step(DT, ROWS, &sights);
        assert_eq!([0, 1, 2].map(|i| m.amount(i)), [0, 255, 255], "nobody has looked yet");
        round(&mut m, [90.0, 3.0, 50.0]);
        m.step(DT, ROWS, &sights);
        assert_eq!([0, 1, 2].map(|i| m.amount(i)), [0, 0, 255]);
        m.flies(true);
        for _ in 0..300 {
            m.step(DT, ROWS, &sights);
        }
        assert_eq!(m.amount(2), 255, "it waits for its shape");
        round(&mut m, [0.0, 0.0, 9.0]);
        let (mut before, mut steps) = (255, 0);
        while m.amount(2) > 0 {
            m.step(DT, ROWS, &sights);
            assert!(m.amount(2) <= before && before - m.amount(2) <= 4, "from {before} to {}", m.amount(2));
            (before, steps) = (m.amount(2), steps + 1);
        }
        assert!((140..=152).contains(&steps), "{steps} pictures");
        assert!(!m.is_on());
    }

    #[test]
    fn what_was_seen_once_never_goes_back() {
        let (sights, mut m) = three();
        round(&mut m, [0.0, 0.0, 50.0]);
        m.step(DT, ROWS, &sights);
        m.flies(true);
        round(&mut m, [500.0, 500.0, 5.0]);
        m.step(DT, ROWS, &sights);
        let half = m.amount(2);
        for _ in 0..30 {
            round(&mut m, [500.0; 3]);
            m.flies(true);
            m.step(DT, ROWS, &sights);
        }
        assert_eq!([m.amount(0), m.amount(1)], [0, 0]);
        assert!(m.amount(2) < half, "and what has begun to come out goes on");
    }

    #[test]
    fn a_short_jump_hides_nothing_that_was_seen() {
        let (sights, mut m) = three();
        round(&mut m, [0.0, 0.0, 50.0]);
        m.step(DT, ROWS, &sights);
        m.flies(true);
        m.step(DT, ROWS, &sights);
        m.jumped([1, 0], [0.0; 3]);
        m.flies(false);
        m.step(DT, ROWS, &sights);
        assert_eq!([0, 1, 2].map(|i| m.amount(i)), [0, 0, 255], "what waited goes on waiting");
        round(&mut m, [0.0, 90.0, 0.0]);
        m.step(DT, ROWS, &sights);
        m.flies(true);
        m.step(DT, ROWS, &sights);
        assert_eq!([1, 2].map(|i| m.amount(i)), [0, 0]);
        m.jumped([5, 0], [0.0; 3]);
        m.step(DT, ROWS, &sights);
        assert_eq!([1, 2].map(|i| m.amount(i)), [255, 255], "far off all is new");
    }

    #[test]
    fn whatever_is_behind_mist_comes_after_it() {
        let (mut sights, mut m) = three();
        sights[2] = sight(-0.7, 0.0, 900.0);
        round(&mut m, [0.0, 50.0, 0.0]);
        m.step(DT, ROWS, &sights);
        assert_eq!([1, 2].map(|i| m.amount(i)), [255, 255], "the one in front would cut a hole in it");
        m.flies(true);
        round(&mut m, [0.0, 0.0, 0.0]);
        (0..10).for_each(|_| m.step(DT, ROWS, &sights));
        assert!(m.amount(1) < 255 && m.amount(2) < 255);
        // The other way round nothing waits.
        let (mut sights, mut m) = three();
        sights[2] = sight(-0.7, 0.0, 900.0);
        round(&mut m, [0.0, 0.0, 50.0]);
        m.step(DT, ROWS, &sights);
        assert_eq!([1, 2].map(|i| m.amount(i)), [0, 255]);
    }

    #[test]
    fn what_one_flies_up_to_comes_out_whatever_it_is() {
        let (mut sights, mut m) = three();
        round(&mut m, [0.0, 50.0, 50.0]);
        m.step(DT, ROWS, &sights);
        m.flies(true);
        m.step(DT, ROWS, &sights);
        sights[2] = sight(0.5, 1.0, 440.0);
        for _ in 0..160 {
            m.step(DT, ROWS, &sights);
        }
        assert_eq!([1, 2].map(|i| m.amount(i)), [255, 0]);
        // One that stood that near from the start waits for its shape like all others.
        let (mut sights, mut m) = three();
        sights[1] = sight(-1.0, -0.5, 360.0);
        round(&mut m, [0.0, 50.0, 50.0]);
        m.step(DT, ROWS, &sights);
        m.flies(true);
        (0..200).for_each(|_| m.step(DT, ROWS, &sights));
        assert_eq!(m.amount(1), 255);
    }

    #[test]
    fn it_never_stays_for_good_and_begins_anew_elsewhere() {
        let (sights, mut m) = three();
        round(&mut m, [50.0; 3]);
        m.flies(true);
        for _ in 0..60 * 33 {
            m.step(DT, ROWS, &sights);
        }
        assert_eq!([1, 2].map(|i| m.amount(i)), [0, 0]);
        m.jumped([4, 4], [0.0; 3]);
        m.step(DT, ROWS, &sights);
        assert_eq!([0, 1, 2].map(|i| m.amount(i)), [0, 255, 255]);
        let mut off = Mist::new(0.0, vec![], 3);
        off.step(DT, ROWS, &sights);
        assert!(!off.is_on() && off.amount(1) == 0);
    }
}
