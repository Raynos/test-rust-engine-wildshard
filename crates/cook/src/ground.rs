//! One picture of a zone's ground from above, and how much each point is ground.
//!
//! From 3 km away a zone has too few points to hold the colours of fields and paths, so there
//! the renderer takes them from this picture. docs/format.md section 6 says how it is stored
//! and read. Zone authors do nothing for it.
//!
//! The zone is looked at on a grid of columns, 16 to a texel. Upward faces that carry on from
//! column to column are one sheet. A column is ground where exactly one wide sheet passes
//! through it: houses and props aren't wide, and where a bridge, a cave or another floor is,
//! nobody can say which one the picture should show, so there is none.
//!
//! Still water is the one lid that may lie over other ground: one level surface that ends all
//! round at a shore. There the upper of the two is the ground, and the lower one goes with it.

use crate::astc;
use crate::look::{Look, Looks, Spot};
use crate::mesh::{Grid, UV_LOG2, Vert};
use crate::scene::{Set, Source};
use crate::texture::{GUTTER, TILE, USEFUL, to_srgb};
use crate::wspack::{Alpha, Far, Kind, Pack, Result, Side};
use format::types::{GROUND_CELL, GROUND_MIPS, Ground as Record, Texture, TextureMip, codec_id};
use format::write::{PackedSegment, ShardParts};
use glam::{Vec2, Vec3};
use rayon::prelude::*;

/// Columns a texel has each way, and the whole cell.
const FINE: usize = 4;
const SIDE: usize = GROUND_MIPS[0] as usize * FINE;
/// Metres between columns.
const STEP: f32 = GROUND_CELL / SIDE as f32;
/// Layers closer than this are one: a path on a field, tiles on a floor.
const LAYER: f32 = 0.6;
/// Neighbouring columns belong to one sheet if its slope leads from one to the other this well.
const JOINT: f32 = 0.3;
/// A wide sheet has at least this many square metres, and reaches this far.
const WIDE_AREA: f32 = 800.0;
const WIDE_REACH: f32 = 40.0;
/// The ground's weight falls to 0 this many metres beside places that aren't ground.
const TAPER: f32 = 8.0;
/// Smaller gaps than this, in square metres, are only a trunk or a crack.
const SPECK: f32 = 16.0;
/// Up part of the normal of slopes that count fully (45 degrees), and not at all (60).
const LEVEL: f32 = std::f32::consts::FRAC_1_SQRT_2;
const STEEP: f32 = 0.5;
/// Water is level to this many metres. A shore is at most so much higher, and may be missing
/// along this share of the edge.
const LEVEL_WATER: f32 = 0.05;
const SHORE: f32 = 2.0;
const NO_SHORE: f32 = 0.1;
/// Of the land inside the road ring, half this wide, at least this share is ground, or the zone
/// has no picture: roads alone aren't worth one.
const HALF_LAND: f32 = crate::cook::HALF_LAND as f32;
pub const LEAST_SHARE: f32 = 0.1;

/// One upward face in one column.
#[derive(Clone, Copy, Debug)]
struct Layer {
    column: u32,
    y: f32,
    /// Whatever is under this layer and above here is ground too: the bed under water, or the
    /// water that runs on under a shore.
    low: f32,
    /// Metres it climbs in a metre of x and of z.
    slope: Vec2,
    /// Number in the list of placed sets, and the triangle.
    placed: u32,
    tri: u32,
}

/// Where a zone's ground is.
pub struct Ground {
    /// For each column, row by row along x: the ground's top layer.
    columns: Vec<Option<Layer>>,
    /// 0 at the edge of what is ground, 1 from `TAPER` metres inside.
    inside: Vec<f32>,
    /// How much of the cell is ground.
    pub share: f32,
    placed: Vec<(usize, usize)>,
    litter: Vec<glam::Vec4>,
}

/// The finished picture.
pub struct Painted {
    /// Linear colours of each mip.
    pub mips: Vec<Vec<Vec3>>,
    /// Mean of what is ground.
    pub average: Vec3,
    pub share: f32,
    /// What ground that lights itself is divided by.
    pub light: Vec3,
}

fn column_at(x: f32, z: f32) -> [f32; 2] {
    [x, z].map(|v| (v + GROUND_CELL / 2.0) / STEP - 0.5)
}
fn middle(k: usize) -> f32 {
    (k as f32 + 0.5) * STEP - GROUND_CELL / 2.0
}

/// Which way is up on a set's triangle, in zone metres. None if it faces down or is no area.
fn upward(p: [Vec3; 3], mirrored: bool, both: bool) -> Option<Vec3> {
    let n = (p[1] - p[0]).cross(p[2] - p[0]).normalize_or_zero() * if mirrored { -1.0 } else { 1.0 };
    let n = if both && n.y < 0.0 { -n } else { n };
    (n.y > STEEP).then_some(n)
}

/// Shares of the three corners at a place, seen from above.
pub(crate) fn shares(p: [Vec3; 3], x: f32, z: f32) -> Option<[f32; 3]> {
    let [a, b, c] = p.map(|p| glam::DVec2::new(p.x as f64, p.z as f64));
    let at = glam::DVec2::new(x as f64, z as f64);
    let whole = (b - a).perp_dot(c - a);
    let (u, v) = ((at - a).perp_dot(c - a) / whole, (b - a).perp_dot(at - a) / whole);
    // A hair over, so that no column falls between two triangles.
    let ok = u >= -1e-6 && v >= -1e-6 && u + v <= 1.0 + 1e-6;
    ok.then_some([(1.0 - u - v) as f32, u as f32, v as f32])
}

fn corners(src: &Source, set: &Set, place: usize, tri: usize) -> [Vec3; 3] {
    src.tris[tri].map(|v| set.list[place].to.transform_point3(src.pos[v as usize]))
}

/// Joins numbers into sets.
struct Union(Vec<u32>);
impl Union {
    fn find(&mut self, mut i: u32) -> u32 {
        while self.0[i as usize] != i {
            self.0[i as usize] = self.0[self.0[i as usize] as usize];
            i = self.0[i as usize];
        }
        i
    }
    fn join(&mut self, a: u32, b: u32) {
        let (a, b) = (self.find(a), self.find(b));
        self.0[a.max(b) as usize] = a.min(b);
    }
}

