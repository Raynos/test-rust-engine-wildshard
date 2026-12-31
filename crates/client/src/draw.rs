//! The drawing worker: owns the canvas and the graphics card, and runs the frame loop.
//!
//! Each frame: read the input, move the camera, take in finished shaders, draw, and write
//! down what it cost. None of that allocates Rust memory; `alloc.rs` counts to make sure.

use std::cell::{Cell, RefCell};
use std::collections::VecDeque;
use std::rc::Rc;

use format::coder::bc7;
use format::zone::Blocks;
use glam::{Quat, Vec2, Vec3};
use gpu::js::{get, now_ms, obj};
use gpu::renderer::{DrawList, FrameReport, Renderer, Wakes};
use gpu::reports::Silence;
use gpu::rows::{CELL_METRES, InstanceRow, Looks, MaterialRow, PlacedRow, Setup, SkyView, View, ZoneRow, whole_page};
use gpu::scheduler::{Blame, Handle, Limits};
use gpu::wgsl::{Uses, Variant};
use js_sys::{Array, Float64Array, JsString};
use net::{Follows, Stance};
use touch::Wish;
use wasm_bindgen::prelude::*;
use web_sys::{DedicatedWorkerGlobalScope, ImageBitmap, MessageEvent, OffscreenCanvas, Worker};

use crate::camera::{Camera, Edge, Input, WorldPos, further, keys, wider};
use crate::canvas::Canvas;
use crate::company::Company;
use crate::crowd::Sight;
use crate::doors::Doors;
use crate::feet::{Feet, Known, Leaves, OWN_SHIP, Way};
use crate::fit::{Pace, frame_time, is_due, within};
use crate::flight::{POSE, Pose, Route, camera_at};
use crate::hero::{GONE, LOADS, OnFoot, Walks};
use crate::hiding::{Anew, Hiding, Trial};
use crate::thin::{self, Thin};
use crate::live::{Around, Live};
use crate::loss;
use crate::made_up::MadeUp;
use crate::names::{NamesOnCard, Scale};
use crate::actors::Watch;
use crate::cast::Cast;
use crate::reach::{Reach, What};
use crate::needs::Shaders;
use crate::others::Other;
use crate::params::{Asked, Choice, LATE_AT_ONCE, Params};
use crate::people::Me;
use crate::report::{Now, Parts, flag, frame, job, part, pass};
use crate::share::{Machine, Share, Taken};
use crate::shared::{In, Shared, UNDER_WAY};
use crate::trip::{self, Trip};
use crate::shown::Shown;
use crate::source::Recipe;
use crate::steeds::{Spot, Steed};
use crate::waiting::Call;
use crate::who::Who;
use crate::world::{Loading, World};
use crate::{alloc, scene, spawn_worker};

/// Who says where all others are in this picture.
#[derive(Clone, Copy)]
enum Whose {
    Nobody,
    MadeUp,
    Live,
}

impl Whose {
    fn of<'a>(self, live: &'a Live, made_up: &'a MadeUp) -> &'a [Other] {
        match self {
            Whose::Nobody => &[],
            Whose::MadeUp => made_up.all(),
            Whose::Live => live.others(),
        }
    }
}

/// From where a picture is taken: behind the hero, if there is one on foot.
#[derive(Clone, Copy)]
struct Eye {
    here: WorldPos,
    turn: Quat,
    fov_y: f32,
}

/// Somebody who has called a mount.
#[derive(Clone, Copy)]
struct Calls {
    since: f64,
    /// They were on foot, or on the board.
    walked: bool,
    /// Where they were then, once that is known.
    spot: Option<Spot>,
}

/// What the keys N, F, Space, B and H count.
const PRESSES: [In; 5] = [In::Noclip, In::Walk, In::Jump, In::Board, In::Horse];
/// So far a thumb is at the edge of its stick.
const EDGE: f32 = 0.97;
/// Radians a second at most in which the camera comes round behind the hoverboard.
const COMES_ROUND: f32 = 1.1;
/// For so many milliseconds the page says that there is no room to get off.
const NO_ROOM: f64 = 3000.0;
/// And that nothing to ride comes here.
const NO_MOUNT: f64 = 3000.0;
/// Whoever calls a mount waits so many milliseconds at most until it is known whether it can come: on foot, where all is
/// here, and out of the air.
const CALLS: [f64; 2] = [600.0, 4000.0];
/// After so many they read that it is on its way.
const SAYS: f64 = 300.0;
/// Seconds that one waves after a press.
const WAVES_S: f32 = 2.4;
pub const FOV_Y: f32 = std::f32::consts::FRAC_PI_3;
const NEAR: f32 = 0.1;
/// How much more error a plant in a field may have than anything else. They stand close together,
/// so nobody sees the shape of one.
const PLANT_ERROR: f32 = 6.0;
/// Seconds from one picture to the next on most screens.
const BEAT: f32 = 1.0 / 60.0;
/// Nobody knows of a turn before its first picture, and the world for that is drawn already. But a finger goes down a moment
/// before it moves: for so many milliseconds the world looks further, by these radians across and up.
const TOUCHED_MS: f64 = 500.0;
const TOUCHED: [f32; 2] = [0.045, 0.02];
/// Seconds between a shader group arriving and being needed: the look-ahead of a dive.
const DEADLINE: f64 = 5.35;
/// The made-up picture settles for so long after loading before it is measured. A real zone settles first anyway.
const WARMUP_MS: f64 = 2_000.0;
/// Clusters of trees, rocks and towers in each of its zones.
const PROPS: usize = 2_100;
/// Groups of shader text kept ready to use.
const STOCK: usize = 24;
/// Where the time stands in a still picture, in seconds, unless `testMode` says `stillAt`: some faults only grow with the time a page runs.
const STILL_AT: f64 = 100.0;
/// Frames a new window size must hold still before the screen targets are made again.
const RESIZE_AFTER: u32 = 12;
pub const LOADING: f64 = 0.0;
const RUNNING: f64 = 1.0;
const DONE: f64 = 2.0;
pub const FAILED: f64 = 3.0;
pub const RESTARTING: f64 = 4.0;

struct Text {
    hash: u64,
    code: JsString,
}

/// Shader text on its way from the source worker.
struct Source {
    worker: Worker,
    stock: Rc<RefCell<VecDeque<Text>>>,
    /// Asked for and not yet here.
    owed: Rc<std::cell::Cell<usize>>,
    /// Numbers 0 to `STOCK`, made once so that asking allocates nothing.
    asks: Vec<JsValue>,
    _on_message: Closure<dyn FnMut(MessageEvent)>,
}

impl Source {
    fn new(recipe: &Recipe) -> Result<Source, JsValue> {
        let stock = Rc::new(RefCell::new(VecDeque::with_capacity(STOCK * 2)));
        let owed = Rc::new(std::cell::Cell::new(STOCK)); // nothing is asked until it's up
        let worker = spawn_worker("shaders", &[("recipe", recipe.to_js())], &Array::new())?;
        let (s, o) = (stock.clone(), owed.clone());
        let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
            let data = e.data();
            if !Array::is_array(&data) {
                o.set(0); // the worker is ready
                return;
            }
            let a: Array = data.unchecked_into();
            let half = |i| a.get(i).as_f64().unwrap_or(0.0) as u64;
            let text = Text {
                hash: half(1) << 32 | half(2),
                code: a.get(3).unchecked_into(),
            };
            s.borrow_mut().push_back(text);
            o.set(o.get().saturating_sub(1));
        });
        worker.set_onmessage(Some(on_message.as_ref().unchecked_ref()));
        let asks = (0..=STOCK).map(JsValue::from).collect();
        Ok(Source {
            worker,
            stock,
            owed,
            asks,
            _on_message: on_message,
        })
    }

    fn refill(&self) {
        let have = self.stock.borrow().len() + self.owed.get();
        // In small steps, so the texts don't all arrive in one frame.
        if have + 2 <= STOCK {
            self.owed.set(self.owed.get() + 2);
            let _ = self.worker.post_message(&self.asks[2]);
        }
    }

    fn take(&self) -> Option<Text> {
        self.stock.borrow_mut().pop_front()
    }
}

struct ToPools<'a>(&'a Renderer);

impl scene::Sink for ToPools<'_> {
    fn page(&mut self, slot: u32, bytes: &[u8]) {
        self.0.pools.write_page(whole_page(slot), bytes);
    }
    fn tile(&mut self, slot: u32, bytes: &[u8]) {
        if self.0.gpu.blocks == Blocks::Bc7 {
            let mut made = Vec::new();
            bc7::from_astc(bytes, &mut made).expect_throw("a tile of the scene");
            return self.0.pools.write_tile(slot, &made);
        }
        self.0.pools.write_tile(slot, bytes);
    }
    fn placed(&mut self, first: u32, rows: &[PlacedRow]) {
        self.0.pools.write_placed(first, rows);
    }
    fn instances(&mut self, first: u32, rows: &[InstanceRow]) {
        self.0.pools.write_instances(first, rows);
    }
    fn spaces(&mut self, rows: &[ZoneRow]) {
        let mut looks = Looks::default();
        let mut rows = rows.to_vec();
        for row in &mut rows {
            row.sky_ground[3] = looks.code(0, row.sky_ground[3]);
        }
        self.0.pools.write_spaces(0, &rows);
        self.0.write_looks(&looks);
    }
    fn materials(&mut self, rows: &[MaterialRow]) {
        self.0.pools.write_materials(0, rows);
    }
    fn tex_table(&mut self, words: &[u32]) {
        self.0.pools.write_tex_table(0, words);
    }
}

/// What the renderer is set up with, at the start and whenever it opens again. The made-up picture has its pages at the first slots,
/// so without a world they have to be there.
fn setup_of(p: &Params, taken: &Taken, has_world: bool) -> Setup {
    Setup {
        sky_smaller: p.skies,
        floors: p.floors,
        // Only where the road may lack its own shader close by.
        road: p.road && (p.low || p.own.is_some()),
        parts: p.parts,
        between: p.between > 1,
        passes: p.passes > 0 && taken.has_room_for_passes(),
        once: if p.passes > 0 && taken.has_room_for_passes() { p.once } else { 0 },
        lacks: p.lacks,
        reads: p.in_pieces() > 1,
        fresh: p.fresh,
        sunless: p.phone,
        low: p.low,
        two_mips: p.mips > 1,
        tight: p.trials.tight,
        thin: p.trials.thin,
        signs: p.trials.lean,
        air: p.air()[0][0] > 0.0,
        late: p.late > 0 && has_world && taken.may_grow(),
        refuses: p.late > LATE_AT_ONCE,
        makers: p.makers.unwrap_or(0),
        ..taken.setup(p.aa)
    }
}

fn fill(r: &mut Renderer, p: &Params, groups: &[Option<Handle>]) -> Result<u32, String> {
    r.pools.write_live(0, &[0.0; 16]);
    let moves = |_: usize, function: usize| crate::shadergen::moves(function);
    let s = scene::build(&mut ToPools(r), p.pipelines, &moves, PROPS, 1);
    let lists: Vec<DrawList> = groups
        .iter()
        .map(|&group| DrawList {
            idle: false,
            road: false,
            group,
            variant: Variant::SOLID,
            of: gpu::rows::NONE,
        })
        .collect();
    r.set_lists(&lists, s.warm)?;
    r.show_placed(s.placed);
    Ok(s.triangles())
}

struct App {
    scope: DedicatedWorkerGlobalScope,
    taken: Taken,
    /// What the next visit begins with, if that is less than this one has: `Taken::too_short`.
    next: Option<Taken>,
    /// The device was given back only to open it with or without its clock.
    switching: bool,
    trip: Trip,
    /// The device was given back on the way to another place.
    anew: bool,
    /// For the report of a lost card: the last frames sent, the newest first, what had been written
    /// to the card by then, and the triangles in the newest frame that it has measured.
    last_sent: [loss::Sent; 3],
    written: f64,
    triangles: u32,
    /// This size of the pools has run well, and the next visit knows.
    proven: bool,
    /// Everything has been in once since the device was opened. No pass is timed before.
    loaded: bool,
    /// When the device was opened again after a loss, or 0.
    opened_at: f64,
    shared: Shared,
    params: Params,
    /// Empty while a new device is being opened.
    renderer: Option<Renderer>,
    /// A real zone, in place of the made-up scene.
    world: Option<World>,
    /// Only if made-up shaders are wanted.
    source: Option<Source>,
    groups: Vec<Option<Handle>>,
    camera: Camera,
    autopilot: bool,
    autopilot_asks: i32,
    /// Whether it flies through things, and whether it is on foot.
    noclip: bool,
    walking: bool,
    phone: bool,
    /// Presses of N, F and Space so far.
    presses: [i32; 5],
    /// On foot, on the hoverboard. And radians a second in which the camera comes round behind it.
    boards: bool,
    /// Or on the horse, or what else the zone has to ride where H was pressed. Never both.
    horses: bool,
    /// They look for room to get off, and then have this under them: `boards` and `horses`.
    leaves_for: Option<(bool, bool)>,
    /// When somebody last wanted to get off and had no room.
    no_room_at: f64,
    /// H was pressed, and it isn't known yet what comes.
    calls: Option<Calls>,
    /// Nothing came: when.
    no_mount_at: f64,
    steed: &'static Steed,
    /// What E does here.
    reach: Reach,
    cast: Cast,
    /// What the page was told that E does here.
    offered: Option<String>,
    doors: Doors,
    swings: f32,
    feet: Feet,
    winds: crate::winds::Coming<crate::winds::Give>,
    water: crate::winds::Coming<crate::winds::Give>,
    carries: crate::carries::Coming,
    /// Unless `Params::hero` says nobody.
    hero: Walks,
    company: Company,
    /// From where the last picture was taken.
    saw: Option<Sight>,
    made_up: MadeUp,
    live: Live,
    over_heads: NamesOnCard,
    /// How many names one had, and presses of V, and when one began to wave, by `time`.
    named: i32,
    wavings: i32,
    waved: Option<f64>,
    /// When somebody wanted to walk where nothing is solid.
    refused_at: f64,
    solid_ms: [f64; 2],
    /// The most that hearing of others ever took.
    others_ms: f64,
    resets: i32,
    /// Seconds of flight, and of the route.
    time: f64,
    /// The time by which shaders move things: `time`, but put back now and then.
    shown: Shown,
    shown_time: f64,
    /// The page has put the camera into another cell since the last picture.
    elsewhere: bool,
    /// The time by which all that has a path is in its place, drawn and stood on, and seconds that it is ahead of
    /// `time`: 0 for whoever is alone. Only `frame` sets the clock.
    clock: f64,
    ahead: Follows,
    route_time: f64,
    last_raf: f64,
    /// `In::Hidden` at the last beat.
    page: Rc<Cell<Option<i32>>>,
    /// When a beat last found that a phone's page is back.
    back_at: f64,
    /// No frame is asked for, because the page is hidden.
    rests: bool,
    /// The beat of the last picture that was sent to the card.
    drawn_raf: f64,
    tidy: crate::tidy::Tidy,
    /// Where the time of this frame went.
    parts: Parts,
    rows: usize,
    job_rows: usize,
    /// Frame numbers of the renderer start again with a new device; these don't.
    row_of_frame: [(u64, usize); 64],
    /// The same for submits, and the last submit whose finish has been written down.
    frame_of_submit: [(u64, usize); 64],
    done_seen: u64,
    /// The player was let in, though not everything is sharp yet.
    flies: bool,
    settled_at: Option<f64>,
    measuring_since: Option<f64>,
    done: bool,
    lose: Option<f64>,
    new_size: (u32, u32),
    size_held: u32,
    losses: loss::Losses,
    /// The page is being left, so no new device any more.
    leaving: bool,
    /// Frames sent to the screen, ever.
    sent: u32,
    playing: Option<Playing>,
    /// Holding still for a picture: which request, where, and good frames so far.
    holding: Option<(u32, u32)>,
    show_holes: bool,
    /// Requests for a test mode, answered once a frame has been drawn that way.
    modes: Vec<u32>,
    told_errors: u32,
    /// Clusters and copies that found a full list. Always 0 in a good run.
    lost_rows: f64,
    /// Frames in which far zones had to go short.
    crowded: f64,
    copies_lowest: f32,
    triangles_drawn_most: u32,
    pace: Pace,
    canvas: Canvas,
    /// The canvas gets no more pixels than this.
    most_pixels: f64,
    /// `View::test`, and whether fields go without plants.
    test: (u32, u32),
    crowns: u32,
    bare: bool,
    /// The time stands at `still_at`, so that two pictures can be compared.
    still: bool,
    still_at: f64,
    /// Draw also what is hidden.
    show_hidden: bool,
    /// `Params::sun`, or what `testMode` says instead.
    sun: u32,
    /// Pixels each way of the shadow picture, if `testMode` says so.
    sun_edge: Option<u32>,
    /// `Params::frame`, or what `testMode` says instead.
    frames: bool,
    /// What a test wants of the dark lines where things meet: `Params::contact`.
    contact: Option<f32>,
    /// Shafts of sun where a zone has them: `Params::has_shafts`.
    shafts: bool,
    /// The same for sunbeams in the air.
    beams: bool,
    /// An eye where a zone asks for one: `Params::has_eye`.
    eyes: bool,
    names: bool,
    /// Colours that a zone's own shader lacks: `View::show_missing` and `View::lose_near`.
    show_missing: bool,
    lose_near: bool,
    /// Size of the picture for tests, whatever the frames take.
    part: Option<f32>,
    /// So many calls more in each picture that write to the card: `Pools::write_for_nothing`.
    writes: u32,
    /// `Params::between`, or what a test says, and so many pictures ago the world was drawn.
    between: u32,
    whole_ago: u32,
    /// The camera of the frame before.
    was_at: Option<(WorldPos, Quat)>,
    /// `In::Touched` as it was, and when it last went up.
    touched: (i32, f64),
    /// Where the lift or ferry was that carried them in the frame before.
    was_on: Option<Vec3>,
    /// `Params::early`, or what a test says.
    early: bool,
    /// Judge detail from here and not from the camera.
    detail_from: Option<WorldPos>,
    hiding: Hiding,
    thin: Thin,
    /// The same for plants of fields, where they have a share of the triangles.
    meadow: Thin,
    trunks: Trial,
    /// The world in two passes, and when what was found out about that no longer holds.
    two: Trial,
    two_anew: Anew,
    /// `Params::passes`, or what a test says.
    passes: u32,
    /// Where the camera looked in the last frame.
    looked: Vec3,
    most_pipelines: u32,
    on_frame: Option<Closure<dyn FnMut(f64)>>,
    /// Frames from the browser so far, and when the last one came.
    beat: (f64, f64),
    /// The browser's number of the frame that it was asked for last.
    asked_frame: Cell<i32>,
}

