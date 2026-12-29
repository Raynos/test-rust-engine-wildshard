//! When leaving out hidden things is worth its time. The picture is the same with and without, as
//! long as the card's lists have room for all of it. So it may come and go where they do.

use crate::camera::WorldPos;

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
    /// While on, a single frame in so many goes without. 0: none does, and `hides` says when it leaves.
    leaves: u64,
    /// With so many clusters in the newest frame that had it, none goes without, as if it paid. That one frame would have the most
    /// corners of all, and the driver never gives back the room it took for them: in a dense wood up to 250 MB for one frame.
    heavy: u32,
    /// Clusters of the newest frame with it.
    with: u32,
    /// While off, so many frames in a row have it when it is tried.
    tries: u64,
    /// Clusters it has to save to come, and to stay: less, or it would come and go near the limit.
    worth: [u32; 2],
    /// And so large a share of all that would be drawn without it.
    share: [f32; 2],
    pays: bool,
    /// One bit for each of the last 64 frames: was it on?
    was_on: u64,
    /// The newest frame that was counted, and its clusters.
    last: Option<(u64, u32)>,
    /// With fewer clusters than this it isn't even tried: it could never save enough.
    least: u32,
    /// Clusters of the newest frame without it.
    without: u32,
    /// So many frames from one try to the next, and the frame at which the next one begins. Longer after each that was judged and
    /// saved too little: what two passes keep has to be made for a try.
    waits: u64,
    next: u64,
    /// Clusters without it when it last saved too little. With many more it is worth another try at once.
    failed: u32,
    /// The first frame of those in a row that have it.
    began: Option<u64>,
}

/// While off, a single frame in so many has them.
const COME_EVERY: u64 = 60;
/// The longest wait between two tries of what gets tried less and less.
const LONGEST: u64 = 7_680;
/// Frames this near to each other show the same.
const NEAR_BY: u64 = 4;

impl Trial {
    /// Trunks, rocks and houses: `gpu::trunks`.
    pub fn of_trunks() -> Trial {
        // Some ten seconds.
        Trial { leaves: 600, heavy: 45_000, with: u32::MAX, tries: 1, worth: [WORTH, WORTH / 2], share: [0.0; 2], pays: true, was_on: 0, last: None, least: 0, without: 0, waits: COME_EVERY, next: 0, failed: 0, began: None }
    }

    /// The world in two passes: `View::two_passes`. The first frame has no names to go by yet, so three are tried. While they
    /// are on, no frame goes without for a trial: it has up to three times as many corners, and the driver never gives back the room
    /// it took for them. The second pass costs about as much as 50,000 clusters. On an M5 Max with release 60.2, at 0.7 of 3456 x 2234,
    /// it took 0.6 to 0.7 ms more in two places where it saved 16,000 of 170,000 clusters, and 1.4 and 1.5 ms less in two where it saved
    /// 114,000 of 162,000 and 143,000 of 210,000.
    pub fn of_passes() -> Trial {
        Trial { leaves: 0, tries: 3, worth: [55_000, 45_000], share: [0.4, 0.33], pays: false, least: 60_000, ..Trial::of_trunks() }
    }

    /// Which frames had it stays known: some of them are still being counted.
    pub fn jumped(&mut self) {
        (self.pays, self.last, self.began, self.with) = (true, None, None, u32::MAX);
    }

    /// Here nothing is known yet, so what failed before says nothing: the next try comes at once, and those after it soon.
    pub fn begins_anew(&mut self) {
        self.failed = 0;
    }

    pub fn now(&mut self, frame: u64) -> bool {
        let on = match self.pays {
            true => self.leaves == 0 || self.with >= self.heavy || !frame.is_multiple_of(self.leaves),
            false if self.least == 0 => frame % COME_EVERY < self.tries,
            false => self.tries_now(frame),
        };
        let bit = 1 << (frame % 64);
        self.was_on = self.was_on & !bit | if on { bit } else { 0 };
        self.began = on.then(|| self.began.unwrap_or(frame));
        on
    }

    /// So many clusters were left out for what stands in front of them in a frame, not for the land: `GpuSample::hidden_in_cull`. A few
    /// of them would have been without it too, and where it comes it saves more than it needs to stay. With too few it leaves. Its first
    /// frames don't know yet what hides.
    pub fn hides(&mut self, frame: u64, clusters: u32, hidden: u32) {
        let knows = self.began.is_some_and(|began| frame >= began + self.tries);
        if self.pays && self.leaves == 0 && knows && self.was_on(frame) && !self.enough(hidden, clusters + hidden, true) {
            (self.pays, self.next, self.failed) = (false, frame + COME_EVERY, clusters + hidden);
        }
    }

