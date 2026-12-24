//! Finds the detail that fits.
//!
//! When a pool or the triangle list runs short, first load less far ahead. Only when that
//! isn't enough does everything get coarser together, by one number, the quality: the last
//! resort, and a failed run.
//!
//! The quality isn't felt for in small steps, because each step takes seconds to show. For
//! everything known, loaded or not, there is one quality at which it would come in. So one
//! sweep over it all gives the size of the world at every quality, and from that comes the
//! one that fits. Only what nobody has read about yet is missing, one step finer at most.
//!
//! One number stands for the whole picture: how far it has come down a ladder on which land and
//! copies of models take turns, see [`detail_at`]. So the sweep counts every copy too, by
//! `costs.rs`. It counts for here and now, and in turn for where the camera will be in two
//! seconds.
//!
//! What it can't know is what hills hide, and plants. So the graphics card's own count, a few
//! frames late, corrects it: up at once, down slowly. It never steers by itself.

use crate::brain::{BLOCK_TRIS, Brain, Config, NO_CAP, Node, Soft, FAR_PAGE_TRIS, FIXED, MARGIN_MIN, NEAR_ERROR, NEAR_POWER, NO_SLOT, ON, UNSEEN, USED, WHOLE_WITHIN, ZONE_TRIS, key};
use crate::pool::State;
use crate::seats::{Needing, loads_to, tighter};
use crate::shaders::{LIVE_AT, live_until};
use crate::costs::{Clump, cost};
use crate::meta::MODEL;
use crate::pos::{Box3, V3, WorldPos, box_dist, dot, len, scale};
use crate::view::{EYE, WIDE, PerView, VIEWS, Views, add, add_times, axes_of, planes, sees, worst};
use crate::wheel::NONE;
use std::cell::Cell;

/// Levels of quality, eight to each halving, from 1 down to 1/64.
const PER_HALVING: f32 = 8.0;
const LEVELS: usize = 49;
const COARSEST: f32 = 6.0;
/// Over this share of a limit, give way.
const FULL: f32 = 1.0;
/// Under this, take some back. The gap is what keeps it from swinging.
const ROOMY: f32 = 0.84;
/// Where to land coming down.
const GOAL: f32 = 0.94;
/// Up to here detail comes back at full speed, and from there ever slower: `Config::back_px_per_s`.
const MUCH_ROOM: [f32; 2] = [0.7, 0.9];
/// And going up, where part of what will come isn't known yet.
const RAISE_TO: f32 = 0.9;
/// Whoever has stood still for so many seconds gets all that fits, up to these shares of the lists and of the pools.
/// With only the room that a flight wants to see before detail comes back, the way there decided what a place looked
/// like: nothing gets coarser before 98 %, and nothing came back above [`ROOMY`].
const STOOD_S: f32 = 0.5;
/// The lists hardly notice detail near the top: on real land 1 % of them was 12 % of detail. So where they end has to be
/// near their limit, or what the forecast is off by decides what is seen.
const REST_TO: [f32; 2] = [0.975, 0.965];
/// What the forecast says is only the first guess then: 0.5 % of a pool can be 7 % of detail. From there it tries by
/// so many halvings, twice as many each time it worked, and half as many as failed. This little is not worth a try.
const PROBE: f32 = 1.0 / 16.0;
const PROBE_LEAST: f32 = 1.0 / 32.0;
/// The most that is tried in one go beyond what the forecast says.
const REST_RAISE: f32 = 0.5;
/// For trials: rest as it was before.
pub static OLD_REST: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// Pools are held a little lower, because other things share them for a while.
const POOLS_FULL: f32 = 0.97;
const POOLS_GOAL: f32 = 0.92;
/// Every other sweep counts for where the camera will be in so many seconds.
const AHEAD_S: f32 = 3.0;
/// The ladder, in halvings: the land goes to 0.85 of its distances, then copies do, then the
/// land goes to 0.6, and then copies do.
const FIRST_STEP: f32 = 0.234_465;
const SECOND_STEP: f32 = 0.502_5;
const BOTH_STEPS: f32 = FIRST_STEP + SECOND_STEP;
/// Its end. Further down the card's lists no longer matter: they drop the farthest things. Only
/// for the brain's own pools does the land go on.
const FLOOR: f32 = 2.0 * BOTH_STEPS;
/// For trials: halvings that copies of models give for the pools after that, before the land goes on.
static THIRD: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
/// For trials: do the card's lists take that step too?
pub static LISTS_TOO: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// For trials: ground pictures and what else hangs on a zone's top group get less sharp too, down to this share.
pub static TOP_SHARP: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0x3f80_0000);
pub(crate) fn top_sharp(sharp: f32) -> f32 {
    sharp.max(f32::from_bits(TOP_SHARP.load(std::sync::atomic::Ordering::Relaxed)))
}
pub fn set_third(halvings: f32) {
    THIRD.store(halvings.to_bits(), std::sync::atomic::Ordering::Relaxed);
}
fn third() -> f32 {
    f32::from_bits(THIRD.load(std::sync::atomic::Ordering::Relaxed))
}
/// The first level at which copies have given anything, and the first at which they gave all.
const FIRST_GIVE: usize = (FIRST_STEP * PER_HALVING) as usize + 1;
fn last_give() -> usize {
    ((FLOOR + third()) * PER_HALVING) as usize + 1
}
/// Pages needed go with about this power of the distances of all things. Measured with ten zones on a phone's screen.
const EVEN_FROM: f32 = 25.0;
const EVEN_YIELDS: f32 = 0.4;
/// Halvings of them to give in one go, at least and at most.
const EVEN_STEP: [f32; 2] = [0.05, 0.3];
/// They come back while the pools are less full than this: with the least step there is room for them then.
const EVEN_BACK: f32 = 0.88;
/// Seconds in which the graphics card's count is believed, when it is higher and when lower.
const UP_S: f32 = 0.5;
const DOWN_S: f32 = 1.5;
/// How much higher than its last count it may be a moment later. While pages are on their way the sweep
/// counts copies as if they were there, so it can say twice what the card draws.
const CARD_MARGIN: f32 = 1.2;
/// A page that nobody has read yet may lead to so many more.
const BLIND_BRINGS: f32 = 3.0;
/// What waits is put in order again when the camera has turned by more than 10 degrees, as a cosine.
const SAME_ORDER: f32 = 0.985;
/// The picture moves fast from so many radians a second on: no eye can follow a thing in it then.
const FAST: f32 = 3.0;
/// For so many seconds a thing is new in view, looked at in so many steps.
const NEW_S: f32 = 0.05;
const NEW_STEPS: usize = 3;
/// A quick turn goes further than this, as a cosine, from where it looked lately. For so many seconds after it, what
/// comes late hurries.
const QUICK_TURN: f32 = 0.7;
const LATELY_S: f32 = 0.3;
const HURRY_S: f32 = 1.5;
/// What will be in view so many seconds from now loads like what is in view.
const SOON_S: [f32; 2] = [0.1, 0.25];
/// The view may have turned by this much since the sweep, as a cosine.
const SAME_VIEW: f32 = 0.998;
/// Halvings to take back at once. What lies beyond isn't known until this has loaded.
const RAISE: f32 = 1.0;
const RAISE_FLYING: f32 = 0.25;
/// Each time it had to go again, the next try is half as big, down to this, and stays under the
/// level that failed. So a world right at its limit comes to rest, and doesn't pulse.
const RAISE_LEAST: f32 = 1.0 / 16.0;
/// The share by which the reach of zones' own shaders grows in a second. From the shortest to the longest it
/// takes two seconds: nobody should stand before plain bark for longer, and the look still fades in.
const LIVE_RISES: f32 = 0.9;
/// Near pages are loaded this much further off than that.
const LIVE_MORE: f32 = 1.15;

/// Detail that must go again within this many seconds came back too soon.
const TAKEN_BACK: f64 = 6.0;
/// Metres of flight after which that says nothing any more.
const ELSEWHERE: f32 = 200.0;

/// Between these two something is about to overflow, and quality goes down faster and faster, at
/// most by this much in a second. The card's lists have a tenth more room than their limits say.
const POOL_BRIM: [f32; 2] = [0.98, 1.03];
const LIST_BRIM: [f32; 2] = [1.06, 1.11];
const HURRIES: f32 = 0.4;
/// The place of the tiles in `Stats::full`.
const TILES: usize = 1;
/// Quality moves in steps of so many halvings, a hundredth. Each is a twenty-fifth of a slide from one shape to the next.
const SHOWN: f32 = 0.014;
/// After a jump, detail goes straight to what fits until all has loaded, or until so many seconds
/// of flight.
const SETTLES_S: f32 = 5.0;

/// Something that takes room, counted at the lowest quality level it needs.
type Levels = [f32; LEVELS];

/// What is counted for the two lists: room for clusters, 96 for each, and triangles.
type Two<T> = [T; 2];

/// The size of the known world at every quality.
struct Curves {
    lists: Two<[PerView; LEVELS]>,
    /// The same without any quality: things that never leave.
    always: Two<PerView>,
    entries: Levels,
    /// At the margin in use, and at the least one.
    pages: [Levels; 2],
    nodes: [Levels; 2],
    /// The same for what lies outside the view, with `Config::view_first`: by the halvings of its distance
    /// at which it goes.
    outside: [Levels; 2],
    nodes_outside: [Levels; 2],
    entries_outside: Levels,
    /// Pages whose record hasn't come, so nobody knows yet what they lead to.
    blind: Levels,
    /// For [`crate::Stats::near_lacks`].
    lacks: u32,
}

/// Marks a level in [`Asset::counted`] of something seen.
const SEEN: usize = 128;

impl Curves {
    /// `outside` is the level of something outside the view.
    fn entry_sum(&mut self, level: usize, outside: Option<usize>) -> &mut f32 {
        match outside {
            Some(o) => &mut self.entries_outside[o],
            None => &mut self.entries[level],
        }
    }

