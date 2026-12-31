//! Real zones on screen: the streamer decides, the loading worker delivers, and this file
//! carries it to the graphics card. It runs in the drawing worker, and but for a frame that fills a seat
//! it allocates no Rust memory once everything has been set up.

mod seated;

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, VecDeque};
use std::rc::Rc;

use format::field::FieldRow;
use format::zone::Blocks;
use format::{ClipKey, Mover};
use gpu::js::{get, message, now_ms};
use gpu::pools::Pools;
use gpu::renderer::{DrawList, Renderer};
use gpu::rows::{
    CELL_METRES, CellRow, EntryRow, FIELD_BLOCK_ROWS, FIELD_BLOCK_WORDS, FIELD_BLOCKS_AT,
    FIELD_ROWS, FieldJob, InstanceRow, LampRow, Looks, MaterialRow, Mist, ModelRow,
    NEAR_AT, NONE, PAGE_BYTES, PageUse, PlacedRow, PlantShapeRow, SHUT_SPACES, SKIES, SkyView,
    TILE_BYTES, ZoneRow, number_clusters, whole_page,
};
use gpu::scheduler::{Handle, State};
use gpu::timers::GpuSample;
use gpu::wgsl::{Alpha, Uses, Variant};
use js_sys::{Array, JsString, Uint8Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::DedicatedWorkerGlobalScope;

use stream::meta::{Placement, Record, WorldSource, ZoneInfo};
use stream::seats::{FILE, Needs, PLAIN, PLANTS, RUNGS, SHADERS, TABLES, THROUGH};
use stream::{Brain, Config, Costs, DrawEntry, FrameInput};

use crate::brief::{self, Brief, GRADE_WORDS};
use crate::budget::{self, Budget};
use crate::came::{Answer, Came, Inbox, inbox};
use crate::camera::{Camera, Edge, WorldPos};
use crate::closing::ROOM;
use crate::feet;
use crate::fetcher::{Stage, eye_out};
use crate::fits;
use crate::grade::Grades;
use crate::layout::{Layout, Place};
use crate::loader::{MAP, SOLID, near_out};
use crate::loaders::{LOADERS, Loaders};
use crate::looks::{light_of_all, shafts_at, takes_shadows};
use crate::rests::{self, Line};
use crate::traits::{Told, Traits};
use crate::who::Who;
use crate::maps;
use crate::mover::{Pose, pose};
use crate::needs::{self, SEATS, Shaders};
use crate::numbers::{Numbers, Wholes};
use crate::small::Smalls;
use crate::openings::BESIDE;
use crate::order::AROUND;
use crate::packed::Message;
use crate::params::{LATE_AT_ONCE, Params};
use crate::patches;
use crate::plants::{self, Eye, Tile};
use crate::pushed::{Pushed, WIDE, WIDE_AT};
use crate::ready::{self, Made};
use crate::report::{Parts, part};
use crate::floors::{self, Floors, Worn};
use crate::rooms::{News, Room, Rooms, Rows, Took, Want};
use crate::heaven::{self, Air};
use crate::skies::{EYE_WAY, LENS_WAY, LiveSun, Own, Skies, Sun, come, number_of};
use crate::steering;
use crate::steps::group_name;
use crate::waiting::{Call, REACH, Taken};
use crate::zone::{FAR, Facts, Job, PAGES_AT, PART_STEPS, SKY, Wears, beyond_of, record_page, space_row};

const PAGE_WORDS: usize = PAGE_BYTES as usize / 4;
use seated::{At, PLANT_SLOTS, Tables};

pub use crate::loaders::Loading;

/// Tickets the streamer has: an answer's place is its number, modulo this.
const TICKETS: usize = 1024;
/// What a ticket was asked for: a group of pages, or a block of tiles by its first.
#[derive(Clone, Copy)]
struct Asked {
    kind: u32,
    what: u32,
    tiles: bool,
}
impl Default for Asked {
    fn default() -> Self {
        Self { kind: NONE, what: NONE, tiles: false }
    }
}
/// Maps of fields that may come between two frames without a longer list for them.
const MOST_MAPS: usize = SEATS[PLANTS] as usize * format::field::MAX_FIELDS;
/// Entries this close together are sent in one go.
const GAP: u32 = 16;
/// Bytes for zones that get a room, in one picture. The rest waits for the next.
const ROOM_BYTES: u32 = 1 << 18;
/// Movers up to so many zones away get a new pose in every frame, others in one of so many.
const NEAR_CELLS: i32 = 3;
const FAR_TURNS: usize = 16;
/// In one of so many frames somebody looks which pictures of floors are needed.
const FLOORS_EVERY: u32 = 8;
/// Metres a second: slower than the first nobody flies fast any more, and faster than the second somebody does. Horses and
/// boards are between them. See `Params::swift`.
const SWIFT: [f32; 2] = [12.0, 25.0];
/// Whoever is faster than this, in metres a second, needs all loaders: see `rest`. A horse is slower.
const HURRY: f32 = 20.0;
/// Seconds in which detail halves then. How soon it comes back says `World::regain`: whoever stops looks at it.
const SWIFT_S: f32 = 6.0;
/// When nothing has been on its way for so many seconds although something is missing, it has no
/// room. Then what is there is all there will be: one can fly, and the view is complete.
const NO_MORE: [f32; 2] = [1.0, 3.0];
/// Seconds in which models grow in that got their room late: as in cut_copies.wgsl.
const LATE_S: f32 = 0.5;
/// Milliseconds after which one can fly whatever is still missing, once all that was to come is on the
/// disk: with ground to stand on, and without. On a slow computer detail may arrive for ever.
const PATIENCE: [f64; 2] = [10_000.0, 30_000.0];
/// While detail still grows from what is known of a place, the first picture of all waits so many milliseconds more: who plays
/// already would see each step.
const RISES_MOST: f64 = 2_000.0;
/// Whoever has jumped may go on as soon as all is there within so many metres, whatever is missing further off.
const NEAR_M: f32 = 30.0;
/// The same behind a still picture, where nobody has to look on while the rest of the street comes.
const UNSEEN_M: f32 = 100.0;
/// And so many milliseconds after the jump it goes anyway, if there is ground to stand on. What is missing then is coarse.
const UNSEEN_MOST: f64 = 10_000.0;
/// So many milliseconds at most nothing is drawn while a place comes in that nobody sees yet: `World::comes_in`. Less than `UNSEEN_MOST` and
/// than what the page waits, so that there is a picture of the new place in any case before the still one goes.
const HELD_MOST: f64 = 8_000.0;
/// Seconds without anything on its way before a view counts as complete.
const CALM: f64 = 0.3;
/// Milliseconds without anything missing in view before the loaders hear that the picture is sharp. While it gets there,
/// the next step is known within a fraction of that.
const SHARP: f64 = 500.0;
/// What is missing where nobody looks comes after what is missing in the picture, and after what a flight needs within
/// so many seconds.
const UNSEEN: f32 = 2.0;
/// Bytes a second and seconds for an answer, once all of the world is on the disk.
const FROM_DISK: [f32; 2] = [200e6, 0.01];
/// Seconds without a single page, while some are missing, before the page says so.
const STUCK: f32 = 20.0;
const NO_ENTRY: u16 = u16::MAX;
/// Rows of pixels that a model may have for nobody to see it go.
const SEEN_PX: f32 = 1.5;
const NO_PART: u32 = u32::MAX;
/// Copies stand in for no part. Their models' pages are always on before they are.
const COPIES: u32 = 0;
use stream::brain::NO_SLOT;
/// `DrawEntry::kind`.
const PAGE: u8 = 0;
const ZONE_RECORD: u8 = 1;
const BLOCK_RECORD: u8 = 2;
const SUPER_RECORD: u8 = 3;

/// `World::file_of`.
type OfFile<'a> = (&'a str, &'a [u8; 32], &'a [Mover], &'a [ClipKey]);

struct Source {
    places: Vec<Placement>,
    infos: Vec<ZoneInfo>,
    needs: Vec<Needs>,
}

impl WorldSource for Source {
    fn placements(&self) -> &[Placement] {
        &self.places
    }
    fn contents(&self) -> u32 {
        self.infos.len() as u32
    }
    fn zone(&self, content: u32) -> ZoneInfo {
        self.infos[content as usize]
    }
    fn needs(&self, content: u32) -> Needs {
        self.needs[content as usize]
    }
}

struct Kind {
    /// Its file's name.
    name: String,
    /// What is known of it from the start.
    brief: Brief,
    /// What it says of itself, from the start too.
    traits: Traits,
    /// Who lives there, by the world's list.
    hero: Option<Who>,
    /// Its file is open. Until then `facts` has only the head, there are no shaders, and its far shape
    /// stands wherever it is.
    is_open: bool,
    /// Its file was opened without its fields of plants. They come once one can fly.
    is_bare: bool,
    /// Its file is the plainer one for phones: `Kind::shaders`.
    plain: bool,
    /// The materials that its own shaders draw, if near pages come only for those: see `World::only_read`.
    wears_own: Option<Wears>,
    /// On lean computers those that one sees through, and those that are solid: `Shaders::wears_through`, `Shaders::wears_solid`.
    wears_far: Option<[Wears; 2]>,
    facts: Facts,
    codes: Vec<JsString>,
    /// Which of its shaders were asked for.
    own: Shaders,
    /// Its look from afar comes with the near shaders: `needs::on_phone`.
    far_with_near: bool,
    /// The blocks of tiles without which its sky has no clouds.
    clouds: Vec<u32>,
    /// What it has on the card.
    at: At,
    /// The world's time for which its movers were last put in place.
    moved_at: f64,
    /// Where its jobs begin when those of all kinds are counted.
    first_job: u32,
    jobs: Vec<Handle>,
    /// How far each of them has come in, 0 to 1, where it does so softly: `Renderer::comes_softly`. Else empty.
    comes: Vec<f32>,
    /// The draw list of each job, or `NONE`.
    lists: Vec<u32>,
    /// The draw list of each see-through material, or `NONE`: they are drawn in the order of the zone's file.
    through: Vec<u32>,
    lamps: Vec<LampRow>,
    spaces: Vec<ZoneRow>,
    /// How much of its light the camera sees from where it is: `Looks::seen`.
    seen: f32,
    /// The first of its tables of final colours, among those of all kinds.
    first_grade: u32,
    /// This frame's pose of each mover. Copies of a zone move together.
    poses: Vec<Pose>,
    /// How much of its reach each field of plants has: `plants::spread`.
    spread: Vec<f32>,
    /// The picture of its floors, while that is on the card.
    floor: Option<Worn>,
}

/// How the camera moved from one picture to the next.
#[derive(Clone, Copy)]
struct Step {
    at: WorldPos,
    eye: WorldPos,
    now: f64,
    /// Of all that has a path.
    clock: f64,
    dt: f32,
    vel: glam::Vec3,
    jump: bool,
}

pub struct World {
    pub own_shaders: Shaders,
    /// `Params::worn`.
    worn: u32,
    /// `Trials::lean`.
    lean: bool,
    /// `Params::apart`.
    apart: bool,
    kinds: Vec<Kind>,
    layout: Layout,
    source: Source,
    brain: Brain,
    /// Rows of pixels the pools hold detail for.
    most_rows: f32,
    loaders: Rc<Loaders>,
    came: Came<Made>,
    /// The time for all this in one picture.
    budget: Budget,
    /// `Config::frame_bytes` and `Config::open_bytes`, if copying takes no time.
    most_bytes: [u32; 2],
    /// Kinds that have been opened just now.
    just_open: Rc<RefCell<VecDeque<Opened>>>,
    /// The same for solid shapes: see `feet`.
    solid_inbox: Inbox<Uint8Array>,
    /// The same for maps of fields: see `maps::Waits`.
    map_inbox: Inbox<Made>,
    /// How long each loader has worked on answers, in milliseconds.
    pub loader_ms: Rc<Cell<[f64; LOADERS as usize]>>,
    /// Goes up when the device is lost, so that old answers can't be taken for new ones.
    turn: u32,
    changed: Vec<u32>,
    rows: Vec<EntryRow>,
    moved: Vec<InstanceRow>,
    /// Zones, 3 x 3 blocks, and all blocks.
    block_counts: (u32, u32, u32),
    /// For each entry, the place whose page it showed and its step << 16, or `NO_PART`.
    showed: Vec<u32>,
    /// For each place, how many of its pages are on that need the parts up to each of
    /// `Head::part_steps`.
    pages_on: Vec<[u16; PART_STEPS]>,
    /// For each entry, the place it shows any page of, or `NO_ENTRY`, and how many each has.
    opens: Vec<u16>,
    opened: Vec<u16>,
    rooms: Rooms,
    /// Where the poses of all placed zones' movers are, among the instances.
    poses: Rows,
    turn_of_far: usize,
    /// Zones without room for their models right now: those show no models. 0 in a good run.
    pub no_room: u32,
    /// Zones that want a room or a larger one, only kept for its space.
    wants: Vec<Want>,
    /// `Rooms::moves` after the last time rooms were given, and who asked then.
    asked: (u32, Vec<Want>),
    news: News,
    /// Zones whose models went at once because a nearer one needed the room, and zones whose models came
    /// late, since the start. Where the camera has just jumped to nobody saw either.
    pub sent_away: u32,
    pub came_late: u32,
    /// Rooms given out since the start, how many of them were only made larger, and the bytes for all of them.
    pub given: [u64; 3],
    /// Those of `sent_away` that stood in the picture with a model that may be larger than `SEEN_PX`
    /// there: somebody can have seen it go. 0 in a good run.
    pub sent_away_seen: u32,
    /// The last frame's `FrameRow::planes`, and how many rows of pixels something as large as its
    /// distance has.
    planes: [[f32; 4]; 5],
    px: f32,
    /// Parts that all zones in view want just now, whether they have the room or not; and the most since
    /// the start.
    pub parts_asked: [u32; 2],
    /// By place: `CellRow::late` and `CellRow::came`.
    late: Vec<(u32, f32)>,
    /// The world's clock, as shaders see it.
    time: f32,
    warnings: Vec<String>,
    /// The camera has just been put somewhere else.
    pub jumped: bool,
    /// Frames since the camera was put where it is, and whether one could fly there since.
    frames_here: u32,
    fit_here: bool,
    /// After a jump: whoever is here may go on, as all is there within `NEAR_M`. Not at the start of a visit: that waits
    /// for the whole view, `flown`.
    let_go: bool,
    /// Since when the first picture of all is good enough to fly: see `RISES_MOST`.
    good_at: f64,
    /// Something lies over the picture, and all is there within `UNSEEN_M` since the camera was put here.
    unseen: bool,
    street_here: bool,
    flown: bool,
    /// The camera has moved since it was put here.
    has_moved: bool,
    /// See `Params::only` and `Params::sky`.
    only: bool,
    sky: f32,
    /// A zone whose far shape is wrong by more than this share of the picture's height has to be open when a flight
    /// begins, however far it is.
    shown: f32,
    /// See `Params::mist`, as a share.
    mist: f32,
    /// The zones' own mounts that they took, the latest at the end.
    taken: Vec<Taken>,
    /// What the poses of movers took of the last frame's uploads.
    pose_bytes: u32,
    /// Seconds without anything new, though something is on its way.
    stuck_for: f32,
    /// When the loaders last said that bytes come, and when they last heard of the camera.
    line_at: Rc<Cell<f64>>,
    /// Zones right beside the camera are being opened, or will be.
    some_open: Rc<Cell<bool>>,
    /// Since when all that comes by itself has been here, and since when the camera has been where it
    /// was put. In milliseconds; infinite until then.
    all_here_at: Rc<Cell<f64>>,
    placed_at: f64,
    /// News of the line: bytes a second, and seconds until an answer begins.
    line_brings: Rc<Cell<Option<[f32; 2]>>>,
    told_at: f64,
    told_from: Option<WorldPos>,
    /// Metres a second since then.
    speed: f32,
    told_stage: Stage,
    /// See `Fetcher::look_from`.
    told_still: u32,
    /// Since when nothing is missing in view, in milliseconds. Infinite while something is.
    whole_since: f64,
    /// The cell whose neighbours the loaders keep open, and how many bytes all of them together.
    told_near: Option<([i32; 2], u32)>,
    keep_open: u32,
    /// Seconds since something was last on its way or was copied.
    idle_for: f32,
    /// What each page slot holds: the part it is of a model, `COPIES` or `NO_PART`.
    page_part: Vec<u32>,
    /// Copies that somebody has pushed.
    pub pushed: Pushed,
    /// By ticket: which kind of zone it asked, and for which group or first tile.
    asked_of: Vec<Asked>,
    /// Where tiles of numbers lie.
    pub numbers: Numbers,
    /// The pictures of numbers that are always whole on the card, and whose.
    wholes: Wholes,
    /// Small pictures as pictures of their own, if there are any: `Params::small`. And whether shaders may use them now.
    pub smalls: Option<Smalls>,
    pub small_on: bool,
    /// `Params::detail`.
    detail: f32,
    /// `Params::back` and `Params::view`.
    back: f32,
    view: bool,
    /// `Params::own`.
    own_most: Option<u32>,
    /// Only asked on lean computers.
    under_way: crate::under_way::UnderWay,
    /// The rank from which the card left copies out of the last picture that it counted, 0 if none: `Brain::look_for_left`.
    pub full_from: u32,
    /// `Params::way`.
    way: u32,
    /// `Params::pieces`.
    pieces: bool,
    /// For tests, by slot: the KiB of its page, their sum, and what its header should say of its near page. Else empty.
    sums: Vec<(u8, u32, Option<u32>)>,
    /// The first of the pages that never leave, counted in whole ones: they have the end of the pool.
    first_shape: u32,
    /// So many pages at most in a zone that says `Traits::coarse_on_phones`: what fits where each takes a whole one.
    few_pages: u32,
    /// `Params::swift`, and whether one flies that fast: from `SWIFT[1]` metres a second on, until it is less than `SWIFT[0]`.
    /// Whoever knows the pools sets it.
    pub swift: f32,
    is_swift: bool,
    /// `Params::fewer`, what it made of the picture of now, and so much of the canvas's height that picture has.
    least_rows: f32,
    fewer: steering::Fewer,
    fewer_now: f32,
    /// `Params::regain`.
    pub regain: f32,
    /// Detail slides quickly since that changed, until it is where it belongs. Not until some time: with long frames the
    /// slide takes longer, and what was left of it then came at the usual 3 % a second.
    slides: bool,
    /// What held at rest in zones that don't fit: what came with the world, and what this browser remembers, also of other
    /// sizes of the store. `Params::rested`.
    rests: [Vec<Line>; 2],
    keeps_rests: bool,
    store_pages: u32,
    /// `Params::made`.
    made: String,
    /// `Params::lead` and `Params::behind`.
    lead: f32,
    behind: f32,
    /// `Params::stays`, `look`, `turns` and `big`.
    tries: (bool, f32, f32, f32),
    /// `Params::far_first`.
    far_first: Option<f32>,
    grades: Grades,
    /// How far away each table's nearest zone is, in cells, squared.
    grades_far: Vec<u32>,
    grades_wait: bool,
    /// This frame's blocks of plants, and how many found no room.
    jobs: Vec<FieldJob>,
    pub plants_lost: u32,
    /// `Now::PlantMapsShort`.
    pub maps_short: u64,
    /// Seats filled so far, on all rungs.
    pub seats_filled: u32,
    /// The place the camera is in, or was in last.
    here: usize,
    tables: Tables,
    /// The places of each kind of zone.
    zones_of: Vec<Vec<u32>>,
    place_at: HashMap<[i32; 2], u32>,
    /// Where the flying camera stops.
    pub edge: Option<Edge>,
    /// By kind: it has been in the 5 x 5. Before that its detail may be refused, see `Openings::is_near`.
    was_near: Vec<bool>,
    /// A kind has come near that needs all pages, `steering::wants_all_pages`, or a view has been short of them.
    wants_pages: bool,
    /// The places that show more than their far shape, or did until just now. Frames look at these, and
    /// never at all there are.
    active: Vec<u32>,
    /// Rows of all lists that this frame has looked at.
    visited: u32,
    /// The light of blocks of 3 x 3 and of 9 x 9 zones.
    shared: [ZoneRow; 2],
    first_shared: u32,
    skies: Skies,
    /// The world's one sky, what the renderer gets of it, and its look.
    heaven: heaven::Sky,
    heaven_row: gpu::rows::Heaven,
    heaven_look: f32,
    /// The zone near the camera that has a lens or looks darker from outside, and how much of that it has here: `LENS_WAY`.
    lens_here: Option<(u32, f32)>,
    floors: Floors,
    /// What the renderer gets of them.
    sky_views: [SkyView; SKIES],
    /// The sun of the live shadow picture, of those of zones in `SHADOWS`, and how much it counts.
    live: LiveSun,
    /// `View::contact`.
    contact: f32,
    /// `View::shafts`.
    shafts: Option<(glam::Vec3, f32)>,
    /// `View::beams`.
    beams: Option<gpu::beams::Beams>,
    /// `View::air`, or 0 throughout.
    pub air: gpu::rows::Air,
    /// How much low mist there is where the camera is, by how thick the haze of the zones here is, 0 to 1.
    misty: f32,
    /// 1 under the open sky, 0 in a hall under the ground, where the sun throws no shafts. It takes a second.
    open: f32,
    sky_look: f32,
    looks: Looks,
    /// `Params::own_sun`.
    own_sun: bool,
    /// The picture gets darker towards its corners, where the zone's original does.
    pub frames: bool,
    /// Zones that ask for an eye have one: `Params::has_eye`.
    pub eyes: bool,
    /// Nothing may take time, for comparing pictures.
    pub still: bool,
    /// For `View::whole_to`.
    pub whole_to: f32,
    last_at: Option<WorldPos>,
    /// Left over by `update`, for `update_rest`.
    rest: Option<Step>,
    last_eye: Option<WorldPos>,
    last_time: f64,
    /// When something was last on its way.
    busy_at: f64,
}

fn stream_pos(p: WorldPos) -> stream::WorldPos {
    stream::WorldPos {
        cell: p.cell,
        m: p.pos.into(),
    }
}

/// Blocks have their own cell rows, after those of the zones: 3 x 3 ones, then 9 x 9 ones.
/// There a block is a far record like any other.
/// `page`: where its page lies.
fn entry_row(e: &DrawEntry, page: u32, places: u32, threes: u32, blocks: u32) -> EntryRow {
    let (cell, kind) = match e.kind {
        BLOCK_RECORD => (places + e.cell as u32, ZONE_RECORD),
        SUPER_RECORD => (places + threes + e.cell as u32, ZONE_RECORD),
        k => (e.cell as u32, k),
    };
    if cell >= places + blocks {
        return EntryRow::NOTHING; // a world with no cooked blocks
    }
    EntryRow([
        page,
        cell | (e.space as u32) << 16 | (e.shader as u32) << 24,
        e.hidden,
        kind as u32 | (e.far_pages as u32) << 8 | (e.morph as u32) << 16,
    ])
}

/// By kind, how many metres its far shape is off.
fn far_errors(layout: &Layout) -> Vec<f32> {
    layout.far.iter().map(|f| f.header.error).collect()
}

impl World {
    /// The names of all kinds of zone, a line for each.
    pub fn names(&self) -> String {
        let names: Vec<_> = self.kinds.iter().map(|k| k.name.as_str()).collect();
        names.join("\n")
    }

    /// The kinds of zone that say how steep one walks there, each by its number and with its degrees.
    pub fn steepest(&self) -> impl Iterator<Item = (u32, f32)> {
        self.kinds.iter().enumerate().filter_map(|(i, k)| Some((i as u32, k.traits.steepest?)))
    }

    /// The number of a kind of zone, its movers and their keys, once its file is open. No name: the only one.
    pub fn movers_of(&self, name: &str) -> Option<(u32, &[Mover], &[ClipKey])> {
        let i = self
            .kinds
            .iter()
            .position(|k| name.is_empty() || k.name == name)?;
        let k = Some(&self.kinds[i]).filter(|k| k.is_open)?;
        Some((i as u32, &k.facts.movers, &k.facts.keys))
    }

    /// The name of an open kind, its file's `root_hash`, and what moves in it.
    pub fn file_of(&self, kind: u32) -> Option<OfFile<'_>> {
        let k = self.kinds.get(kind as usize).filter(|k| k.is_open)?;
        Some((&k.name, &k.brief.hash, &k.facts.movers, &k.facts.keys))
    }

    /// Which of those names the zone at a cell has.
    pub fn kind_at(&self, cell: [i32; 2]) -> Option<u32> {
        let place = *self.place_at.get(&cell)?;
        Some(self.layout.places[place as usize].kind)
    }

    /// The bare name of the zone at a cell: a world of its own may have a word before it.
    pub fn name_at(&self, cell: [i32; 2]) -> Option<&str> {
        let name = &self.kinds[self.kind_at(cell)? as usize].name;
        let bare = ["all-", "ten-"].iter().find_map(|p| name.strip_prefix(p));
        Some(bare.unwrap_or(name))
    }

    /// The hero that the zone at a cell has.
    pub fn hero_of(&self, cell: [i32; 2]) -> Option<Who> {
        self.kinds[self.kind_at(cell)? as usize].hero
    }

    /// Goes on from [`Loading::start`] once the graphics card is there.
    pub async fn open(
        p: &Params,
        r: &mut Renderer,
        l: Loading,
        own_shaders: Shaders,
    ) -> Result<World, String> {
        let mut layout = None;
        let mut briefs = None;
        let mut names = Vec::new();
        let mut owner = Vec::new();
        let mut found = Vec::new();
        let mut traits = Told::default();
        let mut held = Vec::new();
        let odd = "a loader sent something odd";
        // All at once: one that fails must not wait for one that is still loading.
        let all = JsFuture::from(js_sys::Promise::all(&l.first)).await;
        let all: Array = all.map_err(|e| message(&e))?.unchecked_into();
        for first in all.iter() {
            let packed = get(&first, "layout").dyn_into::<Uint8Array>().ok();
            layout = layout.or(packed.and_then(|p| Layout::from_packed(&mut Message::new(p))));
            if let Ok(list) = get(&first, "briefs").dyn_into::<Uint8Array>() {
                briefs = brief::read(&list.to_vec());
                let list: Array = get(&first, "names").unchecked_into();
                names = list.iter().filter_map(|n| n.as_string()).collect();
            }
            if let Ok(list) = get(&first, "owner").dyn_into::<Uint8Array>() {
                owner = list.to_vec();
            }
            if let Some(text) = get(&first, "traits").as_string() {
                match Told::read(&text) {
                    Ok(all) => {
                        held = rests::read(&text);
                        crate::who::meet(&all);
                        traits = all;
                    }
                    // Loud, because everything still works, only that no zone looks like itself.
                    Err(e) => web_sys::console::error_1(&format!("no zone has light of its own: {e}").into()),
                }
            }
            for k in get(&first, "kinds").unchecked_into::<Array>().iter() {
                found.push(Opened::from(&k).ok_or(odd)?);
            }
        }
        // A zone that says nothing of itself has some too, where the address asks for it.
        r.wants_air(crate::looks::Looks::default().has_air() || traits.zones.iter().any(|t| t.1.looks.has_air()));
        let layout = layout.ok_or(odd)?;
        if found.is_empty() && briefs.is_none() {
            return Err("the server gives none of the zones near the start".into());
        }
        found.sort_by_key(|o| o.kind);
        // Without a list all kinds are open by now, and say themselves what it would.
        let mut kinds: Vec<Kind> = match briefs {
            Some(all) => names.into_iter().zip(all).map(Kind::shut).collect(),
            None => found
                .iter()
                .map(|o| Kind::shut((o.name.clone(), o.brief())))
                .collect(),
        };
        let mut jobs = 0;
        for k in &mut kinds {
            k.far_with_near = p.phone;
            k.plain = crate::params::is_plain(&p.made, &k.name);
            if let Some((_, own)) = traits.zones.iter().find(|t| t.0 == k.name) {
                k.traits = own.clone();
                k.hero = own.hero.as_ref().and_then(|h| Who::named(&h.name));
            }
            k.first_job = jobs;
            jobs += k.brief.jobs;
        }
        for o in found {
            kinds.get_mut(o.kind).ok_or(odd)?.open(o);
        }

        let came = Came::new(TICKETS, if p.gives { |m: Made| m.let_go() } else { drop });
        let to = came.inbox.clone();
        let solid_inbox = inbox(TICKETS);
        let to_solid = solid_inbox.clone();
        let map_inbox = inbox(MOST_MAPS);
        let to_maps = map_inbox.clone();
        let line_at = Rc::new(Cell::new(f64::NEG_INFINITY));
        let line = line_at.clone();
        // Until the fetcher says how many. Without a world file there is none.
        let opens = Rc::new(Cell::new(p.world.is_some()));
        let some_open = opens.clone();
        let all_here_at = Rc::new(Cell::new(f64::INFINITY));
        let all_here = all_here_at.clone();
        let line_brings = Rc::new(Cell::new(None));
        let brings = line_brings.clone();
        let late: Rc<RefCell<VecDeque<Opened>>> = Rc::default();
        let come = late.clone();
        let loader_ms: Rc<Cell<[f64; LOADERS as usize]>> = Rc::default();
        let worked = loader_ms.clone();
        let hear = move |from: usize, data: JsValue| {
            let late = get(&data, "kinds");
            if let Some(kinds) = late.dyn_ref::<Array>() {
                for k in kinds.iter() {
                    match Opened::from(&k) {
                        Some(o) => come.borrow_mut().push_back(o),
                        None => web_sys::console::error_1(&format!("a loader said something odd of zone {:?}", get(&k, "name").as_string()).into()),
                    }
                }
                return;
            }
            let Some(a) = data.dyn_ref::<Array>() else {
                // Bytes come, though no page is whole yet.
                line.set(now_ms());
                let said: js_sys::Float64Array = data.unchecked_into();
                crate::hero::PAUSED.set(said.get_index(6) > 0.0);
                let [rate, whole, answer, missing, opens] =
                    [0, 2, 3, 4, 5].map(|i| said.get_index(i));
                some_open.set(opens > 0.0);
                all_here.set(if missing > 0.0 {
                    f64::INFINITY
                } else {
                    all_here.get().min(now_ms())
                });
                if whole > 0.0 {
                    brings.set(Some(FROM_DISK));
                } else if rate > 0.0 {
                    brings.set(Some([rate as f32, answer as f32]));
                }
                return;
            };
            let mut ms = worked.get();
            ms[from] += a.get(4).as_f64().unwrap_or(0.0);
            worked.set(ms);
            let n = |i| a.get(i).as_f64().unwrap_or(0.0) as u32;
            let (turn, ticket, made) = (n(0), n(1), a.get(2));
            let is_map = a.get(3).is_truthy();
            if !is_map && ticket & feet::TICKET != 0 {
                let made = made.dyn_into().ok();
                return to_solid.borrow_mut().push_back(Answer { turn, ticket, made });
            }
            let made = Made::from(made);
            let to = if is_map { &to_maps } else { &to };
            to.borrow_mut().push_back(Answer { turn, ticket, made });
        };
        let open = kinds.iter().zip(0..).filter(|(k, _)| k.is_open);
        let open: Vec<u32> = open.map(|(_, i)| i).collect();
        let loaders = Loaders::new(l, open.into_iter(), owner, hear);

        let place = |p: &Place| Placement {
            origin: stream::WorldPos {
                cell: p.cell,
                m: [0.0; 3],
            },
            content: p.kind,
        };
        let source = Source {
            places: layout.places.iter().map(place).collect(),
            infos: kinds.iter().map(|k| k.brief.head.info()).collect(),
            needs: kinds.iter().map(|k| if p.phone { needs::on_phone(k.brief.needs) } else { k.brief.needs }).collect(),
        };
        let mut zones_of = vec![Vec::new(); kinds.len()];
        for (i, p) in layout.places.iter().enumerate() {
            zones_of[p.kind as usize].push(i as u32);
        }
        let shapes = shape_slots(&layout, kinds.len());
        let mut brain = new_brain(&source, r, shapes, p.detail, (p.back, p.view), (p.lead, p.behind, p.copies()), p.own, p.in_pieces() > 0, p.way.unwrap_or(0))?;
        ask_streamer(&mut brain, r, (p.stays, p.look, p.turns, p.big));
        shut_out(&mut brain, &kinds);
        // Behind a still picture nobody misses the few milliseconds. A phone's processor would need far more of them.
        brain.cfg.jumps_at_once = r.pools.sizes.trials.lean;
        brain.mist_over(p.mist / 100.0, far_errors(&layout));
        let entries = brain.entries().len();
        let here = layout.places.iter().position(|p| p.cell == [0, 0]);
        let mut world = World {
            own_shaders,
            worn: p.worn,
            lean: r.pools.sizes.trials.lean,
            apart: p.apart,
            here: here.unwrap_or(0),
            tables: Tables::new(&r.pools.sizes, plant_slots(r), r.has_road()),
            was_near: vec![false; zones_of.len()],
            wants_pages: p.late >= LATE_AT_ONCE,
            zones_of,
            edge: Edge::of(layout.places.iter().map(|p| p.cell)),
            place_at: layout
                .places
                .iter()
                .zip(0..)
                .map(|(p, i)| (p.cell, i))
                .collect(),
            active: Vec::with_capacity(layout.places.len()),
            visited: 0,
            shared: Default::default(),
            first_shared: r.pools.sizes.spaces - 2,
            skies: Skies::new(p.low),
            heaven: Default::default(),
            heaven_row: Default::default(),
            heaven_look: 0.0,
            lens_here: None,
            floors: Floors::new(p),
            sky_views: Default::default(),
            live: LiveSun::default(),
            contact: 0.0,
            shafts: None,
            beams: None,
            air: p.air(),
            misty: 0.0,
            open: 1.0,
            sky_look: 0.0,
            looks: Looks::default(),
            own_sun: p.own_sun,
            frames: true,
            eyes: true,
            still: false,
            whole_to: 0.0,
            showed: vec![NO_PART; entries],
            pages_on: vec![[0; PART_STEPS]; layout.places.len()],
            opens: vec![NO_ENTRY; entries],
            opened: vec![0; layout.places.len()],
            rooms: Rooms::new(0, Rows::default(), Rows::default()),
            poses: Rows::default(),
            turn_of_far: 0,
            no_room: 0,
            wants: Vec::new(),
            asked: Default::default(),
            news: News::default(),
            sent_away: 0,
            came_late: 0,
            given: [0; 3],
            sent_away_seen: 0,
            planes: [[0.0; 4]; 5],
            px: 0.0,
            parts_asked: [0; 2],
            late: Vec::new(),
            time: 0.0,
            warnings: Vec::new(),
            jumped: false,
            frames_here: 0,
            fit_here: false,
            good_at: f64::INFINITY,
            let_go: false,
            unseen: false,
            street_here: false,
            flown: false,
            has_moved: false,
            only: p.only,
            sky: p.sky,
            shown: p.shown / 100.0,
            mist: p.mist / 100.0,
            taken: Vec::new(),
            pose_bytes: 0,
            stuck_for: 0.0,
            line_at,
            some_open: opens,
            all_here_at,
            placed_at: f64::INFINITY,
            line_brings,
            told_at: 0.0,
            told_from: None,
            speed: 0.0,
            told_stage: Stage::Opens,
            told_still: 0,
            whole_since: f64::INFINITY,
            told_near: None,
            keep_open: keep_open(r),
            idle_for: 0.0,
            detail: p.detail,
            back: p.back,
            view: p.view,
            lead: p.lead,
            behind: p.behind,
            tries: (p.stays, p.look, p.turns, p.big),
            far_first: p.far_first,
            own_most: p.own,
            under_way: Default::default(),
            full_from: 0,
            way: p.way.unwrap_or(0),
            pieces: p.in_pieces() > 0,
            sums: vec![(0, 0, None); if p.in_pieces() > 1 { brain.cfg.page_slots as usize } else { 0 }],
            first_shape: r.pools.sizes.pages.saturating_sub(shapes),
            few_pages: steering::page_limit(&r.pools.sizes, shapes, 0),
            swift: 1.0,
            is_swift: false,
            least_rows: p.fewer,
            fewer: Default::default(),
            fewer_now: 1.0,
            regain: SWIFT_S,
            slides: false,
            rests: if p.remembers { [held, rests::read(&p.rested)] } else { [Vec::new(), Vec::new()] },
            keeps_rests: p.remembers && p.world.is_some(),
            store_pages: 0,
            made: p.made.clone(),
            page_part: vec![NO_PART; brain.cfg.page_slots as usize],
            pushed: Pushed::new(brain.cfg.page_slots as usize),
            asked_of: vec![Asked::default(); TICKETS],
            numbers: Numbers::new(brain.cfg.tile_slots, r.pools.sizes.numbers),
            wholes: Wholes::default(),
            smalls: p.small_whole().then(Smalls::default),
            small_on: p.small_whole(),
            grades: Grades::default(),
            grades_far: Vec::new(),
            grades_wait: false,
            jobs: Vec::with_capacity(r.pools.sizes.jobs as usize),
            plants_lost: 0,
            maps_short: 0,
            seats_filled: 0,
            kinds,
            layout,
            source,
            budget: Budget::new(budget::MS),
            most_bytes: [brain.cfg.frame_bytes, brain.cfg.open_bytes],
            brain,
            most_rows: r.pools.sizes.rows(),
            loaders,
            came,
            just_open: late,
            solid_inbox,
            map_inbox,
            loader_ms,
            turn: 0,
            changed: Vec::with_capacity(entries),
            rows: Vec::with_capacity(entries),
            moved: Vec::with_capacity(gpu::rows::CELLS as usize),
            block_counts: (0, 0, 0),
            last_at: None,
            rest: None,
            last_eye: None,
            last_time: 0.0,
            busy_at: 0.0,
        };
        let (zones, threes, blocks) = world.counts();
        let laid = [
            ("zones", zones.into()),
            ("blocks", (threes + blocks).into()),
        ];
        gpu::js::step("laid", gpu::js::obj(&laid).into());
        (0..world.kinds.len()).for_each(|k| world.only_read(k));
        world.knows_rests(r.pools.sizes.pages);
        world.stand_whole();
        world.fill(r).await?;
        Ok(world)
    }

    /// What the browser calls a zone: the name of its tables, for the release is in it.
    fn mark_of(&self, name: &str) -> String {
        crate::params::beside(&self.made, name, "tables").rsplit('/').next().unwrap_or(name).to_owned()
    }

    /// Tells the streamer where something held. The browser's own come last, and so they count where both know the same place.
    fn knows_rests(&mut self, pages: u32) {
        self.store_pages = pages;
        for (kind, k) in (0..).zip(&self.kinds) {
            let file = self.mark_of(&k.name);
            for l in rests::fitting(&self.rests[0], &k.name, pages).chain(rests::fitting(&self.rests[1], &file, pages)) {
                self.brain.knows_rest(kind, &l.rest);
            }
        }
    }

    /// All that the browser is to remember, whenever there is something new: also what it knew of other sizes of the store.
    pub fn rested(&mut self) -> Option<String> {
        if !self.brain.has_rested_anew() || !self.keeps_rests {
            return None;
        }
        let pages = self.store_pages;
        let names: Vec<_> = self.kinds.iter().map(|k| self.mark_of(&k.name)).collect();
        let mut all: Vec<_> = self.brain.known_rests().map(|(kind, rest)| Line { zone: names[kind as usize].clone(), pages, rest }).collect();
        let others = self.rests[1].drain(..).filter(|l| l.pages != pages && names.contains(&l.zone));
        all.extend(others);
        all.truncate(rests::MOST);
        self.rests[1] = all;
        Some(rests::write(&self.rests[1]))
    }

    /// Tells the streamer which pictures of a kind that is open anything reads, where few shaders are made, and else which only
    /// the zone's own shaders read.
    fn only_read(&mut self, kind: usize) {
        let k = &mut self.kinds[kind];
        let own = k.shaders(self.own_shaders);
        k.wears_far = (self.lean && k.is_open).then(|| [own.wears_through(&k.facts), own.wears_solid(&k.facts)]);
        let k = &self.kinds[kind];
        if self.worn > 0 && own != Shaders::All && k.is_open {
            self.brain.read_only(kind as u32, own.tiles_read(&k.facts, k.paints_sky()));
            self.kinds[kind].wears_own = (self.worn > 1).then(|| own.wears_own(&self.kinds[kind].facts));
        } else if own == Shaders::All && k.is_open {
            let mut reads = Shaders::All.tiles_read(&k.facts, k.paints_sky());
            if !self.apart {
                // Nothing told apart, only what is loaded for nobody.
                reads.iter_mut().filter(|r| **r != 0).for_each(|r| *r = 32 | *r & 128);
            }
            self.brain.read_only(kind as u32, reads);
        }
    }

    /// Tells all fields of plants how far they stand whole, whenever some came or the tables are new.
    fn stand_whole(&mut self) {
        let room = self.tables.meadows();
        for k in &mut self.kinds {
            plants::stand_whole(&k.traits.fields, room, &mut k.facts.fields);
        }
    }

    /// The canvas has another size.
    pub fn resized(&mut self, size: (u32, u32)) {
        let share = self.rows_share();
        set_picture(&mut self.brain, size, self.most_rows, share);
    }

    /// For so much of the canvas's height detail is chosen now.
    fn rows_share(&self) -> f32 {
        self.fewer_now * if self.is_swift { self.swift } else { 1.0 }
    }

    /// The picture is drawn at this part of the canvas's height from now on. Only where the pools hold the detail of the largest
    /// canvas, so not on phones: `steering::rows` counts no more than there are elsewhere.
    pub fn drawn_at(&mut self, part: f32, size: (u32, u32)) {
        if self.least_rows >= 1.0 || self.most_rows < Config::laptop().rows {
            return;
        }
        let now = self.fewer.of(part, self.least_rows);
        // Slides there at the usual 3 % a second, so a step of the picture's size is no step in the detail.
        if (now - self.fewer_now).abs() > 0.02 || now == 1.0 && self.fewer_now != 1.0 {
            self.fewer_now = now;
            self.brain.set_drawn(now);
            self.resized(size);
        }
    }

    /// Takes over a zone that a loader has opened since the last frame. One in each frame: its facts can be a
    /// few megabytes.
    fn take_opened(&mut self, at: WorldPos) {
        let next = self.just_open.borrow_mut().pop_front();
        let is_bare = |o: &Opened| self.kinds.get(o.kind).is_some_and(|k| k.is_bare);
        if next.as_ref().is_some_and(is_bare) {
            if let Some(o) = next.filter(|o| !o.bare) {
                self.kinds[o.kind].dress(o);
                self.stand_whole();
            }
            return;
        }
        // One that took over from another loader opens again what it is asked about.
        let is_new = |o: &Opened| self.kinds.get(o.kind).is_some_and(|k| !k.is_open);
        let Some(o) = next.filter(is_new) else {
            return;
        };
        let kind = o.kind;
        let _piece = budget::piece("facts of a zone");
        self.kinds[kind].open(o);
        self.only_read(kind);
        self.stand_whole();
        self.brain.opened(kind as u32);
        // Only from the next picture on it asks for what it needs of the zone.
        self.busy_at = self.last_time;
        self.measure_grades(at.cell);
    }

    /// Asks for the pages that aren't there at first once somebody near needs them, or once detail gives way at rest for want of them, and
    /// lets the streamer use them as soon as they are bound. For one frame or two that it still draws without them nothing changes.
    fn open_pages(&mut self, r: &mut Renderer) {
        self.wants_pages |= self.brain.cfg.pages_closed > 0 && self.brain.is_short_of_pages();
        if self.wants_pages {
            r.pools.grow(&r.gpu);
        }
        if self.brain.cfg.pages_closed > 0 && r.pools.first_page() == 0 {
            let shapes = shape_slots(&self.layout, self.kinds.len());
            self.brain.open_pages(steering::page_limit(&r.pools.sizes, shapes, 0));
        }
        if self.brain.cfg.tiles_closed > 0 {
            if r.pools.tiles_room() == r.pools.sizes.tiles {
                self.brain.open_tiles(steering::tile_limit(&r.pools.sizes, 0));
            } else if steering::wants_all_tiles(self.brain.stats.full[1]) {
                r.pools.grow_tiles(&r.gpu);
            }
        }
    }

    /// Does a zone with very many shapes lie at this cell? See `Params::sizes_at`.
    pub fn is_large_at(&self, cell: [i32; 2]) -> bool {
        self.place_at.get(&cell).is_some_and(|&p| steering::wants_all_pages(&self.source.needs[self.layout.places[p as usize].kind as usize]))
    }

    /// A kind that comes into the 5 x 5 for the first time may bring its detail from now on.
    fn look_who_is_near(&mut self, [x, z]: [i32; 2], sizes: &gpu::rows::PoolSizes) {
        let mut large = None;
        for cell in
            (x - AROUND..=x + AROUND).flat_map(|x| (z - AROUND..=z + AROUND).map(move |z| [x, z]))
        {
            let Some(&place) = self.place_at.get(&cell) else {
                continue;
            };
            let kind = self.layout.places[place as usize].kind;
            if steering::wants_all_pages(&self.source.needs[kind as usize]) {
                let off = (cell[0] - x).abs().max((cell[1] - z).abs());
                self.wants_pages |= steering::takes_all_pages(off);
                self.brain.gives_way(self.far_first.unwrap_or(steering::far_first(true)));
                large = Some(large.map_or(off, |l: i32| l.min(off)));
            }
            if !std::mem::replace(&mut self.was_near[kind as usize], true) {
                self.brain.may_come(kind);
            }
        }
        if sizes.trials.lean {
            self.brain.wishes_look(if large == Some(0) { self.tries.1 } else { steering::LOOK });
        }
        self.brain.goes_round(sizes.is_large() && !sizes.trials.lean && steering::whole_round(large, self.brain.cfg.whole_round));
    }

    /// Starts again on a new device, with nothing loaded.
    pub async fn refill(&mut self, r: &mut Renderer) -> Result<(), String> {
        self.turn += 1;
        self.loaders.forget(self.turn);
        self.came.forget();
        self.pushed.forget();
        self.numbers.forget();
        self.wholes = Wholes::default();
        self.smalls = self.smalls.take().map(|_| Smalls::default());
        self.floors.forget();
        self.solid_inbox.borrow_mut().clear();
        self.map_inbox.borrow_mut().clear();
        let shapes = shape_slots(&self.layout, self.kinds.len());
        let ahead = (self.lead, self.behind, self.most_bytes[0]);
        for kind in 0..self.kinds.len() {
            self.costs_back(kind as u32, true);
        }
        self.brain = new_brain(&self.source, r, shapes, self.detail, (self.back, self.view), ahead, self.own_most, self.pieces, self.way)?;
        ask_streamer(&mut self.brain, r, self.tries);
        self.first_shape = r.pools.sizes.pages.saturating_sub(shapes);
        self.few_pages = steering::page_limit(&r.pools.sizes, shapes, 0);
        self.knows_rests(r.pools.sizes.pages);
        shut_out(&mut self.brain, &self.kinds);
        // Whoever flies already has seen it all.
        let mist = if self.fit_here { 0.0 } else { self.mist };
        self.brain.mist_over(mist, far_errors(&self.layout));
        self.most_rows = r.pools.sizes.rows();
        self.keep_open = keep_open(r);
        self.tables = Tables::new(&r.pools.sizes, plant_slots(r), r.has_road());
        self.stand_whole();
        for k in &mut self.kinds {
            k.at = At::default();
            k.floor = None;
            k.jobs.fill(Handle::NONE);
            k.lists.fill(NONE);
            k.through.fill(NONE);
        }
        // Whoever is near still says so again in the next frame.
        self.wants_pages = false;
        self.showed.fill(NO_PART);
        self.active.clear();
        self.pages_on.fill([0; PART_STEPS]);
        self.opens.fill(NO_ENTRY);
        self.opened.fill(0);
        self.last_at = None;
        (self.fit_here, self.frames_here, self.idle_for) = (false, 0, 0.0);
        self.let_go = false;
        self.good_at = f64::INFINITY;
        self.street_here = false;
        self.fill(r).await
    }

    /// Zones, and then the blocks of zones: 3 x 3 ones and all of them.
    fn counts(&self) -> (u32, u32, u32) {
        let blocks = self.layout.blocks.len() as u32;
        // The streamer lists the 9 x 9 records first, then the 3 x 3 ones.
        let is_three = |e: &&DrawEntry| e.kind == BLOCK_RECORD;
        let threes = self.brain.entries().iter().filter(is_three).count() as u32;
        (self.layout.places.len() as u32, threes, blocks)
    }

    /// What every kind of zone has whether it sits or not, and what is nobody's. It goes to the card a lot at a time.
    async fn fill(&mut self, r: &mut Renderer) -> Result<(), String> {
        self.block_counts = self.counts();
        self.check_room(r)?;
        let pools = &r.pools;
        let first_shape = self.first_shape;
        let of = self.kinds.len() + 1;
        for (i, k) in self.kinds.iter().enumerate() {
            // The same shape either way.
            let far = self.layout.far.get(i).filter(|_| !k.is_open);
            let page = far.map(record_page).transpose()?;
            let page = page.as_ref().unwrap_or(&k.facts.record);
            pools.write_page(whole_page(first_shape + i as u32), bytemuck::cast_slice(page));
            r.lot(&k.name, i + 1, of, i + 2 == of).await?;
        }
        self.shared = [self.mean_space(3.0), self.mean_space(9.0)];

        let (places, threes, blocks) = self.block_counts;
        let zones = self.layout.places.iter();
        let shared = self.shared_space();
        let zones = zones.map(|p| still(p.cell, shared));
        let blocks_at = self.layout.blocks.iter().enumerate();
        let blocks_at = blocks_at.map(|(i, b)| still(b.cell, shared + (i as u32 >= threes) as u32));
        let stills = zones.chain(blocks_at);
        pools.write_instances(0, &stills.collect::<Vec<_>>());
        let mut cells: Vec<CellRow> = Vec::new();
        for i in 0..places as usize {
            cells.push(self.cell_row(i));
        }
        let shape = first_shape + self.kinds.len() as u32;
        let mut page = vec![0u32; gpu::rows::PAGE_BYTES as usize / 4];
        for (i, b) in self.layout.blocks.iter().enumerate() {
            let (used, rest) = page.split_at_mut(b.page.len());
            used.copy_from_slice(&b.page);
            rest.fill(0);
            pools.write_page(whole_page(shape + i as u32), bytemuck::cast_slice(&page));
            r.lot("world", of - 1, of, false).await?;
            cells.push(CellRow {
                instance: places + i as u32,
                spaces: self.shared_space(),
                record: whole_page(shape + i as u32),
                cell: b.cell,
                ..Default::default()
            });
        }
        pools.write_cells(0, &cells);
        let entries = self.brain.entries().iter();
        let entries = entries.map(|e| entry_row(e, entry_page(&self.brain, e), places, threes, blocks));
        pools.write_entries(0, &entries.collect::<Vec<_>>());
        let mut tables = 0;
        for k in &mut self.kinds {
            k.first_grade = tables;
            tables += k.brief.grades;
        }
        self.grades = Grades::new(tables as usize, gpu::rows::GRADES as usize);
        self.grades_far = vec![0; tables as usize];
        self.measure_grades(self.layout.places[self.here].cell);
        while self.load_grade(r) {
            r.lot("world", of - 1, of, false).await?;
        }
        self.write_spaces(r);
        r.lot("world", of, of, true).await?;
        self.lists(r)
    }

    /// How far each table's nearest zone is from a cell.
    fn measure_grades(&mut self, from: [i32; 2]) {
        self.grades_far.fill(u32::MAX);
        for p in &self.layout.places {
            let k = &self.kinds[p.kind as usize];
            if !k.is_open {
                continue;
            }
            let away = [0, 1].map(|i| p.cell[i].abs_diff(from[i]));
            let far = away[0]
                .saturating_pow(2)
                .saturating_add(away[1].saturating_pow(2));
            let far = far.min(u32::MAX - 1);
            let first = k.first_grade as usize;
            for t in &mut self.grades_far[first..][..k.brief.grades as usize] {
                *t = far.min(*t);
            }
        }
        self.grades_wait = true;
    }

    /// Loads one table of final colours if a nearer one is missing. False once none is.
    fn load_grade(&mut self, r: &Renderer) -> bool {
        let Some(swap) = self.grades.next(&self.grades_far) else {
            self.grades_wait = false;
            return false;
        };
        let of = |k: &Kind, t: u32| {
            let i = t.checked_sub(k.first_grade)? as usize;
            (i < k.brief.grades as usize).then_some(i)
        };
        for k in &mut self.kinds {
            if let Some(i) = of(k, swap.table) {
                let table = &k.facts.grades[i * GRADE_WORDS..][..GRADE_WORDS];
                r.write_grade(swap.place, bytemuck::cast_slice(table));
            }
        }
        self.write_spaces(r);
        true
    }

    /// Writes every zone's own light, and how it is turned into colours.
    fn write_spaces(&mut self, r: &Renderer) {
        let mut shared = self.shared;
        let first = self.shared_space();
        let looks = &mut self.looks;
        *looks = Looks::default();
        for row in &mut shared {
            row.sky_ground[3] = looks.code(0, row.sky_ground[3]);
        }
        r.pools.write_spaces(first, &shared);
        self.heaven_look = looks.code(0, heaven::GLOWS);
        // Not in the order in which their files came, or the same place could look different in every opening.
        let mut open = self.tables.sits(FILE).to_vec();
        open.sort_unstable();
        for i in open {
            let k = &mut self.kinds[i as usize];
            let Some(first) = k.at.spaces() else {
                continue;
            };
            for (row, s) in k.spaces.iter_mut().zip(&k.facts.spaces) {
                let own = s.grade.checked_sub(1);
                let place = own.map_or(0, |own| self.grades.place(k.first_grade + own));
                row.sky_ground[3] = looks.code_from(place, s.sky_ground[3], k.traits.looks.glow_from());
                row.sun_col[3] = s.sun_col[3] * k.seen;
            }
            r.pools.write_spaces(first, &k.spaces);
        }
        // Last, so that they never take a look from a zone that is open.
        let kinds = self.kinds.iter().take(SHUT_SPACES as usize);
        let shut = kinds.map(|k| k.shut_row(looks));
        r.pools
            .write_spaces(first - SHUT_SPACES, &shut.collect::<Vec<_>>());
        r.write_looks(looks);
    }

    /// Shows each zone as dark as it says it is from where the camera is. Away from its borders there is nothing to do.
    fn move_seen(&mut self, r: &Renderer) {
        let first = self.first_shared - SHUT_SPACES;
        for n in 0..self.kinds.len() {
            if self.kinds[n].traits.looks.seen(0.0) == 1.0 {
                continue;
            }
            let share = self.lens_here.filter(|l| l.0 as usize == n).map_or(0.0, |l| l.1);
            let k = &mut self.kinds[n];
            let seen = k.traits.looks.seen(share);
            if seen == k.seen {
                continue;
            }
            k.seen = seen;
            for (row, s) in k.spaces.iter_mut().zip(&k.facts.spaces) {
                row.sun_col[3] = s.sun_col[3] * seen;
            }
            if let Some(first) = k.at.spaces() {
                r.pools.write_spaces(first, &k.spaces);
            }
            if n < SHUT_SPACES as usize {
                r.pools.write_spaces(first + n as u32, &[k.shut_row(&mut self.looks)]);
            }
        }
    }

    /// Makes room for the poses of movers, and says what doesn't fit.
    fn check_room(&mut self, r: &Renderer) -> Result<(), String> {
        let sizes = r.pools.sizes;
        let briefs = || self.kinds.iter().map(|k| &k.brief);
        let (places, _, blocks) = self.block_counts;
        let stills = places + blocks;
        // What every zone in the world would need, but at most what copies leave.
        let all = self.layout.places.iter();
        let all = all.map(|p| self.kinds[p.kind as usize].brief.movers);
        self.poses = Rows {
            first: stills,
            len: all
                .sum::<u32>()
                .min(sizes.poses().saturating_sub(stills)),
        };
        let all = Rows {
            first: 0,
            len: sizes.parts,
        };
        self.rooms = Rooms::new(places as usize, all, self.poses);
        self.late = vec![(0, 0.0); places as usize];
        self.warnings = self.brain.warnings().to_vec();
        self.warnings
            .extend(fits::crowded(&self.layout, &self.source.needs, &needs::budgets(None, &sizes)));
        let briefs: Vec<&Brief> = briefs().collect();
        self.warnings
            .extend(fits::rows(&self.layout, &briefs, &sizes)?);
        Ok(())
    }

    /// The row of the space that blocks of 3 x 3 zones are lit by, and zones whose file isn't open. The
    /// next is for 9 x 9.
    fn shared_space(&self) -> u32 {
        self.first_shared
    }

    /// The light of a kind's first space, which the list of kinds knows before its file is open.
    fn shut_space(&self, kind: usize) -> Option<u32> {
        let has = kind < SHUT_SPACES as usize && self.kinds[kind].brief.spaces > 0;
        has.then(|| self.first_shared - SHUT_SPACES + kind as u32)
    }

    /// Between all the zones' own light, for shapes that belong to `side` x `side` of them.
    fn mean_space(&self, side: f32) -> ZoneRow {
        let lit = self.kinds.iter().map(|k| &k.brief).filter(|b| b.spaces > 0);
        let rows = lit.map(|b| (space_row(&b.space, &b.head.bounds), b.head.bounds));
        let mut sum = [0.0f32; size_of::<ZoneRow>() / 4];
        let mut warm = 0.0;
        for (mut row, bounds) in rows {
            // How high one zone's haze stands is its own affair.
            row.box_max[1] = bounds[4];
            // A zone whose haze has one colour has it towards the sun too, and no say in the power.
            if row.sun_fog[3] > 0.0 {
                warm += 1.0;
            } else {
                row.sun_fog[..3].copy_from_slice(&row.fog[..3]);
                row.sun_fog[3] = 0.0; // a veil is for one space alone
            }
            for (to, from) in sum.iter_mut().zip(bytemuck::cast_slice::<_, f32>(&[row])) {
                *to += from / self.kinds.len() as f32;
            }
        }
        let mut row: ZoneRow = bytemuck::cast(sum);
        let [x, y, z, w] = row.sun_dir;
        let sun = glam::Vec3::new(x, y, z).normalize_or(glam::Vec3::Y);
        row.sun_dir = sun.extend(w).into();
        row.light = light_of_all(self.kinds.iter().map(|k| &k.traits.looks));
        row.amb_down[3] = 0.0;
        row.sun_fog[3] *= self.kinds.len() as f32 / f32::max(warm, 1.0);
        for k in [0, 2] {
            row.box_max[k] = side * CELL_METRES * 0.5;
            row.box_min[k] = -row.box_max[k];
        }
        row
    }

    /// The shaders that are being made just now, by zone and name.
    pub fn busy_shaders(&self, r: &Renderer) -> Vec<String> {
        let mut busy: Vec<_> = r.pipelines.scheduler().busy().collect();
        busy.dedup();
        let mut names = Vec::new();
        for k in &self.kinds {
            for (job, code) in k.facts.jobs.iter().zip(&k.codes) {
                if busy.contains(&content(job)) {
                    let code = code.as_string().unwrap_or_default();
                    names.push(format!("{}: {}", k.name, group_name(&code)));
                }
            }
        }
        names
    }

    /// The engine's own baked looks, and lists for the zones' shaders that nobody has yet.
    fn lists(&mut self, r: &mut Renderer) -> Result<(), String> {
        r.pools.write_baked_lists(self.tables.baked());
        let warm = PlacedRow {
            cluster: PlacedRow::cluster_word(whole_page(self.first_shape), 0),
            material: PlacedRow::material(0),
            ..Default::default()
        };
        r.set_lists(&Tables::all_lists(r.has_road()), warm)?;
        let copies = self.poses.first + self.poses.len;
        r.show_cut(self.brain.entries().len() as u32, copies);
        Ok(())
    }

    fn kind_here(&self) -> &Kind {
        &self.kinds[self.layout.places[self.here].kind as usize]
    }

    /// Metres to the nearest surface, near enough for the camera's speed.
    pub fn surface(&self, at: WorldPos) -> f32 {
        (at.pos.y - self.kind_here().facts.head.ground)
            .abs()
            .max(2.0)
    }

    /// The camera at the starting place of the zone in the middle.
    pub fn start(&self) -> Camera {
        let h = &self.kind_here().facts.head;
        let at = glam::Vec3::from(h.spawn) + glam::Vec3::new(0.0, 1.7, 0.0);
        let cell = self.layout.places[self.here].cell;
        Camera::new(WorldPos::new(cell, at), h.facing, 0.0)
    }

    /// The space that lights whoever is here, and the way to its sun.
    pub fn light_at(&self, at: WorldPos) -> (u32, glam::Vec3) {
        let place = self.place_at.get(&at.cell).map_or(self.here, |&p| p as usize);
        let n = self.layout.places[place].kind as usize;
        let kind = &self.kinds[n];
        let own = kind.at.spaces().and_then(|first| {
            let n = crate::looks::space_round(&kind.facts.spaces, at.pos);
            Some((first + n as u32, kind.spaces.get(n)?.sun_dir))
        });
        // The same as the land there has.
        let shut = || Some((self.shut_space(n)?, kind.brief.space.sun_dir));
        let shared = (self.shared_space(), self.shared[0].sun_dir);
        let (space, sun_dir) = own.or_else(shut).unwrap_or(shared);
        (space, glam::Vec3::from_slice(&sun_dir[..3]))
    }

    /// How small a computer's picture may get in the zone of a cell, if it says so: `fit::Pace::may_go_to`.
    pub fn least_picture(&self, cell: [i32; 2]) -> Option<f32> {
        let place = *self.place_at.get(&cell)? as usize;
        self.kinds[self.layout.places[place].kind as usize].traits.looks.least()
    }

    /// The first and last cell that hold a zone.
    pub fn places(&self) -> &[Place] {
        &self.layout.places
    }

    /// Asks the loader for solid shapes round the player, before all that one sees: see `order::GROUND`. `waits`:
    /// somebody can't go on without them.
    pub fn ask_solid(&self, ask: touch::Ask, waits: bool) {
        let rank = match waits {
            true => crate::order::GROUND,
            false => crate::order::GROUND_SOON,
        };
        self.ask_solid_by(ask, feet::ticket(ask), rank);
    }

    /// The same for the page's own inhabitants, so that both get their answers.
    pub fn ask_solid_for_folk(&self, ask: touch::Ask) {
        self.ask_solid_by(ask, feet::ticket(ask) | feet::FOLK, 0.0);
    }

    fn ask_solid_by(&self, ask: touch::Ask, ticket: u32, rank: f32) {
        let (zone, what) = match ask {
            touch::Ask::Tables { zone } => (zone, 0),
            touch::Ask::Page { zone, page } => (zone, page + 1),
        };
        let ask = Array::of5(
            &self.turn.into(),
            &ticket.into(),
            &zone.into(),
            &what.into(),
            &SOLID.into(),
        );
        ask.set(6, rank.into());
        self.loaders.ask(zone, ask);
    }

    /// The way to a loader for work without a number: `Loaders::hand`.
    #[cfg(target_arch = "wasm32")]
    pub fn hands_on(&self) -> impl FnOnce(&JsValue, &Array) -> bool + 'static {
        let loaders = self.loaders.clone();
        move |work, given| loaders.hand(work, given)
    }

    /// Asks the loader for the map of a field.
    fn ask_map(&self, ticket: u32, kind: u32, field: u32, blocks: &[u32]) {
        let ask = Array::of5(
            &self.turn.into(),
            &ticket.into(),
            &kind.into(),
            &field.into(),
            &MAP.into(),
        );
        ask.set(7, js_sys::Uint32Array::from(blocks).into());
        self.loaders.ask(kind, ask);
    }

    /// Hands over what came of that: a ticket and the bytes, if there are any.
    pub fn solid_answers(&self, mut take: impl FnMut(u32, Option<Uint8Array>)) {
        self.budget.starts(now_ms());
        let mut done = 0;
        while self.budget.goes_on(done, 1.0, now_ms) {
            let Some(a) = self.solid_inbox.borrow_mut().pop_front() else {
                break;
            };
            done += 1;
            if a.turn == self.turn {
                take(a.ticket, a.made);
            }
        }
        self.budget.stops(now_ms());
    }

    pub fn cells(&self) -> ([i32; 2], [i32; 2]) {
        let p = &self.layout.places;
        (p[0].cell, p[p.len() - 1].cell)
    }

    /// Metres of reach for each metre of error, for `View::reach`.
    pub fn reach(&self) -> f32 {
        self.brain.cfg.reach()
    }

    /// How much less that is for copies of models while not everything fits.
    pub fn soft(&self) -> [f32; 3] {
        let s = self.brain.softness_of_models();
        [s.all, s.far, s.start]
    }

    /// The skies of all kinds with a seat stay on the card, though nobody sees most of them. And of all shaders that are
    /// still to be made, those of the nearest zone go first.
    fn keep_skies(&mut self, r: &mut Renderer) {
        let frame = r.frame_number();
        for i in 0..self.tables.sits(TABLES).len() {
            let n = self.tables.sits(TABLES)[i];
            let away = self.kind_away(n);
            let k = &mut self.kinds[n as usize];
            if let Some(h) = k.sky_job() {
                r.pipelines.draw_with(h, frame);
            }
            if away <= BESIDE {
                k.keep_sky(r, k.shaders(self.own_shaders), away);
            }
        }
        let coming = r.pipelines.scheduler().counts();
        if coming.queued == 0 {
            return;
        }
        for (n, k) in self.kinds.iter().enumerate().filter(|(_, k)| !k.jobs.is_empty()) {
            k.hurry(r, self.kind_away(n as u32));
        }
    }

    /// Moves the skies to where the camera is and gives them to the renderer.
    fn move_skies(&mut self, r: &mut Renderer, at: WorldPos, dt: Option<f32>, time: f32) {
        self.keep_skies(r);
        if r.comes_softly() {
            for i in 0..self.tables.sits(SHADERS).len() {
                let n = self.tables.sits(SHADERS)[i];
                self.kinds[n as usize].come_softly(r, dt.unwrap_or(0.0));
            }
        }
        if self.jumped {
            self.skies.jump();
        }
        let (places, place_at) = (&self.layout.places, &self.place_at);
        let kind_of = |cell| Some(places[*place_at.get(&cell)? as usize].kind);
        let has_own = |cell| {
            let Some(n) = kind_of(cell) else { return Own::Nothing };
            let has_tile = |b| self.brain.tile_block(n, b).is_some();
            self.kinds[n as usize].own_sky(r, has_tile)
        };
        // Outside the world the last zone's sky stays.
        let here = places[self.here].cell;
        let from = |cell: [i32; 2]| [0, 1].map(|i| (cell[i] - at.cell[i]) as f32 * CELL_METRES);
        let [x, z] = from(here);
        let inside = [at.pos.x - x, at.pos.z - z];
        if self
            .skies
            .step(here, inside, |cell| kind_of(cell).is_some(), has_own, dt)
        {
            self.busy_at = self.last_time;
        }
        let hall = kind_of(here).map_or(0, |n| crate::looks::space_round(&self.kinds[n as usize].facts.spaces, at.pos));
        let in_hall = hall > 0;
        let step = dt.filter(|_| !self.jumped).map_or(1.0, |dt| dt.min(1.0));
        self.open = (self.open + if in_hall { -step } else { step }).clamp(0.0, 1.0);
        let first_shared = self.shared_space();
        let air = |cell| {
            let k = &self.kinds[kind_of(cell)? as usize];
            let row = k.spaces.first().copied().unwrap_or_else(|| space_row(&k.brief.space, &k.brief.head.bounds));
            let table = k.facts.spaces.first().and_then(|s| s.grade.checked_sub(1)).map(|t| t as usize * GRADE_WORDS);
            // The same light as in its middle, however dark it is from outside.
            let row = ZoneRow { sun_col: [row.sun_col[0], row.sun_col[1], row.sun_col[2], k.brief.space.sun_col[3]], ..row };
            Some(Air::of(&row, table.and_then(|at| k.facts.grades.get(at..at + GRADE_WORDS))))
        };
        let evening = |cell| self.kinds[kind_of(cell)? as usize].traits.looks.evening();
        self.heaven_row = self.heaven.step(here, inside, air, evening, dt.filter(|_| !self.jumped), time);
        let (mut shaders, mut skies_of) = ([None; SKIES], [NONE; SKIES]);
        self.sky_views = Default::default();
        (self.shafts, self.beams, self.misty) = (None, None, 0.0);
        let mut frames = [([0.0; 2], 0.0); SKIES];
        let mut wide = 0.0;
        self.contact = 0.0;
        let near = (0..9).map(|i| [i % 3 - 1, i / 3 - 1]);
        let near = near.filter_map(|[x, z]| Some((kind_of([here[0] + x, here[1] + z])?, come([x, z], inside, LENS_WAY))));
        let looks = |n: u32| &self.kinds[n as usize].traits.looks;
        let near = near.filter(|&(n, _)| looks(n).lens().is_some() || looks(n).seen(0.0) != 1.0);
        self.lens_here = near.filter(|n| n.1 > 0.0).max_by(|a, b| a.1.total_cmp(&b.1));
        // Every wood with the light of the world's air and the sun's own shadows has beams, but for what says how its own are.
        let [strength, reach, ..] = self.air[3];
        let air_beams = (strength > 0.0).then_some(gpu::beams::Beams { strength, colour: [1.0, 0.815, 0.51], aside: 0.1, reach, high: [14.0, 34.0] });
        let (mut lenses, mut suns, mut beams_sun) = ([(None, 0.0); SKIES], [(0.0, Sun::default()); SKIES], None);
        // An eye is only where the camera itself is. It and a neighbour's lens say the same thing: whoever has more of it here.
        let own = come([0, 0], inside, EYE_WAY);
        let mut eye = kind_of(here).filter(|_| self.eyes).and_then(|n| looks(n).eye(own, self.open));
        if let Some((n, share)) = self.lens_here {
            let lens = looks(n).lens();
            if lens.is_some() && share >= own {
                eye = None;
            }
            lenses[0] = (lens.filter(|_| eye.is_none()), share);
        }
        for (i, s) in self.skies.shown.iter().enumerate() {
            let Some(kind) = kind_of(s.cell).filter(|_| s.share > 0.0) else {
                continue;
            };
            let k = &self.kinds[kind as usize];
            // Until it sits, the engine's own sky in the light that its land has.
            let shut = self.shut_space(kind as usize);
            let own = k.sky().filter(|_| !s.plain);
            let space = || k.at.spaces().or(shut).unwrap_or(first_shared);
            let (space, material) = own.unwrap_or_else(|| (space(), 0));
            self.sky_views[i] = SkyView {
                space,
                material,
                from: from(s.cell),
                share: s.share,
                beyond: beyond_of(&k.brief, s.share),
                row: Default::default(),
            };
            let from = k.sky_from(if s.cell == here { hall } else { 0 });
            skies_of[i] = kind;
            shaders[i] = own.filter(|_| from != 0.0).and_then(|_| k.sky_job());
            self.heaven_row[9][i] = if shaders[i].is_some() { from } else { 0.0 };
            let shut = shut.map(|_| space_row(&k.brief.space, &k.brief.head.bounds));
            let other = shut.as_ref().unwrap_or(&self.shared[0]);
            let row = k.spaces.first().unwrap_or(other);
            self.sky_views[i].row = *row;
            let wood = ((row.fog[3] + row.sky_zenith[3] - 0.0035) / 0.0025).clamp(0.0, 1.0);
            let [_, light, mist, _] = k.traits.looks.air_of(0);
            self.misty += if mist > 0.0 { s.share * wood } else { 0.0 };
            let [x, y, z, _] = row.sun_dir;
            let sun = Sun { to: [x, y, z].into(), high: k.traits.looks.stands_high(), from: k.traits.looks.shadows_from() };
            if takes_shadows(k.traits.looks.light_of(0)) {
                suns[i] = (s.share, sun);
            }
            let strength = shafts_at(k.traits.looks.shafts(), s.share) * self.open;
            if strength > 0.0 {
                self.shafts = self.heaven.sun().map(|sun| (sun, strength));
            }
            // They go by the zone's exposure, as all its light does, and by the sun of its own shadows.
            if let Some(b) = k.traits.looks.beams(shafts_at(1.0, s.share) * self.open * row.sun_col[3], air_beams.filter(|_| wood > 0.0 && light > 0.0)) {
                self.beams = Some(b);
                beams_sun = Some(sun.to);
            }
            let frame = if self.frames { k.traits.looks.frame() } else { [0.0; 2] };
            frames[i] = (frame, s.share);
            wide += k.traits.looks.wide() * s.share;
            self.contact += k.traits.looks.contact() * s.share;
        }
        let goes_on = dt.filter(|_| !self.arrives());
        self.live.step(&suns, r.sun_read(), goes_on);
        // Until the picture has gone over to that zone's sun nobody knows where its beams are.
        self.beams = self.beams.filter(|_| beams_sun.zip(self.live.of).is_some_and(|(to, live)| to.distance(live.to) <= 1e-4));
        self.move_seen(r);
        r.set_skies(shaders, skies_of);
        let before = self.looks.sky_row();
        self.sky_look = self.looks.sky(self.heaven_look);
        let turned = self.looks.sky_row() != before;
        let framed = self.looks.frame(frames);
        let widened = self.looks.set_wide(wide);
        let other_lens = self.looks.set_lens(lenses);
        let other_eye = self.looks.set_eye(eye);
        if turned || framed || widened || other_lens || other_eye {
            r.write_looks(&self.looks);
        }
    }

    /// The skies the camera sees, and the code of their look.
    pub fn skies(&self) -> ([SkyView; SKIES], f32, gpu::rows::Heaven) {
        (self.sky_views, self.sky_look, self.heaven_row)
    }

    /// Whether that zone stands as high as one flies: then it has the picture's shadows at any height.
    pub fn stands_high(&self) -> bool {
        self.live.of.is_some_and(|s| s.high)
    }

    /// To the sun of the zone in view that takes its shadows from the shadow picture: `View::sun`.
    pub fn sun(&self) -> Option<glam::Vec3> {
        self.live.of.map(|s| s.to)
    }

    /// Which of the world's suns that is: `View::sun_number`.
    pub fn sun_number(&self) -> u32 {
        self.sun().map_or(0, |to| self.number_of(to))
    }

    /// Without `Params::own_sun` all count as one.
    fn number_of(&self, to: glam::Vec3) -> u32 {
        if !self.own_sun {
            return 1;
        }
        number_of(to, self.kinds.iter().map(|k| glam::Vec3::from_slice(&k.brief.space.sun_dir[..3])))
    }

    /// From how far things throw a shadow in that zone.
    pub fn sun_from(&self) -> f32 {
        self.live.of.map_or(gpu::sun::ABOVE, |s| s.from)
    }

    /// How much of those shadows there is, past a border less for a moment: `View::sun_there`.
    pub fn sun_there(&self) -> f32 {
        self.live.there
    }

    /// Dark lines where things meet, between two zones as much of each as of their skies: `View::contact`.
    pub fn contact(&self) -> f32 {
        self.contact
    }

    /// Shafts of sun where the camera is: `View::shafts`.
    pub fn shafts(&self) -> Option<(glam::Vec3, f32)> {
        self.shafts
    }

    /// The one air of the world where the camera is: none in a hall under the ground.
    pub fn air(&self) -> gpu::rows::Air {
        let mut air = self.air;
        [air[0][0], air[1][0], air[1][1], air[1][3], air[2][0]] = [air[0][0], air[1][0], air[1][1], air[1][3], air[2][0]].map(|n| n * self.open);
        air[2][0] *= self.misty;
        air
    }

    /// Sunbeams in the air where the camera is: `View::beams`.
    pub fn beams(&self) -> Option<gpu::beams::Beams> {
        self.beams
    }

    /// The mist in the next picture: see `View::mist`.
    pub fn mist(&self) -> Option<Mist> {
        let (from, first, amounts) = self.brain.mist()?;
        Some(Mist {
            cell: from.cell,
            eye: from.m.into(),
            first,
            amounts,
        })
    }

    /// Groups in view that would be drawn and aren't there, and the most pixels one is off by.
    #[cfg(feature = "count")]
    pub fn missing(&self) -> (u32, f32) {
        stream::check::absent(&self.brain)
    }

    pub fn config(&self) -> &Config {
        &self.brain.cfg
    }

    /// The share of their full distances that the land and copies of models keep.
    pub fn detail(&self) -> [f32; 2] {
        [self.brain.stats.quality, self.brain.quality_of_models()]
    }

    /// `Brain::shrunk`.
    pub fn shrunk(&self) -> f32 {
        self.brain.shrunk()
    }

    /// How far off zones' own shaders draw, in metres. There are no near pages beyond it.
    pub fn live_reach(&self) -> f32 {
        self.brain.live_reach()
    }

    /// `Brain::signs_far`.
    pub fn signs_far(&self) -> bool {
        self.brain.signs_far()
    }

    /// Before each `update`: where the camera looks.
    pub fn look(&mut self, dir: glam::Vec3) {
        self.brain.look(dir.into());
    }

    /// What the graphics card counted a few frames ago, by which the streamer corrects its own
    /// reckoning.
    pub fn counted(&mut self, s: &GpuSample, sizes: &gpu::rows::PoolSizes) {
        if sizes.trials.lean {
            let plants = s.made_of[0].min(s.triangles);
            // It reckons without plants of fields, and with one number of triangles for all places. Where there is no grass all else may
            // have more, and beside a meadow less. Copies are the first to be lost, so the land is always counted whole. And it goes by
            // nothing else: in the first zone four of five clusters are of copies, and while their list counted here the land came up in
            // steps of seconds, each of which shut the loading page's gate again.
            let copies = s.made_of[1].min(s.triangles - plants);
            let land = s.triangles - plants - copies;
            self.brain.drawn(0.0, sizes.told_lean(plants, land, copies, s.short > 0), false);
            self.brain.list_is_short(s.short > 0);
            return;
        }
        self.brain.drawn(s.looked_at as f32, crate::steering::told(s.triangles as f32, sizes), s.lost > 0 || s.short > 0);
    }

    /// Triangles that this view would take with nothing more than two dots off, plants of fields aside.
    pub fn wants_tris(&self) -> f32 {
        self.brain.wants_tris()
    }

    /// Which pages the card has shown lately: `Renderer::take_shown`.
    pub fn brain_showed(&mut self, words: &[u32]) {
        self.brain.showed(words);
    }

    /// What the streamer let in although a full world wouldn't, in plain words.
    pub fn warnings(&self) -> &[String] {
        &self.warnings
    }

    /// Zones that show models or their copies right now.
    /// Kinds with a seat on each rung.
    pub fn seats_taken(&self) -> [usize; RUNGS] {
        std::array::from_fn(|rung| self.tables.sits(rung).len())
    }

    /// Rows of lists that the last frame went through. It must not grow with the world.
    pub fn visited(&self) -> u32 {
        self.visited
    }

    pub fn rooms_used(&self) -> usize {
        self.rooms.used()
    }

    /// Rows of parts and of movers that they hold.
    pub fn rooms_rows(&self) -> [u32; 2] {
        let sum = |[a, b]: [u32; 2], (_, r): (usize, Room)| [a + r.parts.len, b + r.poses.len];
        self.rooms.all().fold([0; 2], sum)
    }

    /// For trials: `Config::hold`, `Config::most_copied`, `Params::lead` and `Params::behind`, if others are to hold.
    pub fn try_out(&mut self, hold: bool, most_copied: u32, lead: Option<f32>, behind: Option<f32>) {
        (self.brain.cfg.hold, self.brain.cfg.most_copied) = (hold, most_copied);
        self.brain.set_lead(lead.unwrap_or(self.lead));
        self.brain.cfg.behind_in_flight = behind.unwrap_or(self.behind);
    }

    /// For tests: every page that the streamer has on the card, for `right_pages::check`.
    #[cfg(target_arch = "wasm32")]
    pub fn should_lie(&self) -> Vec<crate::right_pages::Should> {
        let all = (0..).zip(&self.sums).filter(|(_, s)| s.0 > 0);
        all.map(|(slot, &(kib, sum, near))| crate::right_pages::Should { slot, at: page_at(&self.brain, slot), kib, sum, near }).collect()
    }

    /// The worst that came late is counted from now on.
    pub fn forget_late(&mut self) {
        self.brain.stats.late_px = 0.0;
        self.parts_asked[1] = 0;
    }

    pub fn stats(&self) -> &stream::Stats {
        &self.brain.stats
    }

    /// Which shader group has this text, counted through all kinds of zone, or -1.
    pub fn which(&self, content: u64) -> f64 {
        let hash = [content as u32, (content >> 32) as u32];
        let of = |k: &Kind| {
            let i = k.facts.jobs.iter().position(|j| j.hash == hash)?;
            Some((k.first_job + i as u32) as f64)
        };
        self.kinds.iter().find_map(of).unwrap_or(-1.0)
    }

    /// The first group that is compiling now, counted the same way.
    pub fn compiling(&self, r: &Renderer) -> f64 {
        let made = |&j: &Handle| r.pipelines.state(j) == State::Compiling;
        for &k in [TABLES, SHADERS, THROUGH, PLAIN]
            .into_iter()
            .flat_map(|r| self.tables.sits(r))
        {
            let k = &self.kinds[k as usize];
            if let Some(i) = k.jobs.iter().position(made) {
                return (k.first_job + i as u32) as f64;
            }
        }
        -1.0
    }

    /// What the streamer still has to load, slide or look at, and skies that belong here and aren't whole. 0 while
    /// standing still.
    pub fn unsettled(&self) -> u32 {
        self.brain.stats.unsettled() + self.skies.unsettled()
    }

    /// The camera has just been put here, or what one sees first is still on its way: a lens takes each such picture whole.
    pub fn arrives(&self) -> bool {
        self.jumped || !self.fit_here
    }

    /// Good enough to fly at the place where the camera was last put: the shaders of the zones around the camera are
    /// there, and nothing in view is far off. Zones further away may still be their far shapes, and open once this is
    /// true. The rest gets sharp in flight.
    /// But nobody waits for that longer than `PATIENCE`.
    /// True once, it stays so until the camera is put elsewhere.
    pub fn fit_to_fly(&mut self, r: &Renderer) -> bool {
        // A file that can't be had now may never come.
        let soon = now_ms() - self.placed_at < PATIENCE[1];
        let shows = || !self.closed_in_view().is_empty();
        let waits =
            || soon && self.some_open.get() && (!self.brain.closed_are_fit(BESIDE) || shows());
        let waits = !self.fit_here && waits();
        // Finer detail would only take the line from the zones that one waits for.
        self.brain.wait_for_zones(waits);
        let was_good = self.good_at < f64::INFINITY;
        self.brain.only_to_fly(self.only && !self.fit_here && !was_good);
        self.brain.sky_counts(if self.fit_here { 1.0 } else { self.sky });
        if waits {
            return false;
        }
        if !r.can_draw() {
            return false;
        }
        let mut good = self.brain.fit_to_fly();
        if good && !self.flown && self.keeps_rests {
            self.good_at = self.good_at.min(now_ms());
            good = !self.brain.is_still_low() || now_ms() - self.good_at > RISES_MOST;
        }
        let came = self.frames_here > 3;
        // Where nearly all is painted, and shaders are made beside the pictures, nothing is missing until then: the
        // sky is a plain one, and leaves are painted too.
        let looks = !self.fit_here && came && (r.makes_aside() && self.own_shaders != Shaders::All || self.has_near_shaders(r));
        self.fit_here = self.fit_here
            || looks && (good || self.idle_for > NO_MORE[0])
            || came && self.waited_enough()
            // From the first step on it is a flight like any other.
            || self.let_go && self.has_moved;
        self.let_go |= self.flown && !self.fit_here && looks && self.brain.stands_near(NEAR_M);
        let waited = now_ms() - self.placed_at > UNSEEN_MOST && self.brain.stands_on_something();
        self.street_here = self.unseen && (self.street_here || came && self.has_near_shaders(r) && (waited || self.brain.stands_near(UNSEEN_M)));
        self.flown |= self.fit_here;
        self.brain.flies(self.fit_here);
        self.fit_here
    }

    /// Whether the player may go on after a jump: also before the view is good enough, once all is there within `NEAR_M`. Until
    /// they do, loading goes on as if they still waited, so that the view gets there no later. Ask it after `fit_to_fly`.
    pub fn lets_go(&self) -> bool {
        self.fit_here || self.let_go
    }

    /// The kinds that the first picture shows large and that aren't open, the worst first.
    fn closed_in_view(&self) -> Vec<u32> {
        self.brain.closed_in_view(self.shown, &far_errors(&self.layout))
    }

    fn waited_enough(&self) -> bool {
        let since = self.all_here_at.get().max(self.placed_at);
        now_ms() - since > PATIENCE[!self.brain.stands_on_something() as usize]
    }

    /// Whoever has a seat has all of it, down to the shaders.
    fn has_shaders(&self, r: &Renderer) -> bool {
        self.has_shaders_within(r, f32::MAX)
    }

    /// The same for the zones beside the camera. Those further away show their baked look until their own shaders
    /// are ready, as all do that have no seat. Where the painted look is all that most things have, only for the zone that
    /// the camera is in: a phone makes one after another, each in 1 to 3 s.
    fn has_near_shaders(&self, r: &Renderer) -> bool {
        self.has_shaders_within(r, if self.own_shaders == Shaders::All { BESIDE } else { 0.0 })
    }

    fn has_shaders_within(&self, r: &Renderer, metres: f32) -> bool {
        let done = |&j: &Handle| matches!(r.pipelines.state(j), State::Ready | State::Dropped);
        let mut kinds = [TABLES, SHADERS, THROUGH, PLAIN].into_iter().flat_map(|r| self.tables.sits(r));
        // How far a kind is takes a look at every place of the world, so that is asked only of one that isn't done.
        self.tables.calm()
            && kinds.all(|&k| self.kinds[k as usize].jobs.iter().all(done) || self.kind_away(k) > metres)
    }

    /// In how many metres the camera would be in a zone of this kind.
    fn kind_away(&self, kind: u32) -> f32 {
        let Some(at) = self.last_at else {
            return 0.0;
        };
        let places = self.layout.places.iter().filter(|p| p.kind == kind);
        let away = places.map(|p| {
            let from = |k: usize| (p.cell[k] - at.cell[k]) as f32 * CELL_METRES;
            let [x, z] = [(0, at.pos.x), (1, at.pos.z)]
                .map(|(k, v)| ((v - from(k)).abs() - CELL_METRES / 2.0).max(0.0));
            x.hypot(z)
        });
        away.fold(f32::MAX, f32::min)
    }

    /// True once nothing more is on its way for this view, and that for a while: after a jump
    /// the streamer needs a few frames to ask for everything, and its steering comes in steps.
    pub fn settled(&self, r: &Renderer) -> bool {
        self.last_time - self.busy_at >= CALM && self.frames_here > 3 && r.can_draw() && self.has_shaders(r)
    }

    /// What should stand in the picture and isn't drawn: only looked for on lean computers.
    pub fn left_out(&self) -> stream::Left {
        self.brain.left_out()
    }

    /// Something lies over the picture, or no longer.
    pub fn is_unseen(&mut self, is: bool) {
        self.unseen = is;
        self.brain.is_unseen(is);
    }
    /// Whether a still picture over this one may go: what lies further off gets sharp in flight. Never true without one. Ask it after `fit_to_fly`.
    pub fn has_street(&self) -> bool {
        self.street_here
    }

    /// Whether what one stands among is still on its way behind a still picture. On lean computers nothing is drawn meanwhile. The driver
    /// then gives back what it held for the place before, and has not to find room for drawing in the same second as for all that is new.
    /// Not before the first picture of all: there no old place can go, and the page would only start that much later.
    pub fn comes_in(&self) -> bool {
        self.unseen && !self.street_here && now_ms() - self.placed_at < HELD_MOST
    }

    /// The camera was put elsewhere, and the device is another one: trip.rs. So the next picture is a jump, however long that took.
    pub fn starts_over(&mut self) {
        (self.last_eye, self.placed_at) = (None, now_ms());
    }

    /// Is the picture still coming together after a jump? Nobody has seen this place yet.
    pub fn settles(&self) -> bool {
        !self.brain.is_settled()
    }

    /// Call it before each frame that will be drawn, and only then: the streamer counts its
    /// frames against the graphics card's.
    ///
    /// `now` is the real clock, `time` the one of the picture, which may be put back, and `clock` that of all that has a path, in seconds.
    ///
    /// `eye` is where detail is judged from: the camera, but for tests.
    ///
    /// `early`: the picture is to be sent first, so all that is only for the next one waits for `update_rest`, which has to
    /// come right after it. Not after a jump: there the picture needs what is chosen now.
    pub fn update(
        &mut self,
        r: &mut Renderer,
        [at, eye]: [WorldPos; 2],
        [now, time, clock]: [f64; 3],
        parts: &mut Parts,
        early: bool,
    ) {
        let dt = (now - self.last_time) as f32;
        let step = self.last_eye.map_or(glam::Vec3::ZERO, |l| eye.from(l));
        // Further than any flight could take it: somebody has put the camera elsewhere.
        let jump = self.last_eye.is_none() || step.length() > 2500.0 * dt.max(0.004);
        let early = early && !jump;
        if !early {
            self.hear(at);
        }
        self.jumped = jump;
        let before = std::mem::replace(&mut self.time, time as f32);
        for i in crate::shown::put_back(&mut self.late, before, self.time) {
            r.pools.write_cells(i as u32, &[self.cell_row(i)]);
        }
        self.frames_here = if jump { 0 } else { self.frames_here + 1 };
        self.fit_here &= !jump;
        self.let_go &= !jump;
        self.street_here &= !jump;
        self.has_moved = !jump && (self.has_moved || step != glam::Vec3::ZERO);
        if jump {
            self.placed_at = now_ms();
        }
        let vel = if jump || dt <= 0.0 {
            glam::Vec3::ZERO
        } else {
            step / dt
        };
        if self.last_at.is_none_or(|l| l.cell != at.cell) {
            let place = self.place_at.get(&at.cell);
            self.here = place.map_or(self.here, |&i| i as usize);
            let k = &self.kinds[self.layout.places[self.here].kind as usize];
            if self.pieces && k.far_with_near {
                self.brain.cfg.page_limit = if k.traits.coarse_on_phones { self.few_pages } else { self.brain.cfg.page_slots };
            }
            self.look_who_is_near(at.cell, &r.pools.sizes);
            self.measure_grades(at.cell);
        }
        if self.grades_wait {
            self.load_grade(r);
        }
        self.open_pages(r);
        (self.last_at, self.last_eye, self.last_time) = (Some(at), Some(eye), now);
        let step = Step { at, eye, now, clock, dt, vel, jump };
        if !early {
            self.stream(r, step, parts);
        }
        self.move_things(r, clock);
        let known = !self.still && self.skies.shown[0].share > 0.0;
        self.move_skies(r, at, known.then_some(dt.clamp(0.0, 0.1)), time as f32);
        if early {
            self.rest = Some(step);
        } else {
            self.look_for_floors(r, at);
        }
    }

    /// The rest of `update` with `early`: what came in, and what is drawn and loaded from the next picture on. The graphics
    /// card draws the one before in the meantime.
    pub fn update_rest(&mut self, r: &mut Renderer, parts: &mut Parts) {
        let Some(step) = self.rest.take() else { return };
        self.hear(step.at);
        self.stream(r, step, parts);
        self.look_for_floors(r, step.at);
    }

    /// Takes what the loaders have sent, as far as there is time.
    fn hear(&mut self, at: WorldPos) {
        let took = self.budget.begin();
        #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
        crate::native::loading_took(took);
        #[cfg(target_arch = "wasm32")]
        let _ = took;
        self.budget.starts(now_ms());
        self.take_answers();
        self.take_opened(at);
        self.budget.stops(now_ms());
        if !self.budget.is_endless() {
            let most = self.budget.most_copies().saturating_mul(PAGE_BYTES);
            let [frame, open] = self.most_bytes.map(|b| b.min(most));
            (self.brain.cfg.frame_bytes, self.brain.cfg.open_bytes) = (frame, open);
        }
        if let Some([rate, answer]) = self.line_brings.take() {
            self.brain.line_brings(rate, answer);
        }
    }

    /// Chooses what is drawn and what is loaded, and copies what came to the graphics card.
    fn stream(&mut self, r: &mut Renderer, step: Step, parts: &mut Parts) {
        let Step { at, eye, now, clock, dt, vel, jump } = step;
        // Pictures under way still need the pages of before. Early or not, this counts at most all but one of them as done.
        let done = self.brain.frame.saturating_sub(r.in_flight() as u32);
        let is_swift = self.swift < 1.0 && vel.length() > SWIFT[!self.is_swift as usize];
        if is_swift != self.is_swift && !jump {
            self.is_swift = is_swift;
            let share = self.rows_share();
            set_picture(&mut self.brain, r.size(), self.most_rows, share);
            // Quicker than for another canvas: nobody sees it in such flight, and whoever stops wants to look.
            let seconds = if is_swift { SWIFT_S } else { self.regain };
            self.slides = true;
            let cfg = &mut self.brain.cfg;
            let quick = 1.1 * std::f32::consts::LN_2 / seconds;
            (cfg.coarser_per_s, cfg.finer_per_s) = (quick, quick);
        } else if self.slides && !self.brain.slides() {
            self.slides = false;
            let usual = Config::laptop();
            (self.brain.cfg.coarser_per_s, self.brain.cfg.finer_per_s) = (usual.coarser_per_s, usual.finer_per_s);
        }
        let began = now_ms();
        if r.pools.sizes.trials.lean {
            let done = r.submits_done();
            let sent = done + r.in_flight();
            if jump && self.unseen {
                self.under_way.jumped(sent, began);
            }
            // 0 would be no limit. Less than a page is none.
            self.brain.cfg.most_copied = self.under_way.room(r.pools.written(), sent, done, began).max(1);
        }
        self.brain.update(&FrameInput {
            cam: stream_pos(eye),
            vel: vel.into(),
            surface: self.surface(eye),
            now,
            clock,
            gpu_done: done,
            pose_bytes: self.pose_bytes.min(self.brain.cfg.frame_bytes / 2),
            jump,
        });
        self.brain.took(((now_ms() - began) * 1.0e6) as f32);
        parts.was(part::STREAM, now_ms());
        let s = &self.brain.stats;
        let under_way = s.in_flight.saturating_sub(s.lost_pages);
        let idle = under_way == 0 && self.brain.copies().is_empty();
        self.idle_for = if idle && !jump {
            self.idle_for + dt.clamp(0.0, 0.1)
        } else {
            0.0
        };
        if jump || self.unsettled() > 0 && self.idle_for < NO_MORE[1] {
            self.busy_at = now;
        }
        self.look_after_workers(dt);
        let s = &self.brain.stats;
        let comes = now_ms() - self.line_at.get() < 2_000.0;
        let stuck = under_way > 0 && self.brain.copies().is_empty() && !comes;
        self.stuck_for = if stuck {
            self.stuck_for + dt.clamp(0.0, 0.1)
        } else {
            0.0
        };
        if self.stuck_for > STUCK {
            self.stuck_for = 0.0;
            let left = s.in_flight + s.queued;
            let says = format!("nothing has loaded for {STUCK} s, and {left} groups are missing");
            r.gpu.errors.borrow_mut().add(says);
        }
        if r.pools.sizes.trials.lean {
            self.brain.look_for_left(self.full_from);
        }
        let copies = budget::piece("copies");
        let began = now_ms();
        self.budget.starts(began);
        // A hair more or less is still the same picture.
        for &t in self.brain.drops() {
            self.loaders.give_up(self.turn, t);
            self.came.let_go(t);
            // Some of its tiles may lie in a whole picture already, and nobody says of those that they leave.
            let Asked { kind, what, tiles } = self.asked_of[t as usize % TICKETS];
            for tile in (what..what + stream::meta::MAX_PAGES as u32).take_while(|_| tiles) {
                if self.wholes.left(kind, tile) {
                    r.pools.drop_whole(kind);
                }
                self.smalls.iter_mut().for_each(|s| s.left(kind, tile));
            }
        }
        for c in self.brain.copies() {
            let Some(made) = self.came.get(c.ticket) else {
                r.gpu
                    .errors
                    .borrow_mut()
                    .add("the streamer copied something nobody holds".into());
                continue;
            };
            if c.tiles {
                let from = c.part as u32 * TILE_BYTES;
                let Asked { kind, what: first, .. } = self.asked_of[c.ticket as usize % TICKETS];
                let facts = &self.kinds[kind as usize].facts;
                let tile = first + c.part as u32;
                if let Some((w, at)) = facts.whole().and_then(|w| Some((w, w.place(tile)?))) {
                    if self.wholes.came(kind, w, tile)
                        && let Err(e) = r.pools.make_whole(&r.gpu, kind, w.tiles)
                    {
                        r.gpu.errors.borrow_mut().add(e);
                    }
                    r.pools.write_whole_from(kind, at, made.bytes(), from);
                    continue;
                }
                if let Some(smalls) = &mut self.smalls {
                    let parts = smalls.came(kind, facts, tile);
                    if let Err(e) = r.pools.make_small(&r.gpu, smalls.room()) {
                        r.gpu.errors.borrow_mut().add(e);
                    }
                    parts.iter().for_each(|(layer, part)| r.pools.write_small_from(*layer, part, made.bytes(), from));
                }
                let numbers = facts.holds_numbers(tile);
                match self.numbers.came(c.slot, numbers) {
                    Some(place) => {
                        if let Err(e) = r.pools.make_numbers(&r.gpu, self.numbers.room()) {
                            r.gpu.errors.borrow_mut().add(e);
                        }
                        r.pools.write_numbers_from(place, made.bytes(), from);
                    }
                    None if numbers => {} // no place left, as the table will say
                    None => r.pools.write_tile_from(c.slot, made.bytes(), from),
                }
            } else {
                let from = PAGES_AT as u32 + c.part as u32 * PAGE_BYTES;
                let stamp = made.stamp(c.part as u32);
                // Only what it has: next to it lies another page.
                r.pools.write_page_from(page_at(&self.brain, c.slot), made.bytes(), from, stamp.kib as u32 * 1024);
                #[cfg(target_arch = "wasm32")]
                if let Some(s) = self.sums.get_mut(c.slot as usize) {
                    let mut words = vec![0u32; stamp.kib as usize * 256];
                    made.bytes().subarray(from, from + stamp.kib as u32 * 1024).copy_to(bytemuck::cast_slice_mut(&mut words));
                    *s = (stamp.kib, crate::right_pages::sum(&words), None);
                }
                self.page_part[c.slot as usize] = match stamp.what {
                    w if w == PageUse::Model as u32 => stamp.part,
                    w if w == PageUse::Copies as u32 => COPIES,
                    _ => NO_PART,
                };
                let is_copies = stamp.what == PageUse::Copies as u32;
                let kind = self.asked_of[c.ticket as usize % TICKETS].kind;
                let page = is_copies.then_some([kind, stamp.number]);
                self.pushed.came(c.slot, page);
            }
            if c.last {
                self.came.done(c.ticket);
            }
        }
        let copied = now_ms();
        drop(copies);
        self.budget.copied(self.brain.copies().len() as u32, copied - began);
        for (slot, byte, words) in self.pushed.due() {
            let at = page_at(&self.brain, slot);
            r.pools.write_in_page(at, byte, words);
            r.pools.write_in_page(at, WIDE_AT, &[WIDE.to_bits()]);
        }
        parts.was(part::PAGES, now_ms());
        let seats = [FILE, PLANTS].map(|rung| self.tables.sits(rung).len() as u32);
        self.visited = seats[0] + seats[1];
        if self.seat(r) {
            self.busy_at = now;
        }
        self.write_tiles(r);
        self.budget.stops(now_ms());
        for &i in self.tables.sits(FILE) {
            let k = &mut self.kinds[i as usize];
            let mips = k.facts.head.picture;
            let Some(first) = k.at.spaces().filter(|_| mips[0] != NONE) else {
                continue;
            };
            let shows = self.brain.picture(i, mips);
            if k.spaces.iter().any(|s| s.box_max[3] != shows) {
                k.spaces.iter_mut().for_each(|s| s.box_max[3] = shows);
                r.pools.write_spaces(first, &k.spaces);
            }
        }
        // Plants show once the picture that cuts them out is there.
        for &i in self.tables.sits(PLANTS) {
            let k = &mut self.kinds[i as usize];
            for n in 0..k.spread.len() {
                let mut needs = k.facts.field_blocks.iter().filter(|b| b[0] == n as u32);
                let there = needs.all(|b| self.brain.tile_block(i, b[1]).is_some());
                let share = plants::spread(k.spread[n], there, dt);
                if share != k.spread[n] {
                    k.spread[n] = share;
                    k.spread_field(&r.pools, n, share);
                    self.busy_at = now;
                }
            }
        }
        for n in self.brain.near_changes() {
            // The page may have gone again since.
            let at = page_at(&self.brain, n.slot);
            if at != NONE {
                let near = near_page(&self.brain, n.near, n.far);
                r.pools.write_in_page(at, NEAR_AT, &[near]);
                if let Some(s) = self.sums.get_mut(n.slot as usize) {
                    s.2 = Some(near);
                }
            }
        }
        parts.was(part::TABLES, now_ms());
        self.send_entries(r);
        self.tell_line(at);
        for a in self.brain.asks() {
            let tiles = if a.tiles { a.pages as u32 } else { 0 };
            let near = match a.tiles {
                true => (r.gpu.blocks == Blocks::Bc7) as u32,
                false => (u32::from(r.gpu.setup.tight) * crate::loader::TIGHT) | if a.near { a.first_page } else { 0 },
            };
            let ask = Array::of5(
                &self.turn.into(),
                &a.ticket.into(),
                &a.content.into(),
                &a.what.into(),
                &tiles.into(),
            );
            ask.set(5, near.into());
            // What the picture lacks now comes first, the worst of it before the rest.
            // Until one can fly, what nobody sees goes with it: whoever turns round at take-off must see no holes.
            let rank = match a.px > 0.0 {
                true => -a.px,
                false if self.fit_here && a.due_in <= 0.0 => UNSEEN,
                false => a.due_in,
            };
            ask.set(6, rank.into());
            self.asked_of[a.ticket as usize % TICKETS] = Asked { kind: a.content, what: a.what, tiles: a.tiles };
            self.loaders.ask(a.content, ask);
        }
        for s in self.brain.sooner() {
            self.loaders.sooner([self.turn, s.ticket], -s.px);
        }
        self.order_lists(r);
        parts.was(part::LIST, now_ms());
    }

    fn look_for_floors(&mut self, r: &Renderer, at: WorldPos) {
        // Not before one can fly: all that is needed for that comes first.
        let looks = self.brain.frame.is_multiple_of(FLOORS_EVERY) || self.floors.has_come();
        if self.floors.is_on() && self.fit_here && looks {
            self.bring_floors(r, at);
        }
    }

    /// What the page's report has to say about a floor that came, once.
    pub fn floor_wrong(&mut self) -> Option<String> {
        self.floors.take_wrong()
    }

    /// The pictures of floors of the zones near by come, one after another.
    fn bring_floors(&mut self, r: &Renderer, at: WorldPos) {
        let cells = (-1..=1).flat_map(|x| (-1..=1).map(move |z| [at.cell[0] + x, at.cell[1] + z]));
        let mut near: Vec<(f32, u32)> = Vec::new();
        for cell in cells {
            let Some(kind) = self.kind_at(cell).filter(|&k| self.kinds[k as usize].is_open) else {
                continue;
            };
            let from = |k: usize| (cell[k] - at.cell[k]) as f32 * CELL_METRES;
            let out = |k: usize, v: f32| ((v - from(k)).abs() - CELL_METRES / 2.0).max(0.0);
            near.push((out(0, at.pos.x).hypot(out(1, at.pos.z)), kind));
        }
        near.retain(|n| n.0 < floors::NEAR);
        near.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut kinds: Vec<u32> = Vec::new();
        for (_, k) in near {
            if !kinds.contains(&k) {
                kinds.push(k);
            }
        }
        let about = |k: u32| (self.kinds[k as usize].name.clone(), self.kinds[k as usize].brief.hash);
        let came = self.floors.step(&kinds, about);
        if let Some(grain) = self.floors.take_grain().and_then(format::coder::grain::read) {
            (0..).zip(grain.tiles).for_each(|(n, tile)| r.pools.write_grain(n, tile));
        }
        let Some(came) = came else { return };
        if let Some(left) = came.left {
            self.kinds[left as usize].wear(r, None, self.tables.painted());
        }
        if let Some(floor) = format::coder::floor::read(&came.file) {
            r.pools.write_floor(came.worn.layer, floor.blocks);
            self.kinds[came.kind as usize].wear(r, Some(came.worn), self.tables.painted());
        }
    }

    /// Tells the worker that downloads where the camera is, so that it can load ahead.
    fn tell_line(&mut self, at: WorldPos) {
        let now = now_ms();
        let s = &self.brain.stats;
        let is_whole = self.fit_here && s.near_px.iter().chain(&s.seen_px).all(|&px| px == 0.0);
        self.whole_since = match is_whole {
            true => self.whole_since.min(now),
            false => f64::INFINITY,
        };
        let stage = match self.fit_here {
            false => Stage::Opens,
            true if now - self.whole_since < SHARP => Stage::Flies,
            true => Stage::Sharp,
        };
        let still = match self.last_time - self.busy_at >= CALM {
            true => self.kinds.iter().filter(|k| k.is_open).count() as u32,
            false => 0,
        };
        let time = (now - self.told_at) / 1000.0;
        // Each new stage is said at once: the other zones wait for the flight. So is that it stands still: PLAY waits for it.
        // And so is a jump: whoever waits there must not go by what was said of the place before.
        if time < 0.5 && !self.jumped && self.told_stage == stage && still <= self.told_still {
            return;
        }
        (self.told_stage, self.told_still) = (stage, still);
        let from = |p: WorldPos| {
            let [x, z] = p.cell.map(|c| c as f32 * CELL_METRES);
            p.pos + glam::Vec3::new(x, 0.0, z)
        };
        let eye = from(at);
        let speed = self
            .told_from
            .map_or(0.0, |old| (eye - from(old)).length() / time as f32);
        (self.told_at, self.told_from, self.speed) = (now, Some(at), speed);
        // Once one can fly, all open anyway.
        let shown = match self.fit_here {
            true => Vec::new(),
            false => self.closed_in_view(),
        };
        let news = eye_out(eye.into(), speed.min(1_000.0), stage, still, &shown);
        self.loaders.tell_first(&news);
        let near = Some((at.cell, self.keep_open));
        if self.told_near != near {
            self.told_near = near;
            self.tell_near(at.cell);
        }
    }

    /// Tells every loader which kinds stand in the 3 x 3 cells round the camera.
    fn tell_near(&self, [x, z]: [i32; 2]) {
        let cells = (0..9).map(|i| [x + i % 3 - 1, z + i / 3 - 1]);
        let places = cells.filter_map(|cell| self.place_at.get(&cell));
        let kinds = places.map(|&place| self.layout.places[place as usize].kind);
        let kinds: Vec<u32> = kinds.collect();
        self.loaders.tell_all(near_out(self.keep_open, &kinds));
    }

    /// Names the plants near the camera for the next frame. `planes` as in `FrameRow`.
    /// `detail` is where detail is judged from, as in `View::detail_from`.
    pub fn grow(
        &mut self,
        r: &mut Renderer,
        at: WorldPos,
        detail: glam::Vec3,
        planes: [[f32; 4]; 5],
        px: f32,
        more: f32,
    ) {
        (self.planes, self.px) = (planes, px);
        self.jobs.clear();
        self.plants_lost = 0;
        // No field reaches further than a zone.
        for away in (0..9).map(|n| [n % 3 - 1, n / 3 - 1]) {
            let cell = [0, 1].map(|k| at.cell[k] - away[k]);
            let Some(&i) = self.place_at.get(&cell) else {
                continue;
            };
            let p = &self.layout.places[i as usize];
            let k = &self.kinds[p.kind as usize];
            let Some(first_field) = k.at.fields() else {
                continue;
            };
            let moved = glam::Vec3::new(away[0] as f32, 0.0, away[1] as f32) * CELL_METRES;
            let at = at.pos + moved;
            let eye = Eye {
                at,
                detail,
                planes,
                more,
            };
            let mut first = 0;
            let maps = k.at.maps().filter(|_| self.tables.near_only());
            let mut map = 0..0;
            for (n, f) in k.facts.fields.iter().enumerate() {
                map = map.end..map.end + maps::blocks([f.w, f.h]) as usize;
                let (_, size) = plants::grid(f);
                let count = (size[0] * size[1]) as usize;
                let tiles: &[Tile] = &k.facts.field_tiles[first..first + count];
                first += count;
                if k.spread[n] <= 0.0 {
                    continue;
                }
                let f = &FieldRow {
                    reach: f.reach * k.spread[n],
                    ..*f
                };
                let row = (first_field + n as u32, i);
                let has = |tile| maps.is_none_or(|m| patches::has_tile(f, &m[map.clone()], tile));
                self.plants_lost += plants::blocks(f, tiles, &eye, row, has, &mut self.jobs);
            }
        }
        r.grow(&self.jobs);
    }

    pub fn plant_blocks(&self) -> u32 {
        self.jobs.len() as u32
    }

    /// A loader that died would leave what it was asked for open for ever. If nobody can take over, that
    /// ends the flight, with a word and a button on the screen.
    fn look_after_workers(&self, dt: f32) {
        let comes = now_ms() - self.line_at.get() < 2_000.0;
        // What the picture needs from the line is work for all loaders, and so is a flight.
        let needs = comes && self.all_here_at.get().is_infinite();
        // Nor may one end that still owes a zone its plants: whoever does its work afterwards opens that zone without a word.
        let owes = self.kinds.iter().any(|k| k.is_open && k.is_bare);
        let hurry = needs || owes || !self.fit_here || self.speed > HURRY;
        if let Some(why) = self.loaders.look_after(dt.clamp(0.0, 0.1), comes, hurry) {
            let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
            let _ = scope.post_message(&gpu::js::obj(&[("error", why.into())]));
        }
    }

    /// Takes what has come, as far as there is time in this picture.
    fn take_answers(&mut self) {
        let _piece = budget::piece("answers");
        let mut done = 0;
        while self.budget.goes_on(done, budget::ANSWERS, now_ms) {
            let Some((ticket, made)) = self.came.next(self.turn) else {
                return;
            };
            done += 1;
            let (brain, kinds) = (&mut self.brain, &self.kinds);
            let Some(made) = made else {
                brain.arrived(ticket, None);
                continue;
            };
            made.head(|head| match head {
                None => brain.arrived(ticket, Some(Record::default())),
                Some(h) => {
                    let kind = brain.content_of(ticket).map(|k| &kinds[k as usize]);
                    if let Some([through, solid]) = kind.and_then(|k| k.wears_far.as_ref()) {
                        brain.keeps_look(ticket, h.wears_any(through), h.glows(solid));
                    }
                    let own = kind.and_then(|k| k.wears_own.as_ref());
                    let h = match own {
                        Some(own) => h.near_only_for(own),
                        None => h,
                    };
                    let sizes: Vec<u8> = (0..made.pages()).map(|i| made.stamp(i).kib).collect();
                    brain.arrived_sized(ticket, Some(h.record()), h.coarser(), &sizes);
                }
            });
            self.came.hold(ticket, made);
        }
    }

    /// Sends the entries that changed, neighbours together, and gives zones their rooms.
    fn send_entries(&mut self, r: &Renderer) {
        self.changed.clear();
        self.changed.extend_from_slice(self.brain.changed());
        self.changed.sort_unstable();
        for &id in &self.changed {
            let e = self.brain.entries()[id as usize];
            let shows = e.kind == PAGE && e.slot != NO_SLOT;
            let new = if shows { e.cell } else { NO_ENTRY };
            let old = std::mem::replace(&mut self.opens[id as usize], new);
            for (place, more) in [(new, true), (old, false)] {
                if new == old || place == NO_ENTRY {
                    continue;
                }
                if self.opened[place as usize] == 0 && !self.active.contains(&(place as u32)) {
                    self.active.push(place as u32);
                }
                let n = &mut self.opened[place as usize];
                let was = *n;
                *n = if more { was + 1 } else { was - 1 };
                if was == 0 || *n == 0 {
                    r.pools
                        .write_cells(place as u32, &[self.cell_row(place as usize)]);
                }
            }
            // Only models and their copies need a room. Hundreds of zones show, and nearly all
            // of them are one far shape.
            let part = match shows {
                true => self.page_part[e.slot as usize],
                false => NO_PART,
            };
            let new = if part == NO_PART {
                NO_PART
            } else {
                e.cell as u32 | (self.step_of(e.cell as usize, part) as u32) << 16
            };
            let old = std::mem::replace(&mut self.showed[id as usize], new);
            let on = |n: u32| ((n & 0xffff) as usize, (n >> 16) as usize);
            if old != NO_PART {
                let (place, step) = on(old);
                self.pages_on[place][step] -= 1;
            }
            if new != NO_PART {
                let (place, step) = on(new);
                self.pages_on[place][step] += 1;
            }
        }
        let mut active = std::mem::take(&mut self.active);
        self.visited += 2 * active.len() as u32;
        active.retain(|&i| {
            let i = i as usize;
            if self.parts_wanted(i).is_none() && self.rooms.of(i).is_some() {
                self.leave_room(r, i);
            }
            self.opened[i] > 0
        });
        self.active = active;
        self.share_rooms(r);
        self.whole_to = self.trees_there();
        let (places, threes, blocks) = self.block_counts;
        let mut left = &self.changed[..];
        while let Some(&first) = left.first() {
            let mut n = 1;
            while n < left.len() && left[n] - left[n - 1] <= GAP {
                n += 1;
            }
            let range = first as usize..=left[n - 1] as usize;
            let rows = self.brain.entries()[range].iter();
            self.rows.clear();
            self.rows
                .extend(rows.map(|e| entry_row(e, entry_page(&self.brain, e), places, threes, blocks)));
            r.pools.write_entries(first, &self.rows);
            left = &left[n..];
        }
    }

    fn facts_of(&self, place: usize) -> &Facts {
        &self.kinds[self.layout.places[place].kind as usize].facts
    }

    /// The first of the zone's `part_steps` that has this part.
    fn step_of(&self, place: usize, part: u32) -> usize {
        let steps = self.facts_of(place).head.part_steps;
        steps.iter().position(|&s| part < s).unwrap_or(0)
    }

    /// How many parts the pages that are on need, or `None` without any, or without a seat for models.
    fn parts_wanted(&self, place: usize) -> Option<u32> {
        self.kinds[self.layout.places[place].kind as usize]
            .at
            .models?;
        let step = self.pages_on[place].iter().rposition(|&n| n > 0)?;
        Some(self.facts_of(place).head.part_steps[step])
    }

    /// Up to so many metres every tree is there that a plain shape stands in for from afar: `stream::fulls`. The streamer knows
    /// what is loaded. Here is what the card leaves out all the same, in `place` of cut_copies.wgsl: a model whose parts have
    /// no room in its zone, and one that is only just growing in because they got it late.
    fn trees_there(&mut self) -> f32 {
        let (kinds, places, rooms, late, time) = (&self.kinds, &self.layout.places, &self.rooms, &self.late, self.time);
        let there = |place: u32, model: u32| {
            let i = place as usize;
            let (Some(room), Some(m)) = (rooms.of(i), kinds[places[i].kind as usize].facts.models.get(model as usize)) else {
                return false;
            };
            let (end, (from, came)) = (m.first_part + m.parts, late[i]);
            end <= room.parts.len && !(from != 0 && end >= from && (0.0..LATE_S).contains(&(time - came)))
        };
        self.brain.whole_to(there, self.still)
    }

    /// Gives rooms to the zones that want one or a larger one, and writes only what that changes.
    fn share_rooms(&mut self, r: &Renderer) {
        let mut wants = std::mem::take(&mut self.wants);
        wants.clear();
        let mut asked = 0;
        for &i in &self.active {
            let place = i as usize;
            let Some(parts) = self.parts_wanted(place) else {
                continue;
            };
            asked += parts;
            if self
                .rooms
                .of(place)
                .is_none_or(|room| room.parts.len < parts)
            {
                let poses = self.facts_of(place).movers.len() as u32;
                let away = self.cells_away(place);
                // As in cut_copies.wgsl.
                let (late, came) = self.late[place];
                let slides = late > 0 && (0.0..LATE_S).contains(&(self.time - came));
                wants.push(Want {
                    place: i,
                    away,
                    parts,
                    poses,
                    slides,
                });
            }
        }
        self.parts_asked = [asked, asked.max(self.parts_asked[1])];
        Rooms::nearest_first(&mut wants);
        // The same question gets the same answer. High up, where not all fit, that is every picture.
        if !self.news.later && self.asked.0 == self.rooms.moves && self.asked.1 == wants {
            self.wants = wants;
            return;
        }
        let mut rooms = std::mem::replace(
            &mut self.rooms,
            Rooms::new(0, Rows::default(), Rows::default()),
        );
        let mut news = std::mem::take(&mut self.news);
        if self.jumped {
            rooms.forgive();
            news.without.clear();
        }
        rooms.share(
            &wants,
            self.last_time,
            if self.jumped { u32::MAX } else { ROOM_BYTES },
            |i| self.cells_away(i),
            |i| self.parts_wanted(i).unwrap_or(0),
            &mut news,
        );
        self.rooms = rooms;
        self.no_room = news.without.len() as u32;
        if !self.jumped {
            self.sent_away += news.gone.len() as u32;
            let seen = news
                .gone
                .iter()
                .filter(|&&i| self.may_see_models(i as usize));
            self.sent_away_seen += seen.count() as u32;
            self.came_late += news.took.iter().filter(|t| t.late_from.is_some()).count() as u32;
        }
        for &i in &news.less {
            r.pools.write_cells(i, &[self.cell_row(i as usize)]);
        }
        for &Took {
            place,
            room,
            late_from,
            grew,
        } in &news.took
        {
            let i = place as usize;
            // Late models grow in. For pictures that are compared the time stands still.
            self.late[i] = match late_from {
                Some(from) if !self.still => (from + 1, self.time),
                _ => (0, 0.0),
            };
            // Nobody has to write its parts: `PartRow`.
            r.pools.write_cells(place, &[self.cell_row(i)]);
            if !grew {
                self.pose_movers(r, i, room);
            }
        }
        self.given[0] += news.took.len() as u64;
        self.given[1] += news.took.iter().filter(|t| t.grew).count() as u64;
        self.given[2] += news.bytes as u64;
        self.news = news;
        self.wants = std::mem::replace(&mut self.asked.1, wants);
        self.asked.0 = self.rooms.moves;
    }

    /// Is it in the last frame's picture, and may one of its models be larger than `SEEN_PX`? It says so
    /// rather too often: a model may stand anywhere in its zone.
    fn may_see_models(&self, place: usize) -> bool {
        let (Some(at), Some(eye)) = (self.last_at, self.last_eye) else {
            return false;
        };
        let f = self.facts_of(place);
        let from = |p: WorldPos| {
            let cell = self.layout.places[place].cell;
            let away = [0, 1].map(|k| (cell[k] - p.cell[k]) as f32 * CELL_METRES);
            glam::Vec3::new(away[0], 0.0, away[1])
        };
        let [x, y, z, a, b, c] = f.head.bounds;
        let (low, high) = (glam::Vec3::new(x, y, z), glam::Vec3::new(a, b, c));
        let (middle, radius) = ((low + high) * 0.5 + from(at), 0.5 * low.distance(high));
        let inside = |q: &[f32; 4]| glam::Vec4::from(*q).dot(middle.extend(1.0)) >= -radius;
        let eye_there = eye.pos - from(eye);
        let far = eye_there.distance(eye_there.clamp(low, high)).max(1.0);
        let largest = f
            .models
            .iter()
            .fold(0.0, |most: f32, m| most.max(m.sphere[3]));
        self.planes.iter().all(inside) && 2.0 * largest * self.px / far > SEEN_PX
    }

    fn leave_room(&mut self, r: &Renderer, place: usize) {
        self.rooms.leave(place);
        r.pools.write_cells(place as u32, &[self.cell_row(place)]);
    }

    fn cells_away(&self, place: usize) -> i32 {
        let (a, b) = (
            self.layout.places[place].cell,
            self.layout.places[self.here].cell,
        );
        (a[0] - b[0]).abs().max((a[1] - b[1]).abs())
    }

    /// Somebody calls a mount of such a kind: they take the one that waits beside them, if there is one. Where it
    /// stands, and the way it looks, as a rider's `yaw`.
    pub fn take_mount(&mut self, at: WorldPos, kind: i32) -> Option<(WorldPos, f32)> {
        let p = &self.layout.places[self.here];
        let k = &self.kinds[p.kind as usize];
        let ours = k.facts.mounts.iter().filter(|m| m[0] == kind);
        let there = ours.filter_map(|m| {
            let mover = m[1] as usize;
            let pose = k.poses.get(mover)?;
            // They are made to look to -z.
            let looks = pose.turn * glam::Vec3::NEG_Z;
            let at = WorldPos::new(p.cell, pose.pos);
            Some((mover, at, looks.x.atan2(looks.z)))
        });
        let near = there
            .map(|(mover, to, yaw)| (to.from(at).length(), mover, to, yaw))
            .filter(|n| n.0 < REACH)
            .min_by(|a, b| a.0.total_cmp(&b.0));
        let (_, mover, at, yaw) = near?;
        let place = self.here;
        // Where one is gone already, they take that again, and it doesn't come back for it.
        let was = (self.taken.iter()).position(|t| (t.place, t.mover) == (place, mover));
        let away = was.is_some_and(|i| self.taken.remove(i).away);
        self.taken.push(Taken {
            place,
            mover,
            at,
            away,
        });
        // Nothing stands where one is gone: it comes to them.
        (!away).then_some((at, yaw))
    }
    /// `call`: how it goes with the last one that they took. Those before it come back.
    pub fn mind_mount(&mut self, eye: WorldPos, looks: glam::Vec3, call: Call) {
        let mut later = self.taken.len();
        self.taken.retain_mut(|t| {
            later -= 1;
            let goes_on = t.go(eye, looks, if later == 0 { call } else { Call::Over });
            goes_on.map(|new| *t = new).is_some()
        });
    }

    fn pose_movers(&mut self, r: &Renderer, place: usize, room: Room) {
        let p = &self.layout.places[place];
        let (k, spaces) = (&self.kinds[p.kind as usize], self.spaces_of(place));
        if k.poses.is_empty() {
            return;
        }
        self.moved.clear();
        self.moved.extend(k.poses.iter().map(|pose| InstanceRow {
            transform: pose.rows(),
            ..still(p.cell, spaces)
        }));
        for t in self.taken.iter().filter(|t| t.away && t.place == place) {
            if let Some(row) = self.moved.get_mut(t.mover) {
                // Far below the ground nobody sees it, nor its shadow.
                row.transform[7] -= 5000.0;
            }
        }
        self.pose_bytes += size_of_val(&self.moved[..]) as u32;
        r.pools.write_instances(room.poses.first, &self.moved);
    }

    /// Movers, and the lamps they carry.
    fn move_things(&mut self, r: &Renderer, seconds: f64) {
        // Only of zones that show more than their far shape: nobody sees anything move elsewhere.
        self.visited += 2 * self.active.len() as u32;
        for &i in &self.active {
            let k = &mut self.kinds[self.layout.places[i as usize].kind as usize];
            if std::mem::replace(&mut k.moved_at, seconds) == seconds {
                continue; // another zone of this kind was first
            }
            let f = &k.facts;
            for (i, p) in k.poses.iter_mut().enumerate() {
                *p = pose(&f.movers, &f.keys, i, seconds);
            }
            let Some(first) = k.at.lamps() else {
                continue;
            };
            let mut moved: Option<[usize; 2]> = None;
            for (i, &m) in f.lamp_movers.iter().enumerate() {
                let Some(p) = usize::try_from(m).ok().and_then(|m| k.poses.get(m)) else {
                    continue;
                };
                let was = &f.lamps[i];
                k.lamps[i].pos = (p.pos + p.turn * glam::Vec3::from(was.pos)).into();
                k.lamps[i].dir = (p.turn * glam::Vec3::from(was.dir)).into();
                moved = Some([moved.map_or(i, |m| m[0]), i]);
            }
            // In one piece: a browser takes each write for itself. Those between stay what they are.
            if let Some([from, to]) = moved {
                r.pools.write_lamps(first + from as u32, &k.lamps[from..=to]);
            }
        }
        self.turn_of_far = (self.turn_of_far + 1) % FAR_TURNS;
        self.pose_bytes = 0;
        for n in 0..self.active.len() {
            let place = self.active[n] as usize;
            let Some(room) = self.rooms.of(place) else {
                continue;
            };
            // High up hundreds of zones show, and nobody sees a cart move from 2 km away.
            if self.cells_away(place) <= NEAR_CELLS || place % FAR_TURNS == self.turn_of_far {
                self.pose_movers(r, place, room);
            }
        }
    }
}

