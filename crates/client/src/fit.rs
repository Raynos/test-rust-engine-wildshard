//! Steers what a frame costs, so gently that nobody sees it.
//!
//! Only the picture's size goes by time. The shapes don't: how much detail fits is reckoned by the
//! streamer, with one number for land and copies of models. A late frame now and then is better
//! than a world that keeps changing its shapes.

/// The smallest the picture gets, as a part of the screen's width and height.
pub const SMALLEST: f32 = 0.7;
/// The most that its size changes at once, down and up. Once a second.
const SMALLER: f32 = 0.05;
const LARGER: f32 = 0.02;
/// Seconds that the smallest picture may take too long before the canvas itself gets smaller.
const STUCK: u32 = 3;
/// No canvas gets smaller than so many pixels because of time.
const FEWEST_PIXELS: f64 = 1_000_000.0;
/// The browser's word that a frame is done comes so many milliseconds late, at the quickest. On a
/// busy M5 Max it was 1.2 to 2.1 in every view, light and heavy.
const WORD: f32 = 1.5;
/// So many frames are judged together.
const FRAMES: u32 = 60;
/// Seconds in a row that take too long before the picture gives way. A card with little to do slows
/// itself down, and then needs twice as long for the same picture, for a second or two.
const BAD: u32 = 2;
/// So many times over the aim, and it gives way after the first.
const FAR_OVER: f32 = 2.0;

/// The aim is meant for a screen with so many milliseconds between two pictures.
const QUICK: f32 = 1000.0 / 120.0;
/// No screen gives us more time than this one.
const SLOW: f32 = 1000.0 / 60.0;
/// The screen's pace is the shortest gap that so many of the last gaps kept, give or take a tenth.
const GAPS: usize = 120;
const KEPT: usize = 30;
/// After a gap like this the page was in the background, or the screen may be another one.
const AWAY: f32 = 100.0;

/// How often the screen shows a picture, learned from the gaps between the browser's calls.
///
/// A gap may also be long because we were late, and a card too slow for 120 pictures a second would
/// pass for a screen with 60. So a longer gap counts only if our frames took less than half of it.
struct Screen {
    gaps: [f32; GAPS],
    seen: usize,
    every: Option<f32>,
}

impl Screen {
    const NEW: Screen = Screen {
        gaps: [0.0; GAPS],
        seen: 0,
        every: None,
    };

    /// `took`: what our frames take now, in the worker or on the card, whichever is longer.
    fn shown(&mut self, gap: f32, took: f32) {
        if gap >= AWAY {
            *self = Screen::NEW;
        } else if took * 2.0 < gap || self.every.is_some_and(|e| gap < e * 0.9) {
            self.gaps[self.seen % GAPS] = gap;
            self.seen += 1;
        }
    }

    /// Once a second.
    fn learn(&mut self) {
        let mut all = self.gaps;
        let all = &mut all[..self.seen.min(GAPS)];
        all.sort_by(f32::total_cmp);
        let near = |i: usize| all[i..].partition_point(|&g| g <= all[i] * 1.1);
        if let Some(i) = (0..all.len()).find(|&i| near(i) >= KEPT) {
            self.every = Some(all[i + near(i) / 2]);
        }
    }

    /// How much more time a frame has than on a screen with 120 pictures a second. Until the pace
    /// is known, none.
    fn slower(&self) -> f32 {
        self.every.unwrap_or(QUICK).clamp(QUICK, SLOW) / QUICK
    }
}

/// The window's size, or one of the same shape with at most so many pixels.
pub fn within((width, height): (u32, u32), pixels: f64) -> (u32, u32) {
    let part = (pixels / (width as f64 * height as f64)).sqrt();
    if part >= 1.0 {
        return (width, height);
    }
    let less = |n: u32| ((n as f64 * part) as u32).max(1);
    (less(width), less(height))
}

/// Steers by the time that frames take on the card. Many are judged together, by the quickest:
/// other programs share the card, and a frame that waits for them says nothing about what we draw.
/// Between giving way and coming back lies a wide band where nothing changes.
pub struct Pace {
    /// Milliseconds on a screen with 120 pictures a second; 0 for no limit.
    aim: f32,
    screen: Screen,
    /// The card's time for the newest frame that we know of.
    last: f32,
    /// Seconds in a row that took too long.
    bad: u32,
    /// The picture's width and height, as a part of the screen's.
    pub part: f32,
    pub smallest: f32,
    quickest: f32,
    frames: u32,
    seconds: f32,
    /// Seconds in a row that the smallest picture took too long.
    stuck: u32,
    /// Frames numbered below this were drawn before the last change.
    since: u64,
}

