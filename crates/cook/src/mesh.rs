//! The cook's working shapes: points already rounded to the file's precision, so that
//! what the simplifier proves is what the file holds.

use format::point::{COORD_MAX, encode_normal};
use format::types::cluster_flags;
use format::{NONE, Point};
use glam::{DVec3, Vec3};
use rustc_hash::FxHashMap;

/// A point with everything that makes it look the way it does. Two points that are
/// equal here are one point in the file.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Vert {
    pub pos: [u32; 3],
    /// In steps of 2^-UV_LOG2.
    pub uv: [i32; 2],
    /// r, g, b, glow, as stored.
    pub color: [u8; 4],
    pub normal: [i8; 2],
    /// Sun, sky.
    pub light: [u8; 2],
    /// Number in the zone's list of near points, or NONE.
    pub near: u32,
    /// Number in the zone's list of surfaces. Points never collapse across surfaces.
    pub surface: u32,
}
pub const UV_LOG2: i32 = 12;

impl Vert {
    pub fn key(&self) -> u64 {
        pos_key(self.pos)
    }
    /// The stored point, with target 0 and UV left out.
    pub fn point(&self) -> Point {
        let mut p = Point::new(self.pos, 0);
        p.set_color(self.color);
        p.set_normal(self.normal);
        p.set_light(self.light);
        p
    }
}

/// A position as one number.
pub fn pos_key(p: [u32; 3]) -> u64 {
    p[0] as u64 | (p[1] as u64) << 18 | (p[2] as u64) << 36
}
/// The place back from its key.
pub fn key_pos(k: u64) -> [u32; 3] {
    [0, 18, 36].map(|s| (k >> s) as u32 & 0x3ffff)
}

/// What a cluster is made of. All its triangles share one.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Surface {
    pub material: u16,
    pub space: u8,
    /// `cluster_flags`.
    pub flags: u32,
}

impl Surface {
    pub fn is_flat(&self) -> bool {
        self.flags & cluster_flags::FLAT != 0
    }
    /// What it becomes past the distance where a zone's own shaders are used.
    pub fn baked(&self) -> Self {
        use cluster_flags::*;
        Self {
            material: format::BAKED,
            space: self.space,
            flags: self.flags & !(HAS_UV | MASK),
        }
    }
}

/// The rounding grid of one model.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Grid {
    pub origin: [f32; 3],
    pub log2: i32,
}

/// The finest grid there is, as `Grid::log2`: 1/8192 m.
pub const FINEST: i32 = 13;

impl Grid {
    /// The finest grid (at most 1/8192 m) that holds the box.
    pub fn fit(min: Vec3, max: Vec3) -> Self {
        Self::fit_to(min, max, FINEST)
    }
    /// The same, but no finer than `finest` says, as `Grid::log2`: 8 is 1/256 m.
    pub fn fit_to(min: Vec3, max: Vec3, finest: i32) -> Self {
        for log2 in (-4..=finest).rev() {
            // Whole metres (or steps, if larger), so that adding the origin is exact.
            let unit = 2f64.powi((-log2).max(if log2 > 9 { 9 - log2 } else { 0 }));
            let origin = min.as_dvec3().to_array().map(|v| (v / unit).floor() * unit);
            let room = COORD_MAX as f64 * 2f64.powi(-log2);
            if (0..3).all(|i| max[i] as f64 - origin[i] <= room) {
                return Self { origin: origin.map(|v| v as f32), log2 };
            }
        }
        panic!("shape is larger than 4,000 km")
    }
    /// The same grid with its places counted from `middle`, in whole metres.
    pub fn from(&self, middle: DVec3) -> Self {
        let origin = std::array::from_fn(|i| (self.origin[i] as f64 - middle[i]) as f32);
        Self { origin, log2: self.log2 }
    }
    /// The border of a square around the origin, `half` metres to each side, in grid steps:
    /// least and most x, then z. None if the grid can't hold it exactly.
    pub fn square(&self, half: f64) -> Option<[[u32; 2]; 2]> {
        let (lo, hi) = (DVec3::splat(-half), DVec3::splat(half));
        let (a, b) = (self.encode(lo), self.encode(hi));
        let exact = |p: [u32; 3], at: f64| self.decode(p).x == at && self.decode(p).z == at;
        (exact(a, -half) && exact(b, half)).then_some([[a[0], b[0]], [a[2], b[2]]])
    }
    pub fn step(&self) -> f64 {
        2f64.powi(-self.log2)
    }
    pub fn encode(&self, p: DVec3) -> [u32; 3] {
        let s = 2f64.powi(self.log2);
        [0, 1, 2].map(|i| {
            ((p[i] - self.origin[i] as f64) * s).round().clamp(0.0, COORD_MAX as f64) as u32
        })
    }
    pub fn decode(&self, p: [u32; 3]) -> DVec3 {
        let s = self.step();
        DVec3::from_array([0, 1, 2].map(|i| self.origin[i] as f64 + p[i] as f64 * s))
    }
}

