//! Draws the world: pick what is in view, draw it, tone it, show it.
//!
//! One command buffer a frame. After `Renderer::open`, a frame makes no Rust allocations.

use std::cell::{Cell, Ref, RefCell};
use std::rc::Rc;

use js_sys::{Array, Function, JsString, Object};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{
    GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuCanvasContext, GpuColorDict,
    GpuComputePipeline, GpuErrorFilter, GpuIndexFormat, GpuPipelineLayout, GpuRenderPipeline,
    GpuSampler, GpuTexture, OffscreenCanvas,
};

use crate::cover::{self, Cover};
use crate::shown::Shown;
use crate::trunks::{ASKED, SLOTS, Trunks};
use crate::crowd::CrowdPainter;
use crate::names::NamesPainter;
use crate::device::{ErrorLog, Gpu};
use crate::gently::{LOT, Later, Making, Order, PICTURE, SOON, SPARE, When};
use crate::heaves::Heaves;
use crate::hero::{HeroPainter, SEATS};
use crate::js::{FrameQueue, callback, get, list, message, now_ms, obj, set, with_halves};
use crate::eye::{Eye, Follows, Step};
use crate::eye_meter::EyeMeter;
use crate::lens::Meter;
use crate::layouts::{self, Painter};
use crate::pipelines::{PipelineManager, Work, WorldDescriptor, blend_add};
use crate::pools::{COPY_DST, Pools, UNIFORM, buffer, layout};
use crate::reports::{KEPT, Reports, Silence};
use crate::rows::*;
use crate::scheduler::{Blame, Handle, Limits, State};
use crate::timers::{GpuSample, Pass, Ran, Timers};
use crate::contact;
use crate::shafts::{Shafts, come_in};
use crate::beams_picture;
use crate::shafts_picture::{Pictures, Steps};
use crate::sun_picture::{self, HOLES, SOLID, SunPicture};
use crate::wgsl::{self, Alpha, Uses, Variant};

/// Frames the graphics card may be behind before we skip one instead of piling up more.
pub const MOST_IN_FLIGHT: u64 = 4;
const WARM_SIZE: u32 = 16;
/// What `Renderer::skip` can leave out of a picture, to find out what each costs.
pub mod part {
    /// Everybody with bones, and what is computed for them.
    pub const PEOPLE: u32 = 1;
    pub const SKY_PICTURE: u32 = 2;
    /// What a zone's own shaders draw, and what is painted.
    pub const OWN: u32 = 4;
    pub const BAKED: u32 = 8;
    pub const SKY: u32 = 16;
    pub const GLOW: u32 = 32;
    pub const TONE: u32 = 64;
    /// The depth picture that says what is hidden.
    pub const HIDING: u32 = 128;
    /// The zones' own shaders for what is cut out: it is painted instead.
    pub const CUT_OUT: u32 = 256;
    /// The painted look's three texts, where there is the one that does for all: `wgsl::every_look`.
    pub const SINGLE: u32 = 512;
    /// Of `PEOPLE`, whoever lives in the zone: all of them, all but their bones, and only the inside of their triangles.
    pub const BODIES: u32 = 1024;
    pub const BODIES_DRAWN: u32 = 2048;
    pub const BODIES_FILLED: u32 = 4096;
    /// Their shadows of the sun.
    pub const BODIES_SUN: u32 = 8192;
    /// The way without a `discard` for whoever is there with every pixel.
    pub const BODIES_WHOLE: u32 = 1 << 14;
    /// From this bit on, four with how many times more they are worked out and drawn, each further to the side and
    /// narrower by a 24th, so that none hides another: a picture's time wavers by more than what a street of them costs.
    pub const BODIES_MORE: u32 = 16;
}

/// Sizes the glow is added up from, each half the last, starting from half the screen.
const GLOW_SIZES: usize = 5;
/// The same for the wide glow, which goes on where those end: `shrink` in bloom.wgsl.
const WIDE_SIZES: usize = 3;
/// Rows of the largest of them, on every screen: halved to the last without a rest.
const WIDE_ROWS: u32 = 24;
const ARGS: usize = size_of::<DrawArgs>();

// GPUTextureUsage values, from the WebGPU specification.
pub(crate) const TEXTURE_BINDING: u32 = 0x4;
/// Textures number their uses otherwise than buffers do.
const TEXTURE_COPY_DST: u32 = 2;
pub(crate) const RENDER_ATTACHMENT: u32 = 0x10;
/// Never stored in main memory where the card draws in tiles.
const TRANSIENT_ATTACHMENT: u32 = 0x20;
const PANEL_FORMAT: &str = "rgba8unorm";

/// One indirect draw: every visible cluster that shares a pipeline.
#[derive(Clone, Copy, Debug)]
pub struct DrawList {
    /// The zone's shaders. Without them, or until they are ready, the baked look is drawn; but
    /// what a shader cuts out isn't drawn until that is ready.
    pub group: Option<Handle>,
    pub variant: Variant,
    /// Nobody has this list just now, so there is nothing on it.
    pub idle: bool,
    /// The ring road in the painted look, of all zones: `wgsl::road`.
    pub road: bool,
    /// The kind of zone whose shaders these are, for its picture of numbers that is always whole. NONE for the engine's own.
    pub of: u32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct FrameReport {
    /// False if the frame was skipped because the graphics card is too far behind.
    pub drawn: bool,
    /// When it was handed to the graphics card, on the `performance.now()` clock; 0 if skipped.
    pub submitted: f64,
    /// Which submit it was, for `done_at`.
    pub submit: u64,
    /// Submits the card hadn't finished when this frame began.
    pub in_flight: u64,
    pub work: Work,
    pub warmed: bool,
    /// Draw lists that showed the baked look because their shaders weren't ready.
    pub baked_lists: u32,
}

struct Targets {
    width: u32,
    height: u32,
    light: GpuTexture,
    /// What the main pass needs only while it runs.
    passing: Vec<GpuTexture>,
    main_pass: Object,
    /// The world's second pass, and what the first one hides: `Setup::passes`. Only while there are worlds in two passes, for
    /// what is kept between them is large: `Renderer::keep_second`.
    second: Option<Second>,
    /// The depth of every sample, while two passes or `lay` of shafts.wgsl, beams.wgsl or contact.wgsl read it. The main pass
    /// draws into it as long as it is there.
    deep: Option<Deep>,
    /// The world's passes keep their depth for whoever reads it after them.
    keeps: Cell<bool>,
    tone_bind: GpuBindGroup,
    /// Empty when bloom is off.
    glow: Vec<GlowPass>,
    glow_textures: Vec<GpuTexture>,
    cover: cover::Screen,
    /// While there is mist: a picture of nothing but the sky.
    sky: Option<SkyPicture>,
    /// With `Setup::between`.
    warp: Option<Warp>,
}

/// What a world in two passes needs of the size of the screen.
struct Second {
    first: Object,
    pass: Object,
    grid: cover::Grid,
    /// Every sample of the picture. The pass of a world in one go has its own, which takes no memory where the card can do that.
    samples: GpuTexture,
    /// The last frame that was drawn so.
    used: u64,
}

/// See `Targets::deep`.
struct Deep {
    depth: GpuTexture,
    /// The last frame that needed it.
    used: u64,
}

impl Deep {
    fn new(gpu: &Gpu, light: &GpuTexture) -> Result<Deep, String> {
        let (size, usage) = ([light.width(), light.height()], RENDER_ATTACHMENT | TEXTURE_BINDING);
        let depth = sampled_texture(gpu, "kept depth", "depth32float", size, usage, gpu.setup.samples)?;
        Ok(Deep { depth, used: 0 })
    }
}

/// Into which picture a pass draws its depth.
fn draws_depth_into(pass: &Object, depth: &GpuTexture) {
    if let Ok(view) = depth.create_view() {
        set(&get(pass, "depthStencilAttachment").unchecked_into(), "view", &view.into());
    }
}

/// Whether a pass leaves its depth behind.
fn stores_depth(pass: &Object, on: bool) {
    let depth: Object = get(pass, "depthStencilAttachment").unchecked_into();
    set(&depth, "depthStoreOp", &if on { "store" } else { "discard" }.into());
}

/// So many frames after the last world that needed them the card gets the room of these back.
const SECOND_STAYS: u64 = 240;

impl Second {
    fn new(
        gpu: &Gpu,
        engine: &Engine,
        timers: &Timers,
        cover: &Cover,
        light: &GpuTexture,
        depth: &GpuTexture,
    ) -> Result<Option<Second>, String> {
        let size = [light.width(), light.height()];
        let usage = RENDER_ATTACHMENT | TEXTURE_BINDING;
        let samples = sampled_texture(gpu, "kept samples", gpu.light_format, size, usage, gpu.setup.samples)?;
        let Some(grid) = cover.grid(gpu, &engine.asked, Some(depth), size)? else {
            samples.destroy();
            return Ok(None);
        };
        let [first, pass] = world_in_two(light, &samples, depth)?;
        timers.time(&first, Pass::Main, true, false);
        timers.time(&pass, Pass::Main, false, true);
        Ok(Some(Second { first, pass, grid, samples, used: 0 }))
    }

