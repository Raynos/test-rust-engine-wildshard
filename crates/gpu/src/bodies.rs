//! Draws whatever lives in a zone. Every one may have a shape of its own, but all are drawn with one pipeline out of the
//! same few buffers, and the zone's own text says what colour they are. What adds up their bones, looks for the light of
//! the ground is the crowd's: `crowd.rs`.
//!
//! The nearest throw the sun's shadow, on whatever of the zone it falls, as one's own hero does: `Casts`. Low graphics have
//! none of it. Everybody has a soft spot under their feet.
//!
//! One zone's life is here at a time, and no file may be larger than `MOST`, so the memory doesn't grow with the world.
//!
//! Phones have a file of their own, `format::life::lite`: the picture in the card's own blocks, movements in a quarter of the
//! room, and of the finer shapes only those of whoever is near, each in a seat. All of it is made at once and never grows.

use crate::crowd::{CrowdKind, CrowdRow, Share};
use actors::Moment;
use bytemuck::{Pod, Zeroable};
use format::life::lite::{Head, Lite};
use format::life::{BOX, Body, CORNER, Life, Moves, Shown};
#[cfg(any(test, target_arch = "wasm32", feature = "native"))]
use format::life::List;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
use format::life::{LEVELS, Look};
use glam::Vec3;