    fn page_sum(&mut self, m: usize, level: usize) -> &mut f32 {
        if level >= SEEN { &mut self.pages[m][level - SEEN] } else { &mut self.outside[m][level] }
    }
    const EMPTY: Curves = Curves {
        lists: [[[0.0; VIEWS]; LEVELS]; 2],
        always: [[0.0; VIEWS]; 2],
        entries: [0.0; LEVELS],
        pages: [[0.0; LEVELS]; 2],
        nodes: [[0.0; LEVELS]; 2],
        outside: [[0.0; LEVELS]; 2],
        nodes_outside: [[0.0; LEVELS]; 2],
        entries_outside: [0.0; LEVELS],
        blind: [0.0; LEVELS],
        lacks: 0,
    };
}

pub(crate) struct Sizes {
    views: Views,
    sum: Box<Curves>,
    /// How far off near pages count, at every quality.
    live: Levels,
    at: usize,
    sweep: u32,
    begun: f64,
    /// When the last sweep for here began.
    begun_here: f64,
    now_sum: Two<PerView>,
    /// The way to where this sweep counts, or nothing for here.
    ahead: V3,
    here: bool,
    /// Where the camera looked when the last sweep for here began, and what it said of that view.
    dir: V3,
    swept_dir: V3,
    expected: Two<f32>,
    expected_at: f32,
    /// What the graphics card counts, against that.
    pub fix: Two<f32>,
    /// Triangles drawn now in the worst direction.
    pub view_now: f32,
    /// How full the fullest of the lists is, for the picture as it is now.
    pub full_now: f32,
    /// How full the fullest of the card's lists is at each quality: here, and a little ahead.
    drawn: Two<Levels>,
    /// The same for the list of entries.
    entries: Two<Levels>,
    /// What the things outside the view add to that, by the halvings that they have lost.
    entries_outside: Two<Levels>,
    /// The same for the pools, at the margin in use and at the least one.
    pools: [Levels; 2],
    /// What the things outside the view add to that, by the halvings that they have lost.
    outside: [Levels; 2],
    blind: Levels,
    /// Triangles really drawn when all was quiet, against what the sweep said.
    true_tris: f32,
    /// Triangles drawn all round, kept up to date with every group that comes and goes.
    pub drawn_all: f64,
    /// The share of those that the worst direction sees, from the last sweep.
    seen: f64,
    refused: Cell<bool>,
    changed_at: f64,
    /// Whether the camera turned since the frame before.
    pub(crate) turned: bool,
    /// The sides of what it sees now, and will see [`SOON_S`] from now if it goes on turning.
    aims: [[V3; 4]; 3],
    /// Whether the picture moves fast now.
    fast: bool,
    /// The sides of what it saw in the last moments, the oldest at `past_at`, and the seconds since the last one.
    past: [[V3; 4]; NEW_STEPS],
    past_at: usize,
    past_s: f32,
    /// Where it looked lately, and the seconds that are left to hurry after a quick turn.
    lately: V3,
    hurry_s: f32,
    /// Where it looked when the queue was last put in order.
    pub order_dir: V3,
    /// Sweeps since a jump that found nothing left to load and nothing to change, and seconds
    /// of flight since then.
    calm: u32,
    flown_s: f32,
    raised_at: f64,
    /// Seconds to wait before taking detail back. Doubles each time it had to go again soon.
    pub(crate) patience: f64,
    /// Halvings to take back at the next try, at most, and how many the last one took.
    pub(crate) raise: f32,
    raised_by: f32,
    /// The halvings of the last try that failed. The next ones stay coarser.
    pub(crate) barred: f32,
    /// Whoever stands here has had back what the pools gave up on the way.
    pub(crate) asked_again: bool,
    /// Where the camera was when it had to go again.
    taken_at: WorldPos,
    /// When the share that all things give last changed, when it last came back, and how far it may.
    even_at: f64,
    even_back_at: f64,
    even_bar: f32,
    /// When it last flew fast.
    flew_at: f64,
}

/// Turns "needs level x or finer" into "in use at level x".
fn total(of: &mut Levels) {
    for k in (0..LEVELS - 1).rev() {
        of[k] += of[k + 1];
    }
}

fn at(curve: &Levels, halvings: f32) -> f32 {
    let x = (halvings * PER_HALVING).clamp(0.0, (LEVELS - 1) as f32);
    let k = (x as usize).min(LEVELS - 2);
    curve[k] + (curve[k + 1] - curve[k]) * (x - k as f32)
}

/// The fewest halvings at which `curve` fits under `goal`. If nothing fits, the fewest that
/// bring it as low as it goes: beyond that, detail would be lost for nothing.
fn fit(curve: &Levels, goal: f32) -> f32 {
    let last = curve[LEVELS - 1];
    let goal = goal.max(last * 1.02);
    let Some(k) = (1..LEVELS).rev().find(|&k| curve[k - 1] > goal) else { return 0.0 };
    let (fine, coarse) = (curve[k - 1], curve[k]);
    (k as f32 - ((goal - coarse) / (fine - coarse).max(1.0e-9)).clamp(0.0, 1.0)) / PER_HALVING
}

impl Sizes {
    pub fn new(cfg: &Config) -> Self {
        Self {
            views: Views::new(cfg.aspect, cfg.fov_y),
            sum: Box::new(Curves::EMPTY),
            live: [0.0; LEVELS],
            at: 0,
            sweep: 1,
            begun: 0.0,
            begun_here: 0.0,
            now_sum: [[0.0; VIEWS]; 2],
            ahead: [0.0; 3],
            here: true,
            dir: [0.0; 3],
            swept_dir: [0.0; 3],
            expected: [0.0; 2],
            expected_at: 0.0,
            fix: [1.0; 2],
            view_now: 0.0,
            full_now: 0.0,
            drawn: [[0.0; LEVELS]; 2],
            entries: [[0.0; LEVELS]; 2],
            entries_outside: [[0.0; LEVELS]; 2],
            pools: [[0.0; LEVELS]; 2],
            outside: [[0.0; LEVELS]; 2],
            blind: [0.0; LEVELS],
            true_tris: 1.0,
            drawn_all: 0.0,
            seen: 1.0,
            refused: Cell::new(false),
            changed_at: 0.0,
            turned: false,
            aims: [[[0.0; 3]; 4]; 3],
            fast: false,
            past: [[[0.0; 3]; 4]; NEW_STEPS],
            past_at: 0,
            past_s: 0.0,
            lately: [0.0; 3],
            hurry_s: 0.0,
            order_dir: [0.0; 3],
            calm: 0,
            flown_s: 0.0,
            raised_at: f64::MIN,
            patience: 0.0,
            raise: RAISE,
            raised_by: 0.0,
            barred: 0.0,
            asked_again: false,
            taken_at: WorldPos::default(),
            even_at: 0.0,
            even_back_at: f64::MIN,
            even_bar: 0.0,
            flew_at: f64::MIN,
        }
    }
    /// After a jump a whole new place can come in at once, before a sweep has seen any of it.
    /// Rather than flood the renderer's list, finer groups then wait for the sweep. That makes
    /// them late, so if the renderer itself leaves out the farthest things, only a real flood waits.
    pub fn no_room(&self, view_tris: f32, drops: bool) -> bool {
        let most = if drops { 2.0 } else { 1.05 };
        let full = self.drawn_all * self.seen * f64::from(self.fix[0]) > f64::from(view_tris) * most;
        self.refused.set(self.refused.get() | full);
        full
    }
    fn restart(&mut self, now: f64) {
        *self.sum = Curves::EMPTY;
        self.now_sum = [[0.0; VIEWS]; 2];
        self.at = 0;
        self.sweep += 1;
        self.begun = now;
        self.swept_dir = if self.here { self.dir } else { self.swept_dir };
    }

    pub fn just_changed(&self, now: f64) -> bool {
        now - self.changed_at < 1.0
    }

    /// Does the camera see any of a ball? Yes, if nobody said where it looks.
    pub fn in_view(&self, c: V3, radius: f32) -> bool {
        self.dir == [0.0; 3] || sees(&self.aims[0], c, radius)
    }

    /// The same for a box, given by its least and its greatest corner, seen from the camera. A ball round a whole zone
    /// reaches far beyond it. The four side planes alone let through a wide box right behind the camera, so some of it
    /// must be in front as well. Before the first view nobody knows, so it says no.
    pub fn sees_box(&self, b: [f32; 6]) -> bool {
        let reaches = |n: &V3| dot(*n, std::array::from_fn(|k| b[k + if n[k] > 0.0 { 3 } else { 0 }])) >= 0.0;
        self.dir != [0.0; 3] && self.aims[0].iter().chain([&self.dir]).all(reaches)
    }

    /// And will it in a moment, if it goes on turning and moves by `vel` a second?
    pub fn in_view_soon(&self, c: V3, radius: f32, vel: V3) -> bool {
        self.in_view(c, radius) || self.aims[1..].iter().zip(SOON_S).any(|(a, s)| sees(a, std::array::from_fn(|k| c[k] - vel[k] * s), radius))
    }
    /// May a thing change at once? While the picture moves so fast that no eye can follow it, and in the first moment
    /// that it is in view: nobody knows then what it looked like before.
    pub fn unnoticed(&self, c: V3, radius: f32) -> bool {
        let past = &self.past[self.past_at];
        self.fast || *past != [[0.0; 3]; 4] && !sees(past, c, radius)
    }

    /// Was there a quick turn just now?
    pub fn hurries(&self) -> bool {
        self.hurry_s > 0.0
    }

    /// Has it turned so far that what waits is in the wrong order?
    pub fn new_order(&mut self) -> bool {
        let new = dot(self.dir, self.order_dir) < SAME_ORDER * len(self.dir) * len(self.order_dir) || self.order_dir == [0.0; 3];
        if new {
            self.order_dir = self.dir;
        }
        new
    }

