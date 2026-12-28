//! Baked pictures for surfaces that points can't show from far away: lettering, lit windows.
//!
//! A surface past 240 m is one colour a point. Where that is visibly wrong, this module lays
//! the surface flat in islands, runs the zone's own shader all over them and packs the
//! results into an atlas. Everything else stays as it is.
//!
//! The stored colour is finished light, before fog and exposure, over the atlas's `scale`.
//!
//! **Unfinished.** Not in lib.rs yet, and nothing calls it. Its own tests pass, with made-up
//! shaders. Not yet seen on a real sign or wall, so `Options::good` and the sizes are guesses,
//! and how long a whole zone takes isn't known: a first run on a city of towers hadn't finished in
//! 280 s. It needs `Evaluator::texels`, which the cook doesn't have yet.

use crate::evaluate::SpotOut;
use crate::look::{Look, Spot};
use crate::texture::{GUTTER, Mip, Picture, USEFUL, to_srgb};
use crate::wspack::{Alpha, Result, Space};
use format::NONE;
use glam::{Vec2, Vec3, Vec4};
use rayon::prelude::*;
use std::f32::consts::{FRAC_PI_2, PI};

/// One place on a surface as one pixel sees it.
#[derive(Clone, Copy, Debug)]
pub struct Texel {
    pub material: u32,
    /// Its `uv_size` and `size` say nothing here: the four gradients do.
    pub spot: Spot,
    pub ddx_uv: Vec2,
    pub ddy_uv: Vec2,
    pub ddx_pos: Vec3,
    pub ddy_pos: Vec3,
    pub view: Vec3,
    pub dist: f32,
    pub time: f32,
    pub seed: f32,
}

/// Runs a zone's shaders.
pub trait Paint: Sync {
    /// How the material mixes with what is behind it, and the opacity where a mask cuts.
    fn alpha(&self, material: u32) -> (Alpha, f32);
    /// Whether its shader returns finished light.
    fn unlit(&self, material: u32) -> bool;
    fn run(&self, spots: &[Texel]) -> Result<Vec<SpotOut>>;
}

pub struct Input<'a> {
    pub points: &'a [Spot],
    /// What the file will hold for those points.
    pub looks: &'a [Look],
    pub tris: &'a [[u32; 3]],
    /// One for each triangle.
    pub materials: &'a [u32],
    /// How many more placements the same shape has.
    pub others: usize,
    /// One of them: the same points in the same order.
    pub other: &'a (dyn Fn(usize) -> Vec<Spot> + Sync),
}

#[derive(Clone, Debug)]
pub struct Options {
    /// Metres a texel, coarsest first.
    pub sizes: Vec<f32>,
    /// How far off a colour may be on screen, of 255.
    pub off: f32,
    /// The share of an island that may be further off than that before it needs a picture.
    pub share: f32,
    /// The share of a picture that may still be further off.
    pub good: f32,
    /// Smaller islands never get a picture, in square metres.
    pub least_area: f32,
    /// Islands stop growing at this many metres across.
    pub span: f32,
    /// Texels across an atlas, at most.
    pub atlas: usize,
    /// Most placements that may each have a picture of their own.
    pub own_pictures: usize,
}
impl Default for Options {
    fn default() -> Self {
        Self {
            sizes: vec![0.5, 0.25, 0.125],
            off: 25.0,
            share: 0.02,
            good: 0.05,
            least_area: 1.0,
            span: 60.0,
            atlas: 34 * USEFUL,
            own_pictures: 8,
        }
    }
}