/// Pages that never leave: far shapes of zones and blocks. Then come the slots for plants.
fn shape_slots(layout: &Layout, kinds: usize) -> u32 {
    (kinds + layout.blocks.len()) as u32 + PLANT_SLOTS
}

/// The first page slot for plants: they have the last ones.
fn plant_slots(r: &Renderer) -> u32 {
    r.pools.sizes.pages.saturating_sub(PLANT_SLOTS)
}

/// What a loader sends of a zone that it has opened.
struct Opened {
    kind: usize,
    name: String,
    facts: Facts,
    codes: Vec<JsString>,
    /// Without its fields of plants: see `Kind::is_bare`.
    bare: bool,
    /// `root_hash` of its file.
    hash: [u8; 32],
}

/// How a loader says that it has opened a zone, or that the plants of one that was bare are here now. Both go through
/// `Opened::from`, so both are made here: when they said it each in its own words, one left out what the other had
/// to say, and the plants never came.
pub(crate) fn opened_out(kind: usize, name: &str, hash: [u8; 32], facts: JsValue, codes: &Array, bare: bool) -> js_sys::Object {
    gpu::js::obj(&[
        ("kind", (kind as u32).into()),
        ("name", name.into()),
        ("hash", Uint8Array::from(&hash[..]).into()),
        ("facts", facts),
        ("codes", codes.into()),
        ("bare", bare.into()),
    ])
}