    fn watch_turns(&mut self, dir: V3, dt: f32) {
        let cos = |a: V3, b: V3| dot(a, b) / (len(a) * len(b)).max(1.0e-9);
        if self.dir == [0.0; 3] {
            self.lately = dir;
            return;
        }
        self.fast = cos(dir, self.dir).clamp(-1.0, 1.0).acos() > FAST * dt;
        self.past_s += dt;
        if self.past_s >= NEW_S / NEW_STEPS as f32 {
            self.past_s = 0.0;
            self.past[self.past_at] = self.aims[0];
            self.past_at = (self.past_at + 1) % NEW_STEPS;
        }
        let part = (dt / LATELY_S).min(1.0);
        self.lately = std::array::from_fn(|k| self.lately[k] + (dir[k] - self.lately[k]) * part);
        self.hurry_s = if cos(dir, self.lately) < QUICK_TURN { HURRY_S } else { (self.hurry_s - dt).max(0.0) };
    }

    /// `dt`: the seconds that the last frame took.
    pub fn look(&mut self, dir: V3, cfg: &Config, dt: f32) {
        self.turned = dir != self.dir;
        self.watch_turns(dir, dt);
        for (aim, s) in self.aims.iter_mut().zip([0.0, SOON_S[0], SOON_S[1]]) {
            let on = if self.dir == [0.0; 3] || dt <= 0.0 { 0.0 } else { s / dt };
            let turn: V3 = std::array::from_fn(|k| (dir[k] - self.dir[k]) * on);
            // At most about 60 degrees. A jump of the view says nothing about what comes next.
            let most = (1.7 / len(turn).max(1.0e-6)).min(1.0);
            *aim = planes(axes_of(std::array::from_fn(|k| dir[k] + turn[k] * most)), cfg.aspect, cfg.fov_y);
        }
        self.dir = dir;
        self.views.look(dir, cfg.aspect, cfg.fov_y, cfg.turn_deg.to_radians());
    }

    pub fn turned(&self) -> bool {
        self.turned
    }

    /// What must fit, of a sum for each direction.
    fn must_fit(&self, sum: &PerView, [wide, all]: [f32; 2]) -> f32 {
        if self.dir == [0.0; 3] { worst(sum) } else { sum[EYE].max(sum[WIDE] * wide).max(worst(sum) * all) }
    }

    /// For trials without a card: as if hiding left this share of what the sweep counts.
    pub fn pretend(&self, share: f32) -> Two<f32> {
        self.expected.map(|e| e * share)
    }

    /// Learns from what the graphics card counted.
    pub fn compare(&mut self, real: Two<f32>, short: bool, down: f32, dt: f32, settling: bool) {
        let same = dot(self.dir, self.swept_dir) > SAME_VIEW && (down - self.expected_at).abs() < 0.04;
        if !same {
            return;
        }
        for (k, fix) in self.fix.iter_mut().enumerate() {
            // Next to nothing in view says nothing about the rest.
            if self.expected[k] < 1.0e6 {
                continue;
            }
            let ratio = (real[k] / self.expected[k]).clamp(0.2, 2.0);
            let ratio = if ratio > *fix { ratio } else { (ratio * CARD_MARGIN).min(*fix) };
            let seconds = if ratio > *fix || settling { UP_S } else { DOWN_S };
            if ratio > *fix || !short {
                *fix += (ratio - *fix) * (dt / seconds).min(1.0);
            }
        }
    }
}

/// How many halvings of their distances the land and copies of models have given, so far down
/// the ladder.
fn given_at(down: f32) -> [f32; 2] {
    let land = down.min(FIRST_STEP) + (down - 2.0 * FIRST_STEP).clamp(0.0, SECOND_STEP) + (down - FLOOR - third()).max(0.0);
    let models = (down - FIRST_STEP).clamp(0.0, FIRST_STEP) + (down - FIRST_STEP - BOTH_STEPS).clamp(0.0, SECOND_STEP + third());
    [land, models]
}

/// The share of their distances that the land and copies of models keep, so far down.
pub(crate) fn detail_at(down: f32) -> [f32; 2] {
    given_at(down).map(|h| (-h).exp2())
}

/// How far down until the land has given more than so many halvings.
fn land_gives(halvings: f32) -> f32 {
    halvings + if halvings < FIRST_STEP { 0.0 } else if halvings < BOTH_STEPS { FIRST_STEP } else { BOTH_STEPS + third() }
}

/// The same for models, which never give more than both steps.
fn models_give(halvings: f32) -> f32 {
    if halvings < FIRST_STEP {
        halvings + FIRST_STEP
    } else if halvings < BOTH_STEPS + third() {
        halvings + BOTH_STEPS
    } else {
        COARSEST
    }
}

impl crate::Costs {
    /// Does any copy that this group places leave with distance?
    pub(crate) fn thins(&self, group: u32) -> bool {
        let Some(g) = self.groups.get(group as usize) else { return false };
        let first = g.first_clump as usize;
        self.clumps.get(first..first + usize::from(g.clumps)).is_some_and(|c| c.iter().any(|c| c.gone_at > 0.0))
    }
}

/// The same group is priced at up to three distances. The model's near floor and
/// the reach-only parts of the two logarithms are shared.
/// Keep this local to one visit. Even the next group may have another cap.
struct Steps {
    reach: f32,
    cap: f32,
    floor: Option<f32>,
    own: Option<f32>,
    land: Option<f32>,
}

impl Steps {
    #[inline]
    fn new(reach: f32, cap: f32) -> Self {
        Self { reach, cap, floor: None, own: None, land: None }
    }

    /// How far down the ladder something is no longer wanted. A part of a model has a `cap`.
    #[inline]
    fn gone_at(&mut self, b: &Brain, d: f32) -> f32 {
        let own = b.falls_at(self.reach, d, &mut self.own);
        if own < 0.0 {
            return own;
        }
        if self.cap == NO_CAP {
            return land_gives(own);
        }
        if d < *self.floor.get_or_insert_with(|| b.near_floor(self.reach)) {
            return COARSEST;
        }
        let land = b.falls_at(self.cap, d, &mut self.land);
        models_give(own).min(if land < 0.0 { land } else { land_gives(land) })
    }
}

impl Brain {
    /// How many halvings of quality it takes until something `d` metres away, wanted within
    /// `reach`, is no longer wanted. The other way round from `soften`. Below 0: not wanted.
    /// `half` keeps the part that hangs on `reach` alone.
    #[inline]
    fn falls_at(&self, reach: f32, d: f32, half: &mut Option<f32>) -> f32 {
        if d >= reach {
            return -1.0;
        }
        let far = self.cfg.far_first;
        let away = (reach / d.max(0.01)).log2();
        let half = *half.get_or_insert_with(|| {
            let start = self.reach * NEAR_ERROR;
            if reach <= start { 0.0 } else { 0.5 * (reach / start).log2() }
        });
        if away * far <= half { away } else { (away - half) / (1.0 - far).max(0.01) }
    }

    /// The level a thing needs: when it is wanted for its shape, and for loading at the
    /// margin in use and at the least one.
    #[inline]
    fn levels(&self, d: f32, [reach, cap, held]: [f32; 3], [have, seen]: [bool; 2]) -> [Option<usize>; 3] {
        // Without a seat nothing of it is drawn there, whatever the quality.
        if d > loads_to(held) {
            return [None; 3];
        }
        let mut lead = self.cfg.lead_s * self.top;
        // As in `wanted`: what is here already is kept a little longer.
        let keep = if have { reach * 0.02 + 4.0 } else { 0.0 };
        // The ladder is there at any quality.
        let ladder = if self.winners.on { self.ladder(reach) } else { 0.0 };
        let seen = seen || self.winners.by_view;
        if !seen {
            lead = lead.min(ladder);
        }
        let load = reach * self.cfg.lead_mul;
        let level = |d: f32, steps: &mut Steps| {
            if d < ladder || !seen {
                return (d < ladder).then_some(LEVELS - 1);
            }
            let h = steps.gone_at(self, d);
            (h >= 0.0).then_some(((h * PER_HALVING) as usize).min(LEVELS - 1))
        };
        let now = d - lead * self.stats.margin - keep;
        let least = d - lead * MARGIN_MIN - keep;
        let mut steps = Steps::new(load, cap);
        let here = level(now, &mut steps);
        // Only look_ahead asks about an unlinked child. It returns at once
        // when this margin does not need the child, charging one as before.
        if !have && here.is_none() {
            return [None; 3];
        }
        let draw = if load.to_bits() == reach.to_bits() {
            level(d, &mut steps)
        } else {
            level(d, &mut Steps::new(reach, cap))
        };
        [draw, here, if least == now { here } else { level(least, &mut steps) }]
    }

    /// For something outside the view: how many halvings of its distance it takes until it isn't loaded any
    /// more, as a level, at the margin in use and at the least one. Last, until it isn't drawn any more.
    #[inline]
    fn outside(&self, d: f32, reach: f32, have: bool) -> [usize; 3] {
        let lead = (self.cfg.lead_s * self.top).min(reach);
        let keep = if have { reach * 0.02 + 4.0 } else { 0.0 };
        [d - lead * self.stats.margin - keep, d - lead * MARGIN_MIN - keep, d].map(|d| {
            if d <= self.ladder(reach) { LEVELS - 1 } else { (((reach / d).log2() * PER_HALVING).max(0.0) as usize).min(LEVELS - 1) }
        })
    }

    /// The camera, as this sweep has it, seen from a placed zone's origin.
    #[inline]
    fn swept(&self, cell: u32) -> V3 {
        let at = self.local(cell);
        std::array::from_fn(|k| at[k] + self.sizes.ahead[k])
    }

