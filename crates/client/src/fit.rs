//! Steers what a frame costs, so gently that nobody sees it.
//!
//! [`Pace`] goes by time. The picture's size gives way first, then a little of the detail of copies
//! of models, and then nothing more: a late frame now and then is better than a world that keeps
//! changing its shapes.
//!
//! [`Fit`] goes by how full the lists on the graphics card are. Nothing has to be saved in a hurry:
//! when a list is full, the farthest zones go short for that frame, and nothing near does. So
//! copies of models only get coarser slowly, and the ground isn't touched at all. Each giving
//! way to the other is how both came to swing.

use gpu::rows::PoolSizes;

/// Above this much of the fullest list copies get coarser, and below `ROOMY` finer again.
const GOAL: f32 = 0.85;
const ROOMY: f32 = 0.75;
/// How much in a second.
const COARSER: f32 = 0.05;
const FINER: f32 = 0.03;
/// Copies never get coarser than this.
const COARSEST: f32 = 0.6;
/// The triangles the streamer may count in its worst view: twice what the list of clusters holds,
/// at 96 each, since it also counts what near ground and buildings hide.
pub const GROUND: f32 = 2.0 * 96.0 * PoolSizes::LAPTOP.seen as f32;

pub struct Fit {
    /// Multiplies the distance at which a copy changes to its next coarser shape.
    pub detail: f32,
}

impl Default for Fit {
    fn default() -> Self {
        Fit { detail: 1.0 }
    }
}

impl Fit {
    /// The picture changes completely, so detail may as well start afresh.
    pub fn jumped(&mut self) {
        self.detail = 1.0;
    }

    /// `full` is how much of the fullest list a frame asked for: over 1 is too much. `seconds` is
    /// how long it was. While the camera `stands`, nothing changes that isn't needed.
    pub fn measured(&mut self, full: f32, seconds: f32, stands: bool) {
        let step = if full > GOAL && !stands || full > 1.0 {
            1.0 - COARSER * seconds
        } else if full < ROOMY && !stands {
            1.0 + FINER * seconds
        } else {
            return;
        };
        self.detail = (self.detail * step).clamp(COARSEST, 1.0);
    }
}

/// The smallest the picture gets, as a part of the screen's width and height.
pub const SMALLEST: f32 = 0.7;
/// The most that its size changes at once, down and up. Once a second.
const SMALLER: f32 = 0.05;
const LARGER: f32 = 0.02;
/// Copies keep this much of their detail, however long frames take.
const COPIES_KEEP: f32 = 0.85;
/// So many frames are judged together.
const FRAMES: u32 = 60;

/// Steers by the time that frames take on the card. Many are judged together, by the quickest:
/// other programs share the card, and a frame that waits for them says nothing about what we draw.
/// Between giving way and coming back lies a wide band where nothing changes.
pub struct Pace {
    /// Milliseconds; 0 for no limit.
    aim: f32,
    /// The picture's width and height, as a part of the screen's.
    pub part: f32,
    pub smallest: f32,
    /// The most detail that copies may have, and where that is going.
    pub copies: f32,
    goal: f32,
    quickest: f32,
    frames: u32,
    seconds: f32,
    /// Frames numbered below this were drawn before the last change.
    since: u64,
}

impl Pace {
    pub fn new(aim: f32) -> Self {
        Pace {
            aim,
            part: 1.0,
            smallest: 1.0,
            copies: 1.0,
            goal: 1.0,
            quickest: f32::INFINITY,
            frames: 0,
            seconds: 0.0,
            since: 0,
        }
    }