impl Opened {
    /// None if it is something odd.
    fn from(k: &JsValue) -> Option<Opened> {
        let codes: Array = get(k, "codes").dyn_into().ok()?;
        Some(Opened {
            kind: get(k, "kind").as_f64()? as usize,
            name: get(k, "name").as_string().unwrap_or_default(),
            facts: ready::facts_in(get(k, "facts"))?,
            codes: codes.iter().map(|c| c.unchecked_into()).collect(),
            bare: get(k, "bare").is_truthy(),
            hash: get(k, "hash").dyn_ref::<Uint8Array>()?.to_vec().try_into().ok()?,
        })
    }

    fn brief(&self) -> Brief {
        Brief::of(self.hash, &self.facts)
    }
}

impl Kind {
    /// The light of its first space, for as long as its file isn't open.
    fn shut_row(&self, looks: &mut Looks) -> ZoneRow {
        let mut row = space_row(&self.brief.space, &self.brief.head.bounds);
        row.sky_ground[3] = looks.code_from(0, row.sky_ground[3], self.traits.looks.glow_from());
        row.sun_col[3] *= self.seen;
        row.light = self.traits.looks.light_of(0);
        row.air = self.traits.looks.air_of(0);
        row
    }

    /// Which of its own shaders are made where the world makes these. A plainer file holds nothing that low graphics don't read, so what
    /// is painted there is painted in high ones too: `cook unread`. And a zone may ask for its ground's: `Traits::ground_in_low`.
    fn shaders(&self, own: Shaders) -> Shaders {
        let own = if self.plain && own == Shaders::All { Shaders::Water } else { own };
        if self.traits.ground_in_low { own.and_ground() } else { own }
    }

