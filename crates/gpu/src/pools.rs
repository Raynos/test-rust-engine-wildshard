//! The engine's graphics memory: a fixed set of buffers and one tile texture, taken once.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use format::zone::Blocks;
use js_sys::Array;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{
    GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuDevice, GpuExtent3dDict, GpuTexelCopyBufferLayout,
    GpuTexelCopyTextureInfo, GpuTexture,
};

use crate::device::Gpu;
use crate::floors::Floors;
use crate::gently::{LOT, empty_layers, empty_tiles, first_use, first_use_of_tiles};
use crate::late::{Held, Holders, Late};
use crate::js::{message, obj, set};
use crate::layouts::{Layout, PAGES, Painter, with_these_pages};
use crate::sun_picture::{all_strips, depth_texture};
use crate::rows::*;
use crate::wgsl::PAGES_ON;

// GPUBufferUsage and GPUShaderStage values, from the WebGPU specification.
pub(crate) const MAP_READ: u32 = 0x1;
pub(crate) const COPY_SRC: u32 = 0x4;
pub(crate) const COPY_DST: u32 = 0x8;
pub(crate) const INDEX: u32 = 0x10;
pub(crate) const UNIFORM: u32 = 0x40;
pub(crate) const STORAGE: u32 = 0x80;
pub(crate) const INDIRECT: u32 = 0x100;
pub(crate) const QUERY_RESOLVE: u32 = 0x200;

pub struct Pools {
    pub sizes: PoolSizes,
    /// The lists of the painted look of solid things, with one side and with two.
    pub(crate) painted: std::cell::Cell<[u32; 2]>,
    tight: bool,
    queue: web_sys::GpuQueue,
    names: crate::device::Names,
    /// The next write into the whole picture and into the numbers is the first into a new texture.
    new_whole: Cell<bool>,
    new_numbers: Cell<bool>,
    /// Bytes sent to the card so far.
    written: Cell<f64>,
    writes: Cell<f64>,
    nothing: RefCell<Option<GpuBuffer>>,
    pub(crate) frame: GpuBuffer,
    /// All pages, or the first of two pieces: `PoolSizes::first_piece`. Whoever binds it goes through `ground`.
    pages: GpuBuffer,
    pub(crate) ground: Ground,
    /// How many pages lie in the first piece, 0 if there is only one, and how far that is.
    first_piece: u32,
    late: Late,
    /// The buffer that comes late, until it is bound, and what the card says to it.
    comes: Option<GpuBuffer>,
    says: Rc<Cell<Option<bool>>>,
    /// The other piece.
    pub(crate) pages_on: Option<GpuBuffer>,
    pub(crate) placed: GpuBuffer,
    pub(crate) seen: GpuBuffer,
    pub(crate) entries: GpuBuffer,
    pub(crate) tables: GpuBuffer,
    parts: GpuBuffer,
    spots: GpuBuffer,
    chores: GpuBuffer,
    jobs: GpuBuffer,
    fields: GpuBuffer,
    lamps: GpuBuffer,
    pub(crate) lists: GpuBuffer,
    /// The order in them: `Order` in wgsl/order.wgsl.
    pub(crate) order: GpuBuffer,
    pub(crate) steps: Steps,
    pub(crate) instances: GpuBuffer,
    pub(crate) zones: GpuBuffer,
    materials: GpuBuffer,
    live: GpuBuffer,
    tex_table: GpuBuffer,
    pub(crate) indices: GpuBuffer,
    pub(crate) args: GpuBuffer,
    tiles: GpuTexture,
    /// So many tiles have room there. The others of `sizes` come later: `grow_tiles`.
    tiles_room: u32,
    tiles_late: Late,
    /// The larger picture until it is bound, and what its new layers are emptied with.
    tiles_come: Option<(GpuTexture, GpuBuffer)>,
    /// What the card says to it.
    tiles_say: Rc<Cell<Option<bool>>>,
    tile_to: GpuTexelCopyTextureInfo,
    tile_origin: js_sys::Object,
    tile_layout: GpuTexelCopyBufferLayout,
    tile_size: GpuExtent3dDict,
    /// Tiles of numbers, laid out like the others, and how to write there. Not made before the first one comes.
    numbers: Option<(GpuTexture, GpuTexelCopyTextureInfo)>,
    /// How many tiles have room there.
    numbers_room: u32,
    numbers_layout: GpuTexelCopyBufferLayout,
    /// Small pictures that repeat, and how many have room. None before the first one comes.
    small: Option<GpuTexture>,
    small_room: u32,
    /// The pictures that are always whole, of the zones near that have one. The first is in `world`, and each other one in groups
    /// of its own, so that a world with one has nothing more to do.
    wholes: Vec<WholePicture>,
    no_whole: JsValue,
    pub(crate) world_layout: GpuBindGroupLayout,
    pub(crate) world: Grounded,
    /// The same without a picture of the sky, to draw that picture with.
    pub(crate) world_plain: Grounded,
    /// What a crowd reads of `world`, made anew whenever the picture of the sky comes or goes.
    pub(crate) crowd_layout: GpuBindGroupLayout,
    pub(crate) crowd_world: Grounded,
    /// The same for the shadows of a zone's bodies on the ground: the picture of shadows says where the sun is.
    pub(crate) shade_layout: GpuBindGroupLayout,
    pub(crate) shade_world: Grounded,
    /// What is in it, but for the pictures of the sky and of shadows.
    world_parts: Vec<(u32, JsValue)>,
    /// Those two, as `world` has them now, and what stands there for none.
    seen_now: [JsValue; 2],
    empty_views: [JsValue; 2],
    /// How often `entries` was written.
    changes: Cell<u64>,
    floors: Option<Floors>,
    /// Layout and buffers of each of `wgsl::cut_steps`.
    pub(crate) cut: Vec<(GpuBindGroupLayout, Grounded)>,
}

/// A zone's picture of numbers that is always whole.
struct WholePicture {
    /// Whose: the kind of zone.
    of: u32,
    texture: GpuTexture,
    view: JsValue,
    size: [u32; 2],
    /// `Pools::world` and `Pools::world_plain` with this picture in them. None for the first.
    own: Option<[Grounded; 2]>,
}

/// How much work each step of the cut leaves for the next, the way an indirect dispatch
/// wants it.
pub(crate) struct Steps {
    pub spots: GpuBuffer,
    pub chores: GpuBuffer,
    pub clusters: GpuBuffer,
    pub fill: GpuBuffer,
    /// What the first three start each frame with: `STEP_BYTES` for each.
    pub fresh: GpuBuffer,
    /// Work for the second round, for pages and for plants. None if the first was enough.
    pub again: GpuBuffer,
}
impl Room {
    pub(crate) fn make(&self, gpu: &Gpu, usage: u32) -> Result<GpuBuffer, String> {
        buffer(gpu, self.name, self.bytes(), usage)
    }
}

/// For what isn't in the table of `PoolSizes::buffers`: small things, or those that don't come with every page.
pub(crate) fn buffer(gpu: &Gpu, label: &str, bytes: u64, usage: u32) -> Result<GpuBuffer, String> {
    let d = obj(&[
        ("label", label.into()),
        ("size", (bytes as f64).into()),
        ("usage", usage.into()),
    ]);
    gpu.device
        .create_buffer(d.unchecked_ref())
        .map_err(|e| message(&e))
}

pub(crate) fn layout(gpu: &Gpu, what: &Layout) -> GpuBindGroupLayout {
    crate::layouts::made(&gpu.device, what).expect_throw("bind group layout")
}
/// These buffers, one for each of the layout's bindings.
pub(crate) fn in_order(what: &Layout, buffers: &[&GpuBuffer]) -> Vec<(u32, JsValue)> {
    assert_eq!(what.parts().len(), buffers.len(), "a buffer for each binding");
    let whole = |b: &GpuBuffer| JsValue::from(obj(&[("buffer", b.into())]));
    what.parts().iter().zip(buffers).map(|(p, b)| (p.0, whole(b))).collect()
}

