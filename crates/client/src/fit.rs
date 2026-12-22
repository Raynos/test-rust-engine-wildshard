//! Keeps the lists on the graphics card from filling up. A full list drops whatever comes
//! last, which leaves holes in the ground. So copies of models, by far the most of what is
//! drawn, get coarser before that happens, and fine again when there is room. If the ground
//! alone is too much, the streamer is given less room for it.

use gpu::rows::{MOST_TRIANGLES, PoolSizes};

/// Aim for this much of the fullest list.
const GOAL: f32 = 0.85;
/// Below this there is room to go finer again.
const ROOMY: f32 = 0.75;
/// How much finer in one step. Slow enough that nobody sees it.
const FINER: f32 = 1.03;
const COARSEST: f32 = 0.02;
/// When the list fills up although detail stays the same, it will be this many frames further on
/// before a change shows.
const AHEAD: f32 = 4.0;
/// When copies are this coarse, the ground must give way too, until there is room for them to
/// come back.
const GROUND_NEXT: f32 = 0.5;
const GROUND_GOAL: f32 = 0.7;
/// The ground takes a step finer when copies can make room for it and stay finer than this.
/// Higher than `GROUND_NEXT`, or the two would take turns for good.
const GROUND_BACK: f32 = 0.6;
/// The most that one such step adds to the ground.
const GROUND_STEP: f32 = 1.25;
/// `stream::steer` takes a step only if it then fills no more than this much of its limit.
const STREAMER_FILLS: f32 = 0.9;
const GROUND_MORE: f32 = 1.01;
/// The ground always gets this much. While a world loads the streamer has counted next to
/// nothing, and a limit made from that would let nothing more in, for good.
const GROUND_LEAST: f32 = GROUND_FIRST / 16.0;
/// All of the list of clusters: the streamer counts each as 96 triangles.
const GROUND_FIRST: f32 = 96.0 * PoolSizes::LAPTOP.seen as f32;
/// It also counts what near ground and buildings hide, which never gets into the list. So where
/// the list has room, it may count this much.
const GROUND_MOST: f32 = 2.0 * GROUND_FIRST;

pub struct Fit {
    /// Multiplies the distance at which a copy changes to its next coarser shape.
    pub detail: f32,
    pub lowest: f32,
    /// The triangles the streamer may count in its worst view.
    pub ground: f32,
    /// Frames numbered below this were drawn before the last change, so say nothing about it.
    since: u64,
    /// The last frame measured, and how full it was.
    last: (u64, f32),
    /// The detail of the last frames, by number.
    drawn: [f32; 64],
}

impl Default for Fit {
    fn default() -> Self {
        Fit {
            detail: 1.0,
            lowest: 1.0,
            ground: GROUND_FIRST,
            since: 0,
            last: (0, 1.0),
            drawn: [1.0; 64],
        }
    }
}

impl Fit {
    /// `full` is how much of the fullest list frame `frame` asked for: over 1 is too much.
    /// `next` is the number of the next frame to be drawn.
    /// `of_copies` is the share that copies of models have in it.
    /// `counted` is what the streamer counts for the ground now: more than one view shows, but
    /// it falls in step with it. None while that is changing: then the two speak of different
    /// pictures.
    pub fn measured(
        &mut self,
        frame: u64,
        next: u64,
        full: f32,
        of_copies: f32,
        counted: Option<f32>,
    ) {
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
                let more = GOAL * 0.95 / full.max(0.01);
                // Copies give way first, also for what the ground had to give up earlier: where
                // this ends must not depend on how it got there.
                let copies = full * of_copies * (GROUND_BACK / self.detail).min(1.0);
                let ground = full * (1.0 - of_copies);
                let more = more.max(((GOAL - copies) / ground.max(0.01)).min(GROUND_STEP));
                let fits = counted * more / STREAMER_FILLS;
                (self.ground * GROUND_MORE).min(fits).max(self.ground)
            };
            self.ground = ground.clamp(GROUND_LEAST, GROUND_MOST);
        }
        let (before, was) = std::mem::replace(&mut self.last, (frame, full));
        self.drawn[(next % 64) as usize] = self.detail;
        if frame < self.since {
            return;
        }
        // Flying towards something heavy, it must give way before the list is full, not after.
        let same = self.drawn[(before % 64) as usize] == self.drawn[(frame % 64) as usize];
        let grows = if same && before < frame {
            (full - was).max(0.0) / (frame - before) as f32
        } else {
            0.0
        };
        let full = full + grows * AHEAD;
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
        self.drawn[(next % 64) as usize] = self.detail;
        self.lowest = self.lowest.min(self.detail);
        if step < 1.0 {
            self.since = next;
        }
    }
}