/// A scenario being flown for a test tool.
struct Playing {
    id: u32,
    route: Route,
    began: Option<f64>,
    now: f64,
    first_sent: u32,
    late_before: u64,
}

/// Good frames to draw before saying a pose is on screen. The shadow picture alone takes `gpu::sun::STRIPS`.
const HOLD_FRAMES: u32 = 12;

/// A smooth lap round the scene, looking across it, at about 100 m/s.
fn route(seconds: f64) -> Camera {
    let a = (seconds * 0.17) as f32;
    let [x, z] = scene::MIDDLE;
    let radius = 640.0 + 130.0 * (a * 2.0).sin();
    let (east, south) = (x + a.cos() * radius * 1.25, z + a.sin() * radius);
    let y =
        scene::ground(east as f64, south as f64).max(0.0) * 0.4 + 105.0 + 45.0 * (a * 3.0).sin();
    let at = Vec3::new(east, y, south);
    let to = Vec3::new(x + 90.0 * (a * 1.7).sin(), -5.0, z + 60.0 * (a * 1.3).cos()) - at;
    let yaw = (-to.x).atan2(-to.z);
    let pitch = to.y.atan2(to.x.hypot(to.z));
    Camera::new(WorldPos::new([0, 0], at), yaw, pitch)
}

impl App {
    fn put(&self, n: Now, v: f64) {
        self.shared.put(n, v);
    }

    /// A request from the page. `web/README.md` lists them.
    ///
    /// Nothing in here may throw in JavaScript: that would go right through us and drop nothing, so the app would stay borrowed, and
    /// every later frame and message would end at that. So nobody trusts what has come to be what was sent.
    fn message(&mut self, data: &JsValue) {
        let n = |name| get(data, name).as_f64();
        let id = n("id").unwrap_or(0.0) as u32;
        let panel = get(data, "panel");
        if !panel.is_undefined() {
            // Safari hands on null for a picture that was sent while nobody saw the page. One that is closed has no size.
            let has_size = |p: &&ImageBitmap| ["width", "height"].iter().all(|side| get(p, side).as_f64() > Some(0.0));
            let Some(picture) = panel.dyn_ref::<ImageBitmap>().filter(has_size) else {
                return;
            };
            if let Some(r) = self.renderer.as_mut().filter(|_| gpu::device::may_go())
                && let Err(e) = r.set_panel(&panel, n("edge").unwrap_or(0.0) as u32)
            {
                r.gpu.errors.borrow_mut().add(e);
            }
            picture.close();
        } else if let Some(on) = get(data, "clock").as_bool() {
            if let (Some(r), true) = (&self.renderer, on != self.taken.clock) {
                (self.taken.clock, self.switching) = (on, true);
                r.gpu.lose(None);
            }
        } else if get(data, "inhabit").is_truthy() {
            self.live.at_once();
        } else if get(data, "stop").is_truthy() {
            self.end_play(false);
        } else if get(data, "checkPages").is_truthy() {
            self.check_pages(id);
        } else if let Some(mode) = n("mode") {
            let mode = mode as u32;
            if let Some(w) = &mut self.world {
                w.forget_late();
            }
            self.show_holes = mode & 2 != 0;
            self.test = (mode >> 2 & 3, mode >> 5 & 127);
            self.crowns = mode >> 15 & 255;
            self.bare = mode & 16 != 0;
            self.still = mode >> 12 & 1 != 0;
            self.still_at = n("stillAt").filter(|s| (0.0..1e6).contains(s)).unwrap_or(STILL_AT);
            self.show_hidden = mode >> 13 & 1 != 0;
            self.names = mode >> 14 & 1 != 0;
            self.show_missing = mode >> 23 & 1 != 0;
            self.lose_near = mode >> 24 & 1 != 0;
            let from = numbers_in(data, "detailFrom");
            self.detail_from = <&Pose>::try_from(&from[..]).ok().map(|p| camera_at(p).at);
            // The shadow picture in the same page with and without, to find out what it costs: `Params::sun`.
            self.sun = n("sun").map_or(self.params.sun, |s| s as u32);
            self.sun_edge = n("sunEdge").map(|e| e as u32).filter(|e| [1024, 2048, 4096].contains(e));
            self.frames = n("frame").map_or(self.params.frame, |f| f != 0.0);
            self.contact = n("contact").map(|c| c as f32).or(self.params.contact);
            // The same page with and without them, to find out what they cost. Where `Params::has_shafts` says no there are none.
            self.shafts = self.params.has_shafts() && n("shafts").is_none_or(|s| s != 0.0);
            self.beams = self.params.has_beams() && n("beams").is_none_or(|b| b != 0.0);
            self.eyes = n("eye").map_or(self.params.has_eye(), |e| e != 0.0);
            self.part = n("size").filter(|&s| s > 0.0).map(|s| s as f32);
            self.between = n("between").map_or(self.params.between, |b| b.clamp(0.0, 4.0) as u32);
            // The same: a place in one pass and in two, beside each other.
            let passes = n("passes").map_or(self.params.passes, |p| p as u32);
            if std::mem::replace(&mut self.passes, passes) != passes {
                // What was counted while they were forced says nothing about where they pay.
                self.two = Trial::of_passes();
            }
            self.early = n("early").map_or(self.params.early, |e| e != 0.0);
            self.writes = n("writes").map_or(0, |n| n.clamp(0.0, 5000.0) as u32);
            if let Some(w) = &mut self.world {
                // Nothing is asked for and nothing copied any more, and at most so many KiB in a picture.
                w.try_out(n("hold").is_some_and(|h| h != 0.0), n("send").map_or(0, |k| k as u32 * 1024), n("lead").map(|s| s.clamp(0.0, 4.0) as f32), n("behind").map(|h| h.clamp(0.0, 2.0) as f32));
                // The same page with and without them, tile by tile as ever.
                w.small_on = n("small").map_or(self.params.small_whole(), |s| s != 0.0);
                // The same place with another air, to try many in one visit.
                let air: [f64; 24] = numbers_in(data, "air").try_into().unwrap_or([f64::NAN; 24]);
                w.air = if air[0].is_nan() { self.params.air() } else { std::array::from_fn(|i| std::array::from_fn(|k| air[i * 4 + k] as f32)) };
                w.swift = n("swift").map_or(self.params.swift_on(self.taken.share), |s| s.clamp(0.25, 1.0) as f32);
            }
            if let Some(r) = &mut self.renderer {
                r.skip = n("skip").map_or(0, |bits| bits as u32);
                r.keep_names = n("keepNames").is_some_and(|k| k != 0.0);
                r.repeat = n("repeat").map_or(1, |n| n.clamp(1.0, 16.0) as u32);
                r.show_counter(n("block").unwrap_or(0.0) as u32);
            }
            self.modes.push(id);
        } else {
            let list = numbers_in(data, "poses");
            if list.is_empty() {
                return self.refuse(id, "no poses in it");
            }
            self.end_play(false);
            self.autopilot = false;
            self.go_free();
            if let Some(laps) = n("laps") {
                match Route::new(&list, laps as u32, n("lapSeconds").unwrap_or(0.0)) {
                    Ok(route) => self.play(id, route),
                    Err(e) => self.refuse(id, &e),
                }
            } else {
                match <&Pose>::try_from(&list[..]) {
                    Ok(pose) => {
                        let from = self.camera.at.cell;
                        self.camera = camera_at(pose);
                        self.elsewhere |= self.camera.at.cell != from;
                        if self.params.goes_anew(self.taken.share) {
                            self.trip.begins(self.shared.load(In::Unseen));
                        }
                        self.holding = Some((id, 0));
                    }
                    Err(_) => self.refuse(id, &format!("a pose is {POSE} numbers")),
                }
            }
        }
    }

    /// For tests: do the pages on the card hold what they should?
    #[cfg(target_arch = "wasm32")]
    fn check_pages(&self, id: u32) {
        let all = self.world.as_ref().map(World::should_lie).unwrap_or_default();
        match self.renderer.as_ref().and_then(|r| r.pools.reader(&r.gpu)) {
            Some(reader) if !all.is_empty() => {
                let scope = self.scope.clone();
                wasm_bindgen_futures::spawn_local(async move {
                    let said = match crate::right_pages::check(reader, all).await {
                        Ok((looked, wrong, first)) => obj(&[("id", id.into()), ("pages", looked.into()), ("wrong", wrong.into()), ("first", first.into())]),
                        Err(e) => obj(&[("id", id.into()), ("refused", e.into())]),
                    };
                    let _ = scope.post_message(&said);
                });
            }
            _ => self.refuse(id, "only with ?pieces=2, and a world"),
        }
    }
    #[cfg(not(target_arch = "wasm32"))]
    fn check_pages(&self, id: u32) {
        self.refuse(id, "only in a browser");
    }

    fn refuse(&self, id: u32, why: &str) {
        let answer = obj(&[("id", id.into()), ("refused", why.into())]);
        let _ = self.scope.post_message(&answer);
    }

    fn late(&self) -> u64 {
        let r = self.renderer.as_ref();
        r.map_or(0, |r| r.pipelines.scheduler().totals().late)
    }

    fn play(&mut self, id: u32, route: Route) {
        self.holding = None;
        self.most_pipelines = 0;
        self.playing = Some(Playing {
            id,
            route,
            began: None,
            now: 0.0,
            first_sent: self.sent,
            late_before: self.late(),
        });
        self.put(Now::Playing, 1.0);
    }

    /// Whoever sets the camera's place wants it to go there, whatever is in the way.
    fn go_free(&mut self) {
        (self.noclip, self.walking) = (true, false);
        self.feet.set(Way::Noclip, self.camera.at, Vec3::ZERO);
    }

    fn end_play(&mut self, finished: bool) {
        let Some(p) = self.playing.take() else { return };
        self.put(Now::Playing, 0.0);
        let answer = obj(&[
            ("id", p.id.into()),
            ("finished", finished.into()),
            ("seconds", p.now.into()),
            ("frames", (self.sent - p.first_sent).into()),
            (
                "late",
                (self.late().saturating_sub(p.late_before) as f64).into(),
            ),
            ("pipelines", self.most_pipelines.into()),
        ]);
        let _ = self.scope.post_message(&answer);
    }

    /// Moves along a scenario, by the clock.
    fn fly_route(&mut self, raf: f64) {
        let Some(p) = &mut self.playing else { return };
        p.now = (raf - *p.began.get_or_insert(raf)) / 1000.0;
        self.camera = camera_at(&p.route.pose(p.now));
        let (now, lap, over) = (p.now, p.route.lap(p.now), p.now >= p.route.seconds());
        self.put(Now::PlayTime, now);
        self.put(Now::Lap, lap as f64);
        if over {
            self.end_play(true);
        }
    }

    /// Answers requests that were waiting for a picture.
    fn answer(&mut self, drawn: bool, all_ready: bool) {
        if !drawn {
            return;
        }
        for id in self.modes.drain(..) {
            let _ = self.scope.post_message(&obj(&[("id", id.into())]));
        }
        if let Some((id, good)) = &mut self.holding {
            *good = if all_ready { *good + 1 } else { 0 };
            if *good == HOLD_FRAMES {
                let _ = self.scope.post_message(&obj(&[("id", (*id).into())]));
                self.holding = None;
            }
        }
    }

