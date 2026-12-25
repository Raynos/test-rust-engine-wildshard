//! Which kinds of zones sleep. What the page knows of an open one is up to 3 MB: the text of its shaders, what its
//! shapes cost, tables of colours. Without this it all stayed until the page was closed, for each kind that was ever
//! near. A kind that sleeps keeps only its box, its light and other small things: `Facts::rest`.
//!
//! It sleeps once it has been out of use for a while and far away, and wakes as soon as it gets any seat for more than
//! its file, or comes into the 5 x 5. So between waking and sleeping lie two rows of zones and ten seconds, and whoever
//! walks to and fro over a border does neither.

use crate::needs::SEATS;
use stream::seats::TABLES;

/// Cells on each side of the camera's in which nobody falls asleep. They wake within [`crate::order::AROUND`].
pub const STAYS: u32 = 3;
/// Seconds out of use until a kind sleeps.
const AFTER: f64 = 10.0;
/// A loader that hasn't sent the facts after so many seconds is asked again.
const AGAIN: f64 = 5.0;
/// Kinds looked at in a frame, however many there are.
const LOOKS: usize = 2;

pub struct Naps {
    /// By kind: when it was last in use. Infinite until somebody has looked at it.
    used: Vec<f64>,
    asleep: Vec<bool>,
    /// Who shall wake, and when a loader was asked for its facts.
    asked: Vec<(u32, f64)>,
    next: usize,
    /// How many sleep, and how often one woke so far.
    pub count: u32,
    pub woken: u32,
}

/// In a world whose kinds all have a seat nobody ever sleeps, and no list is folded.
pub fn all_sit(kinds: usize) -> bool {
    kinds <= SEATS[TABLES] as usize
}

impl Naps {
    pub fn new(kinds: usize) -> Naps {
        Naps {
            used: vec![f64::INFINITY; kinds],
            asleep: vec![false; kinds],
            asked: Vec::new(),
            next: 0,
            count: 0,
            woken: 0,
        }
    }

    pub fn may_be(&self) -> bool {
        !all_sit(self.used.len())
    }

    pub fn is_asleep(&self, kind: u32) -> bool {
        self.asleep[kind as usize]
    }

    /// The kinds to look at in this frame.
    pub fn round(&mut self) -> impl Iterator<Item = u32> + use<> {
        let (all, from) = (self.used.len(), self.next);
        let count = if self.may_be() { LOOKS } else { 0 };
        self.next = (from + count) % all.max(1);
        (0..count).map(move |i| ((from + i) % all) as u32)
    }

    pub fn used(&mut self, kind: u32, now: f64) {
        self.used[kind as usize] = now;
    }

    /// Whether this kind falls asleep now. `in_use`: somebody needs it, or it is near.
    pub fn sleeps(&mut self, kind: u32, in_use: bool, now: f64) -> bool {
        let k = kind as usize;
        if in_use || self.used[k].is_infinite() {
            self.used[k] = now;
        }
        if self.asleep[k] || now - self.used[k] < AFTER {
            return false;
        }
        self.asleep[k] = true;
        self.count += 1;
        true
    }

    /// Somebody needs it. True if a loader has to be asked for its facts.
    pub fn wake(&mut self, kind: u32, now: f64) -> bool {
        self.used(kind, now);
        let asks = self.is_asleep(kind) && !self.asked.iter().any(|a| a.0 == kind);
        if asks {
            self.asked.push((kind, now));
        }
        asks
    }

    /// Whose facts haven't come for so long that a loader is asked again.
    pub fn overdue(&mut self, now: f64) -> Option<u32> {
        let late = self.asked.iter_mut().find(|a| now - a.1 >= AGAIN)?;
        late.1 = now;
        Some(late.0)
    }

    /// Its facts are here. False if it doesn't sleep.
    pub fn woke(&mut self, kind: u32, now: f64) -> bool {
        self.asked.retain(|a| a.0 != kind);
        if !std::mem::take(&mut self.asleep[kind as usize]) {
            return false;
        }
        self.used(kind, now);
        self.count -= 1;
        self.woken += 1;
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::order::AROUND;

    /// A world with one kind in each cell of a row. Somebody is in cell `at(second)`. Returns how many slept at the
    /// most, how many woke, and how many slept at the end.
    fn walk(kinds: usize, seconds: usize, at: impl Fn(f64) -> f64) -> (u32, u32, u32) {
        let (mut naps, mut most) = (Naps::new(kinds), 0);
        for frame in 0..seconds * 120 {
            let now = frame as f64 / 120.0;
            let here = at(now).floor() as i32;
            for kind in 0..kinds as u32 {
                if (kind as i32 - here).abs() <= AROUND && naps.wake(kind, now) {
                    assert!(naps.woke(kind, now));
                }
            }
            for kind in naps.round() {
                let is_near = (kind as i32 - here).unsigned_abs() <= STAYS;
                naps.sleeps(kind, is_near, now);
            }
            for near in here - AROUND..=here + AROUND {
                let slept = usize::try_from(near).is_ok_and(|k| naps.asleep.get(k) == Some(&true));
                assert!(!slept, "{near} sleeps in the 5 x 5 round {here}");
            }
            most = most.max(naps.count);
        }
        (most, naps.woken, naps.count)
    }

    #[test]
    fn what_is_far_away_and_out_of_use_sleeps() {
        // Standing still among 100: all but the seven in reach.
        assert_eq!(walk(100, 20, |_| 50.0), (93, 0, 93));
        // Once past all of them: each woke once, but for those that were near at the start.
        let (_, woken, asleep) = walk(100, 200, |s| s / 2.0);
        assert!((90..=97).contains(&woken), "{woken}");
        assert!(asleep >= 86, "{asleep}");
    }

    #[test]
    fn to_and_fro_over_a_border_wakes_nobody() {
        for every in [0.3, 2.0, 15.0, 60.0] {
            // Whoever sleeps after half a minute sleeps on, and nobody else does.
            let (_, woken, _) = walk(100, 600, |s| 50.0 + (s / every) as u64 as f64 % 2.0);
            assert_eq!(woken, 0, "a step every {every} s");
        }
        // Even over two rows of zones it is once each way for those at the ends, and only after ten seconds away.
        let (_, woken, _) = walk(100, 120, |s| 50.0 + 4.0 * ((s / 6.0) as u64 % 2) as f64);
        assert_eq!(woken, 0, "back before the ten seconds are over");
    }

    #[test]
    fn a_world_whose_kinds_all_sit_never_sleeps() {
        assert_eq!(walk(10, 60, |_| 0.0), (0, 0, 0));
        assert_eq!(walk(SEATS[TABLES] as usize, 60, |_| 0.0), (0, 0, 0));
    }

    #[test]
    fn who_isnt_answered_asks_again_and_a_second_answer_is_none() {
        let mut naps = Naps::new(100);
        assert!(!naps.wake(7, 1.0), "it is awake");
        assert!(!naps.sleeps(8, false, 99.0), "its time begins with the first look");
        assert!(!naps.sleeps(7, false, 10.9));
        assert!(naps.sleeps(7, false, 11.0) && naps.is_asleep(7));
        assert!(naps.wake(7, 12.0) && !naps.wake(7, 13.0), "one question is enough");
        assert_eq!((naps.overdue(16.9), naps.overdue(17.0)), (None, Some(7)));
        assert_eq!(naps.overdue(17.1), None);
        assert!(naps.woke(7, 18.0) && !naps.woke(7, 18.1));
        assert_eq!((naps.count, naps.woken, naps.overdue(99.0)), (0, 1, None));
    }
}
