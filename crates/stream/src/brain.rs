//! The per-frame decisions: the frame's order of work, and the cut. Loading is in `load`.
//! See the crate notes for the rule that keeps the cut whole.

use crate::costs::Costs;
use crate::gaps::Fill;
use crate::nearest::{Nearest, Stands};
use crate::winners::Winners;
use crate::seats::{Needing, Needs, RUNGS, Seats};
use crate::meta::{BAND, ChildRef, MAX_KIDS, MAX_PAGES, MAX_PARENTS, MAX_TEX, Placement, WorldSource, ZoneInfo};
use crate::pool::{Slot, Chunks, Pool, State, Table};
use crate::pos::{Box3, V3, WorldPos, box_dist, len, top_speed, travel};
use crate::runs::{Run, Walk};
use crate::shaders::{LIVE_AT, PAINTED, ShaderInput, Shaders};
use crate::steer::Sizes;
use crate::wheel::{Due, NONE, Wheel};
use std::collections::BTreeMap;

pub const PAGE_BYTES: u32 = 16_384;
pub(crate) const TICKETS: usize = 1024;

/// Rules a test can switch off, to prove the checks notice.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Sabotage {
    #[default]
    None,
    /// Start sliding before the coarser groups have settled.
    DontWaitForParents,
    /// Ask for land by its own error alone, whatever stands on it.
    LandGoes,
    /// Let a coarser group slide back while finer ones are still drawn over it.
    DontWaitForKids,
    /// Tell only one of the coarser groups that it has been replaced.
    TellOneParent,
    /// Reuse a slot without waiting for the GPU.
    IgnoreGpu,
    /// Draw a group before its pages have been copied.
    DrawBeforeCopy,
    /// Decide only when a sweep has ended, and in flight by its own sum, whatever the pools ask for.
    WaitForSweep,
    /// Drop a ground picture's tiles while it still shows.
    CutPicturesShort,
    /// Let moving things take all of what may be sent in a frame.
    NoShareForPages,
    /// Do no more in a long frame than in a short one.
    SamePace,
    /// Draw a zone before its tables have come.
    DrawWithoutTables,
    /// Give a zone's seat away while it is still drawn.
    TakeSeatsInUse,
    /// After a turn, go on in the order of the old view.
    KeepOldOrder,
    /// Don't ask for the coarser groups that nobody sees.
    DontCallParents,
    /// After a quick turn, let things slide in as slowly as ever, one level after another.
    TurnSlowly,
    /// What several copies of a zone share is as urgent as for the first of them that asked.
    FirstUserCounts,
    /// Ask for a shape's near pages by how far its zone's own shader reaches, though the shape waits for them.
    NearLast,
    /// While less is aimed for than is shown, load only that, in view as well.
    LoadForGoal,
    /// What was let go behind the camera seems to need less than it does, so more of it seems to fit.
    MissingLooksCheap,
    /// Take it that everything that has a stand-in is there.
    TrustFulls,
    /// After a jump detail begins as high as it was, also where it can't fit.
    BeginAtFull,
    /// Near pages are asked for by a group's nearest copy alone, also where it comes on for the batches that wait for it.
    OnlyItsCopyAsks,
    /// After a jump the sky waits behind all large shapes.
    SkyWaits,
    /// Load the lamps of the zone one stands in behind all that is only finer, and let one go before they light.
    LampsWait,
    /// A sweep takes as long as it takes, however little a slow processor leaves it.
    SweepAsItComes,
    /// A page that finds no room side by side holds up all that has come after it, for good.
    WaitBehindLongOnes,
}

#[derive(Clone, Copy, Debug)]
pub struct Config {
    pub page_slots: u32,
    /// The first so many of them aren't there yet: [`Brain::open_pages`]. None is given out before.
    pub pages_closed: u32,
    /// Above this many needed pages, quality drops and the run has failed.
    pub page_limit: u32,
    pub tile_slots: u32,
    /// The last so many of them aren't there yet: [`Brain::open_tiles`].
    pub tiles_closed: u32,
    pub tile_limit: u32,
    /// Groups wanted at once, counting each copy of a zone separately.
    pub nodes: u32,
    /// Pages drawn at once, again for each copy. A group of several pages takes several.
    pub entries: u32,
    pub kid_chunks: u32,
    pub tex_chunks: u32,
    /// Bytes copied to the GPU in one frame, poses included.
    pub frame_bytes: u32,
    /// The same for pages and tiles alone while the first picture comes in, or the first after a
    /// jump: see [`Stats::seen_px`].
    pub open_bytes: u32,
    /// Pages that may be asked for and not yet copied: the download and unpack memory.
    pub ring_pages: u32,
    pub rows: f32,
    pub aspect: f32,
    pub fov_y: f32,
    pub limit_px: f32,
    /// Load out to `lead_mul` x the distance needed, plus `lead_s` seconds at top speed.
    pub lead_mul: f32,
    pub lead_s: f32,
    /// The same margin for texture tiles.
    pub tile_lead_s: f32,
    /// Metres a second. Above 0 both leads go by the speed really flown, but no less than this, and not by top speed: near
    /// the ground that is 100 m/s, also for somebody who walks. It grows at once and goes slowly, by `PACE_GOES`.
    pub least_pace: f32,
    /// A trial: no group is loaded whose error is smaller than so many metres, as if the cook had left it out. 0: all are.
    pub finest: f32,
    /// And for near pages, at the speed flown and not at top speed: they fill more of the pool than
    /// anything else at eye height.
    pub near_lead_s: f32,
    /// How far ahead along the flight path to look for shaders, which are slow to compile.
    pub ahead_s: f32,
    /// The same for pages and tiles. The margin all round nearly always covers them.
    pub page_ahead_s: f32,
    /// A late group slides in over this long.
    pub ease_s: f32,
    /// Nothing that comes late may change by more pixels a second than this, so a large change takes longer
    /// than `ease_s`, up to `late_most_s`. 0: always `ease_s`.
    pub late_px_per_s: f32,
    /// The longest slide of a group, and of a batch of copies. Finer groups wait until a group's slide is
    /// over, so a long one keeps the picture coarse. Nothing waits for a batch.
    pub late_most_s: [f32; 2],
    /// The smallest slide worth sending to the GPU. 1/32 is a twentieth of a pixel.
    pub morph_step: f32,
    pub cut_budget: u32,
    /// How much of a loss of quality far detail takes before near detail does, 0 to 1.
    pub far_first: f32,
    /// How many halvings of its distances the land gives alone, once it and models have both given one, before models
    /// give with it again. Infinite: models keep half of theirs whatever happens. It only counts in a pool that is so much
    /// too small that the land would become shapeless.
    /// Below 0: the other way round. After the ladder models give so many halvings alone, and then both together.
    pub land_alone: f32,
    /// Where textures give way, steps that are seen only within so many metres stay all the same, and so do small ones: paving and walls right
    /// before one. What is made for further off loses its sharpest step instead. 0: the sharpest go first.
    pub sharp_fine: f32,
    /// Copies that end at a distance of their own stand up to there in a store that is too full as well: see `STAYS`.
    pub copies_stay: bool,
    /// Up to so many metres off zones' own look stays in a store that is too full, and with it land and models fine enough to have it:
    /// coarser shapes know only the painted look. 0: down to `PAINTED_FROM`. A wish only: where a store has no room for it, it gives way first,
    /// down to `PAINTED_FROM`, before the distances of everything do. See `Brain::gives_look`.
    pub look_least: f32,
    /// Outside the view a copy that stays (`copies_stay`) does so up to this share of its distance, or up to all of it if it is at least so
    /// many metres across: whoever turns quickly may miss a sign far off for a moment, but no tower.
    pub turns: f32,
    pub big: f32,
    pub want_budget: u32,
    /// A try with another ceiling than [`CEILING_NS`]: what a frame of 1/120 s may take of the processor, in
    /// nanoseconds of a laptop's fast core. A longer frame may take up to twice that. It is reckoned from how much
    /// there is to do, not timed. 0: the ceiling holds.
    pub slice_ns: u32,
    /// For trials: nothing is asked for and nothing copied, and at most so many bytes copied in a frame, however long it
    /// is. 0: as many as `frame_bytes` says.
    pub hold: bool,
    pub most_copied: u32,
    /// A jump works through the whole list in its own frame, whatever that takes. Else the place before stays on it for some eight
    /// frames, in all its detail and seen from elsewhere: 5 to 9 million triangles, for which a driver takes 455 to 794 MB.
    pub jumps_at_once: bool,
    /// The most that `quality` loses and gains in a second of flight, as a share of itself.
    /// Nobody should see detail change by itself.
    pub coarser_per_s: f32,
    pub finer_per_s: f32,
    /// With room in every list detail comes back by so many pixels of error in a second, also while the
    /// camera stands still, and goes by no more unless a list is about to overflow. 0: it comes back only
    /// in flight, and never faster than `finer_per_s`.
    pub back_px_per_s: f32,
    /// What the renderer's list can hold for one view, before culling. Detail drops before
    /// any view could overflow it. The default is 128k clusters of 96 triangles.
    pub view_tris: f32,
    /// Triangles that the graphics card can afford in one view.
    pub seen_tris: f32,
    /// The graphics card's lists drop the farthest things when they are too full. So for their
    /// sake detail falls to 0.6 and no further.
    pub lists_drop: bool,
    /// Once the renderer says where the camera looks, its lists are reckoned for that view. A
    /// share of what a view sees with so many degrees more on each side has to fit as well, and
    /// a share of the worst of all directions. Turned to at once, the rest is too much for a
    /// moment, and detail slides down.
    pub turn_deg: f32,
    pub turn_share: [f32; 2],
    /// Ask again when an answer takes longer. Infinite for a loader that answers everything in the end.
    pub timeout_s: f64,
    /// Seconds of work that may wait in the line, on top of what keeps it busy. More only helps a
    /// loader that sorts what waits, by [`Ask::px`].
    pub queue_s: f32,
    /// Seats for what kinds of zone bring besides pages, by rung: see `seats.rs`. 0: all are always
    /// there.
    pub seats: [u32; RUNGS],
    /// What they may take of each table in all, as [`WorldSource::needs`] counts. 0: no limit.
    pub budgets: Needs,
    /// So many seconds of flight ahead count as near for them.
    pub seats_ahead_s: f32,
    /// The page tells what won a pixel, after each picture: [`Brain::won`]. Fine detail then loads only
    /// there. Without it, everything within its distance does.
    pub winners: bool,
    /// When the page pool is full, what lies outside the view gives way first. Needs
    /// [`Brain::arrived_with`], and [`Brain::look`] in every frame. `winners` takes its place.
    pub view_first: bool,
    /// With that: what is in the view, but behind something, counts as outside it. The page tells what showed, a few times a
    /// second: [`Brain::showed`].
    pub card_hides: bool,
    /// With `view_first`: whoever a finer group hangs from that was let go behind the camera looks again before it can come into
    /// view, or at rest. See [`crate::gaps`].
    pub fill_gaps: Fill,
    /// The least and the most halvings of its distance that it gives.
    pub behind: [f32; 2],
    /// The least it gives in flight, and until [`crate::steer::STOOD_S`] after: what nobody sees then isn't loaded so fine.
    /// Turning on the spot isn't flight. 0: no other least.
    pub behind_in_flight: f32,
    /// What moves by the clock counts as near as it ever comes, all the time. Else it goes by where it is, needs fewer pages
    /// while it is far off, and changes its shapes before somebody who only stands there.
    pub whole_round: bool,
    /// For a store that is too small even for the least detail: all distances shrink until everything fits. And where a kind doesn't fit
    /// they begin so small that it surely does, and grow only as far as that stays so. What is there first would else be anything, and
    /// the ground might not.
    pub begins_least: bool,
    /// What such a place does since the lean computers: far groups look later, and distances come back in larger steps. Always with
    /// `copies_stay`, whatever this says; the tests of small stores have it alone.
    pub feeds_fast: bool,
    pub sabotage: Sabotage,
}