    /// One whose file isn't open yet.
    fn shut((name, brief): (String, Brief)) -> Kind {
        Kind {
            name,
            brief,
            traits: Traits::default(),
            hero: None,
            is_open: false,
            is_bare: false,
            plain: false,
            wears_own: None,
            wears_far: None,
            facts: Facts {
                head: brief.head,
                ..Facts::default()
            },
            codes: Vec::new(),
            own: Shaders::All,
            far_with_near: false,
            clouds: Vec::new(),
            at: At::default(),
            moved_at: f64::NAN,
            first_job: 0,
            jobs: Vec::new(),
            comes: Vec::new(),
            lists: Vec::new(),
            through: Vec::new(),
            lamps: Vec::new(),
            spaces: Vec::new(),
            seen: 1.0,
            first_grade: 0,
            poses: Vec::new(),
            spread: Vec::new(),
            floor: None,
        }
    }

    /// Its file is open now.
    fn open(&mut self, o: Opened) {
        let mut facts = o.facts;
        facts.stand_on(&self.traits.underfoot);
        facts.afar_in_low = self.traits.afar_in_low;
        let bare = |n| facts.field_blocks.iter().all(|b| b[0] != n) as u32 as f32;
        self.spread = (0..facts.fields.len() as u32).map(bare).collect();
        self.clouds = facts.clouds();
        self.jobs = vec![Handle::NONE; facts.jobs.len()];
        self.comes.clear();
        self.lists = vec![NONE; facts.jobs.len()];
        self.through = vec![NONE; facts.looks.len()];
        self.poses = vec![Pose::NONE; facts.movers.len()];
        (self.facts, self.codes, self.is_open) = (facts, o.codes, true);
        self.is_bare = o.bare;
    }