/// So many frames are judged together, by the quickest: other programs share the card, and a frame
/// that waits for them says nothing about what we draw.
const FRAMES: u32 = 60;
const FEWEST_TRIANGLES: f32 = 2_000_000.0;

/// Sets how many triangles a frame may draw by the time that frames take: down soon, up slowly,
/// and between the two a wide band where nothing changes, so that detail never breathes.
pub struct Pace {
    /// Milliseconds; 0 for no limit.
    aim: f32,
    pub triangles: f32,
    quickest: f32,
    drawn: f32,
    frames: u32,
    /// The detail is still following the last change.
    follows: bool,
}

impl Pace {
    pub fn new(aim: f32) -> Self {
        Pace {
            aim,
            triangles: MOST_TRIANGLES as f32,
            quickest: f32::INFINITY,
            drawn: 0.0,
            frames: 0,
            follows: false,
        }
    }

    pub fn frame(&mut self, ms: f32, triangles: f32) {
        if self.aim <= 0.0 || ms <= 0.0 {
            return;
        }
        if ms < self.quickest {
            (self.quickest, self.drawn) = (ms, triangles);
        }
        self.frames += 1;
        if self.frames < FRAMES {
            return;
        }
        let (over, drawn) = (self.quickest / self.aim, self.drawn);
        (self.quickest, self.frames) = (f32::INFINITY, 0);
        if std::mem::take(&mut self.follows) {
            return;
        }
        let was = self.triangles;
        if over > 1.1 {
            // `Fit` fills no more than `GOAL` of it.
            self.triangles = was.min(drawn / GOAL) * (1.0 / over).max(0.8);
        } else if over < 0.85 && drawn > 0.6 * was {
            // A view that draws little says nothing about what a full one would take.
            self.triangles = was * 1.04;
        }
        self.triangles = self
            .triangles
            .clamp(FEWEST_TRIANGLES, MOST_TRIANGLES as f32);
        self.follows = self.triangles != was;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Draws as much as it may, at so many milliseconds for a million triangles.
    fn paced(pace: &mut Pace, frames: u32, wants: f32, cost: f32) -> Vec<f32> {
        let mut most = Vec::new();
        let mut drawn = wants.min(pace.triangles * GOAL);
        for n in 0..frames {
            drawn += (wants.min(pace.triangles * GOAL) - drawn) * 0.1;
            // Every other frame waits for another program.
            let waits = if n % 2 == 0 { 9.0 } else { 0.0 };
            pace.frame(1.0 + cost * drawn / 1e6 + waits, drawn);
            most.push(pace.triangles);
        }
        most
    }

    #[test]
    fn slow_frames_get_fewer_triangles_and_then_nothing_moves() {
        let mut pace = Pace::new(6.0);
        let most = paced(&mut pace, 3000, 9e6, 1.0);
        let ms = 1.0 + most[2999] * GOAL / 1e6;
        assert!((5.0..=6.7).contains(&ms), "{ms}");
        assert!(most[1500..].iter().all(|&m| m == most[2999]));
        assert!(
            most.windows(2).all(|w| w[1] <= w[0]),
            "went up on the way down"
        );
    }

    #[test]
    fn quick_frames_get_more_but_an_easy_view_changes_nothing() {
        let mut pace = Pace::new(6.0);
        pace.triangles = 4e6;
        assert!(paced(&mut pace, 600, 1e6, 0.3).iter().all(|&m| m == 4e6));
        let most = paced(&mut pace, 12_000, 9e6, 0.3);
        assert!(most[11_999] > 9e6, "{}", most[11_999]);
        assert!(most.windows(2).all(|w| w[1] >= w[0]));
    }

    #[test]
    fn without_an_aim_all_is_allowed() {
        let mut pace = Pace::new(0.0);
        paced(&mut pace, 600, 9e6, 9.0);
        assert_eq!(pace.triangles, MOST_TRIANGLES as f32);
    }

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
                    0.8,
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

    /// Three seconds of flying towards something that would fill the list three times over.
    #[test]
    fn it_gives_way_before_the_list_is_full() {
        let mut fit = Fit::default();
        let mut asked = Vec::new();
        for n in 0..600u64 {
            asked.push((0.2 + 3.0 * (n as f32 / 360.0).min(1.0)) * fit.detail * fit.detail);
            if n >= 3 {
                fit.measured(n - 3, n + 1, asked[n as usize - 3], 1.0, None);
            }
        }
        assert!(asked.iter().all(|&a| a < 0.95), "{asked:?}");
        assert!(asked[400..].iter().all(|&a| a > 0.7));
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
                let full = plants + counted / GROUND_FIRST;
                fit.measured(n, n + 1, full, 0.0, Some(counted));
            }
            // With so many plants there is no room for all of it, but always for some.
            let least = if plants < 0.5 { 3e6 } else { GROUND_LEAST };
            assert!(counted >= least, "{plants}: {counted}");
        }
    }

    /// Lists shared by copies and ground. The streamer changes the ground by whole steps, each
    /// of which slides in over a second or so.
    fn shared(mut fit: Fit, mut land: f32, wants: f32, copies: f32) -> (f32, f32) {
        let (mut goes, mut still) = (land, 0);
        let mut last = (0.0, 0.0);
        for n in 0..20_000 {
            if still > 60 && goes > fit.ground {
                goes = 0.94 * fit.ground;
            } else if still > 60 && goes < 0.84 * fit.ground {
                goes = (0.9 * fit.ground).min(wants);
            }
            let step = goes - land;
            land += step.clamp(-0.02 * wants, 0.02 * wants);
            still = if step == 0.0 { still + 1 } else { 0 };
            let theirs = copies * fit.detail * fit.detail;
            let full = land / GROUND_FIRST + theirs;
            let counted = (still > 30).then_some(land);
            fit.measured(n, n + 1, full, theirs / full, counted);
            if n == 15_000 {
                last = (fit.detail, land);
            }
        }
        assert_eq!(last, (fit.detail, land), "still moving after four minutes");
        last
    }

    #[test]
    fn where_it_ends_does_not_depend_on_how_it_got_there() {
        for (land, copies) in [(0.5, 0.45), (0.7, 0.3), (0.65, 0.9), (0.4, 0.2)] {
            let wants = land * GROUND_FIRST;
            let fresh = shared(Fit::default(), 1e4, wants, copies);
            for (detail, ground) in [(0.3, 0.3), (1.0, 0.4), (0.55, 0.2), (0.05, 1.0)] {
                let ground = ground * GROUND_FIRST;
                let fit = Fit {
                    detail,
                    ground,
                    ..Fit::default()
                };
                let end = shared(fit, ground.min(wants), wants, copies);
                // Copies may stop anywhere between `ROOMY` and `GOAL`, or detail would breathe.
                let full = |e: (f32, f32)| e.1 / GROUND_FIRST + copies * e.0 * e.0;
                assert!((end.1 / fresh.1 - 1.0).abs() < 0.2, "{end:?} {fresh:?}");
                assert!(end.0 == 1.0 || full(end) >= ROOMY - 0.01, "{end:?}");
                assert!(full(end) <= GOAL, "{end:?}");
                // Copies give way first.
                assert!(end.1 > 0.95 * wants || end.0 < 0.8, "{end:?} of {wants}");
            }
        }
    }

    /// High up little is drawn. After a jump down the next view may use all there is at once.
    #[test]
    fn an_easy_view_does_not_lower_the_limit() {
        let mut fit = Fit::default();
        for n in 0..600 {
            fit.measured(n, n + 1, 0.3, 0.5, Some(3.6e6));
        }
        assert!(fit.ground >= GROUND_FIRST);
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
            let of_copies = 0.3 * fit.detail / full;
            fit.measured(n, n + 1, full, of_copies, Some(counted));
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
            fit.measured(n, n + 1, 1.25, 0.3, Some(counted));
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