impl Config {
    pub fn laptop() -> Self {
        Self {
            page_slots: 49_152,
            pages_closed: 0,
            page_limit: 41_779,
            tile_slots: 13_312,
            tiles_closed: 0,
            tile_limit: 11_315,
            nodes: 73_728,
            entries: 114_688,
            kid_chunks: 98_304,
            tex_chunks: 32_768,
            frame_bytes: 512 * 1024,
            open_bytes: 8 << 20,
            ring_pages: 2048,
            rows: 1964.0,
            aspect: 3024.0 / 1964.0,
            fov_y: 60f32.to_radians(),
            limit_px: 1.7,
            lead_mul: 1.0,
            lead_s: 1.0,
            tile_lead_s: 1.0,
            least_pace: 0.0,
            finest: 0.0,
            near_lead_s: 1.0,
            // The queue (56 groups at 11 a second) plus the last compile's own 1.6 s.
            ahead_s: 6.5,
            page_ahead_s: 0.0,
            ease_s: 0.4,
            late_px_per_s: 8.0,
            late_most_s: [0.4, 2.0],
            morph_step: 1.0 / 32.0,
            cut_budget: 12_288,
            far_first: 0.75,
            land_alone: f32::INFINITY,
            sharp_fine: 0.0,
            copies_stay: false,
            look_least: 0.0,
            turns: 0.4,
            big: 4.0,
            want_budget: 3072,
            slice_ns: 0,
            hold: false,
            most_copied: 0,
            jumps_at_once: false,
            coarser_per_s: 0.04,
            finer_per_s: 0.03,
            back_px_per_s: 0.0,
            view_tris: 12_582_912.0,
            seen_tris: 9.9e6,
            lists_drop: false,
            turn_deg: 30.0,
            turn_share: [0.6, 0.5],
            timeout_s: 4.0,
            queue_s: 0.05,
            seats: [0; RUNGS],
            budgets: [[0; 8]; RUNGS],
            seats_ahead_s: 2.0,
            winners: false,
            view_first: false,
            card_hides: false,
            fill_gaps: Fill::InTurns,
            behind: crate::winners::BEHIND,
            behind_in_flight: 0.0,
            whole_round: false,
            begins_least: false,
            feeds_fast: false,
            sabotage: Sabotage::None,
        }
    }
    /// Metres of reach for each metre of error.
    pub fn reach(&self) -> f32 {
        self.rows / (2.0 * (self.fov_y * 0.5).tan()) / self.limit_px
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct FrameInput {
    pub cam: WorldPos,
    /// Metres a second.
    pub vel: V3,
    /// Metres to the nearest surface.
    pub surface: f32,
    pub now: f64,
    /// The clock by which things move in the world, in seconds.
    pub clock: f64,
    /// The last frame (as numbered by `Brain::frame`) the GPU has finished.
    pub gpu_done: u32,
    /// Bytes of mover poses the renderer will copy this frame.
    pub pose_bytes: u32,
    /// The picture is about to change completely anyway, so nothing needs to slide.
    pub jump: bool,
}

pub const PAGE: u8 = 0;
pub const ZONE_RECORD: u8 = 1;
pub const BLOCK_RECORD: u8 = 2;
pub const SUPER_RECORD: u8 = 3;
pub const NO_SLOT: Slot = Slot::MAX;
/// In [`NearChange::near`]: the page should have a near page, but it isn't there. The painted look has to do.
pub const NEAR_LACKS: Slot = Slot::MAX - 1;

/// One thing the GPU may draw. Entries stay in place; only changed ones are listed in
/// [`Brain::changed`]. A cluster is drawn when bit `finer` of `hidden` is clear, where
/// `finer` is the number of the finer group it is the coarse form of.
#[derive(Clone, Copy, Debug, PartialEq)]
#[repr(C)]
pub struct DrawEntry {
    /// Page slot; `NO_SLOT` means skip this entry. For a zone record it is the first slot
    /// of its better far shape, or 0 if it has none.
    pub slot: Slot,
    /// 0: exactly the coarser shape. 65,535: its own.
    pub morph: u16,
    /// Which placed zone; the block's number for block records.
    pub cell: u16,
    pub hidden: u32,
    pub space: u8,
    /// The zone's own shader group. Look up the live one in `Brain::shaders.live`.
    pub shader: u8,
    pub kind: u8,
    pub far_pages: u8,
}

const _: () = assert!(size_of::<DrawEntry>() == 16);

pub(crate) const NOTHING: DrawEntry =
    DrawEntry { slot: NO_SLOT, morph: 0, cell: 0, space: 0, shader: 255, hidden: 0, kind: PAGE, far_pages: 0 };

/// [`Ask::px`] of the coarse sky that one stands under after a jump. The loaders take what is most pixels wrong first, whoever was asked
/// first, so it has more than any shape, and less than the page gives to the ground at one's feet.
pub const SKY_HERE_PX: f32 = 1.0e6;

/// Please fetch and unpack this. Answer with [`Brain::arrived`].
#[derive(Clone, Copy, Debug, Default)]
pub struct Ask {
    pub ticket: u32,
    pub tiles: bool,
    /// The near pages of group `what`. `first_page` has bit `i` set if the group's page `i`
    /// has one; answer with those, in order.
    pub near: bool,
    pub content: u32,
    /// Group number, or texture block number.
    pub what: u32,
    pub first_page: u32,
    pub pages: u8,
    /// Seconds until it is needed.
    pub due_in: f32,
    /// Pixels the picture is wrong by without it, if it is needed now and in view. Else 0.
    pub px: f32,
}

/// An [`Ask`] that is more urgent now than when it was made.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sooner {
    pub ticket: u32,
    /// As in [`Ask`], and never 0.
    pub px: f32,
}

/// Copy one 16 KiB page or tile into its slot, before drawing this frame.
#[derive(Clone, Copy, Debug, Default)]
pub struct CopyIn {
    pub ticket: u32,
    pub tiles: bool,
    pub part: u8,
    /// `NO_SLOT` for a tile of a picture that is always whole.
    pub slot: Slot,
    /// The last part: the ticket and its memory can be reused.
    pub last: bool,
}

/// Tiles that came or went this frame, for the table that shaders look tiles up in. Write
/// these before drawing the frame: slots that are gone may be filled again soon after.
#[derive(Clone, Copy, Debug)]
pub struct TileChange {
    pub content: u32,
    /// Tiles `first .. first + count` of that zone's file.
    pub first: u32,
    pub count: u8,
    pub loaded: bool,
    /// Where each one is, if `loaded`.
    pub slots: [Slot; MAX_PAGES],
}

/// How far things are seen when not everything fits. Something seen within `r` metres at full
/// quality is now seen within `r * all * 2^-min(far, log2(max(r / start, 1)) / 2)`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Softness {
    pub all: f32,
    pub far: f32,
    pub start: f32,
}

/// The share of its reach that everything keeps, and how many more halvings far detail may
/// lose: for the land, and for models.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Soft {
    pub land: [f32; 2],
    pub models: [f32; 2],
}

impl Soft {
    pub const NONE: Soft = Soft { land: [1.0, 0.0], models: [1.0, 0.0] };
}

/// A geometry page got its near page, or lost it. Write these before drawing the frame, in
/// order: a slot can be in the list twice.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(C)]
pub struct NearChange {
    /// The slot of the geometry page.
    pub slot: Slot,
    /// The slot of its near page, [`NEAR_LACKS`], or `NO_SLOT` if it has none in its file.
    pub near: Slot,
    /// Its things keep their zone's own look from afar: [`Brain::keeps_look`].
    pub far: bool,
}

pub(crate) const NO_CAP: f32 = 1.0e30;
/// In place of `NO_CAP` for a batch of large copies that end by themselves, with `Config::copies_stay`: nothing coarser stands for them, so they
/// are there as far as the author said, whatever the detail and however few rows the picture has. Only their shapes give way. See
/// [`Brain::stays`].
pub(crate) const STAYS: f32 = f32::INFINITY;
/// The same for the coarsest form of a model, which like every part of a model has less of a cap than `NO_CAP`.
pub(crate) const COARSEST: f32 = f32::NEG_INFINITY;
/// The two for copies smaller than `Config::big`: outside the view they stay only up to `Config::turns` of their distance.
pub(crate) const STAYS_SMALL: f32 = 2.0e30;
pub(crate) const COARSEST_SMALL: f32 = -2.0e30;
/// Is it a cap of those four?
#[inline]
pub(crate) fn keeps_all(cap: f32) -> bool {
    cap > NO_CAP || cap < 0.0
}
pub(crate) const ON: u8 = 1;
pub(crate) const EASING: u8 = 2;
/// Part of the always-loaded world.
pub(crate) const FIXED: u8 = 4;
/// Was needed before its pages were there.
pub(crate) const WAITED: u8 = 8;
pub(crate) const USED: u8 = 16;
/// Hangs on models, or on its kind's tables: see `seats.rs`.
pub(crate) const COPIES: u8 = 32;
pub(crate) const FINE: u8 = 64;
/// Hidden or behind the camera: loaded and drawn no further out than the ladder needs. See
/// `winners.rs`.
pub(crate) const UNSEEN: u8 = 128;
/// Bits of a link to a coarser group that name the bit there.
pub(crate) const MAX_PARENTS_BITS: u32 = 5;
/// Marks a tile's asset: `load::TILE`.
pub(crate) const TILE_MARK: u32 = crate::load::TILE;

/// A group of pages that is needed: see `Brain::spread`.
#[derive(Clone, Copy, Debug, Default)]
pub struct Spread {
    /// Metres to the nearest place that needs it.
    pub away: f32,
    /// Metres that it is wrong by.
    pub error: f32,
    pub pages: u32,
    pub triangles: u32,
    /// In view from any of those places. Drawn at any of them: finer ones don't replace all of it. Part of a model.
    pub seen: bool,
    pub drawn: bool,
    pub model: bool,
}

/// One group of pages in one placed zone, wanted now.
#[derive(Clone, Copy)]
pub(crate) struct Node {
    pub bx: Box3,
    /// Metres within which it is drawn.
    pub reach: f32,
    /// For a part of a model: the reach of the land it hangs on, which it must stay within.
    /// Models keep their detail longer than the land. `NO_CAP` for the land itself.
    pub cap: f32,
    /// The share it gets of the distance its zone is held to for want of seats.
    pub tight: f32,
    /// 0: coarser shape. 1: its own.
    pub w: f32,
    pub cell: u32,
    pub group: u32,
    pub asset: u32,
    /// Finer groups that have a node, and those that are on. Bits match the record's order.
    pub kids: u32,
    pub kids_on: u32,
    pub entry: u32,
    pub same_next: u32,
    pub same_prev: u32,
    pub ease_at: u32,
    pub eased: f64,
    /// Triangles drawn now, less what finer groups replace.
    pub net: f32,
    pub coarse: f32,
    /// Coarser groups: node number times 32, plus this node's bit there.
    pub parents: [u32; MAX_PARENTS],
    pub tris: u16,
    pub flags: u8,
    pub tier: u8,
    pub need: u8,
    pub linked: u8,
    pub space: u8,
    pub shader: u8,
    pub pages: u8,
    /// Places copies that leave one by one with distance. Nothing coarser stands for those, even if it hangs
    /// from a model: that is only so that it waits for the model's pages.
    pub thins: bool,
    /// Which blocks of its list it holds, near pages among them.
    pub tex_on: Marks,
    /// Something carries it, or what it places: `Stands::wakes`.
    pub wakes: bool,
    /// Finer groups that the card named, in the epoch `epoch` and in the one before.
    pub won: u32,
    pub was: u32,
    pub epoch: u32,
    /// The last epochs in which a cluster of its own won a pixel, and in which a finer group needed it.
    pub looked: u32,
    pub called: u32,
    /// The last epoch in which it wasn't in the view.
    pub away: u32,
    /// The frame it came on.
    pub on_at: u32,
}

/// One mark for each block that a group's list may name: as many as [`MAX_TEX`] says, whatever that is. In a word of 64 bits the
/// 65th block would take the first one's mark. What comes last in the list, the near pages, would then count as held as
/// soon as the first is, and nobody would ever ask for them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Marks([u64; MAX_TEX.div_ceil(64)]);

// The lists' lengths are bytes.
const _: () = assert!(MAX_TEX <= u8::MAX as usize);

impl Marks {
    pub const NONE: Self = Self([0; MAX_TEX.div_ceil(64)]);
    #[inline]
    pub fn has(&self, i: usize) -> bool {
        self.0[i / 64] >> (i % 64) & 1 == 1
    }
    #[inline]
    pub fn set(&mut self, i: usize, on: bool) {
        let bit = 1 << (i % 64);
        if on { self.0[i / 64] |= bit } else { self.0[i / 64] &= !bit }
    }
    pub fn count(&self) -> u32 {
        self.0.iter().map(|w| w.count_ones()).sum()
    }
}

impl Node {
    pub const EMPTY: Node = Node {
        bx: [0.0; 6],
        reach: 0.0,
        cap: NO_CAP,
        tight: 1.0,
        w: 0.0,
        cell: 0,
        group: 0,
        asset: NONE,
        kids: 0,
        kids_on: 0,
        entry: NONE,
        same_next: NONE,
        same_prev: NONE,
        ease_at: NONE,
        eased: 0.0,
        net: 0.0,
        coarse: 0.0,
        parents: [NONE; MAX_PARENTS],
        tris: 0,
        flags: 0,
        tier: 0,
        need: 0,
        linked: 0,
        space: 0,
        shader: 255,
        pages: 0,
        thins: false,
        tex_on: Marks::NONE,
        wakes: false,
        won: 0,
        was: 0,
        epoch: 0,
        looked: 0,
        away: 0,
        called: 0,
        on_at: 0,
    };
    #[inline]
    pub fn is(&self, flag: u8) -> bool {
        self.flags & flag != 0
    }
    /// What it hangs on besides its pages.
    #[inline]
    pub fn needing(&self) -> Needing {
        if self.is(COPIES) { Needing::Models } else if self.is(FINE) { Needing::Tables } else { Needing::File }
    }
    pub fn parents(&self) -> &[u32] {
        &self.parents[..usize::from(self.linked)]
    }
}

