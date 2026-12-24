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
/// One beat of the screen in so many may go without a picture, or the card can't keep up.
const LEFT_OUT: u32 = 50;
/// Seconds that it may go on so before the picture gives way.
const PATIENCE: u32 = 3;
/// Seconds that it keeps up before a larger picture is tried, at first and at the most.
const TRIES: [u32; 2] = [5, 160];
/// So many frames are judged together.
const FRAMES: u32 = 60;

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
    /// Milliseconds; 0 for no limit.
    aim: f32,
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
    /// Beats of the screen in this second, and those that got no picture, for whoever goes by them: see `beat`.
    beats: Option<[u32; 2]>,
    /// Seconds in a row that the card couldn't keep up, and that it could.
    slow: u32,
    calm: u32,
    /// So long it has to keep up before a larger picture is tried, and whether the last change was such a try.
    wait: u32,
    tried: bool,
}

impl Pace {
    pub fn new(aim: f32) -> Self {
        Pace {
            aim,
            part: 1.0,
            smallest: 1.0,
            quickest: f32::INFINITY,
            frames: 0,
            seconds: 0.0,
            stuck: 0,
            since: 0,
            beats: None,
            slow: 0,
            calm: 0,
            wait: TRIES[0],
            tried: false,
        }
    }
    /// For a program that hears each beat of its screen, once for each. `has_room`: the card is not so far
    /// behind that this one gets no picture.
    ///
    /// A card with little to do goes slower to save power: an M5 Max at 60 pictures a second took 6 ms for
    /// 0.8 million triangles and for 7, and hardly less for a picture of half the size. So its time doesn't
    /// say how much more it could do, but a beat without a picture does. Only when they are many, and it goes on
    /// so, the picture gives way. Later a larger one is tried, less and less often if that was too much.
    #[cfg_attr(target_arch = "wasm32", allow(dead_code))]
    pub fn beat(&mut self, has_room: bool) {
        let [all, left_out] = self.beats.get_or_insert_default();
        *all += 1;
        *left_out += !has_room as u32;
    }
    fn follow(&mut self, [all, left_out]: [u32; 2], next: u64) {
        let was = self.part;
        if left_out * LEFT_OUT > all {
            (self.slow, self.calm) = (self.slow + 1, 0);
            self.stuck = if was == SMALLEST { self.stuck + 1 } else { 0 };
            if self.slow > PATIENCE || self.tried {
                if std::mem::take(&mut self.tried) {
                    self.wait = (self.wait * 2).min(TRIES[1]);
                }
                self.part = (self.part - SMALLER).max(SMALLEST);
            }
        } else {
            (self.slow, self.stuck, self.calm) = (0, 0, self.calm + 1);
            if self.tried && self.calm > PATIENCE {
                // That one was all right, and so may the next be.
                (self.tried, self.wait) = (false, TRIES[0]);
            }
            if self.part < 1.0 && !self.tried && self.calm >= self.wait {
                (self.tried, self.calm) = (true, 0);
                self.part = (self.part + SMALLER).min(1.0);
            }
        }
        self.smallest = self.smallest.min(self.part);
        if was != self.part {
            self.since = next;
        }
    }