    fn fly(&mut self, raf: f64, dt: f32) {
        let input = self.shared.take_input();
        let over = self.shared.load(In::Unseen);
        let unseen = over != 0;
        if let Some(r) = &mut self.renderer {
            let is_held = r.pools.sizes.trials.lean && unseen && !self.still;
            if is_held {
                // From the first way to another place on. While the page starts, nobody plays yet, and all that is made then is waited for.
                r.pipelines.make_way(true);
            }
            r.keeps_picture = over == UNDER_WAY || is_held && self.world.as_ref().is_some_and(World::comes_in);
        }
        if let Some(w) = &mut self.world {
            w.is_unseen(unseen);
        }
        let input = if unseen { Input::default() } else { input };
        if self.playing.is_some() {
            return self.fly_route(raf);
        }
        let asks = self.shared.load(In::Autopilot);
        if asks != self.autopilot_asks {
            self.autopilot_asks = asks;
            self.autopilot = self.world.is_none();
            self.go_free();
        } else if (Input {
            keys: input.keys & !(keys::RUN | keys::JUMP),
            ..input
        }) != Input::default()
        {
            // Shift and Space alone move nothing.
            self.autopilot = false;
        }
        if self.autopilot {
            self.route_time += dt as f64;
            self.camera = route(self.route_time);
        } else {
            let sharp = self.world.as_ref().is_none_or(|w| w.unsettled() == 0);
            if let Some((eyes, yaw)) = self.doors.step(raf / 1000.0, !self.feet.waits(), sharp)
                && self.feet.put_at(eyes)
            {
                (self.camera.at, self.camera.yaw, self.camera.pitch) = (eyes, yaw, 0.0);
            }
            let input = if self.doors.is_dark() { Input::default() } else { input };
            self.choose(raf);
            let at = self.camera.at;
            let height = self.height_above(at);
            if self.feet.idle() || self.world.is_none() {
                let felt = (self.camera).step_by(input, dt, height, self.edge(), |_, way| way);
                self.at_end(felt);
                self.look_below(height);
            } else {
                self.among_solids(input, raf, dt, height);
            }
        }
        if let Some(w) = &mut self.world {
            let kind_at = |cell| w.kind_at(cell);
            if self.live.has_changed(raf) {
                self.feet.new_server();
            }
            let (told, at) = (self.live.yards(raf), self.camera.at);
            self.feet.follow(told, &kind_at, at, raf, dt, self.saw);
            let mut show = |kind, drawn: &[[u32; 3]], at, turn| w.pushed.put(kind, drawn, at, turn);
            self.feet.tumble(self.camera.at, dt, &mut show);
            self.shared.put(Now::Pushed, self.feet.pushed().into());
        }
    }

    fn edge(&self) -> Option<Edge> {
        self.world.as_ref()?.edge
    }
    /// The page says once in a visit where the world ends, so this is never taken back.
    fn at_end(&self, felt: bool) {
        if felt {
            self.put(Now::AtEnd, 1.0);
        }
    }

    /// Keys N, F, Space, B and H.
    fn choose(&mut self, raf: f64) {
        let presses = PRESSES.map(|k| self.shared.load(k));
        let new = |i: usize| presses[i] != self.presses[i];
        let (n, f, jump, b, h) = (new(0), new(1), new(2), new(3), new(4));
        // A jump waits for `among_solids`.
        self.presses = [
            presses[0],
            presses[1],
            self.presses[2],
            presses[3],
            presses[4],
        ];
        if !self.walking && jump {
            self.presses[2] = presses[2];
        }
        if n && !self.walking {
            self.noclip = !self.noclip;
        }
        if f {
            self.walking = !self.walking;
            (self.boards, self.horses) = (false, false);
            self.leaves_for = None;
        }
        // Whoever already looks for a place to get off isn't asked twice.
        let looks = self.walking && self.leaves_for.is_some();
        let (b, h) = (b && !looks, h && !looks);
        if n || f || b {
            self.calls = None;
        }
        if b {
            // Out of the air, too: it is under the feet when they land.
            self.boards = !(self.walking && self.boards);
            (self.walking, self.horses) = (true, false);
        }
        if h && self.walking && self.horses {
            self.horses = false;
        } else if h {
            self.calls = Some(Calls {
                since: raf,
                walked: self.walking,
                spot: None,
            });
        }
        self.call(raf);
        let way = match (self.walking, self.noclip) {
            (true, _) => Way::Walking,
            (false, true) => Way::Noclip,
            (false, false) => Way::Solid,
        };
        self.feet.set(way, self.camera.at, self.camera.velocity());
        // It comes with who rides it, not before.
        let boards = self.boards && self.walking;
        let waits = boards && self.hero.have(self.choice()) == LOADS;
        self.put(Now::BoardWaits, waits as u8 as f64);
        if self.boards && self.feet.strands() {
            (self.boards, self.no_mount_at) = (false, raf);
        }
        self.horses &= !self.feet.strands();
        // The horse, too, and he is fetched at the first H. Until then one goes on as one was.
        let horses = self.horses && self.walking;
        let horse = self.hero.have_horse(self.steed);
        let comes = horses && (horse == LOADS || self.hero.have(self.choice()) == LOADS);
        let fails = horses && horse == GONE;
        let waits_for = match () {
            _ if fails => 2,
            _ if comes => 1,
            _ if self.walking && raf - self.no_room_at < NO_ROOM => 3,
            _ if self.calls.is_some_and(|c| raf - c.since > SAYS) => 1,
            _ if raf - self.no_mount_at < NO_MOUNT => 4,
            _ => 0,
        };
        self.put(Now::HorseWaits, f64::from(waits_for));
        self.feet.mount(match () {
            _ if boards && !waits => Some(&touch::BOARD),
            _ if horses && !comes && !fails => Some(self.steed.mount),
            _ => None,
        });
        if self.walking && self.feet.known() == Known::Nothing {
            // Nothing to stand on here: on through the air.
            (self.walking, self.refused_at) = (false, raf);
            self.choose(raf);
        } else if self.walking {
            self.refused_at = f64::NEG_INFINITY; // what was said about it isn't so any more
        }
    }

    /// Somebody called a mount. The zone's own comes that fits where they are, or nothing: then they go on as they were.
    fn call(&mut self, raf: f64) {
        let (Some(mut c), Some(w)) = (self.calls, &mut self.world) else {
            self.calls = None;
            return;
        };
        let at = self.camera.at;
        // The road between the zones belongs to none.
        let is_road = at.pos.x.abs().max(at.pos.z.abs()) > crate::change::EDGE;
        let zone = w.kind_at(at.cell).filter(|_| !is_road);
        let waited = raf - c.since;
        let late = waited > CALLS[usize::from(!c.walked)];
        let mut comes = None;
        let mut waits = false;
        // The winds say which are the zone's own.
        self.feet.look(w.places(), at);
        for coming in [&mut self.winds, &mut self.water] {
            if let Some(e) = coming.step(&self.params, || w.names(), &mut self.feet) {
                web_sys::console::warn_1(&e.into());
            }
        }
        let is_told = self.winds.is_over();
        let own = zone.map_or(&[][..], |z| self.feet.own_mounts(z)).to_vec();
        if zone.is_some() && !is_told {
            waits = !late;
        } else if !own.is_empty() {
            if c.spot.is_none() {
                if self.water.is_over() {
                    c.spot = self.feet.spot(at);
                    // On foot what is under them comes first of all.
                    self.walking |= c.spot.is_none();
                }
                if waited > CALLS[1] {
                    c.spot = c.spot.or(Some(Spot::Land));
                }
            }
            let fits = |spot| Steed::of(&own, spot, |_| true).is_some();
            if c.spot.is_none_or(fits) {
                let ahead = self.camera.yaw + std::f32::consts::PI;
                let can = |s: &Steed| self.feet.can_have(s.mount, ahead);
                let spot = c.spot.filter(|_| self.walking);
                comes = spot.and_then(|spot| Steed::of(&own, spot, can));
                waits = comes.is_none() && (c.spot.is_none() || !late);
                // Out of the air one comes down to it.
                self.walking |= c.spot.is_some();
            }
        }
        self.calls = waits.then_some(c);
        if let Some(steed) = comes {
            self.steed = steed;
            let waiting = w.take_mount(at, steed.told_as());
            self.feet.gets_on_at(waiting);
            (self.horses, self.boards) = (true, false);
        } else if !waits {
            (self.walking, self.no_mount_at) = (c.walked, raf);
        }
    }

    /// What H would bring, for the button on a phone: as `Now::Steed`.
    fn offered(&self) -> f64 {
        let Some(w) = &self.world else { return -1.0 };
        let at = self.camera.at;
        let is_road = at.pos.x.abs().max(at.pos.z.abs()) > crate::change::EDGE;
        let Some(zone) = w.kind_at(at.cell).filter(|_| !is_road) else {
            return 0.0;
        };
        let own = self.feet.own_mounts(zone);
        if own.is_empty() {
            return if self.winds.is_over() { 0.0 } else { -1.0 };
        }
        let spot = self.feet.spot(at).unwrap_or(Spot::Land);
        let ahead = self.camera.yaw + std::f32::consts::PI;
        let can = |s: &Steed| self.feet.can_have(s.mount, ahead);
        Steed::of(own, spot, can).map_or(0.0, |s| s.mount.number.into())
    }

    /// Who is seen on foot. Whoever rides wants to see it, so then there is always somebody.
    fn choice(&self) -> Choice {
        let said = Asked::numbered(self.shared.load(In::Hero) as usize);
        let choice = said.unwrap_or(self.params.hero).choice();
        match choice {
            Choice::Nobody if (self.boards || self.horses) && self.walking => {
                Choice::Always(Who::SPIRIT)
            }
            choice => choice,
        }
    }

    /// The shapes that have come.
    fn take_solids(&mut self) {
        let (Some(w), feet) = (&self.world, &mut self.feet) else {
            return;
        };
        let live = &self.live;
        w.solid_answers(|ticket, bytes| {
            if ticket & crate::feet::FOLK != 0 {
                return live.solid(crate::feet::ask_of(ticket), bytes);
            }
            let len = bytes.as_ref().map(|b| b.byte_length() as usize);
            feet.arrived(ticket, len, |to| {
                if let Some(b) = bytes {
                    b.copy_to(to);
                }
            });
        });
    }

    /// Fetches what is under who flies low, also while the picture still gets sharp: with a slow line that lasts for
    /// minutes. Not on phones, which have no memory to spare.
    fn look_below(&mut self, height: f32) {
        self.take_solids();
        let (Some(w), feet) = (&self.world, &mut self.feet) else {
            return;
        };
        if !self.phone && (self.flies || self.settled_at.is_some()) {
            let (at, velocity, calm) = (self.camera.at, self.camera.velocity(), w.unsettled() == 0);
            let send = &mut |a, waits| w.ask_solid(a, waits);
            feet.look_below(w.places(), at, velocity, height, calm, send);
        }
    }

    fn among_solids(&mut self, input: Input, raf: f64, dt: f32, height: f32) {
        let began = now_ms();
        self.take_solids();
        let edge = self.edge();
        let (Some(w), feet) = (&self.world, &mut self.feet) else {
            return;
        };
        let (at, calm) = (self.camera.at, w.unsettled() == 0);
        for coming in [&mut self.winds, &mut self.water] {
            if !feet.idle()
                && let Some(e) = coming.step(&self.params, || w.names(), feet)
            {
                web_sys::console::warn_1(&e.into());
            }
        }
        if !feet.idle()
            && let Some(e) = self.carries.step(&self.params, w, feet)
        {
            web_sys::console::warn_1(&e.into());
        }
        if !feet.idle() {
            w.steepest().for_each(|(zone, degrees)| feet.put_steepest(zone, degrees));
        }
        feet.knows_water(self.water.is_over());
        feet.set_time(self.clock);
        feet.load(w.places(), at, self.camera.velocity(), calm, dt, &mut |a, waits| {
            w.ask_solid(a, waits)
        });
        if self.walking && feet.known() == Known::Nothing {
            return self.choose(raf);
        }
        let ended;
        if self.walking {
            self.camera.look(input);
            let jumps = self.shared.load(In::Jump);
            let jump = std::mem::replace(&mut self.presses[2], jumps) != jumps;
            let way = Quat::from_rotation_y(self.camera.yaw) * input.way().with_y(0.0);
            let way = way.clamp_length_max(1.0);
            // A phone has no Shift: there a thumb at the edge of its stick gallops.
            let edge = feet.is_on_horse() && Vec2::from(input.push).length() > EDGE;
            let run = input.keys & keys::RUN != 0 || edge;
            let wish = Wish {
                way,
                run,
                jump,
                holds: input.keys & keys::JUMP != 0,
                look: self.camera.rotation() * Vec3::NEG_Z,
                up: input.way().y,
            };
            let ahead = self.camera.yaw + std::f32::consts::PI;
            let water = self.renderer.as_ref().and_then(|r| self.hero.water(r));
            self.camera.at = feet.walk(at, wish, ahead, water, dt, now_ms);
            ended = feet.at_end();
            self.camera.moving(feet.velocity());
            let wanted = self.leaves_for.take();
            if let Some((how, on)) = feet.leaves() {
                let wanted = wanted.unwrap_or((self.boards, self.horses));
                // Until they are off they still ride: else what waited in the zone would stand there again beside it.
                (self.boards, self.horses) = match how {
                    Leaves::Off => wanted,
                    _ => (!on.has_body, on.has_body),
                };
                match how {
                    Leaves::Looks => self.leaves_for = Some(wanted),
                    Leaves::NoRoom => self.no_room_at = raf,
                    Leaves::Off | Leaves::RodeOn => {}
                }
            }
            // On a ship that turns, what they look at turns along.
            self.camera.yaw =
                (self.camera.yaw + feet.moved_by_it()[0]).rem_euclid(std::f32::consts::TAU);
            if let Some(r) = feet.riding() {
                // To the side it comes round behind the board, slowly, so one can steer with one hand.
                let aside = way.cross(Quat::from_rotation_y(ahead) * Vec3::Z).y;
                let off = (r.yaw - ahead).sin();
                self.swings += (aside.abs() * off * COMES_ROUND * r.speed.sqrt() - self.swings)
                    * (1.0 - (-dt / 0.25).exp());
                self.camera.yaw =
                    (self.camera.yaw + self.swings * dt).rem_euclid(std::f32::consts::TAU);
            }
        } else {
            let goes = |at, way| feet.fly(at, way);
            ended = self.camera.step_by(input, dt, height, edge, goes);
        }
        self.at_end(ended);
        let ms = now_ms() - began;
        self.solid_ms = [ms, self.solid_ms[1].max(ms)];
    }

    /// After a press of V, once and to the end.
    fn wave(&mut self) {
        let presses = self.shared.load(In::Wave);
        let is_new = std::mem::replace(&mut self.wavings, presses) != presses;
        if self.waves().is_some_and(|t| t > WAVES_S) {
            self.waved = None;
        }
        if is_new && self.waved.is_none() {
            self.waved = Some(self.time);
        }
    }

    /// As others see one: on foot, or not at all.
    fn me(&self, choice: Choice) -> Me {
        let (feet, at) = (&self.feet, self.camera.at);
        let walks = feet.way == Way::Walking && !self.autopilot;
        let wall = feet.climbing().map(|c| c.into.x.atan2(c.into.z));
        Me {
            watches: !walks,
            at: at.moved(Vec3::NEG_Y * if walks { feet.over() } else { 0.0 }),
            velocity: feet.velocity(),
            // The body faces +z without a turn, the camera -z.
            looks: wall.unwrap_or(self.camera.yaw + std::f32::consts::PI),
            on_ground: feet.stands(),
            stance: match feet.swims() {
                _ if wall.is_some() => Stance::Climbs,
                Some(true) => Stance::Dives,
                Some(false) => Stance::Swims,
                None if feet.glides() => Stance::Glides,
                None if feet.jumped_again() => Stance::Again,
                None if self.waves().is_some() => Stance::Waves,
                None => Stance::Plain,
            },
            ride: feet.riding().map(|r| [r.yaw, r.bank, r.low]),
            steed: feet.mounted().and_then(Steed::on),
            deck: (feet.deck())
                .map(|(on, middle, pose)| (on.number() as u16, middle.moved(Vec3::ZERO), pose)),
            left: feet.left_ship().map(|(_, at, riding, _)| (at, riding.yaw)),
            turned: feet.moved_by_it()[0],
            goes: feet.pushes(),
            choice,
        }
    }

    /// Seconds since one began to wave, while one does.
    fn waves(&self) -> Option<f32> {
        self.waved.map(|at| (self.time - at) as f32)
    }

    /// Metres to the nearest surface, near enough for the camera's speed.
    fn height_above(&self, at: WorldPos) -> f32 {
        match &self.world {
            Some(w) => w.surface(at),
            None => scene::height_above(at.cell, at.pos),
        }
    }