#[derive(Clone, Copy, Default)]
pub(crate) struct Ticket {
    pub asset: u32,
    pub serial: u32,
    pub open: bool,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Stats {
    pub pages_needed: u32,
    pub pages_spare: u32,
    pub tiles_needed: u32,
    pub tiles_spare: u32,
    pub nodes: u32,
    pub entries: u32,
    /// So many of those in flight that won't come, by all that is known: see `Brain::is_lost`.
    pub lost_pages: u32,
    /// The same of those in the queue, one for each thing.
    pub lost_queued: u32,
    /// So many textures in the queue that find no room, though nothing is on its way that could change it and none can
    /// get any less sharp. What isn't there is shown less sharp for as long as somebody stands here.
    pub no_room: u32,
    pub easing: u32,
    pub queued: u32,
    pub in_flight: u32,
    /// So many pages may be asked for and not yet there: see `Line`.
    pub under_way_most: u32,
    /// Batches of copies in view that took over from their joined shapes, or gave way to them, with no slide:
    /// by more than a quarter of a pixel in one frame, and not because the camera jumped. Since the start.
    pub parted_at_once: u32,
    /// Zone and group of the last few of them.
    pub parted_last: [[u32; 2]; 4],
    pub cut_checks: u32,
    /// What this frame did: groups checked for drawing and for loading, looked at for being in view, and
    /// steps of the count of what everything needs, and finer groups and textures looked at.
    pub work: [u32; 5],
    pub want_checks: u32,
    pub cut_left: u32,
    pub want_left: u32,
    pub copied_bytes: u32,
    /// Changed entries, each sent as 4 bytes of position and 16 of entry.
    pub entry_bytes: u32,
    /// Triangles before culling, in the worst view direction, as if every cluster were full:
    /// divide by 96 for clusters.
    pub view_tris: f32,
    /// 1, or less while loading less far ahead to save room.
    pub margin: f32,
    /// 1, or less while the last resort is in use.
    pub quality: f32,
    /// The same for copies of models.
    pub models: f32,
    /// What the last sweep found to fit. `quality` slides there, loading is there already.
    pub goal: f32,
    // Totals since the last `forget_history`.
    /// Pages copied after the moment they could first have been needed. Not all of them were.
    pub overdue_pages: u32,
    /// Groups that came on late because their pages weren't there.
    pub late_pages: u32,
    /// Groups that came on late only because a coarser one was late or work was put off.
    pub late_after: u32,
    /// Those that had their shape in time and waited for their near pages alone.
    pub late_near: u32,
    pub late_tiles: u32,
    /// The most pixels anything was wrong by when it finally came on.
    pub late_px: f32,
    /// How many of the late ones were in view.
    pub late_seen: u32,
    /// The share of their distances that textures keep their sharpness out to, and the least it was.
    pub sharp: f32,
    pub sharp_min: f32,
    /// The share of the picture that isn't as fine as it should be, because something hasn't come yet:
    /// a shape or a texture. Twice a second, roughly, by balls round the groups. Hills hide nothing, and
    /// the parts of models that are drawn in copies don't count.
    pub rough: f32,
    /// Pages in view that a zone's own shader would draw, if their near pages were there. The painted look
    /// does it until then. Counted a few times a second, and 0 at rest.
    pub near_lacks: u32,
    /// Pages in view that changed their look so far, because their near pages came or went while the
    /// zone's own shader draws them. Such a change has no slide.
    pub near_flips: u32,
    /// Halvings of their distances that things outside the view have lost, with `Config::view_first`.
    pub behind: f32,
    pub quality_frames: u32,
    pub quality_min: f32,
    /// How full each thing is, 1 being its limit: pages, tiles, nodes, draw entries, lists
    /// of finer groups, lists of textures, and the triangle list in the worst view.
    pub full: [f32; 7],
    pub margin_min: f32,
    pub asked: u32,
    pub copied_pages: u32,
    pub copied_tiles: u32,
    pub retries: u32,
    pub timeouts: u32,
    pub cancelled: u32,
    /// Seconds from asking to copying, worst and total.
    pub delay_max: f32,
    pub delay_sum: f64,
    /// Least time to spare when a page was copied.
    pub slack_min: f32,
    /// The most pixels that anything still missing leaves the picture wrong by, in view and
    /// within [`NEAR_BY`] metres: shapes, and textures. Below about 4 a player may be let in.
    pub near_px: [f32; 2],
    /// The same at any distance.
    pub seen_px: [f32; 2],
}

impl Stats {
    /// What is still to be loaded, slid or looked at. 0 while standing still. What can't be had is finished, too,
    /// though it is asked for again now and then: else a world without one zone's file would never come to rest, nor
    /// a place whose textures don't fit.
    pub fn unsettled(&self) -> u32 {
        let lost = self.lost_queued + self.lost_pages + self.no_room;
        (self.queued + self.in_flight).saturating_sub(lost) + self.easing + self.cut_left + self.want_left
    }
}

/// Nothing has come in for a while although something is waiting: see [`Brain::stalled`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Stall {
    /// This many groups and texture blocks are in memory, and none can be copied to the GPU.
    /// Its slots aren't given back (`gpu_done`), or there is no room in a frame.
    Uploads { waiting: u32, seconds: f32 },
    /// This many were asked for or are waiting to be, and no answer comes.
    Downloads { waiting: u32, seconds: f32 },
}

impl std::fmt::Display for Stall {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Uploads { waiting, seconds } => {
                write!(f, "loading stands still: {waiting} things are in memory, and none was copied to the graphics card for {seconds:.0} s")
            }
            Self::Downloads { waiting, seconds } => {
                write!(f, "loading stands still: {waiting} things are wanted, and none arrived for {seconds:.0} s")
            }
        }
    }
}

/// Seconds without progress that count as a stall, for uploads. Downloads get longer.
const STALL_S: f32 = 2.0;
/// At least this share of what a frame may send, as a divisor, is for the picture, whatever
/// moving things take.
const PICTURE_SHARE: u32 = 4;
/// How near counts for [`Stats::near_px`].
pub const NEAR_BY: f32 = 60.0;
/// The part of a slide that one small shift of quality moves, with a little to spare.
const SHIFT: f32 = 0.06;
/// What grows out of nothing takes so many metres of flight at most. In two seconds at 200 m/s one would stand
/// among trees that have only begun. The known price at that speed: the tip of a crown moves up to 251 px
/// across, by 4.9 px a frame at 120 Hz and by 16.7 at 30 Hz. Up to 50 m/s it is 2.0 and 4.9 at most.
pub(crate) const GROW_WAY: f32 = 100.0;
/// A change of so few pixels may come in one frame.
const EASY_PX: f32 = 0.25;
/// What the choice of pages may take of one frame, in nanoseconds of the machine it runs on, whatever machine that is.
/// Without it a slow one got up to four times the work of a quick one in each frame, because its frames are longer,
/// and so they stayed long. An iPhone 13 needs 4 to 6 ms for the rest of a frame's work on this thread, and 60 frames
/// a second leave 16.7 for that, this, and what other threads take of the same few cores. In flight there it draws 39
/// frames a second in place of 30 with this, and no more of the picture comes late. What is left over goes on in the
/// next frame.
pub const CEILING_NS: f32 = 3.0e6;
/// What a frame takes on a laptop's fast core however little there is to do, and what it may do at least, though a
/// machine is so slow that this takes longer than the ceiling. With 30,000 12 to 18 % of the picture stayed coarse in
/// flight on a machine 20 times slower than a laptop, with this 4 to 11 %.
const OWN_NS: f32 = 50_000.0;
const LEAST_NS: f32 = 80_000.0;
/// Whoever draws a frame in so many seconds keeps up, and has only the budgets of [`Config`].
const KEEPS_UP_S: f32 = 1.0 / 100.0;
/// So many times the ceiling while much is missing in view, or when the camera has just come to rest, but only for so many
/// seconds. Then it must have ended first.
const HURRY: f32 = 3.0;
const HURRY_S: f32 = 1.0;
/// How much is much: shares of the picture that aren't as fine as they should be, to begin and to have ended.
const MUCH_IS_MISSING: [f32; 2] = [0.15, 0.05];
/// The most that a long frame does at once, in frames of a 120th of a second.
pub(crate) const MOST_PACE: f32 = 4.0;
/// What each step takes, in nanoseconds: measured over a tour of the online world with many quick turns,
/// on a busy laptop. For [`Config::slice_ns`].
const LOOK_NS: u32 = 45;
const CUT_NS: u32 = 50;
const CHANGED_NS: u32 = 110;
const SLIDE_NS: u32 = CUT_NS + 2 * CHANGED_NS;
const WANT_NS: u32 = 150;
const KID_NS: u32 = 35;
const COUNT_NS: u32 = 40;
const QUEUED_NS: u32 = 15;
/// Of a frame's work, in percent, what each part gets when all have more than enough to do.
const LOOK_PART: u32 = 20;
const CUTS_PART: u32 = 35;
const WANTS_PART: u32 = 30;
const SWEEP_PART: u32 = 15;
/// Near pages are held so many metres further out also at rest, or a sudden start would find shapes that are here
/// and near pages that aren't.
pub(crate) const NEAR_SPARE: f32 = 12.0;
/// Metres a second by which the lead of near pages shrinks when the camera slows down.
const LEAD_GOES: f32 = 20.0;
/// So many metres a second less in a second, at most, may `Config::least_pace` count with.
const PACE_GOES: f32 = 50.0;
/// A slide is looked at once in so many frames at least.
const SLIDE_EVERY: u32 = 6;

pub struct Brain {
    pub cfg: Config,
    pub frame: u32,
    pub stats: Stats,
    pub shaders: Shaders,
    pub(crate) places: Vec<Placement>,
    /// The top group of a closed kind has no pages here, so that nobody asks for it.
    pub(crate) zones: Vec<ZoneInfo>,
    /// By kind: how many pages its top group has once it is open, or 0 if it is.
    pub(crate) closed: Vec<u8>,
    pub(crate) nodes: Vec<Node>,
    /// Same IDs as USED, for ascending scans without touching every Node.
    pub(crate) occupied: Vec<u64>,
    /// Many placements use the same model reach. Cache the exact power
    /// by its input bits, independent of the eye, quality and residency.
    /// Like Nearest, this uses Cell for writes through &self. Brain is
    /// therefore !Sync and belongs to one worker at a time.
    near_power: Vec<std::cell::Cell<(u32, f32)>>,
    pub(crate) free_nodes: Vec<u32>,
    pub(crate) by_key: Table,
    pub(crate) pages: Pool,
    pub(crate) tiles: Pool,
    pub(crate) kid_lists: Chunks<ChildRef>,
    pub(crate) tex_lists: Chunks<Run>,
    /// Room for the runs of one record.
    pub(crate) runs: Vec<Run>,
    /// For each kind of zone, what reads each of its tiles: see `Brain::read_only`. Empty: all of them are read.
    pub(crate) reads: Vec<Vec<u8>>,
    /// What each zone file costs to draw. Empty for one that nobody told about.
    pub(crate) costs: Vec<Costs>,
    /// Those of kinds that have left their seat, for whoever gave them: see [`Brain::take_costs`].
    pub(crate) costs_left: Vec<Option<Costs>>,
    /// The placed zones that have things with such a stand-in, and [`Brain::whole_to`]: see `fulls.rs`.
    pub(crate) fulls_in: Vec<u32>,
    /// For each kind and each of its groups, how many metres the largest copy is across that stays there: `Costs::staying`. For the coarsest
    /// form of a model it is that of all batches that hang from it, once its record has come, and `NONE_STAY` if none of them stays.
    pub staying: Vec<Vec<f32>>,
    pub room: crate::share::Room,
    /// Steps of land that things stand on which are there whatever the detail.
    pub(crate) carried: crate::carries::Carried,
    /// For each kind how many metres the largest copy of each of its models is across.
    pub(crate) model_across: Vec<Vec<f32>>,
    pub(crate) whole_to: f32,
    pub(crate) stands: Vec<Stands>,
    pub(crate) nearest: Nearest,
    /// [`FrameInput::clock`], and its whole seconds.
    pub(crate) clock: f64,
    pub(crate) beat: u32,
    pub(crate) seats: Seats,
    pub(crate) entries: Vec<DrawEntry>,
    pub(crate) entry_next: Vec<u32>,
    pub(crate) free_entries: Vec<u32>,
    changed: Vec<u32>,
    changed_in: Vec<u32>,
    pub(crate) winners: Winners,
    /// Nodes that a shift of quality has still to reach, from this one on. They come after all
    /// that flying itself wakes.
    pub(crate) shifted: u32,
    /// Waiting to be asked for, and waiting to be copied. The top bit marks tiles.
    pub(crate) queued: Vec<u32>,
    pub(crate) held: Vec<u32>,
    pub(crate) rescore: usize,
    pub(crate) missing: [[f32; 2]; 2],
    pub(crate) line: crate::load::Line,
    pub(crate) tickets: Vec<Ticket>,
    pub(crate) free_tickets: Vec<u32>,
    pub(crate) timeout_at: usize,
    pub(crate) ring_used: u32,
    pub(crate) easing: Vec<u32>,
    /// The last of them that was looked at.
    ease_at: usize,
    /// How far off zones' own shaders draw now, how far off near pages are loaded for them, and the
    /// metres of flight on top of that.
    pub(crate) live: [f32; 2],
    pub(crate) live_lead: f32,
    /// One flies so fast that textures come with their whole lead even where room is `tight`: `load::FAST`.
    pub(crate) flies_fast: bool,
    /// So much of their lead they have there at this speed: `load::TIGHT_LEAD`.
    pub(crate) tight_lead: f32,
    /// `live[1]` when sleepers last heard of it.
    pub(crate) live_told: f32,
    /// Finer groups and textures that this frame looked at.
    pub(crate) kids_looked: u32,
    pub(crate) cut_wheel: Wheel,
    pub(crate) want_wheel: Wheel,
    pub(crate) cut_due: Due,
    pub(crate) want_due: Due,
    /// The same for what is far off, once `want_due` is empty: `Brain::look_later`.
    pub(crate) far_due: Due,
    /// Nodes 0 to `supers` are the 9 x 9 blocks, then come the 3 x 3 `blocks`.
    pub(crate) supers: u32,
    pub(crate) blocks: u32,
    /// Block nodes of each 9 x 9 block, and placed zones of each 3 x 3 block, by bit.
    pub(crate) super_blocks: Vec<Vec<u32>>,
    pub(crate) members: Vec<Vec<u32>>,
    /// By zone: its block.
    pub(crate) block_of: Vec<u32>,
    far_slot: Vec<Slot>,
    fixed_pages: u32,
    pub(crate) sizes: Sizes,
    pub(crate) left: crate::left::Round,
    pub(crate) asks: Vec<Ask>,
    pub(crate) sooner: Vec<Sooner>,
    pub(crate) copies: Vec<CopyIn>,
    pub(crate) tile_changes: Vec<TileChange>,
    pub(crate) near_changes: Vec<NearChange>,
    /// The last frame in which there was no room to ask for some.
    pub(crate) near_refused: u32,
    pub(crate) drops: Vec<u32>,
    warnings: Vec<String>,
    // This frame.
    pub(crate) cam: WorldPos,
    pub(crate) last_cam: Option<WorldPos>,
    pub(crate) moved: f32,
    /// From the camera to where it will be in `ahead_s` and `page_ahead_s` seconds.
    pub(crate) far_path: V3,
    pub(crate) path: V3,
    surface: f32,
    closing: f32,
    pub(crate) speed: f32,
    pub(crate) vel: V3,
    pub(crate) top: f32,
    /// What the leads count with: `top`, or see `Config::least_pace`.
    pub(crate) pace: f32,
    pub(crate) now: f64,
    /// Seconds since something came in, while something is waiting.
    still_s: f32,
    pub(crate) jump: bool,
    /// For a moment after a jump nothing slides. The new place would else take a slide for
    /// each step of detail to appear.
    pub(crate) snap: bool,
    /// Seconds that are left of [`HURRY`], and whether its reason has ended since.
    hurry_s: f32,
    calmed: bool,
    /// What the last frame's work should have taken on a laptop's fast core, in nanoseconds, and how many times longer
    /// it takes here: see [`Brain::took`].
    reckoned_ns: f32,
    slowness: f32,
    snap_until: f64,
    /// Since a jump, until all is there: nobody has seen this place yet, so quality needn't slide.
    pub(crate) settling: bool,
    /// A still picture lies over this one, so a large copy disturbs nobody.
    pub(crate) unseen: bool,
    /// Seconds that the camera has neither moved nor turned.
    pub(crate) rested_s: f32,
    /// Seconds in one place, turning or not.
    pub(crate) stood_s: f32,
    /// Was the picture good enough to fly once since the last jump?
    pub(crate) landed: bool,
    /// The cell that the camera was last put into.
    pub(crate) put_in: [i32; 2],
    /// The group that `Brain::stands_near` missed last, or `NONE`.
    pub(crate) lacking: u32,
    /// Since when `Brain::stands_near` has found a floor here.
    pub(crate) floor_at: f64,
    /// Has that been so for a while?
    pub(crate) long_here: bool,
    /// The detail that it asks for near by.
    pub(crate) soft_near: Soft,
    pub(crate) arrive: crate::arrive::Arrive,
    /// Seconds since the frame before, at most a tenth.
    pub(crate) dt: f32,
    /// Where `down` really is on its way. It is put to use in steps too small to see.
    pub(crate) glide: f32,
    /// Rows of the canvas: how far detail has come towards them, and what they are.
    pub(crate) rows: [f32; 2],
    /// What the store has left of `Config::look_least`.
    pub(crate) look: f32,
    /// The card's list of triangles is short: `Brain::list_is_short`. And how many halvings of that look it has taken.
    pub(crate) list_short: (bool, f32),
    /// `Config::look_least` is another one, and nobody has heard yet.
    pub(crate) look_told: bool,
    pub(crate) follow: crate::follow::Follow,
    pub(crate) skyline: crate::skyline::Skyline,
    pub(crate) mist: crate::mist::Mist,
    pub(crate) gaps: crate::gaps::Gaps,
    /// The share of all distances that the line leaves, as put to use.
    pub(crate) line_share: f32,
    /// See [`Self::set_drawn`].
    pub(crate) drawn: f32,
    /// The line alone, for near pages: the shaders' live look goes by it, however small the picture is drawn.
    pub(crate) near_share: f32,
    /// Metres of reach for each metre of error.
    pub(crate) reach: f32,
    /// From the quality: the share of its reach that everything keeps, and how many more
    /// halvings far detail may lose.
    pub(crate) soft: Soft,
    /// The same for what loads, which is ahead of what is shown.
    pub(crate) soft_load: Soft,
    /// For what is in view: never less than what is shown.
    pub(crate) soft_seen: Soft,
    /// The coarsest of what is shown and what is aimed at.
    pub(crate) soft_least: Soft,
    /// How far down the ladder of `steer.rs` the picture is, where it should be, and where
    /// loading is. 0 is all detail.
    pub(crate) down: f32,
    pub(crate) aims: f32,
    pub(crate) loads: f32,
    /// How many halvings of their distances textures have given up, and since when.
    pub(crate) blur: f32,
    pub(crate) blur_at: f64,
    /// On the way: did the last step give sharpness back, and at which blur did that overflow, and where: see `AGAIN_M`.
    pub(crate) gave_back: bool,
    pub(crate) burst: Option<(f32, WorldPos)>,
    /// When it was last counted whether sharp textures fit, and what was needed then: see `Brain::least_blur`.
    pub(crate) counted: (f64, [u32; 3]),
    pub(crate) counting: crate::steer::Counting,
    /// Not all tiles fit, so what is only spare goes first: the sharpest skies next door, which show in mirrors alone, and half
    /// of what textures are held ahead of whoever moves.
    pub(crate) tight: bool,
}

