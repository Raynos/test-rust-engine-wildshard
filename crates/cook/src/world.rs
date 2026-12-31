//! Shards and a layout to one `.wsworld`: everything that is always loaded.
//!
//! Past 16 km a zone is its far record. Past 32 km it is a part of a 3 x 3 block, whose
//! points are some of the far record's own, so a far record can slide into it.

use crate::cook::HALF_CELL;
use crate::mesh::{Grid, Mesh, NO_NEAR, Surface, Vert, sphere_around};
use crate::simplify::{Goal, simplify};
use format::batch::Batch;
use format::group::{Group, parts};
use format::point::{Point, decode_channel, decode_normal, encode_channel, encode_normal};
use format::types::{Mover, group_flags, model_kind, page_flags, page_kind};
use format::world::*;
use format::worldfile::{Kind, Piece, WorldFileParts, WorldFront};
use format::zone::{Front, Look, Unpacker, ZoneFile};
use format::read::Things;
use format::{NONE, Page, Shard};
use glam::{DVec3, Vec3};
use rayon::prelude::*;
use serde::Deserialize;
use std::fmt::Write;
use stream::layout::{Grid as Cells, GridSpec, overlap};
use stream::pos::{Box3, PITCH, WorldPos};

/// What one cell may have in a 3 x 3 block.
const CELL_POINTS: usize = BLOCK_POINTS / 9;
const CELL_TRIANGLES: usize = BLOCK_TRIANGLES / 9;
/// What one cell may bring along. With these the 81 x 81 world just fits its pool.
const CELL_MOVERS: usize = 4;
const CELL_LIGHTS: usize = 16;
/// Half the size, in metres, from which a mover is seen past its zone's own pages.
const MOVER_SIZE: f32 = 4.0;
/// Metres that blocks may differ from far records before size alone decides.
const BLOCK_ERROR: f64 = 32.0;

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Layout {
    #[serde(default)]
    pub seed: u32,
    /// Cells from the middle to the edge.
    pub half: i32,
    /// Shard files, beside the layout file.
    pub shards: Vec<String>,
    /// The first so many are shuffled over the world. All of them, if left out.
    pub shuffled: Option<u8>,
    /// x, z, shard number.
    #[serde(default)]
    pub fixed: Vec<(i32, i32, u8)>,
    /// Every cell, row by row, instead of a shuffle.
    pub cells: Option<Vec<LayoutCell>>,
    /// Write version 2, for a page that draws packs. All zones have to be in the new form then.
    #[serde(default)]
    pub new_form: bool,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LayoutCell {
    /// Shard number, or -1 for an empty cell.
    pub shard: i32,
    /// Quarter turns, anti-clockwise from above.
    #[serde(default)]
    pub turn: u8,
    #[serde(default)]
    pub height: f32,
}

pub struct CookedWorld {
    pub file: Vec<u8>,
    pub report: String,
}

/// A simple shape in metres: points and triangles with their flags.
#[derive(Clone, Default)]
struct Shape {
    points: Vec<(DVec3, Point)>,
    tris: Vec<([u32; 3], u32)>,
    /// Metres between it and the source.
    error: f32,
}

struct Zone {
    entry: WorldShard,
    far: FarRecord,
    morph: FarMorph,
    small: Shape,
    /// Mean height, by area seen from above.
    level: f32,
    movers: Vec<BigMover>,
    lights: Vec<BigLight>,
    /// For zones in the new form: what stands in for them, and what they need of a seat.
    look: Option<(Box<Look>, Kind)>,
}

fn turned(p: DVec3, turn: u8) -> DVec3 {
    match turn & 3 {
        0 => p,
        1 => DVec3::new(p.z, p.y, -p.x),
        2 => DVec3::new(-p.x, p.y, -p.z),
        _ => DVec3::new(-p.z, p.y, p.x),
    }
}

impl Shape {
    fn add(&mut self, o: &Shape, turn: u8, by: DVec3) {
        let first = self.points.len() as u32;
        self.points.extend(o.points.iter().map(|&(at, mut p)| {
            if turn != 0 {
                let n = Vec3::from(decode_normal(p.normal())).as_dvec3();
                p.set_normal(encode_normal(turned(n, turn).as_vec3().to_array()));
            }
            (turned(at, turn) + by, p)
        }));
        self.tris.extend(o.tris.iter().map(|(t, f)| (t.map(|v| v + first), *f)));
        self.error = self.error.max(o.error);
    }

    fn grid(&self) -> Grid {
        if self.points.is_empty() {
            return Grid { origin: [0.0; 3], log2: 0 };
        }
        let (mut min, mut max) = (DVec3::INFINITY, DVec3::NEG_INFINITY);
        for (p, _) in &self.points {
            min = min.min(*p);
            max = max.max(*p);
        }
        // Rounding to f32 may go inwards.
        Grid::fit(min.as_vec3() - 0.01, max.as_vec3() + 0.01)
    }

    /// Slides points onto each other until so few are left. Gives the new shape, and where
    /// each point went.
    /// `half` is half the width of the square of cells it covers.
    fn reduced(&self, points: usize, tris: usize, half: f64) -> Result<(Shape, Vec<u32>), String> {
        if self.points.len() <= points && self.tris.len() <= tris {
            return Ok((self.clone(), (0..self.points.len() as u32).collect()));
        }
        let grid = self.grid();
        let vert = |(at, p): &(DVec3, Point)| Vert {
            pos: grid.encode(*at),
            uv: [0; 2],
            color: p.color(),
            normal: p.normal(),
            light: p.light(),
            near: NO_NEAR,
            surface: 0,
        };
        let mesh = Mesh {
            verts: self.points.iter().map(vert).collect(),
            tris: self.tris.iter().map(|t| t.0).collect(),
            ..Default::default()
        };
        let all = [Surface { material: format::BAKED, space: 0, flags: 0 }];
        // Pieces apart can't slide onto each other, so small ones have to go: ever larger
        // ones, until it fits.
        let mut budget = BLOCK_ERROR / grid.step();
        for _ in 0..8 {
            let goal =
                Goal { budget, color_tolerance: 0.25, target: Some((points, tris)), enough: 0, reach: 0.0, aim: 0, fair: 0, stretch: 1.0, squares: [grid.square(half), None], whole: true, ring: false, carry: false, rough: false, parts: false, faint: 0.0, stays: false, near: false, tells: false, strip: 0.0, own: 0.0, least: 0.0, seen: 0.0, beads: 0.0, together: false, carries: false, piece: 1.0 / 3.0 };
            budget *= 2.0;
            let Some(s) = simplify(&mesh, &all, &|_| false, &|_| false, &|_| false, goal) else { continue };
            let place = |v: u32| mesh.verts[v as usize].pos;
            // Those that came to lie on one another count once, as the simplifier counts them.
            let mut there = rustc_hash::FxHashSet::default();
            let left: Vec<([u32; 3], u32)> = self
                .tris
                .iter()
                .map(|(t, f)| (t.map(|v| s.to[v as usize]), *f))
                .filter(|(t, f)| crate::prove::canonical(t.map(place)).is_some_and(|k| there.insert((k, *f))))
                .collect();
            let mut used: Vec<u32> = left.iter().flat_map(|t| t.0).collect();
            used.sort_unstable();
            used.dedup();
            if used.len() > points || left.len() > tris {
                continue;
            }
            let number = |v: u32| used.binary_search(&v).map_or(0, |i| i as u32);
            let shape = Shape {
                points: used.iter().map(|&v| self.points[v as usize]).collect(),
                tris: left.iter().map(|(t, f)| (t.map(number), *f)).collect(),
                error: self.error + (s.error * grid.step()) as f32,
            };
            return Ok((shape, s.to));
        }
        Err(format!("its far shape can't be brought down to {points} points"))
    }

    fn block(&self) -> Result<FarBlock, String> {
        let mut b: FarBlock = bytemuck::Zeroable::zeroed();
        if self.points.len() > BLOCK_POINTS || self.tris.len() > BLOCK_TRIANGLES {
            return Err("a block of cells is too full".into());
        }
        let grid = self.grid();
        let mut spots = Vec::new();
        for (i, (at, p)) in self.points.iter().enumerate() {
            let mut p = *p;
            p.set_pos(grid.encode(*at));
            p.set_target(i as u32);
            // A block has no picture of its ground.
            p.set_uv([0; 2]);
            b.points[i] = p;
            let q = grid.decode(p.pos());
            spots.push([q.x, q.y, q.z, 0.0]);
        }
        let (mut area, mut sum) = (0.0, DVec3::ZERO);
        for (i, (t, flags)) in self.tris.iter().enumerate() {
            b.triangles[i] = pack_triangle(*t, *flags);
            let v = t.map(|v| self.points[v as usize]);
            let a = (v[1].0 - v[0].0).cross(v[2].0 - v[0].0).length();
            for (_, p) in v {
                let c = p.color();
                sum += DVec3::from([0, 1, 2].map(|k| decode_channel(c[k]) as f64)) * a / 3.0;
            }
            area += a;
        }
        b.header = FarHeader {
            sphere: sphere_around(&spots).map(|v| v as f32),
            origin: grid.origin,
            grid_log2: grid.log2,
            error: self.error,
            point_count: self.points.len() as u16,
            triangle_count: self.tris.len() as u16,
            average: if area > 0.0 { (sum / area).as_vec3().to_array() } else { [0.0; 3] },
            reserved: [0; 3],
        };
        Ok(b)
    }
}

/// 9 x 9 cells as one sheet. Apart, that many zones need more points than a block has.
fn sheet<'a>(cell: impl Fn(usize, usize) -> Option<(&'a Zone, f32)>) -> Shape {
    const N: usize = 16;
    let mut s = Shape::default();
    let mut number = [u32::MAX; N * N];
    let over = |v: f64| ((v * 9.0 / (N - 1) as f64) as usize).min(8);
    for (z, x) in (0..N - 1).flat_map(|z| (0..N - 1).map(move |x| (z, x))) {
        if cell(over(x as f64 + 0.5), over(z as f64 + 0.5)).is_none() {
            continue;
        }
        let [a, b, c, d] = [(0, 0), (1, 0), (0, 1), (1, 1)].map(|(dx, dz)| {
            let (px, pz) = (x + dx, z + dz);
            let n = &mut number[pz * N + px];
            if *n == u32::MAX {
                *n = s.points.len() as u32;
                let near = cell(over(px as f64), over(pz as f64));
                let near = near.or_else(|| cell(over(x as f64 + 0.5), over(z as f64 + 0.5)));
                let mut p = Point::default();
                let mut y = 0.0;
                if let Some((zone, lift)) = near {
                    let c = zone.far.header.average.map(encode_channel);
                    p.set_color([c[0], c[1], c[2], 0]);
                    y = (zone.level + lift) as f64;
                    let (low, high) = (zone.entry.bounds_min[1], zone.entry.bounds_max[1]);
                    s.error = s.error.max(high - zone.level).max(zone.level - low);
                }
                p.set_normal(encode_normal([0.0, 1.0, 0.0]));
                p.set_light([255, 255]);
                let at = |v: usize| (v as f64 / (N - 1) as f64 - 0.5) * 9.0 * PITCH as f64;
                s.points.push((DVec3::new(at(px), y, at(pz)), p));
            }
            *n
        });
        s.tris.push(([a, c, d], 0));
        s.tris.push(([a, d, b], 0));
    }
    s
}