pub(crate) fn bind(gpu: &Gpu, layout: &GpuBindGroupLayout, resources: &[(u32, JsValue)]) -> GpuBindGroup {
    bind_on(&gpu.device, layout, resources)
}

fn bind_on(device: &GpuDevice, layout: &GpuBindGroupLayout, resources: &[(u32, JsValue)]) -> GpuBindGroup {
    let all = Array::new();
    for (binding, r) in resources {
        all.push(&obj(&[
            ("binding", (*binding).into()),
            ("resource", r.clone()),
        ]));
    }
    let d = obj(&[("layout", layout.into()), ("entries", all.into())]);
    device.create_bind_group(d.unchecked_ref())
}

/// A group with the pages or the tiles in it. `Pools::grow_on` and `grow_tiles_on` may make it anew, so ask for it each time.
pub(crate) type Grounded = Held<Later, GpuBindGroup>;

/// What may become another one while pictures are drawn: the pages, and the tiles of pictures as they are and as colours.
#[derive(Clone)]
pub(crate) struct Later {
    pages: JsValue,
    tiles: [JsValue; 2],
}

/// Stand for the tiles in the lists that `bind` gets. These are no pictures, so a group that is made without `bind` is an error at once.
const TILE_MARKS: [&str; 2] = ["tiles", "tiles as colours"];

impl Later {
    /// These parts, with what is there now in place of the marks.
    fn into(&self, parts: &[(u32, JsValue)]) -> Vec<(u32, JsValue)> {
        let mut parts = with_these_pages(parts, &self.pages);
        for (_, part) in &mut parts {
            let Some(mark) = part.as_string() else { continue };
            let which = TILE_MARKS.iter().position(|m| *m == mark).expect("a mark of the tiles");
            *part = self.tiles[which].clone();
        }
        parts
    }
}

/// Makes all of those, also for whoever is made over many pictures and has no `Pools` at hand.
#[derive(Clone)]
pub(crate) struct Ground {
    device: GpuDevice,
    holders: Holders<Later, GpuBindGroup>,
    /// Stands for the pages in the lists that `bind` gets. No shader may read it, so a group that is made without `bind` is an
    /// error on every card at once, and not only where pages come late.
    pub mark: GpuBuffer,
}

impl Ground {
    /// These buffers and pictures, and the pages for the mark. A crowd is drawn without any: its group is made the same way, and
    /// one that lacks them though its layout has them is refused by every browser.
    pub fn bind(&self, layout: &GpuBindGroupLayout, parts: Vec<(u32, JsValue)>) -> Grounded {
        let (device, layout) = (self.device.clone(), layout.clone());
        self.holders.hold(move |later| bind_on(&device, &layout, &later.into(&parts)))
    }
}

/// The binding of the sky's own picture.
const SKY_PICTURE: u32 = 12;
/// That of the shadow picture.
const SUN_PICTURE: u32 = 15;
/// `ws_numbers` in `wgsl/shade.wgsl`.
const NUMBERS: u32 = 17;
/// `ws_small` and `ws_round` there.
const SMALL: [u32; 2] = [24, 25];
const SMALL_SIZES: u32 = SMALL_SIDE.ilog2() + 1;
/// `ws_whole_picture` there.
const WHOLE: u32 = 22;
/// `ws_clouds` in `wgsl/heaven.wgsl`.
const CLOUDS: u32 = 23;
/// Texels that a tile adds to its picture on a side, and those round them.
const TILE_ADDS: u32 = 120;
const TILE_RIM: u32 = 4;
/// `ws_floors` in `wgsl/floor.wgsl`, with `Setup::floors`.
const FLOORS: u32 = 19;
/// `ws_grains` and `ws_again` in there.
const GRAINS: [u32; 2] = [20, 21];

/// The world's bind group with these pictures of the sky and of shadows.
fn with_pictures(ground: &Ground, layout: &GpuBindGroupLayout, parts: &[(u32, JsValue)], pictures: &[JsValue; 2]) -> Grounded {
    let mut parts = parts.to_vec();
    parts.extend([SKY_PICTURE, SUN_PICTURE].into_iter().zip(pictures.clone()));
    ground.bind(layout, parts)
}
/// What this painter reads of the world and no more, with these pictures of the sky and of shadows.
fn some_of(who: Painter, ground: &Ground, layout: &GpuBindGroupLayout, parts: &[(u32, JsValue)], pictures: &[JsValue; 2]) -> Grounded {
    let in_two = parts.iter().any(|p| p.0 == PAGES_ON);
    let of_world = who.group("", in_two, 0);
    let all = parts.iter().cloned().chain([SKY_PICTURE, SUN_PICTURE].into_iter().zip(pictures.clone()));
    ground.bind(layout, all.filter(|p| of_world.has(p.0)).collect::<Vec<_>>())
}
/// Room for so many tiles of pictures.
fn tiles_of(gpu: &Gpu, room: u32) -> Result<GpuTexture, String> {
    let [plain, srgb] = tile_formats(gpu);
    let size = Array::of3(&512.into(), &256.into(), &room.div_ceil(TILES_PER_LAYER).into());
    let d = obj(&[
        ("label", "tiles".into()),
        ("size", size.into()),
        ("format", plain.into()),
        ("viewFormats", Array::of1(&srgb.into()).into()),
        ("usage", (0x1 | 0x2 | 0x4).into()), // COPY_SRC | COPY_DST | TEXTURE_BINDING
    ]);
    gpu.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))
}
fn tile_formats(gpu: &Gpu) -> [&'static str; 2] {
    match gpu.blocks {
        Blocks::Astc => ["astc-4x4-unorm", "astc-4x4-unorm-srgb"],
        Blocks::Bc7 => ["bc7-rgba-unorm", "bc7-rgba-unorm-srgb"],
    }
}
/// How shaders see it, as it is and as colours.
fn views_of(gpu: &Gpu, tiles: &GpuTexture) -> Result<[JsValue; 2], String> {
    let [plain, srgb] = tile_formats(gpu).map(|format| {
        let d = obj(&[("dimension", "2d-array".into()), ("format", format.into())]);
        tiles.create_view_with_descriptor(d.unchecked_ref()).map(JsValue::from).map_err(|e| message(&e))
    });
    Ok([plain?, srgb?])
}
const NUMBERS_NAME: &str = "tiles of numbers";
const WHOLE_NAME: &str = "a whole picture of numbers";
/// A pool for tiles of numbers, and how shaders see it.
fn numbers_of(gpu: &Gpu, label: &str, size: [u32; 3]) -> Result<(GpuTexture, JsValue), String> {
    let [w, h, layers] = size.map(JsValue::from);
    let d = obj(&[
        ("label", label.into()),
        ("size", Array::of3(&w, &h, &layers).into()),
        ("format", "r8unorm".into()),
        ("usage", (0x1 | 0x2 | 0x4).into()), // COPY_SRC | COPY_DST | TEXTURE_BINDING
    ]);
    let made = gpu.device.create_texture(d.unchecked_ref());
    let texture = made.map_err(|e| message(&e))?;
    let d = obj(&[("dimension", "2d-array".into())]);
    let view = texture.create_view_with_descriptor(d.unchecked_ref());
    let view = view.map_err(|e| message(&e))?.into();
    Ok((texture, view))
}