    /// Asks for the made-up picture's shaders.
    fn shaders(&mut self, now: f64) {
        let (Some(r), Some(source)) = (&mut self.renderer, &self.source) else { return };
        source.refill();
        let due = now / 1000.0 + DEADLINE;
        if let Some(empty) = self.groups.iter().position(Option::is_none)
            && let Some(t) = source.take()
            && let Ok(h) = r.pipelines.request(t.hash, Variant::SOLID, Uses::ALL, &t.code, due)
        {
            self.groups[empty] = Some(h);
            r.set_group(empty, Some(h));
        }
    }

    /// Loading, then settling, then measuring, then done.
    /// Notes where the camera is, so that nobody takes a measurement for another view's.
    fn put_seat(&self, first: Now) {
        let (c, w) = (&self.camera, self.world.as_ref());
        let seat = [
            c.at.cell[0] as f64,
            c.at.cell[1] as f64,
            c.at.pos.x as f64,
            c.at.pos.y as f64,
            c.at.pos.z as f64,
            c.yaw as f64,
            c.pitch as f64,
            w.map_or(0, World::unsettled) as f64,
        ];
        for (i, n) in seat.into_iter().enumerate() {
            self.shared.now.set_index((first as usize + i) as u32, n);
        }
    }

    fn progress(&mut self, now: f64, all_ready: bool) {
        let (fit, goes) = match (&mut self.world, &self.renderer) {
            (Some(w), Some(r)) => {
                let fit = w.fit_to_fly(r);
                (fit, w.lets_go())
            }
            _ => (all_ready, all_ready),
        };
        self.put(Now::CanFly, goes as u8 as f64);
        if let Some(r) = &mut self.renderer {
            if r.can_draw() && (fit || self.world.is_none()) {
                r.make_rest();
            }
            if fit || all_ready {
                r.pipelines.hold(false);
            }
            if let Some(why) = r.wrong() {
                fail(&self.scope, &self.shared, &why);
            }
        }
        self.loaded |= all_ready;
        if let Some(r) = &self.renderer {
            r.run_clock(self.taken.clock && self.loaded);
        }
        let resets = self.shared.load(In::Reset);
        if resets != self.resets {
            self.resets = resets;
            self.done = false;
            self.measuring_since = None;
            self.settled_at = Some(now);
            if let Some(w) = &mut self.world {
                w.forget_late();
            }
            self.put(Now::State, LOADING);
        }
        // Where nothing was drawn while it came in, the first pictures show whether it stands.
        let is_shown = self.sent >= HOLD_FRAMES || !self.renderer.as_ref().is_some_and(|r| r.pools.sizes.trials.lean);
        if self.settled_at.is_none() && is_shown {
            let ready = ("ready", "yes".into());
            if all_ready {
                self.settled_at = Some(now);
                if let Some(r) = &mut self.renderer {
                    r.pipelines.make_way(false);
                    r.most_in_flight = most_ahead(&self.params, self.taken.share);
                }
                let all = [ready, ("sharp", true.into())];
                let _ = self.scope.post_message(&obj(&all[self.flies as usize..]));
                if let Some(seen) = self.taken.pictured() {
                    self.taken = seen;
                    tell(&self.scope, "known", &self.next.unwrap_or(seen).to_remember());
                }
            } else if !self.flies && fit {
                self.flies = true;
                if let Some(r) = &mut self.renderer {
                    r.pipelines.make_way(false);
                }
                self.put(Now::FliesAt, now);
                let _ = self
                    .scope
                    .post_message(&obj(&[ready, ("sharp", false.into())]));
            }
        }
        if let Some(all) = self.world.as_mut().and_then(World::rested) {
            tell(&self.scope, "rested", &all);
        }
        let Some(settled) = self.settled_at else {
            return;
        };
        if self.next.is_none() && self.renderer.as_ref().is_some_and(|r| r.pools.stays_short(&r.gpu)) {
            self.next = self.taken.too_short();
            self.next.iter().for_each(|n| tell(&self.scope, "known", &n.to_remember()));
        }
        if !self.proven && now - settled.max(self.opened_at) > WELL_MS {
            self.proven = true;
            self.taken = self.taken.proven();
            tell(&self.scope, "known", &self.next.unwrap_or(self.taken).to_remember());
        }
        match self.measuring_since {
            None if now - settled >= if self.world.is_some() { 0.0 } else { WARMUP_MS } => {
                self.measuring_since = Some(now);
                self.put(Now::From, self.rows as f64);
                self.put_seat(Now::FromSeat);
                self.put(Now::To, 0.0);
                self.put(Now::FromJob, self.job_rows as f64);
                self.put(Now::ToJob, 0.0);
                self.put(Now::State, RUNNING);
            }
            Some(since)
                if !self.done
                    && self.params.secs > 0.0
                    && now - since >= self.params.secs * 1000.0 =>
            {
                self.done = true;
                self.put(Now::To, self.rows as f64);
                self.put_seat(Now::ToSeat);
                self.put(Now::ToJob, self.job_rows as f64);
                self.put(Now::State, DONE);
            }
            _ => {}
        }
    }

    fn resize(&mut self) {
        let Some(r) = &mut self.renderer else { return };
        let (width, height) = r.size();
        let now = width as f64 * height as f64;
        let mut other = self.pace.canvas(now);
        if r.gpu.is_apple {
            // With the largest share there is memory enough, and a busy Mac shouldn't cost sharpness.
            other = other.filter(|_| self.taken.share.pixels().is_finite());
        } else {
            let whole = |most| {
                let (w, h) = wanted_size(&self.shared, &self.params, most);
                w as f64 * h as f64
            };
            let ratio = self.shared.load(In::Ratio).max(100) as f64 / 100.0;
            let points = whole(f64::INFINITY) / (ratio * ratio);
            let most = whole(self.taken.share.pixels());
            other = self.canvas.wants(now, most, points, self.pace.part, other);
        }
        let changes = other.is_some();
        if let Some(pixels) = other {
            self.most_pixels = pixels;
            self.size_held = RESIZE_AFTER;
        }
        let size = wanted_size(&self.shared, &self.params, self.most_pixels);
        if size == r.size() {
            self.size_held = 0;
            return;
        }
        self.size_held = if changes || size == self.new_size {
            self.size_held + 1
        } else {
            0
        };
        self.new_size = size;
        if self.size_held >= RESIZE_AFTER {
            self.size_held = 0;
            if let Err(e) = r.resize(size.0, size.1) {
                r.gpu.errors.borrow_mut().add(e);
            }
            if changes {
                self.pace.starts_over(r.frame_number() + 1);
            }
            if let Some(w) = &mut self.world {
                w.resized(size);
            }
            self.put(Now::Width, size.0 as f64);
            self.put(Now::Height, size.1 as f64);
            self.put(
                Now::TargetBytes,
                self.renderer.as_ref().map_or(0, |r| r.target_bytes()) as f64,
            );
        }
    }

    /// One frame. Returns false when the device was lost.
    /// `start` is when the browser called us.
    fn frame(&mut self, raf: f64, start: f64) -> bool {
        let allocations = alloc::count();
        self.parts.begin(start);
        let dt = self.next_times(raf);
        self.tidy.go(raf, self.params.tidy);
        let Some(r) = &mut self.renderer else {
            return true; // a new device is on its way
        };
        if r.gpu.lost().is_some() {
            return false;
        }
        match r.wakes(dt) {
            Wakes::No => {}
            Wakes::Waits => return true,
            Wakes::Silent => {
                r.gpu.lose(Some(loss::SLEPT));
                return false;
            }
        }
        match self.trip.step(self.shared.load(In::Unseen), r.in_flight(), start) {
            trip::Step::Goes => {}
            step => {
                // So the page's still picture stays until the new place is there.
                self.shared.put(Now::CanFly, 0.0);
                if step == trip::Step::Holds {
                    return true;
                }
                // From the first way to another place on only a few shaders are made at a time.
                r.pipelines.make_way(true);
                (self.switching, self.anew) = (true, true);
                r.gpu.lose(Some(loss::ELSEWHERE));
                return false;
            }
        }
        self.resize();
        self.fly(raf, dt);
        self.wave();
        self.put(Now::Pass, pass::SHADERS);
        self.shaders(start);
        self.put(Now::Pass, pass::MOVE);
        let choice = self.choice();
        let me = self.me(choice);
        self.take_solids();

        let Some(r) = &mut self.renderer else {
            return true;
        };
        if r.gpu.lost().is_some() {
            return false;
        }
        // A browser may lose the card's word that a picture is finished. Nobody waits for that for ever.
        match r.look_at_card(dt) {
            Silence::None => self.losses.drew(dt),
            Silence::LetGo => {
                let text = format!("The graphics card is silent: {}", r.standing());
                tell(&self.scope, "silent", &text);
            }
            Silence::Dead => {
                let reason = format!("silent: {}", r.standing());
                r.gpu.lose(Some(&reason));
                return false;
            }
        }
        let Some((report, all_ready)) = self.picture(raf, dt, choice, &me) else {
            return true;
        };

        let mut flags = 0;
        for (bit, on) in [
            (flag::STARTED, report.work.started),
            (flag::FINISHED, report.work.finished > 0),
            (flag::WARMED, report.warmed),
            (flag::READY, report.work.became_ready > 0),
            (flag::SKIPPED, !report.drawn),
            (flag::MOVED, report.drawn && self.whole_ago > 0),
        ] {
            flags |= if on { bit } else { 0 };
        }
        self.write_place();
        self.write_now(report.baked_lists);
        self.progress(start, all_ready);
        // Behind a still picture it is enough that the street stands.
        let has_street = self.world.as_ref().is_some_and(World::has_street);
        self.answer(report.drawn, all_ready || has_street);
        self.put(Now::Sent, self.sent as f64);

        let mut row = [0.0; frame::COLUMNS];
        row[frame::RAF] = raf;
        row[frame::START] = start;
        row[frame::GPU] = -1.0;
        row[frame::GPU_WARM] = -1.0;
        row[frame::FLAGS] = flags as f64;
        row[frame::NUMBER] = if report.drawn { self.sent as f64 } else { 0.0 };
        row[frame::SUBMIT] = report.submitted;
        row[frame::IN_FLIGHT] = report.in_flight as f64;
        row[frame::ALLOCS] = (alloc::count() - allocations) as f64;
        let end = now_ms();
        self.parts.was(part::REST, end);
        row[frame::PART..].copy_from_slice(&self.parts.ms);
        row[frame::CPU] = end - start;
        Shared::put_row(&self.shared.frames, self.rows % self.shared.frames_kept(), &row);
        self.rows += 1;
        self.put(Now::Frames, self.rows as f64);
        true
    }

    /// The times of this frame, and the seconds since the last one.
    fn next_times(&mut self, raf: f64) -> f32 {
        let gap = (raf - self.last_raf) / 1000.0;
        let dt = gap.clamp(0.0, 0.1) as f32;
        self.last_raf = raf;
        self.time = if self.still {
            self.still_at
        } else {
            self.time + dt as f64
        };
        let jumped = std::mem::take(&mut self.elsewhere);
        self.shown_time = if self.still {
            self.shown = Shown::default();
            self.time
        } else {
            self.shown.go(self.time, gap, jumped)
        };
        self.clock = if self.still {
            self.still_at
        } else {
            let server = self.live.time(raf);
            self.ahead.go(self.time, dt.into(), server)
        };
        dt
    }

    /// The picture, step by step, and whether all of the world was in it. Only without a renderer there is none. Each step finds
    /// the renderer itself, since it changes the rest of the engine beside it.
    fn picture(&mut self, raf: f64, dt: f32, choice: Choice, me: &Me) -> Option<(FrameReport, bool)> {
        let (whose, refused) = self.hear_others(raf, dt, me);
        self.shared.put(Now::Pass, pass::WORLD);
        let eye = self.put_people(whose, refused, choice, dt)?;
        self.reach_out(eye, raf, dt)?;
        self.write_names(whose, eye)?;
        let moves = self.move_world(eye, raf)?;
        let (view, copies, part) = self.look_at(eye, dt, moves)?;
        self.parts.was(part::THINGS, now_ms());
        self.shared.put(Now::Pass, pass::DRAW);
        let report = self.send_picture(&view, raf, dt, moves)?;
        self.parts.was(part::DRAW, now_ms());
        self.shared.put(Now::Pass, pass::REST);
        let all_ready = self.rest_of_world(&report)?;
        self.hear_card(copies, view.copies_to, part)?;
        self.count_submits(&report)?;
        self.keep_jobs()?;
        Some((report, all_ready))
    }

    /// Whether whoever visits is in the world by now.
    fn lets_in(&self) -> bool {
        self.flies || self.settled_at.is_some()
    }

    /// Where everybody else is now, and why the server lets nobody in, or 0.
    fn hear_others(&mut self, raf: f64, dt: f32, me: &Me) -> (Whose, f64) {
        // Up to the picture before: the list of all others belongs to this one.
        for (i, ms) in self.live.most().into_iter().enumerate() {
            self.shared
                .now
                .set_index((Now::OthersStep as usize + i) as u32, ms);
        }
        let lets_in = self.lets_in();
        // Less than nobody: the server has said why. See the small map.
        let refused = f64::from(self.live.refused());
        let began = now_ms();
        self.parts.was(part::MOVE, began);
        self.shared.put(Now::Pass, pass::OTHERS);
        let whose = if lets_in && self.params.crowd > 0 {
            let feet = self.camera.at.moved(Vec3::NEG_Y * touch::EYES);
            let (solid, base) = (&self.feet, self.feet.middle());
            let ground = |at: WorldPos, far: f32| {
                let hit = solid.sweep(0.05, at.from(base), Vec3::NEG_Y * far)?;
                Some(hit.part * far + 0.05)
            };
            let many = (self.params.crowd, self.params.riders);
            if self.params.names {
                self.made_up.are_called();
            }
            self.made_up.go(many, feet, dt, ground);
            Whose::MadeUp
        } else if lets_in && let Some(w) = &self.world {
            let feet = &self.feet;
            let decks = |cell, number| match number {
                OWN_SHIP => feet.own_deck(cell),
                _ => feet.deck_of(w.kind_at(cell)?, number),
            };
            if let Some(name) = self.shared.called(&mut self.named) {
                self.live.call(name);
            }
            let around = Around {
                world: w,
                name: self.params.world.as_deref(),
                made: &self.params.made,
                eyes: self.camera.at,
                ahead: self.camera.rotation() * Vec3::NEG_Z,
                is_phone: self.phone,
                is_quiet: self.settled_at.is_some() && w.unsettled() == 0,
                dt,
                clock: self.clock,
            };
            self.live.go(raf, me, &decks, &around);
            Whose::Live
        } else {
            Whose::Nobody
        };
        let heard = now_ms();
        self.others_ms = self.others_ms.max(heard - began);
        self.parts.was(part::OTHERS, heard);
        (whose, refused)
    }

