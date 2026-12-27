//! Draws whatever lives in a zone. Every one may have a shape of its own, but all are drawn with one pipeline out of the
//! same few buffers, and the zone's own text says what colour they are. What adds up their bones, looks for the light of
//! the ground is the crowd's: `crowd.rs`.
//!
//! The nearest throw the sun's shadow, on whatever of the zone it falls, as one's own hero does: `Casts`. Low graphics have
//! none of it. Everybody has a soft spot under their feet.
//!
//! One zone's life is here at a time, and no file may be larger than `MOST`, so the memory doesn't grow with the world.

use crate::crowd::{CrowdKind, CrowdRow, Share};
use actors::Moment;
use bytemuck::{Pod, Zeroable};
use format::life::{BOX, Body, Life, Shown};
use glam::Vec3;

/// Bodies in the picture at the most.
pub const ROWS: usize = 96;
/// Bytes of a `.wslife` at the most, packed as it comes.
pub const MOST: usize = 8 << 20;
/// Everybody is in the list once, and twice while they go from one level into the next.
const ORDERS: usize = ROWS * 3;

/// So many throw a shadow at the most, and nobody who is farther than so many metres. It fades over the last third of
/// the way there, and of the way to the first for whom there is no room. The numbers are in bodies_sun.wgsl too.
pub const SUNS: usize = 32;
pub const SUN_TO: f32 = 40.0;
/// Triangles that the shadows may fall on.
#[cfg(any(target_arch = "wasm32", feature = "native"))]
const FALLS_ON: usize = 24_576;

/// How much of a shadow there is so far away, if nobody gets one from `to` on.
pub fn sun_share(off: f32, to: f32) -> f32 {
    let t = ((to - off) / (to / 3.0).max(1e-3)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// `LivingSuns` in bodies_sun.wgsl.
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct Casts {
    many: [u32; 4],
    who: [u32; SUNS],
    at: [[f32; 4]; SUNS],
    to: [[f32; 4]; SUNS],
}

/// Somebody in the picture, as `CrowdRow` has it.
#[derive(Clone, Copy, Debug)]
pub struct Stands<'a> {
    pub look: u32,
    /// So large against the form.
    pub size: f32,
    /// In metres of the zone's cell, and from the camera.
    pub feet: Vec3,
    pub from_camera: Vec3,
    pub yaw: f32,
    pub space: u32,
    /// From 0 to 1, for the zone's shading: a number of their own, how much they talk, and how loud.
    pub own: f32,
    pub talks: f32,
    pub mouth: f32,
    pub moments: &'a [Moment],
}

/// One level of one body.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Draw {
    pub form: u32,
    pub level: u32,
}

