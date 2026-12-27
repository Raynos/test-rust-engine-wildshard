//! How many pixels the canvas gets on a card that isn't Apple's, where the picture alone can't give way enough.
//!
//! `fit::Pace` makes the picture on the canvas smaller first, down to a part of it. If that isn't enough and the
//! pictures come slowly, the canvas itself gives way, but never below a pixel for each point of the window. Later
//! a larger one is tried, less and less often if that was too much.

/// Pictures a second that are enough: with so many the canvas stays as it is.
const ENOUGH: f32 = 50.0;
/// Seconds without trouble before a larger canvas is tried, at first and at the most.
const TRIES: [f32; 2] = [30.0, 480.0];
/// Seconds that a larger one has to do well.
const PROVEN: f32 = 12.0;
/// The most that it grows at once, in pixels: a tenth in width and height.
const LARGER: f64 = 1.21;

pub struct Canvas {
    /// Since the last look at the speed.
    frames: u32,
    seconds: f32,
    /// Pictures come too slowly.
    slow: bool,
    /// Seconds in which the whole picture was drawn, and how long that has to last.
    calm: f32,
    wait: f32,
    /// A larger one is being tried, and this was the one before.
    before: Option<f64>,
}
impl Default for Canvas {
    fn default() -> Self {
        Canvas { frames: 0, seconds: 0.0, slow: false, calm: 0.0, wait: TRIES[0], before: None }
    }
}

impl Canvas {
    /// Once for every frame, `seconds` after the last. `part` is that of `Pace`.
    pub fn passed(&mut self, seconds: f32, part: f32) {
        self.frames += 1;
        self.seconds += seconds;
        if self.seconds >= 1.0 {
            self.slow = (self.frames as f32) < ENOUGH * self.seconds;
            (self.frames, self.seconds) = (0, 0.0);
        }
        self.calm = if part == 1.0 { self.calm + seconds } else { 0.0 };
    }

    /// Says when the canvas should have another number of pixels than `now`. `most` is what the window and the
    /// memory allow, and `points` what the window has at one for each point. `fewer` comes from `Pace::canvas`.
    pub fn wants(&mut self, now: f64, most: f64, points: f64, part: f32, fewer: Option<f64>) -> Option<f64> {
        if let Some(before) = self.before {
            if part < 1.0 {
                (self.before, self.calm, self.wait) = (None, 0.0, (self.wait * 2.0).min(TRIES[1]));
                return Some(before.min(most));
            }
            if self.calm >= PROVEN {
                (self.before, self.calm, self.wait) = (None, 0.0, TRIES[0]);
            }
            return None;
        }
        // Rounding to whole pixels is no change.
        let is_less = |n: &f64| *n < now * 0.99;
        if let Some(fewer) = fewer.filter(|_| self.slow).map(|n| n.max(points.min(most))).filter(is_less) {
            self.calm = 0.0;
            return Some(fewer);
        }
        if now < most * 0.99 && self.calm >= self.wait {
            (self.before, self.calm) = (Some(now), 0.0);
            return Some((now * LARGER).min(most));
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fit::Pace;

    const MOST: f64 = 3840.0 * 2160.0;
    const POINTS: f64 = 2560.0 * 1440.0;

    /// So many seconds on a card that takes `ms` for a whole picture of `MOST` pixels. Gives the canvas after each frame.
    fn drawn(canvas: &mut Canvas, pace: &mut Pace, mut now: f64, seconds: usize, ms: f32) -> Vec<f64> {
        let mut all = vec![];
        let (mut n, mut at) = (0, 0.0);
        while at < seconds as f32 {
            let took = ms * (now / MOST) as f32 * pace.part * pace.part;
            let dt = took.max(1000.0 / 60.0) / 1000.0;
            (n, at) = (n + 1, at + dt);
            pace.took(n, took);
            pace.passed(dt, n + 1);
            canvas.passed(dt, pace.part);
            if let Some(next) = canvas.wants(now, MOST, POINTS, pace.part, pace.canvas(now)) {
                now = next;
                pace.starts_over(n + 1);
            }
            all.push(now);
        }
        all
    }

    #[test]
    fn it_gives_way_to_a_pixel_for_each_point_and_no_further() {
        let (mut canvas, mut pace) = (Canvas::default(), Pace::new(6.0));
        let all = drawn(&mut canvas, &mut pace, MOST, 120, 200.0);
        assert!(all.iter().all(|&n| n >= POINTS) && *all.last().unwrap() < MOST * 0.5);
    }

    #[test]
    fn a_card_that_is_fast_enough_keeps_all() {
        // More than the 6 ms that `Pace` aims at, and still 60 pictures a second.
        let (mut canvas, mut pace) = (Canvas::default(), Pace::new(6.0));
        assert!(drawn(&mut canvas, &mut pace, MOST, 120, 16.0).iter().all(|&n| n == MOST));
    }

    #[test]
    fn it_comes_back_and_does_not_swing() {
        let (mut canvas, mut pace) = (Canvas::default(), Pace::new(6.0));
        // Something light is in view again.
        let all = drawn(&mut canvas, &mut pace, POINTS, 400, 4.0);
        assert!(*all.last().unwrap() == MOST);
        assert!(all.windows(2).all(|w| w[1] >= w[0] && w[1] <= w[0] * LARGER));
        // And here every larger one is too much: it is tried less and less often.
        let (mut canvas, mut pace) = (Canvas::default(), Pace::new(6.0));
        let all = drawn(&mut canvas, &mut pace, POINTS, 1200, 13.0);
        let changes = all.windows(2).filter(|w| w[0] != w[1]).count();
        assert!((2..=12).contains(&changes) && *all.last().unwrap() == POINTS, "{changes}");
    }
}