/// A shape as a list of points and triangles. Triangles are uniform in surface: the
/// surface of a triangle is that of its points.
#[derive(Clone, Debug, Default)]
pub struct Mesh {
    pub verts: Vec<Vert>,
    pub tris: Vec<[u32; 3]>,
    /// By point `Surfaces::more`, for the simplifier. Empty where none has any.
    pub more: Vec<[i8; 3]>,
    /// By point `Surfaces::kind_of`, for the simplifier. Empty where none has any.
    pub kinds: Vec<u64>,
}

impl Mesh {
    /// Merges equal points and drops triangles that have two corners in one place.
    pub fn build(corners: impl Iterator<Item = [Vert; 3]>) -> Self {
        Self::build_with(corners, |_| false)
    }
    /// The same, but triangles of a surface that is a puff (`marks`) go only if two of their corners are one point.
    pub fn build_with(corners: impl Iterator<Item = [Vert; 3]>, puff: impl Fn(u32) -> bool) -> Self {
        let mut index = FxHashMap::default();
        let mut m = Self::default();
        for t in corners {
            let same = |a: usize, b: usize| t[a].pos == t[b].pos && (t[a] == t[b] || !puff(t[0].surface));
            if same(0, 1) || same(1, 2) || same(2, 0) {
                continue;
            }
            m.tris.push(t.map(|v| {
                *index.entry(v).or_insert_with(|| {
                    m.verts.push(v);
                    m.verts.len() as u32 - 1
                })
            }));
        }
        m
    }
}

/// Up to 64 points and 96 triangles of one surface.
#[derive(Clone, Debug, PartialEq)]
pub struct Cluster {
    pub verts: Vec<Vert>,
    pub tris: Vec<[u8; 3]>,
    pub surface: u32,
    /// The finer group it is the coarser form of.
    pub source: u32,
    /// That group's error and sphere (metres), so that the next one can enclose them.
    pub source_error: f32,
    pub source_sphere: [f64; 4],
    /// Metres between this shape and the source.
    pub own_error: f32,
    /// Set if it is made of loose leaves: whose points and triangles come one after
    /// another, in this order.
    pub leaves: Vec<Leaf>,
    /// Set if it is made of leaves, loose or joined into one mesh far away. Such clusters
    /// have groups of their own, but for the last group of a model or a zone.
    pub crown: bool,
    /// Its points stay in the finest steps at every distance: stems are thinner than the steps they would get.
    pub fine: bool,
}

/// One leaf of a crown that brings its own levels.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Leaf {
    /// Number of its crown's plan.
    pub plan: u32,
    /// Its place in the crown's fixed random order. Low numbers stay longest.
    pub index: u32,
    pub step: u8,
    pub verts: u8,
    pub tris: u8,
}

/// A leaf with its shape. Triangles count from its own first point.
#[derive(Clone, Debug)]
pub struct Piece {
    pub leaf: Leaf,
    pub verts: Vec<Vert>,
    pub tris: Vec<[u8; 3]>,
}
impl Piece {
    pub fn middle(&self) -> DVec3 {
        self.verts.iter().map(|v| grid_vec(v.pos)).sum::<DVec3>() / self.verts.len() as f64
    }
}

/// How a crown gets simpler: at step `k` the first `keep` leaves are left, `scale` times
/// their first size.
#[derive(Clone, Debug, PartialEq)]
pub struct Plan {
    pub steps: Vec<(u32, f64)>,
}
impl Plan {
    /// The author's steps, then more of the same kind until nothing is left.
    pub fn new(author: &[(u32, f64)]) -> Self {
        let mut steps = author.to_vec();
        while let Some(&(keep, scale)) = steps.last()
            && keep > 3
            && steps.len() < 200
        {
            let next = (keep / 2).max(1);
            steps.push((next, scale * (keep as f64 / next as f64).sqrt()));
        }
        if let Some(&(_, scale)) = steps.last() {
            steps.push((0, scale));
        }
        Self { steps }
    }
}

