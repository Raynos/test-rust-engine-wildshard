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
        }
    }

    /// Once for every frame, `seconds` after the last. `next` is the number of the next one drawn.
    pub fn passed(&mut self, seconds: f32, next: u64) {
        self.seconds += seconds;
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
    }

    /// The same by our own clock, from a frame's start on the card to the word that it's done.
    pub fn answered(&mut self, frame: u64, ms: f32) {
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