impl Pace {
    pub fn new(aim: f32) -> Self {
        Pace {
            aim,
            screen: Screen::NEW,
            last: f32::INFINITY,
            bad: 0,
            part: 1.0,
            smallest: 1.0,
            quickest: f32::INFINITY,
            frames: 0,
            seconds: 0.0,
            stuck: 0,
            since: 0,
        }
    }

    /// Once for every frame, `seconds` after the last, for which the worker needed `cpu` ms. `next` is
    /// the number of the next one drawn.
    pub fn passed(&mut self, seconds: f32, cpu: f32, next: u64) {
        self.screen.shown(seconds * 1000.0, self.last.max(cpu));
        self.seconds += seconds;
        if self.seconds < 1.0 || self.frames < FRAMES {
            return;
        }
        self.screen.learn();
        let over = self.quickest / (self.aim * self.screen.slower());
        (self.quickest, self.frames, self.seconds) = (f32::INFINITY, 0, 0.0);
        let was = self.part;
        self.stuck = if over > 1.15 && was == SMALLEST {
            self.stuck + 1
        } else {
            0
        };
        self.bad = if over > 1.05 { self.bad + 1 } else { 0 };
        if self.bad >= BAD || over > FAR_OVER {
            // Not every part of a frame shrinks with the picture, so this never goes too far.
            let fits = self.part * (1.0 / over).sqrt();
            self.part = fits.max(self.part - SMALLER).max(SMALLEST);
        } else if self.bad == 0 && self.part < 1.0 {
            let next = (self.part + LARGER).min(1.0);
            if over * (next / self.part).powi(2) < 0.92 {
                self.part = next;
            }
        }
        self.smallest = self.smallest.min(self.part);
        if was != self.part {
            self.since = next;
        }
    }

    /// The smallest picture still takes too long on a canvas of so many pixels: how many the canvas
    /// should have instead. That is as many as the picture has now, so nobody sees the change, and
    /// the picture can give way again. Call `starts_over` with the new canvas.
    pub fn canvas(&self, pixels: f64) -> Option<f64> {
        let fewer = pixels * (SMALLEST * SMALLEST) as f64;
        (self.stuck >= STUCK && fewer >= FEWEST_PIXELS).then_some(fewer)
    }

    /// The canvas has another size, so it may be on another screen.
    pub fn resized(&mut self) {
        self.screen = Screen::NEW;
    }

    /// All of a new canvas is drawn. `next` is the number of the first frame on it.
    pub fn starts_over(&mut self, next: u64) {
        (self.part, self.stuck, self.bad, self.since) = (1.0, 0, 0, next);
        (self.quickest, self.frames, self.seconds) = (f32::INFINITY, 0, 0.0);
    }

    /// The same by our own clock, from a frame's start on the card to the word that it's done.
    pub fn answered(&mut self, frame: u64, ms: f32) {
        self.took(frame, (ms - WORD).max(0.1));
    }

