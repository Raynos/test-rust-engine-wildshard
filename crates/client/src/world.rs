//! Real zones on screen: the streamer decides, the loading worker delivers, and this file
//! carries it to the graphics card. It runs in the drawing worker, and allocates no Rust
//! memory once everything has been set up.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::rc::Rc;

use format::field::FieldRow;
use gpu::gently::LOT;
use gpu::js::{get, message};
use gpu::pools::Pools;
use gpu::renderer::{DrawList, Renderer};
use gpu::rows::{
    CELL_METRES, CellRow, EntryRow, FIELD_BLOCK_ROWS, FIELD_BLOCK_WORDS, FIELD_BLOCKS_AT,
    FIELD_MAPS, FIELD_ROWS, FieldJob, InstanceRow, LampRow, Looks, MaterialRow, ModelRow, NONE,
    PAGE_BYTES, PLANT_SHAPES, PageUse, PartRow, PlacedRow, PlantShapeRow, SKIES, SkyView,
    TILE_BYTES, ZoneRow,
};
use gpu::scheduler::{Handle, State};
use gpu::timers::GpuSample;
use gpu::wgsl::{Alpha, Variant};
use js_sys::{Array, Function, JsString, Uint8Array, Uint32Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{MessageChannel, MessageEvent, MessagePort, Worker};

use stream::meta::{ChildRef, MAX_TEX, Placement, Record, TexRef, WorldSource, ZoneInfo};
use stream::{Brain, Config, Costs, DrawEntry, FrameInput};

use crate::camera::{Camera, WorldPos};
use crate::feet;
use crate::grade::Grades;
use crate::layout::{Layout, Place};
use crate::line;
use crate::loader::SOLID;
use crate::maps;
use crate::mover::{Pose, pose};
use crate::params::Params;
use crate::plants::{self, Eye, Tile};
use crate::rooms::{Room, Rooms, Rows};
use crate::skies::{Skies, shares_of_light};
use crate::spawn_worker;
use crate::steps::group_name;
use crate::zone::{Facts, Job, MOST_KIDS, PAGES_AT, SKY, TEXTURES_AT, kid_from};

/// Where a page's header says what it is for.
/// Its use, and then for a model's page its part.
const PAGE_USE_AT: u32 = std::mem::offset_of!(format::PageHeader, stamp) as u32;
const PAGE_WORDS: usize = PAGE_BYTES as usize / 4;
/// Words in a table of final colours.
const GRADE_WORDS: usize = gpu::rows::GRADE_SIDE.pow(3) as usize;
/// Tickets the streamer has: an answer's place is its number, modulo this.
const TICKETS: usize = 1024;
/// Entries this close together are sent in one go.
const GAP: u32 = 16;
/// Movers up to so many zones away get a new pose in every frame, others in one of so many.
const NEAR_CELLS: i32 = 3;
const FAR_TURNS: usize = 16;
/// When nothing has been on its way for so many seconds although something is missing, it has no
/// room. Then what is there is all there will be: one can fly, and the view is complete.
const NO_MORE: [f32; 2] = [1.0, 3.0];
/// Seconds without anything on its way before a view counts as complete.
const CALM: f64 = 0.3;
/// The most pixels that anything may be off by when a player is let in: what is near, and what is
/// further. A tree's coarsest shape is a box, which is off by far more than either.
const FLY_PX: [f32; 2] = [4.0, 16.0];
/// Seconds without a single page, while some are missing, before the page says so.
const STUCK: f32 = 20.0;
const NO_ENTRY: u16 = u16::MAX;
/// Metres the camera flies before the line for shaders is looked at again.
const LINE_STEP: f32 = 60.0;
/// Metres a second at which a zone's shaders are taken to come nearer.
const DUE_PACE: f32 = 500.0;
/// A table fuller than this gets a warning: a few more kinds of zone, and nothing loads.
const NEARLY: f32 = 0.7;
const NO_PART: u32 = u32::MAX;
/// Copies stand in for no part. Their models' pages are always on before they are.
const COPIES: u32 = 0;
/// Blocks of field maps that go to the card at once.
const LOT_BLOCKS: u32 = LOT as u32 / 4 / FIELD_BLOCK_WORDS;
const NO_SLOT: u16 = u16::MAX;
/// `DrawEntry::kind`.
const PAGE: u8 = 0;
const ZONE_RECORD: u8 = 1;
const BLOCK_RECORD: u8 = 2;
const SUPER_RECORD: u8 = 3;

struct Answer {
    turn: u32,
    ticket: u32,
    /// Empty if the file was damaged there.
    bytes: Option<Uint8Array>,
}

type Inbox = Rc<RefCell<VecDeque<Answer>>>;

struct Source {
    places: Vec<Placement>,
    infos: Vec<ZoneInfo>,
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
}

/// Where a kind of zone's rows start in each of the renderer's tables.
#[derive(Clone, Copy, Debug, Default)]
struct Base {
    spaces: u32,
    materials: u32,
    models: u32,
    lamps: u32,
    live: u32,
    textures: u32,
    mips: u32,
    tiles: u32,
    fields: u32,
    plant_shapes: u32,
    plant_pages: u32,
    field_blocks: u32,
}

struct Kind {
    /// Its file's name.
    name: String,
    facts: Facts,
    codes: Vec<JsString>,
    base: Base,
    jobs: Vec<Handle>,
    /// The draw list of each job, or `u32::MAX` for a sky, which has none.
    lists: Vec<u32>,
    lamps: Vec<LampRow>,
    spaces: Vec<ZoneRow>,
    /// The first of its tables of final colours, among those of all kinds.
    first_grade: u32,
    /// This frame's pose of each mover. Copies of a zone move together.
    poses: Vec<Pose>,
    /// How much of its reach each field of plants has: `plants::spread`.
    spread: Vec<f32>,
}

/// The workers that load the zones, before there is a graphics card to put them on.
pub struct Loading {
    workers: Vec<Worker>,
    /// What each says once its zones are open: see `loader::start`. Refused if it fails.
    first: Array,
}

/// A loader that hasn't said a word after this many milliseconds won't.
const START_MS: i32 = 30_000;

/// Settles with the message that a loader sends once its zones are open. Without somebody who
/// listens for errors, one that fails for lack of memory would leave the page waiting for ever.
fn opened(worker: &Worker, share: u32) -> js_sys::Promise {
    js_sys::Promise::new(&mut |done, refuse| {
        let fail = Rc::new(move |why: &str| {
            let text = format!("loader {share} {why}");
            let _ = refuse.call1(&JsValue::NULL, &text.into());
        });
        let started = Rc::new(std::cell::Cell::new(false));
        let (failed, here) = (fail.clone(), started.clone());
        worker.set_onmessage(Some(&gpu::js::callback(move |e| {
            let data = get(&e, "data");
            here.set(true);
            if let Some(why) = get(&data, "error").as_string() {
                failed(&format!("stopped: {why}"));
            } else if get(&data, "started").is_undefined() {
                let _ = done.call1(&JsValue::NULL, &data);
            }
        })));
        let failed = fail.clone();
        worker.set_onerror(Some(&gpu::js::callback(move |e| {
            let why = get(&e, "message").as_string();
            let why = why.filter(|w| !w.is_empty());
            failed(&format!(
                "broke: {}",
                why.unwrap_or("no reason given".into())
            ));
        })));
        let look = move || {
            if !started.get() {
                fail(&format!("didn't start within {} s", START_MS / 1000));
            }
        };
        spawn_local(async move {
            gpu::device::sleep(START_MS).await;
            look();
        });
    })
}

/// More would only wait for the same disk, network and processor.
const LOADERS: u32 = 4;

impl Loading {
    /// Loads what the address asks for: a world file, or a few zones side by side.
    /// The loaders say on the port `steps` how far they are, if there is one.
    pub fn start(p: &Params, steps: &JsValue) -> Result<Loading, String> {
        let world = p.world.as_ref();
        let shares = world.map_or(p.zones.len() as u32, |_| LOADERS);
        let shares = shares.clamp(1, LOADERS);
        let world = world.map_or(JsValue::NULL, |w| format!("./data/{w}.wsworld").into());
        let zones: Array = p.zones.iter().map(|z| JsValue::from_str(z)).collect();
        let ports = steps.dyn_ref::<MessagePort>().map(split);
        let (mut workers, first) = (Vec::new(), Array::new());
        // The first loader reads the world file, and tells the others what is in it.
        let lines = (1..shares).map(|_| MessageChannel::new());
        let lines = lines.collect::<Result<Vec<_>, _>>();
        let lines = lines.map_err(|e| message(&e))?;
        let others: Array = lines.iter().map(|l| l.port1()).collect();
        for share in 0..shares {
            let port = ports.as_ref().map(|more| more());
            let files = (share > 0).then(|| lines[share as usize - 1].port2());
            let mut given: Array = port.iter().chain(&files).collect();
            if share == 0 {
                given = given.concat(&others);
            }
            let fields = [
                ("world", world.clone()),
                ("files", files.into()),
                (
                    "others",
                    if share == 0 {
                        others.clone().into()
                    } else {
                        JsValue::NULL
                    },
                ),
                ("zones", zones.clone().into()),
                ("copies", p.copies.into()),
                ("share", share.into()),
                ("shares", shares.into()),
                ("steps", port.clone().into()),
            ];
            let worker = spawn_worker("zone", &fields, &given);
            let worker = worker.map_err(|e| message(&e))?;
            first.push(&opened(&worker, share));
            workers.push(worker);
        }
        Ok(Loading { workers, first })
    }
}

/// Makes more ports that all lead to `to`, and hear everything it says.
fn split(to: &MessagePort) -> impl Fn() -> MessagePort {
    let ours: Rc<RefCell<Vec<MessagePort>>> = Rc::default();
    let (all, out) = (ours.clone(), to.clone());
    let down = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        for p in all.borrow().iter() {
            let _ = p.post_message(&e.data());
        }
    });
    to.set_onmessage(Some(down.as_ref().unchecked_ref()));
    down.forget(); // lives as long as the worker
    let up = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        let _ = out.post_message(&e.data());
    });
    let hear = up.into_js_value().unchecked_into::<Function>();
    move || {
        let both = MessageChannel::new().expect_throw("a browser with workers has channels");
        both.port1().set_onmessage(Some(&hear));
        ours.borrow_mut().push(both.port1());
        both.port2()
    }
}