    fn size_up(&mut self, id: u32) -> u32 {
        let n = self.nodes[id as usize];
        let at = self.swept(n.cell);
        let ball = |b: &Box3| -> (V3, f32) {
            (std::array::from_fn(|k| (b[k] + b[k + 3]) * 0.5 - at[k]), 0.5 * len(std::array::from_fn(|k| b[k + 3] - b[k])))
        };
        let mut work = 2;
        let d = if n.is(FIXED) { 0.0 } else { box_dist(at, &n.bx).max(self.nearest(at, n.cell, n.group, !self.sizes.here)) };
        let own = if n.is(FIXED) { [None; 3] } else { self.levels(d, [n.reach, n.cap, self.held(&n)], [true, !n.is(UNSEEN)]) };
        if !n.is(FIXED) {
            let on = n.is(ON);
            let away = (self.winners.by_view && n.is(UNSEEN)).then(|| self.outside(d, n.reach, true));
            if let Some(k) = own[0] {
                *self.sizes.sum.entry_sum(k, away.map(|a| a[2])) += f32::from(n.pages);
            }
            let content = self.places[n.cell as usize].content as usize;
            let known = self.costs[content].groups.get(n.group as usize).copied();
            if on || own[0].is_some() {
                let fill = known.map_or(0.0, |g| f32::from(g.fill) / 96.0);
                // A part of a model counts with the copies that show it.
                if known.is_none_or(|g| g.model == 0) && n.tris > 0 {
                    let (c, r) = ball(&n.bx);
                    let view = self.sizes.views.of(c, r, 1.0);
                    self.count(own[0], on, &view, [1.0, fill].map(|f| f * f32::from(n.tris)));
                    work += 4;
                }
                // It takes the place of a part of each coarser one.
                let share = -n.coarse / f32::from(n.linked.max(1));
                for &p in n.parents().iter().filter(|_| share < 0.0) {
                    let p = &self.nodes[(p >> 5) as usize];
                    if !p.is(FIXED) {
                        let (c, r) = ball(&p.bx);
                        let view = self.sizes.views.of(c, r, 1.0);
                        self.count(own[0], on, &view, [share, share * fill]);
                        work += 4;
                    }
                }
                if let Some(g) = known.filter(|g| g.clumps > 0) {
                    work += self.count_copies(content, g.first_clump, g.clumps, at, own[0], on);
                }
            }
            if !self.sizes.here {
                return work + self.kids_ahead(id, &n);
            }
            if d <= self.live[0] && self.lacks_near(&n, d) && self.bare_in_view(&n) {
                self.sizes.sum.lacks += u32::from(n.pages);
            }
            let sweep = self.sizes.sweep;
            let a = &mut self.pages.assets[n.asset as usize];
            for m in 0..2 {
                let Some(k) = own[m + 1] else { continue };
                // What is seen anywhere counts as seen.
                let k = if let Some(away) = away {
                    self.sizes.sum.nodes_outside[m][away[m]] += 1.0;
                    away[m]
                } else {
                    self.sizes.sum.nodes[m][k] += 1.0;
                    k + SEEN
                };
                // Copies of a zone share pages: count them once, for whoever needs them most.
                let pages = f32::from(a.n);
                let before = if a.swept == sweep { usize::from(a.counted[m]) } else { 0 };
                if before == 0 || k + 1 > before {
                    if before > 0 {
                        *self.sizes.sum.page_sum(m, before - 1) -= pages;
                    }
                    *self.sizes.sum.page_sum(m, k) += pages;
                    if a.swept != sweep {
                        a.counted = [0; 2];
                        a.swept = sweep;
                    }
                    a.counted[m] = k as u8 + 1;
                }
            }
            if let Some(k) = own[1].filter(|_| !a.has_record) {
                self.sizes.sum.blind[k] += f32::from(a.n);
            }
            work += self.count_near(d, &n, id, [own[1], own[2]], away);
        }
        work + self.kids_ahead(id, &n)
    }

    /// Counts the near pages of a group, down to the level at which its zone's own shaders end before it.
    fn count_near(&mut self, d: f32, n: &Node, id: u32, own: [Option<usize>; 2], away: Option<[usize; 3]>) -> u32 {
        let d = d - self.live_lead;
        let a = &self.pages.assets[n.asset as usize];
        // One copy of a zone speaks for all of them.
        if d > LIVE_AT * LIVE_MORE || !a.has_record || a.who != id && (n.same_next != NONE || n.same_prev != NONE) {
            return 0;
        }
        let (mut tex, tex_n) = (a.tex, usize::from(a.tex_n));
        for i in 0..tex_n {
            let t = self.tex_lists.step(&mut tex, i);
            let on = n.tex_on >> i & 1 == 1;
            // Near enough and still not wanted: finer groups stand in for all of it.
            if !t.is_near() || !on && d <= self.live[1] {
                continue;
            }
            let pages = t.count() as f32;
            for m in 0..2 {
                if let Some(away) = away {
                    *self.sizes.sum.page_sum(m, away[m]) += pages; // they go with the group
                } else if let Some(k) = own[m] && let Some(live) = self.sizes.live.partition_point(|&l| l >= d).checked_sub(1) {
                    *self.sizes.sum.page_sum(m, k.min(live) + SEEN) += pages;
                }
            }
        }
        tex_n as u32
    }

    /// Counts the finer groups of a node that have no node yet.
    fn kids_ahead(&mut self, id: u32, n: &Node) -> u32 {
        // With all at its best there is nothing finer to learn about.
        if self.aims <= 0.0 && self.winners.behind <= 0.0 && self.sizes.here {
            return 0;
        }
        let mut work = 0;
        if n.is(FIXED) {
            if id >= self.supers {
                let b = (id - self.supers) as usize;
                for bit in 0..self.members[b].len() {
                    let cell = self.members[b][bit];
                    let top = self.zones[self.places[cell as usize].content as usize].top;
                    if n.kids >> bit & 1 == 0 && top.pages > 0 {
                        let seen = self.kid_seen(n, false, bit as u32, cell, &top.bounds());
                        work += self.look_ahead(cell, &top, [n.reach, n.cap, n.tight], None, [true, seen]);
                    }
                }
            }
            return work;
        }
        let a = &self.pages.assets[n.asset as usize];
        if a.has_record {
            let (mut kid, kids_n) = (a.kids, usize::from(a.kids_n));
            // One copy of a zone speaks for all of them.
            let speaks = a.who == id || (n.same_next == NONE && n.same_prev == NONE);
            let sure = self.sure(n);
            let mut parent_view = None;
            let mut pending = !n.kids & u32::MAX.checked_shr(32 - kids_n as u32).unwrap_or(0);
            let mut chunk = 0;
            while pending != 0 {
                let bit = pending.trailing_zeros();
                pending &= pending - 1;
                let k = self.kid_lists.forward(&mut kid, &mut chunk, bit);
                let seen = self.kid_seen(n, sure, bit, n.cell, &k.bounds());
                work += self.look_ahead(n.cell, &k, [n.reach, n.cap, n.tight], Some((&n.bx, &mut parent_view)), [speaks, seen]);
            }
        }
        work
    }

    /// Counts a finer group that has no node yet.
    fn look_ahead(&mut self, cell: u32, k: &crate::meta::ChildRef, [above, cap, tight]: [f32; 3], up: Option<(&Box3, &mut Option<PerView>)>, [speaks, seen]: [bool; 2]) -> u32 {
        let (at, bx) = (self.swept(cell), k.bounds());
        let content = self.places[cell as usize].content;
        let (reach, cap) = self.reach_of(k, above, cap);
        let held = self.seats.held(content, Needing::of(k), tighter(tight));
        let least = if k.tier & MODEL != 0 { self.nearest(at, cell, k.group, !self.sizes.here) } else { 0.0 };
        let d = box_dist(at, &bx).max(least);
        let need = self.levels(d, [reach, cap, held], [false, seen]);
        if need[1].is_none() || self.by_key.get(key(cell, k.group)).is_some() {
            return 1;
        }
        // Each of its coarser groups will count its share.
        let share = 1.0 / f32::from(k.parents.max(1));
        let held = self.pages.table.get(key(content, k.group)).is_some_and(|a| self.pages.assets[a as usize].state != State::Free);
        let away = (self.winners.by_view && !seen).then(|| self.outside(d, reach, false));
        for m in 0..2 {
            if let Some(l) = need[m + 1] {
                let z = &mut self.sizes.sum;
                let (nodes, l) = away.map_or((&mut z.nodes[m], l + SEEN), |a| (&mut z.nodes_outside[m], a[m]));
                nodes[l % SEEN] += share;
                if speaks && !held {
                    *z.page_sum(m, l) += share * f32::from(k.pages);
                }
            }
        }
        let Some(l) = need[0] else { return 2 };
        let ball = |b: &Box3| -> (V3, f32) {
            (std::array::from_fn(|k| (b[k] + b[k + 3]) * 0.5 - at[k]), 0.5 * len(std::array::from_fn(|k| b[k + 3] - b[k])))
        };
        *self.sizes.sum.entry_sum(l, away.map(|a| a[2])) += share * f32::from(k.pages);
        let known = self.costs[content as usize].groups.get(k.group as usize).copied();
        let fill = known.map_or(0.0, |g| f32::from(g.fill) / 96.0);
        let mut work = 10;
        if known.is_none_or(|g| g.model == 0) {
            let (c, r) = ball(&bx);
            let view = self.sizes.views.of(c, r, 1.0);
            self.count(Some(l), false, &view, [1.0, fill].map(|f| f * share * f32::from(k.tris)));
        }
        if let Some((up, cached)) = up && k.coarse_tris() != 0 {
            let view = cached.get_or_insert_with(|| {
                let (c, r) = ball(up);
                self.sizes.views.of(c, r, 1.0)
            });
            self.count(Some(l), false, view, [1.0, fill].map(|f| -f * share * k.coarse_tris() as f32));
        }
        // Each batch is a finer group of only one other.
        if let Some(g) = known.filter(|g| g.clumps > 0) {
            work += self.count_copies(content as usize, g.first_clump, g.clumps, at, Some(l), false);
        }
        work
    }

    /// Adds to what a level needs, and to what is drawn now.
    #[inline]
    fn count(&mut self, level: Option<usize>, now: bool, view: &PerView, by: Two<f32>) {
        for (i, by) in by.into_iter().enumerate().filter(|b| b.1 != 0.0) {
            if let Some(k) = level {
                add_times(&mut self.sizes.sum.lists[i][k], view, by);
            }
            if now {
                add_times(&mut self.sizes.now_sum[i], view, by);
            }
        }
    }