impl Ground {
    /// None if the zone has too little ground for a picture.
    pub fn find(pack: &Pack, sources: &[Source], sets: &[Set], _: &Looks) -> Option<Self> {
        let counts = |s: &Set| {
            let m = &pack.json.materials[s.material];
            s.mover.is_none()
                && !matches!(s.kind, Kind::Plant | Kind::Tree)
                && s.far != Far::None
                && m.alpha == Alpha::Opaque
                && sources[s.mesh].leaf.is_none()
        };
        let placed: Vec<(usize, usize)> = sets
            .iter()
            .enumerate()
            .filter(|(_, s)| counts(s))
            .flat_map(|(i, s)| (0..s.list.len()).map(move |k| (i, k)))
            .collect();
        let mut layers: Vec<Layer> = placed
            .par_iter()
            .enumerate()
            .flat_map_iter(|(n, &(s, k))| {
                let set = &sets[s];
                let double = pack.json.materials[set.material].side == Side::Double;
                layers_of(&sources[set.mesh], set, k, n as u32, double)
            })
            .collect();
        layers.par_sort_unstable_by(|a, b| {
            let key = |l: &Layer| (l.column, l.placed, l.tri);
            a.column.cmp(&b.column).then(b.y.total_cmp(&a.y)).then(key(a).cmp(&key(b)))
        });
        let water = waters(&layers, placed.len());
        let columns = ground_of(layers, &water);
        let found = columns.iter().flatten().count();
        let share = found as f32 / columns.len() as f32;
        let edge = ((GROUND_CELL / 2.0 - HALF_LAND) / STEP) as usize;
        let land = |i: &usize| [i % SIDE, i / SIDE].iter().all(|v| (edge..SIDE - edge).contains(v));
        let on_land = (0..columns.len()).filter(land).filter(|&i| columns[i].is_some()).count();
        (on_land as f32 >= LEAST_SHARE * ((SIDE - 2 * edge) as f32).powi(2)).then(|| Self { inside: inside(&columns), columns, share, placed, litter: Vec::new() })
    }

    /// For each of 960 x 960 columns over the cell, row by row along x: 1 well inside the
    /// ground, 0 where there is none.
    pub fn inside(&self) -> &[f32] {
        &self.inside
    }

    /// How much a point is ground, 0 to 1. Ask before points are joined with others.
    pub fn weight(&self, pos: Vec3, normal: Vec3) -> f32 {
        let level = ((normal.y - STEEP) / (LEVEL - STEEP)).clamp(0.0, 1.0);
        let at = column_at(pos.x, pos.z);
        // The border itself is ground, but nothing beyond it.
        if level == 0.0 || at.iter().any(|v| !(-1.5..=SIDE as f32 + 0.5).contains(v)) {
            return 0.0;
        }
        let near = at.map(|v| v.round().clamp(0.0, SIDE as f32 - 1.0) as i32);
        let mut best: Option<(f32, usize)> = None;
        for z in near[1] - 1..=near[1] + 1 {
            for x in near[0] - 1..=near[0] + 1 {
                if x < 0 || z < 0 || x >= SIDE as i32 || z >= SIDE as i32 {
                    continue;
                }
                let i = z as usize * SIDE + x as usize;
                let Some(l) = &self.columns[i] else { continue };
                let away = Vec2::new(pos.x - middle(x as usize), pos.z - middle(z as usize));
                let far = away.length();
                let over = pos.y - l.y - l.slope.dot(away);
                let in_it = over <= LAYER + 0.1 && (over >= -LAYER - 0.1 || pos.y >= l.low - LAYER);
                if in_it && best.is_none_or(|b| far < b.0) {
                    best = Some((far, i));
                }
            }
        }
        best.map_or(0.0, |(_, i)| self.inside[i] * level)
    }
    /// The same as a point's UV, for when its surface becomes a baked one.
    pub fn uv(ground: Option<&Self>, grid: &Grid, v: &Vert) -> [i32; 2] {
        let normal = Vec3::from(format::point::decode_normal(v.normal));
        let w = ground.map_or(0.0, |g| g.weight(grid.decode(v.pos).as_vec3(), normal));
        [(w * (1 << UV_LOG2) as f32).round() as i32, 0]
    }

    // Spread each copy's projected area over the four nearest ground texels.
    // Colour is kept linear. Overlaps add optical depth rather than replacing a
    // whole texel with the colour of the last plant on it.
    pub fn carry(&mut self, set: &Set, grid: &Grid, mesh: &crate::mesh::Mesh) {
        let size = GROUND_MIPS[0] as usize;
        let side = GROUND_CELL / size as f32;
        if self.litter.is_empty() {
            self.litter.resize(size * size, glam::Vec4::ZERO);
        }
        let mut sum = glam::Vec4::ZERO;
        for t in &mesh.tris {
            let vs = t.map(|i| mesh.verts[i as usize]);
            let [a, b, c] = vs.map(|v| grid.decode(v.pos).as_vec3());
            let proj = (b - a).cross(c - a).abs();
            let rgb = vs
                .map(|v| Vec3::from_array([0, 1, 2].map(|k| format::point::decode_channel(v.color[k]))))
                .into_iter()
                .sum::<Vec3>()
                / 3.;
            sum += rgb.extend(1.) * ((proj.y + 0.25 * (proj.x + proj.z)) * 0.5);
        }
        if sum.w <= 0. {
            return;
        }
        let paint = sum.truncate() / sum.w;
        let area = sum.w.min(set.diameter * set.diameter * 0.5);
        for p in &set.list {
            let at = p.to.translation;
            let xz = [at.x, at.z].map(|v| (v + GROUND_CELL * 0.5) / side - 0.5);
            let [x, z] = xz.map(|v| v.floor() as i32);
            let area = area * p.to.matrix3.x_axis.length() * p.to.matrix3.z_axis.length() / (side * side);
            for j in z..=z + 1 {
                for i in x..=x + 1 {
                    if i < 0 || j < 0 || i >= size as i32 || j >= size as i32 {
                        continue;
                    }
                    let w = (1. - (xz[0] - i as f32).abs()) * (1. - (xz[1] - j as f32).abs());
                    self.litter[j as usize * size + i as usize] +=
                        (p.tint.truncate() * paint).extend(1.) * (area * w);
                }
            }
        }
    }