fn shape_of(far: &FarRecord) -> Shape {
    let points = far.points().iter().map(|p| (Vec3::from(far.position(p)).as_dvec3(), *p));
    let flags = FAR_TRI_FLAT | FAR_TRI_UNLIT;
    let tris = far.triangles().iter().map(|t| (unpack_far_triangle(*t).0, t & flags));
    Shape { points: points.collect(), tris: tris.collect(), error: far.header.error }
}

fn zone(name: &str, file: &[u8]) -> Result<Zone, String> {
    let say = |e: format::Error| e.to_string();
    if !matches!(Front::parse(file), Err(format::Error::Version { .. })) {
        let z = ZoneFile::read(file).map_err(say)?;
        let h = z.front.head;
        crate::near::refuse(h.cook_changed, "No world takes it.")?;
        let things = z.things().map_err(say)?;
        let kind = Kind {
            root_hash: h.root_hash,
            file_len: u32::try_from(h.file_len.get()).map_err(|_| format!("{name} is over 4 GB"))?,
            flags: h.flags,
            bounds_min: h.bounds_min,
            bounds_max: h.bounds_max,
            ground: h.ground,
            top: h.top,
            shader_groups: things.shader_groups.len() as u32,
            model_pages: h.model_pages,
            movers: things.movers.len() as u32,
            needs: h.needs,
            ..Default::default()
        };
        let entry = WorldShard {
            root_hash: h.root_hash,
            bounds_min: h.bounds_min,
            bounds_max: h.bounds_max,
            ground: h.ground,
            flags: h.flags,
            ..Default::default()
        };
        let zone = seen(name, file.len(), entry, z.look.far, &things, &|m| load_color_new(&z, m).map_err(say))?;
        return Ok(Zone { look: Some((z.look, kind)), ..zone });
    }
    let s = Shard::parse(file).map_err(say)?;
    crate::near::refuse(s.root.header.cook_changed, "No world takes it.")?;
    let h = &s.root.header;
    let pinned = s.tables.pages.iter().take_while(|p| p.flags & page_flags::PINNED != 0).count();
    let entry = WorldShard {
        root_hash: h.root_hash,
        bounds_min: h.bounds_min,
        bounds_max: h.bounds_max,
        ground: h.ground,
        pinned_pages: pinned as u32,
        page_count: h.page_count,
        flags: h.flags,
        ..Default::default()
    };
    seen(name, file.len(), entry, *s.far, &s.things, &|m| load_color(&s, m).map_err(say))
}