/// Everybody in the next picture. It has all its room from the start.
#[derive(Clone, Debug)]
pub struct Scene {
    rows: Vec<CrowdRow>,
    orders: Vec<u32>,
    draws: Vec<Draw>,
    spots: Vec<u32>,
    asks: crate::crowd::Asks,
    /// Who throws a shadow, and what of them is drawn for it.
    casts: Casts,
    shapes: [Draw; SUNS],
}
impl Default for Scene {
    fn default() -> Self {
        Self {
            rows: Vec::with_capacity(ROWS),
            orders: Vec::with_capacity(ORDERS),
            draws: Vec::with_capacity(ROWS * 2),
            spots: Vec::with_capacity(ROWS),
            asks: Default::default(),
            casts: Casts::zeroed(),
            shapes: [Draw { form: 0, level: 0 }; SUNS],
        }
    }
}
impl Scene {
    pub fn clear(&mut self) {
        self.rows.clear();
        self.orders.clear();
        self.draws.clear();
        self.spots.clear();
        self.asks = Default::default();
        self.casts.many = [0; 4];
    }
    pub fn is_empty(&self) -> bool {
        self.rows.is_empty()
    }
    pub fn draws(&self) -> &[Draw] {
        &self.draws
    }
    /// The number of the body's row. None: there is no room.
    pub fn add(&mut self, s: &Stands) -> Option<u32> {
        if self.rows.len() == ROWS {
            return None;
        }
        let mut moments = [hero::Moment {
            which: 0,
            weight: 0.0,
        }; 6];
        let many = s.moments.len().min(moments.len());
        for (to, m) in moments.iter_mut().zip(s.moments) {
            (to.which, to.weight) = (m.which, m.weight);
        }
        let row = CrowdRow::new(&crate::crowd::Stands {
            feet: s.feet,
            from_camera: s.from_camera,
            yaw: s.yaw,
            space: s.space,
            part: crate::hero::Part::ALL,
            turn: glam::Quat::IDENTITY,
            board: None,
            moments: &moments[..many],
        });
        self.rows.push(row.looks_like(s.size, s.look as f32, [s.own, s.talks, s.mouth]));
        Some(self.rows.len() as u32 - 1)
    }
    /// Draws that body so fine. `light` is where the light of its ground is kept.
    pub fn draw(&mut self, row: u32, light: u32, draw: Draw, share: Share) {
        if self.draws.len() < ROWS * 2 {
            self.orders.push(share.word(row, light));
            self.draws.push(draw);
        }
    }
    /// And the shade under it, so dark.
    pub fn spot(&mut self, row: u32, light: u32, dark: f32) {
        if self.spots.len() < ROWS {
            self.spots.push(
                Share {
                    from: 0.0,
                    to: dark,
                }
                .word(row, light),
            );
        }
    }
    /// It throws so much of the sun's shadow. False: there is no room.
    pub fn shade(&mut self, row: u32, s: &Stands, to_sun: Vec3, share: f32, draw: Draw) -> bool {
        let k = self.casts.many[0] as usize;
        if k == SUNS {
            return false;
        }
        self.casts.who[k] = row | s.space << 16;
        self.casts.at[k] = s.from_camera.extend(share).into();
        self.casts.to[k] = to_sun.extend(s.size).into();
        self.shapes[k] = draw;
        self.casts.many[0] += 1;
        true
    }
    /// What is drawn of whoever throws a shadow, in the order of their tiles.
    pub fn shapes(&self) -> &[Draw] {
        &self.shapes[..self.casts.many[0] as usize]
    }
    /// Looks for the light under it. False: it isn't their turn.
    pub fn ask(&mut self, row: u32, light: u32, first: bool) -> bool {
        let there = self.asks.add(row, light);
        if there {
            self.rows[row as usize].asks(first);
        }
        there
    }
}