    /// The same for things of any size, such as whole houses: each triangle paints what it covers.
    pub fn carry_wide(&mut self, set: &Set, grid: &Grid, mesh: &crate::mesh::Mesh) {
        let size = GROUND_MIPS[0] as usize;
        let side = GROUND_CELL / size as f32;
        self.litter.resize(size * size, glam::Vec4::ZERO);
        let points: Vec<(Vec3, Vec3)> = mesh
            .verts
            .iter()
            .map(|v| (grid.decode(v.pos).as_vec3(), Vec3::from_array([0, 1, 2].map(|k| format::point::decode_channel(v.color[k])))))
            .collect();
        for p in &set.list {
            for t in &mesh.tris {
                let mut open = vec![t.map(|i| (p.to.transform_point3(points[i as usize].0), points[i as usize].1))];
                while let Some(t) = open.pop() {
                    let [a, b, c] = t.map(|v| v.0);
                    // Halved along its longest edge until it is no wider than a texel.
                    let long = [(a - b), (b - c), (c - a)].map(|e| e.x.hypot(e.z));
                    let k = (0..3).max_by(|&i, &j| long[i].total_cmp(&long[j])).unwrap_or(0);
                    if long[k] > side {
                        let (from, to, other) = (t[k], t[(k + 1) % 3], t[(k + 2) % 3]);
                        let mid = ((from.0 + to.0) / 2.0, (from.1 + to.1) / 2.0);
                        open.extend([[from, mid, other], [mid, to, other]]);
                        continue;
                    }
                    let proj = (b - a).cross(c - a).abs();
                    let area = (proj.y + 0.25 * (proj.x + proj.z)) * 0.5 / (side * side);
                    let at = (a + b + c) / 3.0;
                    let [x, z] = [at.x, at.z].map(|v| ((v + GROUND_CELL * 0.5) / side).floor());
                    if x < 0.0 || z < 0.0 || x >= size as f32 || z >= size as f32 {
                        continue;
                    }
                    let paint = p.tint.truncate() * (t[0].1 + t[1].1 + t[2].1) / 3.0;
                    self.litter[z as usize * size + x as usize] += paint.extend(1.) * area;
                }
            }
        }
    }

    fn tinted(&self, base: Vec3, i: usize) -> Vec3 {
        if let Some(v) = self.litter.get(i)
            && v.w > 0.
        {
            base.lerp(v.truncate() / v.w, 1. - (-v.w).exp())
        } else {
            base
        }
    }

    pub fn tint(&self, grid: &Grid, v: &mut Vert) {
        if self.litter.is_empty() {
            return;
        }
        let p = grid.decode(v.pos).as_vec3();
        let size = GROUND_MIPS[0] as usize;
        let [x, z] = [p.x, p.z].map(|a| ((a / GROUND_CELL + 0.5) * size as f32) as usize);
        if x >= size || z >= size {
            return;
        }
        let c = Vec3::from_array([0, 1, 2].map(|k| format::point::decode_channel(v.color[k])));
        let new = self.tinted(c, z * size + x);
        v.color[..3].copy_from_slice(&new.to_array().map(format::point::encode_channel));
    }

    /// The picture, painted by the same shaders as the points.
    pub fn paint(&self, pack: &Pack, sources: &[Source], sets: &[Set], looks: &Looks) -> Result<Painted> {
        let spots: Vec<(usize, (u32, Spot))> = self
            .columns
            .par_iter()
            .enumerate()
            .filter_map(|(i, l)| Some((i, self.spot(i, l.as_ref()?, sources, sets)?)))
            .collect();
        let list: Vec<(u32, Spot)> = spots.iter().map(|s| s.1).collect();
        let looks = looks_of(looks, &list)?;
        let light = light_for(pack, &list, &looks);
        let texels = GROUND_MIPS[0] as usize;
        let mut sums = vec![(Vec3::ZERO, 0.0f32); texels * texels];
        let mut all = glam::DVec3::ZERO;
        for ((i, _), look) in spots.iter().zip(&looks) {
            let color = match look {
                Seen::Paint(c) => *c,
                Seen::Light(c) => *c / light,
            };
            let color = color.clamp(Vec3::ZERO, Vec3::ONE);
            let at = i / SIDE / FINE * texels + i % SIDE / FINE;
            let color = self.tinted(color, at);
            let s = &mut sums[at];
            s.0 += color;
            s.1 += 1.0;
            all += color.as_dvec3();
        }
        Ok(Painted {
            mips: filled(sums, texels),
            average: (all / looks.len().max(1) as f64).as_vec3(),
            share: self.share,
            light,
        })
    }

    fn spot(&self, i: usize, l: &Layer, sources: &[Source], sets: &[Set]) -> Option<(u32, Spot)> {
        let (s, k) = self.placed[l.placed as usize];
        let at = Vec2::new(middle(i % SIDE), middle(i / SIDE));
        spot_on(&sources[sets[s].mesh], &sets[s], k, l.tri as usize, at, STEP)
    }
}

/// The spot of a triangle of one copy that lies under a place, seen from above. It stands for `size` metres each way.
pub(crate) fn spot_on(src: &Source, set: &Set, k: usize, tri: usize, at: Vec2, size: f32) -> Option<(u32, Spot)> {
        let p = corners(src, set, k, tri);
        let w = shares(p, at.x, at.y)?;
        let ids = src.tris[tri].map(|v| v as usize);
        let to = &set.list[k];
        let face = (p[1] - p[0]).cross(p[2] - p[0]).normalize_or(Vec3::Y);
        let face = if face.y < 0.0 { -face } else { face };
        let normal = if src.flat {
            face
        } else {
            let turn = glam::Mat3::from(to.to.matrix3).inverse().transpose();
            let n = turn * (0..3).map(|c| src.nrm[ids[c]] * w[c]).sum::<Vec3>();
            n.normalize_or(face)
        };
        let (mut uv, mut uv_size) = (Vec2::ZERO, 0.0);
        if !src.uv.is_empty() {
            let t = ids.map(|v| src.uv[v]);
            uv = t[0] * w[0] + t[1] * w[1] + t[2] * w[2];
            let area = (p[1] - p[0]).cross(p[2] - p[0]).length();
            uv_size = ((t[1] - t[0]).perp_dot(t[2] - t[0]).abs() / area.max(1e-9)).sqrt() * size;
        }
        let mix = |list: &[glam::Vec4], or: glam::Vec4| {
            if list.is_empty() { or } else { (0..3).map(|c| list[ids[c]] * w[c]).sum() }
        };
        Some((set.material as u32, Spot {
            pos: p[0] * w[0] + p[1] * w[1] + p[2] * w[2],
            normal,
            uv,
            uv_size,
            color: mix(&src.col, glam::Vec4::ONE) * to.tint,
            extra: mix(&src.extra, glam::Vec4::ZERO),
            light: [1.0, 1.0],
            space: set.space,
            size,
            origin: to.to.translation.into(),
        }))
}