    /// Everybody whom one sees, oneself too, and from where one sees them.
    fn put_people(&mut self, whose: Whose, refused: f64, choice: Choice, dt: f32) -> Option<Eye> {
        let lets_in = self.lets_in();
        let others = whose.of(&self.live, &self.made_up);
        let r = self.renderer.as_mut()?;
        self.feet.put_ships(others);
        // Only people: nobody who is played by the computer is told of as one.
        let is_person = |o: &&Other| !o.empty && o.name.is_none_or(|n| !n.is_a_bots());
        let people = others.iter().filter(is_person).count();
        let (eyes, ahead) = (self.camera.at, self.camera.rotation() * Vec3::NEG_Z);
        let (mut bots, mut nearest) = (0, f32::INFINITY);
        for o in others.iter().filter(|o| !o.empty && !is_person(o)) {
            let to = (o.at.from(eyes) + Vec3::Y).normalize_or_zero();
            bots += 1;
            if to.dot(ahead) > 0.87 {
                nearest = nearest.min(o.at.from(eyes).length());
            }
        }
        let nearest = if nearest.is_finite() { f64::from(nearest) } else { -1.0 };
        self.shared.put(Now::Bots, f64::from(bots));
        self.shared.put(Now::BotAhead, nearest);
        self.shared.put(Now::OthersMsMost, self.others_ms);
        self.shared.put(Now::Others, if refused > 0.0 { -1.0 - refused } else { people as f64 });
        // Behind the hero, if there is one on foot.
        let (mut here, mut fov_y) = (self.camera.at, FOV_Y);
        let mut turn = self.camera.rotation();
        self.shared.put(Now::Hero, self.hero.have(choice) as f64);
        if choice == Choice::Nobody {
            self.hero.leave(r);
        }
        if (choice != Choice::Nobody || !others.is_empty()) && lets_in {
            let (width, height) = r.size();
            let world = self.world.as_ref();
            let hero_of = |cell| world.and_then(|w| w.hero_of(cell));
            let way = (self.camera.at, self.camera.velocity());
            let soon = self.boards || self.horses;
            let why = (self.hero).load(r, choice, way, hero_of, soon, others);
            let horse = self
                .hero
                .load_horse(r, self.horses && self.walking, self.steed);
            for why in why.into_iter().chain(horse) {
                tell(&self.scope, "warning", &why);
            }
            let on_foot = self.feet.way == Way::Walking && !self.autopilot;
            let on_foot = on_foot && choice != Choice::Nobody;
            let on_foot = world.filter(|_| on_foot).map(|w| OnFoot {
                feet: &self.feet,
                eyes: self.camera.at,
                yaw: self.camera.yaw,
                turn,
                aspect: width as f32 / height as f32,
                light: w.light_at(self.camera.at),
                waves: self.waved.map(|at| (self.time - at) as f32),
            });
            if let Some(seat) = self.hero.go(r, on_foot, dt, self.params.change) {
                (here, turn, fov_y) = (seat.at, seat.turn, seat.fov);
            }
            let sight = Sight {
                eye: here,
                turn: self.camera.rotation(),
                fov_y,
                size: [width, height],
                follows: self.camera.at.from(here),
            };
            self.saw = Some(sight);
            let (company, seated) = (&mut self.company, self.hero.seated());
            let mut figures = 0u32;
            for o in others.iter().filter(|o| !o.empty && !is_person(o) && o.at.from(eyes).length() < 60.0) {
                let who = match o.choice {
                    Choice::Always(who) => Some(who),
                    _ => hero_of(o.at.cell),
                };
                let who = who.filter(|w| seated.contains(&Some(*w))).unwrap_or(Who::SPIRIT);
                figures |= 1 << who.number().min(31);
            }
            self.shared.put(Now::BotFigures, f64::from(figures));
            let wrong = world.and_then(|w| {
                company.go(
                    r,
                    self.hero.files(),
                    seated,
                    others,
                    sight,
                    w,
                    &self.feet,
                    dt,
                    self.params.change,
                )
            });
            if let Some(why) = wrong {
                tell(&self.scope, "warning", &why);
            }
        }
        Some(Eye { here, turn, fov_y })
    }

    /// Who lives here, the doors, and what E does.
    fn reach_out(&mut self, eye: Eye, raf: f64, dt: f32) -> Option<()> {
        let lets_in = self.lets_in();
        let Eye { here, turn, fov_y } = eye;
        let r = self.renderer.as_mut()?;
        let on_feet = self.walking && self.feet.mounted().is_none() && !self.autopilot;
        let looks = self.camera.rotation() * Vec3::NEG_Z;
        // Nobody begins a talk behind the black sheet.
        self.reach.begin(self.camera.at, looks, on_feet && !self.doors.is_dark());
        if let Some(w) = self.world.as_ref().filter(|_| lets_in) {
            let looks = Watch {
                sight: Sight {
                    eye: here,
                    turn,
                    fov_y,
                    size: r.size().into(),
                    follows: Vec3::ZERO,
                },
                eyes: self.walking.then_some(self.camera.at),
                clock: self.clock,
                dt,
            };
            let zone = w.name_at(here.cell).unwrap_or_default();
            let is_due = self.cast.due.is(zone, w.unsettled() == 0, self.camera.velocity().length(), dt);
            if let Some(why) = self.cast.go(r, &self.params, w, looks, is_due, &mut self.reach) {
                tell(&self.scope, "warning", &why);
            }
        }
        let doors = self.feet.doors();
        if let Some((doors, middle)) = doors {
            self.doors.offer(doors, middle, self.cast.talks(), &mut self.reach);
        }
        // Whoever has something for E has offered it by now, and gets the press.
        let presses = [In::Use, In::Hush, In::Answer].map(|k| self.shared.load(k));
        let chosen = self.reach.choose(presses[0]);
        if let Some(What::Enter(n) | What::Leave(n)) = chosen
            && let Some((doors, middle)) = doors
            && let Some(door) = doors.get(n as usize)
        {
            self.doors.go(door, middle, raf / 1000.0);
        }
        let with = match chosen {
            Some(What::Talk(n)) => Some(n as usize),
            _ => None,
        };
        self.cast.hear(with, presses, dt);
        let call = self.cast.calls();
        let (call, line) = call.map_or((None, None), |(c, l)| (Some(c), l));
        for l in self.cast.sounds(self.reach.at()).into_iter().chain(line) {
            let packets = js_sys::Uint8Array::from(&l.packets[..]);
            let _ = self.scope.post_message(&obj(&[
                ("voice", l.name.into()),
                ("lead", l.lead.into()),
                ("samples", l.samples.into()),
                ("lengths", js_sys::Uint32Array::from(&l.lengths[..]).into()),
                ("packets", packets.into()),
            ]));
        }
        if let Some(c) = call {
            let _ = self.scope.post_message(&obj(&[
                ("call", c.sound.into()),
                ("gain", c.gain.into()),
                ("side", c.side.into()),
                ("tone", c.tone.into()),
            ]));
        }
        while let Some((name, text)) = self.cast.says() {
            tell(&self.scope, name, &text);
        }
        let shown = r.bodies.as_ref().map_or([0; 2], |f| [f.many(), f.triangles()]);
        let offers = self.reach.word();
        if offers != self.offered {
            tell(&self.scope, "offer", offers.as_deref().unwrap_or_default());
            self.offered = offers;
        }
        self.shared.put(Now::Bodies, shown[0].into());
        self.shared.put(Now::BodyTriangles, shown[1].into());
        Some(())
    }

    /// The names over their heads.
    fn write_names(&mut self, whose: Whose, eye: Eye) -> Option<()> {
        let Eye { here, fov_y, .. } = eye;
        let others = whose.of(&self.live, &self.made_up);
        let r = self.renderer.as_mut()?;
        let [_, high] = r.picture().map(|n| n as f32);
        // The picture may have fewer pixels than the screen.
        let less = high / self.shared.load(In::Height).max(1) as f32;
        let scale = Scale {
            metre: high * 0.5 / (fov_y * 0.5).tan(),
            point: self.shared.load(In::Ratio).max(100) as f32 / 100.0 * less,
        };
        // What E does goes first: there is room for one.
        let on_foot = self.walking && self.feet.mounted().is_none() && !self.doors.is_dark();
        let lift = || self.feet.lift().filter(|_| on_foot);
        let hint = (self.reach.hint()).or_else(|| lift().and_then(|(at, s)| crate::lifts::sign(at, &s)));
        if let Some(why) = self.over_heads.go(r, others, hint, here, scale) {
            tell(&self.scope, "warning", &why);
        }
        Some(())
    }

    /// What the world needs for this picture. Returns whether the last one is only moved, and then the world stands still.
    fn move_world(&mut self, eye: Eye, raf: f64) -> Option<bool> {
        let Eye { here, turn, .. } = eye;
        let r = self.renderer.as_mut()?;
        // The last picture once more, from here? Then the world stands still for it, and nothing is chosen or copied.
        let moves = self.whole_ago + 1 < self.between && !self.still && r.has_room() && r.may_move(here.cell, here.pos, turn);
        if let Some(w) = &mut self.world
            && r.has_room()
        {
            w.still = self.still;
            w.frames = self.frames;
            w.eyes = self.eyes;
            w.look(turn * Vec3::NEG_Z);
            // If its file fails, nobody comes, and the one that stands there stays.
            let wants = self.horses && self.walking && self.hero.have_horse(self.steed) != GONE;
            let call = match self.feet.is_on_horse() {
                _ if !wants => Call::Over,
                true => Call::Rides,
                false => Call::Comes,
            };
            w.mind_mount(here, turn * Vec3::NEG_Z, call);
            let eye = self.detail_from.unwrap_or(here);
            self.parts.was(part::MOVE, now_ms());
            let times = [raf / 1000.0, self.shown_time, self.clock];
            if !moves {
                // Else that was for a picture that isn't between two worlds after all.
                w.update_rest(r, &mut self.parts);
                w.update(r, [here, eye], times, &mut self.parts, self.early);
            }
        }
        Some(moves)
    }

    /// How the world is looked at now, with what detail copies have, and in what part of the pixels.
    fn look_at(&mut self, eye: Eye, dt: f32, moves: bool) -> Option<(View, f32, f32)> {
        let Eye { here, turn, fov_y } = eye;
        let r = self.renderer.as_mut()?;
        let mut world = self.world.as_mut();
        let cells = world.as_deref().map_or(scene::CELLS, World::cells);
        let one = SkyView {
            share: 1.0,
            ..Default::default()
        };
        let one = (
            [
                one,
                Default::default(),
                Default::default(),
                Default::default(),
            ],
            0.0,
            Default::default(),
        );
        let (skies, sky_look, heaven) = world.as_deref().map_or(one, World::skies);
        let detail_from = self.detail_from.map_or(Vec3::ZERO, |eye| eye.from(here));
        // Somewhere else, or a view from the side of the last one: more than 3 degrees in a frame.
        let looks = turn * Vec3::NEG_Z;
        let turned = self.looked.dot(looks) < 0.9986;
        self.looked = looks;
        if turned || world.as_deref().is_some_and(|w| w.jumped) {
            self.hiding.jumped();
            self.trunks.jumped();
        }
        let next = r.frame_number() + 1;
        if world.as_deref().is_some_and(|w| w.jumped) {
            self.thin.jumped(next);
            self.meadow.jumped(next);
        }
        self.thin.passed(next, dt);
        self.meadow.passed(next, dt);
        #[cfg(not(target_arch = "wasm32"))]
        if self.params.ms == Params::default().ms {
            // One picture at a time while it loads says nothing.
            self.pace.beat(r.most_in_flight == 1 || r.has_room());
        }
        // Not on phones. And where the canvas has given way already, the picture on it stays as large as anywhere.
        let is_whole = r.size() == wanted_size(&self.shared, &self.params, self.taken.share.pixels());
        let least = world.as_deref().filter(|_| is_whole && !self.phone).and_then(|w| w.least_picture(here.cell));
        self.pace.may_go_to(least);
        if world.as_deref().is_some_and(|w| w.jumped) {
            self.pace.jumped(next);
        }
        if !self.still {
            self.pace.passed(dt, r.frame_number() + 1);
            self.canvas.passed(dt, self.pace.part);
        }
        #[cfg(not(target_arch = "wasm32"))]
        if r.most_in_flight > 1 {
            r.most_in_flight = most_ahead(&self.params, self.taken.share).min(self.pace.ahead);
        }
        // Pictures for comparing are always whole.
        let part = if self.still { 1.0 } else { self.pace.part };
        let part = self.part.unwrap_or(part);
        r.set_part(part);
        if let Some(w) = world.as_deref_mut() {
            w.drawn_at(part, r.size());
        }
        let [_, copies] = world.as_deref().map_or([1.0; 2], World::detail);
        // Shapes from this error on only know the painted look. They come nearer as detail gives way,
        // and the live look has to be gone by then, or the change would show.
        let mut far = self.params.live.unwrap_or(1e9);
        if let Some(w) = world.as_deref().filter(|_| self.params.live.is_some()) {
            far = far.min(w.live_reach());
        }
        // Pictures for comparing have it on all the time, or never.
        let pays = self.hiding.now(r.frame_number() + 1) || self.still;
        let hiding = self.params.hiding && self.taken.hiding() && !self.show_hidden && pays;
        // Those come and go also while the time stands, or a price taken then wouldn't be what a player pays.
        let trunks = self.trunks.now(r.frame_number() + 1);
        if world.as_deref().is_some_and(|w| self.two_anew.now(here, w.jumped, w.seats_filled, || w.settled(r))) {
            self.two.begins_anew();
        }
        // The first pictures of a place are the heaviest ones, and the driver keeps the room for their corners for good. Painted once,
        // two passes keep nothing, so there they are on until it shows whether they pay.
        if r.gpu.setup.once > 0 && world.as_deref().is_some_and(|w| w.jumped) {
            self.two.jumped();
        }
        let two = r.has_two_passes() && (self.passes == 2 || self.passes == 1 && self.two.now(r.frame_number() + 1));
        let small = !r.pools.sizes.is_large();
        let view = View {
            cell: here.cell,
            pos: here.pos,
            rotation: turn,
            fov_y,
            near: NEAR,
            skies,
            sky_look,
            heaven,
            mist: world.as_deref().and_then(World::mist),
            time: self.shown_time as f32,
            blend: (far * 160.0 / 240.0, far),
            holes: self.show_holes.then_some(cells),
            reach: world.as_deref().map_or(1.0, World::reach),
            soft: world.as_deref().map_or([1.0, 0.0, 1.0], World::soft),
            test: self.test,
            crowns: self.crowns,
            names: self.names,
            show_missing: self.show_missing,
            signs_far: world.as_deref().is_some_and(World::signs_far),
            lose_near: self.lose_near,
            detail_from,
            copies_to: self.thin.now(next),
            whole_to: world.as_deref().map_or(0.0, |w| w.whole_to),
            hiding,
            two_passes: two,
            trunks: (self.params.trunks > 0 && trunks).then_some(self.params.trunks as f32 / 1000.0),
            // Not on phones, until its price is known there.
            sun: world.as_deref().and_then(World::sun).filter(|_| self.sun > 0 && !self.phone),
            sun_number: world.as_deref().map_or(0, World::sun_number),
            sun_from: world.as_deref().map_or(gpu::sun::ABOVE, World::sun_from),
            sun_there: world.as_deref().map_or(0.0, World::sun_there),
            sun_always: self.sun == 2,
            settle: self.still || world.as_deref().is_some_and(World::arrives),
            // 32 MB, or 8 for a card that has less room.
            sun_edge: self.sun_edge.unwrap_or(if small { 2048 } else { 4096 }),
            contact: if self.params.low { 0.0 } else { self.contact.unwrap_or_else(|| world.as_deref().map_or(0.0, World::contact)) },
            shafts: world.as_deref().and_then(World::shafts).filter(|_| self.shafts),
            beams: world.as_deref().and_then(World::beams).filter(|_| self.beams),
            air: world.as_deref().map_or_else(Default::default, World::air),
            high: (world.as_deref())
                .filter(|w| !self.walking && !w.stands_high())
                .map_or(0.0, |w| w.surface(self.camera.at)),
            plants: (
                world.as_deref().map_or(1.0, World::reach) / PLANT_ERROR,
                if self.bare { 0.0 } else { self.params.plants * self.meadow.now(next) },
            ),
            // In low graphics a pixel, or thin ones would flicker without `aa`.
            blades: if self.params.low { 1.0 } else { 0.0 },
        };
        if let Some(w) = world.as_mut().filter(|_| !moves) {
            let (width, height) = r.size();
            let planes = view.row(width, height).planes;
            let px = height as f32 * 0.5 / (view.fov_y * 0.5).tan();
            w.grow(r, here, detail_from, planes, px, view.plants.1);
        }
        Some((view, copies, part))
    }