    /// Whether a try falls on this frame. One that nobody could judge, since the card's counts of it got lost, is soon made again:
    /// only `counted` makes the wait longer.
    fn tries_now(&mut self, frame: u64) -> bool {
        if self.without < self.least {
            return false;
        }
        if self.without > self.failed / 2 * 3 {
            (self.waits, self.next, self.failed) = (COME_EVERY, frame, self.without);
        }
        if frame >= self.next + self.tries {
            self.next = frame + COME_EVERY;
        }
        frame >= self.next
    }

    /// Whether saving so many of so many clusters is enough for it to come, or to stay.
    fn enough(&self, saved: u32, of: u32, stays: bool) -> bool {
        let i = usize::from(stays);
        saved > self.worth[i] && saved as f32 > of as f32 * self.share[i]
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
        let newest = if self.was_on(frame) { &mut self.with } else { &mut self.without };
        *newest = clusters;
        if let Some((before, then)) = self.last.replace((frame, clusters))
            && frame.saturating_sub(before) <= NEAR_BY
            && self.was_on(frame) != self.was_on(before)
            // What needs more than one frame to show what it can do is judged by its last one, not by its first.
            && (self.tries == 1 || !self.was_on(frame))
        {
            let saved = if self.was_on(frame) { then.saturating_sub(clusters) } else { clusters.saturating_sub(then) };
            let paid = self.pays;
            self.pays = self.enough(saved, clusters.max(then), paid);
            if self.pays {
                (self.waits, self.failed) = (COME_EVERY, 0);
            } else if paid {
                // The place has changed, so what failed before says nothing.
                (self.next, self.failed) = (frame + COME_EVERY, self.without);
            } else if self.least > 0 {
                (self.next, self.waits) = (frame + self.waits, (self.waits * 2).min(LONGEST));
                self.failed = self.without;
            }
        }
    }
}

/// Metres after which it is another place.
const FAR: f32 = 200.0;

/// When the tries of a `Trial` begin anew: in another place, and when all has come of a zone that was still missing. A try in
/// the middle of that saves nothing, and says nothing about the place.
#[derive(Debug, Default)]
pub struct Anew {
    /// Where they last did.
    from: Option<WorldPos>,
    /// `World::seats_filled`.
    seats: u32,
    /// Something is still on its way.
    comes: bool,
}

impl Anew {
    /// Whether something is still on its way.
    pub fn waits(&self) -> bool {
        self.comes
    }