/// The light that falls on level ground, as the renderer adds it up.
fn from_above(s: &crate::wspack::Space) -> Vec3 {
    let sun = s.sun.as_ref().map_or(Vec3::ZERO, |sun| {
        Vec3::from(sun.color) * Vec3::from(sun.dir).normalize_or_zero().y.max(0.0)
    });
    (Vec3::from(s.ambient.up) + sun) / std::f32::consts::PI
}

/// What a spot looks like: paint that waits for light, or light that a shader has finished.
enum Seen {
    Paint(Vec3),
    Light(Vec3),
}

fn looks_of(looks: &Looks, list: &[(u32, Spot)]) -> Result<Vec<Seen>> {
    let see = |(m, look): (u32, Look)| {
        let color = Vec3::from(look.color);
        if looks.is_unlit(m as usize) { Seen::Light(color * look.glow) } else { Seen::Paint(color) }
    };
    Ok(list.iter().map(|s| s.0).zip(looks.many(list)?).map(see).collect())
}

/// The light to divide finished light by: the zone's own on level ground, so that paint and
/// light fit together where they meet. Brighter where too much would come out over white.
fn light_for(pack: &Pack, list: &[(u32, Spot)], looks: &[Seen]) -> Vec3 {
    let mut in_space = vec![0u32; pack.json.spaces.len()];
    list.iter().for_each(|s| in_space[s.1.space] += 1);
    let most = (0..in_space.len()).max_by_key(|&s| (in_space[s], std::cmp::Reverse(s)));
    let day = most.map_or(Vec3::ONE, |s| from_above(&pack.json.spaces[s])).max(Vec3::splat(1e-3));
    let mut over: Vec<f32> = looks
        .iter()
        .filter_map(|l| if let Seen::Light(c) = l { Some((*c / day).max_element()) } else { None })
        .collect();
    over.sort_unstable_by(f32::total_cmp);
    let nearly_all = over.get(over.len() * 199 / 200).copied().unwrap_or(1.0);
    day * nearly_all.max(1.0)
}

fn layers_of(src: &Source, set: &Set, place: usize, placed: u32, both: bool) -> Vec<Layer> {
    let mirrored = set.list[place].to.matrix3.determinant() < 0.0;
    let mut out = Vec::new();
    for tri in 0..src.tris.len() {
        let p = corners(src, set, place, tri);
        let Some(n) = upward(p, mirrored, both) else { continue };
        let slope = Vec2::new(-n.x, -n.z) / n.y;
        let at = p.map(|p| column_at(p.x, p.z));
        let range = |k: usize| {
            let low = at.iter().map(|a| a[k]).fold(f32::INFINITY, f32::min).ceil().max(0.0);
            let high = at.iter().map(|a| a[k]).fold(f32::NEG_INFINITY, f32::max).floor();
            low as usize..(high.min(SIDE as f32 - 1.0) + 1.0).max(0.0) as usize
        };
        for z in range(1) {
            for x in range(0) {
                if let Some(w) = shares(p, middle(x), middle(z)) {
                    let y = p[0].y * w[0] + p[1].y * w[1] + p[2].y * w[2];
                    let column = (z * SIDE + x) as u32;
                    out.push(Layer { column, y, low: y, slope, placed, tri: tri as u32 });
                }
            }
        }
    }
    out
}

/// Where each column's part of a list that goes column by column begins, and the last one ends.
fn starts(layers: &[Layer]) -> Vec<u32> {
    let mut first = vec![0u32; SIDE * SIDE + 1];
    for l in layers {
        first[l.column as usize + 1] += 1;
    }
    for i in 0..SIDE * SIDE {
        first[i + 1] += first[i];
    }
    first
}

/// The columns beside one: left, right, before and behind, as far as there are any.
fn beside(c: usize) -> impl Iterator<Item = usize> {
    let (x, z) = (c % SIDE, c / SIDE);
    let list = [(x > 0, 0, 1), (x + 1 < SIDE, 1, 0), (z > 0, 0, SIDE), (z + 1 < SIDE, SIDE, 0)];
    list.into_iter().filter(|s| s.0).map(move |(_, more, less)| c + more - less)
}

/// Columns, and the least and most x and z, of the parts of a list.
fn wide_ones(parts: impl Iterator<Item = (u32, u32)>, count: usize) -> Vec<bool> {
    let mut sizes = vec![(0u32, [u32::MAX; 2], [0u32; 2]); count];
    for (column, part) in parts {
        let at = [column % SIDE as u32, column / SIDE as u32];
        let (n, low, high) = &mut sizes[part as usize];
        *n += 1;
        for k in 0..2 {
            low[k] = low[k].min(at[k]);
            high[k] = high[k].max(at[k]);
        }
    }
    let wide = |&(n, low, high): &(u32, [u32; 2], [u32; 2])| {
        n > 0
            && n as f32 * STEP * STEP >= WIDE_AREA
            && (high[0] - low[0]).max(high[1] - low[1]) as f32 * STEP >= WIDE_REACH
    };
    sizes.iter().map(wide).collect()
}

/// The sheet that each layer is part of, by the number of one of its layers.
fn sheets(tops: &[Layer]) -> Vec<u32> {
    let first = starts(tops);
    let range = |c: usize| first[c]..first[c + 1];
    let mut sheets = Union((0..tops.len() as u32).collect());
    for c in 0..SIDE * SIDE {
        let right = (c % SIDE + 1 < SIDE).then_some((c + 1, Vec2::new(STEP, 0.0)));
        let below = (c / SIDE + 1 < SIDE).then_some((c + SIDE, Vec2::new(0.0, STEP)));
        for (next, way) in right.into_iter().chain(below) {
            for a in range(c) {
                for b in range(next) {
                    let (p, q) = (&tops[a as usize], &tops[b as usize]);
                    let climb = q.y - p.y;
                    let leads = |s: Vec2| (climb - s.dot(way)).abs() <= JOINT;
                    if leads(p.slope) || leads(q.slope) {
                        sheets.join(a, b);
                    }
                }
            }
        }
    }
    (0..tops.len() as u32).map(|i| sheets.find(i)).collect()
}