pub struct Atlas {
    /// One if all placements look alike, else one for each, that of `points` first.
    pub pictures: Vec<Picture>,
    /// The stored colour times this is light.
    pub scale: f32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Line {
    pub islands: usize,
    pub area: f32,
    pub texels: usize,
}
impl Line {
    fn add(&mut self, area: f32, texels: usize) {
        self.islands += 1;
        self.area += area;
        self.texels += texels;
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Report {
    /// Good enough as points.
    pub plain: Line,
    /// Charted, one for each of `Options::sizes`.
    pub charted: Vec<Line>,
    /// Among those, the ones that are much better than points but still not good.
    pub rough: Line,
    /// No chart shows them clearly better than points do.
    pub refused: Line,
    /// Share of the charted area too far off: as points, and as charts.
    pub before: f32,
    pub after: f32,
    /// Brightness of the charts over that of the surfaces they show.
    pub drift: f32,
    /// Texels inside islands over all texels of the atlases.
    pub filled: f32,
    /// Metres of cuts through a surface, for each material that has any.
    pub seams: Vec<(u32, f32)>,
    pub notes: Vec<String>,
}

#[derive(Default)]
pub struct Charts {
    /// u16 / 65535 across the atlas, for each corner. All zero: no chart.
    pub uv: Vec<[[u16; 2]; 3]>,
    /// For each triangle, its place in `atlases`, or NONE.
    pub atlas: Vec<u32>,
    pub atlases: Vec<Atlas>,
    pub report: Report,
}

/// Charts are seen from here on.
const NEAREST: f32 = 240.0;
/// Rows of the screen over twice the tangent of half its angle: 2,234 rows, 60 degrees.
const FOCAL: f32 = 1934.7;
/// Places are judged this wide, in metres: two pixels. An edge that is one pixel softer than
/// it was is still the same edge.
const JUDGED: f32 = 2.0 * NEAREST / FOCAL;
/// The distance that points are baked for too, so that the two match.
const BAKED_FROM: f32 = 400.0;
/// Mips whose border still holds: 4, 2 and 1 texels.
const MIPS: usize = 3;
/// Samples along each side of a texel.
const FINE: usize = 4;
/// Shader runs in one go.
const RUNS: usize = 1 << 20;
/// Triangles further than 32 degrees from the island's own direction don't join it.
const BEND: f32 = 0.848;

/// Triangles laid flat together.
#[derive(Clone, Debug)]
struct Island {
    tris: Vec<u32>,
    /// Across and up, in the plane.
    x: Vec3,
    y: Vec3,
    min: Vec2,
    size: Vec2,
    area: f32,
}

impl Island {
    fn flat(&self, p: Vec3) -> Vec2 {
        Vec2::new(p.dot(self.x), p.dot(self.y)) - self.min
    }
    /// Useful texels, whole blocks of four so that mips line up.
    fn texels(&self, m: f32) -> [usize; 2] {
        (self.size / m).to_array().map(|v| (v.ceil() as usize).max(1).next_multiple_of(4))
    }
    /// From flat metres to useful texels: `at / m + this`.
    fn margin(&self, m: f32) -> Vec2 {
        let [w, h] = self.texels(m);
        (Vec2::new(w as f32, h as f32) - self.size / m) / 2.0
    }
}

/// A triangle in its island's plane, with how everything changes across it.
struct Face {
    p: [Vec2; 3],
    /// One over twice its area; negative if it lies the other way round.
    k: f32,
    v: [Spot; 3],
    /// How the weights of the corners change along x and along y.
    dx: Vec3,
    dy: Vec3,
}

impl Face {
    /// `points` may be those of another placement. The layout is always the first one's.
    fn new(island: &Island, layout: &[Spot], points: &[Spot], t: [u32; 3]) -> Self {
        let p = t.map(|i| island.flat(layout[i as usize].pos));
        let two = (p[1] - p[0]).perp_dot(p[2] - p[0]);
        let k = if two.abs() > 1e-9 { 1.0 / two } else { 0.0 };
        let dx = Vec3::new(p[1].y - p[2].y, p[2].y - p[0].y, p[0].y - p[1].y) * k;
        let dy = Vec3::new(p[2].x - p[1].x, p[0].x - p[2].x, p[1].x - p[0].x) * k;
        Self { p, k, v: t.map(|i| points[i as usize]), dx, dy }
    }
    fn weights(&self, at: Vec2) -> Vec3 {
        let b = (at - self.p[0]).perp_dot(self.p[2] - self.p[0]) * self.k;
        let c = (self.p[1] - self.p[0]).perp_dot(at - self.p[0]) * self.k;
        Vec3::new(1.0 - b - c, b, c)
    }
    /// One look at the surface. `step` is how wide it is, in metres. `turn` is where around
    /// the normal the eye stands, 39 degrees off it.
    fn texel(&self, material: u32, w: Vec3, step: f32, turn: f32, time: f32) -> Texel {
        let v = &self.v;
        let uv = |w: Vec3| v[0].uv * w.x + v[1].uv * w.y + v[2].uv * w.z;
        let three = |f: fn(&Spot) -> Vec3, w: Vec3| f(&v[0]) * w.x + f(&v[1]) * w.y + f(&v[2]) * w.z;
        let four = |f: fn(&Spot) -> Vec4| f(&v[0]) * w.x + f(&v[1]) * w.y + f(&v[2]) * w.z;
        let normal = three(|s| s.normal, w).normalize_or(Vec3::Y);
        let side = normal.cross(Vec3::Y).normalize_or(Vec3::X);
        let up = side.cross(normal);
        let (ddx_uv, ddy_uv) = (uv(self.dx) * step, uv(self.dy) * step);
        Texel {
            material,
            spot: Spot {
                pos: three(|s| s.pos, w),
                normal,
                uv: uv(w),
                uv_size: ddx_uv.length().max(ddy_uv.length()),
                color: four(|s| s.color),
                extra: four(|s| s.extra),
                light: [0, 1].map(|k| (0..3).map(|i| v[i].light[k] * w[i]).sum()),
                size: step,
                ..v[0]
            },
            ddx_uv,
            ddy_uv,
            ddx_pos: three(|s| s.pos, self.dx) * step,
            ddy_pos: three(|s| s.pos, self.dy) * step,
            view: (normal + (side * turn.cos() + up * turn.sin()) * 0.8).normalize(),
            dist: BAKED_FROM,
            time,
            seed: 0.5,
        }
    }
}

/// Finished light: `ws_shade` without lamps and highlights.
fn finish(color: Vec3, glow: Vec3, unlit: bool, s: &Spot, z: &Space) -> Vec3 {
    if unlit {
        return (color + glow).max(Vec3::ZERO);
    }
    let up = s.normal.y * 0.5 + 0.5;
    let mut light = Vec3::from(z.ambient.down).lerp(Vec3::from(z.ambient.up), up) * s.light[1];
    if let Some(sun) = &z.sun {
        let facing = s.normal.dot(Vec3::from(sun.dir).normalize_or(Vec3::Y)).max(0.0);
        light += Vec3::from(sun.color) * facing * s.light[0];
    }
    (color * light / PI + glow).max(Vec3::ZERO)
}

/// What a screen shows, 0 to 255, of light from the nearest distance.
fn shown(light: Vec3, z: &Space) -> Vec3 {
    let deep = z.fog.density * (NEAREST - z.fog.start).max(0.0);
    let c = Vec3::from(z.fog.color).lerp(light, (-deep * deep).exp()) * z.exposure / 0.6;
    let v = Vec3::new(
        c.dot(Vec3::new(0.59719, 0.35458, 0.04823)),
        c.dot(Vec3::new(0.076, 0.90834, 0.01566)),
        c.dot(Vec3::new(0.0284, 0.13383, 0.83777)),
    );
    let v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
    let c = Vec3::new(
        v.dot(Vec3::new(1.60475, -0.53108, -0.07367)),
        v.dot(Vec3::new(-0.10208, 1.10813, -0.00605)),
        v.dot(Vec3::new(-0.00327, -0.07276, 1.07602)),
    );
    Vec3::from(c.to_array().map(|v| to_srgb(v.clamp(0.0, 1.0)) * 255.0))
}

fn brightness(c: Vec3) -> f32 {
    c.dot(Vec3::new(0.2126, 0.7152, 0.0722))
}

type Place = [u32; 3];

/// The edges of some triangles by where they are, each with triangle * 3 + side.
fn edges(input: &Input, wanted: impl Fn(usize) -> bool) -> Vec<([Place; 2], u32)> {
    let mut out: Vec<([Place; 2], u32)> = Vec::new();
    for (i, t) in input.tris.iter().enumerate().filter(|(i, _)| wanted(*i)) {
        for k in 0..3 {
            // Adding zero makes both zeros the same one.
            let ends = [t[k], t[(k + 1) % 3]]
                .map(|v| input.points[v as usize].pos.to_array().map(|c| (c + 0.0).to_bits()));
            out.push(([ends[0].min(ends[1]), ends[0].max(ends[1])], (i * 3 + k) as u32));
        }
    }
    out.par_sort_unstable();
    out
}

/// Joins triangles that share an edge, a material and a space and face nearly the same way.
/// Large triangles start islands. None lies on top of itself when laid flat.
fn islands(input: &Input, wanted: &[bool], o: &Options) -> Vec<Island> {
    let at = |v: u32| input.points[v as usize].pos;
    let area2: Vec<Vec3> =
        input.tris.par_iter().map(|t| (at(t[1]) - at(t[0])).cross(at(t[2]) - at(t[0]))).collect();
    let normal: Vec<Vec3> = area2.iter().map(|n| n.normalize_or_zero()).collect();
    let class = |t: usize| (input.materials[t], input.points[input.tris[t][0] as usize].space);

    // Across each edge, the triangle that carries on most smoothly.
    let mut next = vec![[NONE; 3]; input.tris.len()];
    for same in edges(input, |t| wanted[t]).chunk_by(|a, b| a.0 == b.0) {
        for &(_, e) in same {
            let (t, k) = ((e / 3) as usize, (e % 3) as usize);
            let mut best = BEND;
            for &(_, f) in same {
                let u = (f / 3) as usize;
                let d = normal[t].dot(normal[u]);
                if u != t && class(u) == class(t) && d > best {
                    (best, next[t][k]) = (d, u as u32);
                }
            }
        }
    }

    let mut order: Vec<u32> = (0..input.tris.len() as u32)
        .filter(|&t| wanted[t as usize] && normal[t as usize] != Vec3::ZERO)
        .collect();
    order.sort_by(|&a, &b| {
        let size = |t: u32| area2[t as usize].length_squared();
        size(b).total_cmp(&size(a)).then(a.cmp(&b))
    });
    let mut free = vec![false; input.tris.len()];
    for &t in &order {
        free[t as usize] = true;
    }
    let mut out = Vec::new();
    for &first in &order {
        if !free[first as usize] {
            continue;
        }
        let n = normal[first as usize];
        let x = n.any_orthonormal_vector();
        let y = n.cross(x);
        let bounds = |t: u32| {
            let p = input.tris[t as usize].map(|v| Vec2::new(at(v).dot(x), at(v).dot(y)));
            (p[0].min(p[1]).min(p[2]), p[0].max(p[1]).max(p[2]))
        };
        let (mut min, mut max) = bounds(first);
        let span = o.span.max((max - min).max_element());
        let mut tris = vec![first];
        free[first as usize] = false;
        let mut k = 0;
        while k < tris.len() {
            for u in next[tris[k] as usize] {
                if u == NONE || !free[u as usize] || normal[u as usize].dot(n) < BEND {
                    continue;
                }
                let (a, b) = bounds(u);
                let (a, b) = (min.min(a), max.max(b));
                if (b - a).max_element() <= span {
                    (min, max) = (a, b);
                    free[u as usize] = false;
                    tris.push(u);
                }
            }
            k += 1;
        }
        let mut island = lay(input, tris, &area2);
        // Those that would lie on top of others start over on their own. The first never does.
        let above = overlapping(input, &island);
        if !above.is_empty() {
            for &t in &above {
                free[t as usize] = true;
            }
            island.tris.retain(|&t| !free[t as usize]);
            island = lay(input, island.tris, &area2);
        }
        out.push(island);
    }
    out
}

/// Turns the island so that it fills its rectangle best, wider than high.
fn lay(input: &Input, tris: Vec<u32>, area2: &[Vec3]) -> Island {
    let n = tris.iter().map(|&t| area2[t as usize]).sum::<Vec3>().normalize_or(Vec3::Y);
    let x = n.any_orthonormal_vector();
    let y = n.cross(x);
    let flat: Vec<Vec2> = tris
        .iter()
        .flat_map(|&t| input.tris[t as usize].map(|v| input.points[v as usize].pos))
        .map(|p| Vec2::new(p.dot(x), p.dot(y)))
        .collect();
    let mut ways: Vec<Vec2> =
        flat.chunks(3).flat_map(|p| [p[1] - p[0], p[2] - p[1], p[0] - p[2]]).collect();
    // A stable sort, so equal lengths stay in the triangles' order.
    ways.sort_by(|a, b| b.length_squared().total_cmp(&a.length_squared()));
    ways.truncate(12);
    let mut best = (f32::INFINITY, Vec2::X, Vec2::ZERO, Vec2::ZERO);
    for way in ways {
        let way = way.normalize_or(Vec2::X);
        for way in [way, way.perp()] {
            let (mut min, mut max) = (Vec2::INFINITY, Vec2::NEG_INFINITY);
            for p in &flat {
                let p = Vec2::new(p.dot(way), way.perp_dot(*p));
                (min, max) = (min.min(p), max.max(p));
            }
            let size = max - min;
            if size.x >= size.y * 0.999 && size.element_product() < best.0 * 0.999 {
                best = (size.element_product(), way, min, size);
            }
        }
    }
    let (_, way, min, size) = best;
    let across = x * way.x + y * way.y;
    let area = tris.iter().map(|&t| area2[t as usize].length() / 2.0).sum();
    Island { tris, x: across, y: n.cross(across), min, size, area }
}

/// Triangles that would lie on top of earlier ones.
fn overlapping(input: &Input, island: &Island) -> Vec<u32> {
    if island.tris.len() < 2 {
        return vec![];
    }
    let m = (island.size.max_element() / 512.0).max(0.1);
    let grid = (island.size / m).to_array().map(|v| v.ceil() as usize + 1);
    let mut taken = vec![false; grid[0] * grid[1]];
    let (mut out, mut mine) = (vec![], vec![]);
    for &t in &island.tris {
        let f = Face::new(island, input.points, input.points, input.tris[t as usize]);
        let mut free = true;
        mine.clear();
        cover(&f, m, Vec2::ZERO, grid, |i, w| {
            // Only clearly inside, so that neighbours may share an edge.
            if w.min_element() > 0.001 {
                free &= !taken[i];
                mine.push(i);
            }
        });
        if free {
            mine.iter().for_each(|&i| taken[i] = true);
        } else {
            out.push(t);
        }
    }
    out
}

/// Calls back for every point of a grid that lies in the triangle: its number, and the
/// weights there. The grid is `m` metres wide, and moved by `shift` of its own steps.
fn cover(f: &Face, m: f32, shift: Vec2, grid: [usize; 2], mut each: impl FnMut(usize, Vec3)) {
    let p = f.p.map(|p| p / m + shift - 0.5);
    let min = p[0].min(p[1]).min(p[2]).ceil().max(Vec2::ZERO);
    let max = p[0].max(p[1]).max(p[2]).floor();
    if f.k == 0.0 || max.min_element() < 0.0 {
        return;
    }
    for y in min.y as usize..=(max.y as usize).min(grid[1] - 1) {
        for x in min.x as usize..=(max.x as usize).min(grid[0] - 1) {
            let w = f.weights((Vec2::new(x as f32, y as f32) + 0.5 - shift) * m);
            if w.min_element() >= 0.0 {
                each(y * grid[0] + x, w);
            }
        }
    }
}

/// What fell into a texel: light times opacity, and opacity; and how many samples.
#[derive(Clone, Copy, Default)]
struct Sum {
    light: Vec4,
    samples: f32,
}

/// An island's picture, border included.
#[derive(Clone, Debug, PartialEq)]
struct Sheet {
    /// Useful texels.
    size: [usize; 2],
    /// Light and coverage.
    mips: Vec<Vec<Vec4>>,
}

impl Sheet {
    fn new(size: [usize; 2], mut sums: Vec<Sum>) -> Self {
        let [mut w, mut h] = size;
        let mut mips = Vec::new();
        for mip in 0..MIPS {
            if mip > 0 {
                let from = std::mem::replace(&mut sums, vec![Sum::default(); (w / 2) * (h / 2)]);
                for (i, s) in from.iter().enumerate() {
                    let to = &mut sums[i / w / 2 * (w / 2) + i % w / 2];
                    to.light += s.light;
                    to.samples += s.samples;
                }
                (w, h) = (w / 2, h / 2);
            }
            mips.push(spread(&sums, [w, h], GUTTER >> mip));
        }
        Self { size, mips }
    }
    /// As the graphics card reads the largest mip, `at` in useful texels.
    fn sample(&self, at: Vec2) -> Vec4 {
        let [w, h] = self.size.map(|v| v + 2 * GUTTER);
        let p = at + GUTTER as f32 - 0.5;
        let (i, f) = (p.floor(), p - p.floor());
        let get = |x: usize, y: usize| {
            self.mips[0][(i.y as usize + y).min(h - 1) * w + (i.x as usize + x).min(w - 1)]
        };
        get(0, 0).lerp(get(1, 0), f.x).lerp(get(0, 1).lerp(get(1, 1), f.x), f.y)
    }
}

/// Averages, and carries the edges outwards over everything no sample fell into.
fn spread(sums: &[Sum], [w, h]: [usize; 2], border: usize) -> Vec<Vec4> {
    let (wide, high) = (w + 2 * border, h + 2 * border);
    // Light and opacity spread apart: a hole in a mask has opacity but no colour. The last
    // number is 1 where there is something.
    let mut light = vec![Vec4::ZERO; wide * high];
    let mut solid = vec![Vec4::ZERO; wide * high];
    for (i, s) in sums.iter().enumerate() {
        let to = (i / w + border) * wide + i % w + border;
        if s.light.w > 0.0 {
            light[to] = (s.light / s.light.w).truncate().extend(1.0);
        }
        if s.samples > 0.0 {
            solid[to] = Vec4::new(s.light.w / s.samples, 0.0, 0.0, 1.0);
        }
    }
    for now in [&mut light, &mut solid] {
        let all: Vec4 = now.iter().sum();
        for _ in 0..2 * GUTTER {
            let was = now.clone();
            for (i, c) in now.iter_mut().enumerate().filter(|(_, c)| c.w == 0.0) {
                let (x, y) = (i % wide, i / wide);
                let mut sum = Vec4::ZERO;
                for v in y.saturating_sub(1)..=(y + 1).min(high - 1) {
                    for u in x.saturating_sub(1)..=(x + 1).min(wide - 1) {
                        sum += was[v * wide + u];
                    }
                }
                if sum.w > 0.0 {
                    *c = sum / sum.w;
                }
            }
        }
        let mean = if all.w > 0.0 { all / all.w } else { Vec4::ZERO };
        now.iter_mut().filter(|c| c.w == 0.0).for_each(|c| *c = mean);
    }
    light.iter().zip(&solid).map(|(l, s)| l.truncate().extend(s.x)).collect()
}

/// A place that charts and points are judged at.
struct Probe {
    tri: u32,
    /// Flat metres in its island.
    at: Vec2,
    truth: Vec3,
    /// What the points show there.
    points: Vec3,
}

struct Work<'a> {
    input: &'a Input<'a>,
    paint: &'a dyn Paint,
    zones: &'a [Space],
    o: &'a Options,
}

impl Work<'_> {
    fn zone(&self, t: u32) -> &Space {
        &self.zones[self.input.points[self.input.tris[t as usize][0] as usize].space]
    }
    fn face(&self, i: &Island, points: &[Spot], t: u32) -> Face {
        Face::new(i, self.input.points, points, self.input.tris[t as usize])
    }