pub struct World {
    /// Otherwise everything is drawn with its baked look.
    pub own_shaders: bool,
    kinds: Vec<Kind>,
    layout: Layout,
    source: Source,
    brain: Brain,
    /// Rows of pixels the pools hold detail for.
    most_rows: f32,
    /// Each has every so-many-th kind of zone: see `loader_of`.
    workers: Vec<Worker>,
    inbox: Inbox,
    /// The same for solid shapes: see `feet`.
    solid_inbox: Inbox,
    /// Goes up when the device is lost, so that old answers can't be taken for new ones.
    turn: u32,
    held: Vec<Option<(u32, Uint8Array)>>,
    changed: Vec<u32>,
    rows: Vec<EntryRow>,
    moved: Vec<InstanceRow>,
    /// Zones, 3 x 3 blocks, and all blocks.
    block_counts: (u32, u32, u32),
    /// For each entry, the place whose page it showed and its step << 14, or `NO_ENTRY`.
    showed: Vec<u16>,
    /// For each place, how many of its pages are on that need the parts up to each of
    /// `Head::part_steps`.
    pages_on: Vec<[u16; 4]>,
    /// For each entry, the place it shows any page of, or `NO_ENTRY`, and how many each has.
    opens: Vec<u16>,
    opened: Vec<u16>,
    rooms: Rooms,
    /// Where the poses of all placed zones' movers are, among the instances.
    poses: Rows,
    turn_of_far: usize,
    /// Zones without room for their models right now: those show no models. 0 in a good run.
    pub no_room: u32,
    warnings: Vec<String>,
    /// The camera has just been put somewhere else.
    pub jumped: bool,
    /// Frames since the camera was put where it is, and whether one could fly there since.
    frames_here: u32,
    fit_here: bool,
    /// What the poses of movers took of the last frame's uploads.
    pose_bytes: u32,
    /// Seconds without anything new, though something is on its way.
    stuck_for: f32,
    /// Seconds since something was last on its way or was copied.
    idle_for: f32,
    /// What each page slot holds: the part it is of a model, `COPIES` or `NO_PART`.
    page_part: Vec<u32>,
    /// `Params::detail`.
    detail: f32,
    grades: Grades,
    /// How far away each table's nearest zone is, in cells, squared.
    grades_far: Vec<u32>,
    grades_wait: bool,
    /// This frame's blocks of plants, and how many found no room.
    jobs: Vec<FieldJob>,
    pub plants_lost: u32,
    /// The place the camera is in, or was in last.
    here: usize,
    /// Where the kinds of zone were last put in line for their own shaders, how far away each was
    /// then, how many shaders it has, and whether it gets them.
    lined_up: Option<WorldPos>,
    far: Vec<f32>,
    needs: Vec<u32>,
    own: Vec<bool>,
    order: Vec<u32>,
    /// Which kinds show more than their far shape in this frame.
    shown: Vec<bool>,
    skies: Skies,
    /// What the renderer gets of them.
    sky_views: [SkyView; SKIES],
    sky_look: f32,
    looks: Looks,
    /// Nothing may take time, for comparing pictures.
    pub still: bool,
    last_at: Option<WorldPos>,
    last_eye: Option<WorldPos>,
    last_time: f64,
    /// When something was last on its way.
    busy_at: f64,
    _on_message: Closure<dyn FnMut(MessageEvent)>,
}

fn stream_pos(p: WorldPos) -> stream::WorldPos {
    stream::WorldPos {
        cell: p.cell,
        m: p.pos.into(),
    }
}

/// Blocks have their own cell rows, after those of the zones: 3 x 3 ones, then 9 x 9 ones.
/// There a block is a far record like any other.
fn entry_row(e: &DrawEntry, places: u32, threes: u32, blocks: u32) -> EntryRow {
    let (cell, kind) = match e.kind {
        BLOCK_RECORD => (places + e.cell as u32, ZONE_RECORD),
        SUPER_RECORD => (places + threes + e.cell as u32, ZONE_RECORD),
        k => (e.cell as u32, k),
    };
    if cell >= places + blocks {
        return EntryRow::NOTHING; // a world with no cooked blocks
    }
    EntryRow([
        e.slot as u32 | (e.morph as u32) << 16,
        cell | (e.space as u32) << 16 | (e.shader as u32) << 24,
        e.hidden,
        kind as u32 | (e.far_pages as u32) << 8,
    ])
}

/// `bounds` is the box round the whole zone.
fn space_row(s: &format::Space, bounds: &[f32; 6]) -> ZoneRow {
    const FIXED: usize = std::mem::offset_of!(ZoneRow, box_min);
    let [a, b, c, d, e, f] = *bounds;
    let mut row = ZoneRow {
        box_min: [a, b, c, 0.0],
        box_max: [d, e, f, 0.0],
        ..Default::default()
    };
    bytemuck::bytes_of_mut(&mut row)[..FIXED].copy_from_slice(&bytemuck::bytes_of(s)[..FIXED]);
    row
}

impl World {
    /// The names of all kinds of zone, a line for each.
    pub fn names(&self) -> String {
        let names: Vec<_> = self.kinds.iter().map(|k| k.name.as_str()).collect();
        names.join("\n")
    }

    /// Which of those names the zone at a cell has.
    pub fn kind_at(&self, cell: [i32; 2]) -> Option<u32> {
        let place = self.layout.places.iter().find(|p| p.cell == cell);
        place.map(|p| p.kind)
    }