const SMALL_NAME: &str = "small pictures";
/// Room for so many small pictures with all their sizes, in the tiles' own format.
fn small_of(gpu: &Gpu, room: u32) -> Result<(GpuTexture, JsValue), String> {
    let side = JsValue::from(SMALL_SIDE);
    let d = obj(&[
        ("label", SMALL_NAME.into()),
        ("size", Array::of3(&side, &side, &room.into()).into()),
        ("mipLevelCount", SMALL_SIZES.into()),
        ("format", tile_formats(gpu)[0].into()),
        ("usage", (0x1 | 0x2 | 0x4).into()), // COPY_SRC | COPY_DST | TEXTURE_BINDING
    ]);
    let texture = gpu.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))?;
    let d = obj(&[("dimension", "2d-array".into())]);
    let view = texture.create_view_with_descriptor(d.unchecked_ref()).map_err(|e| message(&e))?.into();
    Ok((texture, view))
}
/// Bytes of one of them, 16 for each block of four by four texels.
pub fn small_bytes() -> u64 {
    (0..SMALL_SIZES).map(|l| u64::from((SMALL_SIDE >> l).div_ceil(4)).pow(2) * 16).sum()
}

/// Reads pages back from the card.
pub struct Reader {
    device: web_sys::GpuDevice,
    queue: web_sys::GpuQueue,
    from: GpuBuffer,
    more: Option<GpuBuffer>,
    /// So many pages lie in `from`, if there is `more`.
    first: u32,
    pages: u32,
}
impl Reader {
    /// The words of `count` times 16 KiB from page `first` on, or fewer at the end of a buffer.
    pub async fn read(&self, first: u32, count: u32) -> Result<Vec<u32>, String> {
        let (from, at, end) = match &self.more {
            Some(more) if first >= self.first => (more, first - self.first, self.pages - self.first),
            Some(_) => (&self.from, first, self.first),
            None => (&self.from, first, self.pages),
        };
        let bytes = count.min(end - at) * PAGE_BYTES;
        let d = obj(&[("size", bytes.into()), ("usage", (MAP_READ | COPY_DST).into())]);
        let to = self.device.create_buffer(d.unchecked_ref()).map_err(|e| message(&e))?;
        let encoder = self.device.create_command_encoder();
        encoder.copy_buffer_to_buffer_with_f64_and_u32_and_u32(from, at as f64 * PAGE_BYTES as f64, &to, 0, bytes).map_err(|e| message(&e))?;
        self.queue.submit(&[encoder.finish()]);
        wasm_bindgen_futures::JsFuture::from(to.map_async(1)).await.map_err(|e| message(&e))?;
        let range = to.get_mapped_range().map_err(|e| message(&e))?;
        let words = js_sys::Uint32Array::new(&range).to_vec();
        to.destroy();
        Ok(words)
    }
}

impl Pools {
    /// What a group's vertex stage reads, by its place in the group of the world.
    pub(crate) fn vertex_parts(&self) -> Vec<(u32, &GpuBuffer)> {
        let all = [
            (0, &self.frame),
            (PAGES, &self.ground.mark),
            (3, &self.seen),
            (4, &self.instances),
            (5, &self.zones),
            (6, &self.materials),
            (7, &self.live),
        ];
        all.into_iter().chain(self.pages_on.as_ref().map(|b| (PAGES_ON, b))).collect()
    }

    /// The buffers that the steps in `crowd.rs` read: the frame, the pages, what is seen and the copies.
    pub(crate) fn for_a_crowd(&self) -> [GpuBuffer; 5] {
        [&self.frame, &self.ground.mark, &self.lists, &self.seen, &self.instances].map(Clone::clone)
    }