/// Bodies in the picture at the most, and as many of them on a phone.
pub const ROWS: usize = 160;
pub const ROWS_OF_A_PHONE: usize = 96;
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
    /// The size of a person whose shadow needs as much room: `Form::shadow_of`.
    pub shadow: f32,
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
    /// For phones: what the card calls each moment, `Lite::moments`. Empty: they go by their numbers.
    moments: Vec<u32>,
    /// `ROWS`, or as many as a phone has.
    most: usize,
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
            moments: Vec::new(),
            most: ROWS,
        }
    }
}
impl Scene {
    /// How many bodies there is room for.
    pub fn most(&self) -> usize {
        self.most
    }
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
        if self.rows.len() == self.most {
            return None;
        }
        let mut moments = [hero::Moment {
            which: 0,
            weight: 0.0,
        }; 6];
        let many = s.moments.len().min(moments.len());
        for (to, m) in moments.iter_mut().zip(s.moments) {
            (to.which, to.weight) = (self.moments.get(m.which as usize).copied().unwrap_or(m.which), m.weight);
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
        if self.draws.len() < self.most * 2 {
            self.orders.push(share.word(row, light));
            self.draws.push(draw);
        }
    }
    /// And the shade under it, so dark.
    pub fn spot(&mut self, row: u32, light: u32, dark: f32) {
        if self.spots.len() < self.most {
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
        self.casts.to[k] = to_sun.extend(s.shadow).into();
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
        let there = self.asks.add(row, light, &self.rows[row as usize]);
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
    /// Without the movements.
    pub shown: Shown,
    pub moves: Moves<Vec<u8>>,
    /// It is a file for phones.
    pub lite: Option<Lite>,
    /// Corners and indexes, where another worker has unpacked them: `shown.body` has none then.
    #[cfg(any(target_arch = "wasm32", feature = "native"))]
    pub large: Option<Large>,
}
/// Bytes that lie outside of this worker's own memory, which never gets smaller again.
#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub struct Large {
    /// Corners, then indexes.
    pub bytes: [js_sys::Uint8Array; 2],
    /// What `Read::sort` said there.
    full: Option<Vec<u32>>,
}
#[cfg(any(target_arch = "wasm32", feature = "native"))]
impl Read {
    /// What stands beside the large parts on the way to another worker. Sorts the indexes, so it comes before those are taken.
    pub fn numbers(&mut self) -> Vec<f64> {
        let full = self.sort();
        let Body { low, bones, lists, .. } = &self.shown.body;
        let mut all: Vec<f64> = low.iter().map(|&v| f64::from(v)).collect();
        all.push(f64::from(*bones));
        all.extend(self.moves.parted().1.map(f64::from));
        all.extend([lists.len() as f64, full.as_ref().map_or(0, Vec::len) as f64]);
        all.extend(lists.iter().flat_map(|l| [l.base, l.first, l.many]).map(f64::from));
        all.extend(full.into_iter().flatten().map(f64::from));
        all
    }
    /// There: `file` once more, for all that is small, and what `numbers` said.
    pub fn joined(file: &[u8], numbers: &[f64], moves: Vec<u8>, bytes: [js_sys::Uint8Array; 2]) -> Result<Self, String> {
        let short = || "what a loader made of a crowd ends early".to_owned();
        let (head, rest) = numbers.split_first_chunk::<14>().ok_or_else(short)?;
        let n = |i: usize| head[i] as u32;
        let (lists, full) = rest.split_at_checked(n(12) as usize * 3).filter(|r| r.1.len() == n(13) as usize).ok_or_else(short)?;
        let (life, mut shown) = Life::without_bodies(file).map_err(|e| e.to_string())?;
        shown.body.low = [0, 1, 2].map(|i| head[i] as f32);
        shown.body.bones = n(3);
        shown.body.lists = lists.as_chunks::<3>().0.iter().map(|l| List { base: l[0] as u32, first: l[1] as u32, many: l[2] as u32 }).collect();
        let whole = life.forms.iter().all(|f| f.levels.iter().all(|&l| (l as usize) < shown.body.lists.len()));
        whole.then_some(()).ok_or_else(short)?;
        let planes = std::array::from_fn(|i| n(4 + i));
        let moves = Moves::joined(moves, planes, &life.moments(), n(3)).map_err(|e| e.to_string())?;
        let full = (!full.is_empty()).then(|| full.iter().map(|&v| v as u32).collect());
        Ok(Self { life, shown, moves, lite: None, large: Some(Large { bytes, full }) })
    }
}
impl Read {
    pub fn new(file: &[u8]) -> Result<Self, String> {
        if file.len() > MOST {
            return Err(format!("{} bytes of life are too many", file.len()));
        }
        let (life, shown, moves) = Life::open(file).map_err(|e| e.to_string())?;
        Ok(Self {
            life,
            shown,
            moves,
            lite: None,
            #[cfg(any(target_arch = "wasm32", feature = "native"))]
            large: None,
        })
    }
    /// A `.wslite`.
    pub fn lite(file: &[u8]) -> Result<Self, String> {
        if file.len() > MOST {
            return Err(format!("{} bytes of life are too many", file.len()));
        }
        let (life, shown, lite, moves) = Lite::open(file).map_err(|e| e.to_string())?;
        Ok(Self {
            life,
            shown,
            moves,
            lite: Some(lite),
            #[cfg(any(target_arch = "wasm32", feature = "native"))]
            large: None,
        })
    }
    /// How many of each list's indexes come before its first triangle that may have holes, for a zone that says which may:
    /// those go to the end of their list. Phones draw everybody in one way, and so does any zone that says nothing.
    #[cfg(any(target_arch = "wasm32", feature = "native"))]
    fn sort(&mut self) -> Option<Vec<u32>> {
        if let Some(large) = &self.large {
            return large.full.clone();
        }
        let holes = holes(&self.shown.code).filter(|_| self.lite.is_none())?;
        let Body { corners, indexes, lists, .. } = &mut self.shown.body;
        Some(lists.iter().map(|l| sorted(corners, indexes, *l, holes)).collect())
    }
    /// The triangles of each form's levels. Those of a seat aren't there yet.
    #[cfg(any(target_arch = "wasm32", feature = "native"))]
    fn lists(&self) -> Vec<[List; LEVELS]> {
        let here = |level: usize| self.lite.is_none() || level == LEVELS - 1;
        let list = |f: &format::life::Form, level: usize| match here(level) {
            true => self.shown.body.lists[f.levels[level] as usize],
            false => List::default(),
        };
        self.life.forms.iter().map(|f| std::array::from_fn(|l| list(f, l))).collect()
    }
}

/// Buffers of their own, in the order of `rooms`.
const OWN: usize = 12;
#[cfg(any(target_arch = "wasm32", feature = "native"))]
const MOMENTS_AT: usize = 6;
/// Bytes of each. `rows`: bodies in the picture, `many`: corners and indexes, `moments`: bytes of those.
fn rooms(life: &Life, rows: usize, bones: u32, many: [usize; 2], moments: usize) -> [usize; OWN] {
    [
        many[0] * CORNER,
        many[1] * 2,
        size_of::<CrowdKind>(),
        rows * size_of::<CrowdRow>(),
        rows * 4 * 4,
        size_of::<crate::crowd::Asks>(),
        moments,
        rows * (bones as usize * 3 + 2) * 16,
        crate::crowd::KEPT,
        crate::crowd::FOUND,
        size_of_val(&life.looks[..]),
        size_of::<Casts>(),
    ]
    .map(|bytes| bytes.max(16).next_multiple_of(16))
}
/// Corners and indexes of a phone's file with all its seats. `far`: those that are always there. Indexes are two bytes
/// each, and the card is written four at a time.
fn seated(head: &Head, far: [usize; 2]) -> [usize; 2] {
    [far[0], far[1].next_multiple_of(2)].into_iter().enumerate().fold([0; 2], |mut all, (k, far)| {
        let seats = head.room.iter().zip(head.seats).map(|(room, seats)| room[k].next_multiple_of(2) as usize * seats as usize);
        all[k] = far + seats.sum::<usize>();
        all
    })
}
/// The first corner and index of a seat.
#[cfg(any(test, target_arch = "wasm32", feature = "native"))]
fn seat_at(head: &Head, far: [usize; 2], kind: usize, seat: usize) -> [usize; 2] {
    let before = if kind == format::life::lite::FINE { [seat, 0] } else { [head.seats[0] as usize, seat] };
    seated(&Head { seats: before.map(|s| s as u32), ..*head }, far)
}
/// Bytes that a phone's card holds, but for the movements and the picture. `far`: corners and indexes that are always there.
pub fn few_on_card(life: &Life, head: &Head, bones: u32, far: (usize, usize)) -> usize {
    rooms(life, ROWS_OF_A_PHONE, bones, seated(head, [far.0, far.1]), 0).iter().sum()
}
/// `crowd::steps_code` for a phone's movements.
pub fn few_steps_code() -> String {
    let code = FEW.iter().fold(crate::crowd::steps_code(), |code, [from, to]| code.replacen(from, to, 1));
    code + include_str!("wgsl/bodies_few.wgsl")
}
/// The same for a computer's, which have four words for each bone.
pub fn tight_steps_code() -> String {
    let code = TIGHT.iter().chain(&FEW[2..]).fold(crate::crowd::steps_code(), |code, [from, to]| code.replacen(from, to, 1));
    code + include_str!("wgsl/bodies_tight.wgsl")
}
const TIGHT: [[&str; 2]; 2] = [
    ["var<storage, read> crowd_moments: array<vec4f>;", "var<storage, read> tight_moments: array<vec4u>;"],
    ["let first_of = (moment.x * bones + bone) * 3u;", "let few = tight_bone(moment.x * bones + bone);"],
];
const FEW: [[&str; 2]; 3] = [
    ["var<storage, read> crowd_moments: array<vec4f>;", "var<storage, read> few_moments: array<u32>;"],
    ["let first_of = (moment.x * bones + bone) * 3u;", "let few = few_bone(moment.x, bone);"],
    [
        "m.x += crowd_moments[first_of] * weight;
    m.y += crowd_moments[first_of + 1u] * weight;
    m.z += crowd_moments[first_of + 2u] * weight;",
        "m.x += few.x * weight;
    m.y += few.y * weight;
    m.z += few.z * weight;",
    ],
];
/// What a zone's text says of its people, for all of them: `const BODY_HOLES = 32u;` are the bits of a corner's kind without
/// which `there` is never false.
fn holes(shading: &str) -> Option<u16> {
    let rest = shading.split_once("const BODY_HOLES = ")?.1;
    rest.split_once("u;")?.0.parse().ok()
}
/// `const BODY_LIT = true;`: whatever it gives is black metal without gloss, and all its light is `glow`.
fn is_lit(shading: &str) -> bool {
    shading.contains("const BODY_LIT = true;")
}
/// Triangles with such a corner go to the end of their list, and else the order stays. How many indexes are before them.
#[cfg(any(test, target_arch = "wasm32", feature = "native"))]
fn sorted(corners: &[u8], indexes: &mut [u16], list: List, holes: u16) -> u32 {
    let own = &mut indexes[list.first as usize..][..list.many as usize];
    let may = |v: &u16| {
        let at = (list.base as usize + *v as usize) * CORNER + KIND_AT;
        u16::from_le_bytes([corners[at], corners[at + 1]]) & holes != 0
    };
    let (some, whole): (Vec<[u16; 3]>, Vec<_>) = own.as_chunks::<3>().0.iter().copied().partition(|t| t.iter().any(may));
    own.iter_mut().zip(whole.iter().chain(&some).flatten()).for_each(|(to, v)| *to = *v);
    whole.len() as u32 * 3
}
/// Where a corner keeps its kind, in bytes: the last of the four numbers of its place.
#[cfg(any(test, target_arch = "wasm32", feature = "native"))]
const KIND_AT: usize = 6;
/// What a zone's own text is compiled into: `Maker::one_by_one` keeps that by its name for whoever comes later, so the text
/// is in there. The bodies, those in the sun, and their shadows: the depth and the dark.
#[cfg(any(test, target_arch = "wasm32", feature = "native"))]
fn names(shading: &str) -> [String; 5] {
    let next = |h: u32, b: u8| (h ^ b as u32).wrapping_mul(0x0100_0193);
    let mark = shading.bytes().fold(0x811c_9dc5, next);
    ["bodies", "bodies in the sun", "under bodies' shadows", "bodies' shadows", "bodies without holes"].map(|n| format!("{n} {mark:x}"))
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
    // Only a zone that asks for it gets it, so all others keep their text.
    let place = if shading.contains("body_place(") { PLACE } else { "" };
    let mut bodies = include_str!("wgsl/bodies.wgsl").to_string();
    if is_lit(shading) {
        bodies = LIT.iter().fold(bodies, |code, [from, to]| code.replacen(from, to, 1));
    }
    if holes(shading).is_some() {
        bodies += &whole(&bodies);
    }
    [light.as_str(), &bodies, SUN, include_str!("wgsl/bodies_shade.wgsl"), place, shading].concat()
}
/// `fs_living` once more, for whoever is there with every pixel. What has a `discard` anywhere is shaded before the card knows
/// whether something nearer covers it, and then it can't leave out what it covers itself either.
fn whole(bodies: &str) -> String {
    let from = bodies.find("@fragment fn fs_living(").unwrap_or(bodies.len());
    WHOLE.iter().fold(bodies[from..].to_string(), |code, [from, to]| code.replacen(from, to, 1))
}
const WHOLE: [[&str; 2]; 2] = [
    ["fn fs_living(", "fn fs_living_whole("],
    ["  if (!c.there || crowd_leaves_out(v.clip.xy)) { discard; }\n", ""],
];
/// With `BODY_LIT` all of this comes to `glow`.
const LIT: [[&str; 2]; 2] = [
    [
        "ws_shade(Surface(c.color, 1.0, nrm, clamp(c.rough, 0.2, 1.0), c.glow, c.metal, 0.0), p, z);",
        "c.glow;",
    ],
    ["  light += c.color * c.metal * ws_space_sky(reflect(-p.view, nrm), z) * p.sky * (1.0 - 0.5 * c.rough);\n", ""],
];
/// For a zone that has light of its own by place: `hero_pixel`'s way to the eye, taken back.
const PLACE: &str = "// The place of a pixel, in metres of the zone.
fn body_place(b: BodyIn) -> vec3f { return hero.at.xyz - hero.rel.xyz - b.to_eye * b.dist; }
";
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
    use crate::crowd::FOUND;
    use crate::device::Gpu;
    use crate::gently::{OTHERS, Order};
    use crate::hero::{
        FALLS, HALVE, Maker, PICTURE, all, filled, picture, whole,
    };
    use crate::js::{list, message, obj, set};
    use crate::layouts::Painter;
    use crate::pipelines::{blend_add, depth_state};
    use format::zone::Blocks;
    use crate::pools::{COPY_DST, Ground, Grounded, Pools, STORAGE, UNIFORM, buffer, in_order};
    use js_sys::Object;
    use std::rc::Rc;
    use wasm_bindgen::prelude::*;
    use web_sys::{
        GpuBindGroup, GpuBindGroupLayout, GpuBuffer, GpuCommandEncoder, GpuComputePassEncoder, GpuComputePipeline,
        GpuIndexFormat, GpuQueue, GpuRenderPassEncoder, GpuRenderPipeline, GpuTexture,
    };

