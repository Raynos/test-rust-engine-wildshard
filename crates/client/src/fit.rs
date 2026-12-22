//! Keeps the lists on the graphics card from filling up. A full list drops whatever comes
//! last, which leaves holes in the ground. So copies of models, by far the most of what is
//! drawn, get coarser before that happens, and fine again when there is room. If the ground
//! alone is too much, the streamer is given less room for it.

use gpu::rows::PoolSizes;

/// Aim for this much of the fullest list.
const GOAL: f32 = 0.75;
/// Below this there is room to go finer again.
const ROOMY: f32 = 0.65;
/// How much finer in one step. Slow enough that nobody sees it.
const FINER: f32 = 1.03;
const COARSEST: f32 = 0.02;
/// When copies are this coarse, the ground must give way too, until there is room for them to
/// come back.
const GROUND_NEXT: f32 = 0.5;
const GROUND_GOAL: f32 = 0.6;
const GROUND_MORE: f32 = 1.003;
/// The ground always gets this much. While a world loads the streamer has counted next to
/// nothing, and a limit made from that would let nothing more in, for good.
const GROUND_LEAST: f32 = GROUND_MOST / 16.0;
/// All of the list of clusters: the streamer counts each as 96 triangles.
const GROUND_MOST: f32 = 96.0 * PoolSizes::LAPTOP.seen as f32;

pub struct Fit {
    /// Multiplies the distance at which a copy changes to its next coarser shape.
    pub detail: f32,
    pub lowest: f32,
    /// The triangles the streamer may count in its worst view.
    pub ground: f32,
    /// Frames numbered below this were drawn before the last change, so say nothing about it.
    since: u64,
}

impl Default for Fit {
    fn default() -> Self {
        Fit {
            detail: 1.0,
            lowest: 1.0,
            ground: GROUND_MOST,
            since: 0,
        }
    }
}

impl Fit {
    /// `full` is how much of the fullest list frame `frame` asked for: over 1 is too much.
    /// `next` is the number of the next frame to be drawn.
    /// `counted` is what the streamer counts for the ground now: more than one view shows, but
    /// it falls in step with it. None while that is changing: then the two speak of different
    /// pictures.
    pub fn measured(&mut self, frame: u64, next: u64, full: f32, counted: Option<f32>) {
        // What the streamer would count with that much of the lists in use. It takes seconds to
        // get there, and this asks for the same all the while.
        if let Some(counted) = counted {
            let ground = if self.detail < GROUND_NEXT {
                // Up as well as down: while a world loads, the streamer has counted little of it.
                counted * GROUND_GOAL / full.max(0.01)
            } else {
                // Up, gently, and no further than fits, or the streamer overshoots, is cut back,
                // and tries again. Never down: a view that needs little says nothing about the
                // next one, which would then have to wait for its detail.
                let fits = counted * ROOMY / full.max(0.01);
                (self.ground * GROUND_MORE).min(fits).max(self.ground)
            };
            self.ground = ground.clamp(GROUND_LEAST, GROUND_MOST);
        }
        if frame < self.since {
            return;
        }
        let step = if full > GOAL {
            // Half the distance is at least half the clusters. Never more than that at once:
            // a full list hides how much there really was.
            (GOAL / full).max(0.5)
        } else if full < ROOMY && self.detail < 1.0 {
            FINER
        } else {
            return;
        };
        self.detail = (self.detail * step).clamp(COARSEST, 1.0);
        self.lowest = self.lowest.min(self.detail);
        if step < 1.0 {
            self.since = next;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Draws `frames` frames whose answers come back three frames late.
    fn run(fit: &mut Fit, frames: std::ops::Range<u64>, cost: impl Fn(f32) -> f32) -> Vec<f32> {
        let mut asked = Vec::new();
        for n in frames.clone() {
            asked.push(cost(fit.detail));
            if n >= frames.start + 3 {
                fit.measured(
                    n - 3,
                    n + 1,
                    asked[(n - 3 - frames.start) as usize],
                    Some(1e6),
                );
            }
        }
        asked
    }

    #[test]
    fn a_view_that_fits_is_left_alone() {
        let mut fit = Fit::default();
        run(&mut fit, 0..100, |d| 0.7 * d);
        assert_eq!((fit.detail, fit.lowest), (1.0, 1.0));
    }

    #[test]
    fn too_much_is_brought_down_quickly_and_stays_still() {
        let mut fit = Fit::default();
        let asked = run(&mut fit, 0..200, |d| 0.1 + 4.0 * d * d);
        assert!(asked[20..].iter().all(|&a| a < 1.0), "{asked:?}");
        let end = &asked[150..];
        assert!(end.iter().all(|&a| a == end[0] || a > ROOMY && a <= GOAL));
    }

    /// A world that is only starting to load, in a list that plants already fill in part.
    #[test]
    fn a_world_that_loads_is_let_in() {
        for plants in [0.0, 0.3, 0.7, 0.9] {
            let mut fit = Fit::default();
            let mut counted = 1e4f32;
            for n in 0..3000 {
                if counted < fit.ground {
                    counted = (counted * 1.02).min(3e6);
                }
                let full = plants + counted / GROUND_MOST;
                fit.measured(n, n + 1, full, Some(counted));
            }
            // With so many plants there is no room for all of it, but always for some.
            let least = if plants < 0.5 { 3e6 } else { GROUND_LEAST };
            assert!(counted >= least, "{plants}: {counted}");
        }
    }

    /// High up little is drawn. After a jump down the next view may use all there is at once.
    #[test]
    fn an_easy_view_does_not_lower_the_limit() {
        let mut fit = Fit::default();
        for n in 0..600 {
            fit.measured(n, n + 1, 0.3, Some(3.6e6));
        }
        assert_eq!(fit.ground, GROUND_MOST);
    }

    /// A streamer that counts three times what is in view and follows its limit slowly.
    #[test]
    fn the_ground_gives_way_when_copies_are_not_enough() {
        let mut fit = Fit::default();
        let mut counted = 9e6f32;
        let mut fulls = Vec::new();
        for n in 0..3000 {
            if n % 15 == 0 && counted > fit.ground {
                counted *= 0.93;
            } else if n % 15 == 0 && counted < 0.92 * fit.ground {
                counted = (counted * 1.01).min(9e6);
            }
            let full = counted / 3.0 / 2e6 + 0.3 * fit.detail;
            fit.measured(n, n + 1, full, Some(counted));
            fulls.push(full);
        }
        let end = &fulls[600..];
        assert!(end.iter().all(|&f| f > 0.5 && f < 0.9), "{end:?}");
        assert!(fit.detail >= GROUND_NEXT, "{}", fit.detail);
    }

    /// What the streamer counts starts at nothing, while the world loads.
    #[test]
    fn a_start_does_not_leave_the_limit_too_low() {
        let mut fit = Fit::default();
        for n in 0..400 {
            let counted = 9e6 * (n as f32 / 120.0).min(1.0);
            fit.measured(n, n + 1, 1.25, Some(counted));
        }
        assert!((fit.ground / (9e6 * GROUND_GOAL / 1.25) - 1.0).abs() < 0.01);
    }

    #[test]
    fn detail_comes_back_when_there_is_room() {
        let mut fit = Fit::default();
        run(&mut fit, 0..60, |d| 4.0 * d);
        assert!(fit.detail < 0.25);
        run(&mut fit, 60..400, |d| 0.3 * d);
        assert_eq!(fit.detail, 1.0);
        assert!(fit.lowest < 0.25);
    }
}
