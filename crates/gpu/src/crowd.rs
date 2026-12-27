//! Draws many bodies at once, all of one kind and one level in one call. Their bones are added up on the card from
//! the finished moments in `hero::Library`. It works next to `hero.rs`, whose shaders it uses: the few who stand
//! nearest are drawn there, as one's own body is.

use bytemuck::{Pod, Zeroable};
use glam::{Affine3A, Quat, Vec3};
use hero::{Hero, Library, MOMENTS, Moment};

use crate::hero::{PAINTS, Part};

/// Bodies of one kind at the most. Whoever is changing from one into another has a body of each kind.
pub const ROWS: usize = 256;
/// Places for the light of the ground, one for everybody whatever body they have.
pub const LIGHTS: usize = 200;
/// Whose light is looked for in one frame.
pub const ASKED: usize = 8;
/// The hero's levels that a crowd has, from the second on.
pub const LEVELS: usize = 3;
/// Everybody is in a list for each level of their body and of their board, or in none, and in one for the spot
/// under them.
const LISTS: usize = 2 * LEVELS + 1;
/// So many can be in all lists together. Whoever goes from one level into the next is in both.
const ORDERS: usize = ROWS * 4;
/// Metres below the feet in which the ground is looked for.
const DEEP: f32 = 9.0;

/// What works out the bones and the light: `crowd_bones`, `crowd_find` and `crowd_keep`.
pub fn steps_code() -> String {
    [
        include_str!("wgsl/world.wgsl"),
        crate::wgsl::FILL_ROW,
        include_str!("wgsl/hero_row.wgsl"),
        include_str!("wgsl/hero_crowd_row.wgsl"),
        include_str!("wgsl/hero_crowd_steps.wgsl"),
    ]
    .concat()
}
/// What draws them.
pub fn code() -> String {
    [
        include_str!("wgsl/world.wgsl"),
        include_str!("../../../packages/shader/prelude/helpers.wgsl"),
        include_str!("wgsl/shade.wgsl"),
        include_str!("wgsl/hero_row.wgsl"),
        include_str!("wgsl/hero_crowd_row.wgsl"),
        include_str!("wgsl/hero_crowd.wgsl"),
        include_str!("wgsl/hero.wgsl"),
        include_str!("wgsl/spirit.wgsl"),
    ]
    .concat()
}

/// Where one of them is, and what they are made of.
#[derive(Clone, Copy, Debug)]
pub struct Stands<'a> {
    /// The feet, in metres of the zone's cell and as seen from the camera.
    pub feet: Vec3,
    pub from_camera: Vec3,
    pub yaw: f32,
    pub space: u32,
    pub part: Part,
    /// All of it is turned so round its feet.
    pub turn: Quat,
    /// On a board: how far it still has to come from behind, 1 to 0, and radians of its wheel.
    pub board: Option<(f32, f32)>,
    pub moments: &'a [Moment],
}

/// `CrowdRow` in hero_crowd_row.wgsl.
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct CrowdRow {
    at: [f32; 4],
    rel: [f32; 4],
    change: [f32; 4],
    turn: [f32; 4],
    place: [u32; 4],
    board: [f32; 4],
    moments: [[u32; 2]; MOMENTS],
}
impl CrowdRow {
    pub fn new(s: &Stands) -> Self {
        let (sin, cos) = s.yaw.sin_cos();
        let (comes, wheel) = s.board.unwrap_or_default();
        let (round, on) = wheel.sin_cos();
        let mut moments = [[0; 2]; MOMENTS];
        for (to, m) in moments.iter_mut().zip(s.moments) {
            *to = [m.which, m.weight.to_bits()];
        }
        let many = s.moments.len().min(MOMENTS) as u32;
        Self {
            at: s.feet.extend(cos).into(),
            rel: s.from_camera.extend(sin).into(),
            change: [s.part.from, s.part.to, s.part.colours, s.part.light],
            turn: s.turn.into(),
            place: [s.space, many, s.board.is_some() as u32, 0],
            board: [comes, on, round, DEEP],
            moments,
        }
    }
    /// One of `bodies.rs`, who has no board: so tall, with that look, and with three numbers from 0 to 1 for its shading.
    pub(crate) fn looks_like(mut self, tall: f32, look: f32, small: [f32; 3]) -> Self {
        // A whole number below 2^24, which an f32 holds as it is.
        let bits = small.map(|v| (v.clamp(0.0, 1.0) * 255.0).round());
        self.board = [tall, look, bits[0] + bits[1] * 256.0 + bits[2] * 65536.0, DEEP];
        self
    }
    /// The light under it is looked for. `first`: nothing is known there yet.
    pub(crate) fn asks(&mut self, first: bool) {
        self.place[3] = first as u32;
    }
}