    const VERTEX_BUFFER: u32 = 0x20;
    const INDEX_BUFFER: u32 = 0x10;
    const INDIRECT: u32 = 0x100;
    /// Pixels of the sun's picture: `SUN_TILES` times `SUN_TILE` in bodies_sun.wgsl.
    const COVER: [u32; 2] = [1024, 512];
    const COVERS: &str = "r8unorm";
    /// The numbers of a corner: `BodyCorner` in bodies.wgsl.
    const FIELDS: [(&str, u32); 7] = [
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
        /// How many of each list's indexes may be drawn with `whole`.
        full: Vec<[u32; LEVELS]>,
        pub scene: Scene,
        order: Vec<u32>,
        own: [GpuBuffer; OWN],
        sheet: GpuTexture,
        /// Whoever is drawn, and the sheet. The world before them is the crowd's: `Pools::crowd_world`.
        groups: [GpuBindGroup; 2],
        /// The ground, for the steps before.
        ground: Grounded,
        steps: [GpuBindGroup; 2],
        works: [GpuComputePipeline; 3],
        solid: GpuRenderPipeline,
        /// `solid` without a `discard`, for a zone that says where its holes are.
        whole: Option<GpuRenderPipeline>,
        spot: GpuRenderPipeline,
        sun: Option<Sun>,
        /// For phones: the file that the finer shapes come from, and how many corners and indexes there are without them.
        lite: Option<(Lite, [usize; 2])>,
    }
    /// What draws the sun's shadows.
    struct Sun {
        cover: GpuTexture,
        pass: Object,
        falls_on: GpuBuffer,
        /// Whose shadows, for the steps, and what the drawing wants to know. The ground is `Pools::shade_world`.
        steps: GpuBindGroup,
        laid: GpuBindGroup,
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
    const CASTS_AT: usize = 11;
    const ROWS_AT: usize = 3;
    const ORDERS_AT: usize = 4;
    const ASKS_AT: usize = 5;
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
        full: Option<Vec<[u32; LEVELS]>>,
        shown: Shown,
        moves: Moves<Vec<u8>>,
        large: Option<Large>,
        world: [GpuBuffer; 5],
        /// `Pools::crowd_layout`: they read the same of the world as a crowd.
        drawn_in: GpuBindGroupLayout,
        /// `Pools::shade_layout`: what their shadows lie on.
        shade_in: GpuBindGroupLayout,
        pages_on: Option<GpuBuffer>,
        ground: Ground,
        own: [GpuBuffer; OWN],
        /// Which of `Parts::piece` is being filled, and how many bytes of it are there.
        fills: [usize; 2],
        /// What the shadows fall on. None: nobody throws any.
        falls_on: Option<GpuBuffer>,
        lite: Option<(Lite, [usize; 2])>,
        /// The movements lie as `Moves::tight_moment` hands them over.
        is_tight: bool,
        blocks: Blocks,
    }
    /// Bytes that go to the card in one frame.
    const AT_ONCE: usize = 1 << 20;
    impl Parts {
        /// `shadows`: the nearest throw the sun's.
        pub fn new(gpu: &Gpu, pools: &Pools, mut read: Read, shadows: bool) -> Result<Self, String> {
            let before = read.sort().map(|full| {
                let of = |f: &format::life::Form| f.levels.map(|shape| full[shape as usize]);
                read.life.forms.iter().map(of).collect()
            });
            let lists = read.lists();
            let Read { life, shown, moves, lite, large } = read;
            let body = &shown.body;
            let far = match &large {
                Some(Large { bytes: [corners, indexes], .. }) => [corners.length() as usize / CORNER, indexes.length() as usize / 2],
                None => [body.corners.len() / CORNER, body.indexes.len()],
            };
            let many = lite.as_ref().map_or(far, |l| seated(&l.head, far));
            // A lean computer has four words for each bone in place of twelve.
            let is_tight = lite.is_none() && pools.sizes.trials.lean;
            let moments = if is_tight { moves.tight_words() } else { moves.words() } * 4;
            let rows = if lite.is_some() { ROWS_OF_A_PHONE } else { ROWS };
            let rooms = rooms(&life, rows, body.bones, many, moments);
            let empty = |name, n: usize, usage| buffer(gpu, name, rooms[n] as u64, usage | COPY_DST);
            let kind = kind(body).few(lite.as_ref().map_or(0, |l| l.head.coarse));
            let full = |name, b: &[u8], usage| filled(gpu, pools, name, b, usage);
            let own = [
                empty("corners of bodies", 0, VERTEX_BUFFER)?,
                empty("indexes of bodies", 1, INDEX_BUFFER)?,
                full("kind of bodies", bytemuck::bytes_of(&kind), UNIFORM)?,
                empty("bodies", 3, STORAGE)?,
                empty("order of bodies", 4, STORAGE)?,
                empty("whose light, of bodies", 5, UNIFORM)?,
                empty("moments of bodies", MOMENTS_AT, STORAGE)?,
                empty("bones of bodies", 7, STORAGE)?,
                empty("light of bodies", 8, STORAGE)?,
                full("ground under bodies", &[255; FOUND], STORAGE)?,
                full(
                    "looks of bodies",
                    bytemuck::cast_slice::<Look, u8>(&life.looks),
                    STORAGE,
                )?,
                empty("shadows of bodies", CASTS_AT, UNIFORM)?,
            ];
            let room = (size_of_val(&FALLS) + FALLS_ON * 16) as u64;
            let falls_on = || buffer(gpu, "under the shadows of bodies", room, STORAGE | INDIRECT | COPY_DST);
            Ok(Self {
                falls_on: shadows.then(falls_on).transpose()?,
                make: Maker::new(gpu),
                queue: gpu.queue.clone(),
                life: Rc::new(life),
                lists,
                full: before,
                world: pools.for_a_crowd(),
                drawn_in: pools.crowd_layout.clone(),
                shade_in: pools.shade_layout.clone(),
                pages_on: pools.pages_on.clone(),
                ground: pools.ground.clone(),
                own,
                shown,
                moves,
                large,
                lite: lite.map(|l| (l, far)),
                is_tight,
                blocks: gpu.blocks,
                fills: [0, 0],
            })
        }
        /// The next piece of the corners or, `n` = 1, of the indexes, and how many bytes there are of those. None: then come
        /// the movements.
        fn piece(&self, n: usize, at: usize) -> Option<(Vec<u8>, usize)> {
            let some = |all: usize| at..(at + AT_ONCE).min(all);
            if let Some(large) = &self.large {
                let bytes = large.bytes.get(n)?;
                let all = bytes.length() as usize;
                let some = some(all);
                return Some((bytes.subarray(some.start as u32, some.end as u32).to_vec(), all));
            }
            let body = &self.shown.body;
            let bytes: &[u8] = [&body.corners[..], bytemuck::cast_slice(&body.indexes)].get(n)?;
            Some((bytes[some(bytes.len())].to_vec(), bytes.len()))
        }
        /// Once all is on the card: what another worker had unpacked, to be given back.
        pub fn spent(&mut self) -> Vec<js_sys::Uint8Array> {
            self.large.take().map_or(Vec::new(), |l| l.bytes.into())
        }
        /// Brings the next piece to the card. True once all is there: then it is time for `BodyPainter::new`.
        pub fn fill(&mut self, pools: &Pools) -> bool {
            let [n, at] = self.fills;
            let Some((mut some, all)) = self.piece(n, at) else {
                // Then the movements, unpacked only now.
                let mut words: Vec<u32> = Vec::with_capacity(AT_ONCE / 4);
                while words.len() * 4 < AT_ONCE
                    && match self.is_tight {
                        true => self.moves.tight_moment(|w| words.push(w)),
                        false => self.moves.moment(|w| words.push(w)),
                    }
                {}
                if words.is_empty() {
                    return true;
                }
                pools.write(&self.own[MOMENTS_AT], at as u32, bytemuck::cast_slice::<u32, u8>(&words));
                self.fills = [n, at + words.len() * 4];
                return false;
            };
            let next = at + some.len();
            // The card takes four bytes at a time.
            some.resize(some.len().next_multiple_of(4), 0);
            pools.write(&self.own[n], at as u32, &some);
            self.fills = if next == all { [n + 1, 0] } else { [n, next] };
            false
        }
    }