    /// Counts the copies in a batch, each clump at every detail that copies can have.
    fn count_copies(&mut self, content: usize, first: u32, clumps: u16, at: V3, level: Option<usize>, now: bool) -> u32 {
        let costs = &self.costs[content];
        let start = (self.reach * NEAR_ERROR).log2();
        let whole = WHOLE_WITHIN.log2();
        let per_error = self.reach.log2();
        let far_first = self.cfg.far_first;
        let shown = self.soft.models;
        for k in first as usize..first as usize + usize::from(clumps) {
            let c: &Clump = &costs.clumps[k];
            let middle: V3 = std::array::from_fn(|i| c.at[i] - at[i]);
            let away = c.spread(len(middle));
            if c.gone_at > 0.0 && away[0] >= c.gone_at {
                continue;
            }
            let copies = away.map(|d| c.count / 3.0 * c.stand(d));
            let logs = away.map(|d| d.max(0.01).log2());
            let curve = &costs.curves[c.curve as usize];
            // The other way round from `soften`: which error at full detail is seen as far as that.
            let at_soft = |all: f32, far: f32| {
                let mut sum = [0.0f32; 2];
                for (copies, d) in copies.iter().zip(logs) {
                    let own = d - all;
                    let full = if own > start { (2.0 * own - start).min(own + far) } else { own };
                    // Near by nothing goes: `whole_near`, the other way round.
                    let full = full.min(if d > whole { whole + (d - whole) / NEAR_POWER } else { d });
                    let [clusters, triangles] = cost(curve, full - per_error - c.big);
                    sum = [sum[0] + copies * clusters * 96.0, sum[1] + copies * triangles];
                }
                sum
            };
            let at_level = |level: usize| {
                let halvings = given_at(level as f32 / PER_HALVING)[1];
                at_soft(-halvings * (1.0 - far_first), halvings * far_first)
            };
            let view = self.sizes.views.of(middle, c.radius, 1.0);
            if let Some(level) = level {
                let mut coarser = at_level(level);
                for (i, by) in coarser.into_iter().enumerate() {
                    add_times(&mut self.sizes.sum.lists[i][level], &view, by);
                }
                // At the finer levels each copy costs more.
                for k in (FIRST_GIVE - 1..level.min(last_give())).rev().filter(|&k| given_at(k as f32 / PER_HALVING)[1] < given_at((k + 1) as f32 / PER_HALVING)[1]) {
                    let finer = at_level(k);
                    for i in 0..2 {
                        add_times(&mut self.sizes.sum.lists[i][k], &view, finer[i] - coarser[i]);
                    }
                    coarser = finer;
                }
            }
            if now {
                for (i, by) in at_soft(shown[0].log2(), shown[1]).into_iter().enumerate() {
                    add_times(&mut self.sizes.now_sum[i], &view, by);
                }
            }
        }
        u32::from(clumps) * 6
    }

    /// Carries the sweep on a little. Ends with the sizes at every quality.
    pub(crate) fn measure(&mut self, most: u32) {
        if self.jump || len(self.cam.rel(&self.sizes.taken_at)) > ELSEWHERE {
            (self.sizes.patience, self.sizes.raise, self.sizes.barred, self.sizes.even_bar) = (0.0, RAISE, 0.0, 0.0);
        }
        if self.jump {
            let now = self.now;
            // It might all be in one view.
            self.sizes.seen = 1.0;
            (self.sizes.changed_at, self.sizes.calm, self.sizes.flown_s) = (now, 0, 0.0);
            (self.sizes.here, self.sizes.ahead, self.sizes.fix) = (true, [0.0; 3], [1.0; 2]);
            (self.sizes.drawn[1], self.sizes.entries[1], self.sizes.entries_outside[1]) = ([0.0; LEVELS], [0.0; LEVELS], [0.0; LEVELS]);
            self.sizes.restart(now);
        }
        // Hurry while things are changing. That is when an old answer does harm.
        let hurry = self.snap || self.speed > 200.0 || self.down.max(self.aims) > 0.0 || self.queued.len() + self.held.len() > 64;
        let budget = self.paced(if hurry { 12_288 } else { 3072 }).min(most);
        let (cells, blocks) = (self.places.len(), self.blocks as usize);
        let first_entry = (self.supers + self.blocks) as usize;
        let mut work = 0;
        while work < budget {
            let i = self.sizes.at;
            self.sizes.at += 1;
            if i < cells + blocks {
                work += 1;
                let (e, cell, tris) = if i < cells {
                    let e = &self.entries[first_entry + i];
                    (e, i, ZONE_TRIS + FAR_PAGE_TRIS * f32::from(e.far_pages))
                } else {
                    (&self.entries[self.supers as usize + i - cells], self.members[i - cells][0] as usize, BLOCK_TRIS)
                };
                if e.slot != NO_SLOT {
                    let more = self.sizes.views.of(scale(self.swept(cell as u32), -1.0), 500.0, tris);
                    for i in 0..2 {
                        add(&mut self.sizes.now_sum[i], &more);
                        add(&mut self.sizes.sum.always[i], &more);
                    }
                    work += 4;
                }
            } else if i - cells - blocks < self.nodes.len() {
                let id = i - cells - blocks;
                let rest = self.occupied[id / 64] >> (id % 64);
                if rest & 1 == 0 {
                    // Empty slots still cost exactly one work unit each. Stop
                    // on the same slot even when the budget ends mid-word.
                    let skip = (rest.trailing_zeros() as usize).min(64 - id % 64)
                        .min(self.nodes.len() - id).min((budget - work) as usize);
                    self.sizes.at += skip - 1;
                    work += skip as u32;
                    continue;
                }
                work += 1;
                work += self.size_up(id as u32);
            } else {
                self.finish_sweep();
                break;
            }
        }
        self.stats.work[3] = work;
    }

    fn finish_sweep(&mut self) {
        let part = |limit: u32| 1.0 / limit.max(1) as f32;
        let c = self.cfg;
        let z = &mut self.sizes;
        let which = usize::from(!z.here);
        // How full the two lists are, for a sum over all that is in view.
        let limits = [c.view_tris, c.seen_tris];
        let fix = z.fix;
        let full = |sums: Two<f32>| (sums[0] * fix[0] / limits[0]).max(sums[1] * fix[1] / limits[1]);
        let mut at_level = z.sum.always;
        for k in (0..LEVELS).rev() {
            add(&mut at_level[0], &z.sum.lists[0][k]);
            add(&mut at_level[1], &z.sum.lists[1][k]);
            z.drawn[which][k] = full([z.must_fit(&at_level[0], c.turn_share), z.must_fit(&at_level[1], c.turn_share)]) * z.true_tris;
        }
        if z.here {
            self.stats.near_lacks = z.sum.lacks;
            z.view_now = worst(&z.now_sum[0]);
            z.full_now = full(if z.dir == [0.0; 3] { [z.view_now, worst(&z.now_sum[1])] } else { [z.now_sum[0][EYE], z.now_sum[1][EYE]] });
            z.expected = [z.now_sum[0][EYE], z.now_sum[1][EYE]];
            z.expected_at = self.down;
        }
        // Check the sums against the truth whenever nothing is on the move.
        let halvings = self.down;
        let quiet = self.winners.behind == 0.0 && self.now - z.changed_at > 1.0 && self.down == self.aims && self.queued.len() + self.held.len() + self.want_due.len() + self.easing.len() < 32;
        let learn = |truth: f32, said: f32, by: &mut f32| *by += ((truth / said.max(1.0e-6)).clamp(0.8, 1.25) - *by) * 0.5;
        if quiet && z.here && z.view_now > 1.0e5 {
            // `drawn` is already corrected by the old value.
            let said = at(&z.drawn[0], halvings) / z.true_tris;
            let truth = full([z.must_fit(&z.now_sum[0], c.turn_share), z.must_fit(&z.now_sum[1], c.turn_share)]);
            learn(truth, said, &mut z.true_tris);
        }
        for of in [&mut z.sum.entries, &mut z.sum.entries_outside, &mut z.sum.blind] {
            total(of);
        }
        let fixed = (self.supers + self.blocks) as f32;
        let always = fixed + self.places.len() as f32;
        for k in 0..LEVELS {
            z.entries[which][k] = (z.sum.entries[k] + always) * part(c.entries - c.entries / 32);
            z.entries_outside[which][k] = z.sum.entries_outside[k] * part(c.entries - c.entries / 32);
        }
        if z.here {
            z.blind = z.sum.blind;
            // Copies aren't in `drawn_all`, so this can be more than all of it.
            z.seen = (f64::from(z.view_now) / z.drawn_all.max(1.0)).clamp(0.05, 20.0);
            z.begun_here = z.begun;
            self.fill_pools(fixed);
        }
        let was = (self.sizes.changed_at, self.stats.margin);
        let (here, began) = (self.sizes.here, self.sizes.begun);
        self.choose();
        if self.still() && here && began > was.0 && was == (self.sizes.changed_at, self.stats.margin) {
            self.sizes.calm += 1;
        } else if here {
            self.sizes.calm = 0;
        }
        if self.sizes.refused.take() {
            for n in 0..self.nodes.len() as u32 {
                if self.nodes[n as usize].is(USED) {
                    self.cut_due.push(n);
                }
            }
        }
        // Here and a little ahead take turns. Standing still they are the same.
        let now = self.now;
        let far = scale(self.vel, AHEAD_S);
        let z = &mut self.sizes;
        z.here = !z.here || len(far) < 1.0;
        z.ahead = if z.here { [0.0; 3] } else { far };
        if len(far) < 1.0 {
            (z.drawn[1], z.entries[1], z.entries_outside[1]) = ([0.0; LEVELS], [0.0; LEVELS], [0.0; LEVELS]);
        }
        z.restart(now);
        let reach = self.cfg.reach();
        z.live = std::array::from_fn(|k| live_until(reach, detail_at(k as f32 / PER_HALVING)) * LIVE_MORE);
    }