    /// Once for every frame, `seconds` after the last. `next` is the number of the next one drawn.
    pub fn passed(&mut self, seconds: f32, next: u64) {
        self.seconds += seconds;
        if let Some(beats) = self.beats {
            if self.seconds >= 1.0 {
                (self.seconds, self.beats) = (0.0, Some([0; 2]));
                self.follow(beats, next);
            }
            return;
        }
        if self.seconds < 1.0 || self.frames < FRAMES {
            return;
        }
        let over = self.quickest / self.aim;
        (self.quickest, self.frames, self.seconds) = (f32::INFINITY, 0, 0.0);
        let was = self.part;
        self.stuck = if over > 1.15 && was == SMALLEST {
            self.stuck + 1
        } else {
            0
        };
        if over > 1.05 {
            // Not every part of a frame shrinks with the picture, so this never goes too far.
            let fits = self.part * (1.0 / over).sqrt();
            self.part = fits.max(self.part - SMALLER).max(SMALLEST);
        } else if self.part < 1.0 {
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

    /// All of a new canvas is drawn. `next` is the number of the first frame on it.
    pub fn starts_over(&mut self, next: u64) {
        (self.part, self.stuck, self.since) = (1.0, 0, next);
        (self.quickest, self.frames, self.seconds) = (f32::INFINITY, 0, 0.0);
        self.beats = self.beats.map(|_| [0; 2]);
        (self.slow, self.calm, self.tried) = (0, 0, false);
    }

    /// The same by our own clock, from a frame's start on the card to the word that it's done.
    pub fn answered(&mut self, frame: u64, ms: f32) {
        if self.beats.is_some() {
            return;
        }
        self.took(frame, (ms - WORD).max(0.1));
    }

    /// The card's time for a frame, in milliseconds.
    pub fn took(&mut self, frame: u64, ms: f32) {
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
            pace.passed(FRAME, n + 1);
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

    /// A screen with 120 pictures a second, and a card that at most two of them wait for. `work` is what a whole
    /// picture takes.
    fn followed(pace: &mut Pace, from: u64, seconds: u64, work: f32) -> Vec<f32> {
        let (mut waits, mut all) = (0.0f32, Vec::new());
        for n in from..from + seconds * 120 {
            waits = (waits - 1000.0 / 120.0).max(0.0);
            let ms = work * (0.3 + 0.7 * pace.part * pace.part);
            let has_room = waits <= ms;
            waits += if has_room { ms } else { 0.0 };
            pace.beat(has_room);
            pace.passed(1.0 / 120.0, n + 1);
            all.push(pace.part);
        }
        all
    }

    #[test]
    fn whoever_keeps_up_with_the_screen_keeps_the_whole_picture() {
        let mut pace = Pace::new(6.0);
        assert!(followed(&mut pace, 0, 60, 8.0).iter().all(|&a| a == 1.0));
        // Behind for two seconds changes nothing.
        assert!(followed(&mut pace, 7200, 2, 12.0).iter().all(|&a| a == 1.0));
        assert!(followed(&mut pace, 7440, 60, 8.0).iter().all(|&a| a == 1.0));
    }

    #[test]
    fn whoever_falls_behind_draws_less_and_tries_more_later() {
        let mut pace = Pace::new(6.0);
        let all = followed(&mut pace, 0, 600, 12.0);
        let ms = |part: f32| 12.0 * (0.3 + 0.7 * part * part);
        // Nearly all the time it keeps up, and a larger picture is tried ever more seldom.
        let late = all[2400..].iter().filter(|&&a| ms(a) > 8.6).count();
        assert!(late * 20 < all.len(), "{late} of {} late", all.len());
        let changes = all[36_000..].windows(2).filter(|w| w[0] != w[1]).count();
        assert!(changes <= 6, "{changes} in five minutes");
        assert!(all[36_000..].iter().all(|&a| a > 0.7), "{:?}", all.last());
        // With less to draw the whole picture comes back.
        let all = followed(&mut pace, 72_000, 300, 6.0);
        assert_eq!(all.last(), Some(&1.0));
        assert_eq!(pace.canvas(1e7), None);
    }

    #[test]
    fn our_own_clock_steers_as_well() {
        let mut pace = Pace::new(6.0);
        for n in 0..3600 {
            let ms = 2.0 + 5.5 * pace.part * pace.part;
            pace.answered(n, ms + 1.7);
            pace.passed(FRAME, n + 1);
        }
        assert!((0.75..0.9).contains(&pace.part), "{}", pace.part);
    }

    #[test]
    fn waiting_for_other_programs_changes_nothing() {
        let mut pace = Pace::new(6.0);
        assert!(paced(&mut pace, 30, 2.0, 3.0).iter().all(|&a| a == 1.0));
    }

    #[test]
    fn without_an_aim_all_is_allowed() {
        let mut pace = Pace::new(0.0);
        paced(&mut pace, 10, 30.0, 10.0);
        assert_eq!(pace.part, 1.0);
    }
}