    /// Light and opacity of each run.
    fn light(&self, spots: &[Texel]) -> Result<Vec<Vec4>> {
        let mut out = Vec::with_capacity(spots.len());
        for some in spots.chunks(RUNS) {
            let results = self.paint.run(some)?;
            if results.len() != some.len() {
                return Err(format!("chart: {} looks for {} spots", results.len(), some.len()));
            }
            out.par_extend(some.par_iter().zip(&results).map(|(t, r)| {
                let unlit = self.paint.unlit(t.material);
                let z = &self.zones[t.spot.space];
                let c = finish(r.color.into(), r.glow.into(), unlit, &t.spot, z);
                c.extend(match self.paint.alpha(t.material) {
                    (Alpha::Mask, cut) => f32::from(r.alpha >= cut),
                    _ => 1.0,
                })
            }));
        }
        Ok(out)
    }

    /// Runs what each island asks for, about `RUNS` at a time, and hands back the results.
    fn batches<T: Send>(
        &self,
        list: &[&Island],
        cost: impl Fn(&Island) -> usize,
        spots: impl Fn(&Island) -> Vec<Texel> + Sync,
        done: impl Fn(&Island, &[Vec4]) -> T + Sync,
    ) -> Result<Vec<T>> {
        let mut out = Vec::with_capacity(list.len());
        let mut rest = list;
        while !rest.is_empty() {
            let (mut n, mut sum) = (0, 0);
            while n < rest.len() && (n == 0 || sum + cost(rest[n]) <= RUNS) {
                sum += cost(rest[n]);
                n += 1;
            }
            let (some, later) = rest.split_at(n);
            rest = later;
            let jobs: Vec<Vec<Texel>> = some.par_iter().map(|i| spots(i)).collect();
            let results = self.light(&jobs.concat())?;
            let mut from = 0;
            let parts: Vec<&[Vec4]> = jobs
                .iter()
                .map(|j| {
                    from += j.len();
                    &results[from - j.len()..from]
                })
                .collect();
            out.par_extend(some.par_iter().zip(parts).map(|(i, r)| done(i, r)));
        }
        Ok(out)
    }