/// What lies close together in a column is one layer, with the look of its top.
fn tops(layers: impl Iterator<Item = Layer>) -> Vec<Layer> {
    let mut out: Vec<Layer> = Vec::new();
    for l in layers {
        match out.last_mut() {
            Some(t) if t.column == l.column && t.y - l.y <= LAYER => t.low = l.y,
            _ => out.push(l),
        }
    }
    out
}

/// Still water: for each placed set, whether it is some, and the columns where it runs on
/// under something that isn't its shore.
struct Water {
    is: Vec<bool>,
    roofed: Vec<bool>,
}

fn waters(layers: &[Layer], placed: usize) -> Water {
    let mut span = vec![(f32::INFINITY, f32::NEG_INFINITY); placed];
    for l in layers {
        let (low, high) = &mut span[l.placed as usize];
        (*low, *high) = (low.min(l.y), high.max(l.y));
    }
    let mut is = wide_ones(layers.iter().map(|l| (l.column, l.placed)), placed);
    for (is, (low, high)) in is.iter_mut().zip(&span) {
        *is &= high - low <= LEVEL_WATER;
    }
    let mut roofed = vec![false; SIDE * SIDE];
    if !is.contains(&true) {
        return Water { is, roofed };
    }
    // What can cover it: everything wide, whether it may be water itself or not.
    let land = tops(layers.iter().filter(|l| !is[l.placed as usize]).copied());
    let sheet = sheets(&land);
    let wide = wide_ones(land.iter().zip(&sheet).map(|(l, &s)| (l.column, s)), land.len());
    let mut cover = vec![f32::NEG_INFINITY; SIDE * SIDE];
    let covers = land.iter().zip(&sheet).filter(|(_, s)| wide[**s as usize]).map(|(l, _)| l);
    for l in covers.chain(layers.iter().filter(|l| is[l.placed as usize])) {
        let c = &mut cover[l.column as usize];
        *c = c.max(l.y);
    }
    let first = starts(layers);
    let mut lists: Vec<Vec<u32>> = vec![Vec::new(); placed];
    for l in layers.iter().filter(|l| is[l.placed as usize]) {
        lists[l.placed as usize].push(l.column);
    }
    for (one, list) in lists.iter_mut().enumerate().filter(|(_, l)| !l.is_empty()) {
        list.dedup();
        let y = span[one].1;
        let find = |c: usize| list.binary_search(&(c as u32)).ok();
        let open = |c: usize| cover[c] <= y + LEVEL_WATER;
        let bank = |c: usize| {
            layers[first[c] as usize..first[c + 1] as usize].iter().any(|l| {
                let slope = l.slope.length() * STEP;
                l.placed as usize != one && l.y >= y - JOINT - slope && l.y <= y + SHORE + slope
            })
        };
        // Steps from open water to where it ends, and to where something covers it.
        let (mut ends, mut free) = (0u32, 0u32);
        let mut patches = Union((0..list.len() as u32).collect());
        for (i, c) in list.iter().map(|c| *c as usize).enumerate() {
            for next in beside(c) {
                match find(next) {
                    None if open(c) => {
                        ends += 1;
                        free += !bank(next) as u32;
                    }
                    Some(k) if !open(c) && !open(next) => patches.join(i as u32, k as u32),
                    _ => {}
                }
            }
        }
        if free as f32 > NO_SHORE * ends as f32 || !list.iter().any(|c| open(*c as usize)) {
            is[one] = false;
            continue;
        }
        let mut edges = vec![(0u32, 0u32); list.len()];
        for (i, c) in list.iter().map(|c| *c as usize).enumerate().filter(|(_, c)| !open(*c)) {
            let at = &mut edges[patches.find(i as u32) as usize];
            for next in beside(c).filter(|&n| find(n).is_some() && open(n)) {
                at.0 += 1;
                at.1 += !(bank(c) || bank(next)) as u32;
            }
        }
        for (i, c) in list.iter().map(|c| *c as usize).enumerate().filter(|(_, c)| !open(*c)) {
            let (edge, free) = edges[patches.find(i as u32) as usize];
            roofed[c] |= free as f32 > NO_SHORE * edge as f32;
        }
    }
    Water { is, roofed }
}

/// The columns through which exactly one wide sheet passes, besides water, and the top layer
/// there. `layers` go column by column, from the top down.
fn ground_of(layers: Vec<Layer>, water: &Water) -> Vec<Option<Layer>> {
    let is_water = |l: &Layer| water.is[l.placed as usize];
    let land = tops(layers.iter().filter(|l| !is_water(l)).copied());
    let sheet = sheets(&land);
    let wide = wide_ones(land.iter().zip(&sheet).map(|(l, &s)| (l.column, s)), land.len());
    let mut out: Vec<(u32, Option<Layer>)> = vec![(0, None); SIDE * SIDE];
    let add = |to: &mut Option<Layer>, l: Layer| {
        let old = to.unwrap_or(l);
        let top = if old.y >= l.y { old } else { l };
        *to = Some(Layer { low: old.low.min(l.low), ..top });
    };
    for (l, _) in land.iter().zip(&sheet).filter(|(_, s)| wide[**s as usize]) {
        let at = &mut out[l.column as usize];
        at.0 += 1;
        add(&mut at.1, *l);
    }
    for l in layers.iter().filter(|l| is_water(l)) {
        add(&mut out[l.column as usize].1, *l);
    }
    out.into_iter()
        .zip(&water.roofed)
        .map(|((floors, top), roofed)| top.filter(|_| floors <= 1 && !roofed))
        .collect()
}