/// What a node adds to the triangles drawn all round, over what it takes the place of.
fn added(n: &Node) -> f64 {
    if n.is(FIXED) { 0.0 } else { f64::from(f32::from(n.tris) - n.coarse) }
}

pub(crate) fn key(a: u32, b: u32) -> u64 {
    u64::from(a) << 32 | u64::from(b)
}

const NO_BOX: Box3 = [f32::MAX, f32::MAX, f32::MAX, f32::MIN, f32::MIN, f32::MIN];
/// Copies of models keep all detail that is seen within so many metres, at any quality: one leaf of the
/// tree in front can fill a good part of the picture.
pub const WHOLE_WITHIN: f32 = 15.0;
/// Further away they lose it bit by bit. For twice the reach it leaves 4/3 of the distance, so that a finer
/// step starts where the change to the coarser one has ended.
pub const NEAR_POWER: f32 = 0.415;

/// The least that is left of a copy's reach. The renderer's shader has the same.
#[inline]
pub(crate) fn whole_near(reach: f32) -> f32 {
    if reach <= WHOLE_WITHIN { reach } else { WHOLE_WITHIN * (reach / WHOLE_WITHIN).powf(NEAR_POWER) }
}

/// Metres after which a last shape that batches hang from is looked at again in any case.
const BEARS_NAP: f32 = 16.0;
/// So many steps of land above a last shape are lifted with it.
const LIFTS_DEEP: u32 = 3;
/// Metres of error that far detail starts from, seen about 500 m away.
pub(crate) const NEAR_ERROR: f32 = 0.5;
/// The loading margin never shrinks below this share.
const SNAP_S: f64 = 1.0;
pub(crate) const MARGIN_MIN: f32 = 0.4;
/// Room for a zone whose always-loaded record is up to 36 m wrong.
const BLOCK_ERROR: f32 = 48.0;
const SUPER_ERROR: f32 = 128.0;
/// Worlds of at most so many cells each way may hold rougher zones, with a warning.
const SMALL_WORLD: i32 = 9;
pub(crate) const ZONE_TRIS: f32 = 224.0;
pub(crate) const FAR_PAGE_TRIS: f32 = 700.0;
pub(crate) const BLOCK_TRIS: f32 = 448.0;

impl Brain {
    pub fn new(cfg: Config, world: &dyn WorldSource) -> Result<Self, String> {
        let places = world.placements().to_vec();
        let zones: Vec<ZoneInfo> = (0..world.contents()).map(|c| world.zone(c)).collect();
        if places.is_empty() || places.len() > 50_000 {
            return Err(format!("{} zones; 1 to 50,000 are possible", places.len()));
        }
        // Blocks of 3 x 3 and 9 x 9 cells, in a fixed order.
        let low = [0, 1].map(|k| places.iter().map(|p| p.origin.cell[k]).min().unwrap_or(0));
        let wide = |k: usize| places.iter().map(|p| p.origin.cell[k] - low[k]).max().unwrap_or(0) + 1;
        let small = wide(0).max(wide(1)) <= SMALL_WORLD;
        // A small world never shows its blocks from near, so they may take over further out.
        let most = if small { SUPER_ERROR * BAND } else { BLOCK_ERROR } * BAND;
        let mut block_error = BLOCK_ERROR;
        let mut warnings = Vec::new();
        for (c, z) in zones.iter().enumerate() {
            let t = &z.top;
            if t.pages == 0 {
                continue;
            }
            if usize::from(t.pages) > MAX_PAGES || t.parents != 1 {
                return Err(format!("zone {c}: the top group needs 1 parent and at most {MAX_PAGES} pages"));
            }
            if t.error > most {
                return Err(format!("zone {c}: the top group is {:.0} m wrong; {most:.0} m is the most in a world this size", t.error));
            }
            if t.error > BLOCK_ERROR * BAND {
                block_error = block_error.max(t.error / BAND);
                warnings.push(format!(
                    "zone {c}: its always-loaded shape is up to {:.0} m wrong and takes {} pages. A world over {SMALL_WORLD} x {SMALL_WORLD} cells would refuse it: {:.0} m is the most there",
                    t.error,
                    t.pages,
                    BLOCK_ERROR * BAND
                ));
            }
        }
        type Blocks = BTreeMap<(i32, i32), Vec<u32>>;
        let mut tree: BTreeMap<(i32, i32), Blocks> = BTreeMap::new();
        for (i, p) in places.iter().enumerate() {
            let at = |size: i32| ((p.origin.cell[1] - low[1]) / size, (p.origin.cell[0] - low[0]) / size);
            tree.entry(at(9)).or_default().entry(at(3)).or_default().push(i as u32);
        }
        let supers = tree.len() as u32;
        let blocks: u32 = tree.values().map(|m| m.len() as u32).sum();
        let fixed = (supers + blocks) as usize;
        let bounds_of = |cells: &mut dyn Iterator<Item = u32>| {
            let mut bx = NO_BOX;
            let mut origin = None;
            for c in cells {
                let p = &places[c as usize];
                let shift = p.origin.rel(&places[*origin.get_or_insert(c) as usize].origin);
                let z = &zones[p.content as usize];
                for b in [z.bounds, z.top.bounds()] {
                    for k in 0..3 {
                        bx[k] = bx[k].min(b[k] + shift[k]);
                        bx[k + 3] = bx[k + 3].max(b[k + 3] + shift[k]);
                    }
                }
            }
            (origin.unwrap_or(0), bx)
        };
        let mut nodes = vec![Node::EMPTY; fixed + cfg.nodes as usize];
        let entries_n = fixed + places.len() + cfg.entries as usize;
        let mut entries = vec![NOTHING; entries_n];
        let (mut members, mut super_blocks) = (Vec::new(), Vec::new());
        for (s, m) in tree.values().enumerate() {
            let (cell, bx) = bounds_of(&mut m.values().flatten().copied());
            let mut list = Vec::new();
            for (bit, cells) in m.values().enumerate() {
                if cells.len() > MAX_KIDS {
                    return Err("more than 32 zones in one 3 x 3 block".into());
                }
                let id = supers as usize + members.len();
                let (cell, bx) = bounds_of(&mut cells.iter().copied());
                let mut parents = [NONE; MAX_PARENTS];
                parents[0] = (s << 5 | bit) as u32;
                let reach = block_error * cfg.reach();
                nodes[id] = Node { cell, bx, reach, parents, flags: FIXED | USED, need: 1, linked: 1, tier: 10, ..Node::EMPTY };
                entries[id] = DrawEntry { cell: members.len() as u16, kind: BLOCK_RECORD, ..NOTHING };
                list.push(id as u32);
                members.push(cells.clone());
            }
            let kids = (1u32 << list.len()) - 1;
            nodes[s] = Node { cell, bx, kids, reach: SUPER_ERROR * cfg.reach(), flags: FIXED | USED, tier: 11, ..Node::EMPTY };
            entries[s] = DrawEntry { slot: 0, cell: s as u16, kind: SUPER_RECORD, ..NOTHING };
            super_blocks.push(list);
        }
        for (c, p) in places.iter().enumerate() {
            let far_pages = zones[p.content as usize].far_pages;
            entries[fixed + c] = DrawEntry { cell: c as u16, kind: ZONE_RECORD, far_pages, ..NOTHING };
        }
        // Better far shapes take their slots now and keep them.
        let mut pages = Pool::new(cfg.page_slots);
        pages.slots.close(cfg.pages_closed);
        let mut tiles = Pool::new(cfg.tile_slots);
        tiles.slots.close_last(cfg.tiles_closed);
        let mut far_slot = vec![0; zones.len()];
        for (z, at) in zones.iter().zip(&mut far_slot) {
            for k in 0..z.far_pages {
                let slot = pages.slots.take().ok_or("better far shapes alone fill the page pool")?;
                *at = if k == 0 { slot } else { *at };
                pages.needed += 1;
            }
        }
        let count = nodes.len();
        let costs = vec![Costs::default(); zones.len()];
        let seats = Seats::new(cfg.seats, cfg.budgets, (0..world.contents()).map(|c| world.needs(c)).collect());
        // A zone's tiles are all named again when its tables come.
        let tiles_named = if cfg.seats[0].max(cfg.seats[1]) > 0 { cfg.tile_slots as usize } else { 0 };
        let mut block_of = vec![0; places.len()];
        for (b, cells) in members.iter().enumerate() {
            cells.iter().for_each(|&c: &u32| block_of[c as usize] = b as u32);
        }
        let mut b = Self {
            cfg,
            frame: 0,
            stats: Stats { slack_min: f32::MAX, sharp: 1.0, sharp_min: 1.0, quality: 1.0, models: 1.0, goal: 1.0, quality_min: 1.0, margin: 1.0, margin_min: 1.0, ..Stats::default() },
            shaders: Shaders::new(places.len()),
            occupied: nodes.chunks(64).map(|word| word.iter().enumerate().fold(0, |v, (i,n)| v | (u64::from(n.is(USED)) << i))).collect(),
            nodes,
            free_nodes: (fixed as u32..count as u32).rev().collect(),
            near_power: vec![std::cell::Cell::new((0, 0.0)); 1024],
            by_key: Table::new(cfg.nodes as usize),
            fixed_pages: pages.needed,
            pages,
            tiles,
            kid_lists: Chunks::new(cfg.kid_chunks as usize),
            tex_lists: Chunks::new(cfg.tex_chunks as usize),
            runs: Vec::with_capacity(MAX_TEX),
            entry_next: vec![NONE; entries_n],
            free_entries: ((fixed + places.len()) as u32..entries_n as u32).rev().collect(),
            changed: Vec::with_capacity(entries_n),
            changed_in: vec![0; entries_n],
            winners: Winners::new(cfg.winners, cfg.view_first, entries_n),
            entries,
            queued: Vec::with_capacity((cfg.page_slots + cfg.tile_slots + 32_768) as usize),
            held: Vec::with_capacity(TICKETS),
            rescore: 0,
            missing: [[0.0; 2]; 2],
            line: crate::load::Line::default(),
            tickets: vec![Ticket::default(); TICKETS],
            free_tickets: (0..TICKETS as u32).rev().collect(),
            timeout_at: 0,
            ring_used: 0,
            easing: Vec::with_capacity(count),
            ease_at: 0,
            live: [0.0; 2],
            reads: Vec::new(),
            live_lead: 0.0,
            flies_fast: false,
            tight_lead: 1.0,
            live_told: 0.0,
            kids_looked: 0,
            cut_wheel: Wheel::new(count),
            want_wheel: Wheel::new(count),
            cut_due: Due::new(count),
            want_due: Due::new(count),
            far_due: Due::new(count),
            supers,
            blocks,
            super_blocks,
            block_of,
            members,
            far_slot,
            sizes: Sizes::new(&cfg),
            left: Default::default(),
            asks: Vec::with_capacity(TICKETS),
            sooner: Vec::with_capacity(TICKETS),
            copies: Vec::with_capacity((cfg.open_bytes.max(cfg.frame_bytes * MOST_PACE as u32) / PAGE_BYTES) as usize + MAX_PAGES),
            tile_changes: Vec::with_capacity(1024 + tiles_named),
            near_changes: Vec::with_capacity(16_384),
            near_refused: 0,
            drops: Vec::with_capacity(TICKETS * 2),
            fulls_in: Vec::with_capacity(places.len()),
            staying: vec![Vec::new(); zones.len()],
            room: Default::default(),
            carried: Default::default(),
            model_across: vec![Vec::new(); zones.len()],
            whole_to: 0.0,
            places,
            closed: vec![0; zones.len()],
            arrive: crate::arrive::Arrive::new(zones.len(), cfg.page_slots),
            zones,
            warnings,
            cam: WorldPos::default(),
            last_cam: None,
            moved: 0.0,
            far_path: [0.0; 3],
            path: [0.0; 3],
            surface: 0.0,
            closing: 0.0,
            speed: 0.0,
            vel: [0.0; 3],
            top: 100.0,
            pace: 100.0,
            now: 0.0,
            still_s: 0.0,
            jump: false,
            snap: false,
            hurry_s: 0.0,
            calmed: true,
            reckoned_ns: 0.0,
            slowness: 1.0,
            snap_until: 0.0,
            reach: cfg.reach(),
            soft: Soft::NONE,
            soft_load: Soft::NONE,
            soft_seen: Soft::NONE,
            soft_least: Soft::NONE,
            stands: vec![Stands::default(); costs.len()],
            costs_left: vec![None; costs.len()],
            nearest: Nearest::new(),
            clock: 0.0,
            beat: 0,
            costs,
            seats,
            shifted: NONE,
            down: 0.0,
            aims: 0.0,
            loads: 0.0,
            blur: 0.0,
            blur_at: 0.0,
            gave_back: false,
            burst: None,
            counted: (0.0, [0; 3]),
            counting: crate::steer::Counting::with_room(cfg.tile_slots),
            tight: false,
            rested_s: 0.0,
            stood_s: f32::MAX,
            settling: true,
            unseen: false,
            landed: false,
            put_in: [0; 2],
            lacking: NONE,
            floor_at: f64::INFINITY,
            long_here: false,
            soft_near: Soft::NONE,
            dt: 0.0,
            glide: 0.0,
            rows: [cfg.rows; 2],
            look: cfg.look_least,
            list_short: (false, 0.0),
            look_told: true,
            follow: Default::default(),
            skyline: Default::default(),
            mist: Default::default(),
            line_share: 1.0,
            drawn: 1.0,
            near_share: 1.0,
            gaps: crate::gaps::Gaps::new(count),
        };
        for n in 0..fixed as u32 {
            b.cut_due.push(n);
            b.want_due.push(n);
        }
        Ok(b)
    }