    /// Its plants are here now.
    fn dress(&mut self, o: Opened) {
        self.facts.take_plants(o.facts);
        let to = &self.facts;
        let bare = |n| to.field_blocks.iter().all(|b| b[0] != n) as u32 as f32;
        self.spread = (0..to.fields.len() as u32).map(bare).collect();
        self.is_bare = false;
    }
}

/// How many bytes of zones all loaders together keep open. The smaller sizes are for phones.
fn keep_open(r: &Renderer) -> u32 {
    ROOM[(r.pools.sizes.as_plain(r.pools.sizes.pages) >= gpu::rows::PoolSizes::MIDDLE.pages) as usize]
}

/// The scheduler's name for a shader group.
/// What a page's header says about its near page: see `NEAR_AT`.
fn near_page(brain: &Brain, near: u32, far: bool) -> u32 {
    match near {
        NO_SLOT => 0,
        stream::NEAR_LACKS => gpu::rows::MISSING + 1,
        slot => (page_at(brain, slot) | (u32::from(far) * gpu::rows::STAYS)) + 1,
    }
}

/// Where the page of an entry lies. Far records have theirs in the row of their cell.
fn entry_page(brain: &Brain, e: &DrawEntry) -> u32 {
    match e.kind {
        PAGE => page_at(brain, e.slot),
        _ if e.slot == NO_SLOT => NONE,
        _ => 0,
    }
}