/// `CrowdKind` in hero_crowd_row.wgsl.
#[repr(C)]
#[derive(Clone, Copy, Debug, Pod, Zeroable)]
pub struct CrowdKind {
    low: [f32; 4],
    size: [f32; 4],
    heart: [f32; 4],
    face: [f32; 4],
    wheel: [f32; 4],
    axle: [f32; 4],
    on: [f32; 4],
    paints: [[f32; 4]; PAINTS],
}
impl CrowdKind {
    /// Of bodies that are nothing but bodies: no light, and no board.
    pub(crate) fn plain(low: Vec3, size: Vec3, bones: usize) -> Self {
        let none = [0.0, 0.0, 0.0, -1.0];
        Self {
            low: low.extend(bones as f32).into(),
            size: size.extend(0.0).into(),
            heart: [0.0; 4],
            face: none,
            wheel: none,
            axle: [0.0; 4],
            on: [-1.0, -1.0, 0.0, 0.0],
            paints: [[0.0; 4]; PAINTS],
        }
    }
    pub fn new(hero: &Hero) -> Self {
        let bone = |name: &str| hero.bones.iter().position(|b| b.name == name);
        let rest = |i: Option<usize>| i.map(|i| hero.bones[i].inverse.inverse());
        let place = |i: Option<usize>| rest(i).map_or(Vec3::ZERO, |m| m.translation.into());
        let number = |i: Option<usize>| i.map_or(-1.0, |i| i as f32);
        let spirit = crate::hero::is_spirit(hero);
        // The number of a bone may be 0, and that is one.
        let lights = |name| bone(name).filter(|_| spirit);
        let (heart, face, wheel) = (lights("heart"), lights("face"), bone("board wheel"));
        let axle = rest(wheel).map_or(Vec3::Z, |m| Vec3::from(m.matrix3.z_axis).normalize());
        let tall = if spirit { hero.tall } else { 0.0 };
        let mut paints = [[0.0; 4]; PAINTS];
        for (to, p) in paints.iter_mut().zip(&hero.paints) {
            *to = crate::hero::paint(p);
        }
        Self {
            low: hero.low.extend(hero.bones.len() as f32).into(),
            size: hero.size.extend(0.0).into(),
            heart: place(heart).extend(tall).into(),
            face: place(face).extend(number(face)).into(),
            wheel: place(wheel).extend(number(wheel)).into(),
            axle: axle.extend(0.0).into(),
            on: [number(heart), number(bone("board")), 0.0, 0.0],
            paints,
        }
    }
}

/// `CrowdAsks` in hero_crowd_steps.wgsl: whose light to look for.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, Pod, Zeroable)]
pub struct Asks {
    many: [u32; 4],
    rows: [u32; ASKED],
    lights: [u32; ASKED],
}
impl Asks {
    #[cfg(any(target_arch = "wasm32", feature = "native"))]
    pub(crate) fn is_empty(&self) -> bool {
        self.many[0] == 0
    }
    /// False: there are enough for this frame.
    pub(crate) fn add(&mut self, row: u32, light: u32) -> bool {
        let n = self.many[0] as usize;
        if n == ASKED {
            return false;
        }
        (self.rows[n], self.lights[n]) = (row, light);
        self.many[0] += 1;
        true
    }
}
/// Bytes of `CrowdFound` for all of them, 255 at first, and of what is kept for everybody.
pub const FOUND: usize = 24 * ASKED;
pub const KEPT: usize = crate::hero::KEPT * LIGHTS;

/// Which part of a pattern of pixels a body has, 0 to 1: what goes from one level into another shares it with it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Share {
    pub from: f32,
    pub to: f32,
}
impl Share {
    pub const ALL: Self = Self { from: 0.0, to: 1.0 };
    /// Only the first so much of the whole pattern, for somebody who fades.
    pub fn of(self, shows: f32) -> Self {
        Self {
            from: self.from * shows,
            to: self.to * shows,
        }
    }
    /// Who is drawn, as `crowd_order` in hero_crowd.wgsl has it.
    pub(crate) fn word(self, row: u32, light: u32) -> u32 {
        row | (light << 9) | self.bits()
    }
    fn bits(self) -> u32 {
        let part = |v: f32| (v.clamp(0.0, 1.0) * 127.0 + 0.5) as u32;
        (part(self.from) << 17) | (part(self.to) << 24)
    }
}