    /// Goes on from [`Loading::start`] once the graphics card is there.
    pub async fn open(
        p: &Params,
        r: &mut Renderer,
        l: Loading,
        own_shaders: bool,
    ) -> Result<World, String> {
        let mut layout = None;
        let mut found = Vec::new();
        let odd = "a loader sent something odd";
        // All at once: one that fails must not wait for one that is still loading.
        let all = JsFuture::from(js_sys::Promise::all(&l.first)).await;
        let all: Array = all.map_err(|e| message(&e))?.unchecked_into();
        for first in all.iter() {
            let words = get(&first, "layout").dyn_into::<Uint32Array>().ok();
            layout = layout.or(words.and_then(|w| Layout::from_words(&w.to_vec())));
            for k in get(&first, "kinds").unchecked_into::<Array>().iter() {
                let number = get(&k, "kind").as_f64().ok_or(odd)? as u32;
                let bytes = get(&k, "facts").unchecked_into::<Uint8Array>().to_vec();
                let facts = Facts::from_bytes(&bytes).ok_or(odd)?;
                let codes: Array = get(&k, "codes").unchecked_into();
                let kind = Kind {
                    name: get(&k, "name").as_string().unwrap_or_default(),
                    codes: codes.iter().map(|c| c.unchecked_into()).collect(),
                    base: Base::default(),
                    jobs: Vec::new(),
                    lists: Vec::new(),
                    lamps: Vec::new(),
                    spaces: Vec::new(),
                    first_grade: 0,
                    poses: vec![Pose::NONE; facts.movers.len()],
                    spread: (0..facts.fields.len() as u32)
                        .map(|n| facts.field_blocks.iter().all(|b| b[0] != n) as u32 as f32)
                        .collect(),
                    facts,
                };
                found.push((number, kind));
            }
        }
        let layout = layout.ok_or(odd)?;
        found.sort_by_key(|(number, _)| *number);
        let kinds: Vec<Kind> = found.into_iter().map(|(_, k)| k).collect();
        let workers = l.workers;

        let inbox: Inbox = Rc::new(RefCell::new(VecDeque::with_capacity(TICKETS)));
        let to = inbox.clone();
        let solid_inbox: Inbox = Rc::new(RefCell::new(VecDeque::with_capacity(TICKETS)));
        let to_solid = solid_inbox.clone();
        let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
            let a: Array = e.data().unchecked_into();
            let n = |i| a.get(i).as_f64().unwrap_or(0.0) as u32;
            let to = if n(1) & feet::TICKET != 0 {
                &to_solid
            } else {
                &to
            };
            to.borrow_mut().push_back(Answer {
                turn: n(0),
                ticket: n(1),
                bytes: a.get(2).dyn_into().ok(),
            });
        });
        for w in &workers {
            w.set_onmessage(Some(on_message.as_ref().unchecked_ref()));
        }

        let place = |p: &Place| Placement {
            origin: stream::WorldPos {
                cell: p.cell,
                m: [0.0; 3],
            },
            content: p.kind,
        };
        let source = Source {
            places: layout.places.iter().map(place).collect(),
            infos: kinds.iter().map(|k| k.facts.head.info()).collect(),
        };
        let shapes = shape_slots(&kinds, &layout);
        let brain = new_brain(&source, &kinds, r, shapes, p.detail)?;
        let entries = brain.entries().len();
        let here = layout.places.iter().position(|p| p.cell == [0, 0]);
        let mut world = World {
            own_shaders,
            here: here.unwrap_or(0),
            lined_up: None,
            far: Vec::new(),
            needs: Vec::new(),
            own: Vec::new(),
            order: Vec::new(),
            shown: Vec::new(),
            skies: Skies::default(),
            sky_views: Default::default(),
            sky_look: 0.0,
            looks: Looks::default(),
            still: false,
            showed: vec![NO_ENTRY; entries],
            pages_on: vec![[0; 4]; layout.places.len()],
            opens: vec![NO_ENTRY; entries],
            opened: vec![0; layout.places.len()],
            rooms: Rooms::new(0, Rows::default(), Rows::default()),
            poses: Rows::default(),
            turn_of_far: 0,
            no_room: 0,
            warnings: Vec::new(),
            jumped: false,
            frames_here: 0,
            fit_here: false,
            pose_bytes: 0,
            stuck_for: 0.0,
            idle_for: 0.0,
            detail: p.detail,
            page_part: vec![NO_PART; brain.cfg.page_slots as usize],
            grades: Grades::default(),
            grades_far: Vec::new(),
            grades_wait: false,
            jobs: Vec::with_capacity(r.pools.sizes.jobs as usize),
            plants_lost: 0,
            kinds,
            layout,
            source,
            brain,
            most_rows: r.pools.sizes.rows(),
            workers,
            inbox,
            solid_inbox,
            turn: 0,
            held: vec![None; TICKETS],
            changed: Vec::with_capacity(entries),
            rows: Vec::with_capacity(entries),
            moved: Vec::with_capacity(gpu::rows::CELLS as usize),
            block_counts: (0, 0, 0),
            last_at: None,
            last_eye: None,
            last_time: 0.0,
            busy_at: 0.0,
            _on_message: on_message,
        };
        let (zones, threes, blocks) = world.counts();
        let laid = [
            ("zones", zones.into()),
            ("blocks", (threes + blocks).into()),
        ];
        gpu::js::step("laid", gpu::js::obj(&laid).into());
        world.fill(r).await?;
        Ok(world)
    }

    /// The canvas has another size.
    pub fn resized(&mut self, size: (u32, u32)) {
        set_picture(&mut self.brain, size, self.most_rows);
    }

    /// Starts again on a new device, with nothing loaded.
    pub async fn refill(&mut self, r: &mut Renderer) -> Result<(), String> {
        self.turn += 1;
        self.held.fill(None);
        self.inbox.borrow_mut().clear();
        self.solid_inbox.borrow_mut().clear();
        let shapes = shape_slots(&self.kinds, &self.layout);
        self.brain = new_brain(&self.source, &self.kinds, r, shapes, self.detail)?;
        self.most_rows = r.pools.sizes.rows();
        self.showed.fill(NO_ENTRY);
        self.pages_on.fill([0; 4]);
        self.opens.fill(NO_ENTRY);
        self.opened.fill(0);
        self.last_at = None;
        (self.fit_here, self.frames_here, self.idle_for) = (false, 0, 0.0);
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

    /// Everything that doesn't change while flying. It goes to the card a lot at a time.
    async fn fill(&mut self, r: &mut Renderer) -> Result<(), String> {
        self.block_counts = self.counts();
        self.check_room(r)?;
        let pools = &r.pools;
        pools.write_near_pages(0, &vec![NONE; pools.sizes.pages as usize]);
        let first_shape = self.brain.cfg.page_slots;
        let of = self.kinds.len() + 1;
        for (i, k) in self.kinds.iter_mut().enumerate() {
            let (f, b) = (&k.facts, k.base);
            pools.write_page(first_shape + i as u32, bytemuck::cast_slice(&f.record));
            let spaces = f.spaces.iter().zip(&f.skies).map(|(s, &sky)| {
                let mut row = space_row(s, &f.head.bounds);
                if f.head.picture[0] != NONE {
                    row.box_min[3] = (b.tiles + f.head.tiles + 1) as f32;
                }
                // Mirrors only know the first space's sky shader.
                let known = sky != NONE && sky == f.skies[0];
                row.amb_down[3] =
                    ZoneRow::own(b.live, known.then_some(b.materials + s.sky_material));
                row
            });
            k.spaces.clear();
            k.spaces.extend(spaces);
            let materials = f.materials.iter().map(|m| MaterialRow {
                textures: m
                    .textures
                    .map(|t| if t == NONE { NONE } else { b.textures + t }),
                ..*m
            });
            pools.write_materials(b.materials, &materials.collect::<Vec<_>>());
            k.lamps.clear();
            k.lamps.extend(f.lamps.iter().map(|l| LampRow {
                live: if l.live < 0 {
                    -1
                } else {
                    b.live as i32 + l.live
                },
                ..*l
            }));
            pools.write_lamps(b.lamps, &k.lamps);
            pools.write_live(b.live, &f.live);
            let models: &[ModelRow] = &f.models;
            pools.write_models(b.models, models);

            let textures = f.textures.iter();
            let textures = textures.map(|&[mip, a, c, d]| [b.mips + mip * 4, a, c, d]);
            pools.write_tex_table(b.textures * 4, textures.collect::<Vec<_>>().as_flattened());
            let mips = f.mips.iter();
            let mips = mips.map(|&[tile, a, c, d]| [b.tiles + tile, a, c, d]);
            pools.write_tex_table(b.mips, mips.collect::<Vec<_>>().as_flattened());
            pools.write_tex_table(b.tiles, &vec![NONE; f.head.tiles as usize]);
            let mut row = f.head.picture_row;
            row[0] += b.tiles;
            pools.write_tex_table(b.tiles + f.head.tiles, &row);
            write_fields(pools, f, b, &k.spread);
            let mut block = vec![0; FIELD_BLOCK_WORDS as usize];
            let mut to = b.field_blocks;
            for row in &f.fields {
                let size = [row.w, row.h];
                let map = &f.field_maps[row.map as usize..][..(row.w * row.h * 2) as usize];
                for n in 0..maps::blocks(size) {
                    if (to - b.field_blocks) % LOT_BLOCKS == 0 {
                        r.lot(&k.name, i, of, false).await?;
                    }
                    maps::cut(map, size, n, &mut block);
                    pools.write_field_map(to, &block);
                    to += 1;
                }
            }
            r.lot(&k.name, i + 1, of, true).await?;
        }

        let (places, threes, blocks) = self.block_counts;
        let zones = self.layout.places.iter();
        let zones = zones.map(|p| still(p.cell, self.kinds[p.kind as usize].base.spaces));
        let shared = self.shared_space();
        let blocks_at = self.layout.blocks.iter().enumerate();
        let blocks_at = blocks_at.map(|(i, b)| still(b.cell, shared + (i as u32 >= threes) as u32));
        let stills = zones.chain(blocks_at);
        pools.write_instances(0, &stills.collect::<Vec<_>>());
        let mut cells: Vec<CellRow> = Vec::new();
        for i in 0..places as usize {
            cells.push(self.cell_row(i));
        }
        let shape = first_shape + self.kinds.len() as u32;
        for (i, b) in self.layout.blocks.iter().enumerate() {
            pools.write_page(shape + i as u32, bytemuck::cast_slice(&b.page));
            r.lot("world", of - 1, of, false).await?;
            cells.push(CellRow {
                instance: places + i as u32,
                spaces: self.shared_space(),
                record: shape + i as u32,
                cell: b.cell,
                ..Default::default()
            });
        }
        pools.write_cells(0, &cells);
        let entries = self.brain.entries().iter();
        let entries = entries.map(|e| entry_row(e, places, threes, blocks));
        pools.write_entries(0, &entries.collect::<Vec<_>>());
        let mut tables = 0;
        for k in &mut self.kinds {
            k.first_grade = tables;
            tables += (k.facts.grades.len() / GRADE_WORDS) as u32;
        }
        self.grades = Grades::new(tables as usize, gpu::rows::GRADES as usize);
        self.grades_far = vec![0; tables as usize];
        self.measure_grades(self.layout.places[self.here].cell);
        while self.load_grade(r) {
            r.lot("world", of - 1, of, false).await?;
        }
        self.write_spaces(r);
        r.lot("world", of, of, true).await?;
        let start = self.last_eye.unwrap_or(self.start().at);
        self.line_up(r, start);
        self.request_shaders(r);
        self.lists(r)
    }

    /// How far each table's nearest zone is from a cell.
    fn measure_grades(&mut self, from: [i32; 2]) {
        self.grades_far.fill(u32::MAX);
        for p in &self.layout.places {
            let k = &self.kinds[p.kind as usize];
            let away = [0, 1].map(|i| p.cell[i].abs_diff(from[i]));
            let far = away[0]
                .saturating_pow(2)
                .saturating_add(away[1].saturating_pow(2));
            let far = far.min(u32::MAX - 1);
            let first = k.first_grade as usize;
            for t in &mut self.grades_far[first..][..k.facts.grades.len() / GRADE_WORDS] {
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
            (i < k.facts.grades.len() / GRADE_WORDS).then_some(i)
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
        let mut shared = [self.mean_space(3.0), self.mean_space(9.0)];
        let first = self.shared_space();
        let looks = &mut self.looks;
        *looks = Looks::default();
        for row in &mut shared {
            row.sky_ground[3] = looks.code(0, row.sky_ground[3]);
        }
        r.pools.write_spaces(first, &shared);
        for k in &mut self.kinds {
            for (row, s) in k.spaces.iter_mut().zip(&k.facts.spaces) {
                let own = s.grade.checked_sub(1);
                let place = own.map_or(0, |own| self.grades.place(k.first_grade + own));
                row.sky_ground[3] = looks.code(place, s.sky_ground[3]);
            }
            r.pools.write_spaces(k.base.spaces, &k.spaces);
        }
        r.write_looks(looks);
    }

    /// Gives every kind its place in the tables, or says which table is too small.
    fn check_room(&mut self, r: &Renderer) -> Result<(), String> {
        let sizes = r.pools.sizes;
        let mut next = Base::default();
        let textures: u32 = self
            .kinds
            .iter()
            .map(|k| k.facts.textures.len() as u32)
            .sum();
        let mips: u32 = self.kinds.iter().map(|k| k.facts.mips.len() as u32).sum();
        (next.mips, next.tiles) = (textures * 4, (textures + mips) * 4);
        next.plant_pages =
            self.brain.cfg.page_slots + (self.kinds.len() + self.layout.blocks.len()) as u32;
        let (mut parts, mut movers) = (1, 0);
        for k in &mut self.kinds {
            let f = &k.facts;
            k.base = next;
            next.spaces += f.spaces.len() as u32;
            next.materials += f.materials.len() as u32;
            next.models += f.models.len() as u32;
            next.lamps += f.lamps.len() as u32;
            next.live += f.live.len() as u32;
            next.textures += f.textures.len() as u32;
            next.mips += f.mips.len() as u32 * 4;
            next.tiles += f.head.tiles + 4; // and the row of the ground's picture
            next.fields += f.fields.len() as u32;
            next.plant_shapes += f.plant_shapes.len() as u32;
            next.plant_pages += (f.plant_pages.len() / PAGE_WORDS) as u32;
            next.field_blocks += f
                .fields
                .iter()
                .map(|f| maps::blocks([f.w, f.h]))
                .sum::<u32>();
            parts = parts.max(f.parts.len() as u32);
            movers = movers.max(f.movers.len() as u32);
        }
        let (places, _, blocks) = self.block_counts;
        let stills = places + blocks;
        // What every zone in the world would need, but at most what copies leave.
        let all = self.layout.places.iter();
        let all = all.map(|p| self.kinds[p.kind as usize].facts.movers.len() as u32);
        self.poses = Rows {
            first: stills,
            len: all
                .sum::<u32>()
                .min((sizes.instances / 2).saturating_sub(stills)),
        };
        let all = Rows {
            first: 0,
            len: sizes.parts,
        };
        self.rooms = Rooms::new(places as usize, all, self.poses);
        self.warnings = self.brain.warnings().to_vec();
        for (what, have, most) in [
            ("spaces", next.spaces + 2, sizes.spaces),
            ("materials", next.materials, sizes.materials),
            ("models", next.models, sizes.models),
            ("lamps", next.lamps, sizes.lamps),
            ("live values", next.live, sizes.live),
            ("words about textures", next.tiles, sizes.tex_table),
            ("zones and blocks", stills, gpu::rows::CELLS),
            ("parts of models", parts, sizes.parts),
            ("fields of plants", next.fields, FIELD_ROWS),
            ("shapes of plants", next.plant_shapes, PLANT_SHAPES),
            (
                "blocks of field maps",
                next.field_blocks,
                (sizes.field_words.saturating_sub(FIELD_MAPS) / FIELD_BLOCK_WORDS)
                    .min(FIELD_BLOCK_ROWS),
            ),
            ("movers", stills + movers, sizes.instances / 2),
        ] {
            if have > most {
                return Err(format!("{have} {what}, and there is room for {most}"));
            }
            if have as f32 > NEARLY * most as f32 {
                let text = format!("{have} {what} of the {most} there is room for");
                self.warnings.push(text);
            }
        }
        Ok(())
    }

    /// The row of the space that blocks of 3 x 3 zones are lit by. The next is for 9 x 9.
    fn shared_space(&self) -> u32 {
        self.kinds.iter().map(|k| k.facts.spaces.len() as u32).sum()
    }

    /// Between all the zones' own light, for shapes that belong to `side` x `side` of them.
    fn mean_space(&self, side: f32) -> ZoneRow {
        let facts = self.kinds.iter().map(|k| &k.facts);
        let rows = facts.filter_map(|f| Some(space_row(f.spaces.first()?, &f.head.bounds)));
        let mut sum = [0.0f32; size_of::<ZoneRow>() / 4];
        for row in rows {
            for (to, from) in sum.iter_mut().zip(bytemuck::cast_slice::<_, f32>(&[row])) {
                *to += from / self.kinds.len() as f32;
            }
        }
        let mut row: ZoneRow = bytemuck::cast(sum);
        let [x, y, z, w] = row.sun_dir;
        let sun = glam::Vec3::new(x, y, z).normalize_or(glam::Vec3::Y);
        row.sun_dir = sun.extend(w).into();
        row.amb_down[3] = 0.0;
        for k in [0, 2] {
            row.box_max[k] = side * CELL_METRES * 0.5;
            row.box_min[k] = -row.box_max[k];
        }
        row
    }

    fn cell_row(&self, place: usize) -> CellRow {
        let kind = self.layout.places[place].kind;
        let (k, room) = (&self.kinds[kind as usize], self.rooms.of(place));
        CellRow {
            instance: place as u32,
            spaces: k.base.spaces,
            materials: k.base.materials,
            models: k.base.models,
            parts: room.map_or(NONE, |r| r.parts.first),
            part_count: room.map_or(0, |r| r.parts.len),
            open: (self.opened[place] > 0) as u32,
            movers: room.map_or(NONE, |r| r.poses.first),
            lamps: k.base.lamps,
            lamp_count: k.facts.lamps.len() as u32,
            record: self.brain.cfg.page_slots + kind,
            cell: self.layout.places[place].cell,
            ..Default::default()
        }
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

    /// Decides which kinds get their own shaders: the nearest, as many as there is room for. Only
    /// they are waited for, and only theirs never make way for others. Until the streamer does it:
    /// see "One seat for each kind of zone" in architecture.md.
    fn line_up(&mut self, r: &Renderer, at: WorldPos) {
        self.lined_up = Some(at);
        self.far.clear();
        self.far.resize(self.kinds.len(), f32::MAX);
        for p in &self.layout.places {
            let [x0, y0, z0, x1, y1, z1] = self.kinds[p.kind as usize].facts.head.bounds;
            let [x, z] = [0, 1].map(|i| (at.cell[i] - p.cell[i]) as f32 * CELL_METRES);
            let from = [at.pos.x + x, at.pos.y, at.pos.z + z];
            let far = &mut self.far[p.kind as usize];
            *far = far.min(line::away(from, [x0, y0, z0], [x1, y1, z1]));
        }
        self.needs.clear();
        let needs = self.kinds.iter().map(|k| k.facts.jobs.len() as u32);
        self.needs.extend(needs);
        let room = r.pipelines.scheduler().limits().live as u32;
        line::serve(&self.far, &self.needs, room, &mut self.order, &mut self.own);
    }

    /// Asks for the shaders of those kinds, the nearest first, and again if they had to make way.
    fn request_shaders(&mut self, r: &mut Renderer) {
        let now = gpu::js::now_ms() / 1000.0;
        for (k, &own) in self.kinds.iter_mut().zip(&self.own) {
            k.jobs.resize(k.facts.jobs.len(), Handle::NONE);
            // What nobody has begun needn't be done. First, since two kinds may share a shader.
            for &h in k.jobs.iter().filter(|_| !own) {
                if r.pipelines.state(h) == State::Queued {
                    r.pipelines.cancel(h);
                }
            }
        }
        for (i, k) in self.kinds.iter_mut().enumerate().filter(|k| self.own[k.0]) {
            let due = now + (self.far[i] / DUE_PACE) as f64;
            for (n, (job, code)) in k.facts.jobs.iter().zip(&k.codes).enumerate() {
                match r.pipelines.state(k.jobs[n]) {
                    State::Dropped => {}
                    State::Queued => {
                        r.pipelines.set_deadline(k.jobs[n], due);
                        continue;
                    }
                    _ => continue,
                }
                let hash = content(job);
                let handle = if !self.own_shaders {
                    Ok(Handle::NONE)
                } else if job.kind == SKY {
                    r.pipelines.request_sky(hash, code, due)
                } else {
                    let variant = Variant::from_bits(job.kind as u8);
                    r.pipelines.request(hash, variant, code, due)
                };
                k.jobs[n] = handle.unwrap_or(Handle::NONE);
            }
        }
    }

    /// Tells the renderer which shader each zone's list has now.
    fn show_shaders(&self, r: &mut Renderer) {
        for (k, &own) in self.kinds.iter().zip(&self.own) {
            for (&list, &h) in k.lists.iter().zip(&k.jobs) {
                r.set_list(list, (h != Handle::NONE).then_some(h), own);
            }
        }
    }

    /// Solid things first, then what you can see through. In each half the engine's own
    /// baked looks come before the zones' shaders.
    fn lists(&mut self, r: &mut Renderer) -> Result<(), String> {
        let mut lists = Vec::new();
        let mut baked = [0; 8];
        let mut of_job: Vec<Vec<u32>> = Vec::new();
        of_job.extend(
            self.kinds
                .iter()
                .map(|k| vec![u32::MAX; k.facts.jobs.len()]),
        );
        for see_through in [false, true] {
            let here = |v: Variant| matches!(v.alpha, Alpha::Blend | Alpha::Add) == see_through;
            for bits in 0..8u8 {
                let variant = Variant::from_bits(bits);
                if here(variant) {
                    baked[bits as usize] = lists.len() as u32;
                    lists.push(DrawList {
                        group: None,
                        variant,
                        needed: true,
                    });
                }
            }
            for (k, of_job) in self.kinds.iter().zip(&mut of_job) {
                for (i, job) in k.facts.jobs.iter().enumerate() {
                    let variant = Variant::from_bits(job.kind as u8);
                    if job.kind != SKY && here(variant) {
                        of_job[i] = lists.len() as u32;
                        lists.push(DrawList {
                            group: None, // see `show_shaders`
                            variant,
                            needed: false,
                        });
                    }
                }
            }
        }
        for (k, of_job) in self.kinds.iter().zip(&of_job) {
            let bits = k.facts.looks.iter().map(|l| {
                let list = of_job.get(l.job as usize).filter(|&&l| l != u32::MAX);
                l.bits | list.unwrap_or(&baked[l.variant as usize & 7]) << 4
            });
            let bits: Vec<u32> = bits.collect();
            r.pools.write_material_bits(k.base.materials, &bits);
        }
        r.pools.write_baked_lists(&baked);
        let warm = PlacedRow {
            cluster: PlacedRow::cluster_word(self.brain.cfg.page_slots, 64, 0),
            material: PlacedRow::material(0),
            ..Default::default()
        };
        r.set_lists(&lists, warm)?;
        for (k, of_job) in self.kinds.iter_mut().zip(of_job) {
            k.lists = of_job;
        }
        self.show_shaders(r);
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

    /// The first and last cell that hold a zone.
    pub fn places(&self) -> &[Place] {
        &self.layout.places
    }

    /// Asks the loader for solid shapes.
    pub fn ask_solid(&self, ask: touch::Ask) {
        let (zone, what) = match ask {
            touch::Ask::Tables { zone } => (zone, 0),
            touch::Ask::Page { zone, page } => (zone, page + 1),
        };
        let ask = Array::of5(
            &self.turn.into(),
            &feet::ticket(ask).into(),
            &zone.into(),
            &what.into(),
            &SOLID.into(),
        );
        let _ = self.loader_of(zone).post_message(&ask);
    }

    fn loader_of(&self, kind: u32) -> &Worker {
        &self.workers[kind as usize % self.workers.len()]
    }

    /// Hands over what came of that: a ticket and the bytes, if there are any.
    pub fn solid_answers(&self, mut take: impl FnMut(u32, Option<Uint8Array>)) {
        while let Some(a) = self.solid_inbox.borrow_mut().pop_front() {
            if a.turn == self.turn {
                take(a.ticket, a.bytes);
            }
        }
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

    /// Moves the skies to where the camera is and gives them to the renderer.
    fn move_skies(&mut self, r: &mut Renderer, at: WorldPos, dt: Option<f32>) {
        let places = &self.layout.places;
        let kind_of = |cell| Some(places.iter().find(|p| p.cell == cell)?.kind);
        // Outside the world the last zone's sky stays.
        let here = places[self.here].cell;
        let from = |cell: [i32; 2]| [0, 1].map(|i| (cell[i] - at.cell[i]) as f32 * CELL_METRES);
        let [x, z] = from(here);
        let inside = [at.pos.x - x, at.pos.z - z];
        if self
            .skies
            .step(here, inside, |cell| kind_of(cell).is_some(), dt)
        {
            self.busy_at = self.last_time;
        }
        let (mut shaders, mut looks) = ([None; SKIES], [(0.0, 0.0); SKIES]);
        self.sky_views = Default::default();
        let mut light = [0.0; SKIES];
        for (i, s) in self.skies.shown.iter().enumerate() {
            let Some(kind) = kind_of(s.cell).filter(|_| s.share > 0.0) else {
                continue;
            };
            let k = &self.kinds[kind as usize];
            let (space, material) = Self::sky_of(k);
            self.sky_views[i] = SkyView {
                space,
                material,
                from: from(s.cell),
                share: s.share,
            };
            let job = k.facts.skies.first();
            shaders[i] = job.and_then(|&j| k.jobs.get(j as usize)).copied();
            if let Some(row) = k.spaces.first() {
                looks[i] = (row.sky_ground[3], s.share);
                let both = [row.sky_zenith, row.sky_horizon].map(|c| c[0] + 2.0 * c[1] + c[2]);
                light[i] = (both[0] + both[1]) * row.sun_col[3];
            }
        }
        let shares = shares_of_light(self.sky_views.map(|s| s.share), light);
        for (view, share) in self.sky_views.iter_mut().zip(shares) {
            view.share = share;
        }
        r.set_skies(shaders);
        self.sky_look = self.looks.sky(looks);
        if looks[1].1 > 0.0 {
            r.write_looks(&self.looks);
        }
    }

    /// The skies the camera sees, and the code of their look.
    pub fn skies(&self) -> ([SkyView; SKIES], f32) {
        (self.sky_views, self.sky_look)
    }

    /// A zone's first space and the material of its sky.
    fn sky_of(k: &Kind) -> (u32, u32) {
        let sky = k.facts.spaces.first().map_or(0, |s| s.sky_material);
        let sky = if (sky as usize) < k.facts.materials.len() {
            sky
        } else {
            0
        };
        (k.base.spaces, k.base.materials + sky)
    }

    pub fn config(&self) -> &Config {
        &self.brain.cfg
    }

    /// The share of their full distances that the land and copies of models keep.
    pub fn detail(&self) -> [f32; 2] {
        [self.brain.stats.quality, self.brain.quality_of_models()]
    }

    /// Before each `update`: where the camera looks.
    pub fn look(&mut self, dir: glam::Vec3) {
        self.brain.look(dir.into());
    }

    /// What the graphics card counted a few frames ago, by which the streamer corrects its own
    /// reckoning.
    pub fn counted(&mut self, s: &GpuSample) {
        let short = s.lost > 0 || s.short > 0;
        self.brain
            .drawn(s.looked_at as f32, s.triangles as f32, short);
    }

    /// What the streamer let in although a full world wouldn't, in plain words.
    pub fn warnings(&self) -> &[String] {
        &self.warnings
    }

    /// Zones that show models or their copies right now.
    pub fn rooms_used(&self) -> usize {
        self.rooms.used()
    }

    /// Rows of parts and of movers that they hold.
    pub fn rooms_rows(&self) -> [u32; 2] {
        let sum = |[a, b]: [u32; 2], (_, r): (usize, Room)| [a + r.parts.len, b + r.poses.len];
        self.rooms.all().fold([0; 2], sum)
    }

    /// The worst that came late is counted from now on.
    pub fn forget_late(&mut self) {
        self.brain.stats.late_px = 0.0;
    }

    pub fn stats(&self) -> &stream::Stats {
        &self.brain.stats
    }

    /// Which shader group has this text, counted through all kinds of zone, or -1.
    pub fn which(&self, content: u64) -> f64 {
        let mut jobs = self.kinds.iter().flat_map(|k| &k.facts.jobs);
        let hash = [content as u32, (content >> 32) as u32];
        jobs.position(|j| j.hash == hash).map_or(-1.0, |i| i as f64)
    }

    /// The first group that is compiling now, counted the same way.
    pub fn compiling(&self, r: &Renderer) -> f64 {
        let mut jobs = self.kinds.iter().flat_map(|k| &k.jobs);
        let now = jobs.position(|&j| r.pipelines.state(j) == State::Compiling);
        now.map_or(-1.0, |i| i as f64)
    }

    /// What the streamer still has to load, slide or look at. 0 while standing still.
    pub fn unsettled(&self) -> u32 {
        let s = &self.brain.stats;
        s.queued + s.in_flight + s.easing + s.cut_left + s.want_left
    }

    /// Good enough to fly at the place where the camera was last put: every shader is there and
    /// nothing in view is far off. The rest gets sharp in flight. True once, it stays so until the
    /// camera is put elsewhere.
    pub fn fit_to_fly(&mut self, r: &Renderer) -> bool {
        let s = &self.brain.stats;
        let most = |px: [f32; 2]| px[0].max(px[1]);
        let good = most(s.near_px) < FLY_PX[0] && most(s.seen_px) < FLY_PX[1];
        self.fit_here = self.fit_here
            || self.frames_here > 3 && (good || self.idle_for > NO_MORE[0]) && self.has_shaders(r);
        self.fit_here
    }

    fn has_shaders(&self, r: &Renderer) -> bool {
        let done = |&j: &Handle| matches!(r.pipelines.state(j), State::Ready | State::Dropped);
        let mut mine = self.kinds.iter().zip(&self.own).filter(|k| *k.1);
        mine.all(|(k, _)| k.jobs.iter().all(done))
    }

    /// True once nothing more is on its way for this view, and that for a while: after a jump
    /// the streamer needs a few frames to ask for everything, and its steering comes in steps.
    pub fn settled(&self, r: &Renderer) -> bool {
        self.last_time - self.busy_at >= CALM && self.frames_here > 3 && self.has_shaders(r)
    }

    /// Call it before each frame that will be drawn, and only then: the streamer counts its
    /// frames against the graphics card's.
    ///
    /// `now` is the real clock and `time` the world's, both in seconds.
    ///
    /// `eye` is where detail is judged from: the camera, but for tests.
    pub fn update(&mut self, r: &mut Renderer, at: WorldPos, eye: WorldPos, now: f64, time: f64) {
        self.take_answers();
        let dt = (now - self.last_time) as f32;
        let step = self.last_eye.map_or(glam::Vec3::ZERO, |l| eye.from(l));
        // Further than any flight could take it: somebody has put the camera elsewhere.
        let jump = self.last_eye.is_none() || step.length() > 2500.0 * dt.max(0.004);
        self.jumped = jump;
        self.frames_here = if jump { 0 } else { self.frames_here + 1 };
        self.fit_here &= !jump;
        let vel = if jump || dt <= 0.0 {
            glam::Vec3::ZERO
        } else {
            step / dt
        };
        if self.last_at.is_none_or(|l| l.cell != at.cell) {
            let places = &self.layout.places;
            self.here = places
                .iter()
                .position(|p| p.cell == at.cell)
                .unwrap_or(self.here);
            self.measure_grades(at.cell);
        }
        if self.grades_wait {
            self.load_grade(r);
        }
        (self.last_at, self.last_eye, self.last_time) = (Some(at), Some(eye), now);
        let done = self.brain.frame.saturating_sub(r.in_flight() as u32);
        self.brain.update(&FrameInput {
            cam: stream_pos(eye),
            vel: vel.into(),
            surface: self.surface(eye),
            now,
            gpu_done: done,
            pose_bytes: self.pose_bytes.min(self.brain.cfg.frame_bytes / 2),
            jump,
        });
        let idle = self.brain.stats.in_flight == 0 && self.brain.copies().is_empty();
        self.idle_for = if idle && !jump {
            self.idle_for + dt.clamp(0.0, 0.1)
        } else {
            0.0
        };
        if jump || self.unsettled() > 0 && self.idle_for < NO_MORE[1] {
            self.busy_at = now;
        }
        let s = &self.brain.stats;
        let stuck = s.in_flight > 0 && self.brain.copies().is_empty();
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
        // A hair more or less is still the same picture.
        for &t in self.brain.drops() {
            // The place may have gone to a newer ticket already.
            let place = &mut self.held[t as usize % TICKETS];
            if place.as_ref().is_some_and(|h| h.0 == t) {
                *place = None;
            }
        }
        for c in self.brain.copies() {
            let place = &mut self.held[c.ticket as usize % TICKETS];
            let Some((_, bytes)) = place.as_ref().filter(|h| h.0 == c.ticket) else {
                r.gpu
                    .errors
                    .borrow_mut()
                    .add("the streamer copied something nobody holds".into());
                continue;
            };
            if c.tiles {
                let from = c.part as u32 * TILE_BYTES;
                r.pools.write_tile_from(c.slot as u32, bytes, from);
            } else {
                let from = PAGES_AT as u32 + c.part as u32 * PAGE_BYTES;
                r.pools.write_page_from(c.slot as u32, bytes, from);
                let mut stamp = [0; 8];
                let at = from + PAGE_USE_AT;
                bytes.subarray(at, at + 8).copy_to(&mut stamp);
                let [what, part] = bytemuck::cast::<_, [u32; 2]>(stamp);
                self.page_part[c.slot as usize] = match what {
                    w if w == PageUse::Model as u32 => part,
                    w if w == PageUse::Copies as u32 => COPIES,
                    _ => NO_PART,
                };
            }
            if c.last {
                *place = None;
            }
        }
        for t in self.brain.tile_changes() {
            let mut slots = [NONE; stream::meta::MAX_PAGES];
            if t.loaded {
                slots = t.slots.map(u32::from);
            }
            let first = self.kinds[t.content as usize].base.tiles + t.first;
            r.pools.write_tex_table(first, &slots[..t.count as usize]);
        }
        for (i, k) in self.kinds.iter_mut().enumerate() {
            let mips = k.facts.head.picture;
            if mips[0] == NONE {
                continue;
            }
            let shows = self.brain.picture(i as u32, mips);
            if k.spaces.iter().any(|s| s.box_max[3] != shows) {
                k.spaces.iter_mut().for_each(|s| s.box_max[3] = shows);
                r.pools.write_spaces(k.base.spaces, &k.spaces);
            }
        }
        // Plants show once the picture that cuts them out is there.
        for (i, k) in self.kinds.iter_mut().enumerate() {
            for n in 0..k.spread.len() {
                let mut needs = k.facts.field_blocks.iter().filter(|b| b[0] == n as u32);
                let there = needs.all(|b| self.brain.tile_block(i as u32, b[1]).is_some());
                let share = plants::spread(k.spread[n], there, dt);
                if share != k.spread[n] {
                    k.spread[n] = share;
                    write_field(&r.pools, &k.facts, k.base, n, share);
                    self.busy_at = now;
                }
            }
        }
        for n in self.brain.near_changes() {
            let near = if n.near == NO_SLOT {
                NONE
            } else {
                n.near as u32
            };
            r.pools.write_near_pages(n.slot as u32, &[near]);
        }
        self.send_entries(r);
        for a in self.brain.asks() {
            let tiles = if a.tiles { a.pages as u32 } else { 0 };
            let near = if a.near { a.first_page } else { 0 };
            let ask = Array::of5(
                &self.turn.into(),
                &a.ticket.into(),
                &a.content.into(),
                &a.what.into(),
                &tiles.into(),
            );
            ask.set(5, near.into());
            let _ = self.loader_of(a.content).post_message(&ask);
        }
        self.move_things(r, time);
        let far = |l: WorldPos| eye.from(l).length() > LINE_STEP;
        if self.lined_up.is_none_or(far) {
            self.line_up(r, eye);
            self.request_shaders(r);
            self.show_shaders(r);
        }
        let known = !self.still && self.skies.shown[0].share > 0.0;
        self.move_skies(r, at, known.then_some(dt.clamp(0.0, 0.1)));
    }

    /// Names the plants near the camera for the next frame. `planes` as in `FrameRow`.
    /// `detail` is where detail is judged from, as in `View::detail_from`.
    pub fn grow(
        &mut self,
        r: &mut Renderer,
        at: WorldPos,
        detail: glam::Vec3,
        planes: [[f32; 4]; 5],
        more: f32,
    ) {
        self.jobs.clear();
        self.plants_lost = 0;
        for (i, p) in self.layout.places.iter().enumerate() {
            let away = [0, 1].map(|k| at.cell[k] - p.cell[k]);
            if away.iter().any(|a| a.abs() > 1) {
                continue; // no field reaches further than a zone
            }
            let k = &self.kinds[p.kind as usize];
            let moved = glam::Vec3::new(away[0] as f32, 0.0, away[1] as f32) * CELL_METRES;
            let at = at.pos + moved;
            let eye = Eye {
                at,
                detail,
                planes,
                more,
            };
            let mut first = 0;
            for (n, f) in k.facts.fields.iter().enumerate() {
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
                let row = (k.base.fields + n as u32, i as u32);
                self.plants_lost += plants::blocks(f, tiles, &eye, row, &mut self.jobs);
            }
        }
        r.grow(&self.jobs);
    }

    pub fn plant_blocks(&self) -> u32 {
        self.jobs.len() as u32
    }

    fn take_answers(&mut self) {
        let mut inbox = self.inbox.borrow_mut();
        while let Some(a) = inbox.pop_front() {
            if a.turn != self.turn {
                continue;
            }
            let Some(bytes) = a.bytes else {
                self.brain.arrived(a.ticket, None);
                continue;
            };
            let place = a.ticket as usize % TICKETS;
            // The workers overtake each other, so this may be for a ticket that was given up while
            // the answer to the next one with its place is here already.
            if self.held[place]
                .as_ref()
                .is_some_and(|h| newer(h.0, a.ticket))
            {
                continue;
            }
            let is_tiles = bytes.byte_length().is_multiple_of(TILE_BYTES);
            if is_tiles {
                self.held[place] = Some((a.ticket, bytes));
                self.brain.arrived(a.ticket, Some(Record::default()));
                continue;
            }
            let mut head = [0u32; PAGES_AT / 4];
            bytes
                .subarray(0, PAGES_AT as u32)
                .copy_to(bytemuck::cast_slice_mut(&mut head));
            let mut kids = [ChildRef::default(); MOST_KIDS];
            let count = (head[0] as usize).min(MOST_KIDS);
            for (kid, words) in kids[..count].iter_mut().zip(head[4..].as_chunks::<8>().0) {
                *kid = kid_from(words);
            }
            let mut tex = [TexRef::default(); MAX_TEX];
            let blocks = (head[1] as usize).min(MAX_TEX);
            let words = head[TEXTURES_AT / 4..].as_chunks::<3>().0;
            for (t, &[block, reach, tiles]) in tex[..blocks].iter_mut().zip(words) {
                *t = TexRef {
                    block,
                    reach: f32::from_bits(reach),
                    tiles,
                };
            }
            self.held[place] = Some((a.ticket, bytes));
            let record = Record {
                kids: &kids[..count],
                tex: &tex[..blocks],
            };
            self.brain.arrived(a.ticket, Some(record));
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
                NO_ENTRY
            } else {
                e.cell | (self.step_of(e.cell as usize, part) as u16) << 14
            };
            let old = std::mem::replace(&mut self.showed[id as usize], new);
            let on = |n: u16| ((n & 0x3fff) as usize, (n >> 14) as usize);
            if old != NO_ENTRY {
                let (place, step) = on(old);
                self.pages_on[place][step] -= 1;
            }
            if new != NO_ENTRY {
                let (place, step) = on(new);
                self.pages_on[place][step] += 1;
            }
        }
        for i in 0..self.pages_on.len() {
            if self.parts_wanted(i).is_none() && self.rooms.of(i).is_some() {
                self.leave_room(r, i);
            }
        }
        self.no_room = 0;
        for i in 0..self.pages_on.len() {
            let Some(want) = self.parts_wanted(i) else {
                continue;
            };
            if self.rooms.of(i).is_none_or(|room| room.parts.len < want) {
                self.no_room += !self.take_room(r, i, want) as u32;
            }
        }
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
                .extend(rows.map(|e| entry_row(e, places, threes, blocks)));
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

    /// How many parts the pages that are on need, or `None` without any.
    fn parts_wanted(&self, place: usize) -> Option<u32> {
        let step = self.pages_on[place].iter().rposition(|&n| n > 0)?;
        Some(self.facts_of(place).head.part_steps[step])
    }

    /// Gives a zone room for so many parts, or more than it had. If there's no space left, all
    /// give up what they no longer need, and then zones further away give up theirs.
    fn take_room(&mut self, r: &Renderer, place: usize, parts: u32) -> bool {
        let movers = self.facts_of(place).movers.len() as u32;
        let mut tidy = false;
        let room = loop {
            if let Some(room) = self.rooms.take(place, parts, movers) {
                break room;
            }
            if !std::mem::replace(&mut tidy, true) {
                for i in 0..self.pages_on.len() {
                    let want = self.parts_wanted(i).unwrap_or(0);
                    if i != place && self.rooms.shrink(i, want) {
                        r.pools.write_cells(i as u32, &[self.cell_row(i)]);
                    }
                }
                continue;
            }
            let held = self.rooms.all().map(|(i, _)| i);
            match held.max_by_key(|&i| self.cells_away(i)) {
                Some(i) if self.cells_away(i) > self.cells_away(place) => self.leave_room(r, i),
                _ => return false,
            }
        };
        r.pools.write_cells(place as u32, &[self.cell_row(place)]);
        let rows: &[PartRow] = &self.facts_of(place).parts;
        r.pools
            .write_parts(room.parts.first, &rows[..parts as usize]);
        self.pose_movers(r, place, room);
        true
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

    fn pose_movers(&mut self, r: &Renderer, place: usize, room: Room) {
        let p = &self.layout.places[place];
        let k = &self.kinds[p.kind as usize];
        if k.poses.is_empty() {
            return;
        }
        self.moved.clear();
        self.moved.extend(k.poses.iter().map(|pose| InstanceRow {
            transform: pose.rows(),
            ..still(p.cell, k.base.spaces)
        }));
        self.pose_bytes += size_of_val(&self.moved[..]) as u32;
        r.pools.write_instances(room.poses.first, &self.moved);
    }

    /// Movers, and the lamps they carry.
    fn move_things(&mut self, r: &Renderer, seconds: f64) {
        // Only of zones that show more than their far shape: nobody sees anything move elsewhere.
        self.shown.clear();
        self.shown.resize(self.kinds.len(), false);
        for (i, p) in self.layout.places.iter().enumerate() {
            self.shown[p.kind as usize] |= self.opened[i] > 0 || self.rooms.of(i).is_some();
        }
        for (k, _) in self.kinds.iter_mut().zip(&self.shown).filter(|k| *k.1) {
            let f = &k.facts;
            for (i, p) in k.poses.iter_mut().enumerate() {
                *p = pose(&f.movers, &f.keys, i, seconds);
            }
            for (i, &m) in f.lamp_movers.iter().enumerate() {
                let Some(p) = usize::try_from(m).ok().and_then(|m| k.poses.get(m)) else {
                    continue;
                };
                let was = &f.lamps[i];
                k.lamps[i].pos = (p.pos + p.turn * glam::Vec3::from(was.pos)).into();
                k.lamps[i].dir = (p.turn * glam::Vec3::from(was.dir)).into();
                r.pools
                    .write_lamps(k.base.lamps + i as u32, &k.lamps[i..=i]);
            }
        }
        self.turn_of_far = (self.turn_of_far + 1) % FAR_TURNS;
        self.pose_bytes = 0;
        for place in 0..self.pages_on.len() {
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

/// Pages that never leave: far shapes of zones and blocks, and plants.
fn shape_slots(kinds: &[Kind], layout: &Layout) -> u32 {
    let plants = kinds.iter().map(|k| k.facts.plant_pages.len() / PAGE_WORDS);
    (kinds.len() + layout.blocks.len() + plants.sum::<usize>()) as u32
}

/// One field of a kind of zone, with this share of its reach.
fn write_field(pools: &Pools, f: &Facts, b: Base, i: usize, share: f32) {
    let row = &f.fields[i];
    let row = FieldRow {
        first_shape: b.plant_shapes + row.first_shape,
        map: FIELD_BLOCKS_AT + b.field_blocks + before(f, i),
        reach: row.reach * share,
        ..*row
    };
    let words: &[u32] = bytemuck::cast_slice(std::slice::from_ref(&row));
    pools.write_field(b.fields + i as u32, words);
}

/// Blocks of maps that the zone's fields before this one have.
fn before(f: &Facts, field: usize) -> u32 {
    let sizes = f.fields[..field].iter().map(|f| [f.w, f.h]);
    sizes.map(maps::blocks).sum()
}

/// The fields of a kind of zone, for `wgsl/grow.wgsl`.
fn write_fields(pools: &Pools, f: &Facts, b: Base, spread: &[f32]) {
    let blocks = b.field_blocks..b.field_blocks + before(f, f.fields.len());
    pools.write_field_blocks(b.field_blocks, &blocks.collect::<Vec<_>>());
    for (i, &share) in spread.iter().enumerate() {
        write_field(pools, f, b, i, share);
    }
    let shapes = f.plant_shapes.iter().map(|s| PlantShapeRow {
        cluster: PlacedRow::cluster_word(b.plant_pages + s.page, 64, s.first_cluster as u32),
        clusters: s.clusters,
        lean: s.lean.map(|l| (l * 127.0) as i8),
        error: s.error,
        radius: s.radius,
    });
    pools.write_plant_shapes(b.plant_shapes, &shapes.collect::<Vec<_>>());
    for (i, page) in f.plant_pages.as_chunks::<PAGE_WORDS>().0.iter().enumerate() {
        let slot = b.plant_pages + i as u32;
        pools.write_page(slot, bytemuck::cast_slice(page));
        if i % 2 == 0 {
            pools.write_near_pages(slot, &[slot + 1]);
        }
    }
}

/// Whether ticket `a` was given out after `b`. Their numbers go round.
fn newer(a: u32, b: u32) -> bool {
    a != b && a.wrapping_sub(b) < 1 << 31
}

/// The scheduler's name for a shader group.
fn content(job: &Job) -> u64 {
    job.hash[0] as u64 | (job.hash[1] as u64) << 32
}

/// Detail for so many rows of pixels, however many the world itself is drawn with just now. More
/// than the largest canvas the zones are planned for, or than the pools hold, get no more detail.
fn set_picture(brain: &mut Brain, (width, height): (u32, u32), most: f32) {
    let rows = (height as f32).min(Config::laptop().rows).min(most);
    brain.set_picture(rows, width as f32 / height.max(1) as f32);
}

/// `shapes`: pages that never leave. They get the last slots.
fn new_brain(
    source: &Source,
    kinds: &[Kind],
    r: &Renderer,
    shapes: u32,
    detail: f32,
) -> Result<Brain, String> {
    let sizes = r.pools.sizes;
    let page_slots = sizes.pages.saturating_sub(shapes);
    let part = |n: u32| (n as f32 * 0.85) as u32;
    let usual = Config::laptop();
    let config = Config {
        page_slots,
        page_limit: part(page_slots),
        tile_slots: sizes.tiles,
        tile_limit: part(sizes.tiles),
        limit_px: usual.limit_px / detail,
        // Nine tenths of the card's own lists. When they are full all the same, they leave out the
        // farthest things by themselves.
        view_tris: 0.9 * 96.0 * sizes.placed as f32,
        seen_tris: 0.9 * sizes.triangles() as f32,
        lists_drop: true,
        // The rest is for the zones' records and what comes and goes.
        entries: sizes.entries / 8 * 7,
        // A zone with a hundred textures fills a quarter of this by itself. 52 bytes each.
        tex_chunks: 131_072,
        ..usual
    };
    let mut brain = Brain::new(config, source)?;
    for (i, k) in kinds.iter().enumerate() {
        let costs = Costs::from_words(&k.facts.costs).ok_or("a zone's costs make no sense")?;
        brain.set_costs(i as u32, costs);
    }
    set_picture(&mut brain, r.size(), sizes.rows());
    if brain.entries().len() > sizes.entries as usize {
        return Err("more pages in the cut than the pools have room for".into());
    }
    Ok(brain)
}

/// Something in its zone's own metres, lit by that zone, whose first space is row `space`.
fn still(cell: [i32; 2], space: u32) -> InstanceRow {
    InstanceRow {
        transform: [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0],
        tint: [1.0; 4],
        cell,
        space: InstanceRow::space(space, [255; 2]),
        seed: 0.5,
    }
}

// The streamer and the renderer must mean the same thing by a cell, and an answer with pages
// must never look like one with tiles.
const _: () = assert!(stream::pos::PITCH == CELL_METRES);
const _: () = assert!(!(PAGES_AT as u32).is_multiple_of(TILE_BYTES) && PAGE_BYTES == TILE_BYTES);