    pub async fn new(gpu: &Gpu, sizes: PoolSizes) -> Result<Pools, String> {
        gpu.watch_room();
        // How many rows each has says the table: `PoolSizes::buffers`.
        let store = |name: &str, extra: u32| sizes.room(name).make(gpu, STORAGE | COPY_DST | extra);
        let frame = sizes.room("frame").make(gpu, UNIFORM | COPY_DST)?;
        let all = sizes.room("pages");
        let (first_piece, is_late) = gpu.first_piece;
        let first = if first_piece > 0 { first_piece } else { all.rows };
        let reads = if gpu.setup.reads { COPY_SRC } else { 0 };
        let pages = Room { rows: if is_late { 1 } else { first }, ..all }.make(gpu, STORAGE | COPY_DST | reads)?;
        let more = || Room { name: "more pages", rows: all.rows - first, ..all }.make(gpu, STORAGE | COPY_DST | reads);
        let pages_on = (first_piece > 0).then(more).transpose()?;
        let whole = |b: &GpuBuffer| JsValue::from(obj(&[("buffer", b.into())]));
        let ground = Ground {
            device: gpu.device.clone(),
            holders: Holders::new(Later { pages: whole(&pages), tiles: [JsValue::NULL, JsValue::NULL] }),
            mark: buffer(gpu, "where the pages go", 4, COPY_DST)?,
        };
        let placed = store("placed", 0)?;
        let seen = store("seen", 0)?;
        let entries = store("cut", 0)?;
        let tables = store("cut tables", 0)?;
        let parts = store("model parts", 0)?;
        let spots = store("copies", 0)?;
        let chores = store("copies' parts", 0)?;
        let jobs = store("field jobs", 0)?;
        let fields = store("fields", 0)?;
        let lamps = store("lamps", 0)?;
        let names = if gpu.setup.two_passes() { 3 * NAME_WORDS + 2 } else { 0 };
        let lists = sizes.room("lists");
        let lists = Room { rows: lists.rows + names, ..lists }.make(gpu, STORAGE | COPY_DST | COPY_SRC)?;
        let order = store("order in the lists", 0)?;
        let steps = Steps {
            spots: store("copies step", INDIRECT)?,
            chores: store("parts step", INDIRECT)?,
            clusters: store("clusters step", INDIRECT)?,
            fill: store("fill step", INDIRECT)?,
            fresh: store("fresh steps", COPY_SRC)?,
            again: store("second round", INDIRECT)?,
        };
        let instances = store("instances", 0)?;
        let zones = store("spaces", 0)?;
        let materials = store("materials", 0)?;
        let live = store("live values", 0)?;
        let tex_table = store("texture table", 0)?;
        let indices = store("indices", INDEX)?;
        let args = store("draws", INDIRECT | COPY_SRC)?;

        gpu.had_room(sizes.bytes() as f64).await?;
        first_use(
            gpu,
            &[
                ("pages", &pages),
                ("clusters to draw", &placed),
                ("clusters in view", &seen),
                ("cut", &entries),
                ("tables", &tables),
                ("parts of models", &parts),
                ("copies", &spots),
                ("copies' parts", &chores),
                ("blocks of plants", &jobs),
                ("fields of plants", &fields),
                ("instances", &instances),
                ("materials", &materials),
                ("triangles", &indices),
            ],
        )
        .await?;
        if let Some(b) = &pages_on {
            first_use(gpu, &[("more pages", b)]).await?;
        }

        let tiles_room = sizes.tiles - sizes.late_tiles();
        gpu.watch_room();
        let tiles = tiles_of(gpu, tiles_room)?;
        gpu.had_room(sizes.bytes() as f64).await?;
        first_use_of_tiles(gpu, &tiles, TILE_BYTES * TILES_PER_LAYER).await?;
        let views = views_of(gpu, &tiles)?;
        ground.holders.change(|later| later.tiles = views);
        let d = obj(&[
            ("magFilter", "linear".into()),
            ("minFilter", "linear".into()),
        ]);
        let floors = gpu.setup.floors.then(|| Floors::new(gpu)).transpose()?;
        if floors.is_some() {
            // Only they have mips of the card's own, and one looks along them. All else reads the mip that it names.
            set(&d, "mipmapFilter", &"linear".into());
            set(&d, "maxAnisotropy", &4.into());
        }
        let sampler = gpu.device.create_sampler_with_descriptor(d.unchecked_ref());
        let d = obj(&[
            ("magFilter", "linear".into()),
            ("minFilter", "linear".into()),
            ("mipmapFilter", "linear".into()),
            ("addressModeU", "repeat".into()),
            ("addressModeV", "repeat".into()),
        ]);
        let round = gpu.device.create_sampler_with_descriptor(d.unchecked_ref());
        // One texel, until a zone brings numbers.
        let (_, no_numbers) = numbers_of(gpu, "no numbers", [1; 3])?;

        // Room for the sky's picture, and for the mirror, which `ws_screen` will read. The layout
        // is part of every compiled shader, so it has to hold them from the start.
        let d = obj(&[
            ("label", "no picture".into()),
            ("size", Array::of2(&1.into(), &1.into()).into()),
            ("format", gpu.light_format.into()),
            ("usage", 0x4.into()), // TEXTURE_BINDING
        ]);
        let empty = gpu
            .device
            .create_texture(d.unchecked_ref())
            .map_err(|e| message(&e))?;
        let empty_picture = JsValue::from(empty.create_view().map_err(|e| message(&e))?);

        let in_two = pages_on.is_some();
        let what = if floors.is_some() { Painter::Floors } else { Painter::World };
        let world_layout = layout(gpu, &what.group("", in_two, 0));
        let d = obj(&[
            ("magFilter", "linear".into()),
            ("minFilter", "linear".into()),
            ("compare", "greater-equal".into()),
        ]);
        let nearer = gpu.device.create_sampler_with_descriptor(d.unchecked_ref());
        let mut world_parts = vec![
                (0, whole(&frame)),
                (PAGES, whole(&ground.mark)),
                (3, whole(&seen)),
                (4, whole(&instances)),
                (5, whole(&zones)),
                (6, whole(&materials)),
                (7, whole(&live)),
                (8, whole(&tex_table)),
                (9, TILE_MARKS[0].into()),
                (10, sampler.into()),
                (11, TILE_MARKS[1].into()),
                (13, empty_picture.clone()),
                (14, whole(&lamps)),
                (16, nearer.into()),
                (NUMBERS, no_numbers.clone()),
                (SMALL[0], no_numbers),
                (SMALL[1], round.into()),
                (WHOLE, empty_picture.clone()),
                (CLOUDS, empty_picture.clone()),
        ];
        if let Some(f) = &floors {
            world_parts.extend([(FLOORS, f.view.clone()), (GRAINS[0], f.grain_view.clone()), (GRAINS[1], f.again.clone())]);
        }
        world_parts.extend(pages_on.iter().map(|b| (PAGES_ON, whole(b))));
        let none = all_strips(&depth_texture(gpu, [1, 1], 1)?)?;
        let no_whole = empty_picture.clone();
        let empty_views = [empty_picture, none];
        let world_plain = with_pictures(&ground, &world_layout, &world_parts, &empty_views);
        let crowd_layout = layout(gpu, &Painter::Crowd.group("", in_two, 0));
        let crowd_world = some_of(Painter::Crowd, &ground, &crowd_layout, &world_parts, &empty_views);
        let shade_layout = layout(gpu, &Painter::BodiesShade.group("", in_two, 0));
        let shade_world = some_of(Painter::BodiesShade, &ground, &shade_layout, &world_parts, &empty_views);
        // From binding 3 on; 0 and 1 are the frame and the pages. What each step reads and writes of them: `layouts`.
        let step = |name: &str, parts: &[&GpuBuffer]| {
            let what = Painter::Cut.group(name, in_two, 0);
            let all: Vec<_> = [&frame, &ground.mark].into_iter().chain(parts.iter().copied()).chain(&pages_on).collect();
            let l = layout(gpu, &what);
            let b = ground.bind(&l, in_order(&what, &all));
            (l, b)
        };
        let cut = vec![
            step("main", &[&entries, &tables, &parts, &placed, &spots, &steps.clusters, &steps.spots]),
            step("place", &[&spots, &tables, &chores, &instances, &steps.chores, &steps.spots]),
            step("choose", &[&chores, &tables, &parts, &placed, &instances, &steps.clusters, &steps.chores]),
            step("grow", &[&jobs, &tables, &fields, &placed, &instances, &steps.clusters, &steps.chores]),
            step("cull", &[&placed, &tables, &instances, &lamps, &steps.clusters, &seen, &lists]),
            step("crowd", &[&lists, &steps.again, &steps.spots, &steps.chores, &steps.clusters]),
            step("share", &[&lists, &args, &steps.fill, &steps.clusters, &steps.spots, &steps.chores]),
            step("sheets", &[&lists, &args]),
            step("order", &[&lists, &seen, &order]),
            step("sums", &[&order]),
            step("fill", &[&lists, &seen, &indices, &order, &instances]),
        ];
        let tile_origin = obj(&[("x", 0.into()), ("y", 0.into()), ("z", 0.into())]);
        let tile_to = obj(&[
            ("texture", (&tiles).into()),
            ("origin", (&tile_origin).into()),
        ]);
        let tile_layout = obj(&[("bytesPerRow", 512.into()), ("rowsPerImage", 32.into())]);
        let tile_size = obj(&[("width", 128.into()), ("height", 128.into())]);
        let numbers_layout = obj(&[("bytesPerRow", 128.into()), ("rowsPerImage", 128.into())]);
        Ok(Pools {
            sizes,
            painted: Default::default(),
            tight: gpu.setup.tight,
            queue: gpu.queue.clone(),
            names: gpu.names(),
            new_whole: Cell::default(),
            new_numbers: Cell::default(),
            written: Cell::default(),
            writes: Cell::default(),
            nothing: RefCell::default(),
            frame,
            pages,
            ground,
            first_piece,
            late: if is_late { Late::Waits } else { Late::Never },
            comes: None,
            says: Rc::default(),
            pages_on,
            placed,
            seen,
            entries,
            tables,
            parts,
            spots,
            chores,
            jobs,
            fields,
            lamps,
            lists,
            order,
            steps,
            instances,
            zones,
            materials,
            live,
            tex_table,
            indices,
            args,
            tiles,
            tiles_room,
            tiles_late: if tiles_room < sizes.tiles { Late::Waits } else { Late::Never },
            tiles_come: None,
            tiles_say: Rc::default(),
            tile_to: tile_to.unchecked_into(),
            tile_origin,
            tile_layout: tile_layout.unchecked_into(),
            tile_size: tile_size.unchecked_into(),
            numbers: None,
            numbers_room: 0,
            numbers_layout: numbers_layout.unchecked_into(),
            small: None,
            small_room: 0,
            wholes: Vec::new(),
            no_whole,
            world_layout,
            world: world_plain.clone(),
            world_plain,
            crowd_layout,
            crowd_world,
            shade_layout,
            shade_world,
            world_parts,
            seen_now: empty_views.clone(),
            empty_views,
            changes: Cell::default(),
            floors,
            cut,
        })
    }

    /// As `world_plain`, with other rows for the seen ones.
    pub(crate) fn world_with_rows(&self, rows: &GpuBuffer) -> Grounded {
        let mut parts = self.world_parts.clone();
        parts.iter_mut().filter(|p| p.0 == 3).for_each(|p| p.1 = obj(&[("buffer", rows.into())]).into());
        with_pictures(&self.ground, &self.world_layout, &parts, &self.empty_views)
    }

    /// Shaders see this picture of the sky from now on, or none.
    pub(crate) fn show_sky(&mut self, sky: Option<JsValue>) {
        self.show(0, sky);
    }

    /// The clouds of the world's sky, once for all.
    pub(crate) fn show_clouds(&mut self, clouds: JsValue) {
        self.world_parts.iter_mut().filter(|p| p.0 == CLOUDS).for_each(|p| p.1 = clouds.clone());
        self.bind_again(true);
        self.show(0, None);
    }