/// What the world shows of a zone from afar.
fn seen(name: &str, len: usize, entry: WorldShard, far: FarRecord, s: &Things, color: LoadColor) -> Result<Zone, String> {
    let (small, to) = shape_of(&far).reduced(CELL_POINTS, CELL_TRIANGLES, HALF_CELL)?;
    let mut morph = FarMorph([0; 160]);
    for (m, t) in morph.0.iter_mut().zip(&to) {
        *m = *t as u8;
    }
    let mut n = name.len().min(39);
    while !name.is_char_boundary(n) {
        n -= 1;
    }
    let mut short = [0; 40];
    short[..n].copy_from_slice(&name.as_bytes()[..n]);
    let entry = WorldShard { file_len: format::types::U64::new(len as u64), name: short, ..entry };
    let (mut area, mut sum) = (0.0, 0.0);
    for (t, _) in &small.tris {
        let p = t.map(|v| small.points[v as usize].0);
        let a = (p[1] - p[0]).cross(p[2] - p[0]).y.abs();
        area += a;
        sum += a * (p[0].y + p[1].y + p[2].y) / 3.0;
    }
    let level = if area > 0.0 { (sum / area) as f32 } else { entry.ground };
    Ok(Zone { entry, far, morph, small, level, movers: big_movers(s, color)?, lights: big_lights(s), look: None })
}