    /// Paints islands at `m` metres a texel.
    fn bake(&self, list: &[&Island], points: &[Spot], m: f32) -> Result<Vec<Sheet>> {
        // Every sample of every texel: the triangle it hits, and where.
        let samples = |i: &Island| {
            let grid = i.texels(m).map(|v| v * FINE);
            let mut hits = vec![(NONE, Vec3::ZERO); grid[0] * grid[1]];
            for &t in &i.tris {
                let f = self.face(i, points, t);
                cover(&f, m / FINE as f32, i.margin(m) * FINE as f32, grid, |k, w| {
                    if hits[k].0 == NONE {
                        hits[k] = (t, w);
                    }
                });
            }
            hits
        };
        self.batches(
            list,
            |i| (i.area / (m * m)) as usize * FINE * FINE,
            |i| {
                let wide = i.texels(m)[0] * FINE;
                let mut out = Vec::new();
                let mut last: Option<(u32, Face)> = None;
                for (k, (t, w)) in samples(i).into_iter().enumerate().filter(|(_, s)| s.0 != NONE) {
                    if last.as_ref().is_none_or(|l| l.0 != t) {
                        last = Some((t, self.face(i, points, t)));
                    }
                    let Some((_, f)) = &last else { continue };
                    let (x, y) = (k % wide % FINE, k / wide % FINE);
                    // Each row and each column of a texel sees all four sides, and every
                    // sample has a time of its own.
                    let turn = ((x + y * 2 + y / 2) % 4) as f32 * FRAC_PI_2 + 0.6;
                    let time = (y * FINE + x) as f32 * 2.37;
                    let material = self.input.materials[t as usize];
                    out.push(f.texel(material, w, m / FINE as f32, turn, time));
                }
                out
            },
            |i, results| {
                let [w, h] = i.texels(m);
                let mut sums = vec![Sum::default(); w * h];
                let hit = samples(i);
                for (k, c) in (0..hit.len()).filter(|&k| hit[k].0 != NONE).zip(results) {
                    let (x, y) = (k % (w * FINE) / FINE, k / (w * FINE) / FINE);
                    let to = &mut sums[y * w + x];
                    to.light += c.truncate().extend(1.0) * c.w;
                    to.samples += 1.0;
                }
                Sheet::new([w, h], sums)
            },
        )
    }