    /// Hands the picture to the card.
    fn send_picture(&mut self, view: &View, raf: f64, dt: f32, moves: bool) -> Option<FrameReport> {
        let (here, turn) = (WorldPos { cell: view.cell, pos: view.pos }, view.rotation);
        let r = self.renderer.as_mut()?;
        r.pools.write_for_nothing(&r.gpu, self.writes);
        // Pictures for comparing are of one moment. And what one sees through leaves no depth, so the water that somebody is in
        // would lie under them: then each picture is drawn with its world.
        let feet = self.camera.at.pos.y - touch::EYES;
        let is_wet = self.walking && self.hero.water(r).is_some_and(|water| water > feet);
        // A lift or a ferry is the world's too, and that is drawn half as often: it would shake under their feet. A board, a
        // mount and a ship belong to the bodies.
        let on = self.feet.deck().filter(|d| self.walking && !d.0.is_ship()).map(|d| d.2.pos);
        let is_carried = on.zip(self.was_on).is_some_and(|(on, was)| on.distance(was) > 1e-4);
        self.was_on = on;
        r.apart = self.between > 1 && !self.still && !is_wet && !is_carried;
        // What is drawn now is seen in the pictures after this one, so it is drawn from where the camera is in the middle of
        // them. If it goes another way after all, less than it has moved has to be drawn out at the picture's edge.
        let times = (self.between as f32 + 1.0) / 2.0 * (BEAT / dt).min(1.0);
        let (at, rotation) = further(self.was_at.unwrap_or((here, turn)), (here, turn), times);
        self.was_at = Some((here, turn));
        // Half a picture's way is still missing on one side or the other, and a hand never goes on quite as it went. So the
        // world's picture is wider then. A step to the side counts as with something three metres away.
        let (width, height) = r.size();
        let off = (self.between as f32 - 1.0) / (self.between as f32 + 1.0) * 1.5;
        let [ahead, step] = [rotation * Vec3::NEG_Z, at.from(here)].map(|v| turn.inverse() * v);
        let beside = [(ahead.x.abs(), step.x), (ahead.y.abs(), step.y)].map(|(a, s)| (a + s.abs() / 3.0) * off);
        let touched = self.shared.load(In::Touched);
        if touched != self.touched.0 {
            self.touched = (touched, raf);
        }
        let least = if raf - self.touched.1 < TOUCHED_MS { TOUCHED } else { [0.0; 2] };
        let beside = [beside[0].max(least[0]), beside[1].max(least[1])];
        let fov_y = wider(view.fov_y, width as f32 / height as f32, beside);
        let next = View { cell: at.cell, pos: at.pos, rotation, fov_y, ..*view };
        let moved = if moves { r.draw_between(view) } else { None };
        self.whole_ago = if moved.is_some() { self.whole_ago + 1 } else { 0 };
        let report = moved.unwrap_or_else(|| r.draw(view, &next, self.sent + 1));
        self.sent += report.drawn as u32;
        if report.drawn {
            self.trip.drew();
        }
        if report.drawn {
            self.drawn_raf = raf;
        }
        Some(report)
    }

    /// What the world does once the picture is on its way. Returns whether all of it was in there.
    fn rest_of_world(&mut self, report: &FrameReport) -> Option<bool> {
        let r = self.renderer.as_mut()?;
        let world = self.world.as_ref();
        let all_ready = world.map_or(report.baked_lists == 0, |w| w.settled(r)) && self.thin.is_calm() && self.meadow.is_calm();
        // The picture after a new world has time for it: that draws none.
        let later = r.apart && report.drawn && self.whole_ago == 0;
        if let Some(w) = self.world.as_mut().filter(|_| !later) {
            let before = r.pools.written();
            w.update_rest(r, &mut self.parts);
            if r.apart && r.pools.written() > before {
                r.send_written();
            }
            if let Some(why) = w.floor_wrong() {
                tell(&self.scope, "warning", &why);
            }
        }
        let ready = r.pipelines.scheduler().counts().ready;
        self.most_pipelines = self.most_pipelines.max(ready);
        let errors = r.gpu.errors.borrow().count;
        if errors > self.told_errors {
            self.told_errors = errors;
            if let Some(text) = r.gpu.errors.borrow().first.last() {
                tell(&self.scope, "gpu_error", text);
            }
        }
        Some(all_ready)
    }

    /// What the card has measured and counted since then, for the rows of those frames and for whatever goes by it. The times of
    /// this frame come the same way later.
    fn hear_card(&mut self, copies: f32, copies_to: f32, part: f32) -> Option<()> {
        let r = self.renderer.as_mut()?;
        let number = r.frame_number();
        self.row_of_frame[number as usize % 64] = (number, self.rows);
        let mut newest = None;
        let world = self.world.as_ref();
        let mut full_from = None;
        while let Some(s) = r.take_sample() {
            // Coarser ones still find room two halvings of size further on: `COARSE_WAY_OUT`.
            full_from = Some(if s.short > 0 { s.short + 16 } else { 0 });
            let (n, row) = self.row_of_frame[s.frame as usize % 64];
            self.lost_rows += s.lost as f64;
            self.crowded += (s.short > 0) as u32 as f64;
            self.shared.put(Now::CrowdedFrom, s.short_from() as f64);
            if s.total >= 0.0 {
                self.pace.took(s.frame, s.total);
            }
            self.triangles = s.triangles;
            self.triangles_drawn_most = self.triangles_drawn_most.max(s.triangles);
            let mut full = s.full(&r.pools.sizes, r.pools.sizes.aims());
            if r.pools.sizes.trials.lean && s.lost > 0 {
                // As in `World::counted`: by what was asked for.
                full = full.max((s.triangles as f32 + s.lost as f32) / r.pools.sizes.aims() as f32);
            }
            self.hiding
                .counted(s.frame, s.hidden + s.hidden_in_cull, s.hidden_copies, full);
            // In two passes trunks don't hide anything of their own.
            self.trunks.counted(s.frame, s.seen, s.hidden > 0 && !(r.has_two_passes() && (self.passes == 2 || self.passes == 1 && self.two.was_on(s.frame))));
            if self.passes == 1 {
                self.two.counted(s.frame, s.seen, s.hidden > 0);
                // As long as things come, nobody knows yet what will be hidden.
                if !(r.gpu.setup.once > 0 && self.two_anew.waits()) {
                    self.two.hides(s.frame, s.seen, s.hidden_in_cull);
                }
            }
            let settling = self.still || world.is_some_and(World::settles);
            let counts = thin::Counts { portions: s.portions, copies_looked_at: s.copies_looked_at, full };
            // On a lean computer the card makes copies coarser, and the smallest go by themselves. With their distances at a fifth what
            // stands in for a tree stood inside it from there on, so there was more to draw and not less.
            let quality = if r.pools.sizes.trials.lean { 1.0 } else { copies };
            let load = thin::load(counts, &r.pools.sizes, r.first_copy(), quality);
            self.thin.counted(s.frame, load, settling);
            self.meadow.counted(s.frame, thin::plants(s.made_of[0], s.triangles.saturating_sub(s.made_of[0]), s.short > 0, &r.pools.sizes), settling);
            newest = Some(s);
            for (now, v) in [
                (Now::LookedAt, s.looked_at),
                (Now::Seen, s.seen),
                (Now::Copies, s.copies),
                (Now::CopiesLookedAt, s.copies_looked_at),
                (Now::CopyPortions, s.portions),
                (Now::TrianglesPlants, s.made_of[0]),
                (Now::TrianglesCopies, s.made_of[1]),
                (Now::TrianglesBeside, s.made_of[2]),
                (Now::LargeTrees, s.large[0]),
                (Now::LargeThings, s.large[1]),
                (Now::ListTriangles, r.pools.sizes.aims()),
                (Now::TrianglesDrawn, s.triangles),
                (Now::TrianglesPainted, s.painted),
                (Now::Hidden, s.hidden),
                (Now::HiddenCopies, s.hidden_copies),
                (Now::HiddenInCull, s.hidden_in_cull),
                (Now::HiddenTriangles, s.hidden_triangles),
                (Now::Hiders, s.hiders),
                (Now::LeftOut, s.lost),
                (Now::LeftOutLeaves, s.lost_leaves),
            ] {
                self.shared.put(now, v as f64);
            }
            self.copies_lowest = self.copies_lowest.min(copies);
            for (now, v) in [
                (Now::CopyDetail, copies),
                (Now::CopiesTo, copies_to),
                (Now::CopyDetailLowest, self.copies_lowest),
                (Now::Picture, self.part.unwrap_or(part)),
                (Now::PictureLowest, self.pace.smallest),
            ] {
                self.shared.put(now, v as f64);
            }
            if n == s.frame {
                let at = (row % self.shared.frames_kept() * frame::COLUMNS) as u32;
                for (c, v) in [
                    (frame::GPU, s.total),
                    (frame::GPU_WARM, s.warm),
                    (frame::CULL, s.cull),
                    (frame::MAIN, s.main),
                    (frame::BLOOM, s.bloom),
                    (frame::TONE, s.tone),
                    (frame::TRIANGLES, s.triangles as f32),
                ] {
                    self.shared.frames.set_index(at + c as u32, v as f64);
                }
            }
        }
        if let Some(w) = &mut self.world {
            r.take_shown(|words| w.brain_showed(words));
            w.full_from = full_from.unwrap_or(w.full_from);
        }
        // Once a frame, or detail would go twice as fast where two answers come together.
        if let (Some(w), Some(s)) = (&mut self.world, &newest) {
            w.counted(s, &r.pools.sizes);
        }
        Some(())
    }

    /// Which submits the card has finished, and what went out with this one.
    fn count_submits(&mut self, report: &FrameReport) -> Option<()> {
        let r = self.renderer.as_mut()?;
        let number = r.frame_number();
        while self.done_seen < r.submits_done() {
            self.done_seen += 1;
            let (frame, row) = self.frame_of_submit[self.done_seen as usize % 64];
            self.pace.waited(r.waited(self.done_seen) as f32);
            if !self.taken.clock {
                self.pace.answered(frame, r.busy(self.done_seen) as f32);
            }
            let at = (row % self.shared.frames_kept() * frame::COLUMNS + frame::DONE) as u32;
            self.shared.frames.set_index(at, r.done_at(self.done_seen));
        }
        if report.drawn {
            self.frame_of_submit[report.submit as usize % 64] = (number, self.rows);
            let written = r.pools.written();
            self.last_sent.rotate_right(1);
            self.last_sent[0] = loss::Sent {
                submit: report.submit,
                bytes: written - self.written,
                warmed: report.warmed,
                triangles: self.triangles,
            };
            self.written = written;
        }
        Some(())
    }

    /// What became of the shaders that were asked for.
    fn keep_jobs(&mut self) -> Option<()> {
        let r = self.renderer.as_mut()?;
        while let Some(j) = r.pipelines.next_record() {
            let mut row = [0.0; job::COLUMNS];
            row[job::ASKED] = j.asked;
            row[job::STARTED] = j.started;
            row[job::FINISHED] = j.finished;
            row[job::READY] = j.ready;
            row[job::START_COST] = j.start_cost as f64;
            row[job::FINISH_COST] = j.finish_cost as f64;
            row[job::START_FRAME] = j.start_frame as f64;
            row[job::WARM_FRAME] = j.warm_frame as f64;
            row[job::OK] = j.ok as u8 as f64;
            row[job::WHICH] = self.world.as_ref().map_or(-1.0, |w| w.which(j.content));
            Shared::put_row(&self.shared.jobs, self.job_rows % job::ROWS, &row);
            self.job_rows += 1;
        }
        Some(())
    }

    /// For `engine2.place()`: the map on the page follows every frame.
    fn write_place(&self) {
        let Some(w) = &self.world else { return };
        let at = self.camera.at;
        let world = |k: usize, v: f32| at.cell[k] as f64 * CELL_METRES as f64 + v as f64;
        self.put(Now::WorldX, world(0, at.pos.x));
        self.put(Now::WorldY, at.pos.y as f64);
        self.put(Now::WorldZ, world(1, at.pos.z));
        self.put(Now::Heading, self.camera.yaw as f64);
        self.put(Now::Pitch, self.camera.pitch as f64);
        let eye = self.saw.map_or(at, |s| s.eye).from(at);
        self.put(Now::EyeX, eye.x as f64);
        self.put(Now::EyeY, eye.y as f64);
        self.put(Now::EyeZ, eye.z as f64);
        let swims = self.feet.swims().map_or(0, |under| 1 + u32::from(under));
        self.put(Now::Swims, swims.into());
        let mount = self.feet.mounted();
        let mount = mount.map_or(0, |m| m.number);
        self.put(Now::Mount, mount.into());
        // Only whoever is on foot can call one by a button. Water for a boat is looked for further round, so not in each frame.
        if self.walking && self.rows.is_multiple_of(32) {
            self.put(Now::Steed, self.offered());
        }
        self.put(Now::Clock, self.clock);
        let kind = w.kind_at(at.cell).map_or(0, |k| k + 1);
        self.put(Now::KindHere, kind as f64);
    }