    /// The picture of a phone's file. Its blocks are ASTC, which every phone reads that has this page; some computer that plays a
    /// phone reads only BC7.
    fn blocks_of(t: &Maker, queue: &GpuQueue, head: &Head, astc: Vec<u8>, blocks: Blocks) -> Result<GpuTexture, String> {
        // Nobody asks for a picture that isn't there, and the layout wants one.
        let (side, sizes, astc) = if head.sizes == 0 { ([4; 2], 1, vec![0; 16]) } else { (head.picture, head.sizes, astc) };
        let (format, all) = match blocks {
            Blocks::Astc => ("astc-4x4-unorm-srgb", astc),
            Blocks::Bc7 => {
                let mut to = Vec::new();
                format::coder::bc7::from_astc(&astc, &mut to).map_err(|e| e.to_string())?;
                ("bc7-rgba-unorm-srgb", to)
            }
        };
        let d = obj(&[
            ("label", "picture of bodies".into()),
            ("size", list(&[&side[0].into(), &side[1].into()])),
            ("mipLevelCount", sizes.into()),
            ("format", format.into()),
            ("usage", (0x2 | 0x4).into()), // COPY_DST | TEXTURE_BINDING
        ]);
        let made = t.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))?;
        let mut rest = &all[..];
        for (level, ([w, h], bytes)) in format::life::lite::sizes(side, sizes).enumerate() {
            let (size, after) = rest.split_at_checked(bytes).ok_or("the picture ends early")?;
            rest = after;
            // Whole blocks, also where the size is smaller than one.
            let [w, h] = [w, h].map(|s| s.next_multiple_of(4));
            let to = obj(&[("texture", (&made).into()), ("mipLevel", (level as u32).into())]);
            let rows = obj(&[("bytesPerRow", (w * 4).into()), ("rowsPerImage", (h / 4).into())]);
            let extent = obj(&[("width", w.into()), ("height", h.into())]);
            queue
                .write_texture_with_u8_slice_and_gpu_extent_3d_dict(to.unchecked_ref(), size, rows.unchecked_ref(), extent.unchecked_ref())
                .map_err(|e| message(&e))?;
        }
        Ok(made)
    }

    impl BodyPainter {
        /// Decodes the picture and compiles. It takes some frames, and holds none of them up.
        pub async fn new(parts: Parts) -> Result<Self, String> {
            let Parts {
                make: t,
                queue,
                life,
                lists,
                full,
                world,
                drawn_in,
                shade_in,
                pages_on,
                ground,
                own,
                shown,
                falls_on,
                lite,
                is_tight,
                blocks,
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
            let on = pages_on.is_some();
            let group = |who: Painter, entry: &str, n: usize, buffers: &[&GpuBuffer]| {
                let buffers: Vec<JsValue> = buffers.iter().map(|b| whole(b)).collect();
                t.tied(&who.group(entry, on, n), &buffers)
            };
            let (draws, steps) = (Painter::Bodies, Painter::CrowdSteps);
            let place = group(draws, "", 1, &[what, rows, bones, lights, orders, looks, casts])?;
            // From here on as in `crowd.rs`, whose pipelines these are if it has made them already.
            let first: Vec<_> = [frame, pages, seen_lists, seen, instances].into_iter().chain(&pages_on).collect();
            // The same with the pages in it, which may come from elsewhere later: `Ground`.
            let grounded = |who: Painter, entry: &str, buffers: &[&GpuBuffer]| {
                let what = who.group(entry, on, 0);
                let layout = t.layout(&what)?;
                let group = ground.bind(&layout, in_order(&what, buffers));
                Ok::<_, String>((layout, group))
            };
            let scene = grounded(steps, "crowd_bones", &first)?;
            let bones_group = group(steps, "crowd_bones", 1, &[what, rows, moments, bones])?;
            let light_group = group(steps, "crowd_find", 1, &[rows, lights, found, asks])?;
            let looks_layout = t.layout(&draws.group("", on, 2))?;

            let parts: Vec<Object> = (0u32..)
                .zip(FIELDS)
                .map(|(i, (format, at))| {
                    obj(&[
                        ("shaderLocation", i.into()),
                        ("format", format.into()),
                        ("offset", at.into()),
                    ])
                })
                .collect();
            let corner = obj(&[
                ("arrayStride", (CORNER as u32).into()),
                ("attributes", all(&parts)),
            ]);
            let [name_solid, name_sun, name_under, name_shade, name_whole] = names(&code);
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
            // The name says which text it is.
            let bones_of = match (lite.is_some(), is_tight) {
                (true, _) => "crowd_bones of few",
                (_, true) => "crowd_bones of bodies",
                _ => "crowd_bones",
            };
            let is_few = lite.is_some();
            let step = |called: &'static str, name: &'static str, own| {
                let (t, layouts) = (&t, t.layouts(&[&scene.0, own]));
                Order::new(called, move || {
                    let m = t.module(&match (called != name, is_few) {
                        (true, true) => few_steps_code(),
                        (true, false) => tight_steps_code(),
                        _ => crate::crowd::steps_code(),
                    });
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
            let of_all = [&drawn_in, &place.0, &looks_layout];
            let mut jobs = vec![
                step(bones_of, "crowd_bones", &bones_group.0),
                step("crowd_find", "crowd_find", &light_group.0),
                step("crowd_keep", "crowd_keep", &light_group.0),
                order(
                    &name_solid,
                    &of_all,
                    ["vs_living", "fs_living"],
                    Some(depth_state(true, "greater")),
                    solid,
                ),
                order(
                    "spots of bodies",
                    &of_all,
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
                let steps = group(Painter::BodiesFalls, "living_falls", 1, &[&falls, casts])?;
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
                let what = Painter::BodiesShade.group("", on, 1);
                let laid = t.tied(&what, &[whole(casts), whole(&falls), view, t.sampler(&[])])?;
                Ok::<_, String>((falls, steps, laid, cover, pass))
            });
            let sunny = sunny.transpose()?;
            if let Some((_, steps, laid, ..)) = &sunny {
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
                let ground = [&shade_in, &laid.0];
                let nothing = obj(&[("format", t.light.into()), ("writeMask", 0.into())]);
                let depth = |write, compare| Some(depth_state(write, compare));
                jobs.extend([
                    order(&name_sun, &of_all, ["vs_living_sun", "fs_living_sun"], None, obj(&[("format", COVERS.into())])),
                    order(&name_under, &ground, ["vs_living_shade", "fs_nothing"], depth(true, "greater"), nothing),
                    order(&name_shade, &ground, ["vs_living_shade", "fs_living_shade"], depth(false, "equal"), darkens),
                ]);
            }
            if full.is_some() {
                let solid = obj(&[("format", t.light.into())]);
                jobs.push(order(&name_whole, &of_all, ["vs_living", "fs_living_whole"], Some(depth_state(true, "greater")), solid));
            }
            let mut done = t.one_by_one(OTHERS, jobs).await?.into_iter();
            let mut any = || done.next().expect_throw("as many pipelines as orders");
            let works = [any(), any(), any()].map(JsCast::unchecked_into);
            let (solid, spot) = (any().unchecked_into(), any().unchecked_into());
            let halve: GpuRenderPipeline = any().unchecked_into();
            let sun = sunny.map(|(falls_on, steps, laid, cover, pass)| Sun {
                cover,
                pass,
                falls_on,
                steps: steps.1,
                laid: laid.1,
                none: any().unchecked_into(),
                falls: any().unchecked_into(),
                into: any().unchecked_into(),
                under: any().unchecked_into(),
                shade: any().unchecked_into(),
            });
            let whole = full.is_some().then(|| any().unchecked_into());
            let smooth = t.sampler(&[
                ("mipmapFilter", "linear".into()),
                ("maxAnisotropy", 4.into()),
            ]);
            let sheet = match &lite {
                Some((l, _)) => t.names.by("picture of bodies", || blocks_of(&t, &queue, &l.head, sheet, blocks))?,
                None => {
                    let bind = |view| t.bind(&looks_layout, &[view, smooth.clone()]);
                    picture((&t, &queue, "picture of bodies"), &sheet, &halve, bind).await?
                }
            };
            let view: JsValue = sheet.create_view().map_err(|e| message(&e))?.into();
            let seen = t.bind(&looks_layout, &[view, smooth]);
            let scene_of = match lite {
                Some(_) => Scene { moments: Lite::moments(&life), most: ROWS_OF_A_PHONE, ..Scene::default() },
                None => Scene::default(),
            };
            Ok(Self {
                life,
                full: full.unwrap_or_else(|| vec![[0; LEVELS]; lists.len()]),
                lists,
                scene: scene_of,
                order: Vec::with_capacity(ORDERS + ROWS),
                sheet,
                groups: [place.1, seen],
                ground: scene.1,
                steps: [bones_group.1, light_group.1],
                works,
                solid,
                whole,
                spot,
                sun,
                own,
                lite,
            })
        }

        /// The seats of a phone's file, by kind, and what kind each of its shapes needs. None: all shapes are always here.
        pub fn seats(&self) -> Option<&Lite> {
            self.lite.as_ref().map(|l| &l.0)
        }
        /// Puts a shape into a seat of its kind. Nobody may be drawn with what was in it, in the picture that comes: those before
        /// it are on their way to the card already, and it keeps to that order.
        pub fn bring(&mut self, pools: &Pools, shape: u32, seat: usize) -> Result<(), String> {
            let Some((lite, far)) = &self.lite else { return Ok(()) };
            let body = lite.shape(shape).map_err(|e| e.to_string())?;
            let kind = lite.shapes[shape as usize].kind as usize;
            let [corner, index] = seat_at(&lite.head, *far, kind, seat);
            let mut indexes = body.indexes;
            indexes.resize(indexes.len().next_multiple_of(2), 0);
            pools.write(&self.own[0], (corner * CORNER) as u32, &body.corners);
            pools.write(&self.own[1], index as u32, &indexes);
            let own = List { base: corner as u32, first: index as u32, many: body.lists[0].many };
            for (f, lists) in self.life.forms.iter().zip(&mut self.lists) {
                (0..LEVELS - 1).filter(|&l| f.levels[l] == shape).for_each(|l| lists[l] = own);
            }
            Ok(())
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
            pass.set_bind_group(0, Some(&*self.ground.now()));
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
        pub fn lay(&self, encoder: &GpuCommandEncoder, pools: &Pools) {
            let Some(sun) = self.sun() else { return };
            let Ok(pass) = encoder.begin_render_pass(sun.pass.unchecked_ref()) else { return };
            pass.set_bind_group(0, Some(&*pools.crowd_world.now()));
            pass.set_bind_group(1, Some(&self.groups[0]));
            pass.set_bind_group(2, Some(&self.groups[1]));
            pass.set_pipeline(&sun.into);
            self.shapes(&pass, self.scene.shapes());
            pass.end();
        }
        fn shapes(&self, pass: &GpuRenderPassEncoder, draws: &[Draw]) {
            self.some(pass, draws, |_, l| [0, l.many]);
        }
        /// `of`: which of a list's indexes, from and to.
        fn some(&self, pass: &GpuRenderPassEncoder, draws: &[Draw], of: impl Fn(usize, List) -> [u32; 2]) {
            pass.set_vertex_buffer(0, Some(&self.own[0]));
            pass.set_index_buffer(&self.own[1], GpuIndexFormat::Uint16);
            for (i, d) in draws.iter().enumerate() {
                let l = self.lists[d.form as usize][d.level as usize];
                let [from, to] = of(i, l);
                if from < to {
                    pass.draw_indexed_with_instance_count_and_first_index_and_base_vertex_and_first_instance(
                        to - from, 1, l.first + from, l.base as i32, i as u32,
                    );
                }
            }
        }
        /// How many indexes of the scene's draw `i` can be drawn without a `discard`: none of whoever comes or goes.
        fn full(&self, i: usize) -> u32 {
            let (d, all) = (self.scene.draws[i], Share::ALL.word(0, 0));
            let is_there = self.whole.is_some() && self.scene.orders[i] & all == all && self.scene.orders[i] >> 17 & 127 == 0;
            if is_there { self.full[d.form as usize][d.level as usize] } else { 0 }
        }
        /// Their shadows and the spots under them, and then themselves: a spot would darken whoever is there before it.
        /// `whole`: whoever is there with every pixel comes without a `discard`.
        pub fn draw(&self, main: &GpuRenderPassEncoder, pools: &Pools, shadows: bool, whole: bool) {
            if self.scene.is_empty() {
                return;
            }
            if let Some(sun) = self.sun().filter(|_| shadows) {
                main.set_bind_group(0, Some(&*pools.shade_world.now()));
                main.set_bind_group(1, Some(&sun.laid));
                for pipeline in [&sun.under, &sun.shade] {
                    main.set_pipeline(pipeline);
                    main.draw_indirect_with_u32(&sun.falls_on, 0);
                }
            }
            let [place, seen] = &self.groups;
            // Not kept here: the picture of the sky in it comes and goes.
            main.set_bind_group(0, Some(&*pools.crowd_world.now()));
            main.set_bind_group(1, Some(place));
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
            let whole = self.whole.as_ref().filter(|_| whole);
            if let Some(whole) = whole {
                main.set_pipeline(whole);
                self.some(main, self.scene.draws(), |i, _| [0, self.full(i)]);
            }
            main.set_pipeline(&self.solid);
            self.some(main, self.scene.draws(), |i, l| [if whole.is_some() { self.full(i) } else { 0 }, l.many]);
            main.set_bind_group(0, Some(&*pools.world.now()));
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
        // A zone that wants to know where a pixel is gets that too, and no other.
        assert!(!code(PLAIN).contains("body_place"));
        assert_eq!(code(&PLAIN.replace("vec3f(0.0)", "body_place(b)")).matches("fn body_place(").count(), 1);
    }
    #[test]
    fn a_zone_that_says_where_its_holes_are_gets_a_shader_without_a_discard() {
        let bodies = include_str!("wgsl/bodies.wgsl");
        assert!(LIT.iter().chain(&WHOLE).all(|[from, _]| bodies.matches(from).count() == 1));
        assert_eq!(whole(bodies).matches("fn ").count(), 1);
        let says = |what: &str| code(&format!("{what}\n{PLAIN}"));
        // All others keep their text.
        assert!(!code(PLAIN).contains("fs_living_whole") && code(PLAIN).contains(bodies));
        let of = |code: &str, name: &str| {
            let from = code.find(name).unwrap();
            code[from..][..code[from..].find("\n}\n").unwrap()].to_string()
        };
        let both = says("const BODY_HOLES = 32u;");
        let [with, without] = ["fn fs_living(", "fn fs_living_whole("].map(|name| of(&both, name));
        assert!(with.contains("discard") && !without.contains("discard") && without.contains("ws_shade("));
        let lit = says("const BODY_HOLES = 32u;\nconst BODY_LIT = true;");
        assert!(["fn fs_living(", "fn fs_living_whole("].iter().all(|name| !of(&lit, name).contains("ws_shade(")));
        naga::front::wgsl::parse_str(&lit).unwrap();
        assert_eq!([PLAIN, "const BODY_HOLES = 96u;", "const BODY_HOLES = many;"].map(holes), [None, Some(96), None]);
    }
    #[test]
    fn triangles_that_may_have_holes_come_last() {
        let kinds = [0u16, 0, 0, 32, 1, 0, 0];
        let mut corners = vec![0; kinds.len() * CORNER];
        kinds.iter().enumerate().for_each(|(i, k)| corners[i * CORNER + KIND_AT..][..2].copy_from_slice(&k.to_le_bytes()));
        // Counted from the list's own first corner, and what is before and after it stays.
        let mut indexes = vec![9, 0, 2, 3, 0, 1, 3, 1, 2, 3, 4, 5, 9];
        // The marked corner is its third, number 2.
        let list = List { base: 1, first: 1, many: 9 };
        assert_eq!(sorted(&corners, &mut indexes, list, 32), 3);
        assert_eq!(indexes, [9, 0, 1, 3, 0, 2, 3, 1, 2, 3, 4, 5, 9]);
        // Nobody has such a corner, or everybody.
        assert_eq!(sorted(&corners, &mut indexes, list, 64), 9);
        assert_eq!(sorted(&corners, &mut indexes, List { base: 3, first: 1, many: 3 }, 33), 0);
        assert_eq!(indexes, [9, 0, 1, 3, 0, 2, 3, 1, 2, 3, 4, 5, 9]);
    }
    /// Whoever looks for what is near goes by the steps that `cull` has written.
    #[test]
    fn a_seen_cluster_begins_where_its_step_says() {
        let numbers = |code: &str, name: &str| -> Vec<f32> {
            let from = code.find(name).unwrap() + name.len();
            let list = &code[from..][..code[from..].find(')').unwrap()];
            list.split(',').map(|n| n.trim().parse().unwrap()).collect()
        };
        let ends = numbers(include_str!("wgsl/cut.wgsl"), "const STEP_ENDS = vec3f(");
        let begins = numbers(include_str!("wgsl/begins.wgsl"), "const BEGINS = vec4f(");
        assert_eq!((begins[0], &begins[1..]), (0.0, &ends[..]));
        naga::front::wgsl::parse_str(&falls_code()).unwrap();
    }
    /// The shader for phones is the crowd's own but for where the bones come from.
    #[test]
    fn phones_read_bones_of_three_words() {
        let code = crate::crowd::steps_code();
        assert!(FEW.iter().all(|f| code.matches(f[0]).count() == 1));
        let few = few_steps_code();
        assert!(!few.contains("crowd_moments") && few.matches("few_bone(").count() == 2);
        naga::front::wgsl::parse_str(&few).unwrap();
        // And the one for computers.
        let tight = tight_steps_code();
        assert!(!tight.contains("crowd_moments") && tight.matches("tight_bone(").count() == 2);
        naga::front::wgsl::parse_str(&tight).unwrap();
    }
    #[test]
    fn seats_lie_side_by_side_behind_what_is_always_there() {
        let head = Head { room: [[900, 5001], [70, 90]], seats: [2, 3], ..Head::default() };
        let far = [100, 33];
        let at = |kind, seat| seat_at(&head, far, kind, seat);
        assert_eq!([at(0, 0), at(0, 1)], [[100, 34], [1000, 5036]]);
        assert_eq!([at(1, 0), at(1, 1), at(1, 2)], [[1900, 10038], [1970, 10128], [2040, 10218]]);
        // The last one ends where the buffers do.
        assert_eq!(seated(&head, far), [2110, 10308]);
    }
    #[test]
    fn no_more_than_there_is_room_for() {
        let mut scene = Scene::default();
        let one = Stands {
            look: 3,
            size: 0.7,
            shadow: 1.2,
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
        assert!(scene.casts.to.iter().all(|to| to[3] == one.shadow));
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