/// How far inside the ground each column is, 0 to 1 over `TAPER`. Beyond the cell the
/// neighbour's ground goes on, so its border is no edge.
fn inside(columns: &[Option<Layer>]) -> Vec<f32> {
    let mut gaps = Union((0..columns.len() as u32).collect());
    let gap = |c: usize| columns[c].is_none();
    for c in (0..columns.len()).filter(|&c| gap(c)) {
        if c % SIDE + 1 < SIDE && gap(c + 1) {
            gaps.join(c as u32, c as u32 + 1);
        }
        if c + SIDE < columns.len() && gap(c + SIDE) {
            gaps.join(c as u32, (c + SIDE) as u32);
        }
    }
    let mut size = vec![0u32; columns.len()];
    let whose: Vec<u32> = (0..columns.len() as u32).map(|c| gaps.find(c)).collect();
    for c in (0..columns.len()).filter(|&c| gap(c)) {
        size[whose[c] as usize] += 1;
    }
    let edge = |c: usize| gap(c) && size[whose[c] as usize] as f32 * STEP * STEP >= SPECK;
    let reach = (TAPER / STEP).ceil() as usize;
    // Steps to the next gap along the row, then over the rows.
    let mut along = vec![f32::INFINITY; columns.len()];
    for z in 0..SIDE {
        for back in [false, true] {
            let mut d = f32::INFINITY;
            for k in 0..SIDE {
                let c = z * SIDE + if back { SIDE - 1 - k } else { k };
                d = if edge(c) { 0.0 } else { d + 1.0 };
                along[c] = along[c].min(d);
            }
        }
    }
    (0..columns.len())
        .into_par_iter()
        .map(|c| {
            let (x, z) = (c % SIDE, c / SIDE);
            let rows = z.saturating_sub(reach)..(z + reach + 1).min(SIDE);
            let near = rows.map(|r| along[r * SIDE + x].hypot(r as f32 - z as f32));
            (near.fold(f32::INFINITY, f32::min) * STEP / TAPER).min(1.0)
        })
        .collect()
}

/// The mips, linear. Texels without any ground take the colours of the ground around them.
fn filled(sums: Vec<(Vec3, f32)>, size: usize) -> Vec<Vec<Vec3>> {
    let mut levels = vec![(size, sums)];
    while let Some((n, list)) = levels.last()
        && *n > 1
    {
        let half = n.div_ceil(2);
        let mut next = vec![(Vec3::ZERO, 0.0); half * half];
        for (i, s) in list.iter().enumerate() {
            let to = &mut next[i / n / 2 * half + i % n / 2];
            (to.0, to.1) = (to.0 + s.0, to.1 + s.1);
        }
        levels.push((half, next));
    }
    let mut out: Vec<Vec<Vec3>> = Vec::new();
    for (n, list) in levels.iter().rev() {
        let above = out.last();
        let full = list.iter().enumerate().map(|(i, (sum, count))| match above {
            _ if *count > 0.0 => *sum / *count,
            Some(above) => smooth(above, n.div_ceil(2), [i % n, i / n].map(|v| (v as f32 + 0.5) / 2.0)),
            None => Vec3::ZERO,
        });
        out.push(full.collect());
    }
    out.reverse();
    out.truncate(GROUND_MIPS.len());
    out
}

/// Colour at a place given in texels, mixed from the four around it.
pub fn smooth(texels: &[Vec3], size: usize, at: [f32; 2]) -> Vec3 {
    let p = at.map(|v| v - 0.5);
    let t = |dx: i64, dy: i64| {
        let k = |v: f32, d: i64| (v.floor() as i64 + d).clamp(0, size as i64 - 1) as usize;
        texels[k(p[1], dy) * size + k(p[0], dx)]
    };
    let f = p.map(|v| v - v.floor());
    t(0, 0).lerp(t(1, 0), f[0]).lerp(t(0, 1).lerp(t(1, 1), f[0]), f[1])
}

impl Painted {
    /// Puts the picture after the textures that are there, and names it.
    pub fn add(&self, out: &mut ShardParts) -> Result<()> {
        let mut first_tile: u32 = out.tile_segments.iter().map(|s| s.page_count as u32).sum();
        let first_mip = out.texture_mips.len() as u32;
        let mut mips = Vec::new();
        // The smallest first in the file, as for every texture.
        for (texels, &size) in self.mips.iter().zip(&GROUND_MIPS).rev() {
            let across = (size as usize).div_ceil(USEFUL);
            let tiles: Vec<Vec<u8>> = (0..across * across)
                .into_par_iter()
                .map(|t| tile(texels, size as usize, [t % across, t / across]))
                .collect();
            mips.push(TextureMip {
                first_tile,
                tiles_x: across as u16,
                tiles_y: across as u16,
                x: GUTTER as u16,
                y: GUTTER as u16,
                width: size,
                height: size,
            });
            first_tile += tiles.len() as u32;
            out.tile_segments.push(PackedSegment {
                stored: zstd::bulk::compress(&tiles.concat(), 19).map_err(|e| e.to_string())?,
                page_count: tiles.len() as u16,
                codec: codec_id::ZSTD,
                tier: 0,
            });
        }
        out.texture_mips.extend(mips.into_iter().rev());
        out.ground = Some(Record {
            texture: out.textures.len() as u32,
            width: GROUND_CELL,
            corner: [-GROUND_CELL / 2.0; 2],
            share: self.share,
            average: self.average.to_array(),
            light: self.light.to_array(),
            ..Default::default()
        });
        out.textures.push(Texture {
            name: format::name_hash("ground from above"),
            width: GROUND_MIPS[0],
            height: GROUND_MIPS[0],
            layers: 1,
            mips: GROUND_MIPS.len() as u16,
            flags: 1,
            first_mip,
            average: self.average.extend(1.0).to_array(),
            first_tail_mip: GROUND_MIPS.len() as u32,
            ..Default::default()
        });
        Ok(())
    }
}