    /// Spreads test places over islands and looks at each from sides and at times that `bake`
    /// doesn't use.
    fn probe(&self, list: &[&Island], points: &[Spot]) -> Result<Vec<Vec<Probe>>> {
        const LOOKS: usize = 16;
        let count = |i: &Island| ((i.area / 4.0) as usize).clamp(32, 128);
        // For each place, which of the island's triangles, and where in it.
        let places = |i: &Island, faces: &[Face]| {
            let sizes: Vec<f32> =
                faces.iter().map(|f| if f.k == 0.0 { 0.0 } else { (1.0 / f.k).abs() }).collect();
            let all: f32 = sizes.iter().sum();
            let (mut k, mut sum) = (0, sizes[0]);
            let mut out = Vec::with_capacity(count(i));
            for n in 0..count(i) {
                let want = (n as f32 + 0.5) / count(i) as f32 * all;
                while sum < want && k + 1 < faces.len() {
                    k += 1;
                    sum += sizes[k];
                }
                // Even over a square; folded, over a triangle.
                let mut b = (n as f32 * 0.754_877_7 + 0.5).fract();
                let mut c = (n as f32 * 0.569_840_3 + 0.5).fract();
                if b + c > 1.0 {
                    (b, c) = (1.0 - b, 1.0 - c);
                }
                out.push((k, Vec3::new(1.0 - b - c, b, c)));
            }
            out
        };
        let faces = |i: &Island| -> Vec<Face> {
            i.tris.iter().map(|&t| self.face(i, points, t)).collect()
        };
        self.batches(
            list,
            |i| count(i) * LOOKS,
            |i| {
                let faces = faces(i);
                let mut out = Vec::with_capacity(count(i) * LOOKS);
                for (k, middle) in places(i, &faces) {
                    let material = self.input.materials[i.tris[k] as usize];
                    for n in 0..LOOKS {
                        let part = |by: f32| ((n as f32 * by + 0.5).fract() - 0.5) * JUDGED;
                        let f = &faces[k];
                        let w = middle + f.dx * part(0.754_877_7) + f.dy * part(0.569_840_3);
                        let w = if w.min_element() < 0.0 { middle } else { w };
                        let turn = ((n + n / 4) % 4) as f32 * FRAC_PI_2 + 1.4;
                        out.push(f.texel(material, w, JUDGED / 4.0, turn, n as f32 * 4.61 + 1.13));
                    }
                }
                out
            },
            |i, results| {
                let faces = faces(i);
                let mut out = Vec::with_capacity(count(i));
                for ((k, w), looks) in places(i, &faces).into_iter().zip(results.chunks(LOOKS)) {
                    let (f, t) = (&faces[k], i.tris[k]);
                    let sum: Vec4 = looks.iter().map(|c| c.truncate().extend(1.0) * c.w).sum();
                    if sum.w == 0.0 {
                        continue;
                    }
                    let unlit = self.paint.unlit(self.input.materials[t as usize]);
                    let mut have = Vec3::ZERO;
                    for (&v, w) in self.input.tris[t as usize].iter().zip(w.to_array()) {
                        let l = &self.input.looks[v as usize];
                        let c = Vec3::from(l.color);
                        let paint = if unlit { Vec3::ZERO } else { c };
                        have += finish(paint, c * l.glow, unlit, &points[v as usize], self.zone(t)) * w;
                    }
                    out.push(Probe {
                        tri: t,
                        at: f.p[0] * w.x + f.p[1] * w.y + f.p[2] * w.z,
                        truth: sum.truncate() / sum.w,
                        points: have,
                    });
                }
                out
            },
        )
    }