    fn write_now(&self, baked_lists: u32) {
        let Some(r) = &self.renderer else { return };
        // The overlay reads these a few times a second; no need to write them each frame. The
        // loading screen shows them move.
        if self.settled_at.is_some() && !self.rows.is_multiple_of(16) {
            return;
        }
        let (c, t) = (
            r.pipelines.scheduler().counts(),
            r.pipelines.scheduler().totals(),
        );
        let at = self.camera.at;
        for (n, v) in [
            (Now::Jobs, self.job_rows as f64),
            (Now::Queued, c.queued as f64),
            (Now::Compiling, c.compiling as f64),
            (Now::Warming, c.warming as f64),
            (Now::Ready, c.ready as f64),
            (Now::Started, t.started as f64),
            (Now::Failed, t.failed as f64),
            (Now::Stale, t.stale as f64),
            (Now::Evicted, t.evicted as f64),
            (Now::Late, t.late as f64),
            (Now::Refused, t.refused as f64),
            (Now::BakedLists, baked_lists as f64),
            (Now::TrianglesMost, r.pools.sizes.triangles() as f64),
            (Now::TrianglesDrawnMost, self.triangles_drawn_most as f64),
            (Now::GpuErrors, r.gpu.errors.borrow().count as f64),
            (Now::WasmBytes, alloc::memory_bytes() as f64),
            (Now::CellX, at.cell[0] as f64),
            (Now::CellZ, at.cell[1] as f64),
            (Now::X, at.pos.x as f64),
            (Now::Y, at.pos.y as f64),
            (Now::Z, at.pos.z as f64),
            (Now::Speed, self.camera.speed() as f64),
            (Now::HeightAbove, self.height_above(at) as f64),
            (Now::Autopilot, self.autopilot as u8 as f64),
            (Now::ListsFull, self.lost_rows),
            (Now::Passes, r.drew_in as f64),
            (Now::Crowded, self.crowded),
            (Now::Way, self.feet.way as u8 as f64),
            (Now::SolidHere, self.feet.known() as u8 as f64),
            (Now::SolidPages, self.feet.stats().pages as f64),
            (Now::SolidMissed, self.feet.stats().missed as f64),
            (Now::SolidShort, self.feet.stats().short as f64),
            (Now::WalkHeld, self.feet.counts()[0] as f64),
            (Now::WalkRescued, self.feet.counts()[1] as f64),
            (Now::WaterHere, self.hero.water(r).map_or(-1e6, f64::from)),
            (Now::Lifted, self.hero.lifted() as f64),
            (Now::Stands, self.feet.stands() as u8 as f64),
            (Now::Rides, self.feet.riding().is_some() as u8 as f64),
            (Now::Horse, self.feet.is_on_horse() as u8 as f64),
            (
                Now::SolidWaits,
                match self.feet.lacks() && !self.autopilot {
                    false if self.feet.hangs() && !self.autopilot => 3.0,
                    true if crate::hero::PAUSED.get() => 2.0,
                    waits => waits as u8 as f64,
                },
            ),
            (Now::Dark, (self.feet.is_dark() || self.doors.is_dark()) as u8 as f64),
            (
                Now::WalkRefused,
                (self.last_raf - self.refused_at < 5000.0) as u8 as f64,
            ),
            (Now::SolidMs, self.solid_ms[0]),
            (Now::SolidMsMost, self.solid_ms[1]),
        ] {
            self.put(n, v);
        }
        let Some(w) = &self.world else { return };
        let s = w.stats();
        #[cfg(feature = "count")]
        {
            let (groups, px) = w.missing();
            self.put(Now::Missing, groups as f64);
            self.put(Now::MissingPx, px as f64);
        }
        let seats = w.seats_taken();
        let left = w.left_out();
        let most = left.most.map(|[kind, model, n]| if n > 0 { f64::from(kind + 1) * 2f64.powi(40) + f64::from(model.min(0xffff)) * 2f64.powi(24) + f64::from(n.min(0xff_ffff)) } else { 0.0 });
        let ahead = self.camera.looks_at();
        let kind = |cell| w.kind_at(cell).map_or(0.0, |k| (k + 1) as f64);
        for (n, v) in [
            (Now::ZoneHere, kind(at.cell)),
            (Now::ZoneAhead, kind(ahead)),
            (Now::AheadX, ahead[0] as f64),
            (Now::AheadZ, ahead[1] as f64),
            (Now::Pages, (s.pages_needed + s.pages_spare) as f64),
            (Now::PagesCopied, s.copied_pages as f64),
            (Now::Tiles, (s.tiles_needed + s.tiles_spare) as f64),
            (Now::Making, w.compiling(r)),
            (Now::PagesLate, s.late_pages as f64),
            (Now::LateAfter, s.late_after as f64),
            (Now::NearLacks, s.near_lacks as f64),
            (Now::NearFlips, s.near_flips as f64),
            (Now::NearLate, s.late_near as f64),
            (Now::LatePx, s.late_px as f64),
            (Now::PagesWaiting, (s.queued + s.in_flight) as f64),
            (Now::LoaderMs, w.loader_ms.get()[0]),
            (Now::LoaderMs2, w.loader_ms.get()[1]),
            (Now::LoaderMs3, w.loader_ms.get()[2]),
            (Now::LoaderMs4, w.loader_ms.get()[3]),
            (Now::Margin, s.margin as f64),
            (Now::ViewTris, s.view_tris as f64),
            (Now::ViewTrisMost, w.config().view_tris as f64),
            (Now::TrianglesWanted, w.wants_tris() as f64),
            (Now::PagesNeeded, s.pages_needed as f64),
            (Now::PagesSpare, s.pages_spare as f64),
            (Now::StreamQueued, s.queued as f64),
            (Now::InFlight, s.in_flight as f64),
            (Now::UnderWayMost, s.under_way_most as f64),
            (Now::StreamNodes, s.nodes as f64),
            (Now::StreamEntries, s.entries as f64),
            (Now::Easing, s.easing as f64),
            (Now::CutLeft, s.cut_left as f64),
            (Now::WantLeft, s.want_left as f64),
            (Now::Written, r.pools.written()),
            (Now::Writes, r.pools.writes()),
            (Now::PoolBytes, r.pools.bytes() as f64),
            (Now::LongestWait, r.gpu.longest_wait()),
            (Now::NearPx, s.near_px[0].max(s.near_px[1]) as f64),
            (Now::SeenPx, s.seen_px[0].max(s.seen_px[1]) as f64),
            (Now::StreamRows, w.config().rows as f64),
            (Now::StreamAspect, w.config().aspect as f64),
            (Now::PlantBlocks, w.plant_blocks() as f64),
            (Now::PlantBlocksLost, w.plants_lost as f64),
            (Now::PlantMapsShort, w.maps_short as f64),
            (Now::NumbersLost, w.numbers.lost as f64),
            (Now::Absent, if r.pools.sizes.trials.lean { left.all() as f64 } else { -1.0 }),
            (Now::MissingUnasked, left.unasked as f64),
            (Now::MissingComing, left.coming as f64),
            (Now::MissingHeld, left.held as f64),
            (Now::MissingNoRoom, left.no_room as f64),
            (Now::MissingMost, most[0]),
            (Now::MissingSecond, most[1]),
            (Now::MissingThird, most[2]),
            (Now::SeatsFile, seats[0] as f64),
            (Now::SeatsTables, seats[1] as f64),
            (Now::SeatsPlants, seats[2] as f64),
            (Now::SeatsModels, seats[3] as f64),
            // Kinds with shaders of any sort: three rungs, one line.
            (Now::SeatsShaders, seats[4..].iter().copied().max().unwrap_or(0) as f64),
            (Now::SeatsFilled, w.seats_filled as f64),
            (Now::RowsVisited, w.visited() as f64),
            (Now::ModelRooms, w.rooms_used() as f64),
            (Now::ModelRoomsShort, w.no_room as f64),
            (Now::ModelRoomsSentAway, w.sent_away as f64),
            (Now::ModelRoomsSentAwaySeen, w.sent_away_seen as f64),
            (Now::ModelRoomsGiven, w.given[0] as f64),
            (Now::ModelRoomsGrown, w.given[1] as f64),
            (Now::ModelRoomsBytes, w.given[2] as f64),
            (Now::ModelRoomsLate, w.came_late as f64),
            (Now::ModelPartsAsked, w.parts_asked[0] as f64),
            (Now::ModelPartsAskedMost, w.parts_asked[1] as f64),
            (Now::ModelParts, w.rooms_rows()[0] as f64),
            (Now::ModelMovers, w.rooms_rows()[1] as f64),
            (Now::Loosened, s.quality_frames as f64),
            (Now::Quality, s.quality as f64),
            (Now::Shrunk, w.shrunk() as f64),
            (Now::LiveReach, w.live_reach() as f64),
            (Now::LimitPages, s.full[0] as f64),
            (Now::LimitTiles, s.full[1] as f64),
            (Now::LimitNodes, s.full[2] as f64),
            (Now::LimitEntries, s.full[3] as f64),
            (Now::LimitFiner, s.full[4] as f64),
            (Now::LimitTextures, s.full[5] as f64),
            (Now::LimitView, s.full[6] as f64),
        ] {
            self.put(n, v);
        }
    }
}

/// The window's size in real pixels, but no more than `most` of them. A size from the address
/// stands as it is.
fn wanted_size(shared: &Shared, p: &Params, most: f64) -> (u32, u32) {
    let ratio = shared.load(In::Ratio).max(100) as f32 / 100.0;
    let part = p.scale * if p.density > 0.0 { (p.density / ratio).min(1.0) } else { 1.0 };
    let size = |fixed: Option<u32>, place| {
        fixed.unwrap_or((shared.load(place).max(16) as f32 * part).round() as u32)
    };
    let all = (size(p.width, In::Width), size(p.height, In::Height));
    match (p.width, p.height) {
        (None, None) => within(all, most),
        _ => all,
    }
}

fn tell(scope: &DedicatedWorkerGlobalScope, name: &str, text: &str) {
    let _ = scope.post_message(&obj(&[(name, text.into())]));
}

fn fail(scope: &DedicatedWorkerGlobalScope, shared: &Shared, text: &str) {
    // Where this page gets no answer, a new one may.
    let silent = text.contains(gpu::device::NO_ANSWER);
    tell(scope, if silent { "unanswered" } else { "error" }, text);
    shared.put(Now::State, FAILED);
}

/// So long with everything in and no loss means that the card can hold it.
const WELL_MS: f64 = 60_000.0;

/// So long the card has peace after a loss.
const PEACE_MS: i32 = 1_500;

/// Without a frame for this long, the worker counts itself asleep.
const ASLEEP_MS: f64 = 500.0;

/// The page is being left: gives the graphics card back in good order, and says when that's done.
async fn leave(app: Rc<RefCell<App>>) {
    let renderer = {
        let mut a = app.borrow_mut();
        a.leaving = true;
        a.renderer.take()
    };
    if let Some(r) = renderer {
        r.close().await;
    }
    app.borrow().put(Now::Gone, 1.0);
}

/// Opens a new device after a loss and carries on from the same place.
async fn restart(app: Rc<RefCell<App>>) {
    let Some(old) = app.borrow_mut().renderer.take() else {
        return;
    };
    let reason = old.gpu.lost().unwrap_or_default();
    let (on_purpose, silent) = (loss::on_purpose(&reason), loss::silent(&reason));
    let switching = std::mem::take(&mut app.borrow_mut().switching) && on_purpose;
    let anew = std::mem::take(&mut app.borrow_mut().anew) && switching;
    let lost_at = now_ms();
    let slept = lost_at - app.borrow().back_at < loss::AFTER_SLEEP_MS;
    let (state, params, groups, blame) = {
        let mut a = app.borrow_mut();
        let loading = a.settled_at.is_none();
        let follows = a.losses.one_more(&reason, switching, slept, loading, lost_at);
        let less = a.taken.less().filter(|_| follows.takes_less);
        let busy = match &a.world {
            Some(w) => w.busy_shaders(&old),
            None => Vec::new(),
        };
        let doing = if loading { "loading" } else { "flying" };
        let sent = loss::last_sent(&a.last_sent, old.submits_done());
        let next = less.map_or(String::new(), |t| format!("; next with {}", t.says()));
        let doing = format!("{doing}, {}, {sent}", a.taken.says());
        (a.last_sent, a.written) = (Default::default(), 0.0);
        let reason = loss::says(&reason, a.losses.count, now_ms() / 1000.0, &doing, &busy) + &next;
        if follows.gives_up && less.is_none() {
            let text = format!("{} times in a minute the graphics card was lost: {reason}", loss::MANY_LOSSES);
            return fail(&a.scope, &a.shared, &text);
        }
        if let Some(times) = follows.silent {
            let text = format!("{times} times the graphics card was lost: {reason}");
            return fail(&a.scope, &a.shared, &text);
        }
        a.put(Now::DeviceLosses, a.losses.count as f64);
        let state = a.shared.get(Now::State);
        a.put(Now::State, RESTARTING);
        if !switching {
            tell(&a.scope, "lost", &reason);
        }
        if let Some(less) = less {
            let next = a.next.or_else(|| a.taken.too_short().filter(|_| old.pools.has_grown()));
            a.next = next.filter(|n| n.share.is_below(less.share));
            a.taken = less;
            a.most_pixels = a.most_pixels.min(less.share.pixels());
            tell(&a.scope, "pools", less.share.name());
            tell(&a.scope, "takes", &less.says());
            tell(&a.scope, "known", &a.next.unwrap_or(less).to_remember());
        }
        (state, a.params.clone(), a.groups.clone(), follows.blame)
    };
    if !on_purpose {
        gpu::device::sleep(PEACE_MS).await;
    }
    gpu::device::seen().await;
    let (sizes, size, taken) = {
        let a = app.borrow();
        // A device that is opened for one place may have the stores that this place needs.
        let large = anew && a.world.as_ref().is_some_and(|w| w.is_large_at(a.camera.at.cell));
        let sizes = a.params.sizes_at(a.taken.share, large);
        let size = wanted_size(&a.shared, &a.params, a.most_pixels);
        a.put(Now::PoolBytes, sizes.bytes() as f64);
        a.put(Now::Width, size.0 as f64);
        a.put(Now::Height, size.1 as f64);
        (sizes, size, a.taken)
    };
    let has_world = app.borrow().world.is_some();
    let (block, setup) = (old.counter_block(), Setup { slept, ..setup_of(&params, &taken, has_world) });
    let setup = Setup { again: anew, refused: if anew { params.anew.unwrap_or(0).saturating_sub(1) } else { 0 }, ..setup };
    let blame = if taken.own_shaders() {
        blame
    } else {
        Blame::All
    };
    // Taken out meanwhile, because messages and frames go on arriving.
    let mut world = app.borrow_mut().world.take();
    let filled = async {
        let mut r = old.reopen(blame, !on_purpose, sizes, size, setup).await?;
        let filled = match &mut world {
            Some(w) => {
                w.own_shaders = Shaders::of(taken.own_shaders(), params.painted);
                (w.swift, w.regain) = (params.swift_on(taken.share), params.regain); // the pools may be smaller now
                if anew {
                    w.starts_over();
                }
                w.refill(&mut r).await
            }
            None => fill(&mut r, &params, &groups).map(|_| ()),
        };
        match filled {
            Err(e) if r.gpu.lost().is_none() => Err(e),
            // Lost once more on the way. The next frame sees that, and all this starts again.
            _ => Ok(r),
        }
    };
    let filled = filled.await;
    let mut a = app.borrow_mut();
    a.world = world;
    if a.leaving {
        return; // the browser takes back whatever was opened
    }
    match filled {
        Ok(r) => {
            a.renderer = Some(r);
            a.feet.forget();
            a.hero.new_card();
            a.company.new_card();
            a.cast.new_card();
            a.over_heads.new_card();
            a.done_seen = 0; // it counts its submits from 1 again
            let loading = a.settled_at.is_none();
            let most_in_flight = most_ahead(&a.params, a.taken.share);
            if let Some(r) = &mut a.renderer {
                r.show_counter(block);
                r.most_in_flight = if loading { 1 } else { most_in_flight };
            }
            (a.proven, a.loaded, a.opened_at) = (false, false, now_ms());
            if anew {
                gpu::js::step("anew", (now_ms() - lost_at).into());
            }
            a.put(Now::HasTimestamps, taken.clock as u8 as f64);
            a.put(Now::State, state);
            if let Some(r) = a.renderer.as_ref().filter(|_| slept) {
                let (tries, s) = (r.gpu.tries, (now_ms() - lost_at) / 1000.0);
                let how = if silent { "silent" } else { "lost" };
                let text = format!("After a sleep the graphics card was {how}. Try {tries} gave a new one, and the world was there again {s:.1} s later");
                tell(&a.scope, "woken", &text);
            }
        }
        Err(e) if slept && gpu::device::is_refused(&e) => {
            a.put(Now::State, FAILED);
            tell(&a.scope, "no_card", &e);
        }
        Err(e) => fail(&a.scope, &a.shared, &e),
    }
}

/// The first message: the canvas, the shared memory and the address options.
pub async fn start(data: JsValue) {
    let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
    let shared = Shared::from_js(&get(&data, "shared"));
    if let Err(e) = run(&scope, &shared, &data).await {
        fail(&scope, &shared, &e);
    }
}