    /// The same for the shadow picture.
    pub(crate) fn show_sun(&mut self, sun: Option<JsValue>) {
        self.show(1, sun);
    }

    fn show(&mut self, which: usize, view: Option<JsValue>) {
        self.seen_now[which] = view.unwrap_or_else(|| self.empty_views[which].clone());
        self.bind_again(false);
    }

    /// All groups with what the world is drawn with. `plain`: something beside the pictures of the sky and of shadows changed.
    fn bind_again(&mut self, plain: bool) {
        let group = |parts: &[_], pictures| with_pictures(&self.ground, &self.world_layout, parts, pictures);
        for (i, w) in self.wholes.iter_mut().enumerate() {
            let mut parts = self.world_parts.clone();
            parts.iter_mut().filter(|p| p.0 == WHOLE).for_each(|p| p.1 = w.view.clone());
            w.own = (i > 0).then(|| [group(&parts, &self.seen_now), group(&parts, &self.empty_views)]);
        }
        if plain {
            self.world_plain = group(&self.world_parts, &self.empty_views);
        }
        self.world = group(&self.world_parts, &self.seen_now);
        self.crowd_world = some_of(Painter::Crowd, &self.ground, &self.crowd_layout, &self.world_parts, &self.seen_now);
        self.shade_world = some_of(Painter::BodiesShade, &self.ground, &self.shade_layout, &self.world_parts, &self.seen_now);
    }

    /// With which group this kind of zone is drawn: 0 is `world`, or `world_plain`. None if it is all the same to it.
    pub(crate) fn group_of(&self, kind: u32) -> Option<usize> {
        self.wholes.iter().position(|w| w.of == kind)
    }
    /// That group. `plain`: the one without a picture of the sky and of shadows.
    pub(crate) fn world_with(&self, group: usize, plain: bool) -> &Grounded {
        match self.wholes.get(group).and_then(|w| w.own.as_ref()) {
            Some(own) => &own[plain as usize],
            None if plain => &self.world_plain,
            None => &self.world,
        }
    }

    /// Changes whenever other pages are drawn.
    pub(crate) fn changes(&self) -> u64 {
        self.changes.get()
    }

    /// Room for so many tiles of numbers. Most worlds have no such picture, and take nothing for them. Those that are there
    /// already keep their places.
    pub fn make_numbers(&mut self, gpu: &Gpu, room: u32) -> Result<(), String> {
        if self.numbers_room >= room {
            return Ok(());
        }
        let size = [512, 256, room.div_ceil(TILES_PER_LAYER)];
        let (texture, view) = self.names.by(NUMBERS_NAME, || numbers_of(gpu, NUMBERS_NAME, size))?;
        self.new_numbers.set(true);
        if let Some((_, old)) = &self.numbers {
            set(&self.tile_origin, "x", &0.into());
            set(&self.tile_origin, "y", &0.into());
            set(&self.tile_origin, "z", &0.into());
            let to = obj(&[("texture", (&texture).into())]);
            let layers = self.numbers_room.div_ceil(TILES_PER_LAYER);
            let size = obj(&[("width", 512.into()), ("height", 256.into()), ("depthOrArrayLayers", layers.into())]);
            let encoder = gpu.device.create_command_encoder();
            encoder
                .copy_texture_to_texture_with_gpu_extent_3d_dict(old, to.unchecked_ref(), size.unchecked_ref())
                .map_err(|e| message(&e))?;
            self.queue.submit(&[encoder.finish()]);
            // (the old one isn't destroyed: what was put together for this frame may still name it)
        }
        self.numbers_room = room;
        let to = obj(&[
            ("texture", (&texture).into()),
            ("origin", (&self.tile_origin).into()),
        ]);
        self.numbers = Some((texture, to.unchecked_into()));
        self.rebind(NUMBERS, &view);
        Ok(())
    }
    /// Room for so many small pictures. Those that are there already keep their places.
    pub fn make_small(&mut self, gpu: &Gpu, room: u32) -> Result<(), String> {
        if self.small_room >= room {
            return Ok(());
        }
        let (texture, view) = self.names.by(SMALL_NAME, || small_of(gpu, room))?;
        if let Some(old) = &self.small {
            let encoder = gpu.device.create_command_encoder();
            for level in 0..SMALL_SIZES {
                let [from, to] = [old, &texture].map(|t| obj(&[("texture", t.into()), ("mipLevel", level.into())]));
                // Of a size below one block the whole block is copied.
                let side = JsValue::from((SMALL_SIDE >> level).max(4));
                let size = obj(&[("width", side.clone()), ("height", side), ("depthOrArrayLayers", self.small_room.into())]);
                encoder
                    .copy_texture_to_texture_with_gpu_extent_3d_dict(from.unchecked_ref(), to.unchecked_ref(), size.unchecked_ref())
                    .map_err(|e| message(&e))?;
            }
            self.queue.submit(&[encoder.finish()]);
            // (the old one isn't destroyed: what was put together for this frame may still name it)
        }
        (self.small, self.small_room) = (Some(texture), room);
        self.rebind(SMALL[0], &view);
        Ok(())
    }
    /// Blocks of a tile that begins at byte `at` of what a loader has made.
    pub fn write_small_from(&self, layer: u32, part: &SmallPart, from: &crate::js::Made, at: u32) {
        let Some(texture) = self.small.as_ref().filter(|_| layer < self.small_room) else { return };
        let ([x, y], [w, h]) = (part.from, part.size);
        self.count((w * h) as usize);
        let to = obj(&[
            ("texture", texture.into()),
            ("mipLevel", part.level.into()),
            ("origin", Array::of3(&part.to[0].into(), &part.to[1].into(), &layer.into()).into()),
        ]);
        // Rows of 32 blocks with 16 bytes each.
        let lies = obj(&[("offset", (at + y / 4 * 512 + x / 4 * 16).into()), ("bytesPerRow", 512.into()), ("rowsPerImage", 32.into())]);
        let size = Array::of2(&w.into(), &h.into());
        let queue = self.queue.unchecked_ref::<crate::js::FrameQueue>();
        let _ = self.names.by(SMALL_NAME, || queue.write_texture(to.unchecked_ref(), from, lies.unchecked_ref(), size.unchecked_ref()));
    }

    /// Surfaces see another texture at this place from now on.
    fn rebind(&mut self, binding: u32, view: &JsValue) {
        for part in self.world_parts.iter_mut().filter(|p| p.0 == binding) {
            part.1 = view.clone();
        }
        self.bind_again(true);
        crate::js::step("memory", (self.bytes() as f64).into());
    }