    pub fn now(&mut self, here: WorldPos, jumped: bool, seats: u32, settled: impl FnOnce() -> bool) -> bool {
        self.comes |= jumped || seats != self.seats;
        self.seats = seats;
        let all_there = self.comes && settled();
        self.comes &= !all_there;
        let anew = all_there || jumped || self.from.is_none_or(|from| here.from(from).length() > FAR);
        if anew {
            self.from = Some(here);
        }
        anew
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A wood that needs `loads` frames until something is hidden in it, with a share of the card's counts lost, and nobody tells the
    /// trial about it unless `anew`. So many frames later two passes are there to stay.
    fn until_the_wood_has_two(loads: u64, lost: u64, anew: bool) -> u64 {
        let (mut t, mut since) = (Trial::of_passes(), 0);
        for f in 1..loads + 9_000 {
            if anew && f == loads {
                t.begins_anew();
            }
            if !t.now(f) {
                since = f + 1;
            }
            if f >= 6 && (f * 7_919 % 1_000) >= lost {
                let g = f - 4;
                let with = t.was_on(g) && t.was_on(g - 1);
                let count = if with && g >= loads { 46_000 } else { 162_000 };
                t.counted(g, count, true);
                t.hides(g, count, 162_000 - count + 1);
            }
        }
        since.saturating_sub(loads)
    }

    #[test]
    fn two_passes_come_soon_after_the_wood_has_loaded() {
        for loads in [90, 270, 500, 900, 1_800] {
            // This is what went wrong: a try failed while all was still coming, the next had to wait twice as long.
            assert!(until_the_wood_has_two(loads, 0, true) < 20, "{loads}");
            for lost in [100, 300, 500] {
                assert!(until_the_wood_has_two(loads, lost, true) < 500, "{loads} {lost}");
            }
        }
        assert!(until_the_wood_has_two(1_000, 0, false) > 400);
    }

    #[test]
    fn a_try_that_nobody_could_judge_is_made_again_soon() {
        let mut t = Trial::of_passes();
        // One count without it, then none of all that comes.
        t.now(1);
        t.counted(1, 80_000, true);
        let tried: u32 = (2..6_002).map(|f| t.now(f) as u32).sum();
        assert!((280..=300).contains(&tried), "{tried} of 6,000 frames");
        assert_eq!(t.waits, COME_EVERY);
    }

    #[test]
    fn tries_begin_anew_far_away_and_when_a_zone_has_come() {
        let at = |x: f32| WorldPos { cell: [0, 0], pos: glam::Vec3::new(x, 0.0, 0.0) };
        let mut a = Anew::default();
        assert!(a.now(at(0.0), false, 0, || panic!("nothing comes")), "the first place");
        assert!(!a.now(at(150.0), false, 0, || panic!("nothing comes")));
        assert!(a.now(at(201.0), false, 0, || panic!("nothing comes")));
        assert!(!a.now(at(301.0), false, 0, || panic!("nothing comes")));
        // A zone gets its seat, and later all of it is there.
        assert!(!a.now(at(301.0), false, 1, || false));
        assert!(!a.now(at(301.0), false, 1, || false));
        assert!(a.now(at(301.0), false, 1, || true));
        assert!(!a.now(at(301.0), false, 1, || true), "only once");
        // A jump, near as it may be.
        assert!(a.now(at(302.0), true, 1, || false));
        assert!(a.now(at(302.0), false, 1, || true));
    }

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
        // A dense wood, a camp on a beach, and the wood again.
        assert_eq!(stand(&mut t, 1..1201, 180_000, 138_600), 1200, "no frame of a heavy place goes without");
        t.jumped();
        assert!(stand(&mut t, 1201..2401, 19_444, 19_390) < 620);
        assert_eq!(stand(&mut t, 2401..3601, 19_444, 19_390), 20);
        assert!(stand(&mut t, 3601..4801, 180_000, 138_600) > 1190);
        // Between the two limits they stay as they are.
        assert!(stand(&mut t, 4801..6001, 40_000, 30_000) > 1190);
        assert!(stand(&mut t, 6001..7201, 40_000, 33_000) < 620);
        assert_eq!(stand(&mut t, 7201..8401, 40_000, 30_000), 20);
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
                    t.hides(f - 3, count, without - count);
                }
            }
            on
        };
        // A street, a dense wood, a canyon, and the street again.
        assert_eq!(stand(1..1201, 8_459, 7_460), 0);
        assert!(stand(1801..3001, 141_000, 42_150) > 1130);
        assert_eq!(stand(3001..4201, 167_000, 78_700), 1200, "no frame of a heavy place goes without");
        assert!(stand(4201..5401, 8_459, 7_460) < 10);
        assert_eq!(stand(5401..6601, 8_459, 7_460), 0);
        // A market with many clusters and little behind them: a few tries, less and less often.
        let tries = [6601..7801, 7801..10201, 10201..15001].map(|f| stand(f, 80_000, 70_000));
        assert!(tries[0] <= 15 && tries[1] <= 6 && tries[2] <= 6, "{tries:?}");
        // From there into the wood.
        assert!(stand(15001..16201, 141_000, 42_150) > 1130);
    }

    /// What the card counted in four places, 1: without and with two passes, and what stood behind something in cull then.
    #[test]
    fn two_passes_stay_after_a_jump_only_where_they_pay() {
        for (without, with, hidden, stays) in
            [(153_904, 138_520, 47_577, false), (195_781, 179_017, 49_788, false), (210_258, 66_812, 165_955, true), (162_116, 47_943, 214_000, true)]
        {
            let mut t = Trial::of_passes();
            t.jumped();
            let (mut on, mut turns, mut was) = (0, 0, true);
            for f in 1..12_001 {
                let now = t.now(f);
                on += u32::from(now);
                turns += u32::from(now != was);
                was = now;
                if f >= 5 {
                    let two = t.was_on(f - 3) && t.was_on(f - 4);
                    t.counted(f - 3, if two { with } else { without }, true);
                    if two {
                        t.hides(f - 3, with, hidden);
                    }
                }
            }
            if stays {
                assert_eq!((on, turns), (12_000, 0));
            } else {
                // It leaves at once. Then a few tries of some frames, less and less often.
                assert!(on < 70 && turns < 20, "{on} frames, {turns} turns");
            }
        }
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