    // ---- What the host reads after `update` ----

    /// Before opening a world. The renderer has already charged the block table
    /// and its permanent pages. Count our own fixed far slots at full size.
    pub fn limit_page_blocks(&mut self, payload: u32) -> Result<(), String> {
        use crate::blocks::{Blocks, FULL};
        if self.frame != 0 || self.pages.slots.blocks.is_some() { return Err("page budget already active".into()); }
        let s = &mut self.pages.slots;
        let fixed = s.taken() as u32 * FULL;
        if payload <= fixed + MAX_PAGES as u32 * FULL { return Err("no room for a group behind fixed pages".into()); }
        s.blocks = Some(Blocks::new(s.all(), payload - fixed));
        Ok(())
    }

    /// The slots that were closed are there. From now on so many pages may be needed at once: [`Config::page_limit`]. Detail comes back as
    /// it always does where there is room.
    pub fn open_pages(&mut self, page_limit: u32) {
        match &mut self.pages.slots.blocks {
            Some(b) if b.lie.is_some() => b.open(self.cfg.pages_closed, page_limit),
            _ => {
                self.pages.slots.open();
                self.cfg.page_limit = page_limit;
            }
        }
        self.cfg.pages_closed = 0;
        self.has_more_room();
    }

    /// From now on the far parts give way so much before the near ones: [`Config::far_first`].
    pub fn gives_way(&mut self, far_first: f32) {
        if self.cfg.far_first != far_first {
            self.cfg.far_first = far_first;
            self.share_anew();
        }
    }

    /// The tiles that were closed are there, and from now on so many may be needed at once: [`Config::tile_limit`]. Whatever got
    /// less sharp for want of room gets its sharpness back as always.
    pub fn open_tiles(&mut self, tile_limit: u32) {
        self.tiles.slots.open();
        (self.cfg.tiles_closed, self.cfg.tile_limit) = (0, tile_limit);
    }

    /// The same for a card on which each page takes only its pieces, see [`crate::pieces`]: so many times 16 KiB in all,
    /// and so many of them may be needed at once. The first `closed` of them aren't there until `open_pages`; slots are only
    /// numbers here, so none of those is closed.
    pub fn place_pages(&mut self, rooms: u32, needed: u32, closed: u32) -> Result<(), String> {
        use crate::blocks::Blocks;
        if self.frame != 0 || self.pages.slots.blocks.is_some() { return Err("page budget already active".into()); }
        let s = &mut self.pages.slots;
        if s.closed() > 0 { return Err("rooms are closed here, not slots".into()); }
        let (fixed, needed) = (s.taken() as u32, needed.min(rooms.saturating_sub(closed)));
        if needed <= fixed + MAX_PAGES as u32 { return Err("no room for a group behind fixed pages".into()); }
        s.blocks = Some(Blocks::with_places(s.all(), [rooms, needed], fixed, closed));
        self.cfg.pages_closed = closed;
        self.arrive.has_room_for(rooms);
        Ok(())
    }
    /// By slot: the first piece of its page, or NONE. Empty if every slot has its own 16 KiB.
    pub fn page_places(&self) -> &[u32] {
        self.pages.slots.blocks.as_ref().and_then(|b| b.lie.as_ref()).map_or(&[], |l| &l.at)
    }
    /// How the free room lies: rooms by their longest free run of pieces, pieces free in all, and how often a page
    /// had to wait because no run was long enough.
    pub fn page_gaps(&self) -> Option<([usize; 9], u32, u32)> {
        let l = self.pages.slots.blocks.as_ref()?.lie.as_ref()?;
        Some((l.pieces.runs(), l.pieces.free_pieces(), l.waits))
    }

    /// Slots that hold a page or wait for the card.
    pub fn pages_held(&self) -> usize {
        self.pages.slots.all() - self.pages.slots.free()
    }

    /// Consume before uploading any copies of the current frame.
    pub fn released_pages(&self) -> &[Slot] {
        self.pages.slots.blocks.as_ref().map_or(&[], |b| b.released.as_slice())
    }

    /// Every entry. Copy them all once at the start, then only [`Brain::changed`].
    pub fn entries(&self) -> &[DrawEntry] {
        &self.entries
    }
    pub fn changed(&self) -> &[u32] {
        &self.changed
    }
    pub fn asks(&self) -> &[Ask] {
        &self.asks
    }
    /// What was asked for earlier and is missing in view since the camera has turned.
    pub fn sooner(&self) -> &[Sooner] {
        &self.sooner
    }
    /// What a shader needs to soften reaches just as the brain does.
    pub fn softness(&self) -> Softness {
        self.softness_from(self.soft.land)
    }
    /// The same for copies of models, which keep their detail longer.
    /// It glides a little in every frame: a copy that stands large in the picture would show each step.
    pub fn softness_of_models(&self) -> Softness {
        self.softness_from(self.soft_at(self.glide).models)
    }
    fn softness_from(&self, [all, far]: [f32; 2]) -> Softness {
        Softness { all, far, start: self.reach * NEAR_ERROR }
    }
    /// The detail of models at the present quality.
    pub fn quality_of_models(&self) -> f32 {
        self.stats.models
    }

    /// What the graphics card counts, of what the sweep says: clusters, and triangles.
    pub fn corrected(&self) -> [f32; 2] {
        self.sizes.fix
    }

    /// Tells what a zone file costs to draw. Best before the first frame.
    pub fn set_costs(&mut self, content: u32, costs: Costs) {
        self.costs[content as usize] = costs;
        self.nearest.forget();
        self.count_fulls();
    }

    /// Gives back the costs of a kind that has left its seat, or never got one after all. They are megabytes, so nobody keeps
    /// them a second time. `seated`: also those of one that sits, for whoever ends this brain.
    pub fn take_costs(&mut self, content: u32, seated: bool) -> Option<Costs> {
        let n = content as usize;
        self.costs_left[n].take().or_else(|| seated.then(|| std::mem::take(&mut self.costs[n])))
    }

    /// Before each frame: where the camera looks. Only what [`Brain::drawn`] says is judged by it.
    pub fn look(&mut self, dir: V3) {
        self.sizes.look(dir, &self.cfg, self.dt);
    }

    /// The canvas has another size: its rows of real pixels, and width over height. Before the first
    /// frame that holds at once. Later detail slides there, as slowly as it always does, and
    /// [`Config::reach`] with it. So ask for that every frame.
    pub fn set_picture(&mut self, rows: f32, aspect: f32) {
        self.rows[1] = rows.max(100.0);
        self.cfg.aspect = aspect;
    }
    /// Textures are made for one size of picture, however many rows the canvas has. A picture that is drawn smaller than its canvas
    /// reads coarser steps of them by itself, so the finer ones needn't be there. Goes with [`Self::set_picture`], which carries it out.
    pub fn set_drawn(&mut self, share: f32) {
        self.drawn = share.clamp(0.25, 1.0);
    }
    /// Is detail still on its way to where [`Self::set_picture`] wants it?
    pub fn slides(&self) -> bool {
        self.rows[0] != self.rows[1]
    }

