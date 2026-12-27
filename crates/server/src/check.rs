//! Is it possible that somebody who was there is here now? Everybody moves by their own computer's word, and
//! this only keeps that word within what a body and a board can do.

use net::State;

/// Metres a second that a word may tell of: a board does 40 level, a fall 60, and the blasts among floating islands throw
/// one 43.5 level and 46 up.
const LEVEL: f32 = 45.0;
const UP: f32 = 50.0;
const DOWN: f32 = 62.0;
/// What may be used up in a second is more, by this factor: a word that came quickly after a slow one tells of
/// a longer way than there was time for here, and that must not hold somebody up for long.
const SPARE: f32 = 1.25;
/// Seconds for which way that wasn't used is kept, and with which one begins.
const SAVED_S: f32 = 1.0;
const BEGINS_S: f32 = 0.3;
/// Metres that are always allowed at once: up a step, or out of a wall.
const FREE: f32 = 3.0;
/// Another place at once is right too: whoever fell out of the world is put back, and whoever flew steps out
/// anywhere. But only this often, in seconds.
const LEAPS_S: f32 = 3.0;
/// The world's half width in cells, and the heights in it.
const HALF: i32 = 40;
const HEIGHTS: [f32; 2] = [-299.0, 355.0];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Verdict {
    #[default]
    Right,
    /// Another place at once.
    Leap,
    /// They stay where they were.
    Refused,
}

/// What somebody has left to use up: metres level, up and down, and seconds until the next leap.
#[derive(Clone, Copy, Debug, Default)]
pub struct Check {
    left: [f32; 3],
    leap_in: f32,
}

const SPEEDS: [f32; 3] = [LEVEL, UP, DOWN];

impl Check {
    pub fn new() -> Self {
        Self {
            left: SPEEDS.map(|s| s * BEGINS_S + FREE),
            leap_in: 0.0,
        }
    }

    /// `dt`: seconds on our own clock since the last word. The other's clock could say anything.
    pub fn go(&mut self, was: Option<&State>, is: &State, dt: f32) -> Verdict {
        let dt = dt.clamp(0.0, 60.0);
        for (left, speed) in self.left.iter_mut().zip(SPEEDS) {
            *left = (*left + speed * SPARE * dt).min(speed * SAVED_S + FREE);
        }
        self.leap_in = (self.leap_in - dt).max(0.0);
        let [x, y, z] = is.velocity;
        let is_there = is.cell.iter().all(|c| c.abs() <= HALF)
            && (HEIGHTS[0]..HEIGHTS[1]).contains(&is.feet[1])
            && x.hypot(z) <= LEVEL
            && (-DOWN..UP).contains(&y);
        if !is_there {
            return Verdict::Refused;
        }
        let way = was.map_or([f32::MAX; 3], |was| is.from(was));
        let used = [way[0].hypot(way[2]), way[1].max(0.0), (-way[1]).max(0.0)];
        if used.iter().zip(self.left).all(|(used, left)| *used <= left) {
            for (left, used) in self.left.iter_mut().zip(used) {
                *left -= used;
            }
            return Verdict::Right;
        }
        if self.leap_in > 0.0 {
            return Verdict::Refused;
        }
        *self = Self {
            leap_in: LEAPS_S,
            ..Self::new()
        };
        Verdict::Leap
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(x: f32, y: f32) -> State {
        State {
            feet: [x, y, 0.0],
            ..State::default()
        }
        .settled()
    }

    /// Goes at so many metres a second for `seconds`, told every so many. How often each verdict came.
    fn ride(speed: [f32; 2], every: f32, seconds: f32) -> [u32; 3] {
        let (mut c, mut was, mut t, mut n) = (Check::new(), at(0.0, 0.0), 0.0, [0; 3]);
        while t < seconds {
            t += every;
            let is = at(speed[0] * t, speed[1] * t);
            let v = c.go(Some(&was), &is, every);
            n[v as usize] += 1;
            if v != Verdict::Refused {
                was = is;
            }
        }
        n
    }

    #[test]
    fn what_a_board_and_a_fall_do_is_right() {
        assert_eq!(ride([40.0, 0.0], 0.05, 60.0)[1..], [0, 0]);
        assert_eq!(ride([40.0, -60.0], 0.05, 4.0)[1..], [0, 0]);
        assert_eq!(ride([10.0, 14.0], 0.05, 20.0)[1..], [0, 0]);
        assert_eq!(ride([43.5, 46.0], 0.05, 6.0)[1..], [0, 0]);
    }

    #[test]
    fn a_line_that_hangs_is_forgiven() {
        let mut c = Check::new();
        let was = at(0.0, 0.0);
        // Nothing for 0.6 s, and then all of it within a moment.
        assert_eq!(c.go(Some(&was), &at(2.0, 0.0), 0.6), Verdict::Right);
        for i in 1..12 {
            let v = c.go(
                Some(&at(i as f32 * 2.0, 0.0)),
                &at(i as f32 * 2.0 + 2.0, 0.0),
                0.0,
            );
            assert_eq!(v, Verdict::Right, "{i}");
        }
    }

    #[test]
    fn who_is_too_fast_leaps_and_mostly_stands() {
        let [right, leaps, refused] = ride([80.0, 0.0], 0.05, 30.0);
        assert!((9..=11).contains(&leaps), "{leaps}");
        assert!(refused > 3 * right, "{right} {refused}");
    }

    #[test]
    fn nobody_is_out_of_the_world_or_as_fast_as_they_like() {
        let was = at(0.0, 0.0);
        let far = State {
            cell: [41, 0],
            ..State::default()
        };
        let fast = State {
            velocity: [60.0, 0.0, 0.0],
            ..State::default()
        };
        for is in [far, fast, at(0.0, 355.2)] {
            assert_eq!(Check::new().go(Some(&was), &is, 1.0), Verdict::Refused);
        }
        assert_eq!(
            Check::new().go(None, &was, 0.0),
            Verdict::Leap,
            "the first word"
        );
    }
}
