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

use crate::arrive::GROWS;
use crate::brain::{BLOCK_TRIS, Brain, Config, NO_CAP, Node, Soft, FAR_PAGE_TRIS, FIXED, MARGIN_MIN, NEAR_ERROR, NEAR_POWER, NO_SLOT, ON, Sabotage, UNSEEN, USED, WHOLE_WITHIN, ZONE_TRIS, keeps_all, key};
use crate::gaps::Fill;
use crate::load::Count;
use crate::pool::State;
use crate::seats::{Needing, loads_to, tighter};
use crate::shaders::{LIVE_AT, PAINTED_FROM, live_with, own_look};
use crate::costs::{Clump, cost};
use crate::meta::{COPIES, MODEL};
use crate::pos::{Box3, V3, WorldPos, box_dist, dot, len, scale};
use crate::runs::Walk;
use crate::view::{EYE, WIDE, PerView, VIEWS, Views, add, add_times, axes_of, planes, sees, worst};
use crate::wheel::NONE;
use std::cell::Cell;

/// Levels of quality, eight to each halving. The last lets the land give as much as six halvings did when nothing but
/// it gave way at the end: see `LOOK_STEP`.
const PER_HALVING: f32 = 8.0;
const LEVELS: usize = 50;
const LAST: f32 = (LEVELS - 1) as f32 / PER_HALVING;
/// So many halvings less sharp textures get at most.
const COARSEST: f32 = 6.0;
/// Textures get less sharp over this share of the tiles that may be needed. The rest of the slots, a twelfth or more, is for those
/// that come and go.
const TILES_FULL: f32 = 1.0;
/// On the way they get sharper again while the tiles fill no more than this, however many more that takes. Whoever rests gets them
/// as sharp as fits: that is counted.
const SHARPENS_TO: f32 = 0.95;
/// Whole steps of sharpness come and go for everybody at once, so one that comes back on the way may take three times the tiles. Where that
/// has burst the pool nobody tries it again for so many metres, or it would come and go every few seconds.
const AGAIN_M: f32 = 30.0;
/// It is counted no more often than this, in seconds, and only if something has changed.
const COUNTS_S: f64 = 1.0;
/// So many steps to a halving are tried then.
const BLURS: u32 = 32;
/// So many groups are looked at for it in one frame: a whole count at once would be a late one.
const COUNTS_NODES: usize = 4096;

/// Finding the least blur, as far as it has got: at `not` it doesn't fit and at `does` it does, and `step` is counted now.
#[derive(Default)]
pub(crate) struct Counting {
    goes_on: bool,
    not: u32,
    does: u32,
    step: u32,
    tight: bool,
    count: Count,
}

impl Counting {
    /// It never knows more blocks than there are tiles, so with this it never asks for room.
    pub(crate) fn with_room(tiles: u32) -> Counting {
        Counting { count: Count::with_room(tiles as usize + 1), ..Counting::default() }
    }
}
/// Over this share of a limit, give way.
const FULL: f32 = 1.0;
/// Below this share of its distances whoever stands and looks misses detail.
const SHORT: f32 = 0.98;
/// Under this, take some back. The gap is what keeps it from swinging.
const ROOMY: f32 = 0.84;
/// Where to land coming down.
const GOAL: f32 = 0.94;
/// Up to here detail comes back at full speed, and from there ever slower: `Config::back_px_per_s`.
const MUCH_ROOM: [f32; 2] = [0.7, 0.9];
/// How often detail is taken back in one rest.
const REST_RISES: u32 = 5;
/// After so many seconds without a move or a turn, the camera rests.
const RESTS_S: f32 = 0.5;
/// The cosine of 50 degrees. Who turns less far than that between two rests only looks aside.
const ASIDE: f32 = 0.643;
/// The cosine of 100 degrees: what one side took still holds after a look to the other.
const AWAY: f32 = -0.17;
/// Metres within which it is the same place to rest at.
const NEAR_BY: f32 = 20.0;
/// What didn't fit behind the camera doesn't fit so many metres on either, nor after so small a turn (the cosine of 10 degrees). Who
/// keeps turning a little would else have it brought back and thrown out again for ever.
const SAME_BEHIND: (f32, f32) = (5.0, 0.985);
/// The one mark for every rest: as full as this, whichever way one came, by a jump as well.
const MARK: f32 = 0.965;
/// So much over it is still that mark.
const MARK_IS_HELD: f32 = 0.002;
/// Seconds after coming to rest in which detail may still give way to reach it.
const CALM_S: f32 = 2.5;
/// Halvings to give way by at rest in one go, at least.
const DOWN_STEP: f32 = 0.12;
/// Fewer halvings than this aren't worth a change at rest.
const REST_STEP: f32 = 0.01;
/// Seconds of rest after which it is forgotten what a look aside took.
const FORGETS_S: f32 = 4.0;
/// Seconds of quiet rest after which detail stays as it is.
const FREEZES_S: f32 = 6.0;
/// Whoever stood for so many seconds may turn round soon: [`Config::behind_in_flight`] ends.
pub const STOOD_S: f32 = 2.0;
/// And in flight detail that stands gives way over this. The gap is room for a look aside.
const GIVES: f32 = 0.985;
/// And going up, where part of what will come isn't known yet.
const RAISE_TO: f32 = 0.9;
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
/// Its end for the card's lists. Further down they no longer matter: they drop the farthest things. Only
/// for the brain's own pools does it go on: first zones' own shaders reach less far, for their near pages
/// fill the pool as well, and then land and models give way together, so that neither looks poor beside the other.
const FLOOR: f32 = 2.0 * BOTH_STEPS;
/// Where nothing has near pages this gives nothing, so it is as short as a level. The reach takes its time by itself.
const LOOK_STEP: f32 = 1.0 / PER_HALVING;
const LOOK_GIVES: f32 = 0.8;
const LOOK_END: f32 = FLOOR + LOOK_STEP;
/// So many halvings further a full list may push detail in a store of a fixed size: land ends at .36 of its distances there. On a lean
/// computer, `Config::copies_stay`, it goes to .25, with `Config::land_alone` at 1: copies stay at half, and far ones the card makes coarser by
/// itself. A store that is too small still takes both further.
const LIST_GOES_ON: [f32; 2] = [0.75, 1.25];
/// So many halvings both give together then, and past that the land alone again: models stay at half their distances or
/// more, for a coarse model is worse to look at than coarse land. With `f32::INFINITY` they never part.
const TOGETHER: f32 = 1.0 - BOTH_STEPS;
/// The first level at which copies have given anything, and the first at which they gave all.
const FIRST_GIVE: usize = (FIRST_STEP * PER_HALVING) as usize + 1;
const LAST_GIVE: usize = (FLOOR * PER_HALVING) as usize + 1;
/// While the land keeps less than this share of its distances, detail that finds room comes back by such a share in a
/// second, twice as much in two seconds, and not by [`Config::back_px_per_s`].
const COARSE: f32 = 0.5;
const COARSE_BACK: f32 = 0.415;
/// Metres a second up to which it is still the same arrival. Whoever is faster brings something new into view all the time.
const AFOOT: f32 = 8.0;
/// So full the pools may get while detail grows after an arrival. The last bit comes at rest.
const ARRIVES_TO: f32 = 0.94;
/// It grows twice as much at once where all is known and the pools stay less full than this.
const LEAPS_TO: f32 = 0.88;
/// And where a sweep takes so long that the need itself decides, up to this.
const FILLS_BY_NEED: f32 = 0.9;
/// It grows as soon as no larger share than this of the pages that are needed is yet to come, and each of those is taken for so
/// many more.
const FEW_UNSEEN: f32 = 0.1;
const ARRIVAL_BRINGS: f32 = 4.0;
/// The same right after an arrival, where detail has begun low: two halvings in a second.
const ARRIVES_BACK: f32 = 3.0;
/// And with `Config::begins_least`, where it goes further at once: four halvings.
const LEAPS_BACK: f32 = 15.0;
/// It then comes in larger steps, nine in a second, for each has everything looked at again. The card still slides evenly.
const COARSE_SHOWN: f32 = 4.0 * SHOWN;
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
/// When the pools have asked for more than there is for so many seconds, they are believed, and nobody waits for the sweep to end:
/// where a processor is busy that can take half a minute.
const OVER_S: f32 = 1.0;
/// So many halvings at most goes a step that is decided between two sweeps. By then the last one is old, and in a fast flight the pools
/// still hold much of what lies behind.
const RELIEF: f32 = 0.5;
/// A margin that differs by less is the same.
const SAME_MARGIN: f32 = 0.01;
/// The sweep's sum of the pools, once it is known to be short, follows what they really hold in about so many seconds.
const FOLLOWS_S: f32 = 1.0;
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
pub(crate) const LIVE_MORE: f32 = 1.15;

/// While detail is low although there is room, a sweep takes no longer than about so many seconds. Only its end can bring detail back, and on a busy
/// processor it got so little of each frame that a flight into a city stayed at 62 % of its detail for 18 s, with a third of the store free.
const SWEEP_S: f32 = 1.5;
/// A frame that took longer than this counts as so long.
const LONG_FRAME_S: f32 = 0.1;
/// There is room while no more than this part of the pages is needed.
const HAS_ROOM: f32 = 0.8;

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
/// Where more is needed than there is, some of it never loads, and nobody knows what: it may be the ground. The levels of detail end
/// somewhere, and what the ladder and the nearest things take gives way at none of them. So once that has lasted so many seconds, all
/// distances shrink, those too, and again after each of so many more until everything fits.
const STARVES_S: [f32; 2] = [2.5, 1.0];
/// So many halvings at a time, and in all.
const STARVES: [f32; 2] = [0.125, 0.5];
const STARVED: f32 = 4.0;
/// So full, and so many seconds after a change, nobody waits for the line to get short: see `Brain::runs_over`.
const RUNS_OVER: f32 = 1.08;
const RUNS_OVER_S: f64 = 0.75;
/// On the way they grow back, so many halvings a second, once the levels of detail have so many halvings to give again.
const FEEDS: [f32; 2] = [0.25, 2.0];
/// So many halvings smaller all distances begin with `Config::begins_least`. Everywhere in the largest city there is, the least detail
/// needed at most 1.44 times a small store's pages. They grow by so many at a time once nothing has waited and the need has been the
/// same for so many seconds.
const STARVES_FIRST: f32 = 3.0;
const FEED: f32 = 1.0;
/// The same where nothing is lean: see `Brain::starve_as_before`.
const FEED_BEFORE: f32 = 0.25;
/// Up to this share of the store it is enough that everybody near by has heard of the last step.
const FEEDS_NEAR: f32 = 0.6;
/// And up to this share a step waits only for what is in view: a step brings a third more at most, on top of what is still on its way.
const FEEDS_ROOMY: f32 = 0.75;
/// Where every place begins low, over this share nothing gets finer by itself: a step of it brought up to a twentieth of the store, and what went
/// over took all distances down again.
const LAND_UP_TO: f32 = 0.93;
/// Near by: see `Brain::look_later`.
const NEARBY_M: f32 = 400.0;
/// A shorter step if that one might not fit, but none shorter than this.
const FEED_LEAST: f32 = 0.05;
/// Where they gave way they grow back at the same rest too, if no more than this share is full by then, so many times.
const FEEDS_AGAIN: (f32, u8) = (0.88, 3);
const FEED_S: f32 = 0.15;
/// By so many halvings of the pages each halving of the distances counts, at least and at most. As at most until a step has told.
const FEED_BRINGS: [f32; 2] = [1.0, 3.0];
/// So small a share of what is needed may be on its way when nothing waits.
const FEW_WAIT: f32 = 0.01;
/// The same for what is in view, while the store is far from full.
const FEW_WAIT_IN_VIEW: f32 = 0.05;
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
    /// What this sweep has counted so far, and what the last whole one did.
    counted: Two<u32>,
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
    /// `aims` when it was last asked how far they turned.
    old_aims: [[V3; 4]; 3],
    pub(crate) expected: Two<f32>,
    expected_at: f32,
    /// What the graphics card counts, against that.
    pub fix: Two<f32>,
    /// How small a share of what was reckoned the card's count may be and is still believed, and how much higher than it the next may be. A
    /// lean computer draws a tenth of it: with a fifth as the least its list was full by a quarter too much while a third of it was empty.
    trusts: [f32; 2],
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
    /// Whether the camera turned since the frame before, and where it looked then.
    turned: bool,
    was_dir: V3,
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
    patience: f64,
    /// Halvings to take back at the next try, at most, and how many the last one took.
    raise: f32,
    raised_by: f32,
    /// It rests, so nothing is kept only because it was there.
    lets_go: bool,
    /// And how long it had rested at the last rise.
    risen_s: f32,
    /// Seconds of this rest in which nothing was on its way any more.
    quiet_s: f32,
    /// Something behind the camera was brought back here. The halvings it had to go again by, if it didn't fit, and where that was.
    brought_back: bool,
    behind_least: f32,
    behind_at: (WorldPos, V3),
    /// The level that turned out too fine in this rest. What fits lies between it and what is shown.
    too_fine: Option<f32>,
    /// What was shown before the last rise of this rest. That fitted, so giving way goes no further back.
    fitted: Option<f32>,
    /// How often detail was taken back in this rest.
    pub(crate) rest_rises: u32,
    /// The last rest, and the one that a look aside took detail from. It isn't taken back there, or it would come and
    /// go with every look.
    rest: Rest,
    kept: Rest,
    /// The halvings of the last try that failed. The next ones stay coarser.
    barred: f32,
    /// Where the camera was when it had to go again.
    taken_at: WorldPos,
    /// Seconds in which a pool has asked for more than there is.
    pub(crate) over_s: f32,
    pub(crate) starving: Starving,
    /// So many nodes were told of the last change, and so many have still to hear of it: on a busy processor for many seconds.
    told: usize,
    pub(crate) to_hear: usize,
    /// How far down the ladder the pools were filled for before that, and are now.
    filled: [f32; 2],
    /// How much more the pools need than the sweep's sum says, at least 1, and when that was last looked at.
    short: f32,
    short_at: f64,
    /// Detail is on its way down because the pools asked for too much.
    relieved: bool,
}