/// The lights that reach furthest and shine brightest. Those on movers or that go on and
/// off stay with their zone.
fn big_lights(s: &Things) -> Vec<BigLight> {
    let power = |l: &BigLight| (l.color[0] + l.color[1] + l.color[2]) * l.range * l.range;
    let still = s.lights.iter().filter(|l| l.mover < 0 && l.live < 0);
    let mut list: Vec<BigLight> = still
        .map(|l| BigLight { pos: l.pos, range: l.range, color: l.color, cell: 0 })
        .filter(|l| power(l) > 0.0)
        .collect();
    list.sort_by(|a, b| power(b).total_cmp(&power(a)));
    list.truncate(CELL_LIGHTS);
    list
}

/// The colour of what mover number so and so carries.
type LoadColor<'a> = &'a dyn Fn(i32) -> Result<Option<[f32; 3]>, String>;

/// Movers on a loop of their own that are large enough to see from afar.
fn big_movers(s: &Things, color: LoadColor) -> Result<Vec<BigMover>, String> {
    let spot = |m: &Mover, u: f32| -> Vec3 {
        let keys = &s.clip_keys[m.first_key as usize..(m.first_key + m.key_count) as usize];
        let keys: Vec<[f32; 8]> = keys.iter().map(|k| bytemuck::cast(*k)).collect();
        let (p, _) = crate::records::pose(&keys, m.ease == 1, u);
        let wave = (u * m.wave_times * std::f32::consts::TAU).sin() * m.wave_metres;
        p + Vec3::from(m.wave_axis).normalize_or_zero() * wave
    };
    let mut found = Vec::new();
    for (i, m) in s.movers.iter().enumerate().filter(|(_, m)| m.kind == 0 && m.parent < 0) {
        let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        for k in 0..256 {
            let p = spot(m, k as f32 / 256.0);
            min = min.min(p);
            max = max.max(p);
        }
        let load = (Vec3::from(m.swept_max) - Vec3::from(m.swept_min)) - (max - min);
        let half_size = load.max_element() / 2.0;
        if half_size >= MOVER_SIZE {
            let mover = BigMover {
                cell: 0,
                name: m.name,
                period: m.period,
                phase: m.phase,
                path: std::array::from_fn(|k| spot(m, k as f32 / 8.0).to_array()),
                color: [0.5; 3],
                half_size,
            };
            found.push((i as i32, mover));
        }
    }
    found.sort_by(|a, b| b.1.half_size.total_cmp(&a.1.half_size).then(a.0.cmp(&b.0)));
    found.truncate(CELL_MOVERS);
    for (id, mover) in &mut found {
        if let Some(c) = color(*id)? {
            mover.color = c;
        }
    }
    Ok(found.into_iter().map(|f| f.1).collect())
}

