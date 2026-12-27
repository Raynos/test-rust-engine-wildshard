//! When leaving out hidden things is worth its time. The picture is the same with and without, as
//! long as the card's lists have room for all of it. So it may come and go where they do.

/// Clusters it has to save, or it costs more than it gains.
const WORTH: u32 = 15_000;
/// With the fullest list fuller than this it is always on: what it saves may be all that keeps
/// the zone around the camera from falling off the end.
const FULL: f32 = 0.5;
/// While off, it tries a single frame in so many.
const TRY_EVERY: u64 = 30;
/// A copy or a plant has about so many clusters.
const OF_A_COPY: u32 = 2;

#[derive(Debug)]
pub struct Hiding {
    pays: bool,
    full: bool,
    /// One bit for each of the last 64 frames: was it on?
    was_on: u64,
}

impl Default for Hiding {
    fn default() -> Self {
        Hiding {
            pays: true,
            full: true,
            was_on: 0,
        }
    }
}

impl Hiding {
    /// The camera is somewhere else all at once, and nobody knows how much there is.
    pub fn jumped(&mut self) {
        (self.pays, self.was_on) = (true, 0);
    }

    /// Whether to leave hidden things out of this frame.
    pub fn now(&mut self, frame: u64) -> bool {
        let on = self.pays || self.full || frame.is_multiple_of(TRY_EVERY);
        let bit = 1 << (frame % 64);
        self.was_on = self.was_on & !bit | if on { bit } else { 0 };
        on
    }

    /// What the card counted in a frame, a few frames later. `full` is how much of its fullest
    /// list was in use.
    pub fn counted(&mut self, frame: u64, clusters: u32, copies: u32, full: f32) {
        self.full = full > FULL;
        if self.was_on >> (frame % 64) & 1 == 0 {
            return;
        }
        let saved = clusters + copies * OF_A_COPY;
        // A little less is enough to stay on, or it would come and go at the limit.
        self.pays = saved > if self.pays { WORTH * 3 / 4 } else { WORTH };
    }
}

/// The same for what hides things on top of what the land does. How much it saves only shows beside a frame without it. So now
/// and then one frame goes the other way.
#[derive(Debug)]
pub struct Trial {
    /// While on, a single frame in so many goes without.
    leaves: u64,
    /// While off, so many frames in a row have it when it is tried.
    tries: u64,
    /// Clusters it has to save to come, and to stay: less, or it would come and go near the limit.
    worth: [u32; 2],
    pays: bool,
    /// One bit for each of the last 64 frames: was it on?
    was_on: u64,
    /// The newest frame that was counted, and its clusters.
    last: Option<(u64, u32)>,
}

/// While off, a single frame in so many has them.
const COME_EVERY: u64 = 60;
/// Frames this near to each other show the same.
const NEAR_BY: u64 = 4;

impl Trial {
    /// Trunks, rocks and houses: `gpu::trunks`.
    pub fn of_trunks() -> Trial {
        // Some ten seconds.
        Trial { leaves: 600, tries: 1, worth: [WORTH, WORTH / 2], pays: true, was_on: 0, last: None }
    }

    /// The world in two passes: `View::two_passes`. The first frame has no names to go by yet, so three are tried. What the
    /// card has to keep between the passes costs about as much as 17,000 clusters: docs/two-passes.md.
    pub fn of_passes() -> Trial {
        Trial { leaves: 120, tries: 3, worth: [30_000, 20_000], ..Trial::of_trunks() }
    }

    /// Which frames had it stays known: some of them are still being counted.
    pub fn jumped(&mut self) {
        (self.pays, self.last) = (true, None);
    }

    pub fn now(&mut self, frame: u64) -> bool {
        let (every, tries) = if self.pays { (self.leaves, 1) } else { (COME_EVERY, self.tries) };
        let on = self.pays != (frame % every < tries);
        let bit = 1 << (frame % 64);
        self.was_on = self.was_on & !bit | if on { bit } else { 0 };
        on
    }

    pub fn was_on(&self, frame: u64) -> bool {
        self.was_on >> (frame % 64) & 1 != 0
    }