/// What all of them have in common, as the crowd's shaders want it.
pub fn kind(body: &Body) -> CrowdKind {
    CrowdKind::plain(body.low.into(), Vec3::splat(BOX), body.bones as usize)
}
/// What was read of a file. It takes longer than a picture may, so nobody does it between two.
pub struct Read {
    pub life: Life,
    pub shown: Shown,
}
impl Read {
    pub fn new(file: &[u8]) -> Result<Self, String> {
        if file.len() > MOST {
            return Err(format!("{} bytes of life are too many", file.len()));
        }
        let (life, shown) = Life::read(file).map_err(|e| e.to_string())?;
        Ok(Self { life, shown })
    }
    /// The triangles of each form's levels.
    #[cfg(any(target_arch = "wasm32", feature = "native"))]
    fn lists(&self) -> Vec<[format::life::List; format::life::LEVELS]> {
        let list = |l: u32| self.shown.body.lists[l as usize];
        self.life.forms.iter().map(|f| f.levels.map(list)).collect()
    }
}
/// What a zone's own text is compiled into: `Maker::one_by_one` keeps that by its name for whoever comes later, so the text
/// is in there. The bodies, those in the sun, and their shadows: the depth and the dark.
#[cfg(any(test, target_arch = "wasm32", feature = "native"))]
fn names(shading: &str) -> [String; 4] {
    let next = |h: u32, b: u8| (h ^ b as u32).wrapping_mul(0x0100_0193);
    let mark = shading.bytes().fold(0x811c_9dc5, next);
    ["bodies", "bodies in the sun", "under bodies' shadows", "bodies' shadows"].map(|n| format!("{n} {mark:x}"))
}
/// The plainest look there is: each corner's own colour.
pub const PLAIN: &str = "fn body_look(b: BodyIn) -> BodyOut {
  return BodyOut(b.colour.rgb, 0.0, 1.0, 1.0, vec3f(0.0), true, 1.0);
}
";
/// What draws them, with the zone's own `body_look`.
pub fn code(shading: &str) -> String {
    // The world's own shaders keep their text: a browser would compile all of them anew.
    let light = crate::crowd::code().replacen(GLOSS[0], GLOSS[1], 1);
    [light.as_str(), include_str!("wgsl/bodies.wgsl"), SUN, include_str!("wgsl/bodies_shade.wgsl"), shading].concat()
}
const SUN: &str = include_str!("wgsl/bodies_sun.wgsl");
/// Looks for what the shadows fall on: `living_none`, then `living_falls`.
pub fn falls_code() -> String {
    [&crate::crowd::steps_code(), SUN, include_str!("wgsl/bodies_falls.wgsl")].concat()
}
/// In `ws_light_from`: a body says how much of its gloss it has.
const GLOSS: [&str; 2] = ["fresnel * (vis * a2", "fresnel * (ws_gloss * vis * a2"];

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use card::{BodyPainter, Parts};

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod card {
    use super::*;
    use crate::crowd::{FOUND, KEPT};
    use crate::device::Gpu;
    use crate::gently::Order;
    use crate::hero::{
        COMPUTE, FALLS, FRAGMENT, HALVE, Maker, PICTURE, VERTEX, all, filled, picture, whole,
    };
    use crate::js::{list, message, obj, set};
    use crate::pipelines::{blend_add, depth_state};
    use format::life::{LEVELS, List, Look};
    use crate::pools::{COPY_DST, Pools, STORAGE, UNIFORM, buffer};
    use js_sys::Object;
    use std::rc::Rc;
    use wasm_bindgen::prelude::*;
    use web_sys::{
        GpuBindGroup, GpuBuffer, GpuCommandEncoder, GpuComputePassEncoder, GpuComputePipeline,
        GpuIndexFormat, GpuQueue, GpuRenderPassEncoder, GpuRenderPipeline, GpuTexture,
    };

    const VERTEX_BUFFER: u32 = 0x20;
    const INDEX_BUFFER: u32 = 0x10;
    const INDIRECT: u32 = 0x100;
    /// Pixels of the sun's picture: `SUN_TILES` times `SUN_TILE` in bodies_sun.wgsl.
    const COVER: [u32; 2] = [1024, 512];
    const COVERS: &str = "r8unorm";
    /// The numbers of a corner: `BodyCorner` in bodies.wgsl.
    const CORNER: [(&str, u32); 7] = [
        ("uint16x4", 0),
        ("snorm16x2", 8),
        ("float16x2", 12),
        ("uint8x4", 16),
        ("unorm8x4", 20),
        ("unorm8x4", 24),
        ("unorm8x4", 28),
    ];

    /// All that lives in one zone, on the card.
    pub struct BodyPainter {
        pub life: Rc<Life>,
        lists: Vec<[List; LEVELS]>,
        pub scene: Scene,
        order: Vec<u32>,
        own: [GpuBuffer; OWN],
        sheet: GpuTexture,
        /// The world as drawing wants it, then whoever is drawn, the sheet, and what the spots want.
        world: GpuBindGroup,
        groups: [GpuBindGroup; 3],
        /// The ground, for the steps before.
        ground: GpuBindGroup,
        steps: [GpuBindGroup; 2],
        works: [GpuComputePipeline; 3],
        solid: GpuRenderPipeline,
        spot: GpuRenderPipeline,
        sun: Option<Sun>,
    }
    /// What draws the sun's shadows.
    struct Sun {
        cover: GpuTexture,
        pass: Object,
        falls_on: GpuBuffer,
        /// Whose shadows, for the steps; the ground, and what the drawing wants to know.
        steps: GpuBindGroup,
        groups: [GpuBindGroup; 2],
        none: GpuComputePipeline,
        falls: GpuComputePipeline,
        into: GpuRenderPipeline,
        /// First only the depth, as `hero.rs` does it.
        under: GpuRenderPipeline,
        shade: GpuRenderPipeline,
    }
    impl Drop for Sun {
        fn drop(&mut self) {
            self.cover.destroy();
            self.falls_on.destroy();
        }
    }
    const OWN: usize = 12;
    const CASTS_AT: usize = 11;
    const ROWS_AT: usize = 3;
    const ORDERS_AT: usize = 4;
    const ASKS_AT: usize = 5;
    const MOMENTS_AT: usize = 6;
    /// The browser would keep them until it tidies up, and that may take minutes.
    impl Drop for BodyPainter {
        fn drop(&mut self) {
            self.own.iter().for_each(GpuBuffer::destroy);
            self.sheet.destroy();
        }
    }

    /// Its buffers, before the pipelines are there.
    pub struct Parts {
        make: Maker,
        queue: GpuQueue,
        life: Rc<Life>,
        lists: Vec<[List; LEVELS]>,
        shown: Shown,
        world: [GpuBuffer; 8],
        pages_on: Option<GpuBuffer>,
        own: [GpuBuffer; OWN],
        /// Which of `Parts::large` is being filled, and how many bytes of it are there.
        fills: [usize; 2],
        /// What the shadows fall on. None: nobody throws any.
        falls_on: Option<GpuBuffer>,
    }
    /// Bytes that go to the card in one frame.
    const AT_ONCE: usize = 1 << 20;
    impl Parts {
        /// `shadows`: the nearest throw the sun's.
        pub fn new(gpu: &Gpu, pools: &Pools, read: Read, shadows: bool) -> Result<Self, String> {
            let lists = read.lists();
            let Read { life, shown } = read;
            let body = &shown.body;
            let empty = |name, bytes: usize, usage| {
                buffer(
                    gpu,
                    name,
                    bytes.next_multiple_of(16) as u64,
                    usage | COPY_DST,
                )
            };
            let full = |name, b: &[u8], usage| filled(gpu, pools, name, b, usage);
            let own = [
                empty("corners of bodies", body.corners.len(), VERTEX_BUFFER)?,
                empty(
                    "indexes of bodies",
                    size_of_val(&body.indexes[..]),
                    INDEX_BUFFER,
                )?,
                full("kind of bodies", bytemuck::bytes_of(&kind(body)), UNIFORM)?,
                empty("bodies", ROWS * size_of::<CrowdRow>(), STORAGE)?,
                empty("order of bodies", (ORDERS + ROWS) * 4, STORAGE)?,
                empty(
                    "whose light, of bodies",
                    size_of::<crate::crowd::Asks>(),
                    UNIFORM,
                )?,
                empty("moments of bodies", size_of_val(&body.moments[..]), STORAGE)?,
                empty("bones of bodies", ROWS * (body.bones as usize * 3 + 2) * 16, STORAGE)?,
                empty("light of bodies", KEPT, STORAGE)?,
                full("ground under bodies", &[255; FOUND], STORAGE)?,
                full(
                    "looks of bodies",
                    bytemuck::cast_slice::<Look, u8>(&life.looks),
                    STORAGE,
                )?,
                empty("shadows of bodies", size_of::<Casts>(), UNIFORM)?,
            ];
            let room = (size_of_val(&FALLS) + FALLS_ON * 16) as u64;
            let falls_on = || buffer(gpu, "under the shadows of bodies", room, STORAGE | INDIRECT | COPY_DST);
            Ok(Self {
                falls_on: shadows.then(falls_on).transpose()?,
                make: Maker::new(gpu),
                queue: gpu.queue.clone(),
                life: Rc::new(life),
                lists,
                world: pools.for_a_crowd(),
                pages_on: pools.pages_on.clone(),
                own,
                shown,
                fills: [0, 0],
            })
        }
        /// What comes in pieces: the number of the buffer, and what belongs in it.
        fn large(&self) -> [(usize, &[u8]); 3] {
            let body = &self.shown.body;
            [
                (0, &body.corners[..]),
                (1, bytemuck::cast_slice(&body.indexes)),
                (MOMENTS_AT, bytemuck::cast_slice(&body.moments)),
            ]
        }
        /// Brings the next piece to the card. True once all is there: then it is time for `BodyPainter::new`.
        pub fn fill(&mut self, pools: &Pools) -> bool {
            let [n, at] = self.fills;
            let Some((to, all)) = self.large().get(n).copied() else {
                return true;
            };
            let some = &all[at..(at + AT_ONCE).min(all.len())];
            if some.len().is_multiple_of(4) {
                pools.write(&self.own[to], at as u32, some);
            } else {
                // The card takes four bytes at a time.
                let mut whole = some.to_vec();
                whole.resize(some.len().next_multiple_of(4), 0);
                pools.write(&self.own[to], at as u32, &whole);
            }
            let done = at + some.len() == all.len();
            self.fills = if done {
                [n + 1, 0]
            } else {
                [n, at + some.len()]
            };
            false
        }
    }

    impl BodyPainter {
        /// Decodes the picture and compiles. It takes some frames, and holds none of them up.
        pub async fn new(parts: Parts) -> Result<Self, String> {
            let Parts {
                make: t,
                queue,
                life,
                lists,
                world,
                pages_on,
                own,
                shown,
                falls_on,
                ..
            } = parts;
            // What is on the card by now needn't be here too.
            let Shown { body, code, picture: sheet } = shown;
            drop(body);
            let [
                frame,
                pages,
                seen_lists,
                seen,
                instances,
                zones,
                live,
                lamps,
            ] = &world;
            let [
                _,
                _,
                what,
                rows,
                orders,
                asks,
                moments,
                bones,
                lights,
                found,
                looks,
                casts,
            ] = &own;
            let reads = || obj(&[("type", "read-only-storage".into())]);
            let writes = || obj(&[("type", "storage".into())]);
            let plain = Object::new;
            let both = VERTEX | FRAGMENT;
            type Part<'a> = (u32, u32, Object, &'a GpuBuffer);
            let group = |parts: &[Part]| {
                let one = |(n, stages, kind, _): &Part| {
                    obj(&[
                        ("binding", (*n).into()),
                        ("visibility", (*stages).into()),
                        ("buffer", kind.into()),
                    ])
                };
                let entries: Vec<Object> = parts.iter().map(one).collect();
                let d = obj(&[("entries", all(&entries))]);
                let layout = t.device.create_bind_group_layout(d.unchecked_ref());
                let layout = layout.map_err(|e| message(&e))?;
                let one =
                    |(n, _, _, b): &Part| obj(&[("binding", (*n).into()), ("resource", whole(b))]);
                let entries: Vec<Object> = parts.iter().map(one).collect();
                let d = obj(&[("layout", (&layout).into()), ("entries", all(&entries))]);
                Ok::<_, String>((layout, t.device.create_bind_group(d.unchecked_ref())))
            };
            let round = group(&[
                (0, both, plain(), frame),
                (5, both, reads(), zones),
                (7, FRAGMENT, reads(), live),
                (14, FRAGMENT, reads(), lamps),
            ])?;
            let place = group(&[
                (0, both, plain(), what),
                (1, both, reads(), rows),
                (2, both, reads(), bones),
                (3, both, reads(), lights),
                (4, VERTEX, reads(), orders),
                (5, both, reads(), looks),
                (11, both, plain(), casts),
            ])?;
            let spots = group(&[
                (0, both, plain(), what),
                (1, both, reads(), rows),
                (2, both, reads(), bones),
                (3, both, reads(), lights),
                (4, VERTEX, reads(), orders),
            ])?;
            // From here on as in `crowd.rs`, whose pipelines these are if it has made them already.
            let mut scene = vec![
                (0, COMPUTE, plain(), frame),
                (1, COMPUTE, reads(), pages),
                (3, COMPUTE, reads(), seen_lists),
                (4, COMPUTE, reads(), seen),
                (5, COMPUTE, reads(), instances),
            ];
            scene.extend(
                pages_on
                    .iter()
                    .map(|b| (crate::wgsl::PAGES_ON, COMPUTE, reads(), b)),
            );
            let scene = group(&scene)?;
            let bones_group = group(&[
                (0, COMPUTE, plain(), what),
                (1, COMPUTE, reads(), rows),
                (2, COMPUTE, reads(), moments),
                (3, COMPUTE, writes(), bones),
            ])?;
            let light_group = group(&[
                (1, COMPUTE, reads(), rows),
                (4, COMPUTE, writes(), lights),
                (5, COMPUTE, writes(), found),
                (6, COMPUTE, plain(), asks),
            ])?;
            let looks_layout = t.layout(&[
                (FRAGMENT, "texture", plain()),
                (FRAGMENT, "sampler", plain()),
            ])?;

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
            let corner = obj(&[
                ("arrayStride", (format::life::CORNER as u32).into()),
                ("attributes", all(&parts)),
            ]);
            let [name_solid, name_sun, name_under, name_shade] = names(&code);
            let code = super::code(&code);
            let order =
                |name: &str, groups: &[&web_sys::GpuBindGroupLayout], [vertex, entry]: [&str; 2], depth: Option<Object>, target: Object| {
                    let v = obj(&[("entryPoint", vertex.into())]);
                    if vertex == "vs_living" || vertex == "vs_living_sun" {
                        set(&v, "buffers", &list(&[&corner]));
                    }
                    let f = obj(&[("entryPoint", entry.into()), ("targets", list(&[&target]))]);
                    // The sun's picture has no depth, and one sample.
                    let samples = obj(&[("count", depth.as_ref().map_or(1, |_| t.samples).into())]);
                    let d = obj(&[
                        ("vertex", (&v).into()),
                        ("fragment", (&f).into()),
                        ("multisample", samples.into()),
                        ("layout", t.layouts(groups)),
                    ]);
                    if let Some(depth) = depth {
                        set(&d, "depthStencil", &depth);
                    }
                    let (t, code) = (&t, &code);
                    Order::new(name, move || {
                        let m = t.module(code);
                        [&v, &f].into_iter().for_each(|s| set(s, "module", &m));
                        t.start(&d, m)
                    })
                };
            let step = |name: &'static str, own| {
                let (t, layouts) = (&t, t.layouts(&[&scene.0, own]));
                Order::new(name, move || {
                    let m = t.module(&crate::crowd::steps_code());
                    let step = obj(&[("module", (&m).into()), ("entryPoint", name.into())]);
                    let d = obj(&[("layout", layouts), ("compute", step.into())]);
                    let p = t.device.create_compute_pipeline_async(d.unchecked_ref());
                    (p.unchecked_into(), m)
                })
            };
            let solid = obj(&[("format", t.light.into())]);
            let darkens = obj(&[
                ("color", blend_add("zero", "src").into()),
                ("alpha", blend_add("zero", "one").into()),
            ]);
            let darkens = obj(&[("format", t.light.into()), ("blend", darkens.into())]);
            let of_all = |own| [&round.0, own, &looks_layout];
            let mut jobs = vec![
                step("crowd_bones", &bones_group.0),
                step("crowd_find", &light_group.0),
                step("crowd_keep", &light_group.0),
                order(
                    &name_solid,
                    &of_all(&place.0),
                    ["vs_living", "fs_living"],
                    Some(depth_state(true, "greater")),
                    solid,
                ),
                order(
                    "spots of bodies",
                    &of_all(&spots.0),
                    ["vs_living_spot", "fs_living_spot"],
                    Some(depth_state(false, "greater")),
                    darkens.clone(),
                ),
                Order::new("hero's picture", || {
                    let m = t.module(HALVE);
                    let target = obj(&[("format", PICTURE.into())]);
                    let f = obj(&[("module", (&m).into()), ("targets", list(&[&target]))]);
                    let d = obj(&[
                        ("layout", t.layouts(&[&looks_layout])),
                        ("vertex", obj(&[("module", (&m).into())]).into()),
                        ("fragment", f.into()),
                    ]);
                    t.start(&d, m)
                }),
            ];
            let sunny = falls_on.map(|falls| {
                let steps = group(&[(10, COMPUTE, writes(), &falls), (11, COMPUTE, plain(), casts)])?;
                let mut land = vec![
                    (0, VERTEX, plain(), frame),
                    (1, VERTEX, reads(), pages),
                    (3, VERTEX, reads(), seen),
                    (4, VERTEX, reads(), instances),
                    (5, FRAGMENT, reads(), zones),
                ];
                land.extend(pages_on.iter().map(|b| (crate::wgsl::PAGES_ON, VERTEX, reads(), b)));
                let land = group(&land)?;
                let d = obj(&[
                    ("label", "bodies in the sun".into()),
                    ("size", list(&[&COVER[0].into(), &COVER[1].into()])),
                    ("format", COVERS.into()),
                    ("usage", (0x4 | 0x10).into()), // TEXTURE_BINDING | RENDER_ATTACHMENT
                ]);
                let cover = t.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))?;
                let view: JsValue = cover.create_view().map_err(|e| message(&e))?.into();
                let color = obj(&[
                    ("view", view.clone()),
                    ("loadOp", "clear".into()),
                    ("storeOp", "store".into()),
                    ("clearValue", list(&[&0.into(), &0.into(), &0.into(), &0.into()])),
                ]);
                let pass = obj(&[("colorAttachments", list(&[&color]))]);
                let laid = t.tied(&[
                    (11, FRAGMENT, "buffer", plain(), whole(casts)),
                    (12, VERTEX, "buffer", reads(), whole(&falls)),
                    (13, FRAGMENT, "texture", plain(), view),
                    (14, FRAGMENT, "sampler", plain(), t.sampler(&[])),
                ])?;
                Ok::<_, String>((falls, steps, land, laid, cover, pass))
            });
            let sunny = sunny.transpose()?;
            if let Some((_, steps, land, laid, ..)) = &sunny {
                for name in ["living_none", "living_falls"] {
                    let (t, layouts) = (&t, t.layouts(&[&scene.0, &steps.0]));
                    jobs.push(Order::new(name, move || {
                        let m = t.module(&crate::bodies::falls_code());
                        let step = obj(&[("module", (&m).into()), ("entryPoint", name.into())]);
                        let d = obj(&[("layout", layouts), ("compute", step.into())]);
                        let p = t.device.create_compute_pipeline_async(d.unchecked_ref());
                        (p.unchecked_into(), m)
                    }));
                }
                let ground = [&land.0, &laid.0];
                let nothing = obj(&[("format", t.light.into()), ("writeMask", 0.into())]);
                let depth = |write, compare| Some(depth_state(write, compare));
                jobs.extend([
                    order(&name_sun, &of_all(&place.0), ["vs_living_sun", "fs_living_sun"], None, obj(&[("format", COVERS.into())])),
                    order(&name_under, &ground, ["vs_living_shade", "fs_nothing"], depth(true, "greater"), nothing),
                    order(&name_shade, &ground, ["vs_living_shade", "fs_living_shade"], depth(false, "equal"), darkens),
                ]);
            }
            let mut done = t.one_by_one(jobs).await?.into_iter();
            let mut any = || done.next().expect_throw("as many pipelines as orders");
            let works = [any(), any(), any()].map(JsCast::unchecked_into);
            let (solid, spot) = (any().unchecked_into(), any().unchecked_into());
            let halve: GpuRenderPipeline = any().unchecked_into();
            let sun = sunny.map(|(falls_on, steps, land, laid, cover, pass)| Sun {
                cover,
                pass,
                falls_on,
                steps: steps.1,
                groups: [land.1, laid.1],
                none: any().unchecked_into(),
                falls: any().unchecked_into(),
                into: any().unchecked_into(),
                under: any().unchecked_into(),
                shade: any().unchecked_into(),
            });
            let smooth = t.sampler(&[
                ("mipmapFilter", "linear".into()),
                ("maxAnisotropy", 4.into()),
            ]);
            let sheet = picture((&t.device, &queue), &sheet, &halve, |view| {
                t.bind(&looks_layout, &[view, smooth.clone()])
            })
            .await?;
            let view: JsValue = sheet.create_view().map_err(|e| message(&e))?.into();
            let seen = t.bind(&looks_layout, &[view, smooth]);
            Ok(Self {
                life,
                lists,
                scene: Scene::default(),
                order: Vec::with_capacity(ORDERS + ROWS),
                sheet,
                world: round.1,
                groups: [place.1, seen, spots.1],
                ground: scene.1,
                steps: [bones_group.1, light_group.1],
                works,
                solid,
                spot,
                sun,
                own,
            })
        }

        /// What `scene` says goes to the card.
        pub fn write(&mut self, pools: &Pools) {
            let s = &self.scene;
            if s.is_empty() {
                return;
            }
            self.order.clear();
            self.order.extend(&s.orders);
            self.order.extend(&s.spots);
            pools.write(&self.own[ROWS_AT], 0, &s.rows);
            pools.write(&self.own[ORDERS_AT], 0, &self.order);
            pools.write(&self.own[ASKS_AT], 0, std::slice::from_ref(&s.asks));
            if !s.shapes().is_empty() {
                pools.write(&self.own[CASTS_AT], 0, std::slice::from_ref(&s.casts));
            }
        }
        /// Those who throw shadows, if there are any.
        fn sun(&self) -> Option<&Sun> {
            self.sun.as_ref().filter(|_| !self.scene.shapes().is_empty())
        }
        /// Bones and light, after the lists of what is seen are written. `shadows`: and what those fall on.
        pub fn prepare(&self, pass: &GpuComputePassEncoder, pools: &Pools, shadows: bool) {
            let many = self.scene.rows.len() as u32;
            if many == 0 {
                return;
            }
            pass.set_bind_group(0, Some(&self.ground));
            pass.set_bind_group(1, Some(&self.steps[0]));
            pass.set_pipeline(&self.works[0]);
            pass.dispatch_workgroups(many);
            if !self.scene.asks.is_empty() {
                pass.set_bind_group(1, Some(&self.steps[1]));
                pass.set_pipeline(&self.works[1]);
                pass.dispatch_workgroups_indirect_with_u32(&pools.steps.fill, 0);
                pass.set_pipeline(&self.works[2]);
                pass.dispatch_workgroups(1);
            }
            if let Some(sun) = self.sun().filter(|_| shadows) {
                pass.set_bind_group(1, Some(&sun.steps));
                pass.set_pipeline(&sun.none);
                pass.dispatch_workgroups(1);
                pass.set_pipeline(&sun.falls);
                pass.dispatch_workgroups_indirect_with_u32(&pools.steps.fill, 0);
            }
        }
        /// The nearest as the sun sees them, once their bones are there.
        pub fn lay(&self, encoder: &GpuCommandEncoder) {
            let Some(sun) = self.sun() else { return };
            let Ok(pass) = encoder.begin_render_pass(sun.pass.unchecked_ref()) else { return };
            pass.set_bind_group(0, Some(&self.world));
            pass.set_bind_group(1, Some(&self.groups[0]));
            pass.set_bind_group(2, Some(&self.groups[1]));
            pass.set_pipeline(&sun.into);
            self.shapes(&pass, self.scene.shapes());
            pass.end();
        }
        fn shapes(&self, pass: &GpuRenderPassEncoder, draws: &[Draw]) {
            pass.set_vertex_buffer(0, Some(&self.own[0]));
            pass.set_index_buffer(&self.own[1], GpuIndexFormat::Uint16);
            for (i, d) in (0u32..).zip(draws) {
                let l = self.lists[d.form as usize][d.level as usize];
                pass.draw_indexed_with_instance_count_and_first_index_and_base_vertex_and_first_instance(
                    l.many, 1, l.first, l.base as i32, i,
                );
            }
        }
        /// Their shadows and the spots under them, and then themselves.
        pub fn draw(&self, main: &GpuRenderPassEncoder, pools: &Pools, shadows: bool) {
            if self.scene.is_empty() {
                return;
            }
            if let Some(sun) = self.sun().filter(|_| shadows) {
                main.set_bind_group(0, Some(&sun.groups[0]));
                main.set_bind_group(1, Some(&sun.groups[1]));
                for pipeline in [&sun.under, &sun.shade] {
                    main.set_pipeline(pipeline);
                    main.draw_indirect_with_u32(&sun.falls_on, 0);
                }
            }
            let [place, seen, spots] = &self.groups;
            main.set_bind_group(0, Some(&self.world));
            main.set_bind_group(1, Some(spots));
            main.set_bind_group(2, Some(seen));
            let (first, many) = (
                self.scene.orders.len() as u32,
                self.scene.spots.len() as u32,
            );
            if many > 0 {
                main.set_pipeline(&self.spot);
                main.draw_with_instance_count_and_first_vertex_and_first_instance(
                    6, many, 0, first,
                );
            }
            main.set_bind_group(1, Some(place));
            main.set_pipeline(&self.solid);
            self.shapes(main, self.scene.draws());
            main.set_bind_group(0, Some(&pools.world));
            main.set_index_buffer(&pools.indices, GpuIndexFormat::Uint32);
        }
        /// How many of them the next picture has.
        pub fn many(&self) -> u32 {
            self.scene.rows.len() as u32
        }
        /// Triangles that the next picture draws of them.
        pub fn triangles(&self) -> u32 {
            let one = |d: &Draw| self.lists[d.form as usize][d.level as usize].many;
            self.scene.draws().iter().map(one).sum::<u32>() / 3
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_body_says_how_much_gloss_it_has() {
        assert_eq!(crate::crowd::code().matches(GLOSS[0]).count(), 1);
        assert_eq!(code(PLAIN).matches(GLOSS[1]).count(), 1);
    }
    #[test]
    fn no_more_than_there_is_room_for() {
        let mut scene = Scene::default();
        let one = Stands {
            look: 3,
            size: 0.7,
            feet: Vec3::ZERO,
            from_camera: Vec3::X,
            yaw: 0.0,
            space: 0,
            own: 0.0,
            talks: 0.0,
            mouth: 0.0,
            moments: &[Moment {
                which: 5,
                weight: 1.0,
            }],
        };
        for i in 0..ROWS + 9 {
            let row = scene.add(&one);
            assert_eq!(row.is_some(), i < ROWS);
            for _ in 0..3 {
                scene.draw(
                    row.unwrap_or(0),
                    0,
                    Draw {
                        form: 3,
                        level: 0,
                    },
                    Share::ALL,
                );
            }
            scene.spot(row.unwrap_or(0), 0, 1.0);
        }
        assert_eq!(scene.draws().len(), scene.orders.len());
        assert!(scene.orders.len() <= ORDERS && scene.spots.len() <= ROWS);
        let shape = Draw { form: 1, level: 2 };
        for i in 0..SUNS + 3 {
            assert_eq!(scene.shade(i as u32, &one, Vec3::Y, 1.0, shape), i < SUNS);
        }
        assert_eq!(scene.shapes(), [shape; SUNS]);
        scene.clear();
        assert!(scene.shapes().is_empty());
    }
    #[test]
    fn the_next_zones_people_are_not_drawn_with_the_last_ones_look() {
        let other = PLAIN.replace("0.0", "0.5");
        let [one, two, again] = [PLAIN, &other, PLAIN].map(names);
        assert!(one.iter().zip(&two).all(|(a, b)| a != b));
        assert_eq!(one, again);
    }
    #[test]
    fn a_shadow_goes_little_by_little() {
        assert_eq!([0.0, 26.0, 40.0, 60.0].map(|off| sun_share(off, SUN_TO)), [1.0, 1.0, 0.0, 0.0]);
        for i in 0..400 {
            let at = |i: i32| sun_share(i as f32 * 0.1, SUN_TO);
            assert!((0.0..0.02).contains(&(at(i) - at(i + 1))));
        }
    }
}
