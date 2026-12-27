//! Draws one body from `crates/hero`: a depth picture as the sun sees it, the body, and its shadow on what is
//! behind it. It has pipelines and buffers of its own and changes nothing that the world is drawn with.

use bytemuck::{Pod, Zeroable};
use glam::Vec3;
use hero::{Hero, MOST_BONES, Matrix};

/// Paints that a body may have.
pub const PAINTS: usize = 64;
/// Pixels of the sun's picture on each side.
pub const SUN_SIDE: u32 = 512;
/// So many bodies are on the card at the most, whoever they are: who one is, and who one may be soon.
pub const SEATS: usize = 3;
/// Metres from the camera from which on the second, simpler surface does.
const FAR: f32 = 20.0;

/// The whole shader module.
pub fn code() -> String {
    [
        include_str!("wgsl/world.wgsl"),
        include_str!("../../../packages/shader/prelude/helpers.wgsl"),
        include_str!("wgsl/shade.wgsl"),
        include_str!("wgsl/hero_row.wgsl"),
        include_str!("wgsl/hero_own.wgsl"),
        include_str!("wgsl/hero.wgsl"),
        include_str!("wgsl/spirit.wgsl"),
    ]
    .concat()
}

/// Finds what light the zone baked into the ground under the feet: `find`, then `keep`.
pub fn light_code() -> String {
    [
        include_str!("wgsl/world.wgsl"),
        crate::wgsl::FILL_ROW,
        include_str!("wgsl/hero_row.wgsl"),
        include_str!("wgsl/hero_light.wgsl"),
    ]
    .concat()
}
const HEAVE: &str = include_str!("wgsl/heave.wgsl");
/// The step `heave`, which asks a group's own corners how high it draws water. `group` is from `wgsl::group`.
pub fn heave_code(group: &str) -> String {
    [group, HEAVE].concat()
}
/// Bytes of `Found` in hero_light.wgsl, all of them 255 at first, and of `HeroLight`.
pub const FOUND: usize = 56;
pub const KEPT: usize = 48;
/// `HeroLight` in hero_row.wgsl.
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct HeroLight {
    pub light: [f32; 4],
    pub lamps: [u32; 4],
    pub water: [f32; 4],
}
/// Where the height of the water is in the second.
pub const WATER: usize = 32;
/// The first words of `FallsOn` as each frame starts, and corners that it has room for.
pub const FALLS: [u32; 4] = [0, 1, 0, 0];
pub const FALLS_ON: usize = 3 * 16_384;

/// A corner's parts: WebGPU's name for the numbers, and the byte where they start.
pub const CORNER: [(&str, u32); 6] = [
    ("uint16x4", 0),
    ("snorm16x2", 8),
    ("unorm16x2", 12),
    ("uint8x4", 16),
    ("unorm8x4", 20),
    ("unorm8x4", 24),
];

/// Where a body is, and what light gets there.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stand {
    /// The feet, in metres of the zone's cell and as seen from the camera.
    pub feet: Vec3,
    pub from_camera: Vec3,
    pub yaw: f32,
    /// The zone's space, whose sun, sky and fog it gets.
    pub space: u32,
    /// How much sun gets past solid things, 0 to 1. And how much sky gets there, as long as nobody knows
    /// what the ground's own baked light is.
    pub light: [f32; 2],
    /// How far the baked light follows the ground in this frame. 1: it has only just come here.
    pub follow: f32,
    /// Nothing solid is between the feet and the sun.
    pub feet_lit: bool,
    /// The way to that space's sun, of length 1.
    pub to_sun: Vec3,
    /// How much of it to draw, 0 to 1.
    pub shows: f32,
    /// On its board, which hovers over water too: water is looked for so many metres below. 0: on foot. Less than 0: it
    /// sits in a boat, where water is looked for as far below, and has no board.
    pub board: f32,
    /// How many metres of `feet` the waves have lifted it. Water is looked for from where it would stand without them,
    /// or in a deep trough the still water would be out of reach, and the body would never come up again.
    pub lifted: f32,
    pub part: Part,
    /// Somebody else, who changes into one of the crowd and back (`crowd.rs`).
    pub other: bool,
}

/// What of a body is there while it turns into another, in metres over its feet.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Part {
    pub from: f32,
    pub to: f32,
    /// Its own colours are there up to here, and light above. A spirit is light anyway.
    pub colours: f32,
    /// How much of all of it is light.
    pub light: f32,
    /// How much of its shadow it lays.
    pub shade: f32,
    /// Its board is drawn. Two bodies on one board have only one.
    pub board: bool,
}
impl Part {
    /// Farther than any body reaches.
    pub const FAR: f32 = 100.0;
    pub const ALL: Self = Self {
        from: -Self::FAR,
        to: Self::FAR,
        colours: Self::FAR,
        light: 0.0,
        shade: 1.0,
        board: true,
    };
}
/// Metres below a board in which water is looked for: as far as one falls in the frames until it is known.
pub const DIPS: f32 = 12.0;

/// `HeroRow` in hero.wgsl.
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct HeroRow {
    at: [f32; 4],
    rel: [f32; 4],
    low: [f32; 4],
    size: [f32; 4],
    sun: [f32; 4],
    place: [u32; 4],
    sky: [f32; 4],
    heart: [f32; 4],
    face: [f32; 4],
    change: [f32; 4],
    clear: [f32; 4],
    paints: [[f32; 4]; PAINTS],
    pub bones: [Matrix; MOST_BONES],
}