async fn run(
    scope: &DedicatedWorkerGlobalScope,
    shared: &Shared,
    data: &JsValue,
) -> Result<(), String> {
    let word = |name| get(data, name).as_string().unwrap_or_default();
    let mut params = Params::on_page(&word("query"), get(data, "low").is_truthy(), &word("picked"))?;
    params.made = get(data, "made").as_string().unwrap_or_default();
    params.rested = get(data, "rested").as_string().unwrap_or_default();
    if let Ok(pose) = Pose::try_from(numbers_in(data, "at"))
        && pose.iter().all(|n| n.abs() < 1e6)
    {
        params.at = Some(pose);
    }
    let navigator = get(scope, "navigator");
    let browser = get(&navigator, "userAgent").as_string().unwrap_or_default();
    let phone = get(data, "phone").is_truthy();
    let asked = params.tight;
    params.on_machine(&browser, phone);
    let memory = get(&navigator, "deviceMemory").as_f64();
    let known = get(data, "known").as_string();
    let died = get(data, "died").as_string();
    let ends = get(data, "ends").as_f64().unwrap_or(0.0) as u32;
    let plainer = match params.pools {
        Some(share) if asked == Some(true) => !share.holds_a_city_packed(),
        Some(share) => share.is_small(),
        None if asked == Some(true) => !Taken::holds_a_city_packed(memory, phone, known.as_deref(), died.as_deref(), ends),
        None => Taken::takes_plainer(memory, phone, known.as_deref(), died.as_deref(), ends),
    };
    // The same city for every computer, however small its store.
    let plainer = plainer && !params.trials.lean;
    // A small computer's store has too few pages for the large city in full, packed too: from high up everything stayed coarse.
    // Whoever takes the plainer city keeps plain shapes with it.
    if plainer && !phone && asked.is_none() {
        params.trials.tight = false;
    }
    params.made = crate::params::files_for(params.made, params.low, phone, params.trials.tight, plainer);
    tell(scope, "plainer", &crate::params::taken(&params.made));
    crate::looks::try_out(&params);
    if params.real() {
        params.pipelines = 0;
    }
    let canvas: OffscreenCanvas = get(data, "canvas").unchecked_into();
    // The files come in while the card gets ready.
    let loading = params
        .real()
        .then(|| Loading::start(&params, &get(data, "steps")))
        .transpose()?;
    let card = gpu::rows::Card::asked().await;
    let machine = Machine { memory, phone, card };
    let (mut taken, news) = match params.pools {
        Some(share) => (Taken::new(share, params.clock, known.as_deref()), None),
        None => Taken::begin(machine, params.clock, known.as_deref(), died.as_deref(), ends),
    };
    if let Some(news) = news {
        tell(scope, "known", &news);
    }
    let limits = Limits {
        live: params.cap,
        // A helper makes them one after another, and which is next is better said as late as can be.
        outstanding: if params.makers > Some(0) { 1 } else { params.compiles },
        ..Limits::default()
    };
    let (page, noticed) = (shared.clone(), Rc::new(Cell::new(None)));
    let last = noticed.clone();
    gpu::device::hides(move || {
        let now = page.load(In::Hidden);
        // Back, but no beat has seen that yet: the first one asks the card.
        is_gone(now) || last.get().is_some_and(|was| was != now)
    });
    gpu::device::seen().await;
    let mut size;
    let mut renderer = loop {
        tell(scope, "pools", taken.share.name());
        tell(scope, "takes", &taken.says());
        size = wanted_size(shared, &params, taken.share.pixels());
        let (canvas, sizes) = (canvas.clone(), params.sizes(taken.share));
        let (bloom, grades) = (params.bloom, params.real());
        let setup = setup_of(&params, &taken, loading.is_some());
        match Renderer::open(canvas, sizes, limits, size, bloom, grades, setup).await {
            Ok(r) => break r,
            Err(e) => match taken.smaller() {
                Some(less) if gpu::device::too_large(&e) => taken = less,
                _ => return Err(e),
            },
        }
    };
    renderer.most_in_flight = 1; // until everything is in, see `progress`
    // Where nearly all is painted, the first picture needs no zone's own shaders. A phone makes one in 1 to 5 s, eight of them
    // came before that picture, and where no helper makes them everything stood still for each.
    renderer.pipelines.hold(renderer.makes_aside() && Shaders::of(taken.own_shaders(), params.painted) != Shaders::All);
    renderer.reads = u64::from(params.reads);
    renderer.edges = params.edges;
    renderer.shares_cuts = params.shared && params.floors;
    renderer.small = params.small_whole();
    tell(scope, "card", &renderer.gpu.name);
    let groups = vec![None; params.pipelines];
    let world = if let Some(loading) = loading {
        let world = match World::open(&params, &mut renderer, loading, Shaders::of(taken.own_shaders(), params.painted)).await {
            Ok(mut w) => {
                (w.swift, w.regain) = (params.swift_on(taken.share), params.regain);
                w
            }
            Err(e) => {
                let Some(why) = renderer.gpu.lost() else {
                    return Err(e);
                };
                // There's no picture yet that could be carried on, so the page starts again.
                let mut next = String::new();
                if let Some(less) = taken.less() {
                    tell(scope, "known", &less.to_remember());
                    next = format!("; next with {}", less.says());
                }
                let doing = format!("opening, {}", taken.says());
                tell(
                    scope,
                    "lost",
                    &(loss::says(&why, 1, now_ms() / 1000.0, &doing, &[]) + &next),
                );
                tell(scope, "again", &why);
                return Ok(());
            }
        };
        for w in world.warnings() {
            tell(scope, "warning", w);
        }
        tell(scope, "zones", &world.names());
        Some(world)
    } else {
        None
    };
    let triangles = match world {
        Some(_) => 0,
        None => fill(&mut renderer, &params, &groups)?,
    };

    let recipe = Recipe {
        shaders: params.shaders as u32,
        ops: params.ops as u32,
    };
    let source = if world.is_none() {
        Some(Source::new(&recipe).map_err(|e| gpu::js::message(&e))?)
    } else {
        None
    };
    let camera = match &world {
        // A place where no zone is now would only show sky.
        Some(w) => match params.at.as_ref().map(camera_at) {
            Some(c) if w.places().iter().any(|p| p.cell == c.at.cell) => c,
            _ => w.start(),
        },
        None => route(0.0),
    };
    for (n, v) in [
        (Now::Width, size.0 as f64),
        (Now::Height, size.1 as f64),
        (Now::PoolBytes, params.sizes(taken.share).bytes() as f64),
        (Now::TargetBytes, renderer.target_bytes() as f64),
        (Now::SceneTriangles, triangles as f64),
        (Now::Lists, renderer.lists() as f64),
        (Now::HasTimestamps, renderer.gpu.has_timestamps as u8 as f64),
        (Now::ClockStart, gpu::js::CLOCK_START.with(|v| *v)),
    ] {
        shared.put(n, v);
    }

    // wasm-bindgen keeps a list of the JavaScript objects Rust holds. Make it long enough
    // now, or it grows, which allocates, in the middle of some later frame.
    drop((0..4096).map(|_| js_sys::Object::new()).collect::<Vec<_>>());

    let app = Rc::new(RefCell::new(App {
        scope: scope.clone(),
        taken,
        next: None,
        switching: false,
        trip: Trip::default(),
        anew: false,
        last_sent: Default::default(),
        written: 0.0,
        triangles: 0,
        proven: false,
        loaded: false,
        opened_at: 0.0,
        shared: shared.clone(),
        renderer: Some(renderer),
        world,
        source,
        groups,
        camera,
        // The autopilot's lap is round the made-up scene.
        autopilot: !params.real(),
        autopilot_asks: 0,
        noclip: params.noclip,
        walking: params.walk,
        phone,
        presses: PRESSES.map(|k| shared.load(k)),
        boards: false,
        horses: false,
        leaves_for: None,
        no_room_at: f64::NEG_INFINITY,
        reach: Reach::new(shared.load(In::Use)),
        cast: Cast::new(params.folk, phone, [In::Use, In::Hush, In::Answer].map(|k| shared.load(k))),
        offered: None,
        doors: Doors::new(phone),
        calls: None,
        no_mount_at: f64::NEG_INFINITY,
        steed: Steed::first(),
        swings: 0.0,
        feet: Feet::default(),
        winds: crate::winds::Coming::winds(),
        water: crate::winds::Coming::water(),
        carries: crate::carries::Coming::default(),
        hero: Walks::default(),
        company: Company::default(),
        saw: None,
        made_up: MadeUp::default(),
        live: Live::default(),
        over_heads: NamesOnCard::default(),
        named: 0,
        wavings: shared.load(In::Wave),
        waved: None,
        refused_at: f64::NEG_INFINITY,
        solid_ms: [0.0; 2],
        others_ms: 0.0,
        resets: 0,
        time: 0.0,
        shown: Shown::default(),
        shown_time: 0.0,
        elsewhere: false,
        clock: 0.0,
        ahead: Follows::default(),
        route_time: 0.0,
        last_raf: now_ms(),
        page: noticed,
        back_at: f64::NEG_INFINITY,
        rests: false,
        drawn_raf: 0.0,
        tidy: Default::default(),
        parts: Parts::default(),
        rows: 0,
        job_rows: 0,
        row_of_frame: [(0, 0); 64],
        frame_of_submit: [(0, 0); 64],
        done_seen: 0,
        flies: false,
        settled_at: None,
        measuring_since: None,
        done: false,
        lose: params.lose,
        new_size: size,
        size_held: 0,
        losses: loss::Losses::default(),
        leaving: false,
        sent: 0,
        playing: None,
        holding: None,
        show_holes: false,
        modes: Vec::new(),
        told_errors: 0,
        lost_rows: 0.0,
        crowded: 0.0,
        copies_lowest: 1.0,
        triangles_drawn_most: 0,
        pace: match params.hold.filter(|fps| *fps > 0.0) { Some(fps) => Pace::held(fps, params.density), None => Pace::new(params.ms) },
        canvas: Canvas::default(),
        most_pixels: taken.share.pixels(),
        test: (params.hide, params.within),
        crowns: 0,
        bare: false,
        still: false,
        still_at: STILL_AT,
        show_hidden: false,
        sun: params.sun,
        sun_edge: None,
        frames: params.frame,
        contact: params.contact,
        shafts: params.has_shafts(),
        beams: params.has_beams(),
        eyes: params.has_eye(),
        names: false,
        show_missing: false,
        lose_near: false,
        part: None,
        writes: 0,
        between: params.between,
        whole_ago: 0,
        was_at: None,
        touched: (0, f64::NEG_INFINITY),
        was_on: None,
        early: params.early,
        detail_from: None,
        hiding: Hiding::default(),
        thin: Thin::default(),
        meadow: Thin::default(),
        trunks: Trial::of_trunks(),
        two: Trial::of_passes(),
        two_anew: Anew::default(),
        passes: params.passes,
        looked: Vec3::ZERO,
        most_pipelines: 0,
        on_frame: None,
        beat: (0.0, 0.0),
        asked_frame: Cell::default(),
        params,
    }));

    let again = app.clone();
    let on_frame = Closure::<dyn FnMut(f64)>::new(move |raf: f64| {
        let start = now_ms();
        let raf = frame_time(raf, start);
        let mut a = again.borrow_mut();
        a.beat = (a.beat.0 + 1.0, start);
        a.put(Now::Beat, a.beat.0);
        let page = a.shared.load(In::Hidden);
        // Until the page is seen again: `goes_on`.
        a.rests = is_gone(page);
        if a.rests {
            return;
        }
        if a.page.replace(Some(page)).is_some_and(|was| was != page) {
            a.back_at = start;
            a.renderer.iter_mut().for_each(Renderer::is_back);
        }
        a.ask_for_frame();
        if !is_due(raf, a.drawn_raf, a.params.fps) {
            return;
        }
        if let (Some(after), Some(since)) = (a.lose, a.measuring_since)
            && raf - since >= after * 1000.0
        {
            a.lose = None;
            a.lose_card();
        }
        if a.params
            .lose_at
            .first()
            .is_some_and(|s| start >= s * 1000.0)
        {
            a.params.lose_at.remove(0);
            a.lose_card();
        }
        let goes = a.frame(raf, start);
        a.put(Now::Pass, 0.0);
        if !goes {
            drop(a);
            wasm_bindgen_futures::spawn_local(restart(again.clone()));
        }
    });
    let asked = app.clone();
    let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        if get(&e.data(), "leave").is_truthy() {
            return wasm_bindgen_futures::spawn_local(leave(asked.clone()));
        }
        if get(&e.data(), "seen").is_truthy() {
            return asked.borrow_mut().goes_on();
        }
        if get(&e.data(), "woke").is_truthy() {
            return asked.borrow().renderer.iter().for_each(|r| r.gpu.woke());
        }
        if get(&e.data(), "draw").is_truthy() {
            // Pictures don't come, says the page: perhaps the browser has forgotten that it was asked for a frame.
            // Its clock may have gone back while a phone slept, and then no picture would ever be due.
            asked.borrow_mut().drawn_raf = 0.0;
            let on_frame = asked.borrow().on_frame.as_ref().map(|f| f.as_ref().unchecked_ref::<js_sys::Function>().clone());
            let drawn = on_frame.map(|f| f.call1(&JsValue::NULL, &now_ms().into()));
            // What went wrong in there has to reach the page as any other error.
            return if let Some(Err(e)) = drawn { wasm_bindgen::throw_val(e) };
        }
        if get(&e.data(), "awake").is_truthy() {
            let a = asked.borrow();
            if now_ms() - a.beat.1 > ASLEEP_MS {
                let n = a.shared.get(Now::Asleep);
                a.put(Now::Asleep, n + 1.0);
            }
            if let Some(r) = &a.renderer {
                a.put(Now::Signs, (r.pipelines.heard() + r.submits_done()) as f64);
            }
            return;
        }
        asked.borrow_mut().message(&e.data());
    });
    scope.set_onmessage(Some(on_message.as_ref().unchecked_ref()));
    on_message.forget(); // lives as long as the worker

    let mut a = app.borrow_mut();
    a.on_frame = Some(on_frame);
    a.ask_for_frame();
    Ok(())
}

impl App {
    /// For tests.
    fn lose_card(&self) {
        if let Some(r) = &self.renderer {
            r.gpu.lose(self.params.lose_why.as_deref());
        }
    }

    /// The page is seen again.
    fn goes_on(&mut self) {
        // And if it is gone once more, it tells again the next time.
        if !is_gone(self.shared.load(In::Hidden)) && std::mem::take(&mut self.rests) {
            self.ask_for_frame();
        }
    }

    /// Only one at a time is open, or every picture would be drawn twice.
    fn ask_for_frame(&self) {
        if let Some(f) = &self.on_frame {
            let _ = self.scope.cancel_animation_frame(self.asked_frame.get());
            let asked = self.scope.request_animation_frame(f.as_ref().unchecked_ref());
            self.asked_frame.set(asked.unwrap_or_default());
        }
    }
}

/// By what `In::Hidden` says.
pub(crate) fn is_gone(page: i32) -> bool {
    page & 1 != 0
}

/// The numbers under this name, or none if it is anything else.
fn numbers_in(data: &JsValue, name: &str) -> Vec<f64> {
    get(data, name).dyn_ref::<Float64Array>().map(Float64Array::to_vec).unwrap_or_default()
}

/// So many pictures may be under way at the card. The app hears the screen's own beat, so for it a longer line would
/// only be one that every key waits behind.
fn most_ahead(params: &Params, share: Share) -> u64 {
    // On a lean computer each more keeps one more picture as large as the window.
    let most = if params.trials.lean { 2 } else if cfg!(target_arch = "wasm32") { 4 } else { 3 };
    params.ahead.min(share.ahead()).min(most)
}