/// One tile as the file holds it, gutter and all.
fn tile(texels: &[Vec3], size: usize, at: [usize; 2]) -> Vec<u8> {
    let texel = |x: usize, y: usize| {
        let k = |v: usize, t: usize| (t * USEFUL + v).saturating_sub(GUTTER).min(size - 1);
        let c = texels[k(y, at[1]) * size + k(x, at[0])];
        let [r, g, b] = c.to_array().map(|v| (to_srgb(v.clamp(0.0, 1.0)) * 255.0).round() as u8);
        [r, g, b, 255]
    };
    let mut out = Vec::with_capacity(TILE * TILE);
    for y in (0..TILE).step_by(4) {
        for x in (0..TILE).step_by(4) {
            out.extend(astc::encode(&std::array::from_fn(|i| texel(x + i % 4, y + i / 4))));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scene;
    use crate::texture::Pictures;
    use crate::wspack::{IDENTITY, PackBuilder};

    type Quad = ([[f32; 3]; 4], [f32; 4]);

    /// A level rectangle, seen from above.
    fn level(x: [f32; 2], z: [f32; 2], y: f32, color: [f32; 3]) -> Quad {
        let [r, g, b] = color;
        ([[x[0], y, z[0]], [x[0], y, z[1]], [x[1], y, z[1]], [x[1], y, z[0]]], [r, g, b, 1.0])
    }
    const HALF: f32 = GROUND_CELL / 2.0;
    const GREEN: [f32; 3] = [0.1, 0.4, 0.05];
    const RED: [f32; 3] = [0.6, 0.1, 0.1];
    fn field() -> Quad {
        level([-HALF, HALF], [-HALF, HALF], 0.0, GREEN)
    }

    fn with<T>(quads: &[Quad], kind: Kind, f: impl FnOnce(Option<Ground>, &dyn Fn(&Ground) -> Painted) -> T) -> T {
        let mut b = PackBuilder::new("ground", [-HALF, -9.0, -HALF, HALF, 90.0, HALF]);
        for (k, (pos, color)) in quads.iter().enumerate() {
            let mesh = b.mesh(&format!("q{k}"), pos, &[[0, 1, 2], [0, 2, 3]], &[*color; 4]);
            b.place(mesh, 0, if k == 0 { Kind::Static } else { kind }, &[IDENTITY]);
        }
        let bytes = b.finish();
        let pack = Pack::read(&bytes).expect("pack");
        let pictures = Pictures::new(&pack).expect("pictures");
        let looks = Looks::new(&pack, &pictures).expect("looks");
        let (src, sets) = (scene::sources(&pack).expect("meshes"), scene::sets(&pack).expect("sets"));
        let ground = Ground::find(&pack, &src, &sets, &looks);
        f(ground, &|g| g.paint(&pack, &src, &sets, &looks).expect("painted"))
    }
    fn found(quads: &[Quad]) -> Ground {
        with(quads, Kind::Static, |g, _| g.expect("a picture"))
    }
    fn up(g: &Ground, x: f32, y: f32, z: f32) -> f32 {
        g.weight(Vec3::new(x, y, z), Vec3::Y)
    }

    #[test]
    fn an_open_field_is_all_ground_up_to_its_border() {
        let g = found(&[field()]);
        assert_eq!(g.share, 1.0);
        for at in [0.0, 100.3, HALF - 0.01, HALF, -HALF] {
            assert_eq!(up(&g, at, 0.0, at), 1.0, "at {at}");
        }
        assert_eq!(up(&g, HALF + 5.0, 0.0, 0.0), 0.0);
    }

    #[test]
    fn a_house_is_not_ground_and_the_field_round_it_is() {
        let g = found(&[field(), level([0.0, 12.0], [0.0, 9.0], 6.0, RED)]);
        assert_eq!(up(&g, 6.0, 6.0, 4.0), 0.0, "the roof");
        assert_eq!(up(&g, 6.0, 0.0, 4.0), 1.0, "the land under it");
        assert_eq!(up(&g, 14.0, 0.0, 4.0), 1.0, "the land beside it");
    }

    #[test]
    fn a_place_with_two_wide_floors_is_none_and_fades_beside_it() {
        let g = found(&[field(), level([0.0, 60.0], [0.0, 60.0], 8.0, RED)]);
        assert_eq!((up(&g, 30.0, 8.0, 30.0), up(&g, 30.0, 0.0, 30.0)), (0.0, 0.0));
        let beside: Vec<f32> = [-0.5, -2.0, -4.0, -6.0, -9.0].map(|x| up(&g, x, 0.0, 30.0)).to_vec();
        assert!(beside.is_sorted() && beside[0] < 0.2 && beside[4] == 1.0, "{beside:?}");
        assert!((beside[2] - 0.5).abs() < 0.1, "{beside:?}");
    }

    /// A bowl 200 m wide and 6 m deep in a field, with a level sheet at `y` over all of it.
    fn bowl(y: f32) -> Vec<Quad> {
        let (a, b) = (60.0, 100.0);
        let side = |c: [[f32; 3]; 4]| (c, [0.3, 0.2, 0.1, 1.0]);
        vec![
            level([-HALF, HALF], [-HALF, -b], 0.0, GREEN),
            level([-HALF, HALF], [b, HALF], 0.0, GREEN),
            level([-HALF, -b], [-b, b], 0.0, GREEN),
            level([b, HALF], [-b, b], 0.0, GREEN),
            level([-a, a], [-a, a], -6.0, GREEN),
            side([[-b, 0.0, -b], [-a, -6.0, -a], [a, -6.0, -a], [b, 0.0, -b]]),
            side([[b, 0.0, b], [a, -6.0, a], [-a, -6.0, a], [-b, 0.0, b]]),
            side([[-b, 0.0, b], [-a, -6.0, a], [-a, -6.0, -a], [-b, 0.0, -b]]),
            side([[b, 0.0, -b], [a, -6.0, -a], [a, -6.0, a], [b, 0.0, b]]),
            level([-120.0, 120.0], [-120.0, 120.0], y, RED),
        ]
    }

    #[test]
    fn still_water_counts_with_its_bed_and_its_shore() {
        let (g, painted) = with(&bowl(-1.5), Kind::Static, |g, paint| {
            let g = g.expect("a picture");
            let p = paint(&g);
            (g, p)
        });
        assert_eq!(g.share, 1.0);
        assert_eq!((up(&g, 0.0, -1.5, 0.0), up(&g, 0.0, -6.0, 0.0)), (1.0, 1.0), "water, bed");
        assert_eq!((up(&g, 0.0, 3.0, 0.0), up(&g, 0.0, -9.0, 0.0)), (0.0, 0.0), "above, below");
        assert_eq!(up(&g, 98.0, -0.3, 0.0), 1.0, "the shore");
        let at = |x: f32| painted.mips[0][120 * 240 + column_at(x, 0.0)[0] as usize / FINE];
        assert!((at(20.0) - Vec3::from(RED)).abs().max_element() < 0.02, "{}", at(20.0));
        assert!((at(110.0) - Vec3::from(GREEN)).abs().max_element() < 0.02, "{}", at(110.0));
    }

    #[test]
    fn a_level_roof_over_the_same_bowl_is_no_water() {
        let g = found(&bowl(4.0));
        assert_eq!((up(&g, 0.0, 4.0, 0.0), up(&g, 0.0, -6.0, 0.0)), (0.0, 0.0));
        assert_eq!(up(&g, 200.0, 0.0, 0.0), 1.0);
    }

    #[test]
    fn what_lights_itself_comes_back_as_it_was() {
        let bytes = PackBuilder::new("light", [-1.0, 0.0, -1.0, 1.0, 1.0, 1.0]).finish();
        let pack = Pack::read(&bytes).expect("pack");
        let day = from_above(&pack.json.spaces[0]);
        let spot = Spot {
            pos: Vec3::ZERO,
            normal: Vec3::Y,
            uv: Vec2::ZERO,
            uv_size: 0.0,
            color: glam::Vec4::ONE,
            extra: glam::Vec4::ZERO,
            light: [1.0; 2],
            space: 0,
            size: 1.0,
            origin: Vec3::ZERO,
        };
        for bright in [0.5, 4.0] {
            let looks: Vec<Seen> = (0..200).map(|_| Seen::Light(day * bright)).collect();
            let light = light_for(&pack, &vec![(0, spot); 200], &looks);
            assert!((light - day * bright.max(1.0)).abs().max_element() < 1e-5, "{bright}: {light}");
        }
        assert_eq!(light_for(&pack, &[(0, spot)], &[Seen::Paint(Vec3::ONE)]), day);
    }

    #[test]
    fn steep_ground_counts_less() {
        let g = found(&[field()]);
        let at = |deg: f32| {
            let a = deg.to_radians();
            g.weight(Vec3::ZERO, Vec3::new(a.sin(), a.cos(), 0.0))
        };
        assert_eq!((at(0.0), at(44.0)), (1.0, 1.0));
        assert!(at(50.0) > at(55.0) && at(55.0) > 0.0);
        assert_eq!((at(61.0), at(120.0)), (0.0, 0.0));
    }

    #[test]
    fn plants_are_no_ground_and_little_ground_is_no_picture() {
        with(&[field(), level([-90.0, 90.0], [-90.0, 90.0], 7.0, RED)], Kind::Tree, |g, _| {
            assert_eq!(g.expect("a picture").share, 1.0);
        });
        let island = level([-40.0, 40.0], [-40.0, 40.0], 0.0, GREEN);
        assert!(with(&[island], Kind::Static, |g, _| g.is_none()));
        // Roads round a zone are more than a tenth of its cell, and still not enough.
        let mut ring = vec![island];
        for side in [[-HALF, -252.0], [252.0, HALF]] {
            ring.extend([level(side, [-HALF, HALF], 0.0, RED), level([-252.0, 252.0], side, 0.0, RED)]);
        }
        assert!(with(&ring, Kind::Static, |g, _| g.is_none()));
    }

    #[test]
    fn a_path_is_painted_on_the_field_and_the_file_holds_what_was_painted() {
        let path = level([-3.0, 3.0], [-HALF, HALF], 0.05, RED);
        let painted = with(&[field(), path], Kind::Static, |g, paint| {
            let g = g.expect("a picture");
            assert_eq!((up(&g, 0.0, 0.05, 0.0), up(&g, 0.0, 0.0, 0.0)), (1.0, 1.0));
            paint(&g)
        });
        assert_eq!(painted.mips.iter().map(Vec::len).collect::<Vec<_>>(), [57600, 14400, 3600]);
        let near = |a: Vec3, b: [f32; 3], by: f32| (a - Vec3::from(b)).abs().max_element() < by;
        let row = &painted.mips[0][120 * 240..121 * 240];
        assert!(near(row[120], RED, 0.02) && near(row[10], GREEN, 0.02), "{} {}", row[120], row[10]);
        let share = 6.0 / GROUND_CELL;
        let mean = Vec3::from(GREEN).lerp(Vec3::from(RED), share);
        assert!(near(painted.average, mean.to_array(), 0.01), "{} {mean}", painted.average);

        let mut out = ShardParts::default();
        painted.add(&mut out).expect("added");
        let pages: Vec<u16> = out.tile_segments.iter().map(|s| s.page_count).collect();
        assert_eq!((pages, out.texture_mips.len()), (vec![1, 1, 4], 3));
        let tiles: Vec<u8> = out
            .tile_segments
            .iter()
            .flat_map(|s| zstd::bulk::decompress(&s.stored, 4 * TILE * TILE).expect("zstd"))
            .collect();
        // Texel (x, y) of a mip, found the way the renderer finds it.
        let read = |m: &TextureMip, x: usize, y: usize| {
            let t = m.first_tile as usize + y / USEFUL * m.tiles_x as usize + x / USEFUL;
            let [px, py] = [x, y].map(|v| v % USEFUL + GUTTER);
            let at = t * TILE * TILE + (py / 4 * (TILE / 4) + px / 4) * 16;
            let mut c = Vec3::ZERO;
            let block: &[u8; 16] = tiles[at..at + 16].try_into().expect("a block");
            astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |u, v, t| {
                if (u as usize, v as usize) == (px % 4, py % 4) {
                    c = Vec3::from([t[0], t[1], t[2]].map(|v| crate::texture::from_srgb(v as f32 / 255.0)));
                }
            });
            c
        };
        for (m, mip) in out.texture_mips.iter().zip(&painted.mips) {
            let n = m.width as usize;
            for (x, y) in [(0, 0), (n - 1, n - 1), (n / 2, 3), (n / 2 + 1, n / 2), (5, n - 2)] {
                let (a, b) = (read(m, x, y), mip[y * n + x]);
                // Blocks across the path's hard edge lose the most: up to 12 of 255.
                let off = (a.map(to_srgb) - b.map(to_srgb)).abs().max_element() * 255.0;
                assert!(off < 12.0, "mip {n}, {x} {y}: {a} is not {b}");
            }
        }
    }

    #[test]
    fn places_without_ground_take_the_colour_beside_them() {
        let painted = with(&[level([-HALF, 0.0], [-HALF, HALF], 0.0, GREEN)], Kind::Static, |g, paint| {
            let g = g.expect("a picture");
            assert!((g.share - 0.5).abs() < 0.01);
            paint(&g)
        });
        for (m, n) in painted.mips.iter().zip([240, 120, 60]) {
            let c = m[n * n / 2 + n - 1];
            assert!((c - Vec3::from(GREEN)).abs().max_element() < 0.02, "mip {n}: {c}");
        }
    }
}