    /// The card's time for a frame, in milliseconds.
    pub fn took(&mut self, frame: u64, ms: f32) {
        if ms > 0.0 {
            self.last = ms;
        }
        if self.aim > 0.0 && ms > 0.0 && frame >= self.since {
            self.quickest = self.quickest.min(ms);
            self.frames += 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FRAME: f32 = 1.0 / 60.0;

    /// So many seconds at `fixed` ms and `pixels` ms for a full picture. Most frames wait for
    /// another program, some for long.
    fn paced(pace: &mut Pace, seconds: u64, fixed: f32, pixels: f32) -> Vec<f32> {
        let mut all = Vec::new();
        for n in 0..seconds * 60 {
            let waits = if n % 40 == 0 {
                0.0
            } else {
                3.0 + (n % 7) as f32
            };
            pace.took(n, fixed + pixels * pace.part * pace.part + waits);
            pace.passed(FRAME, 1.0, n + 1);
            all.push(pace.part);
        }
        all
    }

    #[test]
    fn the_picture_gives_way_and_then_stays() {
        let mut pace = Pace::new(6.0);
        let all = paced(&mut pace, 60, 2.0, 5.5);
        let part = all[3599];
        let ms = 2.0 + 5.5 * part * part;
        assert!((5.3..=6.4).contains(&ms), "{ms}");
        assert!(all[1200..].iter().all(|&a| a == part));
        // No step that anybody would see, and never up on the way down.
        assert!(all.windows(2).all(|w| w[1] <= w[0] && w[1] > w[0] - 0.051));
    }

    #[test]
    fn a_scene_that_is_far_too_heavy_stops_at_the_smallest_and_comes_back() {
        let mut pace = Pace::new(6.0);
        paced(&mut pace, 60, 30.0, 10.0);
        assert_eq!(pace.part, SMALLEST);
        assert_eq!(paced(&mut pace, 90, 1.0, 2.0)[5399], 1.0);
        assert_eq!(pace.smallest, SMALLEST);
    }

    #[test]
    fn a_canvas_that_is_too_much_gets_as_small_as_its_picture() {
        let full = 2940.0 * 1912.0;
        let mut pace = Pace::new(6.0);
        assert_eq!(pace.canvas(full), None);
        paced(&mut pace, 30, 4.0, 12.0);
        let fewer = pace.canvas(full).unwrap();
        assert!((fewer / full - 0.49).abs() < 1e-3);
        pace.starts_over(1800);
        assert_eq!((pace.part, pace.canvas(full)), (1.0, None));
        // No canvas goes below a million pixels.
        let mut pace = Pace::new(6.0);
        paced(&mut pace, 30, 40.0, 1.0);
        assert_eq!(pace.canvas(1.5e6), None);
    }

    #[test]
    fn a_canvas_keeps_its_shape() {
        assert_eq!(within((1728, 1117), 4e6), (1728, 1117));
        let (w, h) = within((2940, 1912), 2.4e6);
        assert!(w * h <= 2_400_000 && w * h > 2_390_000);
        assert!((w as f32 / h as f32 - 2940.0 / 1912.0).abs() < 2e-3);
    }

    #[test]
    fn our_own_clock_steers_as_well() {
        let mut pace = Pace::new(6.0);
        for n in 0..3600 {
            let ms = 2.0 + 5.5 * pace.part * pace.part;
            pace.answered(n, ms + 1.7);
            pace.passed(FRAME, 1.0, n + 1);
        }
        assert!((0.75..0.9).contains(&pace.part), "{}", pace.part);
    }

    #[test]
    fn waiting_for_other_programs_changes_nothing() {
        let mut pace = Pace::new(6.0);
        assert!(paced(&mut pace, 30, 2.0, 3.0).iter().all(|&a| a == 1.0));
    }

    /// So many seconds on a screen with `hz` pictures a second. `ms` gives the card's time for a
    /// second and the picture's size. A frame that isn't done in time makes the next call late.
    fn shown(pace: &mut Pace, hz: f32, seconds: usize, ms: impl Fn(usize, f32) -> f32) -> Vec<f32> {
        let every = 1000.0 / hz;
        let (mut parts, mut n) = (Vec::new(), 1_000_000 * (pace.since + 1));
        for second in 0..seconds {
            let mut left = 1000.0;
            while left > 0.0 {
                let took = ms(second, pace.part);
                let gap = every * (took / every).ceil().max(1.0);
                pace.took(n, took);
                pace.passed(gap / 1000.0, 1.0, n + 1);
                (left, n) = (left - gap, n + 1);
            }
            parts.push(pace.part);
        }
        parts
    }

    /// The quickest frame of each second, in ms, of a dive to a corner of four zones on 2026-12-23,
    /// on a screen with 60. The view of the last seconds stood still: 5 ms, and twice that while the
    /// card had slowed itself down.
    const DIVE: [f32; 62] = [
        4.9, 5.2, 2.8, 4.4, 4.5, 4.2, 5.0, 5.0, 5.0, 5.0, 4.9, 2.6, 2.6, 4.6, 5.8, 5.2, 4.3, 5.2,
        2.8, 5.0, 4.9, 3.9, 4.5, 4.7, 2.7, 5.2, 4.6, 5.7, 5.4, 5.2, 5.2, 5.5, 5.8, 5.3, 5.2, 4.8,
        5.4, 2.9, 5.3, 3.7, 2.6, 2.8, 5.0, 5.1, 4.6, 4.1, 4.3, 4.5, 4.6, 4.8, 4.8, 5.4, 5.0, 4.3,
        4.6, 5.6, 5.4, 4.2, 10.7, 4.8, 5.0, 10.9,
    ];

    #[test]
    fn a_card_that_slows_itself_down_costs_no_sharpness() {
        for hz in [60.0, 120.0] {
            let mut pace = Pace::new(6.0);
            let all = shown(&mut pace, hz, DIVE.len(), |s, _| DIVE[s]);
            assert!(all.iter().all(|&a| a == 1.0), "{hz}: {all:?}");
        }
    }

    #[test]
    fn what_is_really_too_heavy_gives_way_after_two_seconds_and_settles() {
        let mut pace = Pace::new(6.0);
        shown(&mut pace, 120.0, 5, |_, _| 3.0);
        let all = shown(&mut pace, 120.0, 40, |_, p| 2.0 + 6.0 * p * p);
        assert_eq!(all[0], 1.0, "one second says nothing");
        assert!(all[3] < 1.0, "{all:?}");
        let end = all[39];
        assert!((5.0..=6.4).contains(&(2.0 + 6.0 * end * end)), "{end}");
        assert!(all.windows(2).all(|w| w[1] <= w[0]), "it swings: {all:?}");
        assert!(all[15..].iter().all(|&a| a == end), "{all:?}");
    }

    #[test]
    fn what_takes_twice_too_long_gives_way_at_once() {
        let mut pace = Pace::new(6.0);
        let all = shown(&mut pace, 120.0, 3, |_, _| 14.0);
        assert!(all[1] < 1.0, "{all:?}");
    }

    #[test]
    fn a_slower_screen_leaves_more_time() {
        let mut pace = Pace::new(6.0);
        shown(&mut pace, 60.0, 4, |_, _| 5.0);
        let all = shown(&mut pace, 60.0, 30, |_, _| 11.0);
        assert!(all.iter().all(|&a| a == 1.0), "{all:?}");
        // Also if it takes that long from the start: smaller for a while, until the pace is known.
        let mut pace = Pace::new(6.0);
        let all = shown(&mut pace, 60.0, 90, |_, p| 11.0 * p * p);
        assert_eq!(all[89], 1.0, "{all:?}");
    }

    #[test]
    fn a_slow_card_does_not_pass_for_a_slow_screen() {
        // Never in time: every call comes after 16.7 ms.
        let mut pace = Pace::new(6.0);
        let all = shown(&mut pace, 120.0, 30, |_, p| 5.0 + 5.0 * p * p);
        assert_eq!(pace.screen.every, None);
        assert_eq!(all[29], SMALLEST);
        // In time first, then not.
        let mut pace = Pace::new(6.0);
        shown(&mut pace, 120.0, 5, |_, _| 3.0);
        shown(&mut pace, 120.0, 30, |_, p| 5.0 + 5.0 * p * p);
        assert!((pace.screen.every.unwrap() - QUICK).abs() < 0.1);
        assert_eq!(pace.part, SMALLEST);
    }

    #[test]
    fn another_screen_is_learned_anew() {
        let every = |pace: &Pace| pace.screen.every.unwrap();
        let mut pace = Pace::new(6.0);
        shown(&mut pace, 120.0, 5, |_, _| 3.0);
        assert!((every(&pace) - QUICK).abs() < 0.1);
        // The window keeps its size, and nobody says anything: a phone that saves power.
        shown(&mut pace, 60.0, 5, |_, _| 5.0);
        assert!((every(&pace) - SLOW).abs() < 0.1);
        // Back again, with frames that take more than half of the shorter gap.
        shown(&mut pace, 120.0, 5, |_, _| 5.0);
        assert!((every(&pace) - QUICK).abs() < 0.1);
        pace.resized();
        assert_eq!(pace.screen.every, None);
        shown(&mut pace, 60.0, 5, |_, _| 5.0);
        // Back from the background.
        pace.passed(2.0, 1.0, u64::MAX);
        assert_eq!(pace.screen.every, None);
    }

    #[test]
    fn a_few_stray_calls_are_no_pace() {
        let mut pace = Pace::new(6.0);
        for n in 0..600 {
            pace.took(n, 3.0);
            let gap = if n % 10 == 0 { 4.0 } else { 1000.0 / 60.0 };
            pace.passed(gap / 1000.0, 1.0, n + 1);
        }
        assert!((pace.screen.every.unwrap() - SLOW).abs() < 0.1);
    }

    #[test]
    fn without_an_aim_all_is_allowed() {
        let mut pace = Pace::new(0.0);
        paced(&mut pace, 10, 30.0, 10.0);
        assert_eq!(pace.part, 1.0);
    }
}