    /// The share of places that are too far off.
    fn share(&self, probes: &[Probe], have: impl Fn(&Probe) -> Vec3) -> f32 {
        let bad = probes.iter().filter(|p| {
            let z = self.zone(p.tri);
            (shown(p.truth, z) - shown(have(p), z)).abs().max_element() > self.o.off
        });
        bad.count() as f32 / probes.len().max(1) as f32
    }
}

/// An island that gets a picture.
struct Chosen {
    island: Island,
    /// Which of `Options::sizes`.
    size: usize,
    sheet: Sheet,
    probes: Vec<Probe>,
    before: f32,
    after: f32,
}

fn charted(island: &Island, m: f32, sheet: &Sheet, p: &Probe) -> Vec3 {
    let at = p.at / m + island.margin(m);
    let four = [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0)]
        .map(|(x, y)| sheet.sample(at + Vec2::new(x, y) * JUDGED / 4.0 / m));
    four.iter().sum::<Vec4>().truncate() / 4.0
}

/// Finds the surfaces that points can't show and paints pictures of them.
pub fn charts(input: &Input, paint: &dyn Paint, zones: &[Space], o: &Options) -> Result<Charts> {
    let mut out = Charts {
        uv: vec![[[0; 2]; 3]; input.tris.len()],
        atlas: vec![NONE; input.tris.len()],
        ..Default::default()
    };
    out.report.charted = vec![Line::default(); o.sizes.len()];
    let work = Work { input, paint, zones, o };
    let wanted: Vec<bool> = input
        .materials
        .iter()
        .map(|&m| matches!(paint.alpha(m).0, Alpha::Opaque | Alpha::Mask))
        .collect();
    let mut all = islands(input, &wanted, o);
    all.retain(|i| i.area >= o.least_area);

    let probes = work.probe(&all.iter().collect::<Vec<_>>(), input.points)?;
    let mut open: Vec<(Island, Vec<Probe>, f32)> = Vec::new();
    for (island, probes) in all.into_iter().zip(probes) {
        let before = work.share(&probes, |p| p.points);
        if before > o.share {
            open.push((island, probes, before));
        } else {
            out.report.plain.add(island.area, 0);
        }
    }

    // The coarsest picture that is good enough, or else the finest one if it helps a lot.
    let mut chosen: Vec<Chosen> = Vec::new();
    for (size, &m) in o.sizes.iter().enumerate() {
        let sheets = work.bake(&open.iter().map(|i| &i.0).collect::<Vec<_>>(), input.points, m)?;
        for ((island, probes, before), sheet) in std::mem::take(&mut open).into_iter().zip(sheets) {
            let after = work.share(&probes, |p| charted(&island, m, &sheet, p));
            let [w, h] = sheet.size.map(|v| v + 2 * GUTTER);
            let fits = w.max(h) <= o.atlas;
            let last = size + 1 == o.sizes.len();
            if fits && (after <= o.good || last && after <= before / 2.0) {
                if after > o.good {
                    out.report.rough.add(island.area, w * h);
                }
                out.report.charted[size].add(island.area, w * h);
                chosen.push(Chosen { island, size, sheet, probes, before, after });
            } else if last {
                out.report.refused.add(island.area, 0);
            } else {
                open.push((island, probes, before));
            }
        }
    }
    if chosen.is_empty() {
        return Ok(out);
    }

    // Do the other placements look like this one? If not, each needs its own pictures.
    let mut extra: Vec<Vec<Sheet>> = Vec::new();
    if input.others > 0 {
        let asked = if input.others <= 64 { input.others } else { 16 };
        let list: Vec<&Island> = chosen.iter().map(|c| &c.island).collect();
        let mut alike = true;
        for k in 0..asked {
            let points = (input.other)(k * input.others / asked);
            let probes = work.probe(&list, &points)?;
            let bad: f32 = chosen
                .iter()
                .zip(&probes)
                .map(|(c, p)| {
                    work.share(p, |p| charted(&c.island, o.sizes[c.size], &c.sheet, p)) * c.island.area
                })
                .sum();
            let own: f32 = chosen.iter().map(|c| c.after * c.island.area).sum();
            let area: f32 = list.iter().map(|i| i.area).sum();
            if bad > own + o.good * area {
                alike = false;
                break;
            }
        }
        if !alike && input.others + 1 > o.own_pictures {
            out.report.notes.push(format!(
                "{} placements look different from each other, too many for pictures of their own",
                input.others + 1
            ));
            let refused = &mut out.report.refused;
            chosen.iter().for_each(|c| refused.add(c.island.area, 0));
            out.report.charted.fill(Line::default());
            out.report.rough = Line::default();
            return Ok(out);
        }
        if !alike {
            for k in 0..input.others {
                let points = (input.other)(k);
                let mut sheets = Vec::with_capacity(chosen.len());
                for c in &chosen {
                    sheets.append(&mut work.bake(&[&c.island], &points, o.sizes[c.size])?);
                }
                extra.push(sheets);
            }
        }
    }

    let places = pack(&chosen.iter().map(|c| c.sheet.size.map(|v| v + 2 * GUTTER)).collect::<Vec<_>>(), o.atlas);
    let mut sums = [0.0f32; 5];
    for (c, &(atlas, corner)) in chosen.iter().zip(&places.at) {
        let size = places.sizes[atlas as usize];
        let m = o.sizes[c.size];
        let from = Vec2::new(corner[0] as f32, corner[1] as f32) + GUTTER as f32 + c.island.margin(m);
        for &t in &c.island.tris {
            out.atlas[t as usize] = atlas;
            out.uv[t as usize] = input.tris[t as usize].map(|v| {
                let at = c.island.flat(input.points[v as usize].pos) / m + from;
                [at.x / size[0] as f32, at.y / size[1] as f32].map(|v| (v * 65535.0).round() as u16)
            });
        }
        let each = c.island.area / c.probes.len().max(1) as f32;
        for p in &c.probes {
            sums[0] += brightness(p.truth) * each;
            sums[1] += brightness(charted(&c.island, m, &c.sheet, p)) * each;
        }
        sums[2] += c.island.area;
        sums[3] += c.before * c.island.area;
        sums[4] += c.after * c.island.area;
    }
    out.report.drift = if sums[0] > 0.0 { sums[1] / sums[0] } else { 1.0 };
    (out.report.before, out.report.after) = (sums[3] / sums[2], sums[4] / sums[2]);
    let used: usize = chosen.iter().map(|c| c.sheet.size[0] * c.sheet.size[1]).sum();
    out.report.filled = used as f32 / places.sizes.iter().map(|s| s[0] * s[1]).sum::<usize>() as f32;
    out.report.seams = seams(input, &wanted, &chosen);

    let first: Vec<&Sheet> = chosen.iter().map(|c| &c.sheet).collect();
    let sets: Vec<Vec<&Sheet>> =
        std::iter::once(first).chain(extra.iter().map(|s| s.iter().collect())).collect();
    for (n, &size) in places.sizes.iter().enumerate() {
        let mine: Vec<usize> = (0..chosen.len()).filter(|&i| places.at[i].0 == n as u32).collect();
        let brightest = sets
            .iter()
            .flat_map(|s| mine.iter().flat_map(|&i| &s[i].mips[0]))
            .fold(0f32, |a, c| a.max(c.truncate().max_element()));
        let scale = brightest.clamp(1e-3, 16.0);
        let pictures = sets.iter().map(|s| compose(size, scale, mine.iter().map(|&i| (s[i], places.at[i].1))));
        out.atlases.push(Atlas { pictures: pictures.collect(), scale });
    }
    Ok(out)
}