/// All bodies of one kind in a frame. Its lists have all their room from the start.
#[derive(Clone, Debug)]
pub struct Crowd {
    rows: Vec<CrowdRow>,
    lists: [Vec<u32>; LISTS],
    asks: Asks,
}
impl Default for Crowd {
    fn default() -> Self {
        Self {
            rows: Vec::with_capacity(ROWS),
            lists: std::array::from_fn(|_| Vec::with_capacity(ROWS)),
            asks: Asks::default(),
        }
    }
}
impl Crowd {
    pub fn clear(&mut self) {
        self.rows.clear();
        self.lists.iter_mut().for_each(Vec::clear);
        self.asks = Asks::default();
    }
    pub fn rows(&self) -> &[CrowdRow] {
        &self.rows
    }

    /// The number of the body's row. None: there is no room.
    pub fn add(&mut self, s: &Stands) -> Option<u32> {
        if self.rows.len() == ROWS {
            return None;
        }
        self.rows.push(CrowdRow::new(s));
        Some(self.rows.len() as u32 - 1)
    }
    /// Draws that body in the level, and its board if it is to have one.
    pub fn draw(&mut self, row: u32, light: u32, level: usize, share: Share, board: bool) {
        let word = row | (light << 9) | share.bits();
        let own = [Some(level), board.then_some(LEVELS + level)];
        for list in own.into_iter().flatten() {
            if self.lists[list].len() < ROWS {
                self.lists[list].push(word);
            }
        }
    }
    /// And the spot under its feet, so dark.
    pub fn spot(&mut self, row: u32, light: u32, dark: f32) {
        let share = Share {
            from: 0.0,
            to: dark,
        };
        let list = &mut self.lists[LISTS - 1];
        if list.len() < ROWS {
            list.push(row | (light << 9) | share.bits());
        }
    }
    /// Looks for the light under it. `first`: nothing is known there yet. False: it isn't their turn.
    pub fn ask(&mut self, row: u32, light: u32, first: bool) -> bool {
        let n = self.asks.many[0] as usize;
        if n == ASKED {
            return false;
        }
        (self.asks.rows[n], self.asks.lights[n]) = (row, light);
        self.asks.many[0] += 1;
        self.rows[row as usize].place[3] = first as u32;
        true
    }

    /// All lists in one, and where each lies in it.
    pub fn order(&self, all: &mut Vec<u32>) -> [std::ops::Range<u32>; LISTS] {
        all.clear();
        std::array::from_fn(|i| {
            let first = all.len() as u32;
            let room = ORDERS - all.len();
            all.extend(self.lists[i].iter().take(room));
            first..all.len() as u32
        })
    }
    pub fn asks(&self) -> &Asks {
        &self.asks
    }
}

/// Moments that are worked out in one frame, until all are there. A hero has about 800, and nobody sees one before.
const A_FRAME: usize = 64;
/// Bytes that one body's bones take up on the card.
pub fn bytes_of_bones(hero: &Hero) -> usize {
    (hero.bones.len() * 3 + 2) * 16
}
/// The levels that the lists stand for, and whether that is of the board.
pub fn level_of(list: usize) -> Option<(bool, usize)> {
    (list < 2 * LEVELS).then_some((list >= LEVELS, list % LEVELS + 1))
}