impl HeroRow {
    /// Without a place yet, and with all bones at 0.
    pub fn new(hero: &Hero) -> Result<Self, String> {
        if hero.paints.len() > PAINTS {
            return Err(format!("{} has more than {PAINTS} paints", hero.name));
        }
        let mut row = Self::zeroed();
        row.low = hero.low.extend(0.0).into();
        row.size = hero.size.extend(0.0).into();
        for (to, p) in row.paints.iter_mut().zip(&hero.paints) {
            *to = paint(p);
        }
        Ok(row)
    }

    pub fn stand(&mut self, s: &Stand) {
        let (sin, cos) = s.yaw.sin_cos();
        self.at = s.feet.extend(cos).into();
        self.rel = s.from_camera.extend(sin).into();
        self.low[3] = s.shows;
        self.size[3] = s.light[0];
        self.sky = [s.light[1], s.follow, s.feet_lit as u8 as f32, s.board];
        self.sun = s.to_sun.extend(s.part.shade).into();
        self.change = [s.part.from, s.part.to, s.part.colours, s.part.light];
        self.place = [s.space, s.other as u32, 0, s.lifted.to_bits()];
    }

    /// 1 + the draw list of the water around it, if its own shader moves that, or 0. After `stand`.
    pub fn waves_from(&mut self, list: u32) {
        self.place[2] = list;
    }

    /// One sees through what is higher than so many metres over its feet, where it hides somebody `from_camera` whom
    /// the camera follows. 0: through nothing. It stays so.
    pub fn clear(&mut self, from_camera: Vec3, above: f32) {
        self.clear = from_camera.extend(above).into();
    }

    /// Puts a spirit's light where its bones are now. After `stand` and the bones.
    pub fn shine(&mut self, hero: &Hero) {
        if !is_spirit(hero) {
            return;
        }
        let (cos, sin) = (self.at[3], self.rel[3]);
        let at = |name: &str| {
            let i = hero.bones.iter().position(|b| b.name == name).unwrap_or(0);
            let rest = hero.bones[i].inverse.inverse().translation;
            let [x, y, z] =
                self.bones[i].map(|r| r[0] * rest.x + r[1] * rest.y + r[2] * rest.z + r[3]);
            Vec3::new(cos * x + sin * z, y, cos * z - sin * x)
        };
        (self.heart, self.face) = (
            at("heart").extend(hero.tall).into(),
            at("face").extend(0.0).into(),
        );
    }

    /// The indexes of the body or of its board, if it is on one.
    pub fn level(&self, hero: &Hero, board: bool) -> Option<std::ops::Range<u32>> {
        let far = Vec3::from_slice(&self.rel[..3]).length() > FAR;
        if board && self.sky[3] <= 0.0 {
            return None;
        }
        Some(hero.level(board, far)?.indexes.clone())
    }
}

/// A paint as the shaders have it.
pub(crate) fn paint(p: &hero::Paint) -> [f32; 4] {
    let [r, g, b] = p.colour;
    let of = match p.spirit {
        0 => p.cut as u8,
        part => part + 1,
    };
    [r, g, b, of as f32]
}

/// It is made of light, with its shader in spirit.wgsl.
pub fn is_spirit(hero: &Hero) -> bool {
    hero.paints.iter().any(|p| p.spirit > 0)
}

