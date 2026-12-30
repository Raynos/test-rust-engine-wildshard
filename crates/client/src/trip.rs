//! The way to another place on a computer with fixed stores. The graphics driver keeps the room that the fullest picture of the place
//! before took, and only a new device gives it back: 520 MB of 1,702 in 0.6 s, counted on 30 December 2026 in the middle of a city.
//!
//! So the order is: the still picture comes up over the last one drawn, and nothing goes to the card any more. Once it covers all, the old
//! device goes with all it has, and only then comes a new one and loads the new place. Whoever loads first and gives back later
//! holds both at once: 2,180 MB in the second of the tap.

/// `In::Unseen` while the still picture fades in. The camera is at the other place already, but the canvas keeps the last picture of the
/// old place, or one would see the other half made.
pub const UNDER_WAY: i32 = 2;

/// So long the device has to finish what is under way before it goes anyway.
const FINISHES_MS: f64 = 500.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    /// A picture like any other.
    Goes,
    /// Nothing goes to the card, and nothing of the new place is asked for.
    Holds,
    /// Now the device goes.
    Changes,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Trip {
    /// This device has drawn a picture. One that hasn't has nothing to give back.
    drew: bool,
    waits: bool,
    /// Since when the still picture covers all.
    covered: Option<f64>,
}

impl Trip {
    pub fn drew(&mut self) {
        self.drew = true;
    }

    /// Somebody has put the camera elsewhere. `over`: what `In::Unseen` says. Without a still picture over it, it isn't a trip.
    pub fn begins(&mut self, over: i32) {
        self.waits |= self.drew && over != 0;
    }

    /// Before each picture. `open`: so many are still under way at the card.
    pub fn step(&mut self, over: i32, open: u64, now: f64) -> Step {
        if !self.waits || over == 0 {
            (self.waits, self.covered) = (false, None);
            return Step::Goes;
        }
        if over == UNDER_WAY {
            self.covered = None;
            return Step::Holds;
        }
        let since = *self.covered.get_or_insert(now);
        if open > 0 && now - since < FINISHES_MS {
            return Step::Holds;
        }
        *self = Trip::default();
        Step::Changes
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn flown() -> Trip {
        let mut t = Trip::default();
        t.drew();
        t
    }

    #[test]
    fn the_device_goes_once_the_still_picture_covers_all_and_the_card_is_done() {
        let mut t = flown();
        assert_eq!(t.step(UNDER_WAY, 2, 0.0), Step::Goes, "the open map is no trip");
        t.begins(UNDER_WAY);
        assert_eq!(t.step(UNDER_WAY, 2, 10.0), Step::Holds);
        assert_eq!(t.step(UNDER_WAY, 0, 600.0), Step::Holds, "one would see it go");
        assert_eq!(t.step(1, 1, 700.0), Step::Holds);
        assert_eq!(t.step(1, 0, 716.0), Step::Changes);
        assert_eq!(t.step(1, 0, 732.0), Step::Goes, "once for each trip");
    }

    #[test]
    fn a_card_that_never_says_it_is_done_is_not_waited_for() {
        let mut t = flown();
        t.begins(1);
        assert_eq!(t.step(1, 1, 1_000.0), Step::Holds);
        assert_eq!(t.step(1, 1, 1_000.0 + FINISHES_MS), Step::Changes);
    }

    #[test]
    fn a_second_tap_before_the_new_device_has_drawn_makes_no_third() {
        let mut t = flown();
        t.begins(1);
        assert_eq!(t.step(1, 0, 0.0), Step::Changes);
        t.begins(1);
        assert_eq!(t.step(1, 0, 16.0), Step::Goes);
        t.drew();
        t.begins(1);
        assert_eq!(t.step(1, 0, 32.0), Step::Changes, "and the next trip has its own");
    }

    #[test]
    fn nothing_changes_where_somebody_looks_on_or_nothing_was_drawn() {
        let mut t = flown();
        t.begins(0);
        assert_eq!(t.step(1, 0, 0.0), Step::Goes);
        let mut first = Trip::default();
        first.begins(1);
        assert_eq!(first.step(1, 0, 0.0), Step::Goes);
        t.begins(UNDER_WAY);
        assert_eq!(t.step(0, 0, 5.0), Step::Goes, "given up on the way");
        assert_eq!(t.step(1, 0, 9.0), Step::Goes);
    }
}