/// Metres of cuts between triangles of one surface that would otherwise share their points.
fn seams(input: &Input, wanted: &[bool], chosen: &[Chosen]) -> Vec<(u32, f32)> {
    let mut island = vec![NONE; input.tris.len()];
    for (n, c) in chosen.iter().enumerate() {
        c.island.tris.iter().for_each(|&t| island[t as usize] = n as u32);
    }
    let mut out: Vec<(u32, f32)> = Vec::new();
    for same in edges(input, |t| wanted[t]).chunk_by(|a, b| a.0 == b.0) {
        for pair in same.windows(2) {
            let [t, u] = [pair[0].1 / 3, pair[1].1 / 3].map(|t| t as usize);
            let m = input.materials[t];
            if island[t] == island[u] || m != input.materials[u] {
                continue;
            }
            let [a, b] = same[0].0.map(|p| Vec3::from(p.map(f32::from_bits)));
            match out.iter_mut().find(|s| s.0 == m) {
                Some(s) => s.1 += a.distance(b),
                None => out.push((m, a.distance(b))),
            }
        }
    }
    out.sort_by_key(|s| s.0);
    out
}

struct Places {
    /// Atlas and corner of each box.
    at: Vec<(u32, [usize; 2])>,
    sizes: Vec<[usize; 2]>,
}