    /// How full the pools are at every quality.
    fn fill_pools(&mut self, fixed: f32) {
        let part = |limit: u32| 1.0 / limit.max(1) as f32;
        let fit = self.pages_fit();
        let c = self.cfg;
        let z = &mut self.sizes;
        // Not counted one by one, but they go up and down with the pages.
        let held = (self.pages.needed + self.pages.spare).max(1) as f32;
        let lists = ((c.kid_chunks - self.kid_lists.left() as u32) as f32 * part(c.kid_chunks - c.kid_chunks / 32))
            .max((c.tex_chunks - self.tex_lists.left() as u32) as f32 * part(c.tex_chunks - c.tex_chunks / 32))
            / held;
        let each_page = lists.max(1.0 / fit);
        
        for m in 0..2 {
            total(&mut z.sum.pages[m]);
            total(&mut z.sum.nodes[m]);
            total(&mut z.sum.outside[m]);
            total(&mut z.sum.nodes_outside[m]);
            for k in 0..LEVELS {
                let nodes = (z.sum.nodes[m][k] + fixed) * part(c.nodes - c.nodes / 32);
                z.pools[m][k] = (z.sum.pages[m][k] * each_page).max(nodes);
                z.outside[m][k] = (z.sum.outside[m][k] * each_page).max(z.sum.nodes_outside[m][k] * part(c.nodes - c.nodes / 32));
            }
        }
    }

    /// Picks the margin and the quality from the last sweep.
    fn choose(&mut self) {
        // The pools gave up what is shown, though it still stands there. So they tell what the goal needs, and that
        // looks like room for more.
        if self.loads > self.down && self.holds() {
            if self.stands() && self.stats.full[0] < GOAL && !self.sizes.asked_again {
                // At rest what is shown is asked for again, but once: the pools may have to give it up again.
                self.sizes.asked_again = true;
                self.set_goal(self.down, self.stats.margin);
            }
            return;
        }
        let z = &self.sizes;
        let drawn: Levels = std::array::from_fn(|k| z.drawn[0][k].max(z.drawn[1][k]));
        // The picture itself gives way only when the rest has given all it may.
        let last = z.entries_outside.map(|o| at(&o, self.cfg.behind[1]));
        let entries: Levels = std::array::from_fn(|k| (z.entries[0][k] + last[0]).max(z.entries[1][k] + last[1]));
        // Judged by what is shown, not by a goal set some sweeps ago: a heavy moment may be over
        // before it has cost anything.
        let m = self.stats.margin;
        let (halvings, aims) = (self.down, self.aims);
        // The pools first try a smaller margin.
        let (mut new_m, mut which) = (m, 0);
        // What is wanted now is known exactly, once the last change has gone through. The sweep
        // then only has to say how it would change.
        // On the way down, what is still shown stays loaded, so the pools hold what that needs.
        let outside = |m: usize, behind: f32| if self.winners.by_view { at(&z.outside[m], behind) } else { 0.0 };
        let said = at(&z.pools[0], self.loads.min(self.down)) + outside(0, self.winners.behind);
        let steady = self.want_due.len() < 64;
        let real = self.fullest(6);
        let scale = if steady && said > 0.01 { (real / said).clamp(0.5, 4.0) } else { 1.0 };
        let least = [outside(0, self.cfg.behind[1]), outside(1, self.cfg.behind[1])];
        let (pools, pools_least) = ((at(&z.pools[0], halvings) + least[0]) * scale, (at(&z.pools[1], halvings) + least[1]) * scale);
        let mut share = POOLS_GOAL;
        if pools > POOLS_FULL && m > MARGIN_MIN {
            if pools_least < POOLS_GOAL {
                new_m = MARGIN_MIN + (m - MARGIN_MIN) * (POOLS_GOAL - pools_least) / (pools - pools_least).max(1.0e-6);
            } else {
                (new_m, which, share) = (MARGIN_MIN, 1, pools_least);
            }
        } else {
            share = pools;
        }
        // What can't be had without falling off the ladder isn't asked of the card's lists.
        let more = if LISTS_TOO.load(std::sync::atomic::Ordering::Relaxed) { third() } else { 0.0 };
        let last = if self.cfg.lists_drop { FLOOR + more } else { COARSEST };
        let own: Levels = std::array::from_fn(|k| entries[k].max((z.pools[which][k] + least[which]) * scale));
        let fits = |goal: f32| fit(&drawn, goal).min(last).max(fit(&own, goal));
        // Detail comes before loading far ahead. So whether it may rise is judged by the smallest margin, or
        // a margin that once found room would keep the picture coarse for good.
        let tight: Levels = std::array::from_fn(|k| entries[k].max((z.pools[1][k] + least[1]) * scale));
        let may_rise = |goal: f32| fit(&drawn, goal).min(last).max(fit(&tight, goal));
        let stands = self.stands() && !self.settling;
        let at_rest: Levels = std::array::from_fn(|k| (z.pools[1][k] + least[1]) * scale);
        let at_rest = [fit(&drawn, REST_TO[0]).min(last).max(fit(&entries, REST_TO[0])), fit(&at_rest, REST_TO[1])];
        let mut new = halvings;
        // A slide takes its time, so it begins before a list is full. Where all may change at
        // once, it's soon enough when it is.
        // At rest it may fill up to where `at_rest` ends, and only what is about to overflow turns it round.
        let (over, to) = if self.settling { (FULL, GOAL) } else if stands { (POOL_BRIM[0], REST_TO[1]) } else { (GOAL, RAISE_TO) };
        // The lists have room of their own above their limit.
        let over_lists = if stands { FULL } else { over };
        if at(&drawn, halvings) > over_lists && halvings < last || at(&entries, halvings) > over_lists || share > over {
            new = fits(to).max(halvings);
            if stands && aims < halvings {
                new = self.reach_out(at_rest);
            } else if new > halvings && self.now - self.sizes.raised_at < TAKEN_BACK {
                self.sizes.patience = (self.sizes.patience * 2.0).clamp(2.0, 30.0);
                self.sizes.raise = (self.sizes.raised_by * 0.5).max(RAISE_LEAST);
                self.sizes.barred = halvings + RAISE_LEAST * 0.5;
                (self.sizes.raised_at, self.sizes.taken_at) = (f64::MIN, self.cam);
            }
        } else if stands && halvings > 0.0 {
            new = self.reach_out(at_rest);
        } else if aims < halvings && fits(RAISE_TO) < halvings {
            new = fits(RAISE_TO).clamp(aims, halvings);
        } else if halvings > 0.0 && may_rise(ROOMY) < halvings && z.begun.min(z.begun_here) >= z.changed_at + z.patience.max(0.05) {
            // Wait until most of what is wanted now has told what it leads to. Where even many times as
            // much would fit, nobody has to wait for that.
            let blind = at(&z.blind, halvings);
            let more = 1.0 + BLIND_BRINGS * blind / (self.pages.needed as f32).max(1.0);
            let most = pools.min(pools_least.max(real)).max(at(&drawn, halvings)).max(at(&entries, halvings)) * more;
            let known = blind <= 16.0 + 0.02 * self.pages.needed as f32 || self.cfg.back_px_per_s > 0.0 && most < MUCH_ROOM[1];
            if known {
                if may_rise(0.6) < halvings {
                    // So much room can't be the limit it ran into.
                    (self.sizes.raise, self.sizes.barred) = (RAISE, 0.0);
                }
                // What slides loads no further ahead than it gets in a few seconds.
                let slow = !self.settling && (self.cfg.back_px_per_s == 0.0 || may_rise(MUCH_ROOM[0]) >= halvings);
                let most = if slow { self.sizes.raise.min(RAISE_FLYING) } else { self.sizes.raise };
                new = may_rise(RAISE_TO).clamp(halvings - most, halvings).max(self.sizes.barred.min(halvings));
                // What it takes comes out of the margin.
                let [wide, narrow] = [0, 1].map(|k| (at(&self.sizes.pools[k], new) + least[k]) * scale);
                if wide > POOLS_GOAL && m > MARGIN_MIN {
                    new_m = MARGIN_MIN + (m - MARGIN_MIN) * ((POOLS_GOAL - narrow) / (wide - narrow).max(1.0e-6)).clamp(0.0, 1.0);
                }
                (self.sizes.raised_at, self.sizes.raised_by) = (self.now, halvings - new);
            }
        } else if pools < 0.85 && m < 1.0 && halvings == 0.0 && self.now - z.changed_at > 0.25 {
            new_m = (m * 1.1).min(1.0);
        }
        new = self.share_evenly(new, [at(&own, FLOOR), at(&tight, FLOOR)], steady);
        let mut behind = self.winners.behind;
        if self.winners.by_view {
            let z = &self.sizes;
            let seen = at(&z.pools[which], new.min(self.down)) * scale;
            let drawn: Two<f32> = z.entries.map(|e| at(&e, new.min(self.down)));
            let rest: Levels = std::array::from_fn(|k| {
                (z.outside[which][k] * scale + seen).max(drawn[0] + z.entries_outside[0][k]).max(drawn[1] + z.entries_outside[1][k])
            });
            let now = at(&rest, behind);
            // While a pool is full, `steer` lets go of more. Asking for it back here would go on for ever.
            let fits = fit(&rest, POOLS_GOAL.min(RAISE_TO)).min(self.cfg.behind[1]);
            if now > POOLS_FULL {
                behind = behind.max(fits);
            } else if now < ROOMY && behind > 0.0 && real <= POOLS_FULL {
                behind = fits;
            }
            behind = behind.max(self.cfg.behind[0]);
        }
        // Such a goal would only throw out what comes next, and with that room load it again, for ever.
        if new > halvings && self.holds() {
            new = halvings;
        }
        self.set_goal(new.min(COARSEST), new_m);
        self.set_behind(behind);
    }

    /// The goal for somebody who stands still: the finest that the pools really hold, whichever way led here. What
    /// is tried loads first and shows only when all of it has found room, so nobody sees a try that fails. `lists`:
    /// where the card's lists end, which can't be tried. `pools`: where the pools should.
    fn reach_out(&mut self, [lists, pools]: [f32; 2]) -> f32 {
        let (down, aims) = (self.down, self.aims);
        let full = self.fullest(6) > POOL_BRIM[0];
        if aims < down {
            // While anything can still give way outside the view, it isn't too much yet.
            if full && (!self.winners.by_view || self.winners.behind >= self.cfg.behind[1]) {
                // Zero would mean that nothing has failed yet.
                (self.sizes.barred, self.sizes.taken_at) = (aims.max(1.0e-4), self.cam);
                self.sizes.raise = PROBE;
                return down;
            }
            return aims;
        }
        let z = &self.sizes;
        if full || z.begun.min(z.begun_here) < z.changed_at + 0.05 {
            return aims;
        }
        // What the forecast allows is asked for at once and in one go, while the last of the way here still loads: nobody
        // should wait for the same thing twice.
        let guess = down - pools;
        if guess < PROBE_LEAST && (self.loads > down || !self.still()) {
            return aims;
        }
        let step = if guess >= PROBE_LEAST { guess } else { z.raise.min(REST_RAISE) };
        let step = if z.barred > 0.0 { step.min((down - z.barred) * 0.5) } else { step };
        let new = (down - step).max(lists).max(0.0);
        if down - new < PROBE_LEAST && new > 0.0 {
            return aims;
        }
        self.sizes.raise = if guess >= PROBE_LEAST { PROBE } else { step * 2.0 };
        new
    }