    /// What the card drew in a frame, a few frames later. `hiding`: the land hid things in it, or nothing did.
    pub fn counted(&mut self, frame: u64, clusters: u32, hiding: bool) {
        if !hiding {
            self.last = None;
            return;
        }
        if let Some((before, then)) = self.last.replace((frame, clusters))
            && frame.saturating_sub(before) <= NEAR_BY
            && self.was_on(frame) != self.was_on(before)
            // What needs more than one frame to show what it can do is judged by its last one, not by its first.
            && (self.tries == 1 || !self.was_on(frame))
        {
            let saved = if self.was_on(frame) { then.saturating_sub(clusters) } else { clusters.saturating_sub(then) };
            self.pays = saved > self.worth[self.pays as usize];
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trunks_stay_on_only_where_they_save_enough() {
        let mut t = Trial::of_trunks();
        let mut on = 0;
        let mut stand = |t: &mut Trial, frames: std::ops::Range<u64>, without: u32, with: u32| {
            on = 0;
            for f in frames {
                on += t.now(f) as u32;
                if f >= 3 {
                    let was = t.was_on >> ((f - 3) % 64) & 1 != 0;
                    t.counted(f - 3, if was { with } else { without }, true);
                }
            }
            on
        };
        // Pine Hollow's wood, Driftwood's camp, and the wood again.
        assert_eq!(stand(&mut t, 1..1201, 180_000, 138_600), 1198);
        t.jumped();
        assert!(stand(&mut t, 1201..2401, 19_444, 19_390) < 620);
        assert_eq!(stand(&mut t, 2401..3601, 19_444, 19_390), 20);
        assert!(stand(&mut t, 3601..4801, 180_000, 138_600) > 1190);
        // Between the two limits they stay as they are.
        assert!(stand(&mut t, 4801..6001, 100_000, 90_000) > 1190);
        assert!(stand(&mut t, 6001..7201, 100_000, 93_000) < 620);
        assert_eq!(stand(&mut t, 7201..8401, 100_000, 90_000), 20);
    }

    #[test]
    fn two_passes_come_where_much_is_hidden_though_the_first_of_them_knows_no_names() {
        let mut t = Trial::of_passes();
        let mut stand = |frames: std::ops::Range<u64>, without: u32, with: u32| {
            let mut on = 0;
            for f in frames {
                on += t.now(f) as u32;
                if f >= 3 {
                    let drew = |t: &Trial, f: u64| if t.was_on(f) && t.was_on(f - 1) { with } else { without };
                    let count = drew(&t, f - 3 + u64::from(f == 3));
                    t.counted(f - 3, count, true);
                }
            }
            on
        };
        // Brasscap's street, Pine Hollow's wood, the canyon, and the street again.
        assert!(stand(1..1201, 8_459, 7_460) < 190);
        assert_eq!(stand(1201..1801, 8_459, 7_460), 30);
        assert!(stand(1801..3001, 141_000, 42_150) > 1130);
        assert!(stand(3001..4201, 167_000, 78_700) > 1180);
        assert!(stand(4201..5401, 8_459, 7_460) < 190);
    }

    #[test]
    fn it_stays_on_only_where_it_pays() {
        let mut h = Hiding::default();
        let mut on = 0;
        let mut fly = |h: &mut Hiding, frames: std::ops::Range<u64>, saved: u32| {
            on = 0;
            for f in frames {
                on += h.now(f) as u32;
                if f >= 3 {
                    h.counted(f - 3, saved, 0, 0.3);
                }
            }
            on
        };
        assert!(fly(&mut h, 1..601, 40_000) > 560);
        assert!(fly(&mut h, 601..1201, 100) < 30);
        assert!(
            fly(&mut h, 1201..1801, WORTH - 1) < 25,
            "just below the limit"
        );
        assert!(fly(&mut h, 1801..2401, 40_000) > 560);
    }

    #[test]
    fn it_is_on_from_the_first_frame_where_much_may_be_seen() {
        let mut h = Hiding::default();
        assert!(h.now(1));
        h.counted(1, 0, 0, 0.3);
        assert!(!h.now(2));
        h.counted(2, 0, 0, 0.6);
        assert!(h.now(3), "the lists fill up");
        h.counted(3, 0, 0, 0.3);
        assert!(!h.now(4));
        h.jumped();
        assert!(h.now(5));
        // This was drawn before the jump.
        h.counted(4, 0, 0, 0.3);
        assert!(h.now(6));
    }
}