impl Cluster {
    pub fn pieces(&self) -> Vec<Piece> {
        let (mut v, mut t) = (0, 0);
        self.leaves
            .iter()
            .map(|&leaf| {
                let (nv, nt) = (leaf.verts as usize, leaf.tris as usize);
                let piece = Piece {
                    leaf,
                    verts: self.verts[v..v + nv].to_vec(),
                    tris: self.tris[t..t + nt].iter().map(|t| t.map(|i| i - v as u8)).collect(),
                };
                (v, t) = (v + nv, t + nt);
                piece
            })
            .collect()
    }
    pub fn bytes(&self) -> usize {
        size_of::<format::Cluster>() + self.verts.len() * 20 + self.tris.len() * 4
    }
    /// Bytes with room for its targets. Those of loose leaves are mostly points of their own.
    pub fn room(&self) -> usize {
        if self.leaves.is_empty() { self.bytes() } else { self.bytes() * 5 / 3 }
    }
    pub fn center(&self) -> DVec3 {
        let mut c = DVec3::ZERO;
        for v in &self.verts {
            c += grid_vec(v.pos);
        }
        c / self.verts.len().max(1) as f64
    }
}

pub fn grid_vec(p: [u32; 3]) -> DVec3 {
    DVec3::new(p[0] as f64, p[1] as f64, p[2] as f64)
}

/// Lists of triangles that hang together at a point, in the order of their first triangle.
pub fn hanging(tris: &[[u64; 3]]) -> Vec<Vec<usize>> {
    fn find(root: &mut [usize], mut i: usize) -> usize {
        while root[i] != i {
            root[i] = root[root[i]];
            i = root[i];
        }
        i
    }
    let mut root: Vec<usize> = (0..tris.len()).collect();
    let mut first: FxHashMap<u64, usize> = FxHashMap::default();
    for (i, k) in tris.iter().enumerate().flat_map(|(i, t)| t.iter().map(move |k| (i, *k))) {
        let (a, b) = (*first.entry(k).or_insert(i), i);
        let (a, b) = (find(&mut root, a), find(&mut root, b));
        root[a.max(b)] = a.min(b);
    }
    let mut out: std::collections::BTreeMap<usize, Vec<usize>> = Default::default();
    (0..tris.len()).for_each(|i| out.entry(find(&mut root, i)).or_default().push(i));
    out.into_values().collect()
}

/// Interleaves the top bits of a grid position, so that close places get close numbers.
pub fn morton(p: DVec3) -> u64 {
    let spread = |v: f64| {
        let mut x = v.clamp(0.0, COORD_MAX as f64) as u64;
        x = (x | x << 32) & 0x1f00000000ffff;
        x = (x | x << 16) & 0x1f0000ff0000ff;
        x = (x | x << 8) & 0x100f00f00f00f00f;
        x = (x | x << 4) & 0x10c30c30c30c30c3;
        (x | x << 2) & 0x1249249249249249
    };
    spread(p.x) | spread(p.y) << 1 | spread(p.z) << 2
}

/// A sphere around spheres: exact for one, close for many.
pub fn sphere_around(list: &[[f64; 4]]) -> [f64; 4] {
    let at = |s: &[f64; 4]| DVec3::new(s[0], s[1], s[2]);
    let Some(first) = list.first() else {
        return [0.0; 4];
    };
    let far_from = |p: DVec3| {
        list.iter()
            .max_by(|a, b| (at(a).distance(p) + a[3]).total_cmp(&(at(b).distance(p) + b[3])))
            .unwrap_or(first)
    };
    let a = far_from(at(first));
    let b = far_from(at(a));
    let d = at(a).distance(at(b));
    let (mut c, mut r) = if d + b[3] <= a[3] {
        (at(a), a[3])
    } else if d + a[3] <= b[3] {
        (at(b), b[3])
    } else {
        let r = (d + a[3] + b[3]) / 2.0;
        (at(a) + (at(b) - at(a)) * ((r - a[3]) / d), r)
    };
    for s in list {
        let d = at(s).distance(c);
        if d + s[3] > r {
            let grown = (d + s[3] + r) / 2.0;
            if d > 0.0 {
                c += (at(s) - c) * ((grown - r) / d);
            }
            r = grown;
        }
    }
    // Rounding in the loop can leave a sphere out by a hair.
    for s in list {
        r = r.max(at(s).distance(c) + s[3]);
    }
    [c.x, c.y, c.z, r]
}

pub fn pack_normal(n: Vec3) -> [i8; 2] {
    encode_normal(n.normalize_or(Vec3::Y).to_array())
}

pub const NO_NEAR: u32 = NONE;