fn mean(colors: impl Iterator<Item = [f32; 3]>) -> Option<[f32; 3]> {
    let (sum, count) = colors.fold((Vec3::ZERO, 0.0), |(s, n), c| (s + Vec3::from(c), n + 1.0));
    (count > 0.0).then(|| (sum / count).to_array())
}
/// What a mover looks like from afar: the mean of the coarsest shapes that it carries.
fn load_color(s: &Shard, id: i32) -> Result<Option<[f32; 3]>, format::Error> {
    let bytes = s.decode_all_pages()?;
    let pages = bytes.as_chunks::<{ format::PAGE_SIZE }>().0;
    let of_kind = |kind: u8| {
        pages.iter().zip(s.tables.pages.iter()).filter(move |(_, e)| e.kind == kind).map(|p| p.0)
    };
    let mut tops: Vec<u32> = Vec::new();
    for p in of_kind(page_kind::INSTANCES) {
        if Page::header(p)?.mover == id {
            let (runs, _) = Page::parse_instances(p)?;
            let models = runs.iter().filter_map(|r| s.tables.models.get(r.model as usize));
            tops.extend(models.filter(|m| m.kind != model_kind::ZONE).map(|m| m.top));
        }
    }
    let mut colors = Vec::new();
    for p in of_kind(page_kind::GEOMETRY) {
        let p = Page::parse(p)?;
        for c in p.clusters.iter().filter(|c| tops.contains(&c.group)) {
            let points = &p.points[c.first_point as usize..][..c.point_count as usize];
            colors.extend(points.iter().map(|q| [0, 1, 2].map(|k| decode_channel(q.color()[k]))));
        }
    }
    Ok(mean(colors.into_iter()))
}
fn load_color_new(z: &ZoneFile, id: i32) -> Result<Option<[f32; 3]>, format::Error> {
    let mut u = Unpacker::default();
    let models = z.models()?;
    let (mut batch, mut tops) = (Batch::default(), Vec::new());
    for (g, _) in (0..).zip(&z.groups.records).filter(|(_, r)| r.flags & group_flags::BATCH != 0) {
        batch.read_line(z.group(g, false, &mut u)?)?;
        if batch.mover == id {
            let carried = batch.runs.iter().filter_map(|r| models.get(r.model as usize));
            tops.extend(carried.filter(|m| m.kind != model_kind::ZONE && m.top != NONE).map(|m| m.top));
        }
    }
    let (mut group, mut colors) = (Group::default(), Vec::new());
    tops.sort_unstable();
    tops.dedup();
    for g in tops {
        z.read_group(g, None, &mut u, &mut group)?;
        for c in group.clusters.iter().filter(|c| c.parts & parts::COLOR != 0) {
            let bright = |v: u8| (v as f32 / 63.0).powi(2);
            colors.extend(group.points_of(c).iter().map(|p| [0, 1, 2].map(|k| bright(p.color[k]))));
        }
    }
    Ok(mean(colors.into_iter()))
}

/// Which shard stands in each cell, and how that was decided.
fn cells(layout: &Layout, kinds: usize) -> Result<(Vec<LayoutCell>, String), String> {
    let side = (layout.half * 2 + 1) as usize;
    if let Some(c) = &layout.cells {
        if c.len() != side * side {
            return Err(format!("{} cells are given, but {side} x {side} are needed", c.len()));
        }
        return Ok((c.clone(), "as given".into()));
    }
    let shuffled = layout.shuffled.map_or(kinds, usize::from);
    if shuffled == 0 || shuffled > kinds || shuffled > 31 {
        return Err("1 to 31 kinds of zone can be shuffled".into());
    }
    let off = |v: i32| !(-layout.half..=layout.half).contains(&v);
    if layout.fixed.iter().any(|&(x, z, k)| off(x) || off(z) || k as usize >= kinds) {
        return Err("a fixed cell is outside the world, or names no shard".into());
    }
    let spec = GridSpec { half: layout.half, kinds: shuffled as u8, fixed: &layout.fixed };
    let cell = |k: i32| LayoutCell { shard: k, turn: 0, height: 0.0 };
    // Some seeds paint themselves into a corner. With under four kinds all of them do.
    let tries = if shuffled < 4 { 0 } else { 500 };
    for i in 0..tries {
        if let Some(g) = Cells::shuffle(&spec, layout.seed as u64 + (i << 32)) {
            let note = format!("shuffled, {} neighbours alike", g.touching());
            return Ok((g.kind.iter().map(|&k| cell(k as i32)).collect(), note));
        }
    }
    let mut rng = stream::layout::Rng(layout.seed as u64);
    let mut out: Vec<LayoutCell> =
        (0..side * side).map(|_| cell(rng.below(shuffled as u32) as i32)).collect();
    for &(x, z, k) in &layout.fixed {
        out[(z + layout.half) as usize * side + (x + layout.half) as usize] = cell(k as i32);
    }
    Ok((out, format!("{shuffled} kinds are too few to keep like from like, so at random")))
}

/// The up to nine squares of an `n` x `n` grid in block `(bx, bz)`, and how far each is from
/// the middle one.
fn nine(n: usize, bx: usize, bz: usize, pitch: f64) -> impl Iterator<Item = (usize, DVec3)> {
    (0..9).filter_map(move |k| {
        let (x, z) = (bx * 3 + k % 3, bz * 3 + k / 3);
        let by = DVec3::new((k % 3) as f64 - 1.0, 0.0, (k / 3) as f64 - 1.0) * pitch;
        (x < n && z < n).then_some((z * n + x, by))
    })
}