    fn destroy(&self, timers: &Timers) {
        timers.forget_these(&[&self.first, &self.pass]);
        self.grid.destroy();
        self.samples.destroy();
    }
}

/// Which part of the world is drawn: all of it, or the first or second pass of two.
#[derive(Clone, Copy, PartialEq)]
enum Part {
    Whole,
    First,
    Second,
}

/// For `Renderer::draw_between`: the last picture, seen from somewhere else.
struct Warp {
    light: GpuTexture,
    depth: GpuTexture,
    pass: Object,
    bind: GpuBindGroup,
    tone_bind: GpuBindGroup,
}

/// So many times narrower and lower than the light picture. The sky has no fine lines, and what shows is mist.
const SKY_SMALLER: u32 = 4;

struct SkyPicture {
    pass: Object,
    light: GpuTexture,
    passing: Vec<GpuTexture>,
}

pub(crate) struct GlowPass {
    /// How many times its picture is half of the whole one.
    pub halved: u32,
    /// Only for the wide glow.
    pub wide: bool,
    /// Its picture is as large whatever the size of the whole one.
    pub fixed: Option<[u32; 2]>,
    pub pass: Object,
    pub pipeline: Later,
    pub bind: GpuBindGroup,
}

struct Engine {
    pipeline_layout: GpuPipelineLayout,
    /// The second bind group of the steps in `wgsl::ASKS`.
    asked: GpuBindGroupLayout,
    /// One for each of `wgsl::cut_steps`.
    cut: Vec<Later>,
    /// Stand in for some of those until they are there: `wgsl::first_steps`. The others are never there.
    first_cut: Vec<Later>,
    /// The baked look, one for each `Variant::bits`.
    baked: Vec<Later>,
    /// The same for the ring road, with its lines. Only with `Setup::road`.
    road: Option<Later>,
    /// And with the world's air, only if some zone has it: `Renderer::wants_air`.
    road_aired: Option<Later>,
    /// The same from one text, only where that one has to do for the first pictures: `wgsl::every_look`.
    early: Vec<Later>,
    /// Even without its zone's shader what is cut out has its holes.
    cuts: bool,
    sky: Later,
    warp: Option<Later>,
    warp_layout: GpuBindGroupLayout,
    /// `Drawn::moves`.
    moves: GpuBuffer,
    /// Lays the small picture of the sky behind everything, with `Setup::sky_smaller`.
    small_sky: Option<Later>,
    /// The step `cull` for each of the two passes: `wgsl::cull_in_two`.
    culls: Option<[Later; 2]>,
    /// Stands in for `tone` until that is there: `wgsl::first_tone`.
    first_tone: Option<Later>,
    tone: Later,
    tone_layout: GpuBindGroupLayout,
    /// First step, further steps down, steps back up, then first and last step of the wide glow. Empty when bloom is off.
    glow: Vec<Later>,
    glow_layout: GpuBindGroupLayout,
    smooth: GpuSampler,
    test: GpuBuffer,
    looks: GpuBuffer,
    /// Four ones: the blend constant of the first sky.
    whole: GpuColorDict,
    black: GpuTexture,
    /// `GRADES` tables of final colours, one behind the other.
    grades: GpuTexture,
    panel: GpuTexture,
}

/// The card has been asked for a sign of life after the page came back.
struct Waking {
    heard: Rc<Cell<bool>>,
    /// Seconds with the page in view.
    waited: f32,
}
impl Drop for Waking {
    fn drop(&mut self) {
        crate::device::wakes(false);
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wakes {
    No,
    Waits,
    /// It has said nothing for `SILENT_S`: only a new device can help.
    Silent,
}
const SILENT_S: f32 = 3.0;

pub struct Renderer {
    pub gpu: Gpu,
    pub pools: Pools,
    pub pipelines: PipelineManager,
    /// Somebody on foot. Gone with the device.
    /// The bodies on this card. Only those that stand somewhere are drawn: one, and two while the one turns
    /// into the other.
    pub heroes: [Option<HeroPainter>; SEATS],
    making: Making,
    /// Since when there are plants, and bloom, where those came after the first pictures. Both come softly.
    grows: Option<f64>,
    glows: Option<f64>,
    heaves: Heaves,
    /// What whoever is on foot rides, if that is a body of its own.
    pub mount: Option<HeroPainter>,
    /// They sit on it, and lay one shadow with it.
    pub ridden: bool,
    /// Everybody else, by the same seats: the nearest few, and all others in one. Empty until somebody is there.
    pub others: [Vec<HeroPainter>; SEATS],
    pub crowds: [Option<CrowdPainter>; SEATS],
    /// The people who live in the zone that one is in.
    pub bodies: Option<crate::bodies::BodyPainter>,
    /// What the nearest few ride: by kind, and for each of them in the order of `others`. Empty until somebody does.
    pub steeds: Vec<Vec<HeroPainter>>,
    /// And what all others ride, by kind.
    pub herds: Vec<Option<CrowdPainter>>,
    /// What all of them are called. None until somebody has a name.
    pub names: Option<NamesPainter>,
    canvas: OffscreenCanvas,
    context: GpuCanvasContext,
    engine: Engine,
    targets: Targets,
    timers: Timers,
    lists: Vec<DrawList>,
    /// Lists from here on are drawn in this order: see `set_order`.
    in_order_from: usize,
    order: Vec<u32>,
    /// The shaders of the skies in `View::skies`.
    skies: [Option<Handle>; SKIES],
    /// The kinds of zone that they belong to.
    skies_of: [u32; SKIES],
    /// Only while a zone in view takes its shadows from it.
    sun: Option<SunPicture>,
    /// Pages in the cut, or 0 while somebody else has placed the clusters.
    entries: u32,
    first_copy: u32,
    /// Blocks of plants in the next frame, as they lie on the card.
    jobs: Vec<FieldJob>,
    /// The camera is where bright things have the wide glow.
    wide: Cell<bool>,
    /// The camera is where zones have a lens. What measures for it isn't made before.
    lens: Cell<Option<Lens>>,
    /// The same for an eye, and how it follows.
    eye: Cell<Option<Eye>>,
    follows: Follows,
    eye_meter: Option<EyeMeter>,
    meter: Option<Meter>,
    /// Made only once the camera is where a zone has shafts of sun.
    shafts: Shafts<Steps, Pictures>,
    /// The same for sunbeams in the air.
    beams: Shafts<beams_picture::Steps, beams_picture::Pictures>,
    // Reused every frame.
    cover: Cover,
    /// As with the shafts, for dark lines where things meet: the last step with them, and what it reads.
    contact: Shafts<contact::Step, GpuBindGroup>,
    /// Not on phones: it takes 10 MB, and nobody knows its price there.
    trunks: Option<Trunks>,
    shown: Option<Shown>,
    cull_pass: Object,
    /// The same after `cover`, which starts the clock.
    cull_last: Object,
    /// The same steps for the shadow picture. Its time ends with `SunPicture::pass`.
    sun_cut: Object,
    tone_target: Object,
    tone_pass: Object,
    warm_pass: Object,
    frame_queue: FrameQueue,
    submit_list: Array,
    reports: Rc<Reports>,
    /// Hears that a picture is finished, one for each place in `Reports`.
    on_done: Vec<Function>,
    /// `MOST_IN_FLIGHT`, or less for a test.
    pub most_in_flight: u64,
    /// To find out what costs what: single parts of a picture, each a bit of [`part`]: they are left out.
    pub skip: u32,
    /// The canvas keeps the picture it has. All that is written still goes to the card.
    pub keeps_picture: bool,
    /// So many times a picture's pages are chosen and drawn, in one go. An iPhone's card lowers its clock when it has pauses, so
    /// only without any does the time of a picture tell what is in it.
    pub repeat: u32,
    /// The world is drawn by itself for the pictures after it, and whoever is in it anew for each: `is_apart`.
    pub apart: bool,
    /// The view of the world's last picture, while nobody is in that: `draw_between`.
    last: Option<View>,
    /// For a test: the first pass goes on with the names it has, wherever the camera goes. The picture has to be the same.
    pub keep_names: bool,
    /// Worlds drawn in two passes. Odd ones and even ones each have a table of names.
    worlds: u32,
    /// In how many passes the last world was really drawn: 0 before the first.
    pub drew_in: u32,
    /// The card's counts are read back once in so many pictures.
    pub reads: u64,
    /// The page has just come back, and the card hasn't answered yet.
    back: Option<Waking>,
    /// The last step smooths the stairs that one sample for each pixel leaves: `ws_edged` in `wgsl/tone.wgsl`.
    pub edges: bool,
    /// What is cut out keeps the look that all zones share, wherever that can cut it. For low graphics, where that look has
    /// holes: else nothing would be there.
    pub shares_cuts: bool,
    /// Zones' shaders may find small pictures whole on the card: `Uses::small`.
    pub small: bool,
    /// Of `Pools::written`, what `lot` has told the page.
    told: Cell<f64>,
    frame: u64,
    counter: u32,
    test_row: [u32; 4],
    panel_edge: u32,
    /// Part of the screen's width and height that the world is drawn at, and what the shaders
    /// were last told of it.
    part: f32,
    scaled: [f32; 4],
}

/// So long the driver has to give back what the old device held, before a new one asks for room: `Setup::again`.
const GIVES_BACK_MS: i32 = 400;
/// And so long after a refusal.
const ONCE_MORE_MS: i32 = 1_000;

impl Renderer {
    /// Opens the card, takes all memory and compiles the engine's own few pipelines.
    pub async fn open(
        canvas: OffscreenCanvas,
        sizes: PoolSizes,
        limits: Limits,
        size: (u32, u32),
        bloom: bool,
        grades: bool,
        setup: Setup,
    ) -> Result<Renderer, String> {
        let errors = Rc::new(RefCell::new(ErrorLog::default()));
        let (gpu, pools) = Self::stores(sizes, errors, bloom || grades, setup).await?;
        let making = Making::new(setup.makers > 0, setup.air);
        Self::build(canvas, gpu, pools, size, bloom, making, |gpu, layout| {
            PipelineManager::new(gpu, layout, limits)
        })
        .await
    }

    /// The ring road has a list of its own in the painted look: `Setup::road`.
    pub fn has_road(&self) -> bool {
        self.engine.road.is_some()
    }

    /// Shaders are made while pictures are drawn, and by a helper, so that no picture waits: `Setup::makers`.
    pub fn makes_aside(&self) -> bool {
        self.making.is_aside()
    }

    /// What is cut out is painted until its zone's shader is there, and that comes in as `Pools::write_comes` says.
    pub fn comes_softly(&self) -> bool {
        self.pipelines.softly
    }

    /// Some zone of this world has the world's air, and the page draws it: `Uses::air`.
    pub fn has_air(&self) -> bool {
        self.making.air.get()
    }

    /// What the world says of it, before `make_rest`: the shared look that stays is made there, and without air that is faster.
    pub fn wants_air(&mut self, some: bool) {
        self.making.air.set(self.has_air() && some);
        // The road's look is among the first ones, before the world has said anything: without air, and here once more with it.
        if self.has_air() && self.engine.road.is_some() && self.engine.road_aired.is_none() {
            let look = road_look(&self.gpu, &self.engine.pipeline_layout, true);
            self.engine.road_aired = Some(self.making.later(look));
        }
    }

    /// Are the shaders there without which there is no picture? If not, `draw` sends nothing but what was written.
    pub fn can_draw(&self) -> bool {
        self.making.can_draw()
    }

    /// Now those too that a first picture can do without: bloom, plants, and what finds out what is hidden. Returns what went
    /// wrong with any of them, once.
    pub fn make_rest(&mut self) {
        self.making.go_on();
    }

    /// What went wrong with one of the engine's own shaders that was made beside everything else.
    pub fn wrong(&self) -> Option<String> {
        self.making.wrong()
    }

    /// Starts again on a new device after a loss. The caller must fill the pools and set
    /// the draw lists again. Groups that were new are switched off if `blame` is set.
    /// `sizes`, `size` and `setup`: smaller pools, a smaller canvas and less of the rest than
    /// before, perhaps. `gently`: with one compile at a time.
    pub async fn reopen(
        self,
        blame: Blame,
        gently: bool,
        sizes: PoolSizes,
        size: (u32, u32),
        setup: Setup,
    ) -> Result<Renderer, String> {
        drop(self.back);
        self.pools.destroy();
        self.cover.destroy();
        self.trunks.iter().for_each(Trunks::destroy);
        self.shown.iter().for_each(Shown::destroy);
        let errors = self.gpu.errors.clone();
        if setup.again {
            // Something covers the canvas. Bound to it the old device would keep the pictures it shows.
            self.context.unconfigure();
        }
        self.gpu.device.destroy();
        let (frame, ahead) = (self.frame, self.most_in_flight);
        let (reads, edges, skip, shares, small) = (self.reads, self.edges, self.skip, self.shares_cuts, self.small);
        let air = self.making.air.get();
        let mut pipelines = self.pipelines;
        let bloom = !self.engine.glow.is_empty();
        let alpha = self.gpu.light_format == "rgba16float";
        if setup.again {
            self.gpu.is_gone().await;
            crate::device::sleep(GIVES_BACK_MS).await;
        }
        let mut refused = 0;
        let (gpu, pools) = loop {
            let found = match refused < setup.refused {
                true => Err("refused, for a test".into()),
                false => Self::stores(sizes, errors.clone(), alpha, setup).await,
            };
            match found {
                Ok(found) => break found,
                Err(_) if setup.again && refused == 0 => refused = 1,
                Err(e) => return Err(e),
            }
            crate::device::sleep(ONCE_MORE_MS).await;
        };
        let making = Making::new(false, air);
        let mut fresh = Self::build(self.canvas, gpu, pools, size, bloom, making, |gpu, layout| {
            pipelines.change_device(gpu, layout, frame, blame, gently);
            pipelines
        })
        .await?;
        fresh.frame = frame;
        fresh.pipelines.says_flies();
        fresh.most_in_flight = ahead;
        (fresh.reads, fresh.edges, fresh.skip, fresh.shares_cuts, fresh.small) = (reads, edges, skip, shares, small);
        fresh.wants_air(air);
        if gently {
            fresh.reports.be_patient();
        }
        Ok(fresh)
    }

    /// A device with all its stores, at their full size from the start.
    async fn stores(sizes: PoolSizes, errors: Rc<RefCell<ErrorLog>>, alpha: bool, setup: Setup) -> Result<(Gpu, Pools), String> {
        let gpu = Gpu::open(&sizes, errors, alpha, setup).await?;
        crate::js::step("card", gpu.name.as_str().into());
        match Pools::new(&gpu, PoolSizes { pages: gpu.pages, ..sizes }).await {
            Ok(pools) => Ok((gpu, pools)),
            Err(e) => {
                // Gives back what did fit, so that smaller ones can be tried.
                gpu.device.destroy();
                Err(e)
            }
        }
    }

    async fn build(
        canvas: OffscreenCanvas,
        gpu: Gpu,
        mut pools: Pools,
        (width, height): (u32, u32),
        bloom: bool,
        mut making: Making,
        manager: impl FnOnce(&Gpu, &GpuPipelineLayout) -> PipelineManager,
    ) -> Result<Renderer, String> {
        let sizes = pools.sizes;
        crate::js::step("memory", (sizes.bytes() as f64).into());
        let engine = Engine::new(&gpu, &pools, &mut making, bloom).await?;
        let clouds = crate::heaven::clouds(&gpu).await?;
        pools.show_clouds(clouds.create_view().map_err(|e| message(&e))?.into());
        let timers = Timers::new(&gpu, sizes.draw_lists)?;
        canvas.set_width(width);
        canvas.set_height(height);
        let context: GpuCanvasContext = canvas
            .get_context("webgpu")
            .ok()
            .flatten()
            .ok_or("the canvas has no WebGPU context")?
            .unchecked_into();
        let d = obj(&[
            ("device", (&gpu.device).into()),
            ("format", gpu.canvas_format.as_str().into()),
            ("alphaMode", "opaque".into()),
        ]);
        context
            .configure(d.unchecked_ref())
            .map_err(|e| message(&e))?;
        let has_trunks = Trunks::fit(&pools);
        let own = engine.cut.len() + engine.baked.len() + engine.road.iter().count() + engine.glow.len() + 2;
        let few = own + Cover::pipelines(&gpu) + if has_trunks { Trunks::PIPELINES } else { 0 };
        let all = few + if Shown::fit(&pools) { Shown::PIPELINES } else { 0 };
        let cover = Cover::new(&gpu, &pools, &timers, &mut making, [own, all]).await?;
        let trunks = match has_trunks {
            true => Some(Trunks::new(&gpu, &pools, &mut making, [own + Cover::pipelines(&gpu), all]).await?),
            false => None,
        };
        let shown = match Shown::fit(&pools) {
            true => Some(Shown::new(&gpu, &pools, &mut making, [few, all]).await?),
            false => None,
        };
        let targets = Targets::new(&gpu, &engine, &timers, &cover, width, height)?;
        let mut pipelines = manager(&gpu, &engine.pipeline_layout);
        pipelines.softly |= making.is_aside() && engine.cuts;

        let small = |label: &str, format: &str| {
            texture(&gpu, label, format, WARM_SIZE, WARM_SIZE, RENDER_ATTACHMENT)
        };
        let warm_light = small("warm light", gpu.light_format)?;
        let (warm_pass, _) = world_pass(&gpu, &warm_light)?;
        timers.time(&warm_pass, Pass::Warm, true, true);
        let (cull_pass, cull_last, sun_cut) = (obj(&[]), obj(&[]), obj(&[]));
        timers.time(&cull_pass, Pass::Cull, true, true);
        timers.time(&cull_last, Pass::Cull, false, true);
        let tone_target = obj(&[("loadOp", "clear".into()), ("storeOp", "store".into())]);
        let tone_pass = obj(&[("colorAttachments", list(&[&tone_target]))]);
        timers.time(&tone_pass, Pass::Tone, true, true);
        let reports = Rc::<Reports>::default();
        let on_done = (0..KEPT).map(|place| {
            let (reports, longest) = (reports.clone(), gpu.longest_wait.clone());
            callback(move |_| longest.set(longest.get().max(reports.finished(place, now_ms()))))
        });
        let on_done = on_done.collect();
        let heaves = Heaves::new(&gpu, &pools);
        Ok(Renderer {
            frame_queue: gpu.queue.clone().unchecked_into(),
            submit_list: Array::of1(&JsValue::NULL),
            on_done,
            gpu,
            pools,
            pipelines,
            making,
            grows: None,
            glows: None,
            heaves,
            heroes: Default::default(),
            mount: None,
            ridden: false,
            others: Default::default(),
            crowds: Default::default(),
            bodies: None,
            steeds: Vec::new(),
            herds: Vec::new(),
            names: None,
            canvas,
            context,
            engine,
            targets,
            timers,
            lists: Vec::with_capacity(sizes.draw_lists as usize),
            in_order_from: usize::MAX,
            order: Vec::with_capacity(sizes.draw_lists as usize),
            skies: [None; SKIES],
            skies_of: [NONE; SKIES],
            sun: None,
            entries: 0,
            first_copy: 0,
            jobs: Vec::with_capacity(sizes.jobs as usize),
            wide: Cell::new(false),
            lens: Cell::new(None),
            eye: Cell::new(None),
            follows: Follows::default(),
            eye_meter: None,
            meter: None,
            shafts: Shafts::default(),
            beams: Shafts::default(),
            cover,
            contact: Shafts::default(),
            trunks,
            shown,
            cull_pass,
            cull_last,
            sun_cut,
            tone_target,
            tone_pass,
            warm_pass,
            reports,
            most_in_flight: MOST_IN_FLIGHT,
            skip: 0,
            keeps_picture: false,
            repeat: 1,
            last: None,
            keep_names: false,
            worlds: 0,
            drew_in: 0,
            reads: 1,
            back: None,
            edges: false,
            shares_cuts: false,
            small: false,
            apart: false,
            told: Cell::default(),
            frame: 0,
            counter: 0,
            test_row: [0; 4],
            panel_edge: 0,
            part: 1.0,
            scaled: [0.0; 4],
        })
    }

    pub fn size(&self) -> (u32, u32) {
        (self.targets.width, self.targets.height)
    }

    /// Draws the world smaller than the screen from the next frame on, and scales it up. Costs
    /// nothing to change: the targets stay, and only their top left is used.
    pub fn set_part(&mut self, part: f32) {
        self.part = part.clamp(0.1, 1.0);
    }

    /// The size the world is drawn at.
    pub fn picture(&self) -> [u32; 2] {
        let size = [self.targets.width, self.targets.height];
        if self.part >= 1.0 {
            return size;
        }
        // Even, since the picture for hiding has half as many.
        size.map(|n| ((n as f32 * self.part * 0.5).round() as u32 * 2).clamp(2, n))
    }

    /// Makes new screen targets. Not for use while flying: call it when the window changes.
    pub fn resize(&mut self, width: u32, height: u32) -> Result<(), String> {
        if (width, height) == self.size() || width == 0 || height == 0 {
            return Ok(());
        }
        self.timers.forget(&[Pass::Main, Pass::Bloom]);
        let fresh = Targets::new(
            &self.gpu,
            &self.engine,
            &self.timers,
            &self.cover,
            width,
            height,
        )?;
        self.drop_sky_picture();
        if let Some(meter) = &mut self.eye_meter {
            meter.forget();
        }
        if let Some(meter) = &mut self.meter {
            meter.forget();
        }
        let old = std::mem::replace(&mut self.targets, fresh);
        old.light.destroy();
        if let Some(warp) = old.warp {
            warp.light.destroy();
            warp.depth.destroy();
        }
        old.cover.destroy();
        if let Some(second) = &old.second {
            second.destroy(&self.timers);
        }
        if let Some(deep) = &old.deep {
            deep.depth.destroy();
        }
        old.passing.iter().for_each(GpuTexture::destroy);
        for t in old.glow_textures {
            t.destroy();
        }
        if let Some(pictures) = self.beams.forget() {
            pictures.destroy();
        }
        if let Some(pictures) = self.shafts.forget() {
            pictures.destroy();
        }
        self.contact.forget();
        self.canvas.set_width(width);
        self.canvas.set_height(height);
        Ok(())
    }

    /// How clusters are shared out between draws. Lists are drawn in order: put solid ones
    /// first and see-through ones last. The graphics card gives each the room it needs.
    ///
    /// `warm` is any cluster that stays loaded: new shaders get their hidden first draw with
    /// it.
    pub fn set_lists(&mut self, lists: &[DrawList], warm: PlacedRow) -> Result<(), String> {
        // The last rows of the draws are where the graphics card leaves its counts.
        if lists.len() + NOTES > self.pools.sizes.draw_lists as usize {
            return Err("too many draw lists for the pools".into());
        }
        let hidden: [SeenRow; WARM_CLUSTERS as usize] = std::array::from_fn(|f| SeenRow {
            cluster: warm.cluster,
            instance: warm.instance,
            material: warm.material,
            bits: PlacedRow::bits(f as u32, false, 0, 0),
            ..Default::default()
        });
        self.pools.write_seen(&hidden);
        let mut indices = [0u32; WARM_CLUSTERS as usize * 3];
        for (i, w) in indices.iter_mut().enumerate() {
            *w = ((i as u32 / 3) << 6) | (i as u32 % 3);
        }
        self.pools
            .write(&self.pools.indices, self.warm_first(), &indices);
        self.lists.clear();
        self.lists.extend_from_slice(lists);
        Ok(())
    }

    /// Lists from `from` on are drawn in this order, and after all others. Those that aren't named aren't
    /// drawn.
    pub fn set_order(&mut self, from: u32, order: impl Iterator<Item = u32>) {
        self.in_order_from = from as usize;
        self.order.clear();
        self.order.extend(order);
    }

    /// Gives a list to another shader. It must not change from solid to see-through.
    pub fn set_list(&mut self, list: u32, to: DrawList) {
        if let Some(l) = self.lists.get_mut(list as usize) {
            *l = to;
        }
    }

    /// Draws clusters that somebody has placed: the first `placed` rows of
    /// `Pools::write_placed`.
    pub fn show_placed(&mut self, placed: u32) {
        self.entries = 0;
        self.pools.write_fresh(placed);
    }

    /// Draws the streamer's cut: the first `entries` rows of `Pools::write_entries`. Copies of
    /// models get their places in the instance rows from `first_copy` on.
    pub fn show_cut(&mut self, entries: u32, first_copy: u32) {
        (self.entries, self.first_copy) = (entries, first_copy);
        self.pools.write_fresh(0);
    }

    pub fn first_copy(&self) -> u32 {
        self.first_copy
    }

    /// Plants of fields near the camera, for the next frame. Only with `show_cut`.
    pub fn grow(&mut self, jobs: &[FieldJob]) {
        // At rest they are the same in every picture.
        if self.jobs != jobs {
            self.pools.write_jobs(jobs);
            self.jobs.clear();
            self.jobs.extend_from_slice(jobs);
        }
    }

    /// `of`: the kind of zone of each.
    pub fn set_skies(&mut self, skies: [Option<Handle>; SKIES], of: [u32; SKIES]) {
        (self.skies, self.skies_of) = (skies, of);
    }

    /// Once at the start of each frame, `seconds` after the last: is the card keeping up, and does it still answer?
    pub fn look_at_card(&mut self, seconds: f32) -> Silence {
        let shaders = self.pipelines.scheduler();
        let (made, now) = (shaders.totals(), shaders.counts());
        // The first draw of a new one may take as long as making it.
        let makes = shaders.in_browser() > 0 || now.warming > 0;
        let says = self.reports.pass(seconds, made.finished + made.failed, makes, now_ms());
        if let Some(question) = self.reports.asks() {
            // Whether there was an error: the browser knows that without the card.
            self.gpu.device.push_error_scope(GpuErrorFilter::OutOfMemory);
            let (answer, reports) = (self.gpu.device.pop_error_scope(), self.reports.clone());
            spawn_local(async move {
                if JsFuture::from(answer).await.is_ok() {
                    reports.answers(question);
                }
            });
        }
        says
    }

    /// How it stands with the card, for a report.
    pub fn standing(&self) -> String {
        let (made, now) = (self.pipelines.scheduler().totals(), self.pipelines.scheduler().counts());
        let (done, open) = (self.reports.done(), self.reports.in_flight());
        format!(
            "{} pictures sent and {done} reported, {} shaders made, {} being made, {} waiting, {:.0} MB written",
            done + open,
            made.finished,
            now.compiling,
            now.queued,
            self.pools.written() / 1e6
        )
    }

    /// Waits for the card if a lot of bytes has been written since the last wait. With `last`
    /// it always does. `n` of `of` parts of the work are done.
    pub async fn lot(&self, name: &str, n: usize, of: usize, last: bool) -> Result<(), String> {
        let written = self.pools.written();
        let bytes = written - self.told.get();
        if bytes < LOT && !last {
            return Ok(());
        }
        self.told.set(written);
        crate::device::free().await;
        let ms = self.gpu.rest().await?;
        crate::js::piece("fill", name, n, of, bytes, ms);
        Ok(())
    }

    /// The page was away. What was under way at the card may never be answered, and an iPhone's own graphics process may not listen:
    /// then this thread stands for good in the first call that waits for it, as `getMappedRange` does, while others are only posted.
    /// So it is asked whether it has done all that it was sent, and until it says so nothing else goes to it: see `wakes`.
    pub fn is_back(&mut self) {
        self.reports.forget();
        self.timers.lose();
        self.shown.iter().for_each(Shown::lose);
        let one = self.heroes.iter_mut().flatten().chain(&mut self.mount);
        let many = self.others.iter_mut().chain(&mut self.steeds).flatten();
        one.chain(many).for_each(HeroPainter::lose);
        let heard = Rc::new(Cell::new(false));
        let ear = heard.clone();
        let ear = callback(move |_| ear.set(true));
        self.frame_queue.work_done().tell(&ear, &ear);
        self.back = None; // one from before must not end this one
        self.back = Some(Waking { heard, waited: 0.0 });
        crate::device::wakes(true);
    }

    /// Before each picture, `seconds` after the last: may it be drawn, or has the card not answered since the page came back?
    pub fn wakes(&mut self, seconds: f32) -> Wakes {
        let Some(b) = &mut self.back else {
            return Wakes::No;
        };
        b.waited += seconds;
        if b.heard.get() {
            self.back = None;
            Wakes::No
        } else if b.waited > SILENT_S {
            Wakes::Silent
        } else {
            Wakes::Waits
        }
    }

    /// The page is being left. Stops showing pictures, waits until the card has done what it was
    /// sent, and only then gives everything back, so that nothing is left half done in the
    /// browser's graphics process.
    pub async fn close(self) {
        let _ = self.gpu.rest().await;
        self.context.unconfigure();
        self.pools.destroy();
        self.cover.destroy();
        self.trunks.iter().for_each(Trunks::destroy);
        self.shown.iter().for_each(Shown::destroy);
        self.gpu.device.destroy();
    }

    /// False while the graphics card is too far behind to take another frame. Then nothing
    /// should be uploaded either.
    pub fn has_room(&self) -> bool {
        self.reports.has_room(self.most_in_flight)
    }

    /// For test tools: from now on, paints each frame's number in the top left corner as 16
    /// blocks of this many pixels, lowest bit first. 0 stops.
    pub fn show_counter(&mut self, block: u32) {
        self.counter = block;
    }

    pub fn counter_block(&self) -> u32 {
        self.counter
    }

    /// Shows a picture of text in the top left corner, `edge` pixels in. The engine paints
    /// it because text in the page itself, when it changes, can make a frame late.
    pub fn set_panel(&mut self, picture: &JsValue, edge: u32) -> Result<(), String> {
        let side = |name| get(picture, name).as_f64().unwrap_or(0.0) as u32;
        let (w, h) = (side("width").max(1), side("height").max(1));
        if (self.engine.panel.width(), self.engine.panel.height()) != (w, h) {
            let usage = TEXTURE_BINDING | RENDER_ATTACHMENT | 0x2; // COPY_DST
            self.engine.panel = texture(&self.gpu, "panel", PANEL_FORMAT, w, h, usage)?;
            let t = &mut self.targets;
            t.tone_bind = tone_bind(&self.gpu, &self.engine, &t.light, t.glow_textures.first())?;
            self.contact.forget();
        }
        let from = obj(&[("source", picture.clone())]);
        let to = obj(&[
            ("texture", (&self.engine.panel).into()),
            ("premultipliedAlpha", true.into()),
        ]);
        self.panel_edge = edge;
        self.frame_queue
            .copy_picture(&from, &to, &Array::of2(&w.into(), &h.into()))
            .map_err(|e| message(&e))
    }

    /// Tells the tone pass what to paint over the picture, when that changes.
    fn write_test(&mut self, view: &View, number: u32) {
        let counting = self.counter > 0;
        let glow = match self.making.is_aside() {
            true => came_in(&mut self.glows, self.engine.glows()),
            false => 1.0,
        };
        let row = [
            counting as u32
                | (view.holes.is_some() as u32) << 1
                | (view.names as u32) << 2
                | (view.show_missing as u32) << 3
                | (self.edges as u32) << 4
                | (((1.0 - glow) * 255.0).round() as u32) << 24,
            if counting { number } else { 0 },
            self.counter,
            if counting { 0 } else { self.panel_edge },
        ];
        if row != self.test_row {
            self.pools.write(&self.engine.test, 0, &[row]);
            self.test_row = row;
        }
    }

    fn warm_first(&self) -> u32 {
        self.pools.sizes.indices - WARM_CLUSTERS * 3
    }

    /// Changes which shaders a list uses. Safe during a frame.
    pub fn set_group(&mut self, list: usize, group: Option<Handle>) {
        self.lists[list].group = group;
    }

    pub fn lists(&self) -> usize {
        self.lists.len()
    }

    /// The sun that the shadow picture is drawn for, once it is read. Past a border it takes some pictures until the next one is.
    pub fn sun_read(&self) -> Option<glam::Vec3> {
        self.sun.as_ref().and_then(SunPicture::reads)
    }

    pub fn frame_number(&self) -> u64 {
        self.frame
    }

    /// The looks whose codes the spaces have. Write both between the same two frames.
    pub fn write_looks(&self, looks: &Looks) {
        let holds = looks.lens.is_some() || looks.eye.is_some() || self.follows.is_on();
        looks.pieces(holds).for_each(|(at, numbers)| self.pools.write(&self.engine.looks, at, numbers));
        self.wide.set(looks.wide() > 0.0);
        self.lens.set(looks.lens);
        self.eye.set(looks.eye);
    }

    /// Puts a space's table of final colours into a place, counted from 1. [`Looks`] says
    /// which place a space uses.
    pub fn write_grade(&self, place: u32, table: &[u8]) {
        assert!((1..=GRADES).contains(&place));
        let side = GRADE_SIDE;
        assert_eq!(table.len(), (side * side * side * 4) as usize);
        let z = (place - 1) * side;
        let to = obj(&[
            ("texture", (&self.engine.grades).into()),
            ("origin", Array::of3(&0.into(), &0.into(), &z.into()).into()),
        ]);
        let layout = obj(&[
            ("bytesPerRow", (side * 4).into()),
            ("rowsPerImage", side.into()),
        ]);
        let queue = self.gpu.queue.unchecked_ref::<crate::js::FrameQueue>();
        let table = js_sys::Uint8Array::from(table);
        let write = || queue.write_texture(&to, &table, &layout, &grade_size(1));
        if let Err(e) = self.gpu.names().by("grades", write) {
            self.gpu.errors.borrow_mut().add(message(&e));
        }
    }

    /// Submits the graphics card hasn't finished.
    pub fn in_flight(&self) -> u64 {
        self.reports.in_flight()
    }

    /// How many submits the card has finished.
    pub fn submits_done(&self) -> u64 {
        self.reports.done()
    }

    /// When we heard that a recent submit was finished, on the `performance.now()` clock.
    pub fn done_at(&self, submit: u64) -> f64 {
        self.reports.done_at(submit)
    }

    /// Starts or stops the card's clock, if the device was opened with one.
    pub fn run_clock(&self, on: bool) {
        self.timers.run(on);
    }

    /// Milliseconds from sending that submit to the word that it is done.
    pub fn waited(&self, submit: u64) -> f64 {
        self.done_at(submit) - self.reports.sent_at(submit)
    }

    /// How long the card was busy with a finished submit, in milliseconds, by our own clock. It
    /// includes what other programs did on the card meanwhile, and the browser's messages.
    pub fn busy(&self, submit: u64) -> f64 {
        let before = self.done_at(submit.saturating_sub(1));
        let sent = self.reports.sent_at(submit);
        self.done_at(submit) - sent.max(before)
    }

    /// The oldest finished measurement from the graphics card. Call until it returns none.
    pub fn take_sample(&mut self) -> Option<GpuSample> {
        // Nothing of a lost device can be read any more.
        if self.gpu.lost().is_some() {
            return None;
        }
        self.timers.take(self.pools.painted.get(), self.pools.sizes.trials.lean)
    }

    /// Tells which pages a picture of a moment ago showed, if that has just come back: `stream::Brain::showed`.
    pub fn take_shown(&self, tell: impl FnOnce(&[u32])) {
        if let Some(shown) = self.shown.as_ref().filter(|_| self.gpu.lost().is_none()) {
            shown.take(self.frame, tell);
        }
    }

    /// Screen targets, in bytes. The pools' size is in `PoolSizes::bytes`.
    pub fn target_bytes(&self) -> u64 {
        let light = if self.gpu.light_format == "rg11b10ufloat" {
            4
        } else {
            8
        };
        // What the main pass keeps between its two halves, and for whoever reads the depth after it.
        let per = |there: bool, bytes: u64| there as u64 * bytes * self.gpu.setup.samples as u64;
        let kept = per(self.targets.second.is_some(), light) + per(self.targets.deep.is_some(), 4);
        let screen = self.targets.width as u64 * self.targets.height as u64;
        let shafts = self.shafts.pictures().into_iter().flat_map(|p| &p.textures);
        let beams = self.beams.pictures().map(|p| &p.marched);
        let glow = self.targets.glow_textures.iter().chain(shafts).chain(beams);
        let glow: u64 = glow.map(|t| t.width() as u64 * t.height() as u64 * 4).sum();
        screen * (light + 4 + kept) + glow
    }

    /// The step that says how high the water around them is drawn, once that water has its shader.
    fn heave_of(&self, n: &HeroPainter) -> Option<(GpuComputePipeline, Ref<'_, GpuBindGroup>)> {
        let group = self.lists.get(n.waves()?)?.group?;
        let (content, _) = self.pipelines.ready(group)?;
        Some((self.heaves.find(content)?, self.heaves.world.now()))
    }

    /// Has that step made for whoever needs it, while nothing else is being made.
    fn ask_for_waves(&mut self) {
        if !self.pipelines.rests() {
            return;
        }
        let float = self.heroes.iter().flatten();
        let float = float.chain(self.others.iter().chain(&self.steeds).flatten());
        for list in float.filter_map(HeroPainter::waves) {
            let group = self.lists.get(list).and_then(|l| l.group);
            if let Some((content, code)) = group.and_then(|g| self.pipelines.ready(g)) {
                self.heaves.ask(content, code);
            }
        }
    }

    /// What everybody with bones needs before the picture: all copies, all of the computing, all shadows.
    fn prepare_people(&self, encoder: &web_sys::GpuCommandEncoder) {
        let people = || (self.heroes.iter().flatten()).chain(self.others.iter().flatten());
        let near = || {
            let mounts = self.mount.iter().chain(self.steeds.iter().flatten());
            people().chain(mounts)
        };
        let crowds = || self.crowds.iter().chain(&self.herds).flatten();
        near().for_each(|n| n.begin(encoder));
        let bodies = self.bodies.as_ref().filter(|f| !f.scene.is_empty() && self.skip & part::BODIES == 0);
        if near().any(HeroPainter::is_there)
            || crowds().any(CrowdPainter::is_there)
            || bodies.is_some()
        {
            let pass = encoder.begin_compute_pass();
            // One's own mount goes by who sits on it. Everybody else is asked for their water: `HeroPainter::water`.
            let still = self.mount.iter();
            still.for_each(|n| n.find(&pass, &self.pools, None));
            let float = self.heroes.iter().flatten();
            let others = self.others.iter().chain(&self.steeds).flatten();
            float.chain(others).for_each(|n| {
                n.find(&pass, &self.pools, self.heave_of(n));
            });
            crowds().for_each(|c| c.prepare(&pass, &self.pools));
            if let Some(f) = bodies {
                let shadows = self.bodies_sun();
                (0..self.bodies_times()).for_each(|_| f.prepare(&pass, &self.pools, shadows));
            }
            pass.end();
        }
        if let Some(f) = bodies.filter(|_| self.bodies_sun()) {
            (0..self.bodies_times()).for_each(|_| f.lay(encoder, &self.pools));
        }
        people().for_each(|p| p.lay(encoder, &self.pools, []));
        if let Some(mount) = &self.mount {
            let riders = self.heroes.iter().flatten().filter(|_| self.ridden);
            mount.lay(encoder, &self.pools, riders);
        }
        for kind in &self.steeds {
            for (place, mount) in kind.iter().enumerate() {
                let riders = self.others.iter().filter_map(|seat| seat.get(place));
                mount.lay(encoder, &self.pools, riders);
            }
        }
    }

    /// Draws one frame. `number` counts the frames sent, for `show_counter`. `next`: from where the world is drawn if that is
    /// for the pictures after this one, see `apart`.
    pub fn draw(&mut self, view: &View, next: &View, number: u32) -> FrameReport {
        self.frame += 1;
        let frame = self.frame;
        let work = self.pipelines.update(frame, self.reports.done());
        let mut report = FrameReport {
            work,
            in_flight: self.in_flight(),
            ..Default::default()
        };
        if !self.has_room() {
            report.work.started = self.pipelines.start(frame);
            return report;
        }
        if self.keeps_picture || !self.can_draw() {
            // Whoever waits for the card to be done with a frame hears of this one too.
            let encoder = self.gpu.device.create_command_encoder();
            let submit = self.reports.done() + self.reports.in_flight() + 1;
            report.warmed = self.draw_warm(&encoder, frame, submit);
            self.send(&encoder, &mut report);
            report.drawn = false;
            report.work.started = self.pipelines.start(frame);
            return report;
        }
        self.pools.grow_on(&self.gpu);
        self.pools.grow_tiles_on(&self.gpu);
        let skip = self.skip;
        let with = |part: u32| skip & part == 0;
        let [people, glow] = [with(part::PEOPLE), with(part::GLOW)];
        // Safari begins the next picture when the card is done with this one, and only what the picture is sent with counts:
        // on an iPhone 13 a world sent after it left 60 pictures a second where one sent with it left 48.
        let apart = self.is_apart(view);
        let ahead = apart && self.may_move(view.cell, view.pos, view.rotation) && self.last.is_some_and(|l| l.fov_y > view.fov_y * 0.99);
        if ahead {
            let row = self.row(view);
            self.pools.write(&self.pools.frame, 0, &[row]);
            self.write_test(view, number);
            let encoder = self.gpu.device.create_command_encoder();
            self.show(&encoder, view, people);
            self.send(&encoder, &mut report);
        }
        let view = if ahead { next } else { view };
        let mut row = self.row(view);
        let hiding = view.hiding && self.entries > 0 && with(part::HIDING) && self.cover.is_there() && self.engine.asks_what_hides();
        row.soft[3] = hiding as u32 as f32;
        let sun = self.sun_due(view, &mut row, frame);
        let sunned = sun.is_some();
        let two = hiding && view.two_passes && self.repeat <= 1 && self.has_two_passes();
        let reads = view.contact > 0.0 || glow && (view.shafts.is_some() || view.beams.is_some());
        let two = self.keep_second(two, reads, frame);
        self.drew_in = 1 + two as u32;
        if two {
            self.worlds += !self.keep_names as u32;
            row.mist_from[3] = (self.worlds & 1) as i32;
        }
        self.pools.write(&self.pools.frame, 0, &[row]);
        self.write_test(view, number);
        let contact = self.has_contact(view);
        let shafts = glow && self.has_shafts(view);
        let beams = glow && self.has_beams(view, &row);
        self.keep_depth(contact || shafts || beams);

        let encoder = self.gpu.device.create_command_encoder();
        if let Some(sun) = sun {
            self.draw_sun(&encoder, &sun, &row);
        }
        let groups = view.trunks.filter(|_| hiding && !two).and_then(|least| self.trunks_due(least));
        for _ in 1..self.repeat {
            self.cut(&encoder, hiding, false, self.trunks.as_ref().zip(groups.as_deref()));
            self.draw_sky_picture(&encoder, view, frame);
            self.draw_world(&encoder, view, frame, apart, Part::Whole, &mut FrameReport::default());
        }
        if two {
            self.draw_first(&encoder, view, frame, apart);
        } else {
            self.cut(&encoder, hiding, false, self.trunks.as_ref().zip(groups.as_deref()));
        }
        if let Some(shown) = &self.shown {
            shown.record(&encoder, frame);
        }
        if people && !apart {
            self.ask_for_waves();
            self.prepare_people(&encoder);
        }
        self.draw_sky_picture(&encoder, view, frame);
        let part = if two && self.gpu.setup.once == 0 { Part::Second } else { Part::Whole };
        self.draw_world(&encoder, view, frame, apart, part, &mut report);
        if glow {
            self.draw_glow(&encoder, shafts, beams);
        }
        self.measure(&encoder, view.settle, false);
        self.last = apart.then_some(*view);
        if !apart {
            self.draw_tone(&encoder, &self.targets.tone_bind, contact);
        } else if !ahead {
            self.show(&encoder, view, people);
        }
        self.measure(&encoder, false, true);
        // With the picture on its way already, this is done when the next one is.
        let submit = self.reports.done() + self.reports.in_flight() + 1;
        report.warmed = self.draw_warm(&encoder, frame, submit);

        self.timers.renew(&self.gpu);
        let gpu = &self.gpu;
        let one = self.heroes.iter_mut().flatten().chain(&mut self.mount);
        let many = self.others.iter_mut().chain(&mut self.steeds).flatten();
        one.chain(many).for_each(|p| p.renew(gpu));
        if frame.is_multiple_of(self.reads.max(1)) {
            self.timers.record(
                &encoder,
                &self.pools.args,
                hiding.then_some(match &self.trunks {
                    Some(t) if groups.is_some() => (&t.args, ASKED),
                    _ => (&self.cover.args, 4),
                }),
                two.then_some((&self.pools.lists, (LIST_WORDS + 3 * NAME_WORDS) * 4)),
                frame,
                Ran { warm: report.warmed, bloom: !self.targets.glow.is_empty(), sun: sunned },
            );
        }
        if ahead {
            self.submit_list.set(0, encoder.finish().into());
            self.frame_queue.submit_array(&self.submit_list);
        } else {
            self.send(&encoder, &mut report);
        }
        self.timers.submitted();
        self.shown.iter().for_each(Shown::submitted);
        report.work.started = self.pipelines.start(frame);
        report
    }

    /// Sends by itself what was written since the last submit. Safari would copy it on the card only with the next one, which
    /// is a picture, and that would wait for it.
    pub fn send_written(&mut self) {
        let encoder = self.gpu.device.create_command_encoder();
        self.submit_list.set(0, encoder.finish().into());
        self.frame_queue.submit_array(&self.submit_list);
    }

    /// Is the world drawn by itself, and everybody in it only into the picture that is shown?
    fn is_apart(&self, view: &View) -> bool {
        self.apart && self.part >= 1.0 && !view.names && self.engine.warp.as_ref().is_some_and(Later::is_there)
    }

    /// The world's last picture, moved to where the camera is now, with everybody in it: what is shown.
    fn show(&mut self, encoder: &web_sys::GpuCommandEncoder, view: &View, people: bool) {
        if people {
            self.ask_for_waves();
            self.prepare_people(encoder);
        }
        let (Some(last), Some(to)) = (self.last, &self.targets.warp) else { return };
        let warp = self.engine.warp.as_ref().and_then(Later::get::<GpuRenderPipeline>);
        let Some(warp) = warp else { return };
        let [width, height] = [self.targets.width, self.targets.height];
        self.pools.write(&self.engine.moves, 0, &[view.moves_from(&last, width, height)]);
        let Ok(pass) = encoder.begin_render_pass(to.pass.unchecked_ref()) else { return };
        pass.set_pipeline(warp);
        pass.set_bind_group(0, Some(&to.bind));
        pass.draw(3);
        pass.set_bind_group(0, Some(&*self.pools.world.now()));
        pass.set_index_buffer(&self.pools.indices, GpuIndexFormat::Uint32);
        if people {
            self.draw_people(&pass);
            self.draw_lit_people(&pass);
        }
        if let Some(names) = &self.names {
            names.draw(&pass);
        }
        pass.end();
        self.draw_tone(encoder, &to.tone_bind, false);
    }

    /// What the shaders know of the view, and of the picture that they paint.
    fn row(&mut self, view: &View) -> FrameRow {
        let mut row = view.row(self.targets.width, self.targets.height);
        let [w, h] = self.picture().map(|n| n as f32);
        row.screen = [w, h, 1.0 / w, 1.0 / h];
        let is_mist = view.mist.is_some();
        let may_show_sky = if self.gpu.setup.low {
            row.gives_sky(&view.skies)
        } else {
            view.may_show_sky()
        };
        let there = self.make_sky_picture(is_mist || may_show_sky || self.engine.small_sky.is_some());
        row.mist_from[2] = (is_mist && there) as i32;
        if may_show_sky && !there {
            // Low graphics can do without the sky, not without the haze.
            if self.gpu.setup.low {
                for at in &mut row.haze_at {
                    at[3] = 0.0;
                }
            } else {
                row.up[3] = 0.0;
            }
        }
        let scaled = [
            w,
            h,
            w / self.targets.width as f32,
            h / self.targets.height as f32,
        ];
        if scaled != self.scaled {
            let after = (LOOKS + SKIES) as u32;
            self.pools.write(&self.engine.looks, after, &[scaled]);
            self.scaled = scaled;
        }
        row.counts = [self.frame as u32, self.entries, self.first_copy, self.jobs.len() as u32];
        if self.making.is_aside() {
            let has_plants = self.engine.cut[GROW].is_there();
            row.cut[1] *= came_in(&mut self.grows, has_plants);
        }
        row
    }

    fn send(&mut self, encoder: &web_sys::GpuCommandEncoder, report: &mut FrameReport) {
        self.submit_list.set(0, encoder.finish().into());
        self.frame_queue.submit_array(&self.submit_list);
        report.submitted = now_ms();
        let (submit, place) = self.reports.send(report.submitted);
        report.submit = submit;
        let done = self.frame_queue.work_done();
        done.tell(&self.on_done[place], &self.on_done[place]);
        report.drawn = true;
    }

    /// Is the last picture there, and the camera still so near to where it was that it can be moved?
    pub fn may_move(&self, cell: [i32; 2], pos: glam::Vec3, turn: glam::Quat) -> bool {
        self.engine.warp.as_ref().is_some_and(Later::is_there)
            && self.part >= 1.0
            && self.last.is_some_and(|old| {
                let away = [0, 1].map(|k| (cell[k] - old.cell[k]) as f32 * CELL_METRES);
                let step = glam::Vec3::new(away[0], 0.0, away[1]) + pos - old.pos;
                step.length() < 6.0 && (turn * glam::Vec3::NEG_Z).dot(old.rotation * glam::Vec3::NEG_Z) > 0.97
            })
    }

    /// A picture without a new world: the last one, moved to where the camera is now, with everybody drawn anew. What else moves
    /// by itself stands still in it. `None` if there is no world that fits: then it takes a new one.
    pub fn draw_between(&mut self, view: &View) -> Option<FrameReport> {
        if self.keeps_picture || !self.has_room() || !self.is_apart(view) || self.last?.fov_y < view.fov_y * 0.99 {
            return None;
        }
        self.frame += 1;
        let work = self.pipelines.update(self.frame, self.reports.done());
        let mut report = FrameReport { work, in_flight: self.in_flight(), ..Default::default() };
        let row = self.row(view);
        self.pools.write(&self.pools.frame, 0, &[row]);
        let encoder = self.gpu.device.create_command_encoder();
        self.show(&encoder, view, self.skip & part::PEOPLE == 0);
        self.send(&encoder, &mut report);
        report.work.started = self.pipelines.start(self.frame);
        Some(report)
    }

    /// Whether all is made that two passes are drawn with. What they keep is made by the first world that is drawn so.
    pub fn has_two_passes(&self) -> bool {
        let culls = self.engine.culls.as_ref().is_some_and(|c| c.iter().all(Later::is_there));
        culls && self.cover.sees_whole()
    }

    /// Makes what is kept between two passes, and the depth alone for a picture with something that `reads` it. Both are given
    /// back once no world has needed them for a while. Whether this one can be drawn in two.
    fn keep_second(&mut self, two: bool, reads: bool, frame: u64) -> bool {
        let t = &mut self.targets;
        // Painted once, two passes need nothing kept.
        let once = two && self.gpu.setup.once > 0;
        let two = two && !once;
        let needs = two || reads && self.gpu.setup.two_passes();
        if needs && t.deep.is_none() {
            t.deep = Deep::new(&self.gpu, &t.light).ok();
            if let Some(deep) = &t.deep {
                draws_depth_into(&t.main_pass, &deep.depth);
            }
        }
        if let Some(deep) = t.deep.as_mut().filter(|_| needs) {
            deep.used = frame;
        }
        if let Some(deep) = t.deep.as_ref().filter(|_| two && t.second.is_none()) {
            t.second = Second::new(&self.gpu, &self.engine, &self.timers, &self.cover, &t.light, &deep.depth).unwrap_or(None);
            if let Some(second) = &t.second {
                stores_depth(&second.pass, t.keeps.get());
            }
        }
        if let Some(second) = t.second.as_mut().filter(|_| two) {
            second.used = frame;
        }
        // It reads the depth, and is never used later than that: so it goes first.
        if let Some(old) = t.second.take_if(|s| frame > s.used + SECOND_STAYS) {
            old.destroy(&self.timers);
        }
        if let Some(old) = t.deep.take_if(|d| frame > d.used + SECOND_STAYS) {
            // Nobody has asked for it all that time, so the main pass doesn't store it either.
            stores_depth(&t.main_pass, false);
            t.keeps.set(false);
            if let Some(own) = t.passing.last() {
                draws_depth_into(&t.main_pass, own);
            }
            old.depth.destroy();
            // They read the old one.
            if let Some(pictures) = self.beams.forget() {
                pictures.destroy();
            }
            if let Some(pictures) = self.shafts.forget() {
                pictures.destroy();
            }
            self.contact.forget();
        }
        once || two && self.targets.second.is_some()
    }

    /// The world's first pass, what it hides, and the lists of the second: see passes.wgsl.
    fn draw_first(&mut self, encoder: &web_sys::GpuCommandEncoder, view: &View, frame: u64, apart: bool) {
        // The tables of this world and of the first pass are empty.
        for (table, counts) in [(self.worlds & 1, 0), (2, 2)] {
            let at = (LIST_WORDS + table * NAME_WORDS) * 4;
            encoder.clear_buffer_with_u32_and_u32(&self.pools.lists, at, (NAME_WORDS + counts) * 4);
        }
        self.cut_part(encoder, true, false, None, Part::First);
        if self.gpu.setup.once > 0 {
            self.draw_depth(encoder);
            return self.cut_part(encoder, true, false, None, Part::Second);
        }
        self.draw_world(encoder, view, frame, apart, Part::First, &mut FrameReport::default());
        if let Some(second) = &self.targets.second {
            second.grid.make(encoder);
        }
        self.cut_part(encoder, true, false, None, Part::Second);
    }

    /// Only the depth of what showed in the last world, solid and large, into the small picture of what hides. Each thing is drawn by
    /// a shader that puts it where the picture itself does: what moves by its own, all else by the engine's.
    fn draw_depth(&mut self, encoder: &web_sys::GpuCommandEncoder) {
        let mut draws = Vec::new();
        if let Some(trunks) = self.trunks.as_mut() {
            let layout = &self.engine.pipeline_layout;
            trunks.ready(&self.gpu, layout);
            for (i, l) in self.lists.iter().enumerate().filter(|(_, l)| !l.idle && l.variant.alpha == Alpha::Solid) {
                let own = l.group.and_then(|g| Some((g, self.pipelines.code(g)?)));
                match own {
                    Some((g, (name, code))) if trunks.moves(name, code) => {
                        // While the painted look stands in for it, it may stand elsewhere.
                        if self.pipelines.state(g) == State::Ready {
                            trunks.shapes.want(&self.gpu, layout, name, || code.clone());
                            draws.push((i, name));
                        }
                    }
                    _ => draws.push((i, SOLID)),
                }
            }
        }
        let shapes = self.trunks.as_ref().map(|t| &t.shapes);
        self.cover.add(encoder, &self.targets.cover, self.picture(), |pass| {
            pass.set_bind_group(0, Some(&*self.pools.world_plain.now()));
            pass.set_index_buffer(&self.pools.indices, GpuIndexFormat::Uint32);
            let mut worn = 0;
            for (i, name) in draws {
                let Some(shape) = shapes.and_then(|s| s.get(name)) else { continue };
                Self::wear(&self.pools, pass, self.lists[i].of, &mut worn, true);
                pass.set_pipeline(shape);
                pass.draw_indexed_indirect_with_u32(&self.pools.args, (i * ARGS) as u32);
            }
        });
    }

    /// From pages to draws, all on the graphics card. `wgsl::cut_steps` lists the steps.
    /// `sun`: for the shadow picture, without the fields of plants. It has only depth, so its lists need no order, and
    /// there is no second round for what found no room. Each step costs the card a pause, however little it does.
    /// `trunks`: what copies of models hide counts too, see `trunks.rs`. With it the group of each slot from 1 on.
    fn cut(&self, encoder: &web_sys::GpuCommandEncoder, hiding: bool, sun: bool, trunks: Option<(&Trunks, &[u64])>) {
        self.cut_part(encoder, hiding, sun, trunks, Part::Whole);
    }

    /// The first pass places the clusters and lists some of them, the second lists the rest of those.
    fn cut_part(&self, encoder: &web_sys::GpuCommandEncoder, hiding: bool, sun: bool, trunks: Option<(&Trunks, &[u64])>, part: Part) {
        let steps = &self.pools.steps;
        let first = [&steps.spots, &steps.chores, &steps.clusters];
        let first = first.into_iter().filter(|_| part != Part::Second);
        for (i, to) in first.enumerate() {
            let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(
                &steps.fresh,
                i as u32 * STEP_BYTES,
                to,
                0,
                STEP_BYTES,
            );
        }
        // The second pass goes on counting what is seen where the first one ended, for people look for the ground in both.
        let once = self.gpu.setup.once > 0;
        let kept = if part == Part::Second && !once { SEEN_AT..SEEN_AT + 1 } else { 0..0 };
        for words in [0..kept.start, kept.end..LIST_WORDS].into_iter().filter(|w| !w.is_empty()) {
            encoder.clear_buffer_with_u32_and_u32(&self.pools.lists, words.start * 4, (words.end - words.start) * 4);
        }
        if !sun {
            encoder.clear_buffer_with_u32_and_u32(&self.pools.order, 0, ORDER_CLEARED * 4);
        }
        let mut timed = &self.cull_pass;
        if hiding && part != Part::Second {
            self.cover
                .draw(encoder, &self.targets.cover, self.picture(), self.entries);
            timed = &self.cull_last;
        }
        let mut pass = if sun {
            encoder.begin_compute_pass_with_descriptor(self.sun_cut.unchecked_ref())
        } else if trunks.is_some() || part == Part::Second {
            encoder.begin_compute_pass()
        } else {
            encoder.begin_compute_pass_with_descriptor(timed.unchecked_ref())
        };
        pass.set_bind_group(1, Some(&self.targets.cover.seen));
        // The first five again, for the frame in which not everything fitted: `crowd` says so.
        const ORDER: [(usize, bool); 16] = [
            (0, false),
            (1, false),
            (2, false),
            (3, false),
            (4, false),
            (5, false),
            (0, true),
            (1, true),
            (2, true),
            (3, true),
            (4, true),
            (6, false),
            (7, false),
            (8, false),
            (9, false),
            (10, false),
        ];
        for (step, again) in ORDER {
            let placed = self.entries == 0 && (step < 3 || step == 5 || again);
            let unasked = sun && (again || matches!(step, 3 | 5 | 7 | 8 | 9));
            // Whether all found room only the second pass can tell. It lists again if not.
            let elsewhere = match part {
                Part::Whole => false,
                Part::First => again || step == 5,
                Part::Second => !again && step < 4,
            };
            if elsewhere || placed || unasked || step == 3 && self.jobs.is_empty() {
                continue; // the clusters are already placed, or nothing grows here
            }
            if let (Some((trunks, groups)), 4, false) = (trunks, step, again) {
                pass.end();
                let names = std::iter::once(&SOLID).chain(groups).enumerate();
                let shapes: Vec<_> = names.filter_map(|(slot, &g)| Some((slot, trunks.shapes.get(g)?))).collect();
                let screen = &self.targets.cover;
                trunks.draw(encoder, &self.pools, screen, self.picture(), &shapes, || self.cover.pyramid(encoder, screen));
                pass = encoder.begin_compute_pass_with_descriptor(self.cull_last.unchecked_ref());
                pass.set_bind_group(1, Some(&screen.seen));
            }
            // Only the one that lets plants grow may be missing. For others that are on their way there are the first pictures' own.
            let own = match (part, &self.engine.culls) {
                (Part::First, Some(two)) if step == 4 => &two[0],
                (Part::Second, Some(two)) if step == 4 => &two[1],
                _ => &self.engine.cut[step],
            };
            let Some(pipeline) = own.get().or_else(|| self.engine.first_cut[step].get()) else { continue };
            pass.set_pipeline(pipeline);
            pass.set_bind_group(0, Some(&*self.pools.cut[step].1.now()));
            if let (Part::Second, Some(second)) = (part, &self.targets.second) {
                let by = if step == 4 { &second.grid.seen } else { &self.targets.cover.seen };
                pass.set_bind_group(1, Some(by));
            }
            match step {
                0 if again => pass.dispatch_workgroups_indirect_with_u32(&steps.again, 0),
                3 if again => pass.dispatch_workgroups_indirect_with_u32(&steps.again, 16),
                0 => pass.dispatch_workgroups(self.entries.div_ceil(64)),
                1 => pass.dispatch_workgroups_indirect_with_u32(&steps.spots, 0),
                2 => pass.dispatch_workgroups_indirect_with_u32(&steps.chores, 0),
                3 => pass.dispatch_workgroups(self.jobs.len() as u32),
                4 => pass.dispatch_workgroups_indirect_with_u32(&steps.clusters, 0),
                5 | 6 | 9 => pass.dispatch_workgroups(1),
                7 => pass.dispatch_workgroups(SHEETS / 64),
                8 => pass.dispatch_workgroups_indirect_with_u32(&steps.fill, 16),
                _ => pass.dispatch_workgroups_indirect_with_u32(&steps.fill, 0),
            }
        }
        pass.end();
    }

    /// Tells the card which lists may hide things in this frame: those whose own shader draws them, in the picture and in
    /// the depth picture alike. The names of their groups, in the order of the slots from 1 on.
    fn trunks_due(&mut self, least: f32) -> Option<Vec<u64>> {
        let trunks = self.trunks.as_mut()?;
        let layout = &self.engine.pipeline_layout;
        let there = trunks.ready(&self.gpu, layout);
        let (mut names, mut slots) = (Vec::new(), Vec::new());
        for (i, l) in self.lists.iter().enumerate() {
            if l.idle || l.variant != Variant::SOLID {
                continue;
            }
            let ready = l.group.filter(|&g| self.pipelines.state(g) == State::Ready);
            let Some((name, code)) = ready.and_then(|g| self.pipelines.code(g)) else { continue };
            if !trunks.moves(name, code) {
                continue;
            }
            trunks.shapes.want(&self.gpu, layout, name, || code.clone());
            if trunks.shapes.get(name).is_none() || names.len() + 1 == SLOTS && !names.contains(&name) {
                continue;
            }
            let at = names.iter().position(|&n| n == name).unwrap_or_else(|| {
                names.push(name);
                names.len() - 1
            });
            slots.push((i, at + 1));
        }
        trunks.tell(&self.pools, least, &slots);
        there.then_some(names)
    }

    /// Is it time for another shadow picture? Then this is the record it is drawn with. The eye's own gets told
    /// where the picture lies.
    fn sun_due(&mut self, view: &View, row: &mut FrameRow, frame: u64) -> Option<FrameRow> {
        let to_sun = view.sun.filter(|_| self.entries > 0 && !self.gpu.setup.sunless);
        if let Some(old) = self.sun.take_if(|s| to_sun.is_none() || s.edge != view.sun_edge) {
            self.timers.forget(&[Pass::Sun]);
            self.pools.show_sun(None);
            old.destroy();
            // They read the old one.
            if let Some(pictures) = self.beams.forget() {
                pictures.destroy();
            }
        }
        let to_sun = to_sun?;
        if self.sun.is_none() {
            let new = SunPicture::new(&self.gpu, view.sun_edge).ok()?;
            self.timers.time(&self.sun_cut, Pass::Sun, true, false);
            self.timers.time(&new.pass, Pass::Sun, false, true);
            self.pools.show_sun(Some(new.view.clone()));
            self.sun = Some(new);
        }
        let sun = self.sun.as_mut()?;
        let layout = &self.engine.pipeline_layout;
        sun.shapes.look();
        for name in [SOLID, HOLES] {
            sun.shapes.want(&self.gpu, layout, name, || sun_picture::code(name));
        }
        for l in self.lists.iter().filter(|l| l.variant.alpha == Alpha::Mask && !l.idle) {
            // After its own shader, which the picture needs more.
            let ready = l.group.filter(|&g| self.pipelines.state(g) == State::Ready);
            if let Some((name, code)) = ready.and_then(|g| self.pipelines.code(g)) {
                sun.shapes.want(&self.gpu, layout, name, || code.clone());
            }
        }
        let due = sun.due(view, to_sun, row, frame, self.pools.changes(), view.sun_always);
        sun.lie(view, row);
        row.blend[3] = sun.reach();
        due
    }

    /// Draws the shadow picture. The steps and the shaders read the frame's record, so it changes in between.
    fn draw_sun(&self, encoder: &web_sys::GpuCommandEncoder, row: &FrameRow, eye: &FrameRow) {
        let Some(sun) = &self.sun else { return };
        let show = |from: &GpuBuffer| {
            let bytes = size_of::<FrameRow>() as u32;
            let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(from, 0, &self.pools.frame, 0, bytes);
        };
        self.pools.write(&sun.rows[0], 0, &[*row]);
        self.pools.write(&sun.rows[1], 0, &[*eye]);
        show(&sun.rows[0]);
        self.cut(encoder, false, true, None);
        if let Ok(pass) = encoder.begin_render_pass(sun.pass.unchecked_ref()) {
            pass.set_bind_group(0, Some(&*self.pools.world_plain.now()));
            pass.set_index_buffer(&self.pools.indices, GpuIndexFormat::Uint32);
            let mut worn = 0;
            for (i, l) in self.lists.iter().enumerate().filter(|(_, l)| !l.idle) {
                let shape = match l.variant.alpha {
                    Alpha::Solid => sun.shapes.get(SOLID),
                    Alpha::Mask => match l.group.filter(|&g| self.pipelines.state(g) != State::Dropped) {
                        Some(g) => self.pipelines.code(g).and_then(|(name, _)| sun.shapes.get(name)),
                        None => sun.shapes.get(HOLES),
                    },
                    Alpha::Blend | Alpha::Add => None,
                };
                if let Some(shape) = shape {
                    Self::wear(&self.pools, &pass, l.of, &mut worn, true);
                    pass.set_pipeline(shape);
                    pass.draw_indexed_indirect_with_u32(&self.pools.args, (i * ARGS) as u32);
                }
            }
            pass.end();
        }
        show(&sun.rows[1]);
    }

    /// The shaders of the skies in view, those that are ready.
    fn skies_now(
        &mut self,
        view: &View,
        frame: u64,
        missing: &mut u32,
    ) -> [Option<GpuRenderPipeline>; SKIES] {
        let mut skies = [const { None }; SKIES];
        for ((to, &own), s) in skies.iter_mut().zip(&self.skies).zip(&view.skies) {
            if s.share <= 0.0 {
                break;
            }
            let ready = own.and_then(|h| self.pipelines.draw_with(h, frame));
            *missing += (own.is_some() && ready.is_none()) as u32;
            *to = ready.cloned();
        }
        skies
    }

    /// Before something of this kind of zone is drawn: the group with that zone's own picture of numbers. `worn`: the one that is set
    /// now, 0 for the world's. Only where two zones that have such a picture are near is there anything to do.
    fn wear(pools: &Pools, pass: &web_sys::GpuRenderPassEncoder, of: u32, worn: &mut usize, plain: bool) {
        if let Some(group) = pools.group_of(of).filter(|g| g != worn) {
            pass.set_bind_group(0, Some(&*pools.world_with(group, plain).now()));
            *worn = group;
        }
    }

    /// The world's own group again, for people and all else that belongs to no zone.
    fn wear_the_worlds(&self, pass: &web_sys::GpuRenderPassEncoder, worn: &mut usize) {
        if std::mem::take(worn) != 0 {
            pass.set_bind_group(0, Some(&*self.pools.world.now()));
        }
    }

    /// The world's one sky, and over it what zones have of their own there. Each covers so much of those before it that in the end
    /// all have their share: `cover_of`.
    fn lay_skies(
        &self,
        pass: &web_sys::GpuRenderPassEncoder,
        skies: &[Option<GpuRenderPipeline>; SKIES],
        view: &View,
        plain: bool,
    ) {
        let engine = &self.engine;
        let Some(world) = engine.sky.get() else { return };
        let mut worn = 0;
        let _ = pass.set_blend_constant_with_gpu_color_dict(&engine.whole);
        pass.set_pipeline(world);
        pass.draw(3);
        for (i, k) in crate::rows::cover_of(view).into_iter().enumerate() {
            let Some(sky) = skies[i].as_ref().filter(|_| k != 0.0) else { continue };
            let k = f64::from(k.abs());
            let _ = pass.set_blend_constant_with_gpu_color_dict(&GpuColorDict::new(k, k, k, k));
            Self::wear(&self.pools, pass, self.skies_of[i], &mut worn, plain);
            pass.set_pipeline(sky);
            pass.draw_with_instance_count_and_first_vertex_and_first_instance(3, 1, 0, i as u32);
        }
        if worn != 0 {
            pass.set_bind_group(0, Some(&*self.pools.world_with(0, plain).now()));
        }
    }

    /// While there is mist, whatever waits in it has the colours of the sky behind it, from a picture of its own.
    /// With `Setup::sky_smaller` that picture is the sky, else it is gone without mist. Is it there?
    fn make_sky_picture(&mut self, wanted: bool) -> bool {
        if !wanted {
            self.drop_sky_picture();
        } else if self.targets.sky.is_none() {
            let smaller = match self.gpu.setup.sky_smaller {
                0 | 1 => SKY_SMALLER,
                n => n,
            };
            let size = [self.targets.width, self.targets.height].map(|n| n.div_ceil(smaller));
            let Ok(new) = SkyPicture::new(&self.gpu, size) else { return false };
            let Ok(seen) = new.light.create_view() else { return false };
            self.pools.show_sky(Some(seen.into()));
            self.targets.sky = Some(new);
        }
        wanted
    }

    fn drop_sky_picture(&mut self) {
        if let Some(old) = self.targets.sky.take() {
            self.pools.show_sky(None);
            old.destroy();
        }
    }

    fn draw_sky_picture(
        &mut self,
        encoder: &web_sys::GpuCommandEncoder,
        view: &View,
        frame: u64,
    ) {
        if self.targets.sky.is_none() || self.skip & part::SKY_PICTURE != 0 {
            return;
        }
        let skies = self.skies_now(view, frame, &mut 0);
        let Some(sky) = &self.targets.sky else { return };
        let Ok(pass) = encoder.begin_render_pass(sky.pass.unchecked_ref()) else {
            return;
        };
        pass.set_bind_group(0, Some(&*self.pools.world_plain.now()));
        self.lay_skies(&pass, &skies, view, true);
        pass.end();
    }

    fn draw_world(
        &mut self,
        encoder: &web_sys::GpuCommandEncoder,
        view: &View,
        frame: u64,
        apart: bool,
        part: Part,
        report: &mut FrameReport,
    ) {
        let pass = match &self.targets.second {
            Some(second) if part == Part::Second => &second.pass,
            Some(second) if part == Part::First => &second.first,
            _ => &self.targets.main_pass,
        };
        let Ok(main) = encoder.begin_render_pass(pass.unchecked_ref()) else {
            return;
        };
        main.set_bind_group(0, Some(&*self.pools.world.now()));
        let [w, h] = self.picture().map(|n| n as f32);
        main.set_viewport(0.0, 0.0, w, h, 0.0, 1.0);
        main.set_index_buffer(&self.pools.indices, GpuIndexFormat::Uint32);
        let skies = self.skies_now(view, frame, &mut report.baked_lists);
        let with = |part: u32| self.skip & part == 0;
        // A picture of names has numbers for colours, so nobody is in it.
        let people = !view.names && !apart && with(part::PEOPLE);
        let draw_skies = |all: &Self| {
            // After everything solid.
            if people {
                all.draw_people(&main);
            }
            match all.engine.small_sky.as_ref().and_then(Later::get).filter(|_| with(part::SKY)).filter(|_| all.targets.sky.is_some()) {
                Some(small) => {
                    let _ = main.set_blend_constant_with_gpu_color_dict(&all.engine.whole);
                    main.set_pipeline(small);
                    main.draw(3);
                }
                None if with(part::SKY) => all.lay_skies(&main, &skies, view, false),
                None => {}
            }
            if people {
                all.draw_lit_people(&main);
            }
        };
        let (mut sky_done, mut worn) = (false, 0);
        let free = 0..self.lists.len().min(self.in_order_from);
        for i in free.chain(self.order.iter().map(|&i| i as usize)) {
            let l = &self.lists[i];
            let through = matches!(l.variant.alpha, Alpha::Blend | Alpha::Add);
            if through && part == Part::First {
                continue;
            }
            if through && !sky_done {
                self.wear_the_worlds(&main, &mut worn);
                draw_skies(self);
                sky_done = true;
            }
            if l.idle {
                continue;
            }
            let comes = |g| self.pipelines.state(g) != State::Dropped;
            let coming = l.group.is_some_and(comes);
            let ready = match l.group {
                Some(g) => self.pipelines.draw_with(g, frame),
                None => None,
            };
            let ready = ready.filter(|_| l.variant.alpha != Alpha::Mask || with(part::CUT_OUT));
            report.baked_lists += (l.group.is_some() && ready.is_none()) as u32;
            // The painted look can't cut by a picture, so whole squares would stand there for the leaves.
            // Until the shader that does is ready, there is nothing. Where none will come, they stay.
            if ready.is_none() && coming && l.variant.alpha == Alpha::Mask && !self.engine.cuts {
                continue;
            }
            if !with(if ready.is_some() { part::OWN } else { part::BAKED }) {
                continue;
            }
            let bits = l.variant.bits() as usize;
            let early = self.engine.early.get(bits).and_then(Later::get);
            let baked = self.engine.baked[bits].get().filter(|_| early.is_none() || with(part::SINGLE));
            let road = self.engine.road.as_ref().filter(|_| l.road);
            let road = road.and_then(|r| self.engine.road_aired.as_ref().and_then(Later::get).or(r.get()));
            let Some(pipeline) = ready.or(road).or(baked).or(early) else { continue };
            Self::wear(&self.pools, &main, l.of, &mut worn, false);
            main.set_pipeline(pipeline);
            main.draw_indexed_indirect_with_u32(&self.pools.args, (i * ARGS) as u32);
        }
        self.wear_the_worlds(&main, &mut worn);
        if part == Part::First {
            main.end();
            return;
        }
        if !sky_done {
            draw_skies(self);
        }
        if let Some(names) = self.names.as_ref().filter(|_| !view.names && !apart) {
            names.draw(&main);
        }
        main.end();
    }

    fn near_people(&self) -> impl Iterator<Item = &HeroPainter> {
        let near = self.others.iter().flatten().chain(self.steeds.iter().flatten());
        self.heroes.iter().flatten().chain(near).chain(&self.mount)
    }

    fn far_people(&self) -> impl Iterator<Item = &CrowdPainter> {
        self.crowds.iter().chain(&self.herds).flatten()
    }

    fn bodies_sun(&self) -> bool {
        self.skip & part::BODIES_SUN == 0
    }
    fn bodies_times(&self) -> u32 {
        1 + (self.skip >> part::BODIES_MORE & 15)
    }
    /// Everybody's shadow, and what of them is solid.
    fn draw_people(&self, pass: &web_sys::GpuRenderPassEncoder) {
        let whole = self.skip & part::BODIES_WHOLE == 0;
        self.near_people().for_each(|n| n.draw(pass, &self.pools));
        self.far_people().for_each(|c| c.draw(pass, &self.pools));
        let without = part::BODIES | part::BODIES_DRAWN;
        for f in self.bodies.iter().filter(|_| self.skip & without == 0) {
            let [w, h] = self.picture();
            if self.skip & part::BODIES_FILLED != 0 {
                pass.set_scissor_rect(0, 0, 1, 1);
            }
            f.draw(pass, &self.pools, self.bodies_sun(), whole);
            for i in 1..self.bodies_times() {
                let aside = (i * w / 24) as f32;
                pass.set_viewport(aside, 0.0, w as f32 - aside, h as f32, 0.0, 1.0);
                f.draw(pass, &self.pools, self.bodies_sun(), whole);
                pass.set_viewport(0.0, 0.0, w as f32, h as f32, 0.0, 1.0);
            }
            if self.skip & part::BODIES_FILLED != 0 {
                pass.set_scissor_rect(0, 0, w, h);
            }
        }
    }

    /// What of them one sees through: after the sky, or that would be missing behind it.
    fn draw_lit_people(&self, pass: &web_sys::GpuRenderPassEncoder) {
        self.far_people().for_each(|c| c.draw_light(pass, &self.pools));
        self.near_people().for_each(|n| n.draw_light(pass, &self.pools));
    }

    /// Whether this picture has dark lines where things meet: `View::contact`. Never where the depth of a picture isn't
    /// kept, as on phones: that of all samples would take 47 MB at 2532 x 1170.
    fn has_contact(&mut self, view: &View) -> bool {
        let wanted = view.contact > 0.0 && self.gpu.setup.two_passes() && self.engine.tone.is_there();
        let (gpu, t, e) = (&self.gpu, &self.targets, &self.engine);
        let picture = |step: &contact::Step| {
            let deep = t.deep.as_ref().ok_or("no depth")?;
            step.bind(gpu, &tone_parts(e, &t.light, t.glow_textures.first())?, &deep.depth)
        };
        let share = self.contact.at(wanted, now_ms(), || contact::Step::new(gpu), contact::Step::is_there, picture);
        let Some(step) = self.contact.steps().filter(|_| share > 0.0) else { return false };
        self.pools.write(&step.row, 0, &[view.contact_row(share, self.picture()[1])]);
        true
    }

    /// Whether this picture has shafts of sun: `View::shafts`. What they need is made where the camera first is in a zone that has
    /// them, also with the sun behind it, and nothing waits for it.
    fn has_shafts(&mut self, view: &View) -> bool {
        let wanted = view.shafts.is_some() && !self.targets.glow.is_empty() && self.engine.glows();
        let (gpu, t) = (&self.gpu, &self.targets);
        let by_hiders = self.pools.sizes.trials.lean && !gpu.setup.two_passes();
        let pictures = |steps: &Steps| {
            let depth = t.deep.as_ref().map(|d| &d.depth).or(by_hiders.then(|| t.cover.tells()));
            Pictures::new(gpu, steps, &t.light, depth, &t.glow_textures[0], [t.width, t.height])
        };
        let share = self.shafts.at(wanted, now_ms(), || Steps::new(gpu, by_hiders, cover::into_light(gpu, by_hiders)), Steps::are_there, pictures);
        if share <= 0.0 {
            return false;
        }
        let (Some([mut sun, size]), Some(pictures)) = (view.shafts_row(self.picture()), self.shafts.pictures()) else {
            return false;
        };
        sun[2] *= share;
        self.pools.write(&pictures.row, 0, &[sun, size]);
        true
    }

    /// The same for sunbeams: `View::beams`. `row`: this picture's record, which knows by now where the shadow picture lies. They
    /// need the world's depth, so there are none where that isn't kept.
    fn has_beams(&mut self, view: &View, row: &FrameRow) -> bool {
        let (gpu, t) = (&self.gpu, &self.targets);
        let depth = t.deep.as_ref().map(|d| &d.depth);
        let both = depth.zip(self.sun.as_ref().map(|s| &s.view));
        let wanted = view.beams.is_some() && both.is_some() && !t.glow.is_empty() && self.engine.glows();
        let pictures = |steps: &beams_picture::Steps| {
            let (depth, sun) = both.ok_or("no depth or no shadow picture")?;
            beams_picture::Pictures::new(gpu, steps, depth, sun, &t.glow_textures[0], [t.width, t.height])
        };
        let share = self.beams.at(wanted, now_ms(), || beams_picture::Steps::new(gpu), beams_picture::Steps::are_there, pictures);
        let own = view.beams.and_then(|b| b.row(row, self.picture(), share));
        let Some((own, pictures)) = own.zip(self.beams.pictures()) else { return false };
        self.pools.write(&pictures.row, 0, &[own]);
        true
    }

    /// Storing the depth of all samples costs time, so it is only done while `lay` of shafts.wgsl or beams.wgsl reads it.
    fn keep_depth(&self, on: bool) {
        let t = &self.targets;
        if !self.gpu.setup.two_passes() || t.keeps.replace(on) == on {
            return;
        }
        for pass in [t.deep.as_ref().map(|_| &t.main_pass), t.second.as_ref().map(|s| &s.pass)].into_iter().flatten() {
            stores_depth(pass, on);
        }
    }

    fn draw_glow(&self, encoder: &web_sys::GpuCommandEncoder, shafts: bool, beams: bool) {
        if !self.engine.glows() {
            return;
        }
        let (down, up) = self.targets.glow.split_at((GLOW_SIZES + WIDE_SIZES).min(self.targets.glow.len()));
        let shafts = self.shafts.pictures().filter(|_| shafts).map_or(&[][..], |p| &p.passes[..]);
        let beams = self.beams.pictures().filter(|_| beams).map_or(&[][..], |p| &p.passes[..]);
        for g in down.iter().chain(shafts).chain(beams).chain(up).filter(|g| !g.wide || self.wide.get()) {
            let Ok(pass) = encoder.begin_render_pass(g.pass.unchecked_ref()) else {
                return;
            };
            let Some(pipeline) = g.pipeline.get() else { return pass.end() };
            pass.set_pipeline(pipeline);
            pass.set_bind_group(0, Some(&g.bind));
            let halved = || self.picture().map(|n| (n >> g.halved).max(1));
            let [w, h] = g.fixed.unwrap_or_else(halved).map(|n| n as f32);
            pass.set_viewport(0.0, 0.0, w, h, 0.0, 1.0);
            pass.draw(3);
            pass.end();
        }
    }

    /// `measure` for a zone with an eye. Where no zone has one, nothing is made and nothing done.
    fn follow(&mut self, encoder: &web_sys::GpuCommandEncoder, settle: bool, at_end: bool) {
        if settle == at_end {
            return;
        }
        let (was_on, eye, now) = (self.follows.is_on(), self.eye.get(), now_ms());
        let step = if settle { self.follows.at_once(eye, now) } else { self.follows.slowly(eye, now) };
        let Some(step) = step else {
            if was_on {
                self.pools.write(&self.engine.looks, OPENING as u32, &[0.0f32]);
                self.eye_meter.iter_mut().for_each(EyeMeter::stop);
            }
            return;
        };
        if self.eye_meter.is_none() {
            self.eye_meter = EyeMeter::new(&self.gpu).ok();
        }
        let [_, _, x, y] = self.scaled;
        let Some(meter) = &mut self.eye_meter else { return };
        let (light, e) = (&self.targets.light, &self.engine);
        let done = meter.run(&self.gpu, &self.pools, encoder, &step, light, [x, y], &e.smooth, &e.looks, None);
        if let Err(e) = done {
            self.gpu.errors.borrow_mut().add(e);
        }
    }

    /// How bright the picture is, for zones with a lens, before it is shown or at its end. It has no place of its own in
    /// the timers.
    fn measure(&mut self, encoder: &web_sys::GpuCommandEncoder, settle: bool, at_end: bool) {
        let Some(lens) = self.lens.get() else {
            // When it comes back it starts anew.
            if let Some(meter) = &mut self.meter {
                meter.anew();
            }
            return self.follow(encoder, settle, at_end);
        };
        if self.meter.is_none() {
            self.meter = Meter::new(&self.gpu).ok();
        }
        let [_, _, x, y] = self.scaled;
        let Some(meter) = &mut self.meter else { return };
        let (light, e) = (&self.targets.light, &self.engine);
        // Out of a zone with an eye the lens goes on from where that is.
        if let Some((last, eye)) = self.follows.stop().zip(self.eye_meter.as_mut()) {
            if !settle {
                let to = Some((lens.share, meter.goes_on()));
                let step = Step { eye: last, rates: [0.0; 2], measures: false };
                let done = eye.run(&self.gpu, &self.pools, encoder, &step, light, [x, y], &e.smooth, &e.looks, to);
                if let Err(e) = done {
                    self.gpu.errors.borrow_mut().add(e);
                }
            }
            eye.stop();
        }
        if settle {
            meter.anew();
        }
        if !meter.is_due(at_end) {
            return;
        }
        let done = meter.measure(&self.gpu, &self.pools, encoder, lens, light, [x, y], &e.smooth, &e.looks);
        if let Err(e) = done {
            self.gpu.errors.borrow_mut().add(e);
        }
    }

    /// `contact`: with dark lines where things meet, `has_contact`.
    fn draw_tone(&self, encoder: &web_sys::GpuCommandEncoder, bind: &GpuBindGroup, contact: bool) {
        let Ok(screen) = self.context.get_current_texture() else {
            return;
        };
        let Ok(view) = screen.create_view() else {
            return;
        };
        set(&self.tone_target, "view", &view);
        let Ok(tone) = encoder.begin_render_pass(self.tone_pass.unchecked_ref()) else {
            return;
        };
        let with = self.contact.steps().zip(self.contact.pictures()).filter(|_| contact);
        if self.skip & part::TONE != 0 {
        } else if let Some((step, bind)) = with {
            step.draw(&tone, bind);
        } else {
            let first = || self.engine.first_tone.as_ref()?.get();
            if let Some(pipeline) = self.engine.tone.get().or_else(first) {
                tone.set_pipeline(pipeline);
                tone.set_bind_group(0, Some(bind));
                tone.draw(3);
            }
        }
        tone.end();
    }

    /// A new pipeline's first use can be slow, so it happens here, out of sight, on a
    /// 16 x 16 picture nobody sees. At most one a frame.
    fn draw_warm(&mut self, encoder: &web_sys::GpuCommandEncoder, frame: u64, submit: u64) -> bool {
        let first = self.warm_first();
        let Some((ticket, pipeline)) = self.pipelines.next_warm(frame) else {
            return false;
        };
        if !self.gpu.setup.warm_draws {
            self.pipelines.warm_submitted(ticket, submit);
            return false;
        }
        if let Ok(warm) = encoder.begin_render_pass(self.warm_pass.unchecked_ref()) {
            warm.set_bind_group(0, Some(&*self.pools.world.now()));
            warm.set_index_buffer(&self.pools.indices, GpuIndexFormat::Uint32);
            warm.set_pipeline(pipeline);
            warm.draw_indexed_with_instance_count_and_first_index(WARM_CLUSTERS * 3, 1, first);
            warm.end();
        }
        self.pipelines.warm_submitted(ticket, submit);
        true
    }
}

pub(crate) fn texture(
    gpu: &Gpu,
    label: &str,
    format: &str,
    width: u32,
    height: u32,
    usage: u32,
) -> Result<GpuTexture, String> {
    sampled_texture(gpu, label, format, [width, height], usage, 1)
}

fn sampled_texture(
    gpu: &Gpu,
    label: &str,
    format: &str,
    [width, height]: [u32; 2],
    usage: u32,
    samples: u32,
) -> Result<GpuTexture, String> {
    let d = obj(&[
        ("label", label.into()),
        ("size", Array::of2(&width.into(), &height.into()).into()),
        ("format", format.into()),
        ("usage", usage.into()),
        ("sampleCount", samples.into()),
    ]);
    gpu.device
        .create_texture(d.unchecked_ref())
        .map_err(|e| message(&e))
}

/// So many tables of final colours, as the size of a texture.
fn grade_size(tables: u32) -> Array {
    let side = JsValue::from(GRADE_SIDE);
    Array::of3(&side, &side, &(GRADE_SIDE * tables).into())
}

/// The same in two passes: the first keeps every sample and the depth, the second goes on from there.
fn world_in_two(light: &GpuTexture, samples: &GpuTexture, depth: &GpuTexture) -> Result<[Object; 2], String> {
    let view = |t: &GpuTexture| -> Result<JsValue, String> {
        Ok(t.create_view().map_err(|e| message(&e))?.into())
    };
    let half = |load: &str, keep: &str| -> Result<Object, String> {
        let target = obj(&[("view", view(samples)?), ("loadOp", load.into()), ("storeOp", keep.into())]);
        if keep == "discard" {
            set(&target, "resolveTarget", &view(light)?);
        }
        let depth = obj(&[
            ("view", view(depth)?),
            ("depthLoadOp", load.into()),
            ("depthStoreOp", keep.into()),
            ("depthClearValue", 0.into()),
        ]);
        Ok(obj(&[("colorAttachments", list(&[&target])), ("depthStencilAttachment", depth.into())]))
    };
    Ok([half("clear", "store")?, half("load", "discard")?])
}

/// The pass that draws the world into `light`. Its depth, and every sample but the finished
/// picture, live only in the card's own small memory where it has some, and are never stored.
fn world_pass(gpu: &Gpu, light: &GpuTexture) -> Result<(Object, Vec<GpuTexture>), String> {
    let view = |t: &GpuTexture| -> Result<JsValue, String> {
        Ok(t.create_view().map_err(|e| message(&e))?.into())
    };
    let size = [light.width(), light.height()];
    let setup = gpu.setup;
    let mut usage = RENDER_ATTACHMENT;
    if setup.transient {
        usage |= TRANSIENT_ATTACHMENT;
    }
    let passing = |label, format| sampled_texture(gpu, label, format, size, usage, setup.samples);
    let far = match setup.keeps_depth() {
        true => sampled_texture(gpu, "depth", "depth32float", size, RENDER_ATTACHMENT | TEXTURE_BINDING, 1)?,
        false => passing("depth", "depth32float")?,
    };
    let mut kept = Vec::new();
    let target = obj(&[("loadOp", "clear".into())]);
    if setup.samples > 1 {
        let samples = passing("samples", gpu.light_format)?;
        set(&target, "view", &view(&samples)?);
        kept.push(samples);
        set(&target, "resolveTarget", &view(light)?);
        set(&target, "storeOp", &"discard".into());
    } else {
        set(&target, "view", &view(light)?);
        set(&target, "storeOp", &"store".into());
    }
    let depth = obj(&[
        ("view", view(&far)?),
        ("depthLoadOp", "clear".into()),
        ("depthStoreOp", if setup.keeps_depth() { "store" } else { "discard" }.into()),
        ("depthClearValue", 0.into()),
    ]);
    kept.push(far);
    let pass = obj(&[
        ("colorAttachments", list(&[&target])),
        ("depthStencilAttachment", depth.into()),
    ]);
    Ok((pass, kept))
}

pub(crate) fn bind(gpu: &Gpu, layout: &GpuBindGroupLayout, parts: &[JsValue]) -> GpuBindGroup {
    let entries: Vec<Object> = parts
        .iter()
        .enumerate()
        .map(|(i, r)| obj(&[("binding", (i as u32).into()), ("resource", r.clone())]))
        .collect();
    let entries: Vec<&JsValue> = entries.iter().map(|e| e.as_ref()).collect();
    let d = obj(&[("layout", layout.into()), ("entries", list(&entries))]);
    gpu.device.create_bind_group(d.unchecked_ref())
}

/// The step of `Engine::cut` that lets plants grow.
const GROW: usize = 3;
const CULL: usize = 4;

/// How far something has come in, 0 to 1. `from` keeps when it was there first.
fn came_in(from: &mut Option<f64>, is_there: bool) -> f32 {
    if !is_there {
        return 0.0;
    }
    let now = now_ms();
    come_in(*from.get_or_insert(now), now)
}

fn looks_of(engine: &Engine) -> JsValue {
    obj(&[("buffer", (&engine.looks).into())]).into()
}

fn tone_bind(
    gpu: &Gpu,
    engine: &Engine,
    light: &GpuTexture,
    glow: Option<&GpuTexture>,
) -> Result<GpuBindGroup, String> {
    Ok(bind(gpu, &engine.tone_layout, &tone_parts(engine, light, glow)?))
}

/// What the last step reads.
fn tone_parts(engine: &Engine, light: &GpuTexture, glow: Option<&GpuTexture>) -> Result<[JsValue; 7], String> {
    let view = |t: &GpuTexture| -> Result<JsValue, String> {
        Ok(t.create_view().map_err(|e| message(&e))?.into())
    };
    Ok([
        view(light)?,
        view(glow.unwrap_or(&engine.black))?,
        (&engine.smooth).into(),
        obj(&[("buffer", (&engine.test).into())]).into(),
        view(&engine.panel)?,
        view(&engine.grades)?,
        looks_of(engine),
    ])
}

impl SkyPicture {
    fn new(gpu: &Gpu, [width, height]: [u32; 2]) -> Result<SkyPicture, String> {
        let usage = RENDER_ATTACHMENT | TEXTURE_BINDING;
        let light = texture(gpu, "sky", gpu.light_format, width, height, usage)?;
        let (pass, passing) = world_pass(gpu, &light)?;
        Ok(SkyPicture {
            pass,
            light,
            passing,
        })
    }

    fn destroy(&self) {
        self.light.destroy();
        self.passing.iter().for_each(GpuTexture::destroy);
    }
}

impl Targets {
    fn new(
        gpu: &Gpu,
        engine: &Engine,
        timers: &Timers,
        cover: &Cover,
        width: u32,
        height: u32,
    ) -> Result<Targets, String> {
        let usage = RENDER_ATTACHMENT | TEXTURE_BINDING;
        let light = texture(gpu, "light", gpu.light_format, width, height, usage)?;
        let (main_pass, passing) = world_pass(gpu, &light)?;
        timers.time(&main_pass, Pass::Main, true, true);
        let view = |t: &GpuTexture| -> Result<JsValue, String> {
            Ok(t.create_view().map_err(|e| message(&e))?.into())
        };
        let bind = |layout, parts: &[JsValue]| bind(gpu, layout, parts);
        let smooth = JsValue::from(&engine.smooth);

        let mut glow_textures = Vec::new();
        let mut glow = Vec::new();
        if let [first, down, up, shrink, join] = &engine.glow[..] {
            let across = (WIDE_ROWS * width / height.max(1)).clamp(4, 256).next_multiple_of(4);
            let fixed = |i: usize| {
                let n = i.checked_sub(GLOW_SIZES)?;
                Some([across >> n, WIDE_ROWS >> n])
            };
            for i in 0..GLOW_SIZES + WIDE_SIZES {
                let halved = [width, height].map(|n| (n >> (i + 1)).max(1));
                let [w, h] = fixed(i).unwrap_or(halved);
                glow_textures.push(texture(gpu, "glow", gpu.small_format, w, h, usage)?);
            }
            // Down through every size, then up again, adding to what is there.
            // The wide glow goes on from the last of the others, and joins it on the way up.
            let all = GLOW_SIZES + WIDE_SIZES;
            let last = all * 2 - 2;
            for step in 0..=last {
                let going_up = step >= all;
                let to = if going_up { last - step } else { step };
                let (pipeline, from) = match step {
                    0 => (first, &light),
                    GLOW_SIZES => (shrink, &glow_textures[to - 1]),
                    _ if going_up && to == GLOW_SIZES - 1 => (join, &glow_textures[to + 1]),
                    _ if going_up => (up, &glow_textures[to + 1]),
                    _ => (down, &glow_textures[to - 1]),
                };
                let target = obj(&[
                    ("view", view(&glow_textures[to])?),
                    ("loadOp", if going_up { "load" } else { "clear" }.into()),
                    ("storeOp", "store".into()),
                ]);
                let pass = obj(&[("colorAttachments", list(&[&target]))]);
                timers.time(&pass, Pass::Bloom, step == 0, step == last);
                glow.push(GlowPass {
                    halved: to as u32 + 1,
                    fixed: fixed(to),
                    // From the first of its sizes until it lies on the others'.
                    wide: (GLOW_SIZES..=last - GLOW_SIZES + 1).contains(&step),
                    pass,
                    pipeline: pipeline.clone(),
                    bind: bind(
                        &engine.glow_layout,
                        &[view(from)?, smooth.clone(), looks_of(engine)],
                    ),
                });
            }
        }
        let warp = match passing.last() {
            Some(depth) if gpu.setup.keeps_depth() => {
                let moved = texture(gpu, "moved", gpu.light_format, width, height, usage)?;
                let target = obj(&[
                    ("view", view(&moved)?),
                    ("loadOp", "clear".into()),
                    ("storeOp", "store".into()),
                ]);
                let parts = [view(&light)?, view(depth)?, obj(&[("buffer", (&engine.moves).into())]).into()];
                let passing = RENDER_ATTACHMENT | if gpu.setup.transient { TRANSIENT_ATTACHMENT } else { 0 };
                let own = texture(gpu, "moved depth", "depth32float", width, height, passing)?;
                let far = obj(&[
                    ("view", view(&own)?),
                    ("depthLoadOp", "clear".into()),
                    ("depthStoreOp", "discard".into()),
                    ("depthClearValue", 0.into()),
                ]);
                Some(Warp {
                    depth: own,
                    pass: obj(&[("colorAttachments", list(&[&target])), ("depthStencilAttachment", far.into())]),
                    bind: bind(&engine.warp_layout, &parts),
                    tone_bind: tone_bind(gpu, engine, &moved, glow_textures.first())?,
                    light: moved,
                })
            }
            _ => None,
        };
        let tone_bind = tone_bind(gpu, engine, &light, glow_textures.first())?;
        let screen = cover.screen(gpu, &engine.asked, &light)?;
        Ok(Targets {
            width,
            height,
            light,
            passing,
            main_pass,
            second: None,
            deep: None,
            keeps: Cell::new(false),
            tone_bind,
            glow,
            glow_textures,
            cover: screen,
            sky: None,
            warp,
        })
    }
}

/// The look that all zones share, for the ring road with its lines: `Engine::road`. `air`: with the world's air.
fn road_look(gpu: &Gpu, layout: &GpuPipelineLayout, air: bool) -> Order<'static> {
    let (device, texts, has_f16) = (gpu.device.clone(), gpu.texts(), gpu.has_f16);
    let d = WorldDescriptor::new(gpu, layout, Variant::SOLID);
    Order::new(if air { "baked look of the road with air" } else { "baked look of the road" }, move || {
        let code = Uses { air, ..Uses::ALL }.code(&wgsl::road());
        let modules = crate::device::world_stages(&device, texts, with_halves(has_f16, code.into()).into(), WorldDescriptor::ENTRIES);
        d.set_modules(&modules);
        let [_, m] = modules;
        (device.create_render_pipeline_async(d.whole.unchecked_ref()).unchecked_into(), m)
    })
}

impl Engine {
    /// Are all steps there that leave out what is hidden? Those of the first pictures draw it all.
    fn asks_what_hides(&self) -> bool {
        self.cut.iter().zip(&self.first_cut).all(|(whole, first)| whole.is_there() || !first.is_there())
    }