/// The piece where the page in this slot of the streamer starts, or NONE.
fn page_at(brain: &Brain, slot: u32) -> u32 {
    match brain.page_places() {
        _ if slot == NO_SLOT => NONE,
        [] => whole_page(slot),
        places => places[slot as usize],
    }
}

fn content(job: &Job) -> u64 {
    job.hash[0] as u64 | (job.hash[1] as u64) << 32
}

/// Detail for `steering::rows`, however many the world itself is drawn with just now. `share`: in fast flight it may be for
/// fewer, and slides there as it does when the canvas changes.
fn set_picture(brain: &mut Brain, (width, height): (u32, u32), most: f32, share: f32) {
    let rows = steering::rows(height as f32, most) * share;
    brain.set_picture(rows, width as f32 / height.max(1) as f32);
}

/// What the address asks of a lean computer's streamer, for trials.
fn ask_streamer(brain: &mut Brain, r: &Renderer, (stays, look, turns, big): (bool, f32, f32, f32)) {
    if r.pools.sizes.trials.lean {
        (brain.cfg.copies_stay, brain.cfg.turns, brain.cfg.big) = (stays, turns, big);
        brain.wishes_look(look.min(steering::LOOK)); // until `look_who_is_near` knows better
    }
}

/// `shapes`: pages that never leave. They get the last slots.
#[allow(clippy::too_many_arguments)]
fn new_brain(
    source: &Source,
    r: &Renderer,
    shapes: u32,
    detail: f32,
    (back, view): (f32, bool),
    (lead, behind, copies): (f32, f32, u32),
    own: Option<u32>,
    pieces: bool,
    way: u32,
) -> Result<Brain, String> {
    let sizes = r.pools.sizes;
    let mut config = steering::config(&sizes, shapes, detail, (back, view));
    let closed = r.pools.first_page();
    (config.pages_closed, config.page_limit) = (closed, steering::page_limit(&sizes, shapes, closed));
    config.tiles_closed = sizes.tiles - r.pools.tiles_room();
    config.tile_limit = steering::tile_limit(&sizes, config.tiles_closed);
    (config.lead_s, config.tile_lead_s) = (config.lead_s * lead, config.tile_lead_s * lead);
    config.behind_in_flight = behind;
    config.frame_bytes = copies;
    if way > 0 {
        config.ring_pages = config.ring_pages.min(crate::params::on_the_way(way)[0] as u32);
    }
    config.budgets = needs::budgets(own, &sizes);
    let rooms = [config.page_slots, config.page_limit];
    if pieces {
        config.page_slots = steering::numbers(rooms[0], sizes.trials.tight);
        // What isn't there yet is closed by its place, in `place_pages`.
        (config.page_limit, config.pages_closed) = (config.page_slots, 0);
    }
    let mut brain = Brain::new(config, source)?;
    if pieces {
        brain.place_pages(rooms[0], rooms[1], closed)?;
        brain.holds_as_much_as(sizes.as_plain(rooms[0]));
    }
    for kind in 0..source.contents() {
        // With so few triangles in a picture every place begins coarse and only grows: what it holds the card says some pictures later.
        brain.is_too_large(kind, sizes.trials.lean || steering::is_too_large(&source.needs(kind), rooms[1]));
    }
    set_picture(&mut brain, r.size(), sizes.rows(), 1.0);
    if brain.entries().len() > sizes.entries as usize {
        return Err("more pages in the cut than the pools have room for".into());
    }
    Ok(brain)
}