/// How the library gets to the card without holding up a frame.
pub struct Filling {
    pub library: Library,
    /// Of a mount: where its seat is in each moment.
    pub seats: Vec<Affine3A>,
    done: usize,
    some: Vec<hero::Matrix>,
}
impl Filling {
    pub fn new(hero: &Hero) -> Self {
        Self {
            library: Library::new(hero),
            seats: Vec::new(),
            done: 0,
            some: Vec::with_capacity(A_FRAME * hero.bones.len()),
        }
    }
    /// All of it is there.
    pub fn whole(&self) -> bool {
        self.done == self.library.len()
    }
    /// The next few, and the place of the first among all matrices.
    pub fn next(&mut self, hero: &Hero) -> Option<(usize, &[hero::Matrix])> {
        if self.whole() {
            return None;
        }
        let to = (self.done + A_FRAME).min(self.library.len());
        self.some.clear();
        self.library.fill(hero, self.done..to, &mut self.some);
        let each = self.some.chunks(hero.bones.len());
        self.seats
            .extend(each.map_while(|bones| hero::seat_in(hero, bones)));
        let at = self.done * hero.bones.len();
        self.done = to;
        Some((at, &self.some))
    }
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use card::{CrowdPainter, Parts};

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod card {
    use super::*;
    use crate::device::Gpu;
    use crate::gently::Order;
    use crate::hero::{
        COMPUTE, FRAGMENT, HeroPainter, Kind, Maker, VERTEX, all, corner, filled, whole,
    };
    use crate::js::{list, message, obj, set};
    use crate::pipelines::{blend_add, depth_state};
    use crate::pools::{COPY_DST, Pools, STORAGE, UNIFORM, buffer};
    use hero::Saddle;
    use js_sys::Object;
    use std::rc::Rc;
    use wasm_bindgen::prelude::*;
    use web_sys::{
        GpuBindGroup, GpuBuffer, GpuComputePassEncoder, GpuComputePipeline, GpuIndexFormat,
        GpuRenderPassEncoder, GpuRenderPipeline,
    };

    /// All bodies of one kind on the card.
    pub struct CrowdPainter {
        kind: Rc<Kind>,
        /// Who is there in this frame.
        pub crowd: Crowd,
        filling: Filling,
        order: Vec<u32>,
        lists: [std::ops::Range<u32>; LISTS],
        rows: GpuBuffer,
        moments: GpuBuffer,
        orders: GpuBuffer,
        asks: GpuBuffer,
        lights: Rc<Lights>,
        /// Of nobody else: they go with it.
        own: [GpuBuffer; 3],
        /// The world, all of one kind, and their picture, as drawing wants them. And for the steps before.
        groups: [GpuBindGroup; 3],
        scene: GpuBindGroup,
        steps: [GpuBindGroup; 2],
        /// `crowd_bones`, `crowd_find` and `crowd_keep`.
        works: [GpuComputePipeline; 3],
        solid: GpuRenderPipeline,
        spot: GpuRenderPipeline,
        /// Only a spirit has these: its depth, and its light over what is behind it.
        light: Option<[GpuRenderPipeline; 2]>,
    }

    /// The browser would keep them until it tidies up, and that may take minutes.
    impl Drop for CrowdPainter {
        fn drop(&mut self) {
            let all = [&self.rows, &self.moments, &self.orders, &self.asks];
            all.into_iter()
                .chain(&self.own)
                .for_each(GpuBuffer::destroy);
        }
    }

    /// The light of the ground under everybody. All crowds have the same.
    struct Lights(GpuBuffer);
    impl Drop for Lights {
        fn drop(&mut self) {
            self.0.destroy();
        }
    }

    /// Its buffers, before the pipelines are there.
    pub struct Parts {
        make: Maker,
        kind: Rc<Kind>,
        world: [GpuBuffer; 8],
        pages_on: Option<GpuBuffer>,
        lights: Rc<Lights>,
        own: [GpuBuffer; 7],
    }

    impl Parts {
        /// `other`: the crowd of any other kind, if one is there. All keep everybody's light in one place.
        pub fn new(
            gpu: &Gpu,
            pools: &Pools,
            like: &HeroPainter,
            other: Option<&CrowdPainter>,
        ) -> Result<Self, String> {
            let kind = like.kind().clone();
            let empty = |name, bytes: usize, usage| {
                let bytes = bytes.next_multiple_of(16) as u64;
                buffer(gpu, name, bytes, usage | COPY_DST)
            };
            let bones = kind.hero.bones.len() * size_of::<hero::Matrix>();
            let moments = Library::new(&kind.hero).len() * bones;
            let what = CrowdKind::new(&kind.hero);
            let what = bytemuck::bytes_of(&what);
            let lights = match other {
                Some(o) => o.lights.clone(),
                None => Rc::new(Lights(empty("light of a crowd", KEPT, STORAGE)?)),
            };
            let own = [
                filled(gpu, pools, "kind of a crowd", what, UNIFORM)?,
                empty("crowd", ROWS * size_of::<CrowdRow>(), STORAGE)?,
                empty("moments of a crowd", moments, STORAGE)?,
                empty(
                    "bones of a crowd",
                    ROWS * bytes_of_bones(&kind.hero),
                    STORAGE,
                )?,
                filled(gpu, pools, "ground under a crowd", &[255; FOUND], STORAGE)?,
                empty("whose light", size_of::<Asks>(), UNIFORM)?,
                empty("order of a crowd", ORDERS * 4, STORAGE)?,
            ];
            Ok(Self {
                make: Maker::new(gpu),
                kind,
                world: pools.for_a_crowd(),
                pages_on: pools.pages_on.clone(),
                lights,
                own,
            })
        }
    }

    impl CrowdPainter {
        /// Compiles its pipelines. It takes some frames, and holds none of them up.
        pub async fn new(parts: Parts) -> Result<Self, String> {
            let Parts {
                make: t,
                kind,
                world:
                    [
                        frame,
                        pages,
                        seen_lists,
                        seen,
                        instances,
                        zones,
                        live,
                        lamps,
                    ],
                pages_on,
                lights,
                own: [what, rows, moments, bones, found, asks, orders],
            } = parts;
            let reads = || obj(&[("type", "read-only-storage".into())]);
            let writes = || obj(&[("type", "storage".into())]);
            let plain = Object::new;
            let both = VERTEX | FRAGMENT;
            // The number in the group, who reads it, what it is, and the buffer.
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
                let layout = t
                    .device
                    .create_bind_group_layout(d.unchecked_ref())
                    .map_err(|e| message(&e))?;
                let one =
                    |(n, _, _, b): &Part| obj(&[("binding", (*n).into()), ("resource", whole(b))]);
                let entries: Vec<Object> = parts.iter().map(one).collect();
                let d = obj(&[("layout", (&layout).into()), ("entries", all(&entries))]);
                Ok::<_, String>((layout, t.device.create_bind_group(d.unchecked_ref())))
            };
            // Only what a body reads of the world: all of it would be more buffers than a card allows.
            let world = group(&[
                (0, both, plain(), &frame),
                (5, both, reads(), &zones),
                (7, FRAGMENT, reads(), &live),
                (14, FRAGMENT, reads(), &lamps),
            ])?;
            let place = group(&[
                (0, both, plain(), &what),
                (1, both, reads(), &rows),
                (2, both, reads(), &bones),
                (3, both, reads(), &lights.0),
                (4, VERTEX, reads(), &orders),
            ])?;
            let mut scene = vec![
                (0, COMPUTE, plain(), &frame),
                (1, COMPUTE, reads(), &pages),
                (3, COMPUTE, reads(), &seen_lists),
                (4, COMPUTE, reads(), &seen),
                (5, COMPUTE, reads(), &instances),
            ];
            scene.extend(pages_on.iter().map(|b| (crate::wgsl::PAGES_ON, COMPUTE, reads(), b)));
            let scene = group(&scene)?;
            let bones_group = group(&[
                (0, COMPUTE, plain(), &what),
                (1, COMPUTE, reads(), &rows),
                (2, COMPUTE, reads(), &moments),
                (3, COMPUTE, writes(), &bones),
            ])?;
            let light_group = group(&[
                (1, COMPUTE, reads(), &rows),
                (4, COMPUTE, writes(), &lights.0),
                (5, COMPUTE, writes(), &found),
                (6, COMPUTE, plain(), &asks),
            ])?;
            let looks_layout = t.layout(&[
                (FRAGMENT, "texture", plain()),
                (FRAGMENT, "sampler", plain()),
            ])?;
            let looks = t.bind(&looks_layout, &kind.seen);

            let (code, corner) = (code(), corner());
            let draws = [&world.0, &place.0, &looks_layout];
            let order = |name: &'static str, [vertex, entry]: [&str; 2], depth, target: Object| {
                let v = obj(&[("entryPoint", vertex.into())]);
                if vertex != "vs_crowd_spot" {
                    set(&v, "buffers", &list(&[&corner]));
                }
                let f = obj(&[("entryPoint", entry.into()), ("targets", list(&[&target]))]);
                let samples = obj(&[("count", t.samples.into())]);
                let d = obj(&[
                    ("vertex", (&v).into()),
                    ("fragment", (&f).into()),
                    ("depthStencil", depth),
                    ("multisample", samples.into()),
                    ("layout", t.layouts(&draws)),
                ]);
                let (t, code) = (&t, &code);
                Order::new(name, move || {
                    let m = t.module(code);
                    [&v, &f].into_iter().for_each(|s| set(s, "module", &m));
                    t.start(&d, m)
                })
            };
            let blended = |from, to| {
                let blend = obj(&[
                    ("color", blend_add(from, to).into()),
                    ("alpha", blend_add("zero", "one").into()),
                ]);
                obj(&[("format", t.light.into()), ("blend", blend.into())])
            };
            let step = |name: &'static str, own| {
                let (t, layouts) = (&t, t.layouts(&[&scene.0, own]));
                Order::new(name, move || {
                    let m = t.module(&steps_code());
                    let step = obj(&[("module", (&m).into()), ("entryPoint", name.into())]);
                    let d = obj(&[("layout", layouts), ("compute", step.into())]);
                    let p = t.device.create_compute_pipeline_async(d.unchecked_ref());
                    (p.unchecked_into(), m)
                })
            };
            let solid = obj(&[("format", t.light.into())]);
            let nothing = obj(&[("format", t.light.into()), ("writeMask", 0.into())]);
            let mut jobs = vec![
                step("crowd_bones", &bones_group.0),
                step("crowd_find", &light_group.0),
                step("crowd_keep", &light_group.0),
                order(
                    "crowd",
                    ["vs_crowd", "fs_crowd"],
                    depth_state(true, "greater").into(),
                    solid,
                ),
                order(
                    "under a crowd",
                    ["vs_crowd_spot", "fs_crowd_spot"],
                    depth_state(false, "greater").into(),
                    blended("zero", "src"),
                ),
            ];
            let spirit = crate::hero::is_spirit(&kind.hero);
            if spirit {
                jobs.push(order(
                    "depth of a crowd of spirits",
                    ["vs_crowd_spirit", "fs_crowd_spirit_depth"],
                    depth_state(true, "greater").into(),
                    nothing,
                ));
                jobs.push(order(
                    "crowd of spirits",
                    ["vs_crowd_spirit", "fs_crowd_spirit"],
                    depth_state(false, "equal").into(),
                    blended("one", "one-minus-src-alpha"),
                ));
            }
            let mut done = t.one_by_one(jobs).await?.into_iter();
            let mut any = || done.next().expect_throw("as many pipelines as orders");
            let works = [any(), any(), any()].map(JsCast::unchecked_into);
            let (solid, spot) = (any().unchecked_into(), any().unchecked_into());
            let light = spirit.then(|| [any().unchecked_into(), any().unchecked_into()]);
            Ok(Self {
                filling: Filling::new(&kind.hero),
                kind,
                crowd: Crowd::default(),
                order: Vec::with_capacity(ORDERS),
                lists: Default::default(),
                rows,
                moments,
                orders,
                asks,
                lights,
                own: [what, bones, found],
                groups: [world.1, place.1, looks],
                scene: scene.1,
                steps: [bones_group.1, light_group.1],
                works,
                solid,
                spot,
                light,
            })
        }

        /// What says who is there in the next frame. None until all moments are on the card.
        pub fn parts(&mut self) -> Option<(&Hero, &Library, &mut Crowd)> {
            let there = self.filling.whole();
            there.then_some((&self.kind.hero, &self.filling.library, &mut self.crowd))
        }
        /// Brings some more of the moments to the card, until all are there.
        pub fn fill(&mut self, pools: &Pools) {
            if let Some((at, some)) = self.filling.next(&self.kind.hero) {
                pools.write(&self.moments, at as u32, some);
            }
        }
        /// The same for mounts: their moments, where the seat is in each, and who is there.
        pub fn herd(&mut self) -> Option<(&Library, &[Affine3A], &mut Crowd)> {
            let Filling { library, seats, .. } = &self.filling;
            let there = self.filling.whole() && seats.len() == library.len();
            there.then_some((library, seats, &mut self.crowd))
        }
        /// From now on these bodies can be seen on a mount of that kind, which stands like that. All of its own
        /// moments must be there.
        pub fn seat(&mut self, pools: &Pools, kind: usize, saddle: &Saddle) {
            let (hero, mut some) = (&self.kind.hero, Vec::new());
            let first = self.filling.library.seat(hero, kind, saddle, &mut some);
            let at = first * hero.bones.len();
            pools.write(&self.moments, at as u32, &some);
        }
        /// What to say if it lacks light levels for those far away.
        pub fn heavy(&self) -> Option<String> {
            self.kind.hero.lacks_levels(1 + LEVELS)
        }
        /// None until all moments are on the card.
        pub fn library(&self) -> Option<&Library> {
            self.filling.whole().then_some(&self.filling.library)
        }

        /// What `crowd` says goes to the card.
        pub fn write(&mut self, pools: &Pools) {
            if self.crowd.rows().is_empty() {
                return;
            }
            self.lists = self.crowd.order(&mut self.order);
            pools.write(&self.rows, 0, self.crowd.rows());
            pools.write(&self.orders, 0, &self.order);
            pools.write(&self.asks, 0, std::slice::from_ref(self.crowd.asks()));
        }

        pub fn is_there(&self) -> bool {
            !self.crowd.rows().is_empty()
        }
        /// Bones and light, after the lists of what is seen are written.
        pub fn prepare(&self, pass: &GpuComputePassEncoder, pools: &Pools) {
            let many = self.crowd.rows().len() as u32;
            if many == 0 {
                return;
            }
            pass.set_bind_group(0, Some(&self.scene));
            pass.set_bind_group(1, Some(&self.steps[0]));
            pass.set_pipeline(&self.works[0]);
            pass.dispatch_workgroups(many);
            if self.crowd.asks().many[0] > 0 {
                pass.set_bind_group(1, Some(&self.steps[1]));
                pass.set_pipeline(&self.works[1]);
                pass.dispatch_workgroups_indirect_with_u32(&pools.steps.fill, 0);
                pass.set_pipeline(&self.works[2]);
                pass.dispatch_workgroups(1);
            }
        }

        /// The lists of bodies or of boards, or that of the spots.
        fn lists(
            &self,
            pass: &GpuRenderPassEncoder,
            pipeline: &GpuRenderPipeline,
            boards: Option<bool>,
        ) {
            pass.set_pipeline(pipeline);
            for (list, who) in self.lists.iter().enumerate() {
                let many = who.end - who.start;
                if many == 0 {
                    continue;
                }
                match (level_of(list), boards) {
                    (None, None) => {
                        pass.draw_with_instance_count_and_first_vertex_and_first_instance(
                            6, many, 0, who.start,
                        );
                    }
                    (Some((board, level)), Some(own)) if board == own => {
                        if let Some(l) = self.kind.hero.nth_level(board, level) {
                            let (first, end) = (l.indexes.start, l.indexes.end);
                            pass.draw_indexed_with_instance_count_and_first_index_and_base_vertex_and_first_instance(
                                end - first, many, first, 0, who.start,
                            );
                        }
                    }
                    _ => {}
                }
            }
        }
        /// Sets its groups and buffers, and then the world's again.
        fn with(&self, main: &GpuRenderPassEncoder, pools: &Pools, draw: impl FnOnce()) {
            for (n, group) in (0..).zip(&self.groups) {
                main.set_bind_group(n, Some(group));
            }
            main.set_vertex_buffer(0, Some(&self.kind.corners));
            main.set_index_buffer(&self.kind.indexes, GpuIndexFormat::Uint16);
            draw();
            main.set_bind_group(0, Some(&pools.world));
            main.set_index_buffer(&pools.indices, GpuIndexFormat::Uint32);
        }
        /// The spots, and all that is solid. When: as `HeroPainter::draw`.
        pub fn draw(&self, main: &GpuRenderPassEncoder, pools: &Pools) {
            if self.crowd.rows().is_empty() {
                return;
            }
            self.with(main, pools, || {
                self.lists(main, &self.spot, None);
                self.lists(main, &self.solid, Some(true));
                if self.light.is_none() {
                    self.lists(main, &self.solid, Some(false));
                }
            });
        }
        /// Spirits, after the sky.
        pub fn draw_light(&self, main: &GpuRenderPassEncoder, pools: &Pools) {
            let there = !self.crowd.rows().is_empty();
            if let Some(both) = self.light.as_ref().filter(|_| there) {
                self.with(main, pools, || {
                    for pipeline in both {
                        self.lists(main, pipeline, Some(false));
                    }
                });
            }
        }
    }
}