impl Layout {
    /// The format can hold more than the page draws: turned and lifted zones, and up to 1,001 cells a side. Whoever makes a world for the
    /// page hears here, before any zone is read, what it would refuse: `layout::from_world` and `fits::rows` in crates/client.
    pub fn for_the_page(&self) -> Result<(), String> {
        let side = self.half * 2 + 1;
        if !(1..=format::limits::WORLD_SIDE as i32).contains(&side) {
            return Err(format!("this world has {side} cells a side, and the page has room for {}", format::limits::WORLD_SIDE));
        }
        let Some(cells) = &self.cells else { return Ok(()) };
        let at = |i: usize| [i as i32 % side - self.half, i as i32 / side - self.half];
        if let Some(i) = cells.iter().position(|c| c.turn != 0 || c.height != 0.0) {
            return Err(format!("the zone in cell {:?} is turned or lifted, which the page can't draw yet", at(i)));
        }
        let stand = || (0..cells.len()).filter(|&i| cells[i].shard >= 0).map(at);
        if (0..2).any(|k| stand().all(|c| c[k] != -self.half)) {
            return Err("the first row or column of this world is empty, and the page counts from there".into());
        }
        Ok(())
    }
}

/// `files` are the shards of the layout, in order.
pub fn cook_world(layout: &Layout, files: &[Vec<u8>]) -> Result<CookedWorld, String> {
    if !(0..=500).contains(&layout.half) || files.len() != layout.shards.len() || files.is_empty() {
        return Err("a world needs shards, and 0 to 500 cells from its middle to its edge".into());
    }
    let zones: Vec<Zone> = files
        .par_iter()
        .zip(&layout.shards)
        .map(|(f, name)| {
            let short = std::path::Path::new(name).file_name().map(|s| s.to_string_lossy());
            zone(format::world::zone_name(&short.unwrap_or_default()), f).map_err(|e| format!("{name}: {e}"))
        })
        .collect::<Result<_, _>>()?;
    let (list, how) = cells(layout, zones.len())?;
    let side = (layout.half * 2 + 1) as usize;

    let mut w = WorldParts {
        side: side as u32,
        pitch: PITCH,
        seed: layout.seed,
        shards: zones.iter().map(|z| z.entry).collect(),
        far: zones.iter().map(|z| z.far).collect(),
        ..Default::default()
    };
    let mut standing: Vec<(WorldPos, Box3)> = Vec::new();
    let mut standing_cell: Vec<usize> = Vec::new();
    for (i, c) in list.iter().enumerate() {
        if c.shard < 0 {
            w.cells.push(WorldCell { shard: NONE, ..Default::default() });
            w.far_morphs.push(FarMorph([0; 160]));
            continue;
        }
        let z = zones.get(c.shard as usize).ok_or("a cell names a shard that isn't there")?;
        if c.turn > 3 || !c.height.is_finite() {
            return Err("a cell has a bad turn or height".into());
        }
        let ends = [z.entry.bounds_min, z.entry.bounds_max]
            .map(|p| turned(Vec3::from(p).as_dvec3(), c.turn).as_vec3() + Vec3::Y * c.height);
        let (min, max) = (ends[0].min(ends[1]), ends[0].max(ends[1]));
        let at = WorldPos::new((i % side) as i32, (i / side) as i32, [0.0; 3]);
        standing.push((at, [min.x, min.y, min.z, max.x, max.y, max.z]));
        standing_cell.push(i);
        w.cells.push(WorldCell {
            shard: c.shard as u32,
            turn: c.turn,
            height: c.height,
            far_record: c.shard as u32,
            bounds_min: min.to_array(),
            bounds_max: max.to_array(),
            first_mover: w.movers.len() as u32,
            first_light: w.lights.len() as u32,
            mover_count: z.movers.len() as u16,
            light_count: z.lights.len() as u16,
            ..Default::default()
        });
        w.far_morphs.push(z.morph);
        w.movers.extend(z.movers.iter().map(|m| BigMover { cell: i as u32, ..*m }));
        w.lights.extend(z.lights.iter().map(|l| BigLight { cell: i as u32, ..*l }));
    }
    if let Some(o) = overlap(&standing) {
        let name = |k: usize| {
            let i = standing_cell[k];
            let (x, z) = ((i % side) as i32 - layout.half, (i / side) as i32 - layout.half);
            format!("{} in cell ({x}, {z})", layout.shards[list[i].shard as usize])
        };
        return Err(format!("{} and {} overlap by {:.2} m", name(o.a), name(o.b), o.metres));
    }

    // Blocks of 3 x 3 cells, then of 9 x 9. Each is in metres from the middle
    // of its middle cell, even where that cell is past the edge.
    let wide = side.div_ceil(3);
    let blocks: Vec<Shape> = (0..wide * wide)
        .into_par_iter()
        .map(|b| {
            let mut s = Shape::default();
            for (i, by) in nine(side, b % wide, b / wide, PITCH as f64) {
                let c = &list[i];
                if c.shard >= 0 {
                    let by = by + DVec3::Y * c.height as f64;
                    s.add(&zones[c.shard as usize].small, c.turn, by);
                }
            }
            s
        })
        .collect();
    let wider = wide.div_ceil(3);
    let supers: Vec<Shape> = (0..wider * wider)
        .into_par_iter()
        .map(|b| {
            sheet(|x, z| {
                let (x, z) = (b % wider * 9 + x, b / wider * 9 + z);
                let c = (x < side && z < side).then(|| list[z * side + x])?;
                Some((zones.get(c.shard as usize)?, c.height))
            })
        })
        .collect();
    w.blocks = blocks.iter().map(Shape::block).collect::<Result<_, _>>()?;
    w.super_blocks = supers.iter().map(Shape::block).collect::<Result<_, _>>()?;

    let report = report(&w, &zones, &how);
    if layout.new_form {
        return new_form(w, &zones, layout, report);
    }
    let file = w.write().map_err(|e| format!("{e}\n{report}"))?;
    World::parse(&file).map_err(|e| format!("the cook made a world it can't read: {e}"))?;
    let report = format!("{report}  the file itself: {} bytes\n", file.len());
    Ok(CookedWorld { file, report })
}