    /// What the graphics card really had on its lists, a few frames ago. `short`: something
    /// was left out, so there would have been more.
    pub fn drawn(&mut self, clusters: f32, triangles: f32, short: bool) {
        // With a cap below a million the forecast would never hear of the card, and hold detail down for what nobody draws.
        let least = if self.is_lean() { [1.0e6, self.cfg.seen_tris * 0.2] } else { [1.0e6; 2] };
        self.sizes.compare([clusters * 96.0, triangles], least, short, self.down, self.dt, self.settling);
    }
    /// Triangles that the card would draw here with .85 of all distances, where nothing is more than two pixels off.
    pub fn wants_tris(&self) -> f32 {
        self.sizes.drawn_at(0.47) * self.cfg.seen_tris
    }
    /// Near pages that came or went this frame.
    pub fn near_changes(&self) -> &[NearChange] {
        &self.near_changes
    }
    pub fn tile_changes(&self) -> &[TileChange] {
        &self.tile_changes
    }
    pub fn copies(&self) -> &[CopyIn] {
        &self.copies
    }
    /// Tickets no longer wanted: stop the download, free the memory, don't answer.
    pub fn drops(&self) -> &[u32] {
        &self.drops
    }
    /// Pages of better far shapes, to copy before the first frame: content, first slot, count.
    pub fn far_shapes(&self) -> impl Iterator<Item = (u32, Slot, u8)> + '_ {
        self.zones.iter().enumerate().filter(|(_, z)| z.far_pages > 0).map(|(c, z)| (c as u32, self.far_slot[c], z.far_pages))
    }
    pub fn far_shape_pages(&self) -> u32 {
        self.fixed_pages
    }
    /// Where few of a zone's own shaders are made, most of its pictures are read by nobody. `reads` has a byte for each of
    /// its tiles: 0 and it isn't asked for, 2 and only shaders of the zone's own read it, no further off than they draw. So it is
    /// asked for no further off either. For groups that come from now on.
    pub fn read_only(&mut self, content: u32, reads: Vec<u8>) {
        let at = content as usize;
        if self.reads.len() <= at {
            self.reads.resize(at + 1, Vec::new());
        }
        self.reads[at] = reads;
    }
    /// Of which kind of zone the answer to this ticket is a part. Nothing for an old one.
    pub fn content_of(&self, ticket: u32) -> Option<u32> {
        let i = ticket % TICKETS as u32;
        let t = self.tickets[i as usize];
        (t.open && self.number(i) == ticket).then(|| (self.asset(t.asset).key >> 32) as u32)
    }
    /// The slots of a loaded texture block and how sharp it is, for the texture table.
    pub fn tile_block(&self, content: u32, block: u32) -> Option<(&[Slot], f32)> {
        let a = &self.tiles.assets[self.tiles.table.get(key(content, block))? as usize];
        let sharp = ((self.now - a.sharp_from) as f32 / self.cfg.ease_s).clamp(0.0, 1.0);
        (a.state == State::Live).then(|| (&a.slots[..usize::from(a.n)], if a.late { sharp } else { 1.0 }))
    }
    /// How much of a zone's ground picture shows, 0 to 1: `eased` in docs/format.md section 6.
    /// `mips` are its first tiles, from [`crate::real::RealZone::picture`]. It comes in when the
    /// first mip arrives, and fades out before the last one goes. Ask once a frame.
    pub fn picture(&self, content: u32, mips: [u32; 3]) -> f32 {
        let shows = |mip| {
            let a = &self.tiles.assets[self.tiles.table.get(key(content, mip))? as usize];
            (a.state == State::Live).then(|| a.shows(self.now, self.cfg.ease_s))
        };
        mips.into_iter().filter_map(shows).fold(0.0, f32::max)
    }
    /// Whether something lies over the picture. As long as it does, all that comes is copied as fast as after a jump, also once what is near is sharp.
    pub fn is_unseen(&mut self, is: bool) {
        self.unseen = is;
    }
    /// Has it finished with the last jump? From then on nothing changes at once any more.
    pub fn is_settled(&self) -> bool {
        !self.settling
    }
    /// Set when nothing has come in for seconds although something is waiting. It should never
    /// happen, and nobody would notice at once: the picture stays whole, only coarse. So show it.
    pub fn stalled(&self) -> Option<Stall> {
        let (held, wanted) = (self.held.len() as u32, self.queued.len() as u32 + self.stats.in_flight);
        let seconds = self.still_s;
        if held > 0 {
            (seconds > STALL_S).then_some(Stall::Uploads { waiting: held, seconds })
        } else {
            (wanted > 0 && seconds > STALL_S.max(2.0 * self.cfg.timeout_s as f32)).then_some(Stall::Downloads { waiting: wanted, seconds })
        }
    }
    pub fn forget_history(&mut self) {
        let Stats { quality, models, goal, margin, near_px, seen_px, sharp, rough, near_lacks, behind, .. } = self.stats;
        self.stats = Stats { near_px, seen_px, rough, near_lacks, behind, sharp, sharp_min: sharp, slack_min: f32::MAX, quality, models, goal, quality_min: quality, margin, margin_min: margin, ..Stats::default() };
        self.shaders.stats = Default::default();
    }
    /// What `new` let in although a full world wouldn't, in plain words for the console.
    pub fn warnings(&self) -> &[String] {
        &self.warnings
    }
    /// Main memory taken by `new`. There is never any more.
    pub fn bytes(&self) -> usize {
        self.nodes.len() * (size_of::<Node>() + 4 + 4 + 2 * (8 + 5) + 5 + crate::gaps::BYTES)
            + 3 * 512 * 8
            + self.occupied.capacity() * 8
            + self.near_power.capacity() * 8
            + (self.cfg.nodes as usize * 2).next_power_of_two() * 12
            + self.pages.bytes()
            + self.tiles.bytes()
            + self.kid_lists.bytes()
            + self.tex_lists.bytes()
            + self.entries.len() * (size_of::<DrawEntry>() + 24)
            + self.queued.capacity() * 4
            + self.places.len() * size_of::<Placement>()
            + self.zones.len() * (size_of::<ZoneInfo>() + size_of::<Costs>() + 2)
            + self.seats.bytes()
            + self.nearest.bytes()
            + crate::skyline::BYTES
            + self.places.len() * crate::mist::BYTES
    }

    // ---- The frame ----

    pub fn update(&mut self, i: &FrameInput) {
        self.frame += 1;
        self.changed.clear();
        self.asks.clear();
        self.sooner.clear();
        self.copies.clear();
        self.tile_changes.clear();
        self.near_changes.clear();
        self.drops.clear();
        self.seats.asks.clear();
        self.seats.gone.clear();
        if let Some(b) = &mut self.pages.slots.blocks { b.released.clear(); }
        self.begin(i);
        let done = if self.cfg.sabotage == Sabotage::IgnoreGpu { u32::MAX } else { i.gpu_done };
        self.pages.slots.reclaim(done);
        self.tiles.slots.reclaim(done);
        self.sit(done);
        self.go_with_the_clock(i.clock);
        // Each part leaves the later ones their share, if they have that much to do.
        let slice = self.slice();
        let sweep = slice / 100 * SWEEP_PART;
        let mut left_ns = slice.saturating_sub(self.queued.len() as u32 * QUEUED_NS);
        self.look_again(slice / 100 * LOOK_PART / LOOK_NS);
        left_ns = left_ns.saturating_sub(self.stats.work[2] * LOOK_NS);
        self.steer();
        self.share_room();
        self.look_for_land();
        self.make_room();
        let wants_ns = (slice / 100 * WANTS_PART).min((self.unheard() as u32).saturating_mul(WANT_NS));
        let cuts_ns = left_ns.saturating_sub(sweep + wants_ns).max(slice / 100 * CUTS_PART);
        // A slide goes by the clock, so it may be looked at every few frames.
        let slides = (cuts_ns / 10 * 7 / SLIDE_NS).max(self.easing.len() as u32 / SLIDE_EVERY + 1);
        for _ in 0..slides.min(self.easing.len() as u32) {
            self.ease_at = (self.ease_at + 1) % self.easing.len();
            self.cut_due.push(self.easing[self.ease_at]);
        }
        let mut cuts = 0;
        // The list of what is drawn may take three quarters of what is sent in a frame. One
        // step of the cut changes at most itself and its parents.
        let (frame_bytes, cut_budget, want_budget) = (self.paced(self.cfg.frame_bytes), self.paced(self.cfg.cut_budget), self.paced(self.cfg.want_budget));
        let least = if self.cfg.sabotage == Sabotage::NoShareForPages { 0 } else { frame_bytes / PICTURE_SHARE };
        let left = frame_bytes.saturating_sub(i.pose_bytes).max(least);
        let most = (left / 4 * 3 / 20) as usize;
        let most = most.saturating_sub(MAX_PAGES * (MAX_PARENTS + 1));
        let at_once = self.jump && self.cfg.jumps_at_once;
        while at_once || cuts < cut_budget && self.changed.len() < most && cuts * CUT_NS + self.changed.len() as u32 * CHANGED_NS < cuts_ns {
            let Some(n) = self.cut_due.pop().or_else(|| self.next_shifted()) else { break };
            self.check_cut(n);
            cuts += 1;
        }
        left_ns = left_ns.saturating_sub(cuts * CUT_NS + self.changed.len() as u32 * CHANGED_NS);
        let wants_ns = left_ns.saturating_sub(sweep).max(slice / 100 * WANTS_PART);
        let mut wants = 0;
        self.kids_looked = 0;
        let leads = self.round_leads();
        while wants < want_budget && wants * WANT_NS + self.kids_looked * KID_NS < wants_ns {
            let Some(n) = self.want_due.pop().or_else(|| self.far_due.pop()) else { break };
            self.check_want(n, leads);
            wants += 1;
        }
        self.sizes.to_hear = self.sizes.to_hear.saturating_sub(wants as usize);
        // Last, because changed entries share the budget. What comes in now is drawn next frame.
        let left = left.saturating_sub(self.changed.len() as u32 * 20);
        let left = if self.opening() { left.max(self.cfg.open_bytes) } else { left };
        let left = if self.cfg.most_copied > 0 { left.min(self.cfg.most_copied) } else { left };
        if !self.cfg.hold {
            self.copy_in(left);
        }
        if !self.copies.is_empty() || (self.held.is_empty() && self.queued.is_empty() && self.stats.in_flight == 0) {
            self.still_s = 0.0;
        }
        if !self.cfg.hold {
            self.ask();
        }
        left_ns = left_ns.saturating_sub(wants * WANT_NS + self.kids_looked * KID_NS);
        self.measure(left_ns.max(sweep) / COUNT_NS);
        let [_, _, looks, counts, _] = self.stats.work;
        self.reckoned_ns = [(self.queued.len() as u32, QUEUED_NS), (looks, LOOK_NS), (cuts, CUT_NS), (self.changed.len() as u32, CHANGED_NS), (wants, WANT_NS), (self.kids_looked, KID_NS), (counts, COUNT_NS), (self.carried.ns, 1)]
            .iter().map(|&(n, ns)| n as f32 * ns as f32).sum();
        self.shaders.update(&ShaderInput {
            frame: self.frame,
            now: self.now,
            cam: self.cam,
            path: self.far_path,
            speed: self.speed,
            top_speed: self.top,
            places: &self.places,
            zones: &self.zones,
        });
        self.judge();
        self.lift_mist();
        self.report(cuts, wants);
    }

    /// Looks so many seconds ahead from now on, pages and tiles alike: `Config::lead_s`.
    pub fn set_lead(&mut self, seconds: f32) {
        let most = (seconds - self.cfg.lead_s).abs().max((seconds - self.cfg.tile_lead_s).abs());
        if most > 0.0 {
            (self.cfg.lead_s, self.cfg.tile_lead_s) = (seconds, seconds);
            self.want_wheel.advance(f64::from(most * self.pace), &mut self.want_due);
        }
    }

    /// How long the last [`Brain::update`] took, in nanoseconds. Who never says so has a laptop's fast core.
    pub fn took(&mut self, ns: f32) {
        let times = ns / (self.reckoned_ns + OWN_NS);
        // Now and then the thread is put aside for a while, which says nothing.
        self.slowness += (times.clamp(self.slowness / 4.0, self.slowness * 4.0) - self.slowness) * 0.05;
    }

    /// How long the last [`Brain::update`] takes on a laptop's fast core, by what it did.
    pub fn reckons_ns(&self) -> f32 {
        self.reckoned_ns + OWN_NS
    }

    /// Does a place begin low, and in the way of a lean computer? All others go on as before.
    #[inline]
    pub(crate) fn is_lean(&self) -> bool {
        self.cfg.begins_least && (self.cfg.copies_stay || self.cfg.feeds_fast)
    }

    /// See [`Brain::took`].
    pub fn slowness(&self) -> f32 {
        self.slowness
    }

    /// See [`HURRY`].
    fn may_hurry(&mut self) -> bool {
        let still = self.moved < 0.001;
        let rough = self.stats.rough;
        if self.jump || self.calmed && (still || rough > MUCH_IS_MISSING[0]) {
            (self.hurry_s, self.calmed) = (HURRY_S, false);
        } else if !still && rough < MUCH_IS_MISSING[1] {
            self.calmed = true;
        }
        self.hurry_s -= self.dt;
        self.hurry_s > 0.0
    }

    /// What this frame may take, in nanoseconds of a laptop's fast core. Right after a jump nothing is there yet, and a
    /// longer frame shows less than a coarse picture.
    fn slice(&mut self) -> u32 {
        let hurry = self.may_hurry();
        if self.cfg.slice_ns == 0 {
            if self.dt < KEEPS_UP_S {
                return u32::MAX;
            }
            let all = CEILING_NS / self.slowness * if hurry { HURRY } else { 1.0 };
            return (all - OWN_NS).max(LEAST_NS) as u32;
        }
        let pace = (self.dt * 120.0).clamp(1.0, 2.0) * if self.snap { 4.0 } else { 1.0 };
        (self.cfg.slice_ns as f32 * pace) as u32
    }

    /// What a frame may do of something. A long one has further to catch up, and the limits are
    /// meant for 120 a second.
    pub(crate) fn paced(&self, n: u32) -> u32 {
        let pace = if self.cfg.sabotage == Sabotage::SamePace { 1.0 } else { (self.dt * 120.0).clamp(1.0, MOST_PACE) };
        (n as f32 * pace) as u32
    }

    /// The next node that a shift of quality has yet to reach.
    fn next_shifted(&mut self) -> Option<u32> {
        while let Some(&word) = self.occupied.get(self.shifted as usize / 64) {
            let rest = word >> (self.shifted % 64);
            if rest != 0 {
                let found = self.shifted + rest.trailing_zeros();
                self.shifted = found + 1;
                return Some(found);
            }
            self.shifted = (self.shifted | 63) + 1;
        }
        self.shifted = NONE;
        None
    }

    /// For tools: every group of pages that is needed, once.
    pub fn spread(&self) -> Vec<Spread> {
        let mut all: std::collections::HashMap<u32, Spread> = std::collections::HashMap::new();
        for id in self.supers..self.nodes.len() as u32 {
            let n = self.nodes[id as usize];
            if !n.is(USED) || n.is(FIXED) || n.pages == 0 {
                continue;
            }
            let away = box_dist(self.local(n.cell), &n.bx);
            let new = Spread { away, error: n.reach / self.reach, pages: u32::from(n.pages), triangles: u32::from(n.tris), ..Default::default() };
            let one = all.entry(n.asset).or_insert(new);
            one.away = one.away.min(away);
            one.seen |= !n.is(UNSEEN);
            one.drawn |= n.is(ON) && n.net > 0.0;
            one.model |= n.tier & crate::meta::MODEL != 0;
        }
        all.into_values().collect()
    }

    /// For tools: near pages in use, and every block of tiles in use: its zone, its first tile, how many, and what `TexRef::tiles` says.
    pub fn spread_worn(&self) -> (u32, Vec<[u32; 4]>) {
        let mut near = std::collections::HashMap::new();
        let mut tiles = std::collections::HashMap::new();
        for n in self.nodes.iter().filter(|n| n.is(USED) && n.tex_on != Marks::NONE) {
            let a = &self.pages.assets[n.asset as usize];
            let content = self.places[n.cell as usize].content;
            let mut at = Walk::from(a.tex);
            for i in 0..usize::from(a.tex_n) {
                let t = self.tex_lists.next_block(&mut at);
                if n.tex_on.has(i) {
                    if t.is_near() { near.insert((content, t.block), t.count()); } else { tiles.insert((content, t.block), t); }
                }
            }
        }
        (near.values().sum(), tiles.iter().map(|(k, t)| [k.0, k.1, t.count(), t.tiles]).collect())
    }

    fn begin(&mut self, i: &FrameInput) {
        let step = self.last_cam.map_or([0.0; 3], |l| i.cam.rel(&l));
        self.moved = len(step);
        let first = self.last_cam.is_none();
        let dt = if first { 0.0 } else { (i.now - self.now) as f32 };
        // A page that was asleep in the background hasn't waited.
        self.still_s += dt.min(0.1);
        self.dt = dt.clamp(0.0, 0.1);
        self.now = i.now;
        self.jump = i.jump || first;
        if self.jump || self.moved > crate::winners::HIDES_UP_TO * dt.max(0.001) {
            self.winners.anew_from = self.winners.epoch;
        }
        self.landed = !self.jump && (self.landed || self.fit_to_fly());
        if self.jump {
            self.put_in = i.cam.cell;
            if let Some(last) = self.last_cam.filter(|_| self.rests()) {
                self.remember_rest(last);
            }
            self.snap_until = i.now + SNAP_S;
            self.settling = true;
            // Nobody may ask in this very frame, and then a floor would seem to have been here for long.
            (self.floor_at, self.lacking) = (f64::INFINITY, NONE);
            self.begin_low(&i.cam);
            self.skyline.forget();
            // Or half a round would count as one.
            self.follow.judge_anew();
            self.mist.jumped(i.cam.cell, i.cam.m);
            self.start_coarse();
        }
        self.snap = i.now < self.snap_until;
        self.count_rest(&i.cam);
        self.cam = i.cam;
        self.remember_here();
        // How fast the nearest surface is coming, for each metre flown.
        if self.jump || self.moved > 500.0 {
            self.closing = 0.0;
        } else if self.moved > 0.01 {
            let c = ((self.surface - i.surface) / self.moved).clamp(-1.0, 1.0);
            self.closing += (c - self.closing) * 0.2;
        }
        self.last_cam = Some(i.cam);
        self.surface = i.surface;
        self.speed = len(i.vel);
        self.vel = i.vel;
        self.top = top_speed(i.surface);
        let old_pace = self.pace;
        self.pace = match self.cfg.least_pace {
            least if least > 0.0 => self.speed.max(least).max(old_pace - PACE_GOES * self.dt).min(self.top),
            _ => self.top,
        };
        let old_path = self.path;
        let share = (self.speed / self.top).min(1.0);
        let closing = self.closing.max(0.0);
        let reach = |seconds: f32| travel(i.surface, share, closing, seconds) / self.speed.max(1.0);
        let (far, near) = (reach(self.cfg.ahead_s), reach(self.cfg.page_ahead_s));
        // Swing round quickly but not at once, so a turn doesn't wake everything.
        let swing = if self.jump { 1.0 } else { (dt * 6.0).min(1.0) };
        for (path, by) in [(&mut self.far_path, far), (&mut self.path, near)] {
            for k in 0..3 {
                path[k] += (i.vel[k] * by - path[k]) * swing;
            }
        }
        let end = len(std::array::from_fn(|k| self.path[k] - old_path[k] + step[k]));
        // It grows at once with the speed, and goes slowly.
        let old_lead = self.live_lead;
        self.live_lead = (self.speed * self.cfg.near_lead_s).clamp(NEAR_SPARE, LIVE_AT).max(old_lead - LEAD_GOES * self.dt);
        // More for the textures of zones' own shaders: `Brain::tiles_wanted`.
        let grew = ((self.pace - old_pace).abs() * self.cfg.lead_s.max(self.cfg.tile_lead_s)).max(crate::load::OWN_SOONER * (self.live_lead - old_lead).abs());
        // Without that margin a sleeper has to hear at once that zones' own shaders draw further off.
        let told = std::mem::replace(&mut self.live_told, self.live[1]);
        let fast = self.speed > crate::load::FAST[usize::from(self.flies_fast)];
        self.flies_fast = fast;
        let [slow, half] = crate::load::TIGHT_LEAD;
        let old_part = std::mem::replace(&mut self.tight_lead, if fast { 1.0 } else { (self.speed / 60.0).clamp(slow, half) });
        let lead = (self.tight_lead - old_part).abs() * self.cfg.tile_lead_s * self.stats.margin * self.pace.max(old_pace);
        let grew = grew + if self.tight { lead + (self.live[1] - told).abs().min(LIVE_AT) } else { 0.0 };
        self.cut_wheel.advance(f64::from(self.moved), &mut self.cut_due);
        self.want_wheel.advance(f64::from(self.moved.max(end) + grew), &mut self.want_due);
        self.turn_gaps();
    }

    // ---- The cut ----

    #[inline]
    pub(crate) fn near_floor(&self, reach: f32) -> f32 {
        if reach <= WHOLE_WITHIN { return reach; }
        let key = reach.to_bits();
        let slot = &self.near_power[(key.wrapping_mul(0x9e37_79b9) >> 22) as usize];
        let (old, value) = slot.get();
        if old == key { return value; }
        let value = whole_near(reach);
        slot.set((key, value));
        value
    }

    /// How far something is wanted in the end, when the pools are too full for all of it.
    /// Coarse detail, which is only seen from afar, gives way first. It loses at most half a
    /// halving for each doubling of its error, so finer detail never reaches past coarser.
    #[inline]
    pub(crate) fn soften(&self, soft: &Soft, reach: f32, cap: f32) -> f32 {
        if keeps_all(cap) {
            return self.whole(reach);
        }
        let far = if cap == NO_CAP { self.by(soft.land, reach) } else { self.by(soft.models, reach).min(self.by(soft.land, cap)).max(self.near_floor(reach) * self.room.near) };
        far.max(self.look_floor(reach))
    }
    /// What `Config::look_least` leaves of a reach at least. For the first shape that has zones' own look that is `look_least`, and for
    /// coarser ones more by as much as in `whole_near`, so that each is there before the next finer one comes.
    #[inline]
    pub(crate) fn look_floor(&self, reach: f32) -> f32 {
        let first = PAINTED * self.reach;
        if self.look <= 0.0 || reach < first {
            return 0.0;
        }
        (self.look * self.near_floor(reach) / whole_near(first)).min(self.whole(reach))
    }
    /// How much nearer all distances are than for all rows of the picture, since a full store or a slow line shortens them on top of
    /// `Stats::quality`.
    pub fn shrunk(&self) -> f32 {
        self.cfg.rows / self.rows[0]
    }
    #[inline]
    fn by(&self, soft: [f32; 2], reach: f32) -> f32 {
        if soft[0] >= 1.0 && soft[1] <= 0.0 {
            return reach;
        }
        // The lower clamp makes the extra factor exactly one here.
        if reach <= self.reach * NEAR_ERROR && soft[1] >= 0.0 {
            return reach * soft[0];
        }
        let doublings = (reach / (self.reach * NEAR_ERROR)).max(1.0).log2(); // see `Softness`
        reach * soft[0] * (-(0.5 * doublings).min(soft[1])).exp2()
    }

    /// The camera, seen from a placed zone's origin.
    #[inline]
    pub(crate) fn local(&self, cell: u32) -> V3 {
        self.cam.rel(&self.places[cell as usize].origin)
    }

    /// Is this the last shape of a model, with batches that hang from it?
    fn bears(&self, n: &Node) -> bool {
        self.cfg.copies_stay && n.kids != 0 && !n.is(FIXED) && self.stands[self.places[n.cell as usize].content as usize].top_of(n.group) > 0
    }

    /// Does a last shape that batches wait for hang from this land, or from finer land on it?
    fn lifts(&self, id: u32, deep: u32) -> bool {
        let n = &self.nodes[id as usize];
        if !self.cfg.copies_stay || n.kids == 0 || n.is(FIXED) || n.is(COPIES) || n.cap < NO_CAP {
            return false;
        }
        let a = &self.pages.assets[n.asset as usize];
        let mut at = a.kids;
        (0..usize::from(a.kids_n)).any(|bit| {
            let k = self.kid_lists.step(&mut at, bit);
            let kid = if n.kids >> bit & 1 == 1 { self.by_key.get(key(n.cell, k.group)) } else { None };
            kid.is_some_and(|kid| {
                let q = &self.nodes[kid as usize];
                q.cap < 0.0 && self.bears(q) || deep > 0 && k.tier & (crate::meta::MODEL | crate::meta::COPIES) == 0 && self.lifts(kid, deep - 1)
            })
        })
    }

    fn check_cut(&mut self, id: u32) {
        let n = &self.nodes[id as usize];
        if !n.is(USED) {
            return;
        }
        let (free, held) = (self.far(&self.soft, [n.reach, self.cap_of(n)], !n.is(UNSEEN)), self.held(n));
        let reach = free.min(held);
        let at = self.local(n.cell);
        let eye = box_dist(at, &n.bx);
        let least = if n.is(FIXED) { crate::nearest::Least::BOX } else { self.nearest(at, n.cell, n.group, false) };
        let d = eye.max(least.near);
        let band = (reach * (1.0 - BAND)).max(1.0e-6);
        // Where distance alone says the slide should be. Where none of its copies can be seen it is gone, without a slide: what
        // hangs from it waits until it is whole.
        // The last shape of a model stands as long as a batch hangs from it, or that would wait for good.
        let bears = self.bears(n);
        let t = if bears { 1.0 } else if least.until < 0.0 { ((reach - d) / band).clamp(0.0, 1.0) } else { 0.0 };
        // Nor does that shape come before all the land that it hangs from is there.
        let bears = bears || t < 1.0 && self.lifts(id, LIFTS_DEEP);
        let t = if bears { 1.0 } else { t };
        // What nothing coarser stands for is there or not, and gets there slowly. How much of each copy
        // stands at which distance is the card's to say: this weight goes in steps, and each would show.
        let (t, whole) = if self.grows(n) { (f32::from(t > 0.0), reach) } else { (t, reach * BAND) };
        // What honest movement could have changed since the last look, or a small shift of quality.
        let shifted = if self.shifted == NONE { 0.0 } else { SHIFT };
        // The distance a zone is held to moves faster than the camera, and a few frames at a time.
        let moved = if held < free { 16.0 * self.moved } else { 1.5 * self.moved };
        let follow = self.cfg.morph_step * 1.5 + moved / band + shifted;
        if n.is(ON) {
            // A settled, unchanged weight has no effects in slide. Zero
            // still has to run, since it can turn the group off.
            let pinned = n.kids_on != 0 && self.cfg.sabotage != Sabotage::DontWaitForKids;
            if n.is(EASING) || n.w == 0.0 || n.w != (if pinned { 1.0 } else { t }) {
                self.slide(id, t, reach, d, follow);
            }
        } else if t > 0.0 {
            self.try_on(id, t, reach, d, follow);
        }
        let n = &self.nodes[id as usize];
        if n.is(EASING) {
            self.cut_wheel.remove(id); // looked at every frame anyway
            return;
        }
        let edge = if bears {
            BEARS_NAP // whoever lets go of it wakes it
        } else if t == 0.0 {
            (d - reach).max(least.until)
        } else if !n.is(ON) {
            reach - d // blocked; whatever blocks it wakes it
        } else if t == 1.0 {
            whole - d
        } else {
            (reach - d).min(d - reach * BAND).min(band * self.cfg.morph_step).max(0.0)
        };
        let nap = if n.is(FIXED) { f32::MAX } else { self.seats.nap(n.needing()) };
        let end = if least.until < 0.0 { -least.until } else { f32::MAX };
        self.cut_wheel.sleep(id, edge.min(end).min(nap));
    }

    fn count_late(&mut self, n: &Node, reach: f32, d: f32) {
        if self.sees(n.cell, &n.bx) {
            let px = self.change_px(n, reach, d);
            self.stats.late_px = self.stats.late_px.max(px.min(9999.0));
            self.stats.late_seen += 1;
        }
        if self.near_came_last(n) {
            self.stats.late_near += 1;
        } else if n.is(WAITED) {
            self.stats.late_pages += 1;
        } else {
            self.stats.late_after += 1;
        }
    }

    /// How many pixels a change of its shape is worth. Inside its box the nearest part could be anywhere,
    /// and half the way to its middle is a fair guess.
    pub(crate) fn change_px(&self, n: &Node, reach: f32, d: f32) -> f32 {
        let at = self.local(n.cell);
        let middle: V3 = std::array::from_fn(|k| (n.bx[k] + n.bx[k + 3]) * 0.5 - at[k]);
        self.cfg.limit_px * self.whole(reach.max(self.joined(n))) / d.max(0.5 * len(middle)).max(0.05)
    }

    /// Places copies of models, whose coarsest forms it hangs from.
    pub(crate) fn is_batch(&self, n: &Node) -> bool {
        n.is(COPIES) && !n.thins && n.cap >= NO_CAP && n.parents().iter().any(|p| self.nodes[(p >> 5) as usize].cap < NO_CAP)
    }

    /// Places copies that nothing coarser stands for. They grow out of nothing, so their error says far too
    /// little about how much a picture changes when they come late or go early.
    pub(crate) fn grows(&self, n: &Node) -> bool {
        n.is(COPIES) && n.cap >= NO_CAP && n.asset != NONE && self.pages.assets[n.asset as usize].kids_n == 0 && !self.is_batch(n)
    }

    /// After a batch came or went: did it do so with a slide? `was`: its weight before.
    fn count_parted(&mut self, id: u32, was: f32, d: f32) {
        let n = self.nodes[id as usize];
        let by = (n.w - was).abs();
        // A slide's own steps are smaller than this.
        let shows = self.grows(&n) || self.is_batch(&n) && by * self.change_px(&n, n.reach, d) > EASY_PX;
        if by <= 0.15 || self.snap || self.unnoticed(&n) || !shows || !self.sees(n.cell, &n.bx) {
            return;
        }
        let k = self.stats.parted_at_once as usize % self.stats.parted_last.len();
        self.stats.parted_last[k] = [n.cell, n.group];
        self.stats.parted_at_once += 1;
    }

    /// May a weight that isn't easing change by so much in this frame?
    fn may_step(&self, n: &Node, by: f32, follow: f32, reach: f32, d: f32) -> bool {
        if by == 0.0 {
            return true;
        }
        // With a batch its copies change by several steps at once, so nothing but the pixels counts.
        if self.cfg.late_px_per_s > 0.0 && self.is_batch(n) {
            return by.abs() * self.change_px(n, n.reach, d) <= EASY_PX;
        }
        if self.cfg.late_px_per_s > 0.0 && self.grows(n) {
            return false;
        }
        // The last case: the whole slide is under a quarter of a pixel.
        by.abs() <= follow || (by < 0.0 && reach < 0.15 * d)
    }

    /// For a batch of copies: as far as anything finer than the shapes they are joined into is wanted. Those
    /// are the coarsest forms of its models, and the copies slide from there to what their distance asks for.
    fn joined(&self, n: &Node) -> f32 {
        let mut far = 0.0f32;
        if !self.is_batch(n) {
            return far;
        }
        for p in n.parents() {
            let top = &self.nodes[(p >> 5) as usize];
            if top.cap >= NO_CAP || top.asset == NONE {
                continue;
            }
            let a = &self.pages.assets[top.asset as usize];
            let mut kid = a.kids;
            for bit in 0..usize::from(a.kids_n) {
                let k = self.kid_lists.step(&mut kid, bit);
                if k.tier & crate::meta::MODEL != 0 {
                    far = far.max(self.reach_of(n.cell, &k, top.reach, top.cap).0);
                }
            }
        }
        far
    }

    /// Is it out of the picture, so that nobody sees it change?
    fn unseen(&self, n: &Node) -> bool {
        (self.winners.by_view || self.cfg.late_px_per_s > 0.0) && !n.is(FIXED) && !self.sees(n.cell, &n.bx)
    }

    /// Is any of a box in the picture?
    pub(crate) fn sees(&self, cell: u32, bx: &Box3) -> bool {
        let at = self.local(cell);
        let c: V3 = std::array::from_fn(|k| (bx[k] + bx[k + 3]) * 0.5 - at[k]);
        self.sizes.in_view(c, 0.5 * len(std::array::from_fn(|k| bx[k + 3] - bx[k])))
    }

    /// May it change at once, because nobody could tell?
    fn unnoticed(&self, n: &Node) -> bool {
        if n.is(FIXED) || self.cfg.sabotage == Sabotage::TurnSlowly {
            return false;
        }
        let at = self.local(n.cell);
        let c: V3 = std::array::from_fn(|k| (n.bx[k] + n.bx[k + 3]) * 0.5 - at[k]);
        self.sizes.unnoticed(c, 0.5 * len(std::array::from_fn(|k| n.bx[k + 3] - n.bx[k])))
    }

    fn try_on(&mut self, id: u32, t: f32, reach: f32, d: f32, follow: f32) {
        let n = self.nodes[id as usize];
        let loaded = n.is(FIXED) || self.pages.assets[n.asset as usize].state == State::Live;
        if !loaded && self.cfg.sabotage != Sabotage::DrawBeforeCopy {
            self.nodes[id as usize].flags |= WAITED;
            return; // copying it wakes this node
        }
        let content = self.places[n.cell as usize].content;
        if !n.is(FIXED) && !self.seats.ready(content, n.needing()) && self.cfg.sabotage != Sabotage::DrawWithoutTables {
            self.nodes[id as usize].flags |= WAITED;
            return; // its tables wake it
        }
        if !self.hangs(&n) {
            return; // linking wakes it
        }
        let settled = n.parents().iter().all(|&p| {
            let p = &self.nodes[(p >> 5) as usize];
            p.is(ON) && p.w == 1.0
        });
        if !settled && self.cfg.sabotage != Sabotage::DontWaitForParents {
            if self.cfg.copies_stay && (self.bears(&n) && n.cap < 0.0 || self.lifts(id, LIFTS_DEEP)) {
                for p in n.parents().iter().map(|p| p >> 5) {
                    if self.nodes[p as usize].w < 1.0 {
                        self.cut_due.push(p);
                    }
                }
            }
            return; // a coarser group wakes it on settling
        }
        // The coarser one stays until its look is there too. In the first picture only if that has its own look:
        // there, a shape comes first.
        let near = !n.is(FIXED) && !self.snap && self.near_ref(n.asset).is_some();
        if near && Some(self.shown_at(&n)).is_some_and(|d| d <= self.live_of(n.asset, 0) && self.waits_for_near(&n, d)) && (self.landed || self.parents_live(&n)) {
            self.nodes[id as usize].flags |= WAITED;
            self.want_due.push(id);
            return; // copying them wakes this node, and asking for them does
        }
        if !n.is(FIXED) && self.sizes.no_room(self.cfg.view_tris, self.cfg.lists_drop) {
            return; // the end of the sweep wakes it
        }
        if !n.is(FIXED) && !self.give_entries(id) {
            self.cut_due.push(id);
            return;
        }
        // Nobody sees it change there.
        let outside = self.unseen(&n) || self.unnoticed(&n);
        // The shapes that copies are joined into go in this frame, so the copies have to look like them.
        let easy = self.cfg.late_px_per_s <= 0.0 || n.is(FIXED) || !self.grows(&n) && t * self.change_px(&n, n.reach, d) <= EASY_PX;
        let node = &mut self.nodes[id as usize];
        node.flags = node.flags & !WAITED | ON;
        node.net = f32::from(n.tris);
        node.on_at = self.frame;
        self.sizes.drawn_all += added(&n);
        if !n.is(FIXED) {
            self.seats.count(content, n.needing(), true);
        }
        if self.snap || outside || t <= follow && easy {
            node.w = t;
        } else {
            node.w = 0.0;
            self.start_easing(id);
            // What grows starts at its full weight, so only the distance says whether it comes late.
            let due = ((reach - d) / (reach * (1.0 - BAND)).max(1.0e-6)).min(t);
            // Right after a jump detail may change in one step, and what that asks for isn't late.
            if due > follow && !(self.settling && self.sizes.just_changed(self.now)) {
                self.count_late(&n, reach, d);
            }
        }
        self.count_parted(id, 0.0, d);
        let tell = if self.cfg.sabotage == Sabotage::TellOneParent { 1 } else { MAX_PARENTS };
        for &p in n.parents().iter().take(tell) {
            let q = &mut self.nodes[(p >> 5) as usize];
            q.kids_on |= 1 << (p & 31);
            q.net -= n.coarse / f32::from(n.linked);
            self.show(p >> 5);
        }
        self.show(id);
        self.look_at_near(&n, id, d);
        if self.nodes[id as usize].w == 1.0 {
            self.wake_kids(id);
        }
    }

    fn slide(&mut self, id: u32, t: f32, reach: f32, d: f32, follow: f32) {
        let n = self.nodes[id as usize];
        let hold = n.kids_on != 0 && self.cfg.sabotage != Sabotage::DontWaitForKids;
        let goal = if hold { 1.0 } else { t };
        let mut w = n.w;
        if n.is(EASING) {
            // What is far too coarse must not wait for a smooth change at every step on the way. For copies
            // that part from the land nothing waits.
            // After a quick turn all of it comes late, copies too. Then the steps on the way are short, and only the last
            // one takes its time.
            let late = goal > w && self.sizes.hurries() && self.cfg.sabotage != Sabotage::TurnSlowly;
            let coarse = reach / d.max(0.01);
            let hurry = if late {
                (coarse * coarse).clamp(1.0, 4.0)
            } else if self.winners.on && !(self.is_batch(&n) || self.grows(&n)) {
                coarse.clamp(1.0, 4.0)
            } else {
                1.0
            };
            let long = if self.cfg.late_px_per_s > 0.0 && !n.is(FIXED) {
                // By its true reach: what is softened is wrong by more pixels, not by fewer.
                let most = if late { self.cfg.ease_s } else { self.cfg.late_most_s[usize::from(self.is_batch(&n) || self.grows(&n))] };
                // Each step goes on from where the slide is, so another speed only changes how fast it goes.
                let most = if self.grows(&n) { most.min(GROW_WAY / self.speed.max(1.0)) } else { most };
                let px = if self.grows(&n) { f32::MAX } else { self.change_px(&n, n.reach, d) };
                (px / self.cfg.late_px_per_s).min(most).max(self.cfg.ease_s)
            } else {
                self.cfg.ease_s
            };
            let step = ((self.now - n.eased) as f32 * hurry / long).min(0.1 * hurry);
            self.nodes[id as usize].eased = self.now;
            // A slide that nobody sees is over at once, or a quick turn would show the rest of it.
            if (goal - w).abs() <= step || self.snap || self.unseen(&n) || self.unnoticed(&n) {
                w = goal;
                self.stop_easing(id);
            } else {
                w += step.copysign(goal - w);
            }
        } else if self.snap || self.unnoticed(&n) || self.may_step(&n, goal - w, follow, reach, d) {
            w = goal;
        } else {
            self.start_easing(id);
        }
        self.nodes[id as usize].w = w;
        if w == 0.0 && t == 0.0 && n.kids_on == 0 {
            self.count_parted(id, n.w, d);
            self.turn_off(id);
        } else if w != n.w {
            self.show(id);
            if w == 1.0 {
                self.wake_kids(id);
            }
            if w == 1.0 || n.w == 1.0 {
                self.look_at_near(&n, id, d);
            }
        }
    }

    fn turn_off(&mut self, id: u32) {
        self.sizes.drawn_all -= added(&self.nodes[id as usize]);
        if self.nodes[id as usize].is(EASING) {
            self.stop_easing(id);
        }
        self.nodes[id as usize].flags &= !ON;
        let n = self.nodes[id as usize];
        for &p in n.parents() {
            let q = &mut self.nodes[(p >> 5) as usize];
            if q.kids_on >> (p & 31) & 1 == 1 {
                q.kids_on &= !(1 << (p & 31));
                q.net += n.coarse / f32::from(n.linked);
            }
            self.show(p >> 5);
            self.cut_due.push(p >> 5);
        }
        self.show(id);
        self.look_at_near(&n, id, box_dist(self.local(n.cell), &n.bx));
        if !n.is(FIXED) {
            self.seats.count(self.places[n.cell as usize].content, n.needing(), false);
            let a = &mut self.pages.assets[n.asset as usize];
            a.drawn = a.drawn.max(self.frame - 1);
            let mut e = n.entry;
            while e != NONE {
                self.free_entries.push(e);
                self.winners.node_of[e as usize] = NONE;
                e = self.entry_next[e as usize];
            }
            self.nodes[id as usize].entry = NONE;
            self.want_due.push(id);
        }
    }

    /// A group came on or went, or begins to, `d` metres off. So it may need its near pages now, and those that it takes the
    /// place of may not, or the other way round.
    fn look_at_near(&mut self, n: &Node, id: u32, d: f32) {
        if n.is(FIXED) || d > self.live_of(n.asset, 1) + self.live_lead {
            return;
        }
        self.want_due.push(id);
        let q = &self.nodes[id as usize];
        let (on, whole) = (q.is(ON), q.is(ON) && q.w == 1.0);
        if on {
            self.keep_near(id);
        }
        for &p in n.parents() {
            self.want_due.push(p >> 5);
            if !whole && !self.nodes[(p >> 5) as usize].is(FIXED) {
                self.keep_near(p >> 5);
            }
        }
    }

    fn give_entries(&mut self, id: u32) -> bool {
        let n = self.nodes[id as usize];
        if self.free_entries.len() < usize::from(n.pages) {
            return false;
        }
        let mut first = NONE;
        for k in (0..usize::from(n.pages)).rev() {
            let Some(e) = self.free_entries.pop() else { return false };
            let slot = self.pages.assets[n.asset as usize].slots[k];
            self.entries[e as usize] = DrawEntry { slot, cell: n.cell as u16, space: n.space, shader: n.shader, ..NOTHING };
            self.entry_next[e as usize] = first;
            (self.winners.node_of[e as usize], self.winners.given[e as usize]) = (id, self.frame);
            first = e;
        }
        self.nodes[id as usize].entry = first;
        true
    }

    fn touch(&mut self, e: u32) {
        if std::mem::replace(&mut self.changed_in[e as usize], self.frame) != self.frame {
            self.changed.push(e);
        }
    }

    /// Writes a node's state into its entries, or into the records it governs.
    pub(crate) fn show(&mut self, id: u32) {
        let n = &self.nodes[id as usize];
        let on = n.is(ON);
        let morph = (n.w * 65_535.0).round() as u16;
        let kids_on = n.kids_on;
        if !n.is(FIXED) {
            let mut e = n.entry;
            while e != NONE {
                let x = &mut self.entries[e as usize];
                x.slot = if on { x.slot } else { NO_SLOT };
                x.morph = morph;
                x.hidden = kids_on;
                self.touch(e);
                e = self.entry_next[e as usize];
            }
        } else if id < self.supers {
            // A 9 x 9 record shows while its group is off, a 3 x 3 record while its group is
            // on and not replaced.
            self.show_record(id, !on, 0, 0);
            for bit in 0..self.super_blocks[id as usize].len() {
                self.show_record(self.super_blocks[id as usize][bit], on && kids_on >> bit & 1 == 0, 0, morph);
            }
        } else {
            let b = (id - self.supers) as usize;
            for bit in 0..self.members[b].len() {
                let c = self.members[b][bit];
                let far = self.far_slot[self.places[c as usize].content as usize];
                self.show_record(self.supers + self.blocks + c, on && kids_on >> bit & 1 == 0, far, morph);
            }
        }
    }

    fn show_record(&mut self, e: u32, seen: bool, slot: Slot, morph: u16) {
        let x = &mut self.entries[e as usize];
        let old = *x;
        if seen {
            (x.slot, x.morph) = (slot, morph);
        } else {
            x.slot = NO_SLOT;
        }
        if *x != old {
            self.touch(e);
        }
    }

    fn wake_kids(&mut self, id: u32) {
        let n = self.nodes[id as usize];
        if self.cfg.copies_stay && n.cap < 0.0 {
            self.want_due.push(id); // batches that stand already can hang from it now: hangs.rs
        }
        if id < self.supers {
            for k in 0..self.super_blocks[id as usize].len() {
                self.cut_due.push(self.super_blocks[id as usize][k]);
            }
        } else if n.is(FIXED) {
            for bit in 0..self.members[(id - self.supers) as usize].len() {
                let cell = self.members[(id - self.supers) as usize][bit];
                let top = self.zones[self.places[cell as usize].content as usize].top.group;
                if n.kids >> bit & 1 == 1 && let Some(k) = self.by_key.get(key(cell, top)) {
                    self.cut_due.push(k);
                }
            }
        } else if n.kids != 0 {
            let a = &self.pages.assets[n.asset as usize];
            let (mut at, count) = (a.kids, usize::from(a.kids_n));
            for bit in 0..count {
                let kid = self.kid_lists.step(&mut at, bit);
                if n.kids >> bit & 1 == 1 && let Some(k) = self.by_key.get(key(n.cell, kid.group)) {
                    self.cut_due.push(k);
                }
            }
        }
    }

    fn start_easing(&mut self, id: u32) {
        let n = &mut self.nodes[id as usize];
        if !n.is(EASING) {
            n.flags |= EASING;
            n.eased = self.now;
            n.ease_at = self.easing.len() as u32;
            self.easing.push(id);
        }
    }

    fn stop_easing(&mut self, id: u32) {
        let at = self.nodes[id as usize].ease_at;
        self.nodes[id as usize].flags &= !EASING;
        self.easing.swap_remove(at as usize);
        if let Some(&moved) = self.easing.get(at as usize) {
            self.nodes[moved as usize].ease_at = at;
        }
    }

    // ---- Reports ----

    fn report(&mut self, cuts: u32, wants: u32) {
        let s = &mut self.stats;
        s.pages_needed = self.pages.needed;
        s.pages_spare = self.pages.spare;
        s.tiles_needed = self.tiles.needed;
        s.tiles_spare = self.tiles.spare;
        s.nodes = self.cfg.nodes - self.free_nodes.len() as u32;
        s.entries = (self.entries.len() - self.free_entries.len()) as u32 - self.supers - self.blocks - self.places.len() as u32;
        s.easing = self.easing.len() as u32;
        s.queued = self.queued.len() as u32;
        s.in_flight = self.ring_used;
        s.cut_checks = cuts;
        (s.work[0], s.work[1], s.work[4]) = (cuts, wants, self.kids_looked);
        s.want_checks = wants;
        s.cut_left = self.cut_due.len() as u32;
        s.want_left = (self.want_due.len() + self.far_due.len()) as u32;
        s.copied_bytes = self.copies.len() as u32 * PAGE_BYTES;
        s.entry_bytes = self.changed.len() as u32 * 20;
        s.view_tris = self.sizes.view_now;
        // What was just loaded may lead to more that nobody has looked at yet, so it falls in steps.
        let keep = if s.want_left > 0 { 0.7 } else { 0.0 };
        s.near_px = std::array::from_fn(|k| self.missing[0][k].max(keep * s.near_px[k]));
        s.seen_px = std::array::from_fn(|k| self.missing[1][k].max(keep * s.seen_px[k]));
    }
}