/// Where the camera stood still, and which way it looked. In halvings, what it had then and the coarsest that was asked
/// for since. The least cosine to that way since.
#[derive(Clone, Copy, Default)]
struct Rest {
    at: WorldPos,
    dir: V3,
    had: f32,
    asked: f32,
    turned: f32,
}

/// How far all distances have shrunk because not even the least detail fits.
#[derive(Clone, Copy, Default)]
pub(crate) struct Starving {
    /// In halvings.
    pub down: f32,
    /// For so many seconds something has waited in vain.
    waits_s: f32,
    /// So many pages had been copied by the last frame.
    copied: u32,
    /// It gave way here, so nothing comes back before the camera moves, or a good deal is free again. And how often it did.
    gave: bool,
    gaves: u8,
    /// After a jump: the distances still grow, and detail waits for that.
    pub feeds: bool,
    /// The pages needed in the last frame, and for how many seconds as many while nothing waits.
    needed: f32,
    same_s: f32,
    /// How full it was before the last step, and what such a step brings, see `FEED_BRINGS`.
    was: f32,
    step: f32,
    brings: f32,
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
    /// How far down the ladder the pools are filled for, on the average of all who have heard of the last change and who haven't.
    fn filled_for(&self) -> f32 {
        let heard = 1.0 - self.to_hear as f32 / self.told.max(1) as f32;
        self.filled[0] + (self.filled[1] - self.filled[0]) * heard
    }