/// Halves a hero's picture: each pixel is the middle of four.
pub const HALVE: &str = "
@group(0) @binding(0) var whole: texture_2d<f32>;
@group(0) @binding(1) var smoothly: sampler;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  return textureSampleLevel(whole, smoothly, at.xy * 2.0 / vec2f(textureDimensions(whole)), 0.0);
}";

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) use card::{
    COMPUTE, FRAGMENT, Maker, PICTURE, VERTEX, all, corner, filled, picture, whole,
};
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use card::{HeroPainter, Kind, Tools};

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod card {
    use super::*;
    use crate::device::Gpu;
    use crate::gently::Order;
    use crate::js::{Answer, FrameQueue, callback, get, list, message, obj, set};
    use crate::pipelines::{blend_add, compile_messages, depth_state};
    use crate::pools::{
        COPY_DST, COPY_SRC, INDIRECT, MAP_READ, Pools, STORAGE, UNIFORM, bind, buffer, layout,
    };
    use js_sys::{Array, Function, Object, Promise, Reflect, Uint8Array};
    use std::cell::Cell;
    use std::rc::Rc;
    use wasm_bindgen::prelude::*;
    use wasm_bindgen_futures::JsFuture;
    use web_sys::{
        GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuCommandEncoder, GpuComputePassEncoder,
        GpuComputePipeline, GpuDevice, GpuIndexFormat, GpuRenderPassEncoder, GpuRenderPipeline,
        GpuShaderModule, GpuTexture,
    };

    pub(crate) const VERTEX: u32 = 1;
    pub(crate) const FRAGMENT: u32 = 2;
    pub(crate) const COMPUTE: u32 = 4;
    // GPUBufferUsage and GPUTextureUsage values, from the WebGPU specification.
    const INDEX: u32 = 0x10;
    const CORNERS: u32 = 0x20;
    const PICTURE_COPY_DST: u32 = 0x2;
    const SAMPLED: u32 = 0x4;
    const DRAWN_TO: u32 = 0x10;
    pub(crate) const PICTURE: &str = "rgba8unorm-srgb";

    fn text(e: JsValue) -> String {
        message(&e)
    }
    /// How a corner lies in its buffer.
    pub(crate) fn corner() -> Object {
        let parts: Vec<Object> = (0u32..)
            .zip(CORNER)
            .map(|(i, (format, at))| {
                obj(&[
                    ("shaderLocation", i.into()),
                    ("format", format.into()),
                    ("offset", at.into()),
                ])
            })
            .collect();
        obj(&[
            ("arrayStride", (hero::VERTEX as u32).into()),
            ("attributes", all(&parts)),
        ])
    }
    pub(crate) fn whole(b: &GpuBuffer) -> JsValue {
        obj(&[("buffer", b.into())]).into()
    }
    pub(crate) fn all(parts: &[Object]) -> JsValue {
        list(&parts.iter().map(|p| p.as_ref()).collect::<Vec<_>>())
    }

    /// How far the number that comes back from the card is on its way.
    #[derive(Clone, Copy, PartialEq)]
    enum Back {
        Free,
        /// In the commands of a frame.
        Copied,
        Waiting,
        Here,
        Failed,
    }

    /// What all bodies from one file share.
    pub struct Kind {
        pub(crate) hero: Hero,
        pub(crate) corners: GpuBuffer,
        pub(crate) indexes: GpuBuffer,
        /// Its picture, and how it is looked up.
        pub(crate) seen: [JsValue; 2],
        nearer: JsValue,
        layouts: [GpuBindGroupLayout; 3],
        find: GpuComputePipeline,
        keep: GpuComputePipeline,
        sun: GpuRenderPipeline,
        body: GpuRenderPipeline,
        /// Its depth, and its light over what is behind. Only a spirit has them.
        light: Option<[GpuRenderPipeline; 2]>,
        /// Where it fades into another body.
        edge: GpuRenderPipeline,
        under: GpuRenderPipeline,
        ground: GpuRenderPipeline,
        picture: GpuTexture,
    }
    /// The browser would keep all of that until it tidies up, and that may take minutes.
    impl Drop for Kind {
        fn drop(&mut self) {
            self.corners.destroy();
            self.indexes.destroy();
            self.picture.destroy();
        }
    }

    /// One body on the card. A frame allocates nothing in Rust.
    pub struct HeroPainter {
        kind: Rc<Kind>,
        row: HeroRow,
        own: Own,
        place: GpuBindGroup,
        looks: GpuBindGroup,
        sun_pass: Object,
        on_way: Rc<Cell<Back>>,
        came: (Function, Function),
        /// The height of the water around it, in metres of the zone's cell, some frames ago.
        water: Option<f32>,
        /// 1 + the draw list of that water if its own shader moves it, or 0.
        waves: u32,
        /// Somebody has said where it stands.
        stands: bool,
        part: Part,
        /// What the sun sees.
        by_sun: GpuTexture,
    }
    impl Drop for HeroPainter {
        fn drop(&mut self) {
            self.by_sun.destroy();
        }
    }

    /// The buffers of one body.
    struct Own {
        rows: GpuBuffer,
        found: GpuBuffer,
        kept: GpuBuffer,
        back: GpuBuffer,
        falls: GpuBuffer,
        falls_on: GpuBuffer,
        light_layout: GpuBindGroupLayout,
        ground_light: GpuBindGroup,
        heave: GpuBindGroup,
    }
    impl Drop for Own {
        fn drop(&mut self) {
            let all = [
                &self.rows,
                &self.found,
                &self.kept,
                &self.back,
                &self.falls,
                &self.falls_on,
            ];
            all.into_iter().for_each(GpuBuffer::destroy);
        }
    }

    /// What `HeroPainter::new` needs of the renderer, so that nothing of that is borrowed while it waits.
    pub struct Tools {
        make: Maker,
        queue: web_sys::GpuQueue,
        world: GpuBindGroupLayout,
        corners: GpuBuffer,
        indexes: GpuBuffer,
        own: Own,
    }

    /// Both the size and what is written must be a multiple of 4.
    pub(crate) fn filled(
        gpu: &Gpu,
        pools: &Pools,
        name: &str,
        b: &[u8],
        usage: u32,
    ) -> Result<GpuBuffer, String> {
        let mut whole = b.to_vec();
        whole.resize(b.len().next_multiple_of(4), 0);
        let made = buffer(gpu, name, whole.len() as u64, usage | COPY_DST)?;
        pools.write(&made, 0, &whole);
        Ok(made)
    }

    impl Own {
        fn new(gpu: &Gpu, pools: &Pools) -> Result<Self, String> {
            let filled = |name, b: &[u8], usage| filled(gpu, pools, name, b, usage);
            let bytes = size_of::<HeroRow>() as u64;
            let rows = buffer(gpu, "hero", bytes, UNIFORM | COPY_DST)?;
            let found = filled("ground under the hero", &[255; FOUND], STORAGE)?;
            let kept = buffer(
                gpu,
                "hero's light",
                KEPT as u64,
                STORAGE | UNIFORM | COPY_SRC,
            )?;
            let back = buffer(gpu, "water round the hero", 8, MAP_READ | COPY_DST)?;
            let falls = filled(
                "hero's shadow at first",
                bytemuck::bytes_of(&FALLS),
                COPY_SRC,
            )?;
            let room = (size_of_val(&FALLS) + FALLS_ON * 4) as u64;
            let falls_on = buffer(gpu, "under the shadow", room, STORAGE | INDIRECT | COPY_DST)?;
            let (ro, rw) = ("read-only-storage", "storage");
            let parts = [
                (0, &pools.frame, "uniform"),
                (1, &pools.pages, ro),
                (3, &pools.lists, ro),
                (4, &pools.seen, ro),
                (5, &pools.instances, ro),
                (6, &found, rw),
                (7, &kept, rw),
                (8, &rows, "uniform"),
                (9, &falls_on, rw),
            ];
            let on = pools.pages_on.as_ref().map(|b| (crate::wgsl::PAGES_ON, b, ro));
            let parts: Vec<_> = parts.into_iter().chain(on).collect();
            let kinds: Vec<_> = parts.iter().map(|p| (p.0, COMPUTE, p.2)).collect();
            let light_layout = layout(gpu, &kinds);
            let buffers: Vec<_> = parts.iter().map(|p| (p.0, whole(p.1))).collect();
            let ground_light = bind(gpu, &light_layout, &buffers);
            Ok(Self {
                heave: crate::heaves::own(gpu, &found, &rows),
                rows,
                found,
                kept,
                back,
                falls,
                falls_on,
                light_layout,
                ground_light,
            })
        }
    }

    fn tied(device: &GpuDevice, layout: &GpuBindGroupLayout, parts: &[JsValue]) -> GpuBindGroup {
        let parts: Vec<Object> = (0u32..)
            .zip(parts)
            .map(|(i, r)| obj(&[("binding", i.into()), ("resource", r.clone())]))
            .collect();
        let d = obj(&[("layout", layout.into()), ("entries", all(&parts))]);
        device.create_bind_group(d.unchecked_ref())
    }

    impl Tools {
        /// Makes the buffers and fills them.
        pub fn new(gpu: &Gpu, pools: &Pools, hero: &Hero, file: &[u8]) -> Result<Self, String> {
            let filled = |name, b: &[u8], usage| filled(gpu, pools, name, b, usage);
            Ok(Tools {
                make: Maker::new(gpu),
                queue: gpu.queue.clone(),
                world: pools.world_layout.clone(),
                own: Own::new(gpu, pools)?,
                corners: filled("hero corners", &file[hero.corners.clone()], CORNERS)?,
                indexes: filled("hero indexes", &file[hero.indexes.clone()], INDEX)?,
            })
        }
    }

    /// Makes bind groups and pipelines.
    pub(crate) struct Maker {
        pub device: GpuDevice,
        /// The format of the light that is drawn to, and samples of a pixel.
        pub light: &'static str,
        pub samples: u32,
        in_two: bool,
        made: crate::device::Made,
    }
    impl Maker {
        pub fn new(gpu: &Gpu) -> Self {
            Self {
                device: gpu.device.clone(),
                light: gpu.light_format,
                samples: gpu.setup.samples,
                in_two: gpu.in_two,
                made: gpu.made.clone(),
            }
        }
        /// Without a word to the loading screen, which is long gone. What has been made once isn't made again.
        pub async fn one_by_one(&self, orders: Vec<Order<'_>>) -> Result<Vec<JsValue>, String> {
            let mut done = Vec::with_capacity(orders.len());
            for order in orders {
                let known = self.made.borrow().get(&order.name).cloned();
                if let Some(p) = known {
                    done.push(p);
                    continue;
                }
                let (promise, module) = (order.start)();
                match JsFuture::from(promise).await {
                    Ok(p) => {
                        self.made.borrow_mut().insert(order.name, p.clone());
                        done.push(p);
                    }
                    Err(e) => {
                        let detail = compile_messages(&module).await;
                        return Err(format!("{}: {}\n{detail}", order.name, message(&e)));
                    }
                }
            }
            Ok(done)
        }
        pub fn layout(&self, parts: &[(u32, &str, Object)]) -> Result<GpuBindGroupLayout, String> {
            let parts: Vec<Object> = (0u32..)
                .zip(parts)
                .map(|(i, (stages, kind, what))| {
                    obj(&[
                        ("binding", i.into()),
                        ("visibility", (*stages).into()),
                        (kind, what.into()),
                    ])
                })
                .collect();
            self.device
                .create_bind_group_layout(obj(&[("entries", all(&parts))]).unchecked_ref())
                .map_err(text)
        }
        /// A layout and its group in one: where each thing is, who reads it, what it is, and itself.
        pub fn tied(&self, parts: &[(u32, u32, &str, Object, JsValue)]) -> Result<(GpuBindGroupLayout, GpuBindGroup), String> {
            let one = |(n, stages, kind, what, _): &(u32, u32, &str, Object, JsValue)| {
                obj(&[("binding", (*n).into()), ("visibility", (*stages).into()), (*kind, what.into())])
            };
            let entries: Vec<Object> = parts.iter().map(one).collect();
            let d = obj(&[("entries", all(&entries))]);
            let layout = self.device.create_bind_group_layout(d.unchecked_ref()).map_err(text)?;
            let one = |p: &(u32, u32, &str, Object, JsValue)| obj(&[("binding", p.0.into()), ("resource", p.4.clone())]);
            let entries: Vec<Object> = parts.iter().map(one).collect();
            let d = obj(&[("layout", (&layout).into()), ("entries", all(&entries))]);
            let group = self.device.create_bind_group(d.unchecked_ref());
            Ok((layout, group))
        }
        pub fn layouts(&self, parts: &[&GpuBindGroupLayout]) -> JsValue {
            let parts: Vec<&JsValue> = parts.iter().map(|p| p.as_ref()).collect();
            let d = obj(&[("bindGroupLayouts", list(&parts))]);
            self.device.create_pipeline_layout(d.unchecked_ref()).into()
        }
        pub fn bind(&self, layout: &GpuBindGroupLayout, parts: &[JsValue]) -> GpuBindGroup {
            tied(&self.device, layout, parts)
        }
        pub fn module(&self, code: &str) -> GpuShaderModule {
            crate::device::world_module(&self.device, self.in_two, code.into())
        }
        pub fn start(&self, d: &Object, m: GpuShaderModule) -> (Promise, GpuShaderModule) {
            let p = self.device.create_render_pipeline_async(d.unchecked_ref());
            (p.unchecked_into(), m)
        }
        pub fn sampler(&self, more: &[(&str, JsValue)]) -> JsValue {
            let d = obj(&[
                ("magFilter", "linear".into()),
                ("minFilter", "linear".into()),
            ]);
            for (name, value) in more {
                set(&d, name, value);
            }
            self.device
                .create_sampler_with_descriptor(d.unchecked_ref())
                .into()
        }
    }

    impl HeroPainter {
        /// Decodes the picture and compiles its pipelines. It takes some frames, and holds none of them up.
        pub async fn new(tools: Tools, hero: Hero, file: &[u8]) -> Result<Self, String> {
            let (t, world) = (&tools.make, &tools.world);
            let plain = Object::new;
            let read = obj(&[("type", "read-only-storage".into())]);
            let place_layout = t.layout(&[
                (VERTEX | FRAGMENT, "buffer", plain()),
                (FRAGMENT, "buffer", plain()),
                (VERTEX, "buffer", read),
            ])?;
            let depth = obj(&[("sampleType", "depth".into())]);
            let compares = obj(&[("type", "comparison".into())]);
            let looks_layout = t.layout(&[
                (FRAGMENT, "texture", plain()),
                (FRAGMENT, "sampler", plain()),
                (FRAGMENT, "texture", depth),
                (FRAGMENT, "sampler", compares),
            ])?;
            let halve_layout = t.layout(&[
                (FRAGMENT, "texture", plain()),
                (FRAGMENT, "sampler", plain()),
            ])?;

            let corner = corner();
            let code = code();
            // What is common to the three: `target` is None for the sun's picture.
            let order =
                |name: &'static str, vertex: &'static str, depth, target: Option<(_, _)>| {
                    let v = obj(&[("entryPoint", vertex.into())]);
                    let mut stages = vec![v.clone()];
                    if vertex != "vs_fallen" {
                        set(&v, "buffers", &list(&[&corner]));
                    }
                    let d = obj(&[("vertex", v.into()), ("depthStencil", depth)]);
                    let mut groups = vec![world, &place_layout];
                    if let Some((entry, target)) = target {
                        let target: Object = target;
                        let entry: &str = entry;
                        groups.push(&looks_layout);
                        let f = obj(&[("entryPoint", entry.into()), ("targets", list(&[&target]))]);
                        set(&d, "fragment", &f);
                        stages.push(f);
                        set(&d, "multisample", &obj(&[("count", t.samples.into())]));
                    }
                    set(&d, "layout", &t.layouts(&groups));
                    let code = &code;
                    Order::new(name, move || {
                        let m = t.module(code);
                        stages.iter().for_each(|s| set(s, "module", &m));
                        t.start(&d, m)
                    })
                };
            let solid = obj(&[("format", t.light.into())]);
            // Multiplies what is there, and leaves its alpha.
            let blend = obj(&[
                ("color", blend_add("zero", "src").into()),
                ("alpha", blend_add("zero", "one").into()),
            ]);
            let darkens = obj(&[("format", t.light.into()), ("blend", blend.into())]);
            let nothing = obj(&[("format", t.light.into()), ("writeMask", 0.into())]);
            // What it gives, over what is left of what is behind it. That keeps its own look.
            let blend = obj(&[
                ("color", blend_add("one", "one-minus-src-alpha").into()),
                ("alpha", blend_add("zero", "one").into()),
            ]);
            let shines = obj(&[("format", t.light.into()), ("blend", blend.into())]);
            let light_layout = &tools.own.light_layout;
            let step = |name: &'static str| {
                Order::new(name, move || {
                    let m = t.module(&light_code());
                    let step = obj(&[("module", (&m).into()), ("entryPoint", name.into())]);
                    let d = obj(&[
                        ("layout", t.layouts(&[light_layout])),
                        ("compute", step.into()),
                    ]);
                    let p = t.device.create_compute_pipeline_async(d.unchecked_ref());
                    (p.unchecked_into(), m)
                })
            };
            let spirit = is_spirit(&hero);
            let mut orders = vec![
                order(
                    "hero in the sun",
                    "vs_sun",
                    depth_state(true, "less").into(),
                    None,
                ),
                order(
                    "hero",
                    "vs_body",
                    depth_state(true, "greater").into(),
                    Some(("fs_body", solid)),
                ),
                order(
                    "under the hero's shadow",
                    "vs_fallen",
                    depth_state(true, "greater").into(),
                    Some(("fs_nothing", nothing.clone())),
                ),
                order(
                    "hero's shadow",
                    "vs_fallen",
                    depth_state(false, "equal").into(),
                    Some(("fs_fallen", darkens)),
                ),
                Order::new("hero's picture", || {
                    let m = t.module(HALVE);
                    let target = obj(&[("format", PICTURE.into())]);
                    let f = obj(&[("module", (&m).into()), ("targets", list(&[&target]))]);
                    let d = obj(&[
                        ("layout", t.layouts(&[&halve_layout])),
                        ("vertex", obj(&[("module", (&m).into())]).into()),
                        ("fragment", f.into()),
                    ]);
                    t.start(&d, m)
                }),
                step("find"),
                step("keep"),
            ];
            if spirit {
                orders.push(order(
                    "spirit's depth",
                    "vs_spirit",
                    depth_state(true, "greater").into(),
                    Some(("fs_spirit_depth", nothing)),
                ));
                orders.push(order(
                    "spirit",
                    "vs_spirit",
                    depth_state(false, "equal").into(),
                    Some(("fs_spirit", shines.clone())),
                ));
            }
            let (name, vertex, entry) = match spirit {
                true => ("where a spirit changes", "vs_spirit", "fs_spirit_edge"),
                false => ("where the hero changes", "vs_body", "fs_body_edge"),
            };
            orders.push(order(
                name,
                vertex,
                depth_state(false, "greater").into(),
                Some((entry, shines)),
            ));
            let mut done = t.one_by_one(orders).await?.into_iter();
            let mut any = || done.next().expect_throw("as many pipelines as orders");
            let mut next = || any().unchecked_into::<GpuRenderPipeline>();
            let (sun, body, under, ground, halve) = (next(), next(), next(), next(), next());
            let (find, keep) = (any().unchecked_into(), any().unchecked_into());
            let light = spirit.then(|| [any().unchecked_into(), any().unchecked_into()]);
            let edge = any().unchecked_into();

            let smooth = t.sampler(&[
                ("mipmapFilter", "linear".into()),
                ("maxAnisotropy", 4.into()),
            ]);
            let nearer = t.sampler(&[("compare", "less-equal".into())]);
            let to = (&tools.make.device, &tools.queue);
            let picture = picture(to, &file[hero.picture.clone()], &halve, |view| {
                t.bind(&halve_layout, &[view, smooth.clone()])
            })
            .await?;
            let seen: JsValue = picture.create_view().map_err(text)?.into();
            let device = tools.make.device.clone();
            let kind = Kind {
                hero,
                corners: tools.corners,
                indexes: tools.indexes,
                seen: [seen, smooth],
                nearer,
                layouts: [place_layout, looks_layout, tools.world],
                find,
                keep,
                sun,
                body,
                light,
                edge,
                under,
                ground,
                picture,
            };
            Self::of(&device, Rc::new(kind), tools.own)
        }

        /// One more of the same kind, with buffers of its own.
        pub fn another(&self, gpu: &Gpu, pools: &Pools) -> Result<Self, String> {
            Self::of(&gpu.device, self.kind.clone(), Own::new(gpu, pools)?)
        }

        fn of(device: &GpuDevice, kind: Rc<Kind>, own: Own) -> Result<Self, String> {
            let d = obj(&[
                ("label", "hero in the sun".into()),
                (
                    "size",
                    Array::of2(&SUN_SIDE.into(), &SUN_SIDE.into()).into(),
                ),
                ("format", "depth32float".into()),
                ("usage", (SAMPLED | DRAWN_TO).into()),
            ]);
            let by_sun = device.create_texture(d.unchecked_ref()).map_err(text)?;
            let shadow: JsValue = by_sun.create_view().map_err(text)?.into();
            let depth = obj(&[
                ("view", shadow.clone()),
                ("depthLoadOp", "clear".into()),
                ("depthStoreOp", "store".into()),
                ("depthClearValue", 1.into()),
            ]);
            let sun_pass = obj(&[
                ("colorAttachments", Array::new().into()),
                ("depthStencilAttachment", depth.into()),
            ]);
            let on_way = Rc::new(Cell::new(Back::Free));
            let came = |to: Back| {
                let on_way = on_way.clone();
                callback(move |_| on_way.set(to))
            };
            let came = (came(Back::Here), came(Back::Failed));
            let [seen, smooth] = kind.seen.clone();
            let place = [&own.rows, &own.kept, &own.falls_on].map(whole);
            let looks = [seen, smooth, shadow, kind.nearer.clone()];
            Ok(HeroPainter {
                on_way,
                came,
                water: None,
                waves: 0,
                place: tied(device, &kind.layouts[0], &place),
                looks: tied(device, &kind.layouts[1], &looks),
                row: HeroRow::new(&kind.hero)?,
                kind,
                own,
                sun_pass,
                stands: false,
                part: Part::ALL,
                by_sun,
            })
        }

        pub fn kind(&self) -> &Rc<Kind> {
            &self.kind
        }
        pub fn hero(&self) -> &Hero {
            &self.kind.hero
        }

        /// It learns clips of others. Those it has stay in their places. None: somebody else is drawn like it
        /// already, and would no longer fit.
        pub fn learn(&mut self, of: &[Hero]) -> Option<usize> {
            let kind = Rc::get_mut(&mut self.kind)?;
            Some(of.iter().map(|of| kind.hero.learn(of)).sum())
        }

        /// See `HeroRow::clear`. Before `stand`.
        pub fn clear(&mut self, from_camera: Vec3, above: f32) {
            self.row.clear(from_camera, above);
        }

        /// Where it is in the next frame, or that it isn't there. `bones` fills in its matrices.
        pub fn stand(
            &mut self,
            pools: &Pools,
            at: Option<Stand>,
            bones: impl FnOnce(&Hero, &mut [Matrix; MOST_BONES]),
        ) {
            self.hear();
            self.stands = at.is_some_and(|s| s.shows > 0.0);
            if at.is_none() {
                // The next one may stand elsewhere.
                (self.water, self.waves) = (None, 0);
            }
            if let Some(s) = at.filter(|_| self.stands) {
                self.part = s.part;
                self.row.stand(&s);
                self.row.waves_from(self.waves);
                bones(&self.kind.hero, &mut self.row.bones);
                self.row.shine(&self.kind.hero);
                pools.write(&self.own.rows, 0, std::slice::from_ref(&self.row));
            }
        }

        /// The height of the water it stands in, or that its board is over, in metres of the zone's cell. It is known some frames late.
        pub fn water(&self) -> Option<f32> {
            self.water
        }

        /// The draw list of the water it is in or over, if its own shader moves that.
        pub(crate) fn waves(&self) -> Option<usize> {
            (self.waves as usize).checked_sub(1).filter(|_| self.stands)
        }

        /// Somebody else found it, who stood here before.
        pub fn told_of_water(&mut self, water: Option<f32>) {
            self.water = self.water.or(water);
        }

        /// Asks for the number that the last frame's commands copied, and takes the one that came.
        fn hear(&mut self) {
            match self.on_way.get() {
                Back::Copied => {
                    self.on_way.set(Back::Waiting);
                    let mapped: Answer = self.own.back.map_async(1).unchecked_into();
                    mapped.tell(&self.came.0, &self.came.1);
                }
                Back::Here => {
                    if let Ok(range) = self.own.back.get_mapped_range() {
                        let told = js_sys::Float32Array::new(&range);
                        self.water = Some(told.get_index(0)).filter(|h| *h > -1e5);
                        self.waves = told.get_index(1) as u32;
                    }
                    self.own.back.unmap();
                    self.on_way.set(Back::Free);
                }
                _ => {}
            }
        }

        /// The body, the board, or both.
        fn draw_with(
            &self,
            pass: &GpuRenderPassEncoder,
            pipeline: &GpuRenderPipeline,
            parts: &[bool],
        ) {
            pass.set_pipeline(pipeline);
            pass.set_vertex_buffer(0, Some(&self.kind.corners));
            pass.set_index_buffer(&self.kind.indexes, GpuIndexFormat::Uint16);
            for level in parts
                .iter()
                .filter_map(|b| self.row.level(&self.kind.hero, *b))
            {
                let count = level.end - level.start;
                pass.draw_indexed_with_instance_count_and_first_index(count, 1, level.start);
            }
        }

        /// Two passes of its own, after the lists of what is seen are written and before the world is drawn:
        /// what the zone says of the light there and of what is under the shadow, and the depth picture as the sun sees it.
        pub fn is_there(&self) -> bool {
            self.stands
        }
        /// The first of three steps before the picture. Each is done for all bodies before the next one begins: a
        /// card takes longer to go from one kind of work to another than for the work.
        pub fn begin(&self, encoder: &GpuCommandEncoder) {
            if !self.stands {
                return;
            }
            let bytes = size_of_val(&FALLS) as u32;
            let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(
                &self.own.falls,
                0,
                &self.own.falls_on,
                0,
                bytes,
            );
        }
        /// The second: the ground under it, and what its shadow falls on. `heave` and the world for it: how high the
        /// water there is drawn.
        pub fn find(
            &self,
            pass: &GpuComputePassEncoder,
            pools: &Pools,
            heave: Option<(GpuComputePipeline, &GpuBindGroup)>,
        ) {
            if !self.stands {
                return;
            }
            pass.set_bind_group(0, Some(&self.own.ground_light));
            pass.set_pipeline(&self.kind.find);
            pass.dispatch_workgroups_indirect_with_u32(&pools.steps.fill, 0);
            if let Some((heave, world)) = heave {
                pass.set_pipeline(&heave);
                pass.set_bind_group(0, Some(world));
                pass.set_bind_group(1, Some(&self.own.heave));
                pass.dispatch_workgroups(1);
                pass.set_bind_group(0, Some(&self.own.ground_light));
            }
            pass.set_pipeline(&self.kind.keep);
            pass.dispatch_workgroups(1);
        }
        /// The third: its shadow. Of a mount: `riders` stand on the same point, and lay one shadow with it.
        pub fn lay<'a>(
            &self,
            encoder: &GpuCommandEncoder,
            pools: &Pools,
            riders: impl IntoIterator<Item = &'a HeroPainter>,
        ) {
            if !self.stands {
                return;
            }
            if self.on_way.get() == Back::Free {
                self.on_way.set(Back::Copied);
                let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(
                    &self.own.kept,
                    WATER as u32,
                    &self.own.back,
                    0,
                    8,
                );
            }
            let Ok(pass) = encoder.begin_render_pass(self.sun_pass.unchecked_ref()) else {
                return;
            };
            pass.set_bind_group(0, Some(&pools.world));
            pass.set_bind_group(1, Some(&self.place));
            self.draw_with(&pass, &self.kind.sun, &[false, true]);
            for rider in riders.into_iter().filter(|r| r.stands) {
                pass.set_bind_group(1, Some(&rider.place));
                rider.draw_with(&pass, &rider.kind.sun, &[false]);
            }
            pass.end();
        }

        /// Inside the world's pass, after everything solid and before the sky and what is see-through. Then
        /// the world's own indexes are set again.
        pub fn draw(&self, main: &GpuRenderPassEncoder, pools: &Pools) {
            if !self.stands {
                return;
            }
            main.set_bind_group(1, Some(&self.place));
            main.set_bind_group(2, Some(&self.looks));
            // The shadow first: it is for the zone, not for the body.
            for pipeline in [&self.kind.under, &self.kind.ground] {
                main.set_pipeline(pipeline);
                main.draw_indirect_with_u32(&self.own.falls_on, 0);
            }
            // Of a spirit only its board is solid.
            let solid: &[bool] = match (self.kind.light.is_some(), self.part.board) {
                (true, true) => &[true],
                (true, false) => &[],
                (false, true) => &[false, true],
                (false, false) => &[false],
            };
            self.draw_with(main, &self.kind.body, solid);
            main.set_index_buffer(&pools.indices, GpuIndexFormat::Uint32);
        }

        /// A spirit, through which one sees a little, and where a body fades into another: after the sky, or that
        /// would be missing behind it.
        pub fn draw_light(&self, main: &GpuRenderPassEncoder, pools: &Pools) {
            let changes = self.part.from > -Part::FAR || self.part.to < Part::FAR;
            if !self.stands || (self.kind.light.is_none() && !changes) {
                return;
            }
            main.set_bind_group(1, Some(&self.place));
            main.set_bind_group(2, Some(&self.looks));
            let edge = changes.then_some(&self.kind.edge);
            for pipeline in self.kind.light.iter().flatten().chain(edge) {
                self.draw_with(main, pipeline, &[false]);
            }
            main.set_index_buffer(&pools.indices, GpuIndexFormat::Uint32);
        }
    }

    /// The WebP on the card, with all its smaller sizes. Its alpha says where paint goes and not how clear
    /// it is, so nothing may multiply the colours by it.
    pub(crate) async fn picture(
        (device, queue): (&GpuDevice, &web_sys::GpuQueue),
        webp: &[u8],
        halve: &GpuRenderPipeline,
        bind: impl Fn(JsValue) -> GpuBindGroup,
    ) -> Result<GpuTexture, String> {
        let global = js_sys::global();
        let blob: Function = get(&global, "Blob").unchecked_into();
        let bytes = Array::of1(&Uint8Array::from(webp));
        let kind = obj(&[("type", "image/webp".into())]);
        let blob = Reflect::construct(&blob, &Array::of2(&bytes, &kind)).map_err(text)?;
        let how = obj(&[
            ("premultiplyAlpha", "none".into()),
            ("colorSpaceConversion", "none".into()),
        ]);
        let read: Function = get(&global, "createImageBitmap").unchecked_into();
        let read: Promise = read
            .call2(&global, &blob, &how)
            .map_err(text)?
            .unchecked_into();
        let bitmap = JsFuture::from(read).await.map_err(text)?;
        let side = |name| get(&bitmap, name).as_f64().unwrap_or(1.0) as u32;
        let (w, h) = (side("width"), side("height"));
        let mips = w.min(h).ilog2().min(7) + 1;
        let size = Array::of2(&w.into(), &h.into());
        let d = obj(&[
            ("label", "hero's picture".into()),
            ("size", (&size).into()),
            ("mipLevelCount", mips.into()),
            ("format", PICTURE.into()),
            ("usage", (SAMPLED | DRAWN_TO | PICTURE_COPY_DST).into()),
        ]);
        let picture = device
            .create_texture(d.unchecked_ref())
            .map_err(text)?;
        let to = obj(&[("texture", (&picture).into())]);
        queue
            .unchecked_ref::<FrameQueue>()
            .copy_picture(&obj(&[("source", bitmap)]), &to, &size)
            .map_err(text)?;
        let encoder = device.create_command_encoder();
        let mip = |n: u32| -> Result<JsValue, String> {
            let d = obj(&[("baseMipLevel", n.into()), ("mipLevelCount", 1.into())]);
            let view = picture.create_view_with_descriptor(d.unchecked_ref());
            Ok(view.map_err(text)?.into())
        };
        for n in 1..mips {
            let target = obj(&[
                ("view", mip(n)?),
                ("loadOp", "clear".into()),
                ("storeOp", "store".into()),
            ]);
            let d = obj(&[("colorAttachments", list(&[&target]))]);
            let pass = encoder.begin_render_pass(d.unchecked_ref()).map_err(text)?;
            pass.set_pipeline(halve);
            pass.set_bind_group(0, Some(&bind(mip(n - 1)?)));
            pass.draw(3);
            pass.end();
        }
        queue.submit(&[encoder.finish()]);
        Ok(picture)
    }
}