    /// `new`: how far down the ladder it should go. `ends`: how full the pools are at its end, at the margin in
    /// use and at the least one. Beyond the end all things together give way, and come back first.
    fn share_evenly(&mut self, new: f32, [full, least]: [f32; 2], steady: bool) -> f32 {
        let [now, to] = self.even;
        let most = self.cfg.even_most;
        if most == 0.0 {
            return new;
        }
        if self.cfg.even_flying {
            if self.speed > EVEN_FROM {
                self.sizes.flew_at = self.now;
            }
            if self.now - self.sizes.flew_at > 0.5 {
                // In its own time, whether there is room or not: then the land gives instead.
                let known = steady && now == to && self.sizes.begun >= self.sizes.even_at;
                if to > 0.0 && known {
                    (self.even[1], self.sizes.even_bar) = ((to - EVEN_STEP[1]).max(0.0), 0.0);
                }
                return new;
            }
        }
        // The next step waits for a sweep that has seen all of the last one. Not for `changed_at`: with a full pool
        // the detail behind the camera may change at every sweep.
        let known = steady && now == to && self.sizes.begun >= self.sizes.even_at;
        let step = |of: f32| (of.log2().abs() / EVEN_YIELDS).clamp(EVEN_STEP[0], EVEN_STEP[1]);
        if new > FLOOR && to < most {
            if known && !self.holds() {
                self.even[1] = (to + step(full / RAISE_TO)).min(most);
                if self.now - self.sizes.even_back_at < TAKEN_BACK {
                    (self.sizes.even_bar, self.sizes.taken_at) = (self.even[1], self.cam);
                }
            }
            return FLOOR.max(self.down.min(new));
        }
        if to > 0.0 && new <= self.down {
            let back = (to - step(least / RAISE_TO)).max(self.sizes.even_bar).max(0.0);
            if known && least < EVEN_BACK && back < to {
                (self.even[1], self.sizes.even_back_at) = (back, self.now);
            }
            return self.aims.max(new).max(self.down.min(FLOOR));
        }
        new
    }

    /// Nobody sees it, so it may change at once.
    fn set_behind(&mut self, behind: f32) {
        let was = self.winners.behind;
        if (behind - was).abs() < 0.06 && (behind > 0.0 || was == 0.0) {
            return;
        }
        self.winners.behind = behind;
        self.winners.fade = (-behind).exp2();
        self.stats.behind = behind;
        self.sizes.changed_at = self.now;
        for n in 0..self.nodes.len() as u32 {
            if self.nodes[n as usize].is(USED) {
                self.want_due.push(n);
                if self.nodes[n as usize].is(UNSEEN) {
                    self.cut_due.push(n);
                }
            }
        }
    }

    fn set_goal(&mut self, aims: f32, new_m: f32) {
        let m = self.stats.margin;
        // Too little to see isn't worth waking everything for.
        let near = if aims == self.down || aims == 0.0 { 0.0 } else { 0.03 };
        let same = (aims - self.aims).abs() <= near && ((new_m - m).abs() < 0.01 && new_m < 1.0 || new_m == m);
        if same {
            return;
        }
        (self.aims, self.stats.margin) = (aims, new_m);
        self.stats.goal = detail_at(aims)[0];
        self.sizes.changed_at = self.now;
        self.load_for_goal();
        self.wake(false, true);
        if self.settling {
            self.show_quality(aims);
        }
    }

    /// So far down the ladder, what `Softness` says.
    pub(crate) fn soft_at(&self, down: f32) -> Soft {
        let [land, models] = given_at(down).map(|h| [(-h * (1.0 - self.cfg.far_first)).exp2(), h * self.cfg.far_first]);
        Soft { land, models }
    }

    /// Finer detail loads before it is shown, and what is shown stays loaded until it has gone.
    /// Only when the pools are full nothing new comes in for what is about to go.
    fn load_for_goal(&mut self) {
        let pools = self.fullest(3);
        self.loads = if pools > POOLS_FULL { self.aims } else { self.aims.min(self.down) };
        self.soft_load = self.soft_at(self.loads);
        self.soft_least = self.soft_at(self.aims.max(self.down));
    }

    /// Thresholds moved, so any sleeper may be wrong. Wake them; the budget spreads it.
    pub(crate) fn wake(&mut self, cut: bool, want: bool) {
        for (i, &word) in self.occupied.iter().enumerate() {
            let mut bits = word;
            while bits != 0 {
                let n = i as u32 * 64 + bits.trailing_zeros();
                bits &= bits - 1;
                if want {
                    self.want_due.push(n);
                }
                if cut {
                    self.cut_due.push(n);
                }
            }
        }
    }

    fn show_quality(&mut self, down: f32) {
        (self.down, self.glide) = (down, down);
        [self.stats.quality, self.stats.models] = detail_at(down);
        self.soft = self.soft_at(down);
        let there = down == self.aims;
        if there {
            self.sizes.changed_at = self.now;
            self.load_for_goal();
        }
        if self.settling {
            self.wake(true, there);
            return;
        }
        // A small shift can wait for its turn. A round that is still going has most of it.
        if self.shifted == NONE {
            self.shifted = 0;
        }
        if there {
            self.shifted = 0;
            self.wake(false, true);
        }
    }

    /// Is there next to nothing left to load or to ease in?
    fn still(&self) -> bool {
        self.loaded() && self.easing.len() < 32
    }

    /// The same without what only eases in: a slide itself starts that all the time, and must not wait for it.
    fn loaded(&self) -> bool {
        self.queued.len() + self.held.len() + self.want_due.len() < 32
    }

    /// Lets detail follow the size of the canvas. All distances go by the same share, so what is
    /// coarser still reaches further.
    fn slide_rows(&mut self) {
        self.follow_line();
        let [at, to] = self.rows;
        let line = (-self.follow.down).exp2();
        let [now, then] = self.even;
        let by = if then < now { self.cfg.finer_per_s } else { self.cfg.coarser_per_s + (HURRIES - self.cfg.coarser_per_s) * self.brims() };
        let step = if self.settling { f32::MAX } else { (1.0 + by).log2() * self.dt };
        self.even[0] = then.clamp(now - step, now + step);
        if now != then {
            self.sizes.even_at = self.now;
        }
        self.stats.even = (-self.even[0]).exp2();
        let all = line * self.stats.even;
        if at == to && self.cfg.rows == to * all {
            return;
        }
        let by = if to < at { self.cfg.coarser_per_s } else { self.cfg.finer_per_s };
        let step = if self.settling { f32::MAX } else { 1.0 + by * self.dt };
        self.rows[0] = to.clamp(at / step, at * step);
        let want = self.rows[0] * all;
        let share = want / self.cfg.rows;
        let step = if self.settling { SHOWN * 8.0 } else { SHOWN };
        if (self.rows[0] != to || self.follow.down > 0.0 || self.even[0] != then) && share.log2().abs() < step {
            return;
        }
        let blunter = line / self.line_share;
        self.line_share = line;
        self.cfg.rows = want;
        self.reach = self.cfg.reach();
        for n in &mut self.nodes {
            (n.reach, n.cap) = (n.reach * share, if n.cap == NO_CAP { NO_CAP } else { n.cap * share });
        }
        for a in &mut self.pages.assets {
            a.reach *= share;
        }
        // Textures are made for one size of picture, but they follow the line. Skies have no reach.
        for a in self.tiles.assets.iter_mut().filter(|a| a.reach > 0.0) {
            a.reach *= blunter;
        }
        self.sizes.changed_at = self.now;
        if self.settling {
            self.wake(true, true);
        } else {
            self.shifted = 0;
            self.wake(false, true);
        }
    }

    /// From 0 to 1: how near something is to overflowing.
    fn brims(&self) -> f32 {
        let part = |full: f32, [from, to]: [f32; 2]| ((full - from) / (to - from)).clamp(0.0, 1.0);
        part(self.fullest(6), POOL_BRIM).max(part(self.stats.full[6], LIST_BRIM))
    }

    /// Does what is shown stay, though less would be better? Nothing gets coarser before the eyes of somebody who
    /// stands still, unless it is about to overflow.
    fn holds(&self) -> bool {
        let turned = self.sizes.turned && OLD_REST.load(std::sync::atomic::Ordering::Relaxed);
        self.moved == 0.0 && !turned && !self.settling && self.brims() == 0.0
    }

    /// It has stood still for long enough to get all that fits, and what comes back slides in.
    fn stands(&self) -> bool {
        self.stood_s >= STOOD_S && self.cfg.back_px_per_s > 0.0 && !OLD_REST.load(std::sync::atomic::Ordering::Relaxed)
    }