    pub fn new(cfg: &Config) -> Self {
        Self {
            views: Views::new(cfg.aspect, cfg.fov_y),
            sum: Box::new(Curves::EMPTY),
            live: [0.0; LEVELS],
            at: 0,
            sweep: 1,
            counted: [0; 2],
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
            trusts: if cfg.copies_stay { [0.01, 1.0] } else { [0.2, CARD_MARGIN] },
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
            old_aims: [[[0.0; 3]; 4]; 3],
            turned: false,
            was_dir: [0.0; 3],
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
            lets_go: false,
            risen_s: 0.0,
            quiet_s: 0.0,
            brought_back: false,
            behind_least: 0.0,
            behind_at: Default::default(),
            too_fine: None,
            fitted: None,
            rest_rises: 0,
            rest: Rest::default(),
            kept: Rest::default(),
            taken_at: WorldPos::default(),
            over_s: 0.0,
            starving: Starving::default(),
            told: 0,
            to_hear: 0,
            filled: [0.0; 2],
            short: 1.0,
            short_at: 0.0,
            relieved: false,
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
        self.counted[0] = 0;
        self.sweep += 1;
        self.begun = now;
        self.swept_dir = if self.here { self.dir } else { self.swept_dir };
    }

    pub(crate) fn changed_at(&self) -> f64 {
        self.changed_at
    }

    /// For so many seconds the camera has stood still and nothing was on its way.
    pub fn quiet_s(&self) -> f32 {
        self.quiet_s
    }

    /// When the last sweep of the place where the camera is began.
    pub(crate) fn begun_here(&self) -> f64 {
        self.begun_here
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
        self.was_dir = self.dir;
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

    /// Degrees by which any side of the view, or of where it is about to be, has turned since the last call.
    pub fn swung(&mut self) -> f32 {
        let mut most = 0.0f32;
        for (new, old) in self.aims.iter().zip(&self.old_aims) {
            for (a, b) in new.iter().zip(old) {
                most = most.max(len(std::array::from_fn(|k| a[k] - b[k])));
            }
        }
        self.old_aims = self.aims;
        // From the chord to the angle.
        2.0 * (0.5 * most).min(1.0).asin().to_degrees()
    }

    /// How many degrees any of those has to turn before a ball at `c` can touch it. 0 if one does.
    pub fn degrees_off(&self, c: V3, radius: f32) -> f32 {
        let far = len(c);
        if radius >= far {
            return 0.0;
        }
        // Of the sines first, because this is asked for every group out of view.
        let off = |view: &[V3; 4]| view.iter().map(|p| -dot(*p, c)).fold(0.0, f32::max);
        let least = self.aims.iter().map(off).fold(f32::MAX, f32::min) / far;
        (least.min(1.0).asin() - (radius / far).asin()).max(0.0).to_degrees()
    }

    /// Where the camera looks now.
    pub fn dir(&self) -> V3 {
        self.dir
    }

    /// Where it looked in the last picture before this one: a jump turns as well.
    pub fn rest_dir(&self) -> V3 {
        self.was_dir
    }

    pub fn turned(&self) -> bool {
        self.turned
    }

    /// What must fit, of a sum for each direction.
    fn must_fit(&self, sum: &PerView, [wide, all]: [f32; 2]) -> f32 {
        if self.dir == [0.0; 3] { worst(sum) } else { sum[EYE].max(sum[WIDE] * wide).max(worst(sum) * all) }
    }

    /// How full the fullest of the card's lists would be here, so far down the ladder.
    pub fn drawn_at(&self, down: f32) -> f32 {
        at(&self.drawn[0], down)
    }

    /// Learns from what the graphics card counted.
    pub fn compare(&mut self, real: Two<f32>, least: Two<f32>, short: bool, down: f32, dt: f32, settling: bool) {
        let rests = self.lets_go;
        let same = dot(self.dir, self.swept_dir) > SAME_VIEW && (down - self.expected_at).abs() < 0.04;
        if !same {
            return;
        }
        for (k, fix) in self.fix.iter_mut().enumerate() {
            // Next to nothing in view says nothing about the rest. A list as short as a lean computer's never holds a million.
            if self.expected[k] < least[k] {
                continue;
            }
            let [lowest, margin] = self.trusts;
            let ratio = (real[k] / self.expected[k]).clamp(lowest, 2.0);
            // At rest it ends at the same share above the count, from both sides.
            let ratio = if rests { ratio * margin } else if ratio > *fix { ratio } else { (ratio * margin).min(*fix) };
            let seconds = if ratio > *fix || settling || rests { UP_S } else { DOWN_S };
            if ratio > *fix || !short {
                *fix += (ratio - *fix) * (dt / seconds).min(1.0);
            }
        }
    }
}

/// How many halvings of their distances the land and copies of models have given, so far down
/// the ladder. `alone`: [`crate::Config::land_alone`].
fn given_at(down: f32, alone: f32) -> [f32; 2] {
    let both = (down - LOOK_END).max(0.0);
    let copies_first = (-alone).max(0.0);
    let land = down.min(FIRST_STEP) + (down - 2.0 * FIRST_STEP).clamp(0.0, SECOND_STEP);
    let models = (down - FIRST_STEP).clamp(0.0, FIRST_STEP) + (down - FIRST_STEP - BOTH_STEPS).clamp(0.0, SECOND_STEP);
    if copies_first > 0.0 {
        return [land + (both - copies_first).max(0.0), models + both];
    }
    [land + both, models + both.min(TOGETHER) + (both - TOGETHER - alone).max(0.0)]
}

/// The share of their distances that the land and copies of models keep, so far down.
pub(crate) fn detail_at(down: f32, alone: f32) -> [f32; 2] {
    given_at(down, alone).map(|h| (-h).exp2())
}

/// How far zones' own shaders draw, so far down the ladder. `look`: `shaders::own_look`. `least`: `Config::look_least`.
fn live_at(reach: f32, look: f32, down: f32, alone: f32, least: f32) -> f32 {
    let own = live_with(reach, detail_at(down.min(FLOOR), alone), look) * (-LOOK_GIVES * ((down - FLOOR) / LOOK_STEP).clamp(0.0, 1.0)).exp2();
    // Never nearer than the painted look may come, nor so far that shapes would stand there that know no other.
    let whole = live_with(reach, detail_at(down, alone), look);
    if least <= 0.0 {
        return own.max(PAINTED_FROM).min(whole);
    }
    let least = least.max(PAINTED_FROM);
    own.max(least).min(whole.max(least))
}

/// How far down until the land has given more than so many halvings.
fn land_gives(halvings: f32, alone: f32) -> f32 {
    halvings + if halvings < FIRST_STEP { 0.0 } else if halvings < BOTH_STEPS { FIRST_STEP } else { BOTH_STEPS + LOOK_STEP + (-alone).max(0.0) }
}

/// The same for models.
fn models_give(halvings: f32, alone: f32) -> f32 {
    if halvings < FIRST_STEP {
        halvings + FIRST_STEP
    } else if halvings < BOTH_STEPS {
        halvings + BOTH_STEPS
    } else if halvings < BOTH_STEPS + TOGETHER || alone < 0.0 {
        halvings + BOTH_STEPS + LOOK_STEP
    } else {
        (halvings + BOTH_STEPS + LOOK_STEP + alone).min(LAST)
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
        if b.look > 0.0 && d < b.look_floor(self.reach) {
            return LAST;
        }
        let own = b.falls_at(self.reach, d, &mut self.own);
        if own < 0.0 {
            return own;
        }
        if keeps_all(self.cap) {
            return LAST;
        }
        if self.cap == NO_CAP {
            return land_gives(own, b.cfg.land_alone);
        }
        if d < *self.floor.get_or_insert_with(|| b.near_floor(self.reach) * b.room.near) {
            return LAST;
        }
        let land = b.falls_at(self.cap, d, &mut self.land);
        models_give(own, b.cfg.land_alone).min(if land < 0.0 { land } else { land_gives(land, b.cfg.land_alone) })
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
    fn levels(&self, [d, until]: [f32; 2], [reach, cap, held]: [f32; 3], [have, seen]: [bool; 2]) -> [Option<usize>; 3] {
        // Without a seat nothing of it is drawn there, whatever the quality.
        if d > loads_to(held) {
            return [None; 3];
        }
        let reach = if keeps_all(cap) { self.whole(reach) } else { reach };
        let mut lead = self.cfg.lead_s * self.pace;
        // As in `wanted`: what is here already is kept a little longer.
        let keep = self.keeps(reach, have);
        // The ladder is there at any quality.
        let ladder = if self.winners.on { self.ladder(reach) } else { 0.0 };
        let seen = seen || self.winners.by_view;
        if !seen {
            lead = lead.min(ladder);
        }
        let load = reach * self.cfg.lead_mul;
        let level = |lead: f32, steps: &mut Steps| {
            let d = d - lead;
            // None of its copies can be seen, whatever the quality.
            if until > lead {
                return None;
            }
            if d < ladder || !seen {
                return (d < ladder).then_some(LEVELS - 1);
            }
            let h = steps.gone_at(self, d);
            (h >= 0.0).then_some(((h * PER_HALVING) as usize).min(LEVELS - 1))
        };
        let now = lead * self.stats.margin + keep;
        let least = lead * MARGIN_MIN + keep;
        let mut steps = Steps::new(load, cap);
        let here = level(now, &mut steps);
        // Only look_ahead asks about an unlinked child. It returns at once
        // when this margin does not need the child, charging one as before.
        if !have && here.is_none() {
            return [None; 3];
        }
        let draw = if load.to_bits() == reach.to_bits() {
            level(0.0, &mut steps)
        } else {
            level(0.0, &mut Steps::new(reach, cap))
        };
        [draw, here, if least == now { here } else { level(least, &mut steps) }]
    }

    /// For something outside the view: how many halvings of its distance it takes until it isn't loaded any
    /// more, as a level, at the margin in use and at the least one. Last, until it isn't drawn any more.
    #[inline]
    fn outside(&self, [d, until]: [f32; 2], [reach, cap]: [f32; 2], have: bool) -> [usize; 3] {
        let lead = (self.cfg.lead_s * self.pace).min(reach);
        let keep = self.keeps(reach, have);
        [lead * self.stats.margin + keep, lead * MARGIN_MIN + keep, 0.0].map(|lead| {
            let d = d - lead;
            if until > lead { 0 } else if d <= self.ladder(reach) { LEVELS - 1 } else if keeps_all(cap) { if d <= self.aside(reach, cap) { LEVELS - 1 } else { 0 } } else { (((reach / d).log2() * PER_HALVING).max(0.0) as usize).min(LEVELS - 1) }
        })
    }

    /// The camera, as this sweep has it, seen from a placed zone's origin.
    #[inline]
    fn swept(&self, cell: u32) -> V3 {
        let at = self.local(cell);
        std::array::from_fn(|k| at[k] + self.sizes.ahead[k])
    }

    /// Metres to something from where the sweep has the camera, and until one of its copies can be seen.
    #[inline]
    fn priced_at(&self, at: V3, cell: u32, group: u32, bx: &Box3) -> (f32, f32) {
        let least = self.nearest(at, cell, group, !self.sizes.here);
        (box_dist(at, bx).max(least.near), least.until)
    }

    fn size_up(&mut self, id: u32) -> u32 {
        let n = self.nodes[id as usize];
        let at = self.swept(n.cell);
        let ball = |b: &Box3| -> (V3, f32) {
            (std::array::from_fn(|k| (b[k] + b[k + 3]) * 0.5 - at[k]), 0.5 * len(std::array::from_fn(|k| b[k + 3] - b[k])))
        };
        let mut work = 2;
        let (d, until) = if n.is(FIXED) { (0.0, f32::NEG_INFINITY) } else { self.priced_at(at, n.cell, n.group, &n.bx) };
        let own = if n.is(FIXED) { [None; 3] } else { self.levels([d, until], [n.reach, n.cap, self.held(&n)], [true, !n.is(UNSEEN)]) };
        if !n.is(FIXED) {
            let on = n.is(ON);
            let away = (self.winners.by_view && n.is(UNSEEN)).then(|| self.outside([d, until], [n.reach, n.cap], true));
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
            if d <= self.live_of(n.asset, 0) && self.lacks_near(&n, d) && self.bare_in_view(&n) {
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
        let (mut tex, tex_n) = (Walk::from(a.tex), usize::from(a.tex_n));
        for i in 0..tex_n {
            let t = self.tex_lists.next_block(&mut tex);
            let on = n.tex_on.has(i);
            // Near enough and still not wanted: finer groups stand in for all of it.
            if !t.is_near() || !on && d <= self.live_of(n.asset, 1) {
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
                        let seen = self.kid_seen(n, false, bit as u32, [cell, top.group], &top.bounds());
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
                let seen = self.kid_seen(n, sure, bit, [n.cell, k.group], &k.bounds());
                work += self.look_ahead(n.cell, &k, [n.reach, n.cap, n.tight], Some((&n.bx, &mut parent_view)), [speaks, seen]);
            }
        }
        work
    }

    /// Counts a finer group that has no node yet.
    fn look_ahead(&mut self, cell: u32, k: &crate::meta::ChildRef, [above, cap, tight]: [f32; 3], up: Option<(&Box3, &mut Option<PerView>)>, [speaks, seen]: [bool; 2]) -> u32 {
        let (at, bx) = (self.swept(cell), k.bounds());
        let content = self.places[cell as usize].content;
        let (reach, cap) = self.reach_of(cell, k, above, cap);
        let held = self.seats.held(content, Needing::of(k), tighter(tight));
        let (d, until) = if k.tier & (MODEL | COPIES) != 0 { self.priced_at(at, cell, k.group, &bx) } else { (box_dist(at, &bx), f32::NEG_INFINITY) };
        let need = self.levels([d, until], [reach, cap, held], [false, seen]);
        if need[1].is_none() || self.by_key.get(key(cell, k.group)).is_some() {
            return 1;
        }
        // Each of its coarser groups will count its share.
        let share = 1.0 / f32::from(k.parents.max(1));
        let held = self.pages.table.get(key(content, k.group)).is_some_and(|a| self.pages.assets[a as usize].state != State::Free);
        let away = (self.winners.by_view && !seen).then(|| self.outside([d, until], [reach, cap], false));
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
        // With `Config::copies_stay` the card makes copies coarser until they fit, whatever this says. There only the land steers.
        if self.cfg.copies_stay {
            return 6;
        }
        let costs = &self.costs[content];
        let start = (self.reach * NEAR_ERROR).log2();
        let whole = WHOLE_WITHIN.log2();
        let per_error = self.reach.log2();
        let (far_first, alone) = (self.cfg.far_first, self.cfg.land_alone);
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
            let curve = costs.curves.get(c.curve);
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
                let halvings = given_at(level as f32 / PER_HALVING, alone)[1];
                at_soft(-halvings * (1.0 - far_first), halvings * far_first)
            };
            let view = self.sizes.views.of(middle, c.radius, 1.0);
            if let Some(level) = level {
                // Past the lists' end nobody asks what they hold.
                let mut coarser = at_level(level.min(LAST_GIVE));
                for (i, by) in coarser.into_iter().enumerate() {
                    add_times(&mut self.sizes.sum.lists[i][level], &view, by);
                }
                // At the finer levels each copy costs more.
                for k in (FIRST_GIVE - 1..level.min(LAST_GIVE)).rev().filter(|&k| given_at(k as f32 / PER_HALVING, alone)[1] < given_at((k + 1) as f32 / PER_HALVING, alone)[1]) {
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
            (self.sizes.patience, self.sizes.raise, self.sizes.barred) = (0.0, RAISE, 0.0);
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
        if self.arrive.grows {
            self.count_need();
        }
        // Hurry while things are changing. That is when an old answer does harm.
        let hurry = self.snap || self.speed > 200.0 || self.down.max(self.aims) > 0.0 || self.queued.len() + self.held.len() > 64;
        // Without room it could bring nothing back, and detail would only rise and fall again.
        let has_room = (self.stats.pages_needed as f32) < HAS_ROOM * self.cfg.page_limit as f32;
        let is_low = has_room && self.down.max(self.aims) > 0.0 && !matches!(self.cfg.sabotage, Sabotage::SweepAsItComes | Sabotage::WaitForSweep);
        let [counted, last] = self.sizes.counted;
        let least = if is_low { (counted.max(last) as f32 * self.dt.min(LONG_FRAME_S) / SWEEP_S) as u32 } else { 0 };
        let budget = self.paced(if hurry { 12_288 } else { 3072 }).min(most.max(least));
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
                self.sizes.counted[1] = self.sizes.counted[0] + work;
                self.finish_sweep();
                self.stats.work[3] = work;
                return;
            }
        }
        self.sizes.counted[0] += work;
        self.stats.work[3] = work;
    }

    fn finish_sweep(&mut self) {
        let part = |limit: u32| 1.0 / limit.max(1) as f32;
        let c = self.cfg;
        let unheard = self.unheard();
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
        let rests = z.lets_go;
        let quiet = (self.winners.behind == 0.0 || rests) && self.now - z.changed_at > if rests { 0.5 } else { 1.0 } && self.down == self.aims && self.queued.len() + self.held.len() + unheard + self.easing.len() < 32;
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
        let (now, look) = (self.now, self.look_now());
        let far = scale(self.vel, AHEAD_S);
        let z = &mut self.sizes;
        z.here = !z.here || len(far) < 1.0;
        z.ahead = if z.here { [0.0; 3] } else { far };
        if len(far) < 1.0 {
            (z.drawn[1], z.entries[1], z.entries_outside[1]) = ([0.0; LEVELS], [0.0; LEVELS], [0.0; LEVELS]);
        }
        z.restart(now);
        let (reach, alone, least) = (self.cfg.reach(), self.cfg.land_alone, self.look);
        z.live = std::array::from_fn(|k| live_at(reach, look, k as f32 / PER_HALVING, alone, least) * LIVE_MORE);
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

    /// The pools got larger. What didn't fit at this rest may fit now, so detail looks once more, however long somebody has stood still.
    pub(crate) fn has_more_room(&mut self) {
        let z = &mut self.sizes;
        (z.quiet_s, z.too_fine, z.fitted) = (0.0, None, None);
        (z.rest_rises, z.patience, z.barred) = (0, 0.0, 0.0);
    }

    /// Picks the margin and the quality from the last sweep.
    fn choose(&mut self) {
        // The pools gave up what is shown, though it still stands there. So they tell what the goal needs, and that
        // looks like room for more.
        // So where the slide towards it goes on at rest, it goes on to its end.
        let stands = self.cfg.back_px_per_s > 0.0 && self.moved == 0.0 && !self.sizes.turned && !self.settling;
        if self.loads > self.down && (stands || self.holds()) {
            return;
        }
        // Whoever stands still for a while sees nothing change any more, unless something is about to overflow.
        // After an arrival it may still have far to grow, and on a busy processor a sweep takes longer than that.
        if self.sizes.quiet_s >= FREEZES_S && self.brims() == 0.0 && !self.is_still_low() {
            return;
        }
        let needs_no_more = self.arrive.grows && self.needs_no_more();
        // Else a sweep has just told all of that.
        let by_need = self.grows_by_need() && self.sizes.begun.min(self.sizes.begun_here) < self.sizes.changed_at + 0.05;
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
        // The sweep may still have counted with the margin there was before it gave way.
        let believed = z.over_s >= OVER_S || z.short > 1.0;
        let with = usize::from(believed && m < MARGIN_MIN + SAME_MARGIN && self.cfg.sabotage != Sabotage::WaitForSweep);
        let said = at(&z.pools[with], self.loads.min(self.down)) + outside(with, self.winners.behind);
        let least = [outside(0, self.cfg.behind[1]), outside(1, self.cfg.behind[1])];
        let real = self.fullest(6);
        // Who hasn't heard of the last change yet still holds what the detail before it wanted.
        let said = if self.unheard() < 64 { said } else { at(&z.pools[with], z.filled_for()) + outside(with, self.winners.behind) };
        let steady = self.unheard() < 64 || self.runs_over(real);
        let scale = self.scale_of(real, said);
        let z = &self.sizes;
        let (pools, pools_least) = ((at(&z.pools[with], halvings) + least[with]) * scale, (at(&z.pools[1], halvings) + least[1]) * scale);
        let mut share = POOLS_GOAL;
        // After a jump loading ahead gives way before detail does, so that the first rest is like every other.
        let ahead = if self.settling && self.cfg.back_px_per_s > 0.0 { MARK } else { POOLS_FULL };
        if pools > ahead && m > MARGIN_MIN {
            if pools_least < POOLS_GOAL {
                new_m = MARGIN_MIN + (m - MARGIN_MIN) * (POOLS_GOAL - pools_least) / (pools - pools_least).max(1.0e-6);
            } else {
                (new_m, which, share) = (MARGIN_MIN, 1, pools_least);
            }
        } else {
            share = pools;
        }
        // What can't be had without falling off the ladder isn't asked of the card's lists.
        // But a store of a fixed size climbs further than a picture's cap lets it. A list that stayed full there left whole
        // mountains as a few flat triangles from 465 m on, while detail stood at the ladder's end. So there it goes on for
        // `LIST_GOES_ON`, and no further: at the ladder's very end the ground at one's feet was gone, and the list still full.
        let last = if self.cfg.lists_drop { FLOOR + if self.is_lean() { LOOK_STEP + LIST_GOES_ON[usize::from(self.cfg.copies_stay)] } else { 0.0 } } else { LAST };
        let own: Levels = std::array::from_fn(|k| entries[k].max((z.pools[which][k] + least[which]) * scale));
        let fits = |goal: f32| fit(&drawn, goal).min(last).max(fit(&own, goal));
        // Detail comes before loading far ahead. So whether it may rise is judged by the smallest margin, or
        // a margin that once found room would keep the picture coarse for good.
        let tight: Levels = std::array::from_fn(|k| entries[k].max((z.pools[1][k] + least[1]) * scale));
        let may_rise = |goal: f32| fit(&drawn, goal).min(last).max(fit(&tight, goal));
        let rests = self.rests();
        let back = may_rise(MARK).max(if self.rested_s < FORGETS_S { self.sizes.kept.asked } else { 0.0 });
        let back = back.max(self.sizes.too_fine.map_or(0.0, |f| (f + halvings) * 0.5));
        let mut new = halvings;
        // A slide takes its time, so it begins before a list is full. Where all may change at
        // once, it's soon enough when it is.
        let grows = self.arrive.grows;
        // Shapes that haven't come yet bring more, and how much is anybody's guess: in the city, at the lowest detail there is,
        // 9,154 pages of them brought 10,800. So detail grows once only a few are left, and as if each brought four.
        // An old sweep doesn't know what has come since. Then all that still waits in line counts.
        let missing = if by_need || self.cfg.begins_least { self.still_waits() } else { at(&self.sizes.blind, halvings) };
        let unseen = missing / (self.pages.needed as f32).max(1.0);
        let fills_to = if by_need { FILLS_BY_NEED / (1.0 + ARRIVAL_BRINGS * unseen) } else { ARRIVES_TO / (1.0 + ARRIVAL_BRINGS * unseen) };
        let (over, to) = match (self.settling, self.cfg.back_px_per_s > 0.0) {
            // It has only just grown to this, step by step. What a step brought too much of stays, unless it is about to overflow.
            (_, true) if grows => (POOL_BRIM[1], MARK),
            (true, true) => (MARK + MARK_IS_HELD, MARK),
            (false, true) if self.moved == 0.0 && !self.sizes.turned => (MARK + MARK_IS_HELD, MARK),
            (false, true) => (GIVES, MARK),
            (true, false) => (FULL, GOAL),
            (false, false) => (GOAL, RAISE_TO),
        };
        // What the last place needed is still in the pools for a moment, and what is only guessed at hasn't cost anything yet.
        let spared = grows && !(steady && real.max(self.stats.full[6]) > over);
        if !spared && (at(&drawn, halvings) > over && halvings < last || at(&entries, halvings).max(share) > over) {
            new = fits(to).max(halvings);
            if stands {
                // How much is enough is only known once it is shown. So at rest it goes half the way at a time, or it would
                // go too far and come back.
                new = new.min(halvings + DOWN_STEP.max((new - halvings) * 0.5));
                if let Some(fitted) = self.sizes.fitted.filter(|f| *f > halvings) {
                    new = new.min(fitted);
                }
            }
            // Only a rise of this rest can tell. Before it, what was kept from the way here filled the pool.
            if stands && new > halvings && self.sizes.rest_rises > 0 && !self.holds() {
                self.sizes.too_fine = Some(halvings);
            }
            if new > halvings && self.now - self.sizes.raised_at < TAKEN_BACK {
                self.sizes.patience = (self.sizes.patience * 2.0).clamp(2.0, 30.0);
                self.sizes.raise = (self.sizes.raised_by * 0.5).max(RAISE_LEAST);
                self.sizes.barred = halvings + RAISE_LEAST * 0.5;
                (self.sizes.raised_at, self.sizes.taken_at) = (f64::MIN, self.cam);
            }
        } else if rests && aims < halvings {
            // What was taken back at rest stays the goal while it fits.
            new = may_rise(MARK + MARK_IS_HELD).clamp(aims, halvings);
        } else if rests && !(grows && self.arrive.goes_on) && halvings > 0.0 && self.sizes.rest_rises < REST_RISES && back < halvings - REST_STEP {
            // Nothing new comes into view, so there is no need to wait for as much room as a flight wants. On arrival the pool
            // may get as full as that and stays so. And what had to go on the way here says nothing about this place.
            if z.begun.min(z.begun_here) >= z.changed_at + 0.05 && at(&z.blind, halvings) <= 16.0 + 0.02 * self.pages.needed as f32 {
                new = back;
                self.sizes.rest_rises += 1;
                (self.sizes.risen_s, self.sizes.fitted) = (self.rested_s, Some(halvings));
                (self.sizes.barred, self.sizes.raised_at) = (0.0, f64::MIN);
                new_m = MARGIN_MIN;
            }
        } else if aims < halvings && fits(RAISE_TO) < halvings {
            new = fits(RAISE_TO).clamp(aims, halvings);
        } else if halvings > 0.0 && may_rise(if grows { ARRIVES_TO } else { ROOMY }) < halvings && (by_need || z.begun.min(z.begun_here) >= z.changed_at + z.patience.max(0.05)) {
            // Wait until most of what is wanted now has told what it leads to. Where even many times as
            // much would fit, nobody has to wait for that.
            let blind = at(&z.blind, halvings);
            let more = 1.0 + BLIND_BRINGS * blind / (self.pages.needed as f32).max(1.0);
            let most = pools.min(pools_least.max(real)).max(at(&drawn, halvings)).max(at(&entries, halvings)) * more;
            let guess = self.cfg.back_px_per_s > 0.0 && most < MUCH_ROOM[1];
            let known = if grows { !self.sizes.starving.feeds && steady && needs_no_more && !self.settles_yet() && unseen <= FEW_UNSEEN && may_rise(fills_to) < halvings } else { blind <= 16.0 + 0.02 * self.pages.needed as f32 || guess };
            if known {
                if may_rise(0.6) < halvings {
                    // So much room can't be the limit it ran into.
                    (self.sizes.raise, self.sizes.barred) = (RAISE, 0.0);
                }
                // What slides loads no further ahead than it gets in a few seconds.
                let slow = !self.settling && !grows && (self.cfg.back_px_per_s == 0.0 || may_rise(MUCH_ROOM[0]) >= halvings);
                let most = if slow { self.sizes.raise.min(RAISE_FLYING) } else if by_need || grows && self.cfg.begins_least { GROWS * 0.5 } else if grows && (unseen > 0.02 || may_rise(LEAPS_TO) > halvings - 2.0 * GROWS) { self.sizes.raise.min(GROWS) } else { self.sizes.raise };
                let most = if grows && self.arrive.is_near { most.min(GROWS * 0.5) } else { most };
                new = may_rise(if grows { fills_to } else { RAISE_TO }).clamp(halvings - most, halvings).max(self.sizes.barred.min(halvings));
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
        // First all distances come back, then zones' own look as far as there is room for it, and only then anything gets finer: what detail
        // takes, they would never get again.
        if self.starves() || self.is_lean() && real > LAND_UP_TO {
            new = new.max(halvings);
        }
        let mut behind = self.winners.behind;
        if self.winners.by_view {
            let z = &self.sizes;
            let seen = at(&z.pools[which], new.min(self.down)) * scale;
            let drawn: Two<f32> = z.entries.map(|e| at(&e, new.min(self.down)));
            let cheap = self.cfg.sabotage == Sabotage::MissingLooksCheap;
            let rest: Levels = std::array::from_fn(|k| {
                let known = if cheap && (k as f32) < behind * PER_HALVING - 0.5 { 0.6 } else { 1.0 };
                (z.outside[which][k] * known * scale + seen).max(drawn[0] + z.entries_outside[0][k]).max(drawn[1] + z.entries_outside[1][k])
            });
            let now = at(&rest, behind);
            // While a pool is full, `steer` lets go of more. Asking for it back here would go on for ever, also where
            // nothing behind the camera has anything left to give.
            let fits = fit(&rest, POOLS_GOAL.min(RAISE_TO)).min(self.cfg.behind[1]);
            if now > POOLS_FULL {
                behind = behind.max(fits);
            } else if now < ROOMY && behind > 0.0 && real <= POOLS_FULL {
                behind = fits.max(z.behind_least);
            }
            let flies = self.stood_s < STOOD_S;
            behind = behind.max(self.cfg.behind[0]).max(if flies { self.cfg.behind_in_flight.min(self.cfg.behind[1]) } else { 0.0 });
        }
        // Such a goal would only throw out what comes next, and with that room load it again, for ever.
        if new > halvings && self.holds() {
            new = halvings;
        }
        let looked = self.sizes.begun.min(self.sizes.begun_here) >= self.sizes.changed_at + 0.05;
        if needs_no_more && !self.sizes.starving.feeds && !self.settles_yet() && looked && steady && unseen <= 0.02 && new >= halvings && may_rise(ARRIVES_TO) >= halvings - REST_STEP {
            self.arrive.goes_on = false;
        }
        self.set_goal(new.min(LAST), new_m);
        self.let_go_behind(behind);
    }

    /// What the sweep's sum of the pools has to be taken by. With little on the move, that is what they really hold. In flight
    /// something always is. There they are believed when they ask for more than there is, and from then on.
    fn scale_of(&mut self, real: f32, said: f32) -> f32 {
        let right = if said > 0.01 { (real / said).clamp(0.5, 4.0) } else { 1.0 };
        let (tells, unheard) = (self.can_tell(), self.unheard());
        let z = &mut self.sizes;
        let passed = (self.now - z.short_at) as f32;
        z.short_at = self.now;
        if unheard < 64 {
            z.short = 1.0;
            return right;
        }
        if self.settling || self.cfg.sabotage == Sabotage::WaitForSweep {
            z.short = 1.0;
        } else if tells && z.over_s >= OVER_S {
            z.short = z.short.max(right);
        } else if tells && z.short > 1.0 {
            z.short += (right.max(1.0) - z.short) * (passed / FOLLOWS_S).min(1.0);
        }
        z.short
    }

    /// Can the pools tell by now what the last change brought? Not while coarser shapes still come in.
    fn can_tell(&self) -> bool {
        self.aims <= self.down && self.now - self.sizes.changed_at > f64::from(OVER_S)
    }

    /// Decides between two sweeps, by the last one, when the pools ask for too much and what nobody sees has given all it can.
    fn relieve(&mut self) {
        let gave = self.stats.margin < MARGIN_MIN + SAME_MARGIN && (!self.winners.by_view || self.winners.behind >= self.cfg.behind[1]);
        let waits = self.cfg.sabotage == Sabotage::WaitForSweep;
        if !waits && self.sizes.over_s >= OVER_S && !self.settling && gave && self.can_tell() && !(self.stands() && !self.overflows()) && self.now - self.sizes.short_at > 0.25 {
            let most = self.down + RELIEF;
            self.choose();
            if self.aims > most {
                self.set_goal(most, self.stats.margin);
            }
        }
    }

    /// What isn't there can't say what hangs on it, so more may seem to fit behind the camera than does. Whoever stands
    /// still finds that out once and not over and over, and so does who only looks about a little.
    fn let_go_behind(&mut self, behind: f32) {
        let was = self.winners.behind;
        self.set_behind(behind);
        let now = self.winners.behind;
        // Also on arrival: while this goes on, that has no end.
        let z = &mut self.sizes;
        if now > was && z.brought_back {
            z.behind_least = now;
        }
        if now < was && !z.brought_back {
            (z.brought_back, z.behind_at) = (true, (self.cam, z.dir));
        }
    }

    /// Nobody sees it, so it may change at once.
    fn set_behind(&mut self, behind: f32) {
        let was = self.winners.behind;
        // All the way is all the way, or it would tell in which steps it got there.
        let whole = self.cfg.back_px_per_s > 0.0 && behind == self.cfg.behind[1] && behind != was;
        if (behind - was).abs() < 0.06 && (behind > 0.0 || was == 0.0) && !whole {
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
        let stands = self.cfg.back_px_per_s > 0.0 && self.moved == 0.0 && !self.sizes.turned;
        let near = if aims == self.down || aims == 0.0 { 0.0 } else if stands { REST_STEP * 0.5 } else { 0.03 };
        let same = (aims - self.aims).abs() <= near && ((new_m - m).abs() < SAME_MARGIN && new_m < 1.0 || new_m == m);
        if same {
            return;
        }
        (self.aims, self.stats.margin) = (aims, new_m);
        self.stats.goal = detail_at(aims, self.cfg.land_alone)[0];
        self.sizes.changed_at = self.now;
        self.sizes.relieved = aims > self.down && self.sizes.over_s >= OVER_S;
        self.load_for_goal();
        self.wake(false, true);
        if self.settling {
            self.show_quality(aims);
        }
    }

    /// After a jump: so far down the ladder, and nothing that a place before this one said counts here.
    pub(crate) fn begin_at(&mut self, down: f32) {
        let z = &mut self.sizes;
        (z.patience, z.raise, z.barred, z.raised_at) = (0.0, RAISE, 0.0, f64::MIN);
        self.aims = down.min(LAST);
        self.stats.goal = detail_at(self.aims, self.cfg.land_alone)[0];
        if self.aims > 0.0 {
            // At rest nothing is loaded ahead there, nor much behind the camera.
            self.stats.margin = MARGIN_MIN;
            self.set_behind(self.cfg.behind[1]);
        }
        self.show_quality(self.aims);
    }

    /// So far down the ladder, what `Softness` says.
    pub(crate) fn soft_at(&self, down: f32) -> Soft {
        let [land, models] = given_at(down, self.cfg.land_alone).map(|h| [(-h * (1.0 - self.cfg.far_first)).exp2(), h * self.cfg.far_first]);
        Soft { land, models }
    }

    /// Finer detail loads before it is shown, and what is shown stays loaded until it has gone.
    /// Only when the pools are full nothing new comes in for what is about to go, unless it is in view.
    fn load_for_goal(&mut self) {
        let pools = self.fullest(3);
        self.loads = if pools > POOLS_FULL { self.aims } else { self.aims.min(self.down) };
        self.soft_load = self.soft_at(self.loads);
        self.load_for_shown();
        self.soft_least = self.soft_at(self.aims.max(self.down));
    }

    /// While the picture slides towards less, what comes into view must be there as finely as the rest is still shown, or it
    /// is missing until the slide is over; at rest that is for good. Room for it comes from what is out of view.
    /// Only where gaps are filled in turns: in a smaller pool that room is too little, and other things are missing longer.
    /// Nor in a quick turn: more comes into view there than can be loaded, and finer things would hold up the coarser.
    pub(crate) fn load_for_shown(&mut self) {
        let shown = self.winners.by_view && self.gaps.calm && self.cfg.fill_gaps == Fill::InTurns && self.cfg.sabotage != Sabotage::LoadForGoal;
        self.soft_seen = if shown { self.soft_at(self.loads.min(self.down)) } else { self.soft_load };
    }

    /// Thresholds moved, so any sleeper may be wrong. Wake them; the budget spreads it.
    pub(crate) fn wake(&mut self, cut: bool, want: bool) {
        self.wake_all(cut, want);
        if want {
            let all = self.unheard();
            let z = &mut self.sizes;
            z.filled = [z.filled_for(), self.loads.min(self.down)];
            (z.told, z.to_hear) = (all, all);
        }
    }

    /// So many have yet to look again at what they want.
    pub(crate) fn unheard(&self) -> usize {
        self.want_due.len() + self.far_due.len()
    }

    /// It looks again at what it wants. With `Config::begins_least` what is far off only once nobody near by waits for that: up to so
    /// many metres.
    pub(crate) fn look_later(&mut self, id: u32) {
        let n = &self.nodes[id as usize];
        if self.is_lean() && !n.is(FIXED) && box_dist(self.local(n.cell), &n.bx) > NEARBY_M {
            self.far_due.push(id);
        } else {
            self.want_due.push(id);
        }
    }

    fn wake_all(&mut self, cut: bool, want: bool) {
        for i in 0..self.occupied.len() {
            let mut bits = self.occupied[i];
            while bits != 0 {
                let n = i as u32 * 64 + bits.trailing_zeros();
                bits &= bits - 1;
                if want {
                    self.look_later(n);
                }
                if cut {
                    self.cut_due.push(n);
                }
            }
        }
    }

    fn show_quality(&mut self, down: f32) {
        (self.down, self.glide) = (down, down);
        [self.stats.quality, self.stats.models] = detail_at(down, self.cfg.land_alone);
        self.soft = self.soft_at(down);
        self.load_for_shown();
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

    /// The same quality is given away in other shares: every reach is another one, and so is each sum of the last sweep.
    pub(crate) fn share_anew(&mut self) {
        self.soft = self.soft_at(self.down);
        self.load_for_goal();
        self.shifted = 0;
        self.wake(self.settling, true);
        self.sizes.changed_at = self.now;
        self.sizes.restart(self.now);
    }

    /// Is there next to nothing left to load or to ease in? What can't be had doesn't count, or nobody would ever arrive.
    fn still(&self) -> bool {
        let never = (self.stats.lost_queued + self.stats.no_room) as usize;
        // Until textures are as little sharp as they have to be, more goes.
        let blurs = self.stats.full[TILES] > TILES_FULL && !self.blurs_no_more();
        !blurs && self.queued.len().saturating_sub(never) + self.held.len() + self.unheard() + self.easing.len() < 32
    }

    /// Are the textures as little sharp as they may get?
    pub(crate) fn blurs_no_more(&self) -> bool {
        self.blur >= COARSEST
    }

    /// Is all in view there that belongs to so much detail? What is most wrong loads first, so detail can come as fast
    /// as the pages do, and nobody waits for the last of them.
    fn shows(&self, down: f32) -> bool {
        let [land, models] = detail_at(down, self.cfg.land_alone);
        self.stats.seen_px[0] * land.max(models) <= self.cfg.limit_px * 1.02
    }

    /// How much waits, without what can't be had, such as textures that don't fit even at their least sharp.
    pub(crate) fn still_waits(&self) -> f32 {
        let s = &self.stats;
        (self.queued.len() as u32 + s.in_flight).saturating_sub(s.lost_queued + s.lost_pages + s.no_room) as f32
    }

    /// Is far more needed than there is room for, a while after the last change? Then all that comes pushes out something that comes
    /// again, and the line never gets short. Whoever waited for that stood in the largest city with a third too much for good, and holes.
    fn runs_over(&self, full: f32) -> bool {
        self.is_lean() && full > RUNS_OVER && self.now - self.arrive.at.max(self.sizes.changed_at()) > RUNS_OVER_S
    }

    /// While something waits in vain because the pools are too small for all that is needed, everything gives way, step by step. And it
    /// comes back only as far as that surely fits. Only with `Config::begins_least`: a roomier store has levels enough.
    fn starve(&mut self) {
        if !self.cfg.begins_least {
            return;
        }
        if !self.is_lean() {
            return self.starve_as_before();
        }
        let (full, needed) = (self.fullest(6), self.pages.needed as f32);
        // Who hasn't heard of the last change yet still holds what was needed before it.
        let all = full < FEEDS_NEAR || self.far_due.len() < 64;
        let heard = self.want_due.len() < 64 && all || self.runs_over(full);
        // At rest what was let go comes back only below the mark, see `gaps.rs`. The levels of detail go there by themselves if they can.
        let ends = self.rests() && self.now - self.sizes.changed_at > f64::from(STARVES_S[1]);
        let most = if ends { MARK + MARK_IS_HELD } else { FULL };
        // Without a full store only what is in view has to be here: what lies behind the camera comes in the meantime, and `needed` counts it.
        let roomy = full < FEEDS_ROOMY && self.sizes.starving.feeds;
        let waits = if roomy { self.follow.waiting[0] as f32 } else { self.still_waits() } > needed * if roomy { FEW_WAIT_IN_VIEW } else { FEW_WAIT };
        // Pages are here and find no place, though the store isn't quite full: what is free lies in pieces too small for them. Nothing
        // is spare then, so only less detail makes room, and all else that has come waits behind them.
        let copied = self.stats.copied_pages;
        let stuck = copied == self.sizes.starving.copied && self.pages.spare == 0 && self.held.iter().any(|h| h & crate::load::TILE == 0);
        self.sizes.starving.copied = copied;
        let begins = self.settles_yet();
        let looks = self.gives_look();
        let s = &mut self.sizes.starving;
        if self.jump {
            let least = if self.arrive.grows { STARVES_FIRST + looks } else { 0.0 };
            *s = Starving { down: least, feeds: least > 0.0, brings: FEED_BRINGS[1], copied, ..Starving::default() };
            return;
        }
        // Whoever is let go looks round and walks off long before all has come: that is the same arrival.
        let flies = self.moved > 0.0 && self.speed >= AFOOT;
        if self.moved > 0.0 {
            (s.gave, s.gaves) = (false, 0);
            s.feeds &= !flies;
        }
        if full > most || stuck {
            s.same_s = 0.0;
            if heard {
                s.waits_s += self.dt;
                if s.waits_s >= STARVES_S[0] {
                    s.waits_s -= STARVES_S[1];
                    s.down = (s.down + (0.5 * (full / MARK).log2()).clamp(STARVES[0], STARVES[1])).min(STARVED + looks);
                    (s.gave, s.gaves, s.feeds, s.was) = (true, s.gaves.saturating_add(1), false, 0.0);
                }
            }
            return;
        }
        s.waits_s = 0.0;
        s.feeds &= s.down > 0.0;
        if s.down <= 0.0 {
            return;
        }
        if flies {
            if self.down < LAST - FEEDS[1] {
                s.down = (s.down - FEEDS[0] * self.dt).max(0.0);
            }
            return;
        }
        let same = heard && !waits && !begins && (roomy || (needed - s.needed).abs() <= needed * 0.01);
        s.needed = needed;
        s.same_s = if same { s.same_s + self.dt } else { 0.0 };
        if s.same_s < FEED_S || s.gave && (full > FEEDS_AGAIN.0 || s.gaves > FEEDS_AGAIN.1) {
            return;
        }
        s.same_s = 0.0;
        if s.was > 0.0 {
            // What the last step brought says what the next one will, and a little more.
            s.brings = ((full / s.was).log2() / s.step * 1.25).clamp(FEED_BRINGS[0], FEED_BRINGS[1]);
        }
        let step = FEED.min((MARK / full.max(0.01)).log2() / s.brings);
        if step >= FEED_LEAST {
            (s.was, s.step, s.down) = (full, step.min(s.down), (s.down - step).max(0.0));
        } else {
            (s.was, s.feeds) = (0.0, false);
        }
    }

    /// The same for a small store that isn't a lean computer's: phones and tablets.
    fn starve_as_before(&mut self) {
        let (full, needed) = (self.fullest(6), self.pages.needed as f32);
        // Who hasn't heard of the last change yet still holds what was needed before it.
        let heard = self.want_due.len() < 64;
        // At rest what was let go comes back only below the mark, see `gaps.rs`. The levels of detail go there by themselves if they can.
        let ends = self.rests() && self.now - self.sizes.changed_at > f64::from(STARVES_S[1]);
        let most = if ends { MARK + MARK_IS_HELD } else { FULL };
        let waits = self.still_waits() > needed * FEW_WAIT;
        // Pages are here and find no place, though the store isn't quite full: what is free lies in pieces too small for them. Nothing
        // is spare then, so only less detail makes room, and all else that has come waits behind them.
        let copied = self.stats.copied_pages;
        let stuck = copied == self.sizes.starving.copied && self.pages.spare == 0 && self.held.iter().any(|h| h & crate::load::TILE == 0);
        self.sizes.starving.copied = copied;
        let begins = self.settles_yet();
        let s = &mut self.sizes.starving;
        if self.jump {
            let least = if self.arrive.grows { STARVES_FIRST } else { 0.0 };
            *s = Starving { down: least, feeds: least > 0.0, brings: FEED_BRINGS[1], copied, ..Starving::default() };
            return;
        }
        if self.moved > 0.0 {
            (s.gave, s.feeds) = (false, false);
        }
        if full > most || stuck {
            s.same_s = 0.0;
            if heard {
                s.waits_s += self.dt;
                if s.waits_s >= STARVES_S[0] {
                    s.waits_s -= STARVES_S[1];
                    s.down = (s.down + (0.5 * (full / MARK).log2()).clamp(STARVES[0], STARVES[1])).min(STARVED);
                    (s.gave, s.feeds) = (true, false);
                }
            }
            return;
        }
        s.waits_s = 0.0;
        if s.down <= 0.0 {
            s.feeds = false;
            return;
        }
        if self.moved > 0.0 {
            if self.down < LAST - FEEDS[1] {
                s.down = (s.down - FEEDS[0] * self.dt).max(0.0);
            }
            return;
        }
        let same = heard && !waits && !begins && (needed - s.needed).abs() <= needed * 0.01;
        s.needed = needed;
        s.same_s = if same { s.same_s + self.dt } else { 0.0 };
        if s.same_s < FEED_S || s.gave {
            return;
        }
        s.same_s = 0.0;
        if s.was > 0.0 {
            // What the last step brought says what the next one will, and a little more.
            s.brings = ((full / s.was).log2() / FEED_BEFORE * 1.25).clamp(FEED_BRINGS[0], FEED_BRINGS[1]);
        }
        if full * (s.brings * FEED_BEFORE).exp2() <= MARK {
            (s.was, s.down) = (full, (s.down - FEED_BEFORE).max(0.0));
        } else {
            (s.was, s.feeds) = (0.0, false);
        }
    }

    /// Are all distances, or zones' own look, still short of what they should be, and on their way back?
    pub(crate) fn starves(&self) -> bool {
        let s = &self.sizes.starving;
        self.is_lean() && s.down > if s.feeds { FEED_LEAST } else { self.gives_look() + FEED_LEAST }
    }

    /// Of what the pools are short of, zones' own look gives so many halvings, and all distances only what is more than that: a sign too far
    /// off to be read is better than a wall that isn't there.
    pub(crate) fn gives_look(&self) -> f32 {
        (self.cfg.look_least / PAINTED_FROM).max(1.0).log2()
    }

    /// `Config::look_least` for the place where the camera is now. What the store has taken from everything else stays as it is, and a look
    /// that may reach further than before begins where it was.
    pub fn wishes_look(&mut self, look: f32) {
        if look == self.cfg.look_least {
            return;
        }
        let was = self.gives_look();
        (self.cfg.look_least, self.look_told) = (look, false);
        let s = &mut self.sizes.starving;
        s.down = if s.down > was || look > PAINTED_FROM { (s.down.max(was) + (look / PAINTED_FROM).max(1.0).log2() - was).max(0.0) } else { 0.0 };
    }

    /// Not all copies found room in the card's list. Then zones' own look gives way as for a full store: each metre of it takes triangles from
    /// the crowns, and crowns come before signs far off.
    pub fn list_is_short(&mut self, short: bool) {
        self.list_short.0 = short;
    }

    /// It goes at once and comes back only on the way, or at rest it would go to and fro.
    fn list_takes_look(&mut self) {
        let looks = self.gives_look();
        let (short, down) = self.list_short;
        self.list_short.1 = if self.jump {
            0.0
        } else if short {
            down + STARVES[1] * self.dt
        } else if self.moved > 0.0 {
            down - FEEDS[0] * self.dt
        } else {
            down
        }
        .clamp(0.0, looks);
    }

    /// Lets detail follow the size of the canvas. All distances go by the same share, so what is
    /// coarser still reaches further.
    fn slide_rows(&mut self) {
        self.follow_line();
        let [at, to] = self.rows;
        self.starve();
        self.list_takes_look();
        let line = (-self.follow.down).exp2();
        let (looks, down) = (self.gives_look(), self.sizes.starving.down);
        let all = line * (looks - down.max(looks)).exp2();
        let given = down.max(self.list_short.1).min(looks);
        let look = self.cfg.look_least * (-given).exp2();
        let turns = !std::mem::replace(&mut self.look_told, true) || look != self.look && (given <= 0.0 || given >= looks || (look / self.look).log2().abs() >= SHOWN * 8.0);
        if turns {
            self.look = look;
        }
        if at == to && self.cfg.rows == to * all {
            if turns {
                self.reaches_changed();
            }
            return;
        }
        let by = if to < at { self.cfg.coarser_per_s } else { self.cfg.finer_per_s };
        let step = if self.settling { f32::MAX } else { 1.0 + by * self.dt };
        self.rows[0] = to.clamp(at / step, at * step);
        let want = self.rows[0] * all;
        let share = want / self.cfg.rows;
        let step = if self.settling { SHOWN * 8.0 } else { SHOWN };
        if (self.rows[0] != to || self.follow.down > 0.0 || self.sizes.starving.down > 0.0) && share.log2().abs() < step {
            if turns {
                self.reaches_changed();
            }
            return;
        }
        let sharp = line * self.drawn;
        let blunter = sharp / self.line_share;
        (self.line_share, self.near_share) = (sharp, line);
        self.cfg.rows = want;
        self.reach = self.cfg.reach();
        // Lists with stand-ins count by it.
        self.nearest.forget();
        for n in &mut self.nodes {
            (n.reach, n.cap) = (n.reach * share, if n.cap >= NO_CAP || keeps_all(n.cap) { n.cap } else { n.cap * share });
        }
        for a in &mut self.pages.assets {
            a.reach *= share;
        }
        // Textures are made for one size of picture, but they follow the line, and what the picture shows of them. Skies have no reach.
        for a in self.tiles.assets.iter_mut().filter(|a| a.reach > 0.0) {
            a.reach *= blunter;
        }
        self.reaches_changed();
    }

    /// All that is loaded or drawn hears that it reaches further or less far now.
    fn reaches_changed(&mut self) {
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

    fn stands(&self) -> bool {
        self.moved == 0.0 && !self.sizes.turned && !self.settling
    }

    /// Is more needed than there is? While a line still empties, the pools may be fuller for a while than they stay.
    fn overflows(&self) -> bool {
        self.fullest(6) > FULL || self.stats.full[6] > LIST_BRIM[0]
    }

    /// Counts the seconds of rest, and what a look aside took since the last one.
    pub(crate) fn count_rest(&mut self, cam: &WorldPos) {
        let still = self.moved == 0.0 && !self.sizes.turned;
        let quiet = still && !self.settling && self.cfg.back_px_per_s > 0.0 && self.still();
        self.sizes.quiet_s = if quiet { self.sizes.quiet_s + self.dt } else if still { self.sizes.quiet_s } else { 0.0 };
        // A jump isn't flight either.
        self.stood_s = if self.moved == 0.0 || self.jump { self.stood_s + self.dt } else { 0.0 };
        let was = self.rested_s;
        self.rested_s = if still { was + self.dt } else { 0.0 };
        if !still && !self.jump {
            // Whoever is let go looks round and walks off long before all has come. That changes little of what is needed.
            self.arrive.grows &= self.arrive.goes_on && self.speed < AFOOT;
            if was >= RESTS_S && let Some(last) = self.last_cam {
                self.remember_rest(last);
            }
        }
        let z = &mut self.sizes;
        if !still {
            if was >= RESTS_S {
                z.rest = Rest { at: self.cam, dir: z.dir, had: self.down.max(self.aims), asked: 0.0, turned: 1.0 };
            }
            z.rest.turned = z.rest.turned.min(dot(z.dir, z.rest.dir));
            (z.rest_rises, z.lets_go, z.risen_s) = (0, false, 0.0);
            (z.too_fine, z.fitted) = (None, None);
        }
        // A rest looks once for itself: less is loaded ahead there.
        let (at, dir) = z.behind_at;
        if was < RESTS_S && self.rested_s >= RESTS_S || len(cam.rel(&at)) > SAME_BEHIND.0 || dot(z.dir, dir) < SAME_BEHIND.1 * len(z.dir) * len(dir) {
            (z.brought_back, z.behind_least) = (false, 0.0);
        }
        // The goal goes back up as soon as nobody turns, and then what a look aside would have needed is forgotten.
        z.rest.asked = z.rest.asked.max(self.aims);
        let wake = !z.lets_go && self.cfg.back_px_per_s > 0.0 && !self.settling && self.rested_s >= RESTS_S;
        z.lets_go |= wake;
        if was < RESTS_S && self.rested_s >= RESTS_S {
            let same = |r: &Rest, within: f32| len(cam.rel(&r.at)) <= NEAR_BY && dot(z.dir, r.dir) > within;
            if !same(&z.kept, AWAY) {
                z.kept = Rest::default();
            }
            let r = z.rest;
            if r.turned > ASIDE && same(&r, ASIDE) && r.asked > r.had {
                // It keeps the place it was first lost at, or looks to one side and the other would make it forget.
                z.kept = if z.kept.asked > 0.0 { Rest { asked: r.asked, ..z.kept } } else { r };
            }
        }
        if wake {
            self.wake(false, true);
        }
    }

    /// The camera has neither moved nor turned for a while, and what comes back slides in.
    pub(crate) fn rests(&self) -> bool {
        self.rested_s >= RESTS_S && !self.settling && self.cfg.back_px_per_s > 0.0
    }

    /// What is here already is kept a little longer, so that nothing comes and goes on a line that is walked to and fro.
    /// At rest nobody does, and it would only tell which way one came.
    #[inline]
    pub(crate) fn keeps(&self, reach: f32, have: bool) -> f32 {
        if have && !self.sizes.lets_go { reach * 0.02 + 4.0 } else { 0.0 }
    }

    /// Does what is shown stay, though less would be better? Nothing gets coarser before the eyes of somebody who
    /// stands still, unless it is about to overflow, or it has only just come to rest.
    pub(crate) fn holds(&self) -> bool {
        self.moved == 0.0 && !self.sizes.turned && !self.settling && !self.overflows()
            && (self.cfg.back_px_per_s == 0.0 || self.rested_s - self.sizes.risen_s >= CALM_S)
    }

    /// Goes a little further down or up the ladder, towards what fits: only in flight, and too
    /// slowly to see. It hurries when a list is too full.
    fn slide_quality(&mut self) {
        if self.settling {
            // Counted in sweeps, because frames can be very long just after a jump.
            self.sizes.flown_s += if self.moved > 0.0 { self.dt } else { 0.0 };
            if !self.snap && (self.sizes.calm >= 2 || self.sizes.flown_s > SETTLES_S) {
                self.settling = false;
                // What the jump asked too much of may still give way.
                self.sizes.risen_s = self.rested_s;
            }
        }
        if self.down == self.aims && self.glide == self.aims {
            return;
        }
        let coarser = self.aims > self.glide;
        // An old goal says nothing any more.
        if !coarser && self.sizes.over_s >= OVER_S && !self.settling && self.cfg.sabotage != Sabotage::WaitForSweep {
            return;
        }
        // Whoever has stopped sees no more of a step that was meant for the flight, as soon as all fits.
        if self.sizes.relieved && self.stands() && !self.overflows() && self.cfg.sabotage != Sabotage::WaitForSweep {
            self.sizes.relieved = false;
            if coarser {
                self.set_goal(self.glide, self.stats.margin);
                if self.aims == self.glide {
                    self.show_quality(self.glide);
                    return;
                }
            }
        }
        let pools = self.fullest(6);
        let hurry = self.brims();
        let urgent = coarser && hurry > 0.0;
        // With room it comes back fast, whether anybody moves or not, and ever slower towards the limit.
        // At rest it comes as soon as its pages are there: it is known to fit.
        let there = || f32::from(pools <= POOL_BRIM[0] && self.shows((self.glide - SHOWN).max(self.aims)));
        let room = if self.rests() || self.arrive.grows && pools > MUCH_ROOM[0] {
            there()
        } else {
            ((MUCH_ROOM[1] - pools.max(self.stats.full[6])) / (MUCH_ROOM[1] - MUCH_ROOM[0])).clamp(0.0, 1.0)
        };
        let back = if coarser { 0.0 } else { room * self.cfg.back_px_per_s };
        // What began before it stood still is finished.
        let ends = coarser && self.cfg.back_px_per_s > 0.0;
        if self.moved == 0.0 && !self.sizes.turned && !urgent && back == 0.0 && !ends {
            return;
        }
        // What is at its distance is wrong by so many pixels, so this share of them changes in a second.
        let [land, models] = detail_at(self.glide, self.cfg.land_alone);
        let lumps = land < COARSE && self.cfg.back_px_per_s > 0.0;
        let q = if detail_at(self.glide + if coarser { SHOWN } else { -SHOWN }, self.cfg.land_alone)[0] == land { models } else { land };
        let share = |px: f32| px * q / self.cfg.limit_px;
        let by = if !coarser {
            // Where all is lumps that would take half a minute, though the finer shapes are there. Better to see them come.
            self.cfg.finer_per_s.max(share(back)).max(if self.arrive.grows { room * if self.is_lean() { LEAPS_BACK } else { ARRIVES_BACK } } else if lumps { room * COARSE_BACK } else { 0.0 })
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
        let next = if coarser { self.glide } else { (self.glide - if lumps { COARSE_SHOWN } else { SHOWN }).max(self.aims) };
        let due = if coarser { self.glide - self.down >= SHOWN } else { self.glide <= self.down };
        if self.down != next && (due || self.glide == self.aims) {
            let glide = self.glide;
            self.show_quality(next);
            self.glide = glide;
        }
    }

    /// `own_look` for the rows that detail has now. Those slide to where `set_picture` wants them, `drawn` steps there.
    fn look_now(&self) -> f32 {
        own_look(self.rows[0] * self.drawn / self.rows[1])
    }

    /// How far off zones' own shaders draw. It goes down with detail at once, for coarser shapes only know
    /// the painted look, and comes back within two seconds. Near pages are loaded for the detail that is aimed for.
    fn slide_live(&mut self) {
        let (reach, look) = (self.cfg.reach(), self.look_now());
        let down = self.glide.max(self.down);
        // Where shapes are there that know no other look it goes at once, and else as slowly as it comes back.
        let slow = if self.settling { 0.0 } else { self.live[0] / (1.0 + LIVE_RISES * self.dt) };
        let now = live_at(reach, look, down, self.cfg.land_alone, self.look).max(slow.min(live_with(reach, detail_at(down, self.cfg.land_alone), look)));
        // What it takes in must have its near pages by then.
        let up = if self.settling && !self.landed { f32::MAX } else { self.live[0] * (1.0 + LIVE_RISES * self.dt) };
        self.live[0] = now.min(up);
        self.live[1] = live_at(reach, look, self.aims.min(self.down), self.cfg.land_alone, self.look).max(self.live[0]) * LIVE_MORE;
    }

    /// Zones' own shaders draw nothing further off than this, in metres.
    pub fn live_reach(&self) -> f32 {
        self.live[0]
    }

    /// How full the fullest of the first so many of [`crate::Stats::full`] is, without the tiles: those
    /// never cost the land anything.
    pub(crate) fn fullest(&self, of: usize) -> f32 {
        self.stats.full[..of].iter().enumerate().filter(|(i, _)| *i != TILES).map(|(_, f)| *f).fold(0.0, f32::max)
    }

    /// The camera rests, and detail gives way for want of pages: under `ROOMY` it would come back by itself, and nothing else is as full.
    pub fn is_short_of_pages(&self) -> bool {
        let s = &self.stats;
        let gives_way = s.quality.min(s.models) < SHORT;
        gives_way && self.rests() && s.full[0] > ROOMY && s.full[0] >= self.fullest(6).max(s.full[6])
    }

    /// When the textures don't fit, they alone get less sharp, slowly. Half as far out they need up
    /// to a quarter of the tiles. So it is known how many more they can need at most when they get sharper again, and they do
    /// as soon as those fit: else whoever comes from a place with too many of them would never see them sharp in this one.
    fn slide_blur(&mut self) {
        let full = self.stats.full[TILES];
        let waited = (self.now - self.blur_at) as f32;
        let too_full = full > TILES_FULL;
        let halvings = |share: f32| 0.5 * (full.max(0.01) / share).log2();
        // Each step looks at everything again, so the last bit of room isn't worth one.
        let back = if self.blur > 0.0 && !too_full { halvings(SHARPENS_TO) } else { 0.0 };
        if (self.blur > 0.0 || self.tight || too_full) && self.rests() {
            // While much changes it only waits.
            if self.unheard() > 64 {
                return;
            }
            let Some((least, tight)) = self.least_blur().filter(|&l| l != (self.blur, self.tight)) else { return };
            (self.blur, self.blur_at, self.stats.sharp, self.tight) = (least, self.now, (-least).exp2(), tight);
            self.stats.sharp_min = self.stats.sharp_min.min(self.stats.sharp);
            self.wake(false, true);
            return;
        }
        if std::mem::take(&mut self.counting.goes_on) {
            // Nothing came of it, so the next rest begins anew.
            self.counted.1 = [u32::MAX; 3];
        }
        if waited < if self.settling { 0.1 } else { 0.5 } || self.unheard() > 64 || !(too_full || back < -0.01) {
            return;
        }
        if too_full && !self.tight {
            (self.tight, self.blur_at) = (true, self.now);
            self.wake(false, true);
            return;
        }
        let step = if too_full { halvings(POOLS_GOAL) } else { back };
        let most = if self.settling { 1.0 } else if full > POOL_BRIM[1] { HURRIES * waited } else { self.cfg.coarser_per_s * waited };
        let was = self.blur;
        if too_full && std::mem::take(&mut self.gave_back) {
            self.burst = Some((was, self.cam));
        }
        self.burst = self.burst.filter(|b| len(self.cam.rel(&b.1)) < AGAIN_M);
        // Two steps short of where it burst.
        let least = self.burst.map_or(0.0, |b| b.0 + 0.04);
        self.blur = if too_full { was + step.min(most) } else { (was + step.max(-most)).max(least.min(was)) }.clamp(0.0, COARSEST);
        self.blur_at = self.now;
        // Where even the least sharp textures don't fit, nothing changes any more. To wake everything all the same would
        // never let whoever stands there come to rest.
        if self.blur == was {
            return;
        }
        self.gave_back = self.blur < was;
        self.stats.sharp = (-self.blur).exp2();
        self.stats.sharp_min = self.stats.sharp_min.min(self.stats.sharp);
        self.wake(false, true);
    }

    /// How little textures have to give up for all tiles to fit that this place wants: 0 wherever they fit as sharp as asked for. And
    /// whether it is `tight`, so that what is only spare has to go: it does before anything else. It is the same whichever way one came. Only
    /// for whoever rests, and nothing if what is needed is what it was at the last count. It counts a little in each frame, so
    /// nothing comes until it is through.
    fn least_blur(&mut self) -> Option<(f32, bool)> {
        // Taken out and put back, so its set keeps its room and no frame has to ask for some.
        let mut c = std::mem::take(&mut self.counting);
        if !c.goes_on {
            let now = [self.tiles.needed, self.down.to_bits(), self.cfg.tile_limit];
            if self.now - self.counted.0 < COUNTS_S || self.counted.1 == now {
                self.counting = c;
                return None;
            }
            self.counted = (self.now, now);
            c = Counting { goes_on: true, not: 0, does: COARSEST as u32 * BLURS, step: 0, tight: false, count: c.count.anew() };
        }
        let found = self.count_a_step(&mut c);
        c.goes_on = found.is_none();
        self.counting = c;
        found
    }

    fn count_a_step(&self, c: &mut Counting) -> Option<(f32, bool)> {
        let blur = |step: u32| step as f32 / BLURS as f32;
        let room = (TILES_FULL * self.cfg.tile_limit as f32) as u32;
        // What is held already is let go a little later than it comes. So what is only to come is counted as if it were held: it
        // has to fit then too, or it would come and go for ever.
        let held = blur(c.step) < self.blur || self.tight && !c.tight;
        let through = self.count_on(&mut c.count, ((-blur(c.step)).exp2(), c.tight, held), [COUNTS_NODES, room as usize]);
        let over = c.count.sum > room;
        if !through && !over {
            return None;
        }
        match (c.step, over) {
            (0, false) => return Some((0.0, c.tight)),
            (0, true) if !c.tight => c.tight = true,
            // It doesn't fit at the first and does at the last, as far as anything does.
            (0, true) => c.step = (c.not + c.does) / 2,
            (_, over) => {
                if over { c.not = c.step } else { c.does = c.step }
                if c.does - c.not <= 1 {
                    return Some((blur(c.does), true));
                }
                c.step = (c.not + c.does) / 2;
            }
        }
        c.count = std::mem::take(&mut c.count).anew();
        None
    }

    /// Pages in the pool that something needs, without the far shapes.
    fn pages_loaded(&self) -> u32 {
        let s = &self.pages.slots;
        s.taken() as u32 - self.far_shape_pages() - self.pages.spare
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
        // Spare pages keep their lists, up to seven eighths of these, and go as soon as those run short. So only the share of the needed ones
        // counts, as in `fill_pools`. Else a store with many spare ones seems full for ever, and no detail that once gave way comes back.
        let asked = self.pages.needed as f32 / (self.pages.needed + self.pages.spare).max(1) as f32;
        self.stats.full = [
            part(self.pages.needed, c.page_limit).max(blocks),
            part(self.tiles.needed, c.tile_limit),
            part(c.nodes - self.free_nodes.len() as u32, c.nodes - c.nodes / 32),
            part(c.entries - self.free_entries.len() as u32, c.entries - c.entries / 32),
            asked * part(c.kid_chunks - self.kid_lists.left() as u32, c.kid_chunks - c.kid_chunks / 32),
            asked * part(c.tex_chunks - self.tex_lists.left() as u32, c.tex_chunks - c.tex_chunks / 32),
            self.sizes.full_now,
        ];
        let pools = self.fullest(6);
        self.sizes.over_s = if pools > GIVES { self.sizes.over_s + self.dt } else { 0.0 };
        let (q, m) = (self.aims, self.stats.margin);
        if pools > 0.98 && self.winners.by_view && self.winners.behind < self.cfg.behind[1] {
            if self.now - self.sizes.changed_at > 0.1 {
                self.let_go_behind((self.winners.behind + 0.25).min(self.cfg.behind[1]));
            }
        } else if pools > 0.98 && m > MARGIN_MIN && self.now - self.sizes.changed_at > 0.25 {
            self.set_goal(q, (m * 0.8).max(MARGIN_MIN));
        }
        self.relieve();
        if self.grows_by_need() {
            self.choose();
            self.arrive.decided = self.now;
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
    use crate::shaders::OWN_LOOK;
    const NEVER: f32 = f32::INFINITY;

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

    /// Pages that nobody needs any more keep their lists, as long as there is room for those. That is no want of room: whoever comes
    /// back to where all fitted sees all of it again.
    #[test]
    fn the_lists_of_spare_pages_hold_no_detail_down() {
        let world = crate::sim::model::World::nine_kinds(1, 1, false, 650);
        let net = crate::sim::host::Net::local();
        let used = |b: &Brain| b.cfg.kid_chunks - b.kid_lists.left() as u32;
        let cfg = Config { back_px_per_s: 0.8, view_first: true, ..Config::laptop() };
        let home = WorldPos::new(0, 0, [0.0, 30.0, 0.0]);
        let mut rig = crate::sim::flight::Rig::new(cfg, net, &world, 1);
        rig.settle(home, 60.0);
        // Room for what this place needs, and half as much again.
        let few = Config { kid_chunks: used(&rig.brain) / 2 * 3, ..cfg };
        let mut rig = crate::sim::flight::Rig::new(few, net, &world, 1);
        rig.settle(home, 60.0);
        for x in [-1, 1] {
            for z in [-1, 1, 0] {
                rig.settle(WorldPos::new(x, z, [0.0, 30.0, 0.0]), 20.0);
            }
        }
        rig.settle(home, 60.0);
        let (b, full) = (&rig.brain, rig.brain.stats.full[4]);
        let held = used(b) as f32 / (b.cfg.kid_chunks - b.cfg.kid_chunks / 32) as f32;
        assert!(held > ROOMY && b.pages.spare > 0, "spare pages have to fill the lists for this: {held}, {} spare", b.pages.spare);
        assert!(full < ROOMY, "the lists count as {full} full, and {} of {} pages are spare", b.pages.spare, b.pages.spare + b.pages.needed);
        assert_eq!(b.stats.quality, 1.0, "with room for all of it");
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
            let [a, b] = detail_at(down, NEVER);
            assert!((a - land).abs() < 1.0e-3 && (b - models).abs() < 1.0e-3, "{down}: {a} {b}");
        };
        near(0.0, 1.0, 1.0);
        near(FIRST_STEP, 0.85, 1.0);
        near(2.0 * FIRST_STEP, 0.85, 0.85);
        near(FIRST_STEP + BOTH_STEPS, 0.6, 0.85);
        near(FLOOR, 0.6, 0.6);
        near(LOOK_END, 0.6, 0.6);
        near(LOOK_END + TOGETHER, 0.5, 0.5);
        near(LOOK_END + TOGETHER + 1.0, 0.25, 0.5);
        // Only one of them moves at a time, and by as much as the ladder does. Then neither, then both, then the land alone.
        for k in 0..600 {
            let [a, b] = [k, k + 1].map(|k| given_at(k as f32 / 100.0, NEVER));
            let down = (k as f32 + 0.5) / 100.0;
            let moves = if down < FLOOR { 1.0 } else if down < LOOK_END { 0.0 } else if down < LOOK_END + TOGETHER { 2.0 } else { 1.0 };
            assert!((a[0] + a[1] + 0.01 * moves - b[0] - b[1]).abs() < 0.0201 * f32::from(u8::from((down - FLOOR).abs() < 0.01 || (down - LOOK_END).abs() < 0.01 || (down - LOOK_END - TOGETHER).abs() < 0.01)) + 1.0e-5);
        }
    }

    /// Zones' own shaders draw as far as before until land and models have given their turns. Then they come nearer in
    /// one short step, never nearer than the painted look may, and stay ahead of the shapes that know no other.
    #[test]
    fn own_looks_come_nearer_before_both_give_way() {
        for reach in [300.0f32, 460.0, 900.0, 1_500.0] {
            let mut was = live_at(reach, OWN_LOOK, 0.0, NEVER, 0.0);
            for down in (0..600).map(|k| k as f32 / 100.0) {
                let (now, before) = (live_at(reach, OWN_LOOK, down, NEVER, 0.0), live_with(reach, detail_at(down, NEVER), OWN_LOOK));
                assert!(now <= was && now >= was * 0.93, "{reach} at {down}: {was} to {now}");
                assert!((PAINTED_FROM..=before).contains(&now), "{reach} at {down}: {now} of {before}");
                assert!(down > FLOOR || now == before, "{reach} at {down}: {now} and not {before}");
                was = now;
            }
        }
        // At a phone's rows all of it is used up when both begin to give.
        assert!(live_at(488.0, OWN_LOOK, LOOK_END, NEVER, 0.0) < 41.0 && live_at(488.0, OWN_LOOK, FLOOR, NEVER, 0.0) > 60.0, "{} {}", live_at(488.0, OWN_LOOK, FLOOR, NEVER, 0.0), live_at(488.0, OWN_LOOK, LOOK_END, NEVER, 0.0));
    }

    /// With `land_alone` models give again, together with the land, but only once that has given so much more.
    #[test]
    fn models_give_again_when_the_land_has_little_left() {
        for down in (0..=600).map(|k| k as f32 / 100.0) {
            let [[land, models], [as_ever, half]] = [given_at(down, 1.0), given_at(down, NEVER)];
            assert_eq!(land, as_ever, "{down}");
            let more = (land - (BOTH_STEPS + TOGETHER) - 1.0).max(0.0);
            assert!((models - half - more).abs() < 1.0e-5, "{down}: {models} and not {half} + {more}");
        }
        let [land, models] = detail_at(LOOK_END + TOGETHER + 2.0, 1.0);
        assert!((land - 0.125).abs() < 1.0e-3 && (models - 0.25).abs() < 1.0e-3, "{land} {models}");
    }

    /// On lean computers that comes sooner, and a full list takes neither to the end.
    #[test]
    fn a_full_list_leaves_a_lean_computer_the_ground() {
        let [land, copies] = detail_at(LOOK_END + LIST_GOES_ON[1], 1.0);
        assert!((0.24..0.3).contains(&land) && (0.45..0.55).contains(&copies), "{land} {copies}");
        assert_eq!(given_at(LOOK_END, 1.0), given_at(LOOK_END, NEVER));
        // All others with a store of a fixed size end where they did.
        let [land, copies] = detail_at(LOOK_END + LIST_GOES_ON[0], NEVER);
        assert!((0.3..0.45).contains(&land) && (0.45..0.55).contains(&copies), "{land} {copies}");
    }

    /// In a pool that is far too small all of it is needed: with less, a storm of jumps ends in one that never rests.
    #[test]
    fn at_the_end_both_have_given_all() {
        let [land, models] = given_at(LAST, NEVER);
        assert!(land >= 6.0 - BOTH_STEPS - 1.0e-5 && models >= BOTH_STEPS + TOGETHER.min(1.0) - 1.0e-5, "{land} {models}");
    }

    /// What `soften` lets go at some point of the ladder, `land_gives` and `models_give` find there.
    #[test]
    fn the_ladder_reads_the_same_both_ways() {
        for (alone, k) in [NEVER, 1.0, 0.5, 0.0, -0.5].into_iter().flat_map(|alone| (0..=240).map(move |k| (alone, k))) {
            let down = k as f32 / 40.0;
            let [land, models] = given_at(down, alone);
            for own in (0..400).map(|k| k as f32 / 100.0 + 0.0031) {
                assert_eq!(land > own, down > land_gives(own, alone), "land, {own} at {down}");
                if models_give(own, alone) < LAST {
                    assert_eq!(models > own, down > models_give(own, alone), "models, {own} at {down} with {alone}");
                }
            }
        }
    }

    /// Zones of over a thousand pages each.
    fn heavy() -> crate::sim::model::World {
        use crate::sim::model::{Kind, MIDDLING, World, Zone};
        let kind = Kind { near: true, ..MIDDLING[0] };
        let counts = [400, 60, 300, 50, 200, 40, 100, 20, 30, 1];
        let zones = (0..25u32).map(|c| Zone::exact(kind, crate::layout::mix(c.into()), counts, 1 + (c % 5) as u8, 650));
        let place = |c: u32| crate::meta::Placement { origin: WorldPos::new(c as i32 % 5 - 2, c as i32 / 5 - 2, [0.0; 3]), content: c };
        World { places: (0..25).map(place).collect(), zones: zones.collect(), real: Vec::new() }
    }

    fn visit(world: &crate::sim::model::World, limit: u32) -> crate::sim::flight::Rig<'_> {
        use crate::sim::host::Net;
        let cfg = Config { page_slots: 12_000, page_limit: limit, tile_slots: 6000, tile_limit: 5500, back_px_per_s: 0.8, view_first: true, ..Config::laptop() };
        let net = Net { bytes_per_s: 60.0e6, latency_s: 0.03, jitter_s: 0.01, segment: 1, ..Net::local() };
        let mut rig = crate::sim::flight::Rig::new(cfg, net, world, 1);
        rig.brain.line_brings(net.bytes_per_s as f32, 0.04);
        rig
    }

    /// One frame of standing in the middle, and the land's detail in it.
    fn stand(rig: &mut crate::sim::flight::Rig, yaw: f32, jump: bool) -> f32 {
        rig.brain.look([yaw.cos(), 0.0, yaw.sin()]);
        rig.frame(WorldPos::new(0, 0, [20.0, 30.0, 20.0]), [0.0; 3], jump, &mut |work| work());
        rig.brain.stats.quality
    }

    /// Room that comes where all is lumps shows within seconds. By pixels of error alone it took half a minute.
    #[test]
    fn lumps_are_gone_in_seconds_where_there_is_room() {
        let world = heavy();
        for limit in [900, 1200] {
            let mut rig = visit(&world, limit);
            // Not so long that it stays as it is: `FREEZES_S`.
            for f in 0..120 * 3 {
                stand(&mut rig, 0.0, f == 0);
            }
            let was = rig.brain.stats.quality;
            rig.brain.cfg.page_limit = 11_000;
            let mut at = [f32::INFINITY; 2];
            for f in 0..120 * 60 {
                let now = stand(&mut rig, 0.0, false);
                for (at, share) in at.iter_mut().zip([0.5, 0.99]) {
                    if now >= share {
                        *at = at.min(f as f32 / 120.0);
                    }
                }
            }
            println!("{limit}: {was:.3} before, 0.5 after {:.1} s, all after {:.1} s, pool {:.3}", at[0], at[1], rig.brain.stats.full[0]);
            assert!(was < 0.05 && at[0] < 10.0 && at[1] < 16.0, "{limit}: from {was}, half after {} s and all after {} s", at[0], at[1]);
            rig.check().unwrap();
        }
    }

    /// Whoever stands still for a while gets no other quality any more, and that would have woken everybody. Shared out
    /// otherwise, the same quality still means another reach for each part. Whoever has slept through it does something new
    /// when all are woken once more. Pages that come let detail look again, and that wakes everybody too: so once without them.
    #[test]
    fn nobody_sleeps_on_when_detail_is_shared_anew() {
        let world = heavy();
        // Two pools that are too small for all of it.
        for (limit, opens) in [(2_300, false), (2_550, false), (2_300, true), (2_550, true)] {
            let mut rig = visit(&world, limit);
            let rest = |rig: &mut crate::sim::flight::Rig, seconds: u32| {
                for _ in 0..seconds * 120 {
                    stand(rig, 0.0, false);
                }
                rig.check().unwrap();
                let s = &rig.brain.stats;
                assert_eq!((s.queued, s.in_flight), (0, 0), "it isn't at rest after {seconds} s");
                (s.quality, s.pages_needed, crate::check::off(&rig.brain, 0.5))
            };
            let was = rest(&mut rig, 30);
            rig.brain.gives_way(0.0);
            if opens {
                rig.brain.open_pages(limit);
            }
            let now = rest(&mut rig, 20);
            rig.brain.wake(true, true);
            let woken = rest(&mut rig, 20);
            let all = format!("{limit} pages: {was:?}, then {now:?}, and all woken {woken:?}");
            println!("LATE {opens} {all}");
            // Where detail looks again, it fills the pool to the same mark as before: as many pages, and other ones.
            let is_other = if opens { now != was } else { now.0 == was.0 && now.1 != was.1 };
            assert!(was.0 < 1.0 && is_other, "nothing is shared otherwise, so this shows nothing: {all}");
            assert_eq!(now, woken, "some sleep on: {all}");
        }
    }

    /// Only whoever stands still and lacks pages asks for more, and with enough of them nobody does.
    #[test]
    fn who_rests_with_too_few_pages_is_short_of_them() {
        let world = heavy();
        let short = |limit: u32| {
            let mut rig = visit(&world, limit);
            for _ in 0..30 * 120 {
                stand(&mut rig, 0.0, false);
            }
            let at_rest = rig.brain.is_short_of_pages();
            stand(&mut rig, 0.1, false);
            assert!(!rig.brain.is_short_of_pages(), "{limit}: it turns");
            (at_rest, rig.brain.stats.quality)
        };
        let (few, enough) = (short(2_300), short(11_000));
        assert!(few.0 && !enough.0, "{few:?} {enough:?}");
        assert!(few.1 < 0.98 && enough.1 == 1.0, "{few:?} {enough:?}");
    }

    /// What the card would tell of a picture with a wall over its right half: `Brain::showed`.
    fn past_a_wall(b: &Brain, wall: bool) -> Vec<u32> {
        let mut words = vec![0; b.cfg.page_slots as usize * 8];
        for n in b.nodes.iter().filter(|n| n.is(USED) && n.is(ON) && !n.is(FIXED)) {
            let across = (n.bx[2] + n.bx[5]) * 0.5 - b.local(n.cell)[2];
            if b.sees(n.cell, &n.bx) && !(wall && across > 0.0) {
                words[b.pages.assets[n.asset as usize].slots[0] as usize * 8] = crate::SHOWED | !n.kids_on;
            }
        }
        words
    }

    /// Behind a wall is like behind one's back: it gives way first, and what shows gets the room. Once the wall is gone all is seen at once.
    #[test]
    fn what_a_wall_hides_leaves_its_room_to_what_shows() {
        let world = heavy();
        let stands = |hides: bool, wall: bool| {
            let mut rig = visit(&world, 2_300);
            rig.brain.cfg.card_hides = hides;
            let unseen = |rig: &crate::sim::flight::Rig| {
                let b = &rig.brain;
                b.nodes.iter().filter(|n| n.is(USED) && !n.is(FIXED) && n.is(UNSEEN) && b.around_view(n.cell, &n.bx)).count()
            };
            let mut turns = 0;
            let mut was = 0;
            for f in 0..120 * 30 {
                stand(&mut rig, 0.0, f == 0);
                if f % 12 == 0 {
                    let words = past_a_wall(&rig.brain, wall);
                    rig.brain.showed(&words);
                }
                if f == 120 * 20 {
                    was = unseen(&rig);
                }
                if f > 120 * 20 {
                    turns += u32::from(unseen(&rig) != was);
                }
            }
            rig.check().unwrap();
            let (hidden, quality) = (unseen(&rig), rig.brain.stats.quality);
            // The wall goes.
            for f in 0..60 {
                stand(&mut rig, 0.0, false);
                if f % 12 == 0 {
                    let words = past_a_wall(&rig.brain, false);
                    rig.brain.showed(&words);
                }
            }
            println!("WALL {hides} {wall}: {hidden} groups in the view are hidden, detail {quality:.3}, {turns} frames with another count at rest, {} hidden once it is gone", unseen(&rig));
            (hidden, quality, unseen(&rig), turns)
        };
        let (off, open, wall) = (stands(false, true), stands(true, false), stands(true, true));
        assert_eq!(off.0, 0, "without the switch nothing is hidden");
        assert!(open.0 < wall.0 / 10 && wall.0 > 50, "hidden with nothing in the way {}, with a wall {}", open.0, wall.0);
        assert!(wall.1 > off.1 * 1.1, "detail {} with the wall's room, {} without", wall.1, off.1);
        assert!(wall.2 < wall.0 / 10, "the wall is gone, and {} stay hidden", wall.2);
    }

    /// Pages that come while somebody stands still are there for what they lack. In the page of release 56 the pool was 0.6 full after that, and
    /// detail stayed at 0.85 for good: it had stood still for longer than `FREEZES_S`.
    #[test]
    fn pages_that_come_late_bring_detail_back_at_rest() {
        let world = heavy();
        for limit in [2_300, 2_600, 2_900] {
            let mut rig = visit(&world, limit);
            for f in 0..120 * 20 {
                stand(&mut rig, 0.0, f == 0);
            }
            let was = rig.brain.stats.quality;
            rig.brain.open_pages(11_000);
            for _ in 0..120 * 30 {
                stand(&mut rig, 0.0, false);
            }
            let s = &rig.brain.stats;
            println!("LATE PAGES {limit}: detail {was:.3} before, {:.3} after, {:.2} full", s.quality, s.full[0]);
            assert!(was < SHORT, "{limit}: nothing was missing, so this shows nothing");
            assert_eq!(s.quality, 1.0, "{limit}: there is room, and detail stays at {was:.3}");
            rig.check().unwrap();
        }
    }

    /// Where the pool stays far too small, detail that comes back faster doesn't swing: it comes to rest and stays.
    #[test]
    fn lumps_stay_as_they_are_where_there_is_no_room() {
        let world = heavy();
        for limit in (600..2400).step_by(150) {
            let mut rig = visit(&world, limit);
            for f in 0..120 * 10 {
                stand(&mut rig, 0.0, f == 0);
            }
            // Twice round in 4 s, and then 40 s of rest.
            for f in 0..120 * 4 {
                stand(&mut rig, f as f32 / 120.0 * std::f32::consts::PI, false);
            }
            let (mut was, mut way, mut turns, mut last) = (rig.brain.stats.quality, 0.0, 0, 0.0);
            let down = was;
            for f in 0..120 * 40 {
                let now = stand(&mut rig, 0.0, false);
                if now != was {
                    turns += u32::from((now - was) * way < 0.0);
                    (way, last) = (now - was, f as f32 / 120.0);
                }
                was = now;
            }
            println!("{limit}: {down:.3} after the turns, then {was:.3}, {turns} times the other way, last change after {last:.1} s, pool {:.3}", rig.brain.stats.full[0]);
            assert!(was < COARSE, "{limit}: it had room, so this says nothing");
            assert!(turns <= 3 && last < 15.0, "{limit}: {turns} times the other way, and still so after {last} s");
            rig.check().unwrap();
        }
    }
}
