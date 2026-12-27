//! Doors that only move somebody: into a hall under the ground and out again, as the zones' own rooms have them. E at
//! one makes it dark, and when it gets light one stands on its other side.

use crate::camera::WorldPos;
use crate::reach::{Reach, What};
use glam::Vec3;
use net::Name;
use touch::{Door, EYES};

/// Seconds until the sheet over the picture is black, and those it stays black at least.
const FADES: f64 = 0.2;
const LEAST: f64 = 0.35;
/// No longer than that is waited for the other side: for all of its picture, and for the floor.
const SHARP: f64 = 1.5;
const MOST: f64 = 4.0;
/// The hint stands so many metres over the floor.
const HINT: f32 = 1.9;

/// Where one stands on the other side: the eyes, and the camera's yaw.
pub type There = (WorldPos, f32);

#[derive(Debug, Default)]
pub struct Doors {
    /// Since when it is dark, and where one goes until one has gone.
    going: Option<(f64, Option<There>)>,
    /// What stands over a way in, and over a way out.
    hints: [Option<Name>; 2],
}

impl Doors {
    pub fn new(phone: bool) -> Self {
        let hints = ["Enter", "Leave"].map(|w| Reach::hint_of(w, phone));
        Self {
            hints,
            ..Self::default()
        }
    }

    /// Offers the doors of the zone whose middle is `middle`. `talks`: somebody talks with the player, and E is for
    /// the next line. The press that ends a talk opens no door either: it isn't new any more in the next frame.
    pub fn offer(&self, doors: &[Door], middle: WorldPos, talks: bool, reach: &mut Reach) {
        if talks {
            return;
        }
        for (i, d) in doors.iter().enumerate() {
            let what = if d.out { What::Leave } else { What::Enter };
            let over = |by: f32| middle.moved(d.at + Vec3::Y * by);
            if let Some(word) = self.hints[usize::from(d.out)] {
                reach.offer(what(i as u32), word, d.reach, over(EYES), over(HINT));
            }
        }
    }

    /// Somebody pressed E at one of them, at `now` in seconds. Who is on the way already isn't sent elsewhere.
    pub fn go(&mut self, door: &Door, middle: WorldPos, now: f64) {
        if self.going.is_none() {
            let eyes = middle.moved(door.to + Vec3::Y * EYES);
            self.going = Some((now, Some((eyes, door.facing))));
        }
    }

    /// In each frame, before anybody moves. Returns where one stands from now on, once. `floor` and `picture`: those
    /// round the player are there.
    pub fn step(&mut self, now: f64, floor: bool, picture: bool) -> Option<There> {
        let (since, to) = self.going.as_mut()?;
        let dark = now - *since;
        if dark >= FADES
            && let Some(there) = to.take()
        {
            return Some(there);
        }
        let here = floor && (picture && dark >= LEAST || dark >= SHARP);
        if to.is_none() && (here || dark >= MOST) {
            self.going = None;
        }
        None
    }

    /// Nothing is to be seen, and nobody moves by themselves.
    pub fn is_dark(&self) -> bool {
        self.going.is_some()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const DOOR: Door = Door {
        at: Vec3::new(10.0, 2.0, 0.0),
        reach: 4.0,
        to: Vec3::new(200.0, -70.0, 69.0),
        facing: 1.5,
        out: false,
    };
    fn middle() -> WorldPos {
        WorldPos::new([3, 4], Vec3::ZERO)
    }

    #[test]
    fn it_gets_dark_first_and_light_once_the_other_side_is_there() {
        let mut d = Doors::default();
        assert_eq!(d.step(0.0, true, true), None);
        d.go(&DOOR, middle(), 1.0);
        assert!(d.is_dark());
        assert_eq!(d.step(1.1, true, true), None);
        let (at, yaw) = d.step(1.25, true, true).unwrap();
        let eyes = Vec3::new(200.0, -70.0 + EYES, 69.0);
        assert!(at.from(middle()).distance(eyes) < 1e-3 && yaw == 1.5);
        // Once only, and dark until there is something to see.
        assert_eq!(d.step(2.0, true, false), None);
        assert!(d.is_dark());
        assert_eq!(d.step(2.1, true, true), None);
        assert!(!d.is_dark());
    }

    #[test]
    fn it_waits_longer_for_the_floor_than_for_the_last_detail() {
        for (floor, picture, until) in [(true, false, SHARP), (false, true, MOST)] {
            let mut d = Doors::default();
            d.go(&DOOR, middle(), 0.0);
            assert!(d.step(0.3, floor, picture).is_some());
            d.step(until - 0.1, floor, picture);
            assert!(d.is_dark());
            d.step(until, floor, picture);
            assert!(!d.is_dark());
        }
    }

    #[test]
    fn a_second_press_in_the_dark_changes_nothing_and_it_never_stays_dark() {
        let mut d = Doors::default();
        d.go(&DOOR, middle(), 0.0);
        assert!(d.step(0.3, false, false).is_some());
        d.go(&DOOR, middle(), 0.4);
        assert_eq!(d.step(MOST - 0.1, false, false), None);
        assert!(d.is_dark());
        d.step(MOST, false, false);
        assert!(!d.is_dark());
    }

    #[test]
    fn a_door_is_offered_to_whoever_stands_at_it_and_looks_there() {
        let (mut r, enter) = (Reach::new(0), Some("E Enter".to_owned()));
        for (x, looks, says) in [
            (7.0, Vec3::X, enter),
            (7.0, Vec3::NEG_X, None),
            (5.0, Vec3::X, None),
        ] {
            r.begin(middle().moved(Vec3::new(x, 2.0 + EYES, 0.0)), looks, true);
            Doors::new(false).offer(&[DOOR], middle(), false, &mut r);
            r.choose(0);
            assert_eq!(r.word(), says);
        }
    }
}