/// The streamer leaves those alone whose files aren't open yet.
fn shut_out(brain: &mut Brain, kinds: &[Kind]) {
    for (kind, _) in (0..).zip(kinds).filter(|k| !k.1.is_open) {
        brain.shut(kind);
    }
}

/// Something in its zone's own metres, lit by that zone, whose first space is row `space`.
fn still(cell: [i32; 2], space: u32) -> InstanceRow {
    InstanceRow {
        transform: [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0],
        tint: [1.0; 4],
        cell: InstanceRow::cell(cell),
        space: InstanceRow::space(space, [255; 2]),
        seed: 0.5,
    }
}

// The streamer and the renderer must mean the same thing by a cell, and an answer with pages
// must never look like one with tiles.
const _: () = assert!(stream::pos::PITCH == CELL_METRES);
const _: () = assert!(!(PAGES_AT as u32).is_multiple_of(TILE_BYTES) && PAGE_BYTES == TILE_BYTES);

#[cfg(all(test, not(target_arch = "wasm32")))]
mod tests {
    use super::*;

    /// Without a list of the kinds, what a zone's own file says takes its place, and what lies beside that file is
    /// checked by its hash: see `Floors`.
    #[test]
    fn a_zone_without_a_list_goes_by_its_files_hash() {
        let said = |hash: &[u8]| {
            let facts = ready::facts_out(Facts::default()).0; // they can be taken once
            let fields = [("kind", 3.into()), ("name", "dunes".into()), ("facts", facts)];
            let more = [("codes", Array::new().into()), ("hash", Uint8Array::from(hash).into())];
            JsValue::from(gpu::js::obj(&[&fields[..], &more[..]].concat()))
        };
        let o = Opened::from(&said(&[7; 32])).expect("an open zone");
        assert_eq!((o.kind, o.name.as_str(), o.brief().hash), (3, "dunes", [7; 32]));
        assert!(Opened::from(&said(&[7; 31])).is_none());
    }

    /// One that was opened without its plants gets them by a second message.
    #[test]
    fn what_a_loader_says_of_a_zone_is_understood_with_and_without_its_plants() {
        for bare in [true, false] {
            let facts = ready::facts_out(Facts::default()).0;
            let said = opened_out(3, "dunes", [7; 32], facts, &Array::new(), bare);
            let o = Opened::from(&said.into()).expect("a zone");
            assert_eq!((o.kind, o.name.as_str(), o.hash, o.bare, o.codes.len()), (3, "dunes", [7; 32], bare, 0));
        }
    }
}