    /// Room for a zone's picture that is always whole, `texture_form::WHOLE8`: so many tiles wide and high. `of`: the kind of
    /// zone. Empty until all its tiles are written, and nobody may read it before that.
    pub fn make_whole(&mut self, gpu: &Gpu, of: u32, tiles: [u32; 2]) -> Result<(), String> {
        self.wholes.retain(|w| w.of != of);
        let size = [tiles[0] * TILE_ADDS / 4, tiles[1] * TILE_ADDS];
        let d = obj(&[
            ("label", WHOLE_NAME.into()),
            ("size", Array::of2(&size[0].into(), &size[1].into()).into()),
            ("format", "rgba8unorm".into()),
            ("usage", (0x2 | 0x4).into()), // COPY_DST | TEXTURE_BINDING
        ]);
        let (texture, view) = self.names.by(WHOLE_NAME, || {
            let made = gpu.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))?;
            let view = made.create_view().map_err(|e| message(&e))?.into();
            Ok::<_, String>((made, view))
        })?;
        self.new_whole.set(true);
        self.wholes.push(WholePicture { of, texture, view, size, own: None });
        self.bind_wholes();
        Ok(())
    }
    /// That kind of zone is far away again.
    pub fn drop_whole(&mut self, of: u32) {
        // (not destroyed: what was put together for this frame may still name it)
        self.wholes.retain(|w| w.of != of);
        self.bind_wholes();
    }
    /// The first of them is the world's, and all others get groups of their own.
    fn bind_wholes(&mut self) {
        let first = self.wholes.first().map_or(&self.no_whole, |w| &w.view).clone();
        self.rebind(WHOLE, &first);
    }
    /// Tile `x`, `y` of that picture without its rim, from byte `at` of what a loader has made. Four of its texels side by
    /// side are one of the picture's.
    pub fn write_whole_from(&self, of: u32, [x, y]: [u32; 2], from: &crate::js::Made, at: u32) {
        let Some(texture) = self.wholes.iter().find(|w| w.of == of).map(|w| &w.texture) else { return };
        self.count((TILE_ADDS * TILE_ADDS) as usize);
        let to = obj(&[
            ("texture", texture.into()),
            ("origin", Array::of2(&(x * TILE_ADDS / 4).into(), &(y * TILE_ADDS).into()).into()),
        ]);
        let layout = obj(&[
            ("offset", (at + TILE_RIM * 128 + TILE_RIM).into()),
            ("bytesPerRow", 128.into()),
            ("rowsPerImage", 128.into()),
        ]);
        let size = Array::of2(&(TILE_ADDS / 4).into(), &TILE_ADDS.into());
        let queue = self.queue.unchecked_ref::<crate::js::FrameQueue>();
        let write = || queue.write_texture(to.unchecked_ref(), from, layout.unchecked_ref(), size.unchecked_ref());
        let _ = if self.new_whole.take() { self.names.by(WHOLE_NAME, write) } else { write() };
    }

    /// The picture of a zone's floors, `format::coder::floor::Floor::blocks`. Does nothing without `Setup::floors`.
    pub fn write_floor(&self, layer: u32, blocks: &[u8]) {
        if let Some(f) = &self.floors {
            self.count(blocks.len());
            self.names.by("floors", || f.write(&self.queue, layer, blocks));
        }
    }

    /// One tile of `format::coder::grain::Grain`. Does nothing without `Setup::floors`.
    pub fn write_grain(&self, tile: u32, texels: &[u8]) {
        if let Some(f) = &self.floors {
            self.count(texels.len());
            self.names.by("grain", || f.write_grain(&self.queue, tile, texels));
        }
    }

    /// What it takes of the card's memory now.
    pub fn bytes(&self) -> u64 {
        let floors = if self.floors.is_some() { Floors::bytes() } else { 0 };
        let whole = self.wholes.iter().map(|w| u64::from(w.size[0] * w.size[1] * 4)).sum::<u64>();
        let late = if self.late.is_open() { 0 } else { u64::from(self.first_piece - 1) * u64::from(PAGE_BYTES) };
        let late = late + u64::from(self.sizes.tiles - self.tiles_room) * u64::from(TILE_BYTES);
        self.sizes.bytes() - late + self.numbers_room as u64 * TILE_BYTES as u64 + floors + whole + u64::from(self.small_room) * small_bytes()
    }

    /// Bytes sent to the card so far.
    pub fn written(&self) -> f64 {
        self.written.get()
    }
    /// And in how many calls.
    pub fn writes(&self) -> f64 {
        self.writes.get()
    }

    pub(crate) fn count(&self, bytes: usize) {
        self.written.set(self.written.get() + bytes as f64);
        self.writes.set(self.writes.get() + 1.0);
    }

    /// So many calls more, of 64 bytes each and into a buffer that nobody reads, to find out what a call costs.
    pub fn write_for_nothing(&self, gpu: &Gpu, calls: u32) {
        let mut to = self.nothing.borrow_mut();
        if to.is_none() && calls > 0 {
            *to = buffer(gpu, "nothing", 256 * 64, COPY_DST | STORAGE).ok();
        }
        if let Some(to) = to.as_ref() {
            (0..calls).for_each(|n| self.write(to, n % 256, &[[n; 16]]));
        }
    }

    pub(crate) fn write<T: bytemuck::NoUninit>(&self, to: &GpuBuffer, first: u32, rows: &[T]) {
        self.count(size_of_val(rows));
        let at = first as f64 * size_of::<T>() as f64;
        // A write past the end is a browser error, which the device's error log catches.
        let _ = self
            .queue
            .write_buffer_with_f64_and_u8_slice(to, at, bytemuck::cast_slice(rows));
    }

    /// Copies one whole page into a slot. Allowed during a frame; the caller keeps to the
    /// limit of 32 a frame.
    pub fn write_page(&self, piece: u32, page: &[u8]) {
        assert!(self.has(piece, PAGE_BYTES) && page.len() == PAGE_BYTES as usize);
        // Far records, blocks and plants. What a loader brings is packed already.
        let packed = self.tight.then(|| format::tight::packed(page)).flatten();
        let page = packed.as_ref().map_or(page, |p| bytemuck::cast_slice(&p[..]));
        self.count(page.len());
        let (to, at) = self.page_at(piece);
        let _ = self.queue.write_buffer_with_f64_and_u8_slice(to, at, page);
    }

    /// Writes a few words into a page that is there already.
    pub fn write_in_page(&self, piece: u32, byte: u32, words: &[u32]) {
        assert!(self.has(piece, 4) && byte as usize + words.len() * 4 <= PAGE_BYTES as usize);
        let (to, at) = self.page_at(piece);
        self.count(words.len() * 4);
        let bytes = bytemuck::cast_slice(words);
        let _ = self
            .queue
            .write_buffer_with_f64_and_u8_slice(to, at + byte as f64, bytes);
    }

    /// Copies one tile of 128 x 128 texels, in blocks as `Gpu::blocks` says, into a slot. Allowed during a frame.
    pub fn write_tile(&self, slot: u32, tile: &[u8]) {
        assert!(slot < self.tiles_room && tile.len() == TILE_BYTES as usize);
        self.count(tile.len());
        self.aim_tile(slot, 0);
        let _ = self
            .queue
            .write_texture_with_u8_slice_and_gpu_extent_3d_dict(
                &self.tile_to,
                tile,
                &self.tile_layout,
                &self.tile_size,
            );
    }

    /// The same, from byte `at` of what a loader has made.
    pub fn write_tile_from(&self, slot: u32, from: &crate::js::Made, at: u32) {
        assert!(slot < self.tiles_room);
        self.count(TILE_BYTES as usize);
        self.aim_tile(slot, at);
        let queue = self.queue.unchecked_ref::<crate::js::FrameQueue>();
        let _ = queue.write_texture(
            self.tile_to.unchecked_ref(),
            from,
            self.tile_layout.unchecked_ref(),
            self.tile_size.unchecked_ref(),
        );
    }

    /// A tile of numbers into its own pool, from byte `at` of what a loader has made.
    pub fn write_numbers_from(&self, slot: u32, from: &crate::js::Made, at: u32) {
        assert!(slot < self.numbers_room);
        let Some((_, to)) = &self.numbers else { return };
        self.count(TILE_BYTES as usize);
        self.aim_tile(slot, 0);
        set(&self.numbers_layout, "offset", &at.into());
        let queue = self.queue.unchecked_ref::<crate::js::FrameQueue>();
        let write = || {
            let (lies, size) = (self.numbers_layout.unchecked_ref(), self.tile_size.unchecked_ref());
            queue.write_texture(to.unchecked_ref(), from, lies, size)
        };
        let _ = if self.new_numbers.take() { self.names.by(NUMBERS_NAME, write) } else { write() };
    }

    fn aim_tile(&self, slot: u32, at: u32) {
        set(&self.tile_origin, "x", &((slot & 3) * 128).into());
        set(&self.tile_origin, "y", &(((slot >> 2) & 1) * 128).into());
        set(&self.tile_origin, "z", &(slot / TILES_PER_LAYER).into());
        set(&self.tile_layout, "offset", &at.into());
    }

    /// Says which slot holds the NEAR page of each geometry page, or `NONE`.
    pub fn write_placed(&self, first: u32, rows: &[PlacedRow]) {
        self.write(&self.placed, first, rows);
    }
    pub fn write_instances(&self, first: u32, rows: &[InstanceRow]) {
        self.write(&self.instances, first, rows);
    }
    pub fn write_spaces(&self, first: u32, rows: &[ZoneRow]) {
        self.write(&self.zones, first, rows);
    }
    pub fn write_materials(&self, first: u32, rows: &[MaterialRow]) {
        self.write(&self.materials, first, rows);
    }
    pub fn write_live(&self, first: u32, values: &[f32]) {
        self.write(&self.live, first, values);
    }
    pub fn write_tex_table(&self, first: u32, words: &[u32]) {
        self.write(&self.tex_table, first, words);
    }
    pub fn write_lamps(&self, first: u32, rows: &[LampRow]) {
        self.write(&self.lamps, first, rows);
    }
    pub fn write_entries(&self, first: u32, rows: &[EntryRow]) {
        self.changes.set(self.changes.get() + 1);
        self.write(&self.entries, first, rows);
    }
    pub fn write_jobs(&self, rows: &[FieldJob]) {
        self.write(&self.jobs, 0, rows);
    }
    /// A field: `format::field::FieldRow` with its numbers in this pool.
    pub fn write_field(&self, row: u32, words: &[u32]) {
        assert!(row < FIELD_ROWS && words.len() == FIELD_ROW_WORDS as usize);
        self.write(&self.fields, row * FIELD_ROW_WORDS, words);
    }
    pub fn write_plant_shapes(&self, first: u32, rows: &[PlantShapeRow]) {
        let at = FIELD_ROWS * FIELD_ROW_WORDS + first * 4;
        self.write::<u32>(&self.fields, at, bytemuck::cast_slice(rows));
    }
    /// Blocks of maps from the list's row `first` on: the number of each.
    pub fn write_field_blocks(&self, first: u32, blocks: &[u32]) {
        assert!(first + blocks.len() as u32 <= FIELD_BLOCK_ROWS);
        let at = blocks.iter().map(|b| FIELD_MAPS + b * FIELD_BLOCK_WORDS);
        self.write::<u32>(
            &self.fields,
            FIELD_BLOCKS_AT + first,
            &at.collect::<Vec<_>>(),
        );
    }
    /// One block of a field's map, straight from a loader's message. `at` is where it starts there.
    pub fn write_field_map_from(&self, block: u32, from: &crate::js::Made, at: u32) {
        let size = FIELD_BLOCK_WORDS * 4;
        self.count(size as usize);
        let to = (FIELD_MAPS + block * FIELD_BLOCK_WORDS) as f64 * 4.0;
        self.queue
            .unchecked_ref::<crate::js::FrameQueue>()
            .write_part(&self.fields, to, from, at, size);
    }
    /// A kind's parts, once for all of its zones.
    pub fn write_part_shapes(&self, first: u32, rows: &[PartShape]) {
        let words = (size_of::<PartShape>() / 4) as u32;
        self.write_table(TABLE_SHAPES + first * words, bytemuck::cast_slice(rows));
    }
    pub fn write_cells(&self, first: u32, rows: &[CellRow]) {
        self.write_table(TABLE_CELLS + first * 16, bytemuck::cast_slice(rows));
    }
    pub fn write_models(&self, first: u32, rows: &[ModelRow]) {
        self.write_table(TABLE_MODELS + first * 8, bytemuck::cast_slice(rows));
    }
    /// `MaterialRow::comes` of one material, with the word that stands in its row.
    pub fn write_comes(&self, material: u32, word: u32, part: f32) {
        const WORDS: u32 = (size_of::<MaterialRow>() / 4) as u32;
        self.write(&self.materials, (material + 1) * WORDS - 1, &[MaterialRow::comes(word, part)]);
    }

    /// `PlacedRow::bits` of each material, for clusters that name their material themselves.
    pub fn write_material_bits(&self, first: u32, bits: &[u32]) {
        self.write_table(TABLE_MATERIALS + first, bits);
    }
    /// Which draw list each baked variant uses, by `Variant::bits`.
    pub fn write_baked_lists(&self, lists: &[u32; 8]) {
        self.painted.set([lists[0], lists[4]]);
        self.write_table(0, lists);
    }
    fn write_table(&self, word: u32, words: &[u32]) {
        self.write(&self.tables, word, words);
    }

    /// Copies one page, from byte `at` of what a loader has made, straight to the graphics card.
    pub fn write_page_from(&self, piece: u32, from: &crate::js::Made, at: u32, bytes: u32) {
        assert!(self.has(piece, bytes));
        self.count(bytes as usize);
        let (to, byte) = self.page_at(piece);
        self.queue
            .unchecked_ref::<crate::js::FrameQueue>()
            .write_part(to, byte, from, at, bytes);
    }

    /// The pages lie in two buffers.
    pub(crate) fn in_two(&self) -> bool {
        self.pages_on.is_some()
    }

    /// The pages before this one aren't there yet: `late.rs`. 0: all are.
    pub fn first_page(&self) -> u32 {
        if self.late.is_open() { 0 } else { self.first_piece }
    }

    /// So many bytes from this piece on are there.
    fn has(&self, piece: u32, bytes: u32) -> bool {
        piece >= whole_page(self.first_page()) && piece as u64 * PIECE_BYTES as u64 + bytes as u64 <= self.sizes.pages as u64 * PAGE_BYTES as u64
    }

    /// The card has said no to the pages that come late, or never could take any.
    pub fn stays_short(&self, gpu: &Gpu) -> bool {
        gpu.too_narrow || self.late == Late::Refused
    }

    /// Those pages were asked for, and the card hasn't said no.
    pub fn has_grown(&self) -> bool {
        !matches!(self.late, Late::Never | Late::Waits | Late::Refused)
    }

    /// Somebody near needs all pages that these sizes have. Does something the first time only, and nothing where all are there.
    /// `first_page` says when they may be used. If the card has no room they never may, and nothing else changes.
    pub fn grow(&mut self, gpu: &Gpu) {
        if !self.late.ask() {
            return;
        }
        gpu.watch_room();
        let bytes = u64::from(self.first_piece) * u64::from(PAGE_BYTES);
        self.comes = buffer(gpu, "pages that came later", bytes, STORAGE | COPY_DST | if gpu.setup.reads { COPY_SRC } else { 0 }).ok();
        // At once, so that nothing else falls into its scope. The answer comes when it likes.
        let (made, answer, says) = (self.comes.is_some() && !gpu.setup.refuses, gpu.room_said(), self.says.clone());
        spawn_local(async move { says.set(Some(answer.await && made)) });
    }

    /// The next bit of that, before a picture: the card clears the new buffer a lot at a time, and once it is done with all, the
    /// buffer goes into every group. What an older picture still reads isn't in there.
    pub(crate) fn grow_on(&mut self, gpu: &Gpu) {
        match self.late {
            Late::Asked => {
                let Some(room) = self.says.take() else { return };
                self.late.answered(room);
                if !room {
                    self.comes.take().iter().for_each(GpuBuffer::destroy);
                }
                self.tell_growth(if room { "has room" } else { "has no room" });
            }
            Late::Clears(_) => {
                let Some(b) = &self.comes else { return };
                let of = (b.size() / LOT).ceil() as u32;
                let Some(lot) = self.late.next_lot(of) else { return };
                let (at, all) = (lot * LOT as u32, b.size() as u32);
                let encoder = gpu.device.create_command_encoder();
                encoder.clear_buffer_with_u32_and_u32(b, at, (LOT as u32).min(all - at));
                gpu.queue.submit(&[encoder.finish()]);
                if self.late == Late::Settles {
                    let (done, says) = (gpu.queue.on_submitted_work_done(), self.says.clone());
                    spawn_local(async move { says.set(Some(JsFuture::from(done).await.is_ok())) });
                }
            }
            Late::Settles => {
                if self.says.take() != Some(true) {
                    return;
                }
                let Some(b) = self.comes.take() else { return };
                self.ground.holders.change(|later| later.pages = obj(&[("buffer", (&b).into())]).into());
                // (the page that stood there isn't destroyed: the last pictures may still name it)
                self.pages = b;
                self.late.bound();
                self.tell_growth("is there");
            }
            Late::Never | Late::Waits | Late::There | Late::Refused => {}
        }
    }

    /// So many tiles have room now.
    pub fn tiles_room(&self) -> u32 {
        self.tiles_room
    }

    /// Somebody needs nearly all tiles that are there: the others are to come. As `grow`, it does something the first time only.
    /// `tiles_room` says when they may be used.
    pub fn grow_tiles(&mut self, gpu: &Gpu) {
        if !self.tiles_late.ask() {
            return;
        }
        gpu.watch_room();
        self.tiles_come = tiles_of(gpu, self.sizes.tiles).and_then(|t| Ok((t, empty_tiles(gpu, LOT as u64)?))).ok();
        let (made, answer, says) = (self.tiles_come.is_some() && !gpu.setup.refuses, gpu.room_said(), self.tiles_say.clone());
        spawn_local(async move { says.set(Some(answer.await && made)) });
    }

    /// The next bit of that, before a picture. The new layers are emptied a lot at a time. Then the card copies the old ones into the
    /// larger picture in one go, so nothing that is written before or after gets lost, and every group gets the larger one.
    pub(crate) fn grow_tiles_on(&mut self, gpu: &Gpu) {
        let layer = TILE_BYTES * TILES_PER_LAYER;
        let [old, all] = [self.tiles_room, self.sizes.tiles].map(|n| n.div_ceil(TILES_PER_LAYER));
        match self.tiles_late {
            Late::Asked => {
                let Some(room) = self.tiles_say.take() else { return };
                self.tiles_late.answered(room);
                if !room && let Some((t, b)) = self.tiles_come.take() {
                    t.destroy();
                    b.destroy();
                }
                self.tell_tiles(if room { "has room" } else { "has no room" });
            }
            Late::Clears(_) => {
                let Some((tiles, nothing)) = &self.tiles_come else { return };
                let at_once = LOT as u32 / layer;
                let Some(lot) = self.tiles_late.next_lot((all - old).div_ceil(at_once)) else { return };
                let first = old + lot * at_once;
                let _ = empty_layers(gpu, tiles, nothing, layer, [first, at_once.min(all - first)]);
                if self.tiles_late == Late::Settles {
                    let (done, says) = (gpu.queue.on_submitted_work_done(), self.tiles_say.clone());
                    spawn_local(async move { says.set(Some(JsFuture::from(done).await.is_ok())) });
                }
            }
            Late::Settles => {
                if self.tiles_say.take() != Some(true) {
                    return;
                }
                let Some((tiles, nothing)) = self.tiles_come.take() else { return };
                nothing.destroy();
                let Ok(views) = views_of(gpu, &tiles) else { return };
                let [from, to] = [&self.tiles, &tiles].map(|t| obj(&[("texture", t.into())]));
                let size = Array::of3(&tiles.width().into(), &tiles.height().into(), &old.into());
                let encoder = gpu.device.create_command_encoder();
                let copied = encoder.copy_texture_to_texture_with_gpu_extent_3d_dict(from.unchecked_ref(), to.unchecked_ref(), size.unchecked_ref());
                if copied.is_err() {
                    return;
                }
                self.queue.submit(&[encoder.finish()]);
                set(self.tile_to.unchecked_ref(), "texture", &(&tiles).into());
                let was = std::mem::replace(&mut self.tiles, tiles);
                self.tiles_room = self.sizes.tiles;
                self.tiles_late.bound();
                self.ground.holders.change(|later| later.tiles = views);
                // Pictures on their way still read the old one.
                let done = gpu.queue.on_submitted_work_done();
                spawn_local(async move {
                    let _ = JsFuture::from(done).await;
                    was.destroy();
                });
                self.tell_tiles("copied the others, and all are there");
            }
            Late::Never | Late::Waits | Late::There | Late::Refused => {}
        }
    }

    fn tell_tiles(&self, how: &str) {
        let text = format!("room for {} more tiles: the card {how}", self.sizes.late_tiles());
        crate::js::post(&obj(&[("helper", text.into())]));
        crate::js::step("memory", (self.bytes() as f64).into());
    }

    fn tell_growth(&self, how: &str) {
        let text = format!("room for {} more pages: the card {how}", self.first_piece);
        crate::js::post(&obj(&[("helper", text.into())]));
        crate::js::step("memory", (self.bytes() as f64).into());
    }

    /// The buffer a page lies in, and from which byte on.
    fn page_at(&self, piece: u32) -> (&GpuBuffer, f64) {
        let (to, piece) = match &self.pages_on {
            Some(on) if piece >= whole_page(self.first_piece) => (on, piece - whole_page(self.first_piece)),
            _ => (&self.pages, piece),
        };
        (to, piece as f64 * PIECE_BYTES as f64)
    }

    /// For tests, with `Setup::reads`.
    pub fn reader(&self, gpu: &Gpu) -> Option<Reader> {
        let (from, more) = (self.pages.clone(), self.pages_on.clone());
        gpu.setup.reads.then(|| Reader { first: self.first_piece, device: gpu.device.clone(), queue: gpu.queue.clone(), from, more, pages: self.sizes.pages })
    }

    /// How the cut starts each frame: with nothing, or with `placed` clusters.
    pub(crate) fn write_fresh(&self, placed: u32) {
        let mut none = [0u32; STEP_BYTES as usize / 4];
        (none[1], none[2]) = (1, 1);
        let mut some = none;
        (some[0], some[3]) = (placed.div_ceil(64), placed);
        self.write(&self.steps.fresh, 0, &[none, none, some]);
        self.write(&self.steps.fill, 0, &[none]);
    }
    pub(crate) fn write_seen(&self, rows: &[SeenRow]) {
        self.write(&self.seen, 0, rows);
    }

    /// Gives the memory back at once, instead of when the browser gets round to it.
    pub fn destroy(&self) {
        self.pages_on.iter().chain(&self.comes).for_each(GpuBuffer::destroy);
        for b in [
            &self.frame,
            &self.pages,
            &self.placed,
            &self.seen,
            &self.entries,
            &self.tables,
            &self.parts,
            &self.spots,
            &self.chores,
            &self.lamps,
            &self.lists,
            &self.order,
            &self.steps.spots,
            &self.steps.chores,
            &self.steps.clusters,
            &self.steps.fill,
            &self.steps.fresh,
            &self.steps.again,
            &self.instances,
            &self.zones,
            &self.materials,
            &self.live,
            &self.tex_table,
            &self.indices,
            &self.args,
        ] {
            b.destroy();
        }
        self.tiles.destroy();
        if let Some((numbers, _)) = &self.numbers {
            numbers.destroy();
        }
        self.small.iter().for_each(|t| t.destroy());
        self.wholes.iter().for_each(|w| w.texture.destroy());
    }
}