/// The same world, for zones in the new form.
fn new_form(w: WorldParts, zones: &[Zone], layout: &Layout, report: String) -> Result<CookedWorld, String> {
    let mut parts = WorldFileParts { side: w.side, pitch: w.pitch, seed: w.seed, ..Default::default() };
    for (z, name) in zones.iter().zip(&layout.shards) {
        let (look, kind) = z.look.as_ref().ok_or_else(|| format!("{name} is in the old form, and others aren't"))?;
        parts.kinds.push(*kind);
        parts.names.push(String::from_utf8_lossy(&z.entry.name).trim_end_matches('\0').to_string());
        parts.pieces.push(Piece { look: **look, morph: z.morph });
    }
    // Kinds in the order in which a curve through all cells first meets them.
    let mut order: Vec<(u32, u32)> = vec![(u32::MAX, 0); zones.len()];
    order.iter_mut().zip(0..).for_each(|(o, k)| o.1 = k);
    for (i, c) in w.cells.iter().enumerate().filter(|(_, c)| c.shard != NONE) {
        let at = curve((i % w.side as usize) as u32, (i / w.side as usize) as u32);
        let first = &mut order[c.shard as usize].0;
        *first = at.min(*first);
    }
    order.sort_unstable();
    parts.near = order.into_iter().map(|o| o.1).collect();
    (parts.cells, parts.blocks, parts.super_blocks) = (w.cells, w.blocks, w.super_blocks);
    (parts.movers, parts.lights) = (w.movers, w.lights);
    let file = parts.write(&|b| zstd::bulk::compress(b, 19).expect("zstd into memory")).map_err(|e| e.to_string())?;

    // Read back, as a page would.
    let mut words = vec![0u32; file.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(&file);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let broken = |e: format::Error| format!("the cook made a world it can't read: {e}");
    let front = WorldFront::read(bytes).map_err(broken)?;
    let mut u = Unpacker::default();
    for (k, p) in parts.pieces.iter().enumerate() {
        let e = front.entries().map_err(broken)?.get(front.kinds[k].piece as usize).ok_or("a kind without a piece")?;
        let back = front.piece(k, &file[e.offset as usize..][..e.len as usize], &mut u).map_err(broken)?;
        if *back != *p {
            return Err(format!("the piece of {} changed on its way through the file", parts.names[k]));
        }
    }
    let pieces = file.len() - front.head.front_len as usize;
    let report = format!(
        "{report}  the file itself: {} bytes. {} of them are needed at the start; the other {pieces} are what stands \
         in for zones without a seat, {} bytes for each kind on average\n",
        file.len(),
        front.head.front_len,
        pieces / zones.len()
    );
    Ok(CookedWorld { file, report })
}

/// The place of a cell along a Hilbert curve through 1024 x 1024 cells.
fn curve(mut x: u32, mut z: u32) -> u32 {
    let mut at = 0;
    for bit in (0..10).rev() {
        let (a, b) = (x >> bit & 1, z >> bit & 1);
        at = at << 2 | (3 * a) ^ b;
        if b == 0 {
            if a == 1 {
                (x, z) = (!x & 1023, !z & 1023);
            }
            (x, z) = (z, x);
        }
    }
    at
}

fn report(w: &WorldParts, zones: &[Zone], how: &str) -> String {
    let mut t = String::new();
    let _ = writeln!(t, "world: {0} x {0} cells, {1} kinds of zone, {how}", w.side, zones.len());
    for (i, z) in zones.iter().enumerate() {
        let name = String::from_utf8_lossy(&z.entry.name);
        let _ = writeln!(
            t,
            "  {:<20} {:>5} times  far shape {:>3} triangles, off by {:>6.1} m  in blocks {:>2}, \
             {:>6.1} m  movers {}  lights {}",
            name.trim_end_matches('\0'),
            w.cells.iter().filter(|c| c.shard == i as u32).count(),
            z.far.header.triangle_count,
            z.far.header.error,
            z.small.tris.len(),
            z.small.error,
            z.movers.len(),
            z.lights.len()
        );
    }
    let n = w.cells.len();
    let parts = [
        ("cells", n, size_of::<WorldCell>()),
        ("far records, one a cell", n, FAR_RECORD_SIZE),
        ("where their points go", n, size_of::<FarMorph>()),
        ("3 x 3 blocks", w.blocks.len(), BLOCK_SIZE),
        ("9 x 9 blocks", w.super_blocks.len(), BLOCK_SIZE),
        ("big movers", w.movers.len(), size_of::<BigMover>()),
        ("big lights", w.lights.len(), size_of::<BigLight>()),
        ("kinds of zone", w.shards.len(), size_of::<WorldShard>()),
    ];
    let _ = writeln!(t, "  always in memory:");
    for (name, count, size) in parts {
        let _ = writeln!(t, "    {name:<24} {count:>6} x {size:>5} = {:>11} bytes", count * size);
    }
    let all = w.resident_bytes();
    let share = all as f64 * 100.0 / WORLD_BUDGET as f64;
    let _ = writeln!(
        t,
        "    {:<40} {all:>11} bytes, {share:.1}% of the pool of {WORLD_BUDGET}",
        "all of it"
    );
    t
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `n` boxes in a row.
    fn boxes(n: usize) -> Shape {
        let mut s = Shape::default();
        for b in 0..n {
            let first = s.points.len() as u32;
            for k in 0..8 {
                let p = DVec3::new((k & 1) as f64, (k >> 1 & 1) as f64, (k >> 2) as f64);
                let mut look = Point::default();
                look.set_color([(b * 255 / n) as u8, 90, 40, 0]);
                let at = p * (10.0 + b as f64) + DVec3::X * (b as f64 * 24.0 - 200.0);
                s.points.push((at, look));
            }
            let faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
            for [a, b2, c, d] in faces {
                let flags = if b % 2 == 0 { FAR_TRI_FLAT } else { 0 };
                s.tris.push(([a, b2, c].map(|v| v + first), flags));
                s.tris.push(([a, c, d].map(|v| v + first), flags));
            }
        }
        s
    }

    #[test]
    fn reduced_shapes_fit_and_slide() {
        let s = boxes(18);
        let (small, to) = s.reduced(CELL_POINTS, CELL_TRIANGLES, HALF_CELL).expect("fits");
        assert!(!small.tris.is_empty() && small.points.len() <= CELL_POINTS);
        assert!(small.tris.len() <= CELL_TRIANGLES);
        // The finer shape with its points moved is the coarser one, triangle by triangle. Those that came together are one.
        let place = |p: &(DVec3, Point)| p.0.to_array().map(f64::to_bits);
        let mut there = std::collections::HashSet::new();
        let first = |t: &[[u64; 3]; 3]| (0..3).min_by_key(|&k| t[k]).unwrap();
        let moved: Vec<_> = s
            .tris
            .iter()
            .map(|(t, f)| (t.map(|v| place(&s.points[to[v as usize] as usize])), *f))
            .filter(|(t, _)| t[0] != t[1] && t[1] != t[2] && t[2] != t[0])
            .filter(|(t, f)| there.insert(([0, 1, 2].map(|k| t[(first(t) + k) % 3]), *f)))
            .collect();
        let drawn: Vec<_> = small
            .tris
            .iter()
            .map(|(t, f)| (t.map(|v| place(&small.points[v as usize])), *f))
            .collect();
        assert_eq!(moved, drawn);
    }

    #[test]
    fn four_quarter_turns_are_none() {
        let p = DVec3::new(3.0, 1.0, -7.0);
        assert_eq!((0..4).fold(p, |p, _| turned(p, 1)), p);
        assert_eq!(turned(turned(p, 1), 1), turned(p, 2));
        assert_eq!(turned(turned(p, 2), 1), turned(p, 3));
        // East goes to north, which is -Z.
        assert_eq!(turned(DVec3::X, 1), -DVec3::Z);
    }
}