    /// Goes a little further down or up the ladder, towards what fits: only in flight, and too
    /// slowly to see. It hurries when a list is too full.
    fn slide_quality(&mut self) {
        if self.settling {
            // Counted in sweeps, because frames can be very long just after a jump.
            self.sizes.flown_s += if self.moved > 0.0 { self.dt } else { 0.0 };
            if !self.snap && (self.sizes.calm >= 2 || self.sizes.flown_s > SETTLES_S) {
                self.settling = false;
            }
        }
        if self.down == self.aims && self.glide == self.aims {
            return;
        }
        let coarser = self.aims > self.glide;
        let pools = self.fullest(6);
        let hurry = self.brims();
        let urgent = coarser && hurry > 0.0;
        // With room it comes back fast, whether anybody moves or not, and ever slower towards the limit.
        let full = pools.max(self.stats.full[6]);
        let room = if !self.stands() {
            ((MUCH_ROOM[1] - full) / (MUCH_ROOM[1] - MUCH_ROOM[0])).clamp(0.0, 1.0)
        } else {
            // Nothing of it is seen before all of it is there, for it may yet be too much.
            f32::from(pools <= POOL_BRIM[0] && self.loaded())
        };
        let back = if coarser { 0.0 } else { room * self.cfg.back_px_per_s };
        if self.moved == 0.0 && !self.sizes.turned && !urgent && back == 0.0 {
            return;
        }
        // What is at its distance is wrong by so many pixels, so this share of them changes in a second.
        let [land, models] = detail_at(self.glide);
        let q = if detail_at(self.glide + if coarser { SHOWN } else { -SHOWN })[0] == land { models } else { land };
        let share = |px: f32| px * q / self.cfg.limit_px;
        let by = if !coarser {
            self.cfg.finer_per_s.max(share(back))
        } else {
            let by = self.cfg.coarser_per_s + (HURRIES - self.cfg.coarser_per_s) * hurry;
            // Only what is about to overflow can't wait.
            if hurry < 0.5 && self.cfg.back_px_per_s > 0.0 { by.min(share(self.cfg.back_px_per_s)) } else { by }
        };
        // Only one of the two moves at a time, so this is the share it loses or gains.
        let step = (1.0 + by).log2() * self.dt;
        self.glide = if coarser { (self.glide + step).min(self.aims) } else { (self.glide - step).max(self.aims) };
        // The card gets `glide` in every frame. The brain's own cut goes in steps and always stays on the finer
        // side of it, so that what the card slides to is there.
        let next = if coarser { self.glide } else { (self.glide - SHOWN).max(self.aims) };
        let due = if coarser { self.glide - self.down >= SHOWN } else { self.glide <= self.down };
        if self.down != next && (due || self.glide == self.aims) {
            let glide = self.glide;
            self.show_quality(next);
            self.glide = glide;
        }
    }

    /// How far off zones' own shaders draw. It goes down with detail at once, for coarser shapes only know
    /// the painted look, and comes back within two seconds. Near pages are loaded for the detail that is aimed for.
    fn slide_live(&mut self) {
        let reach = self.cfg.reach();
        let now = live_until(reach, detail_at(self.glide.max(self.down)));
        // What it takes in must have its near pages by then.
        let up = if self.settling && !self.landed { f32::MAX } else { self.live[0] * (1.0 + LIVE_RISES * self.dt) };
        self.live[0] = now.min(up);
        self.live[1] = live_until(reach, detail_at(self.aims.min(self.down))).max(self.live[0]) * LIVE_MORE;
    }

    /// Zones' own shaders draw nothing further off than this, in metres.
    pub fn live_reach(&self) -> f32 {
        self.live[0]
    }

    /// How full the fullest of the first so many of [`crate::Stats::full`] is, without the tiles: those
    /// never cost the land anything.
    fn fullest(&self, of: usize) -> f32 {
        self.stats.full[..of].iter().enumerate().filter(|(i, _)| *i != TILES).map(|(_, f)| *f).fold(0.0, f32::max)
    }

    /// When the textures don't fit, they alone get less sharp, slowly. Half as far out they need up
    /// to a quarter of the tiles.
    fn slide_blur(&mut self) {
        let full = self.stats.full[TILES];
        let waited = (self.now - self.blur_at) as f32;
        let too_full = full > POOLS_FULL;
        // At rest it comes back as far as it would have had to go.
        let roomy = if self.stands() { POOLS_GOAL - 0.01 } else { 0.8 };
        if waited < if self.settling { 0.1 } else { 0.5 } || self.want_due.len() > 64 || !(too_full || self.blur > 0.0 && full < roomy) {
            return;
        }
        let step = 0.5 * (full.max(0.01) / POOLS_GOAL).log2();
        let most = if self.settling { 1.0 } else if full > POOL_BRIM[1] { HURRIES * waited } else { self.cfg.coarser_per_s * waited };
        self.blur = (self.blur + step.clamp(-most, most)).clamp(0.0, COARSEST);
        self.blur_at = self.now;
        self.stats.sharp = (-self.blur).exp2();
        self.stats.sharp_min = self.stats.sharp_min.min(self.stats.sharp);
        self.wake(false, true);
    }

    /// Pages in the pool that something needs, without the far shapes.
    fn pages_loaded(&self) -> u32 {
        let s = &self.pages.slots;
        (s.all() - s.free() - s.waiting()) as u32 - self.far_shape_pages() - self.pages.spare
    }

    /// So many pages fit, by their number or by what they take, whichever is less.
    fn pages_fit(&self) -> f32 {
        let limit = self.cfg.page_limit.max(1) as f32;
        self.pages.slots.blocks.as_ref().map_or(limit, |b| limit.min(b.pages_fit(self.pages_loaded(), self.pages.promised)))
    }

    /// Writes down how full everything is. If a pool runs short before a sweep can say so, the
    /// margin gives way at once.
    pub(crate) fn steer(&mut self) {
        let part = |used: u32, limit: u32| used as f32 / limit.max(1) as f32;
        let c = &self.cfg;
        let slots = &self.pages.slots;
        let fixed = self.far_shape_pages();
        let blocks = slots.blocks.as_ref().map_or(0.0, |b| b.pressure(self.pages.needed - fixed, self.pages_loaded(), self.pages.promised));
        self.stats.full = [
            part(self.pages.needed, c.page_limit).max(blocks),
            part(self.tiles.needed, c.tile_limit),
            part(c.nodes - self.free_nodes.len() as u32, c.nodes - c.nodes / 32),
            part(c.entries - self.free_entries.len() as u32, c.entries - c.entries / 32),
            part(c.kid_chunks - self.kid_lists.left() as u32, c.kid_chunks - c.kid_chunks / 32),
            part(c.tex_chunks - self.tex_lists.left() as u32, c.tex_chunks - c.tex_chunks / 32),
            self.sizes.full_now,
        ];
        let pools = self.fullest(6);
        let (q, m) = (self.aims, self.stats.margin);
        if pools > 0.98 && self.winners.by_view && self.winners.behind < self.cfg.behind[1] {
            if self.now - self.sizes.changed_at > 0.1 {
                self.set_behind((self.winners.behind + 0.25).min(self.cfg.behind[1]));
            }
        } else if pools > 0.98 && m > MARGIN_MIN && self.now - self.sizes.changed_at > 0.25 {
            self.set_goal(q, (m * 0.8).max(MARGIN_MIN));
        }
        self.slide_rows();
        self.slide_quality();
        self.slide_blur();
        self.slide_live();
        let s = &mut self.stats;
        s.quality_frames += u32::from(self.down > 0.0);
        s.quality_min = s.quality_min.min(s.quality);
        s.margin_min = s.margin_min.min(s.margin);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wide_box_behind_the_camera_is_not_in_view() {
        let world = crate::sim::model::World::nine_kinds(1, 1, true, 650);
        let cfg = crate::Config::laptop();
        let mut b = Brain::new(cfg, &world).unwrap();
        // The next zone in +z, 20 m away, seen from 60 m above its ground.
        let next = [-280.0, -60.0, 20.0, 280.0, 40.0, 580.0];
        assert!(!b.sizes.sees_box(next), "nobody looked yet");
        for (dir, seen) in [([0.0, 0.0, 1.0], true), ([0.0, 0.0, -1.0], false)] {
            b.sizes.look(dir, &cfg, 0.0);
            assert_eq!(b.sizes.sees_box(next), seen, "{dir:?}");
            assert!(b.sizes.sees_box([-280.0, -60.0, -280.0, 280.0, 40.0, 280.0]), "round the camera");
        }
    }

    #[test]
    fn sharing_steps_matches_three_independent_distances() {
        let world = crate::sim::model::World::nine_kinds(1, 1, true, 650);
        let b = Brain::new(crate::Config::laptop(), &world).unwrap();
        let start = b.reach * NEAR_ERROR;
        for reach in [start.next_down(), start, start.next_up(), 12_345.25] {
            for cap in [NO_CAP, 173.5, start * 4.0] {
                let mut shared = Steps::new(reach, cap);
                for d in [reach, reach.next_down(), start, cap, 172.0, 0.01, 0.0, -10.0] {
                    let mut fresh = Steps::new(reach, cap);
                    assert_eq!(shared.gone_at(&b, d).to_bits(), fresh.gone_at(&b, d).to_bits());
                }
            }
        }
    }

    #[test]
    fn land_and_models_take_turns() {
        let near = |down: f32, land: f32, models: f32| {
            let [a, b] = detail_at(down);
            assert!((a - land).abs() < 1.0e-3 && (b - models).abs() < 1.0e-3, "{down}: {a} {b}");
        };
        near(0.0, 1.0, 1.0);
        near(FIRST_STEP, 0.85, 1.0);
        near(2.0 * FIRST_STEP, 0.85, 0.85);
        near(FIRST_STEP + BOTH_STEPS, 0.6, 0.85);
        near(FLOOR, 0.6, 0.6);
        near(FLOOR + 1.0, 0.3, 0.6);
        // Only one of them moves at a time, and by as much as the ladder does.
        for k in 0..600 {
            let [a, b] = [k, k + 1].map(|k| given_at(k as f32 / 100.0));
            assert!((a[0] + a[1] + 0.01 - b[0] - b[1]).abs() < 1.0e-5);
        }
    }

    /// What `soften` lets go at some point of the ladder, `land_gives` and `models_give` find there.
    #[test]
    fn the_ladder_reads_the_same_both_ways() {
        for k in 0..=240 {
            let down = k as f32 / 40.0;
            let [land, models] = given_at(down);
            for own in (0..400).map(|k| k as f32 / 100.0 + 0.0031) {
                assert_eq!(land > own, down > land_gives(own), "land, {own} at {down}");
                if own < BOTH_STEPS {
                    assert_eq!(models > own, down > models_give(own), "models, {own} at {down}");
                }
            }
        }
    }
}