    /// Once for every frame, `seconds` after the last. `next` is the number of the next one drawn.
    pub fn passed(&mut self, seconds: f32, next: u64, stands: bool) {
        self.seconds += seconds;
        if !stands {
            let least = self.copies * (1.0 - COARSER * seconds);
            let most = self.copies * (1.0 + FINER * seconds);
            self.copies = self.goal.clamp(least, most);
        }
        if self.seconds < 1.0 || self.frames < FRAMES {
            return;
        }
        let over = self.quickest / self.aim;
        (self.quickest, self.frames, self.seconds) = (f32::INFINITY, 0, 0.0);
        let was = self.part;
        if over > 1.05 {
            if self.part > SMALLEST {
                // Not every part of a frame shrinks with the picture, so this never goes too far.
                let fits = self.part * (1.0 / over).sqrt();
                self.part = fits.max(self.part - SMALLER).max(SMALLEST);
            } else if !stands {
                self.goal = (self.copies - COARSER).max(COPIES_KEEP);
            }
        } else if self.goal < 1.0 {
            if over < 0.85 && !stands {
                self.goal = (self.copies + FINER).min(1.0);
            }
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
    fn paced(pace: &mut Pace, seconds: u64, fixed: f32, pixels: f32) -> Vec<(f32, f32)> {
        let mut all = Vec::new();
        for n in 0..seconds * 60 {
            let waits = if n % 40 == 0 {
                0.0
            } else {
                3.0 + (n % 7) as f32
            };
            pace.took(n, fixed + pixels * pace.part * pace.part + waits);
            pace.passed(FRAME, n + 1, false);
            all.push((pace.part, pace.copies));
        }
        all
    }

    #[test]
    fn the_picture_gives_way_first_and_then_nothing_moves() {
        let mut pace = Pace::new(6.0);
        let all = paced(&mut pace, 60, 2.0, 5.5);
        let (part, copies) = all[3599];
        let ms = 2.0 + 5.5 * part * part;
        assert!((5.3..=6.4).contains(&ms), "{ms}");
        assert_eq!(copies, 1.0);
        assert!(all[1200..].iter().all(|&a| a == (part, copies)));
        // No step that anybody would see, and never up on the way down.
        assert!(
            all.windows(2)
                .all(|w| w[1].0 <= w[0].0 && w[1].0 > w[0].0 - 0.051)
        );
    }

    #[test]
    fn a_scene_that_is_far_too_heavy_keeps_its_shapes() {
        let mut pace = Pace::new(6.0);
        paced(&mut pace, 60, 30.0, 10.0);
        assert_eq!((pace.part, pace.copies), (SMALLEST, COPIES_KEEP));
        // It all comes back, detail first.
        let all = paced(&mut pace, 90, 1.0, 2.0);
        assert_eq!(all[5399], (1.0, 1.0));
        assert!(all.iter().all(|a| a.0 == SMALLEST || a.1 > 0.95));
        // It slides, and never steps.
        assert!(all.windows(2).all(|w| (w[1].1 / w[0].1 - 1.0).abs() <= COARSER * FRAME * 1.01));
    }

    #[test]
    fn waiting_for_other_programs_changes_nothing() {
        let mut pace = Pace::new(6.0);
        assert!(
            paced(&mut pace, 30, 2.0, 3.0)
                .iter()
                .all(|&a| a == (1.0, 1.0))
        );
    }

    #[test]
    fn without_an_aim_all_is_allowed() {
        let mut pace = Pace::new(0.0);
        paced(&mut pace, 10, 30.0, 10.0);
        assert_eq!((pace.part, pace.copies), (1.0, 1.0));
    }

    #[test]
    fn a_view_that_fits_is_left_alone() {
        let mut fit = Fit::default();
        for _ in 0..600 {
            fit.measured(0.7, FRAME, false);
        }
        assert_eq!(fit.detail, 1.0);
    }

    /// Whatever the lists do, nobody sees detail change.
    #[test]
    fn detail_moves_slowly_and_never_while_the_camera_stands() {
        let mut fit = Fit::default();
        for n in 0..6000 {
            let was = fit.detail;
            let full = [0.2, 1.25, 0.9, 3.0][n / 100 % 4];
            fit.measured(full, FRAME, false);
            assert!((fit.detail / was - 1.0).abs() < 0.051 * FRAME);
        }
        for full in [0.9, 0.3, 0.8] {
            let was = fit.detail;
            fit.measured(full, FRAME, true);
            assert_eq!(fit.detail, was);
        }
        // Only when a list is too small does it go on.
        for _ in 0..6000 {
            fit.measured(1.25, FRAME, true);
        }
        assert_eq!(fit.detail, COARSEST);
    }

    #[test]
    fn too_much_is_brought_down_and_then_stays_still() {
        let mut fit = Fit::default();
        let mut last = Vec::new();
        for _ in 0..6000 {
            fit.measured(0.1 + 1.1 * fit.detail * fit.detail, FRAME, false);
            last.push(fit.detail);
        }
        assert!(
            last[3000..]
                .iter()
                .all(|&d| d == last[5999] && d > COARSEST)
        );
        for _ in 0..6000 {
            fit.measured(0.3, FRAME, false);
        }
        assert_eq!(fit.detail, 1.0);
    }
}