    /// Are all steps of the glow there?
    fn glows(&self) -> bool {
        self.glow.iter().all(Later::is_there)
    }

    async fn new(gpu: &Gpu, pools: &Pools, making: &mut Making, bloom: bool) -> Result<Engine, String> {
        let device = &gpu.device;
        let layout_of = |l: &GpuBindGroupLayout| {
            let d = obj(&[("bindGroupLayouts", list(&[l]))]);
            device.create_pipeline_layout(d.unchecked_ref())
        };
        let module = {
            let (device, texts) = (device.clone(), gpu.texts());
            move |code: JsString| crate::device::world_module(&device, texts, code.into())
        };
        // Of a mistake in the text the second one tells.
        let look = {
            let (device, texts) = (device.clone(), gpu.texts());
            move |d: &WorldDescriptor, code: JsString| {
                let modules = crate::device::world_stages(&device, texts, code.into(), WorldDescriptor::ENTRIES);
                d.set_modules(&modules);
                let [_, fragment] = modules;
                fragment
            }
        };
        let pipeline_layout = layout_of(&pools.world_layout);

        let asked = layout(gpu, &layouts::asked());

        let start = {
            let device = device.clone();
            move |d: &Object, m| {
                let p = device.create_render_pipeline_async(d.unchecked_ref());
                (p.unchecked_into(), m)
            }
        };
        let simple = |m: &web_sys::GpuShaderModule, layout: &JsValue, format: &str| {
            let target = obj(&[("format", format.into())]);
            obj(&[
                ("layout", layout.clone()),
                ("vertex", obj(&[("module", m.into())]).into()),
                (
                    "fragment",
                    obj(&[("module", m.into()), ("targets", list(&[&target]))]).into(),
                ),
            ])
        };
        let [glow_layout, tone_layout, warp_layout] = [Painter::Glow, Painter::Tone, Painter::Warp].map(|p| layout(gpu, &p.group("", false, 0)));
        let (mut orders, aside) = (Vec::new(), making.is_aside());
        let step = |at: usize, name: String, code: String, when: When| {
            let (module, device) = (module.clone(), device.clone());
            let layouts = [&pools.cut[at].0, &asked].map(JsValue::from);
            let layouts: Vec<_> = layouts.iter().take(1 + wgsl::ASKS[at] as usize).collect();
            let d = obj(&[("bindGroupLayouts", list(&layouts))]);
            let layout = device.create_pipeline_layout(d.unchecked_ref());
            let order = Order::new(name, move || {
                let m = module(code.into());
                let d = obj(&[
                    ("layout", layout.into()),
                    ("compute", obj(&[("module", (&m).into())]).into()),
                ]);
                if when == When::Better {
                    set(&d, SPARE, &true.into());
                } else if when == When::Rest && aside {
                    set(&d, SOON, &PICTURE.into()); // plants
                }
                let p = device.create_compute_pipeline_async(d.unchecked_ref());
                (p.unchecked_into(), m)
            });
            (when, order)
        };
        // Where a helper makes them, the first pictures have shorter ones of their own.
        let mut firsts = making.is_aside().then(|| wgsl::first_steps(&pools.sizes)).into_iter().flatten().peekable();
        let mut betters = Vec::new();
        for (at, (name, code)) in wgsl::cut_steps(&pools.sizes).into_iter().enumerate() {
            if let Some((_, name, short)) = firsts.next_if(|f| f.0 == at) {
                orders.push(step(at, format!("{name} of the first pictures"), short, When::First));
                betters.push((at, step(at, name.into(), code, When::Better)));
                continue;
            }
            // Until plants grow, a picture has none.
            let when = if name == "grow" { When::Rest } else { When::First };
            orders.push(step(at, name.into(), code, when));
        }
        let cut = orders.len();
        let has_early = making.is_aside() && gpu.setup.floors;
        fn shared(air: &Cell<bool>, code: String) -> String {
            Uses { air: air.get(), ..Uses::ALL }.code(&code)
        }
        for bits in 0..if has_early { 8 } else { 0 } {
            let (look, start, has_f16, air) = (look.clone(), start.clone(), gpu.has_f16, making.air.clone());
            let d = WorldDescriptor::new(gpu, &pipeline_layout, Variant::from_bits(bits));
            orders.push((When::First, Order::new(format!("painted look {bits}"), move || {
                let m = look(&d, with_halves(has_f16, shared(&air, wgsl::every_look()).into()));
                start(&d.whole, m)
            })));
        }
        let early = orders.len() - cut;
        // PLAY waits for it, as for all of the first ones: nobody sees lines come.
        let has_road = gpu.setup.road;
        if has_road {
            orders.push((When::First, road_look(gpu, &pipeline_layout, false)));
        }

        // Of what isn't solid a pixel may be seen through in any case, so there one text is as fast as another.
        let single = (0..8).map(Variant::from_bits).filter(|v| !has_early || v.alpha == Alpha::Solid);
        for variant in single.clone() {
            let (look, start, bits, air) = (look.clone(), start.clone(), variant.bits(), making.air.clone());
            let low = gpu.setup.floors;
            let (d, has_f16) = (WorldDescriptor::new(gpu, &pipeline_layout, variant), gpu.has_f16);
            let when = if has_early { When::Rest } else { When::First };
            orders.push((when, Order::new(format!("baked look {bits}"), move || {
                let code = match variant.alpha {
                    Alpha::Solid if low => wgsl::floored(),
                    Alpha::Mask if low => wgsl::cut_by_picture(),
                    Alpha::Mask => wgsl::cut_where_it_can(),
                    alpha => wgsl::group(&[], alpha),
                };
                let m = look(&d, with_halves(has_f16, shared(&air, code).into()));
                start(&d.whole, m)
            })));
        }

        let sky = |code: fn() -> String| {
            let (look, start, d) = (look.clone(), start.clone(), WorldDescriptor::sky(gpu, &pipeline_layout));
            move || {
                let m = look(&d, code().into());
                start(&d.whole, m)
            }
        };
        orders.push((When::First, Order::new("sky", sky(|| wgsl::sky(None)))));

        if bloom {
            for entry in ["first", "down", "up", "shrink", "join"] {
                let target = obj(&[("format", gpu.small_format.into())]);
                if matches!(entry, "up" | "join") {
                    let add = blend_add("one", "one");
                    let add = obj(&[("color", (&add).into()), ("alpha", add.into())]);
                    set(&target, "blend", &add);
                }
                let vertex = if matches!(entry, "shrink" | "join") { "vs_wide" } else { "vs" };
                let (module, start, layout) = (module.clone(), start.clone(), layout_of(&glow_layout));
                orders.push((When::Rest, Order::new(format!("glow {entry}"), move || {
                    let m = module(wgsl::BLOOM.into());
                    let fragment = obj(&[
                        ("module", (&m).into()),
                        ("entryPoint", entry.into()),
                        ("targets", list(&[&target])),
                    ]);
                    let d = obj(&[
                        ("layout", layout.into()),
                        ("vertex", obj(&[("module", (&m).into()), ("entryPoint", vertex.into())]).into()),
                        ("fragment", fragment.into()),
                    ]);
                    start(&d, m)
                })));
            }
        }
        let over = |code: String, layout: &GpuBindGroupLayout, format: &str| {
            let (module, start) = (module.clone(), start.clone());
            let (layout, format) = (JsValue::from(layout_of(layout)), format.to_string());
            move || {
                let m = module(code.into());
                let d = simple(&m, &layout, &format);
                if aside {
                    set(&d, SOON, &PICTURE.into());
                }
                start(&d, m)
            }
        };
        let when = if making.is_aside() { When::Rest } else { When::First };
        orders.push((when, Order::new("final colours", over(wgsl::TONE.into(), &tone_layout, &gpu.canvas_format))));
        if making.is_aside() {
            orders.push((When::First, Order::new("first colours", over(wgsl::first_tone(gpu.setup.samples), &tone_layout, &gpu.canvas_format))));
        }
        let is_small = gpu.setup.sky_smaller > 1;
        if is_small {
            orders.push((When::First, Order::new("small sky", sky(wgsl::small_sky))));
        }

        let between = gpu.setup.keeps_depth();
        if between {
            let (module, start, layout, format) = (module.clone(), start.clone(), JsValue::from(layout_of(&warp_layout)), gpu.light_format);
            orders.push((When::Rest, Order::new("moved picture", move || {
                let m = module(wgsl::WARP.into());
                let d = simple(&m, &layout, format);
                set(&d, "depthStencil", &crate::pipelines::depth_state(true, "always"));
                start(&d, m)
            })));
        }

        let two = gpu.setup.two_passes();
        if two {
            let (layout, _) = &pools.cut[CULL];
            for (name, code) in ["cull, first pass", "cull, second pass"].into_iter().zip(wgsl::cull_in_two(&pools.sizes, gpu.setup.once)) {
                let (module, device) = (module.clone(), device.clone());
                let d = obj(&[("bindGroupLayouts", list(&[&JsValue::from(layout), &JsValue::from(&asked)]))]);
                let layout = device.create_pipeline_layout(d.unchecked_ref());
                orders.push((When::Rest, Order::new(name, move || {
                    let m = module(code.into());
                    let d = obj(&[("layout", layout.into()), ("compute", obj(&[("module", (&m).into())]).into())]);
                    (device.create_compute_pipeline_async(d.unchecked_ref()).unchecked_into(), m)
                })));
            }
        }

        // After all that one sees come in, and before what finds out what is hidden (`Cover`), for which they are.
        let whole_ones: Vec<usize> = betters.iter().map(|b| b.0).collect();
        orders.extend(betters.into_iter().map(|b| b.1));

        let trunks = if Trunks::fit(pools) { Trunks::PIPELINES } else { 0 };
        let shown = if Shown::fit(pools) { Shown::PIPELINES } else { 0 };
        let all = orders.len() + Cover::pipelines(gpu) + trunks + shown;
        let mut steps = making.make(orders, 0, all).await?;
        let betters = steps.split_off(steps.len() - whole_ones.len());
        let mut done = steps.split_off(cut + early + usize::from(has_road));
        let road = steps.pop_if(|_| has_road);
        let early = steps.split_off(cut);
        let mut first_cut = vec![Later::default(); cut];
        whole_ones.into_iter().zip(betters).for_each(|(at, whole)| first_cut[at] = std::mem::replace(&mut steps[at], whole));
        let culls = two.then(|| [done.pop(), done.pop()].map(|p| p.expect_throw("cull"))).map(|[second, first]| [first, second]);
        let warp = done.pop_if(|_| between);
        let small_sky = done.pop_if(|_| is_small);
        let first_tone = done.pop_if(|_| making.is_aside());
        let tone = done.pop().expect_throw("tone");
        let glow = done.split_off(single.clone().count() + 1);
        let sky = done.pop().expect_throw("sky");
        let mut baked = vec![Later::default(); 8];
        single.zip(done).for_each(|(v, p)| baked[v.bits() as usize] = p);
        let d = obj(&[
            ("magFilter", "linear".into()),
            ("minFilter", "linear".into()),
        ]);
        let smooth = device.create_sampler_with_descriptor(d.unchecked_ref());
        let d = obj(&[
            ("label", "grades".into()),
            ("dimension", "3d".into()),
            ("size", grade_size(GRADES).into()),
            ("format", "rgba8unorm".into()),
            ("usage", (TEXTURE_BINDING | TEXTURE_COPY_DST).into()),
        ]);
        let grades = device.create_texture(d.unchecked_ref());
        let black = texture(gpu, "black", gpu.small_format, 1, 1, TEXTURE_BINDING)?;
        Ok(Engine {
            pipeline_layout,
            asked,
            cut: steps,
            first_cut,
            baked,
            road,
            road_aired: None,
            early,
            cuts: gpu.setup.floors,
            sky,
            warp,
            warp_layout,
            culls,
            moves: buffer(gpu, "moves", 64, UNIFORM | COPY_DST)?,
            small_sky,
            first_tone,
            tone,
            tone_layout,
            glow,
            glow_layout,
            smooth,
            test: buffer(gpu, "test", 16, UNIFORM | COPY_DST)?,
            whole: GpuColorDict::new(1.0, 1.0, 1.0, 1.0),
            looks: buffer(
                gpu,
                "looks",
                16 * (LOOKS + SKIES + 1) as u64,
                UNIFORM | COPY_DST | 0x4, // COPY_SRC
            )?,
            panel: texture(gpu, "panel", PANEL_FORMAT, 1, 1, TEXTURE_BINDING)?,
            black,
            grades: grades.map_err(|e| message(&e))?,
        })
    }
}