/// Puts boxes on shelves, highest first, each on the first shelf with room.
fn pack(boxes: &[[usize; 2]], most: usize) -> Places {
    let area: usize = boxes.iter().map(|b| b[0] * b[1]).sum();
    let widest = boxes.iter().map(|b| b[0]).max().unwrap_or(4);
    let wide = ((area as f32 / 0.9).sqrt() as usize).max(widest).next_multiple_of(4);
    let wide = if wide > USEFUL { wide.next_multiple_of(USEFUL) } else { wide }.min(most);
    let mut order: Vec<usize> = (0..boxes.len()).collect();
    order.sort_by_key(|&i| (std::cmp::Reverse((boxes[i][1], boxes[i][0])), i));
    let mut out = Places { at: vec![(0, [0; 2]); boxes.len()], sizes: vec![] };
    // Atlas, top, height, and how far it is filled.
    let mut shelves: Vec<(usize, usize, usize, usize)> = Vec::new();
    // Shelves before this one are full to the last block.
    let mut open = 0;
    for i in order {
        let [w, h] = boxes[i];
        while open < shelves.len() && shelves[open].3 + 12 > wide {
            open += 1;
        }
        let found = (open..shelves.len()).find(|&s| shelves[s].3 + w <= wide && h <= shelves[s].2);
        let s = found.unwrap_or_else(|| {
            let last = out.sizes.len();
            if last == 0 || out.sizes[last - 1][1] + h > most {
                out.sizes.push([wide, 0]);
            }
            let n = out.sizes.len() - 1;
            shelves.push((n, out.sizes[n][1], h, 0));
            out.sizes[n][1] += h;
            shelves.len() - 1
        });
        let (atlas, top, _, used) = &mut shelves[s];
        out.at[i] = (*atlas as u32, [*used, *top]);
        *used += w;
    }
    out
}

fn compose<'a>(
    size: [usize; 2],
    scale: f32,
    sheets: impl Iterator<Item = (&'a Sheet, [usize; 2])>,
) -> Picture {
    let mut mips: Vec<Mip> = (0..MIPS)
        .map(|k| {
            let (w, h) = (size[0] >> k, size[1] >> k);
            Mip { w, h, texels: vec![Vec4::ZERO; w * h] }
        })
        .collect();
    let over = Vec3::splat(1.0 / scale).extend(1.0);
    for (sheet, corner) in sheets {
        for (k, (to, from)) in mips.iter_mut().zip(&sheet.mips).enumerate() {
            let wide = (sheet.size[0] + 2 * GUTTER) >> k;
            for (y, row) in from.chunks(wide).enumerate() {
                let at = ((corner[1] >> k) + y) * to.w + (corner[0] >> k);
                for (t, c) in to.texels[at..at + wide].iter_mut().zip(row) {
                    *t = (*c * over).min(Vec4::ONE);
                }
            }
        }
    }
    Picture { mips, repeat: false, srgb: true, layers: 1, exact: false, whole: false, placed: None }
}

#[cfg(test)]
#[path = "chart_tests.rs"]
mod tests;
