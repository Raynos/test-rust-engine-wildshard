//! Makes a shape simpler by sliding points along edges onto their neighbours. Because a
//! point only ever moves onto another point, the coarser shape is exactly the finer one
//! with its points moved. That is what makes the morph exact and cracks impossible.
//!
//! Costs follow Garland and Heckbert's plane quadrics, with colour, light, normal and UV
//! as in Hoppe's attribute quadrics. Quadrics are averages, so the result is then
//! measured, and redone with the worst places locked if it misses its bound.

use crate::bvh::Bvh;
use rayon::prelude::*;
use crate::mesh::{Mesh, Surface, Vert, grid_vec, pos_key};
use format::point::decode_normal;
use format::types::cluster_flags;
use glam::DVec3;
use rustc_hash::{FxHashMap, FxHashSet};
use std::cmp::Ordering;
use std::collections::BinaryHeap;

const ATTRS: usize = 14;
/// Strong edges of colour stay even where triangles are small.
const LEAST_FADE: f64 = 0.1;

pub type Squares = [Option<[[u32; 2]; 2]>; 2];

/// How close to the inner square's line a place has to be to stay beside it, in metres.
const BESIDE: f64 = 2.0;

#[derive(Clone, Copy, Debug)]
pub struct Goal {
    /// How far the shape may move, in grid steps.
    pub budget: f64,
    /// Colour, light and glow change (0..1) that counts as much as the whole budget.
    pub color_tolerance: f64,
    /// Go on past the budget until this many points and triangles are left.
    pub target: Option<(usize, usize)>,
    /// Stop when this few triangles are left.
    pub enough: usize,
    /// Points of separate pieces may slide onto each other over so many grid steps. Else a
    /// thousand trees far away keep a few triangles each for ever.
    pub reach: f64,
    /// More triangles than this are more than can be seen: go on past the budget until so
    /// many are left, but to no more than `stretch` times the budget. 0 for no such limit.
    pub aim: usize,
    pub stretch: f64,
    /// More triangles than this are smaller than a few pixels each: colour, light and normals
    /// count for less and less until so many are left. 0 for no such limit.
    pub fair: usize,
    /// Squares in grid steps, each its least and most x, then z: the border of the zone's
    /// cell, where the next cell starts, and the line inside it where the road ring meets the
    /// land. Outlines of the shape that lie on one must stay on it from end to end.
    pub squares: Squares,
    /// This is the whole shape: ends of outlines that stand above one another may join.
    pub whole: bool,
    /// An open edge that runs all the way round the cell only gets shorter along itself: see `rim::all_round`.
    pub ring: bool,
    /// A point that slides onto one that faces another way may stay a point of its own there.
    pub carry: bool,
    /// Nobody asks how far the shapes are apart, only that it's within the budget: much faster.
    pub rough: bool,
    /// Thin parts stay whole: see `Work::keeps`, and what `measure` takes for gone.
    pub parts: bool,
    /// What is slimmer than this share of an error can't be made out, and may fold up.
    pub faint: f64,
    /// But not where something would vanish as a whole or fall in two by it: see `Work::hold_together`.
    pub stays: bool,
    /// Near by, whatever is narrower than `SLIM` errors keeps its width, long or not, and no place may lose what is seen
    /// of it. That holds best, but further away a zone would have several times the triangles.
    pub near: bool,
    /// Without `parts`, say how wide what went is: see `Simplified::let_go`. A branch that shrinks to a line is as near to the
    /// first shape as a line can be, so the error alone knows nothing of it.
    pub tells: bool,
    /// Strips thicker than this many pixels keep `STRIP` of their thickness; an error is 1.7 pixels. None do at 0.
    pub strip: f64,
    /// The error the shape has already, and the least its step will get: it is drawn from as near as what comes out of that,
    /// often half as far away as its budget says. There a gap has to be looked for.
    pub own: f64,
    pub least: f64,
    /// In pixels: a gap in what is narrower than this is nobody's care.
    pub seen: f64,
    /// Loose pieces no larger than this many errors may go whole, though they are slim or wide: the beads on the strands of
    /// a hanging plant. None at 0.
    pub beads: f64,
    /// What is faint alone isn't where it lies beside others of its kind and all of them together are as wide as what is
    /// looked after: the boards of a walkway, see `Work::together`.
    pub together: bool,
    /// Nor is what carries something large that would hang in the air without it: the posts under a roof. See `Work::carriers`.
    pub carries: bool,
    /// A piece that stays (`keeps` in `simplify`) gets simpler until the error is this share of its length.
    pub piece: f64,
}
/// A surface is looked at from these sides, to tell whether a thin part is still there from each.
const SIDES: usize = 9;
/// What is seen from each, and then the six numbers of a matrix that says it for any side: see `thin_side`.
type Seen = [f64; SIDES + 6];
/// Of what a place and its neighbours showed from a side at first, this much must be left. A round post that has become
/// a prism of three faces shows 0.8 of it, one that is flat shows nothing from its edge.
const LEFT: f64 = 0.6;
/// The same near by for what lies flat, which is a floor, a bridge or a stair more often than not. Planks that may lose
/// more become wedges, and all together a floor full of slits.
const FLAT: f64 = 0.9;
/// The same for boards on a slope, which a roof of planks is: nothing lies behind them but the sky.
const ROOF: f64 = 0.98;
/// A board on a slope: at least this share of the most is seen from above, which is so at up to 53 degrees, ...
const SLOPE: f64 = 0.6;
/// ... and at most this from one of the sides halfway up, where one looks along it. Not so a rail: it is as wide from all of them.
const EDGE: f64 = 0.45;
/// This much must be left of the thickness of a strip that is thicker than half a pixel, whichever way it stands. The nine
/// sides miss one that is turned by 20 degrees: from there its face hides that its edge is gone, and from its edge one sees
/// nothing but dots, as of glowing threads.
const STRIP: f64 = 0.67;
/// Sides from which less than this share of the most is seen don't count: a board may become a sheet.
/// Near by only if what goes is lower than half a pixel, too.
const NARROW: f64 = 0.4;
/// What is slimmer than this many errors may only move by a quarter of its width, so that half of it is left at least.
const SLIM: f64 = 4.0;
/// And it's at least this many times as long as it's wide. A house far away or a sill on a wall isn't slim.
const LONG: f64 = 3.0;
/// What lies side by side is looked after from this share of the width on that a single part needs: the faces of a beam that
/// aren't joined, each of them narrower than the beam.
const TOGETHER: f64 = 0.75;
/// What is carried is large if it is this many errors wide both ways, some seven pixels.
const CARRIED: f64 = 4.0;
/// A post is at least this many times as high as it is wide.
const UPRIGHT: f64 = 3.0;
/// An edge is a ridge if both sides together go down from it by this much, as a slope.
const RIDGE: f64 = 0.35;
/// What a triangle shows from each side, by its normal times twice its area.
fn seen_of(n: DVec3) -> Seen {
    let h = std::f64::consts::FRAC_1_SQRT_2;
    let [a, b, c, d, e, f, g, i, k] = [n.x, n.y, n.z, (n.x + n.y) * h, (n.x - n.y) * h, (n.x + n.z) * h, (n.x - n.z) * h, (n.y + n.z) * h, (n.y - n.z) * h].map(f64::abs);
    let m = n / n.length().max(1e-300);
    [a, b, c, d, e, f, g, i, k, n.x * m.x, n.y * m.y, n.z * m.z, n.x * m.y, n.x * m.z, n.y * m.z]
}

/// How much is seen of a strip from its face, and from its edge: the largest and the second of the matrix' three own values.
fn thin_side(s: &Seen) -> (f64, f64) {
    let [xx, yy, zz, xy, xz, yz] = std::array::from_fn(|i| s[SIDES + i]);
    let mean = (xx + yy + zz) / 3.0;
    let (a, b, c) = (xx - mean, yy - mean, zz - mean);
    let p = ((a * a + b * b + c * c + 2.0 * (xy * xy + xz * xz + yz * yz)) / 6.0).sqrt();
    if p <= 1e-12 * mean.abs() || p == 0.0 {
        return (mean, mean);
    }
    let det = a * (b * c - yz * yz) - xy * (xy * c - yz * xz) + xz * (xy * yz - b * xz);
    let turn = (det / (2.0 * p * p * p)).clamp(-1.0, 1.0).acos() / 3.0;
    let (most, least) = (mean + 2.0 * p * turn.cos(), mean + 2.0 * p * (turn + std::f64::consts::TAU / 3.0).cos());
    (most, 3.0 * mean - most - least)
}

/// From this many metres of budget on, the outline that both sides of a border share is the skyline.
const SKYLINE: f64 = 2.0;

#[derive(Clone, Debug)]
pub struct Simplified {
    /// Where each point of the input goes: the number of another point, or its own.
    pub to: Vec<u32>,
    /// Where each point of the input is now, if it is still a point: see `Goal::carry`.
    pub pos: Vec<[u32; 3]>,
    /// Triangles left, in input point numbers.
    pub tris: Vec<[u32; 3]>,
    /// Grid steps between the shapes, at any point of the morph. Measured by sampling.
    pub error: f64,
    /// The widest that went, in grid steps, because it's faint, see `Goal::faint`, or because nobody looks after it, see `Goal::tells`.
    pub let_go: f64,
    /// By triangle of the input: it is no more, though the piece it belonged to still is.
    lost: Vec<bool>,
}

#[derive(Clone, Copy)]
struct Quadric {
    a: [f64; 6],
    b: [f64; 3],
    c: f64,
    w: f64,
}
impl Quadric {
    const ZERO: Self = Self { a: [0.0; 6], b: [0.0; 3], c: 0.0, w: 0.0 };
    /// Squared distance from the plane `n . p + d = 0`, times `w`.
    fn plane(n: DVec3, d: f64, w: f64) -> Self {
        Self {
            a: [n.x * n.x, n.y * n.y, n.z * n.z, n.x * n.y, n.x * n.z, n.y * n.z].map(|v| v * w),
            b: [n.x * d * w, n.y * d * w, n.z * d * w],
            c: d * d * w,
            w,
        }
    }
    fn add(&mut self, o: &Self) {
        for i in 0..6 {
            self.a[i] += o.a[i];
        }
        for i in 0..3 {
            self.b[i] += o.b[i];
        }
        self.c += o.c;
        self.w += o.w;
    }
    fn at(&self, p: DVec3) -> f64 {
        let a = &self.a;
        a[0] * p.x * p.x
            + a[1] * p.y * p.y
            + a[2] * p.z * p.z
            + 2.0 * (a[3] * p.x * p.y + a[4] * p.x * p.z + a[5] * p.y * p.z)
            + 2.0 * (self.b[0] * p.x + self.b[1] * p.y + self.b[2] * p.z)
            + self.c
    }
}

#[derive(Clone, Copy)]
struct LookQuadric {
    q: Quadric,
    /// Gradient sums of each value.
    g: [[f64; 4]; ATTRS],
}
impl LookQuadric {
    const ZERO: Self = Self { q: Quadric::ZERO, g: [[0.0; 4]; ATTRS] };
    fn add(&mut self, o: &Self) {
        self.q.add(&o.q);
        for (a, b) in self.g.iter_mut().zip(&o.g) {
            for (a, b) in a.iter_mut().zip(b) {
                *a += b;
            }
        }
    }
    fn at(&self, p: DVec3, look: &[f64; ATTRS]) -> f64 {
        let mut e = self.q.at(p);
        for (g, v) in self.g.iter().zip(look) {
            e += v * v * self.q.w - 2.0 * v * (g[0] * p.x + g[1] * p.y + g[2] * p.z + g[3]);
        }
        e.max(0.0)
    }
}

#[derive(PartialEq)]
struct Candidate {
    key: f64,
    from: u32,
    to: u32,
    stamp: (u32, u32),
}
impl Eq for Candidate {}
impl Ord for Candidate {
    fn cmp(&self, o: &Self) -> Ordering {
        // Smallest first out of a max-heap; ties broken so that every run is the same.
        o.key.total_cmp(&self.key).then_with(|| (o.from, o.to).cmp(&(self.from, self.to)))
    }
}
impl PartialOrd for Candidate {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}

struct Work<'a> {
    mesh: &'a Mesh,
    surfaces: &'a [Surface],
    goal: Goal,
    /// Position number of each point, and the points at each position.
    place: Vec<u32>,
    at: Vec<Vec<u32>>,
    pos: Vec<DVec3>,
    tris: Vec<[u32; 3]>,
    alive: Vec<bool>,
    /// Unit normal each triangle started with.
    normal: Vec<DVec3>,
    /// Triangles around each position.
    around: Vec<Vec<u32>>,
    locked: Vec<bool>,
    /// Places that other groups use too. The coarser shape must go on using them, or
    /// nothing would tie this group to whatever moves them later.
    shared: Vec<bool>,
    /// Which sides of the squares the outline of the shape follows at each place, as bits.
    sides: Vec<u8>,
    /// The sides of the inner square that a place is within `BESIDE` of, in long steps: a wall's
    /// foot may stand a little off the line, on an open edge of its own. If it ran along that
    /// edge, the whole wall would lean away from the line.
    beside: Vec<u8>,
    /// Those of them on an open edge. They only slide along it: a foot that rose to the wall's
    /// top would take the wall away.
    foot: Vec<bool>,
    /// Places on an open edge that runs all the way round, see `Goal::ring`. Across a road from one of its edges to the other
    /// costs nothing on flat ground, and would pinch it shut there.
    rim: Vec<bool>,
    /// Places with a point that carries a picture.
    has_uv: Vec<bool>,
    shape: Vec<Quadric>,
    look: Vec<LookQuadric>,
    values: Vec<[f64; ATTRS]>,
    to: Vec<u32>,
    stamp: Vec<u32>,
    left: usize,
    points_left: usize,
    /// What the triangles around each place show from each side, a third of them for each corner: at first, with all the
    /// places that have come to it since, and now.
    first: Vec<Seen>,
    now: Vec<Seen>,
    /// Triangles that went with their whole piece.
    whole: Vec<bool>,
    /// By place, see `strictness`.
    strict: Vec<f64>,
    /// By place: what is around it is too slim to be made out.
    faint: Vec<bool>,
    /// How wide what is around each place is, by `strictness`.
    wide: Vec<f64>,
    /// Half as wide as that, and nothing holds it.
    dust: Vec<bool>,
    /// Whether anything of it is slim.
    some_slim: bool,
    /// Points of pieces that may go whole, see `Goal::beads`.
    beads: Vec<bool>,
    /// By place: it's on something slim or on a board, so what is seen of it has to stay, see `keeps`.
    slim: Vec<bool>,
    /// How much looks count, up to 1: see `Goal::fair`.
    fade: f64,
}

/// `simplify`, or what it once made of the same: see `store`. It is given nothing but what the key is made of. So numbers
/// that change with things elsewhere in the zone, those of surfaces, materials and near points, go in as their order here.
/// `simplify` may ask a surface for its flags alone.
/// Two kinds of one surface (`Mesh::kinds`) are two surfaces here: they meet at a line, and no triangle joins them.
/// Without a store it goes the same way, so that the two can't differ.
pub fn simplify_kept(mesh: &Mesh, surfaces: &[Surface], locked: &dyn Fn(u64) -> bool, held: &dyn Fn(u64) -> bool, keeps: &dyn Fn(u64) -> bool, goal: Goal) -> Option<Simplified> {
    let order = |mut l: Vec<(u32, u64)>| {
        l.sort_unstable();
        l.dedup();
        l
    };
    let worn_by = |i: usize| (mesh.verts[i].surface, mesh.kinds.get(i).copied().unwrap_or_default());
    let wear = order((0..mesh.verts.len()).map(worn_by).collect());
    let near = order(mesh.verts.iter().map(|v| (v.near, 0)).collect());
    let place = |l: &[(u32, u64)], n: (u32, u64)| l.binary_search(&n).unwrap_or_default() as u32;
    let own = Mesh {
        verts: mesh.verts.iter().enumerate().map(|(i, v)| Vert { surface: place(&wear, worn_by(i)), near: place(&near, (v.near, 0)), ..*v }).collect(),
        tris: mesh.tris.clone(),
        more: mesh.more.clone(),
        kinds: vec![],
    };
    let worn: Vec<Surface> = wear.iter().map(|&(s, _)| Surface { material: 0, space: 0, flags: surfaces[s as usize].flags }).collect();
    // More than there are is no limit at all.
    let goal = Goal { aim: goal.aim.min(mesh.tris.len()), fair: goal.fair.min(mesh.tris.len()), ..goal };
    let stay: Vec<u8> = own.verts.iter().map(|v| v.key()).map(|k| u8::from(locked(k)) | u8::from(held(k)) << 1 | u8::from(keeps(k)) << 2).collect();
    let key = || {
        let points: Vec<[u32; 9]> = own
            .verts
            .iter()
            .map(|v| {
                let ([x, y, z], [n, m], [sun, sky]) = (v.pos, v.normal, v.light);
                [x, y, z, v.uv[0] as u32, v.uv[1] as u32, u32::from_le_bytes(v.color), u32::from_le_bytes([n as u8, m as u8, sun, sky]), v.near, v.surface]
            })
            .collect();
        let flags: Vec<u32> = worn.iter().map(|s| s.flags).collect();
        crate::store::Asks::new("simplify", env!("COOK_CODE_SIMPLIFY"))
            .text(&format!("{goal:?}"))
            .list(&points)
            .list(&own.tris)
            .list(&own.more)
            .list(&flags)
            .list(&stay)
            .key()
    };
    let make = || {
        let at: FxHashMap<u64, u8> = own.verts.iter().map(|v| v.key()).zip(stay.iter().copied()).collect();
        let is = |bit: u8| move |at: &FxHashMap<u64, u8>, k: u64| at.get(&k).is_some_and(|s| s & bit != 0);
        let s = simplify(&own, &worn, &|k| is(1)(&at, k), &|k| is(2)(&at, k), &|k| is(4)(&at, k), goal)?;
        Some(Simplified { lost: vec![], ..s })
    };
    crate::store::kept("shapes", key, |b| Simplified::read(b, &own), make, |s| Simplified::write(s.as_ref(), &own))
}

impl Simplified {
    /// Nothing for no result. Else the two numbers, the triangles, where each point goes, and the few that have moved.
    fn write(this: Option<&Self>, mesh: &Mesh) -> Vec<u8> {
        let Some(s) = this else { return vec![] };
        let moved: Vec<[u32; 4]> = s.pos.iter().zip(&mesh.verts).enumerate().filter(|(_, (p, v))| **p != v.pos).map(|(i, (p, _))| [i as u32, p[0], p[1], p[2]]).collect();
        let mut raw: Vec<u8> = Vec::with_capacity(24 + s.tris.len() * 12 + s.to.len() * 4 + moved.len() * 16);
        raw.extend(s.error.to_le_bytes());
        raw.extend(s.let_go.to_le_bytes());
        raw.extend([s.tris.len() as u32, moved.len() as u32].map(u32::to_le_bytes).as_flattened());
        raw.extend_from_slice(bytemuck::cast_slice(&s.tris));
        raw.extend_from_slice(bytemuck::cast_slice(&s.to));
        raw.extend_from_slice(bytemuck::cast_slice(&moved));
        let mut out = (raw.len() as u32).to_le_bytes().to_vec();
        out.extend(zstd::bulk::compress(&raw, 1).expect("zstd into memory"));
        out
    }
    /// None if the bytes can't be read.
    fn read(bytes: &[u8], mesh: &Mesh) -> Option<Option<Self>> {
        if bytes.is_empty() {
            return Some(None);
        }
        let (size, rest) = bytes.split_first_chunk::<4>()?;
        let raw = zstd::bulk::decompress(rest, u32::from_le_bytes(*size) as usize).ok()?;
        let (error, rest) = raw.split_first_chunk::<8>()?;
        let (let_go, rest) = rest.split_first_chunk::<8>()?;
        let words: Vec<u32> = rest.as_chunks::<4>().0.iter().map(|b| u32::from_le_bytes(*b)).collect();
        let (&[tris, moved], rest) = words.split_first_chunk::<2>()?;
        let n = mesh.verts.len();
        if rest.len() != tris as usize * 3 + n + moved as usize * 4 {
            return None;
        }
        let (tris, rest) = rest.split_at(tris as usize * 3);
        let (to, moved) = rest.split_at(n);
        let mut pos: Vec<[u32; 3]> = mesh.verts.iter().map(|v| v.pos).collect();
        for [i, x, y, z] in moved.as_chunks::<4>().0 {
            *pos.get_mut(*i as usize)? = [*x, *y, *z];
        }
        Some(Some(Self { to: to.to_vec(), pos, tris: tris.as_chunks::<3>().0.to_vec(), error: f64::from_le_bytes(*error), let_go: f64::from_le_bytes(*let_go), lost: vec![] }))
    }
}

/// `locked` says which positions (by `pos_key`) must stay since other groups use them, `held` which others must. `keeps` are
/// points of loose pieces that may get simpler but not go where a step strays further to reach its number of triangles: else it
/// loses whole islands of fifty metres. The rest gets none of its triangles from them.
pub fn simplify(
    mesh: &Mesh,
    surfaces: &[Surface],
    locked: &dyn Fn(u64) -> bool,
    held: &dyn Fn(u64) -> bool,
    keeps: &dyn Fn(u64) -> bool,
    goal: Goal,
) -> Option<Simplified> {
    let mut extra: Vec<bool> = Vec::new();
    let mut budget = goal.budget;
    let fine: Vec<_> = mesh.tris.iter().map(|t| corner_places(mesh, *t)).collect();
    let fine_tree = Bvh::new(&fine);
    let ridges = if goal.parts { ridges(mesh) } else { Vec::new() };
    for round in 0..8 {
        let mut w = Work::new(mesh, surfaces, locked, Goal { budget, ..goal });
        w.hold_up(&ridges);
        for p in 0..w.at.len() {
            w.locked[p] |= held(pos_key(mesh.verts[w.at[p][0] as usize].pos));
        }
        for (l, e) in w.locked.iter_mut().zip(&extra) {
            *l |= e;
        }
        let kept = |p: usize| keeps(pos_key(mesh.verts[w.at[p][0] as usize].pos));
        let long: Vec<(f64, usize)> = if goal.target.is_none() && (0..w.at.len()).any(kept) {
            w.lengths().into_iter().enumerate().map(|(p, l)| if kept(p) { l } else { (f64::INFINITY, l.1) }).collect()
        } else {
            Vec::new()
        };
        // Which triangles belong to something narrow, before anything moves.
        let narrow: Vec<bool> = if goal.parts && goal.target.is_none() && w.some_slim {
            (0..mesh.tris.len() as u32).map(|t| w.corners(t).iter().all(|&p| !w.faint[p] && w.wide[p] < SLIM * goal.budget)).collect()
        } else {
            Vec::new()
        };
        w.run(true);
        w.vanish();
        w.join();
        while w.left > goal.fair && goal.fair > 0 && w.fade > LEAST_FADE {
            w.fade *= 0.6;
            w.goal.enough = goal.fair;
            w.run(true);
        }
        w.goal.enough = goal.enough;
        let (mut stretch, mut aim) = (1.0, goal.aim);
        while w.left > aim && goal.aim > 0 && stretch < goal.stretch {
            stretch = (stretch * 1.3).min(goal.stretch);
            if !long.is_empty() {
                let held: Vec<bool> = long.iter().map(|&(l, _)| l * goal.piece <= goal.budget * stretch).collect();
                held.iter().enumerate().filter(|h| *h.1).for_each(|(p, _)| w.locked[p] = true);
                aim = goal.aim + (0..mesh.tris.len() as u32).filter(|&t| w.alive[t as usize] && held[w.corners(t)[0]]).count();
            }
            w.goal.budget = budget * stretch;
            w.goal.reach = goal.reach * stretch;
            w.goal.enough = aim;
            w.run(true);
            w.vanish();
            w.join();
        }
        if goal.target.is_some() && !w.reached_target() {
            w.run(false);
            // What is apart can only get simpler together.
            for _ in 0..12 {
                if w.reached_target() || w.goal.reach <= 0.0 {
                    break;
                }
                w.goal.reach *= 1.5;
                w.goal.budget *= 1.5;
                w.join();
                w.run(false);
            }
        }
        if w.left == mesh.tris.len() && goal.target.is_none() {
            return None;
        }
        // What is slim enough may be flat after one error, and then it's gone. Such a piece stays as it is.
        if round < 7 && !long.is_empty() {
            let there: FxHashSet<usize> = (0..mesh.tris.len()).filter(|&t| w.alive[t]).map(|t| long[w.place[mesh.tris[t][0] as usize] as usize].1).collect();
            extra.resize(w.at.len(), false);
            let mut news = false;
            for (p, (l, piece)) in long.iter().enumerate() {
                if l.is_finite() && !there.contains(piece) {
                    news |= !std::mem::replace(&mut extra[p], true);
                }
            }
            if news {
                continue;
            }
        }
        let out = w.finish();
        let limit = if goal.target.is_some() { f64::INFINITY } else { goal.budget * stretch };
        match measure(mesh, &fine, &fine_tree, &ridges, &out, limit, goal.rough) {
            Ok(error) => {
                // Where a gap can be seen the points stay. After the last round it's as it is.
                let pixel = (goal.own + error).max(goal.least).min(goal.budget) / 1.7;
                let open = if round < 7 && narrow.contains(&true) {
                    let moved: Vec<_> = mesh.tris.iter().map(|t| t.map(|v| grid_vec(out.pos[out.to[v as usize] as usize]).as_vec3())).collect();
                    crate::gaps::gaps(&fine, &moved, &narrow, pixel as f32, goal.seen as f32)
                } else {
                    Vec::new()
                };
                extra.resize(w.at.len(), false);
                let mut news = false;
                for v in open.into_iter().flat_map(|t| mesh.tris[t as usize]) {
                    news |= !std::mem::replace(&mut extra[w.place[v as usize] as usize], true);
                }
                if !news {
                    return Some(Simplified { error, ..out });
                }
            }
            Err(mut misses) => {
                extra.resize(w.at.len(), false);
                misses.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
                // The worst places first: fixing one often fixes its neighbours. When few are left where something is
                // slim they all stay as they are, and nothing else has to get finer for them. Plain ground goes on as
                // it did: it would only get larger clusters, and more lamps on each than the renderer adds up.
                let few = w.some_slim && misses.len() * 20 <= mesh.tris.len();
                let n = if few { misses.len() } else { (misses.len() / 6).max(4) };
                for (_, t) in misses.into_iter().take(n) {
                    for v in mesh.tris[t as usize] {
                        extra[w.place[v as usize] as usize] = true;
                    }
                }
                if round >= if few { 5 } else { 2 } {
                    budget *= 0.7;
                }
            }
        }
    }
    None
}

fn corner_places(mesh: &Mesh, t: [u32; 3]) -> [glam::Vec3; 3] {
    t.map(|v| grid_vec(mesh.verts[v as usize].pos).as_vec3())
}

/// Largest distance between the two shapes and halfway between them, or the triangles
/// where it passes `limit`.
/// Edges from which both sides go down, or one while the other is level, and a triangle of each. Against the sky one sees
/// how far they sink. The nearest surface doesn't tell: a ridge that comes down between two slopes is close to both.
fn ridges(mesh: &Mesh) -> Vec<[u32; 3]> {
    let mut edges: FxHashMap<[u64; 2], ([u32; 3], Vec<u32>)> = FxHashMap::default();
    for (i, t) in mesh.tris.iter().enumerate() {
        for k in 0..3 {
            let (a, b, c) = (t[k], t[(k + 1) % 3], t[(k + 2) % 3]);
            let mut key = [a, b].map(|v| mesh.verts[v as usize].key());
            key.sort_unstable();
            edges.entry(key).or_insert(([a, b, i as u32], Vec::new())).1.push(c);
        }
    }
    let at = |v: u32| grid_vec(mesh.verts[v as usize].pos);
    let mut list: Vec<[u32; 3]> = edges
        .into_values()
        .filter(|([a, b, _], thirds)| {
            let &[c, d] = &thirds[..] else { return false };
            let way = at(*b) - at(*a);
            if way.y.abs() > 0.7 * way.length() || way.length() < 1e-9 {
                return false;
            }
            let along = way.normalize();
            let over = along.cross(DVec3::Y).normalize();
            let side = |v: u32| {
                let f = at(v) - at(*a);
                let f = (f - along * f.dot(along)).normalize_or_zero();
                (f.dot(over), -f.y)
            };
            let (c, d) = (side(c), side(d));
            c.0 * d.0 <= 1e-3 && c.1 >= -0.01 && d.1 >= -0.01 && c.1 + d.1 >= RIDGE
        })
        .map(|v| v.0)
        .collect();
    // Fixed order, since sums depend on it in the last bits.
    list.sort_unstable();
    list
}
/// How far the highest thing around a place is below it, no further than `limit` aside. Not known exactly past two limits.
fn sinks(tree: &Bvh, p: glam::Vec3, limit: f32) -> f32 {
    let mut least = 3.05 * limit;
    for ring in [0.0, 0.1, 0.5, 1.0] {
        for k in 0..if ring == 0.0 { 1 } else { 8 } {
            let (s, c) = (k as f32 * std::f32::consts::FRAC_PI_4 + 0.2).sin_cos();
            let from = p + glam::Vec3::new(c * ring, 1.05, s * ring) * limit;
            if let Some((d, _)) = tree.hit(from, glam::Vec3::NEG_Y, least) {
                least = least.min(d);
            }
            if least <= 2.05 * limit {
                return least - 1.05 * limit;
            }
        }
    }
    least - 1.05 * limit
}

fn measure(
    mesh: &Mesh,
    fine: &[[glam::Vec3; 3]],
    fine_tree: &Bvh,
    ridges: &[[u32; 3]],
    out: &Simplified,
    limit: f64,
    rough: bool,
) -> Result<f64, Vec<(f32, u32)>> {
    use glam::Vec3;
    // Triangles that shrank to a line or a point count only where their whole piece went: that is where a small thing is.
    // Of anything else that is left, what shrank to a line isn't drawn, and something that is must be near.
    let moved: Vec<[Vec3; 3]> = mesh
        .tris
        .iter()
        .map(|t| t.map(|v| grid_vec(out.pos[out.to[v as usize] as usize]).as_vec3()))
        .collect();
    let there: Vec<[Vec3; 3]> = moved.iter().zip(&out.lost).filter(|m| !m.1).map(|m| *m.0).collect();
    let moved_tree = Bvh::new(&there);
    // Below this there is no need to know the exact distance.
    let share = if rough { 1.0 } else { 0.4 };
    let fine_enough = if limit.is_finite() { limit as f32 * share } else { 0.0 };
    let enough = if rough && limit.is_finite() { limit as f32 } else { 0.0 };
    let limit = limit as f32;
    let third = Vec3::splat(1.0 / 3.0);
    let spots = [
        Vec3::X,
        Vec3::Y,
        Vec3::Z,
        third,
        Vec3::new(0.5, 0.5, 0.0),
        Vec3::new(0.0, 0.5, 0.5),
        Vec3::new(0.5, 0.0, 0.5),
    ];
    let on = |t: &[Vec3; 3], b: Vec3| t[0] * b.x + t[1] * b.y + t[2] * b.z;
    let one = |i: usize, misses: &mut Vec<(f32, u32)>| -> f32 {
        let (a, b) = (&fine[i], &moved[i]);
        let i = i as u32;
        let mut worst = 0f32;
        let mut check = |d: f32, t: u32| {
            worst = worst.max(d);
            if d > limit {
                misses.push((d, t));
            }
        };
        if a == b {
            return worst;
        }
        for (k, s) in spots.iter().enumerate() {
            let (p, q) = (on(a, *s), on(b, *s));
            let gap = p.distance(q);
            if gap <= fine_enough && !out.lost[i as usize] {
                check(gap, i);
                continue;
            }
            // How far it is to what is left where its own place is on a line now.
            let gap = if out.lost[i as usize] { gap.max(2.0 * limit.min(1e6)) } else { gap };
            check(moved_tree.near_enough(p, gap * 1.001 + 1e-3, enough).map_or(gap, |n| n.0), i);
            check(fine_tree.near_enough((p + q) * 0.5, gap, enough).map_or(gap * 0.5, |n| n.0), i);
            if k < 4 {
                check(fine_tree.near_enough(q, gap * 1.001 + 1e-3, enough).map_or(gap, |n| n.0), i);
            }
        }
        // Big triangles that are left stand for many small ones: look closely at them.
        let longest = b[0].distance(b[1]).max(b[1].distance(b[2])).max(b[2].distance(b[0]));
        let step = if limit.is_finite() { 3.0 * limit } else { longest / 6.0 };
        let n = ((longest / step.max(1e-3)) as usize).min(8);
        for x in 1..n {
            for y in 1..n - x {
                let (u, v) = (x as f32 / n as f32, y as f32 / n as f32);
                let q = on(b, Vec3::new(u, v, 1.0 - u - v));
                let far = longest.max(1.0);
                if let Some((d, t)) = fine_tree.near_enough(q, far, enough) {
                    check(d, t);
                }
            }
        }
        worst
    };
    // A model of the solid shapes is one piece, however large.
    const PART: usize = 1024;
    let parts: Vec<(f32, Vec<(f32, u32)>)> = (0..fine.len().div_ceil(PART))
        .into_par_iter()
        .map(|k| {
            let mut misses = Vec::new();
            let list = k * PART..((k + 1) * PART).min(fine.len());
            let worst = list.map(|i| one(i, &mut misses)).fold(0f32, f32::max);
            (worst, misses)
        })
        .collect();
    let worst = parts.iter().map(|p| p.0).fold(0f32, f32::max);
    let mut misses: Vec<(f32, u32)> = parts.into_iter().flat_map(|p| p.1).collect();
    if limit.is_finite() {
        let sunk = |&[a, b, t]: &[u32; 3]| -> Option<(f32, u32)> {
            let went = |v: u32| (grid_vec(mesh.verts[v as usize].pos).as_vec3(), grid_vec(out.pos[out.to[v as usize] as usize]).as_vec3());
            let ((a, na), (b, nb)) = (went(a), went(b));
            // A small thing may go as a whole.
            let m = &moved[t as usize];
            if (m[1] - m[0]).cross(m[2] - m[0]).length_squared() == 0.0 && !out.lost[t as usize] {
                return None;
            }
            let worst = [0.02f32, 0.25, 0.5, 0.75, 0.98]
                .into_iter()
                .map(|s| {
                    let (p, q) = (a.lerp(b, s), na.lerp(nb, s));
                    let stays = !out.lost[t as usize] && p.y - q.y <= limit && (p - q).with_y(0.0).length() <= limit;
                    if stays { 0.0 } else { sinks(&moved_tree, p, limit) }
                })
                .fold(0f32, f32::max);
            // An upright sheet without thickness isn't seen from above in the source either.
            let seen = || [0.25f32, 0.5, 0.75].iter().all(|s| sinks(fine_tree, a.lerp(b, *s), limit) <= 0.5 * limit);
            (worst > limit * 1.001 && seen()).then_some((worst, t))
        };
        misses.extend(ridges.par_iter().filter_map(sunk).collect::<Vec<_>>());
    }
    if misses.is_empty() { Ok(worst as f64) } else { Err(misses) }
}

impl<'a> Work<'a> {
    fn new(
        mesh: &'a Mesh,
        surfaces: &'a [Surface],
        locked: &dyn Fn(u64) -> bool,
        goal: Goal,
    ) -> Self {
        let n = mesh.verts.len();
        let mut ids: FxHashMap<u64, u32> = FxHashMap::default();
        let mut place = Vec::with_capacity(n);
        let (mut at, mut keys): (Vec<Vec<u32>>, Vec<u64>) = Default::default();
        for (i, v) in mesh.verts.iter().enumerate() {
            let id = *ids.entry(pos_key(v.pos)).or_insert_with(|| {
                at.push(Vec::new());
                keys.push(pos_key(v.pos));
                at.len() as u32 - 1
            });
            at[id as usize].push(i as u32);
            place.push(id);
        }
        let middle = mesh.verts.iter().fold(DVec3::ZERO, |a, v| a + grid_vec(v.pos)) / n as f64;
        let middle = middle.round();
        let pos: Vec<_> =
            at.iter().map(|l| grid_vec(mesh.verts[l[0] as usize].pos) - middle).collect();
        let mut around = vec![Vec::new(); at.len()];
        let mut normal = Vec::with_capacity(mesh.tris.len());
        for (i, t) in mesh.tris.iter().enumerate() {
            let p = t.map(|v| place[v as usize] as usize);
            for k in p {
                around[k].push(i as u32);
            }
            normal.push(cross(&pos, p).normalize_or_zero());
        }
        let mut w = Self {
            mesh,
            surfaces,
            goal,
            shape: vec![Quadric::ZERO; at.len()],
            look: vec![LookQuadric::ZERO; n],
            values: vec![[0.0; ATTRS]; n],
            locked: keys.iter().map(|&k| locked(k)).collect(),
            shared: keys.iter().map(|&k| locked(k)).collect(),
            sides: vec![0; at.len()],
            beside: vec![0; at.len()],
            foot: vec![false; at.len()],
            rim: vec![false; at.len()],
            has_uv: vec![false; at.len()],
            stamp: vec![0; at.len()],
            points_left: at.len(),
            place,
            at,
            pos,
            left: mesh.tris.len(),
            fade: 1.0,
            alive: vec![true; mesh.tris.len()],
            tris: mesh.tris.clone(),
            normal,
            around,
            to: (0..n as u32).collect(),
            first: vec![[0.0; SIDES + 6]; if goal.parts { keys.len() } else { 0 }],
            now: vec![],
            whole: vec![false; mesh.tris.len()],
            strict: vec![1.0; if goal.parts { keys.len() } else { 0 }],
            faint: vec![false; if goal.parts { keys.len() } else { 0 }],
            wide: vec![],
            dust: Vec::new(),
            some_slim: false,
            beads: Vec::new(),
            slim: vec![false; if goal.parts { keys.len() } else { 0 }],
        };
        if goal.parts {
            let all: Vec<(f64, f64, bool)> = (0..keys.len()).map(|p| w.strictness(p)).collect();
            w.strict = all.iter().map(|a| a.0).collect();
            let limit = goal.faint * goal.budget;
            w.wide = all.iter().map(|a| a.1).collect();
            // Without `stays` what is faint is nobody's care.
            w.some_slim = all.iter().any(|a| a.0 > 1.0 && (goal.stays || a.1 >= limit));
            w.faint = all.iter().map(|a| a.1 < limit).collect();
            w.dust = all.iter().map(|a| a.1 < 0.5 * limit).collect();
            if goal.together && w.faint.contains(&true) {
                for p in w.together(limit) {
                    (w.faint[p], w.dust[p]) = (false, false);
                }
            }
            if goal.carries && w.faint.contains(&true) {
                for p in w.carriers() {
                    (w.faint[p], w.dust[p], w.some_slim) = (false, false, true);
                }
            }
            w.slim = (0..keys.len()).map(|p| goal.near || all[p].2 || w.board(p)).collect();
            if goal.beads > 0.0 {
                w.beads = w.loose(goal.beads * goal.budget);
                (0..keys.len()).filter(|&p| w.beads[p]).for_each(|p| w.faint[p] = true);
            }
            if goal.stays {
                w.hold_together();
            }
            for (s, _) in w.strict.iter_mut().zip(&w.faint).filter(|f| *f.1) {
                *s = 1.0;
            }
            for t in 0..mesh.tris.len() as u32 {
                let c = w.corners(t);
                let s = seen_of(cross(&w.pos, c));
                c.iter().for_each(|&k| add(&mut w.first[k], &s, 1.0 / 3.0));
            }
            w.now = w.first.clone();
        }
        if goal.tells {
            w.wide = (0..keys.len()).map(|p| w.width(p, goal.budget).1).collect();
        }
        if let Some(square) = goal.squares[0].filter(|_| goal.ring) {
            let shape: Vec<_> = mesh.tris.iter().map(|t| t.map(|v| mesh.verts[v as usize].pos)).collect();
            for p in crate::rim::all_round(&shape, square).into_iter().flatten() {
                w.rim[ids[&pos_key(p)] as usize] = true;
            }
        }
        w.fill_quadrics();
        w.beside = (0..w.at.len()).map(|p| w.near_sides(p)).collect();
        w.foot = (0..w.at.len())
            .map(|p| w.beside[p] != 0 && w.sides[p] == 0 && !w.open_edges(p).is_empty())
            .collect();
        w
    }

    fn near_sides(&self, p: usize) -> u8 {
        let at = self.mesh.verts[self.at[p][0] as usize].pos;
        let Some([x, z]) = self.goal.squares[1] else { return 0 };
        // The square is 500 m wide.
        let near = (x[1] - x[0]) as f64 / 500.0 * BESIDE;
        let along = |s: [u32; 2], v: u32| s[0] as f64 - near <= v as f64 && v as f64 <= s[1] as f64 + near;
        // A far record has a number of points to reach, and its budget says nothing.
        let fine = self.goal.target.is_none() && self.goal.budget < near / 2.0;
        if fine || !along(x, at[0]) || !along(z, at[2]) {
            return 0;
        }
        let off = |v: u32, line: u32| (v as f64 - line as f64).abs() <= near;
        let on = [off(at[0], x[0]), off(at[0], x[1]), off(at[2], z[0]), off(at[2], z[1])];
        on.iter().enumerate().map(|(i, &on)| u8::from(on) << i).sum()
    }

    /// The sides of the squares that a place lies on, four bits for each square.
    fn on_sides(&self, p: usize) -> u8 {
        let at = self.mesh.verts[self.at[p][0] as usize].pos;
        let mut sides = 0;
        for (k, [x, z]) in self.goal.squares.iter().enumerate().filter_map(|(k, s)| Some((k, (*s)?))) {
            let within = |s: [u32; 2], v: u32| s[0] <= v && v <= s[1];
            if within(x, at[0]) && within(z, at[2]) {
                let on = [at[0] == x[0], at[0] == x[1], at[2] == z[0], at[2] == z[1]];
                sides |= on.iter().enumerate().map(|(i, &on)| u8::from(on) << (4 * k + i)).sum::<u8>();
            }
        }
        sides
    }

    /// Marks the places on the squares, from the edges that lie on them: open ones, and those
    /// of a wall that stands on the line and is joined to what lies on both sides. The corners
    /// stay for good, and so does whatever isn't between two such edges.
    fn hold_border(&mut self, edges: &[(usize, usize)]) {
        let ends = self.hold(edges);
        if !self.goal.whole {
            return;
        }
        // One place for all ends that stand above one another.
        let mut above: Vec<(u32, u32, usize)> = Vec::new();
        for (p, ends) in ends.iter().enumerate() {
            let at = self.mesh.verts[self.at[p][0] as usize].pos;
            for side in (0..8).filter(|&s| ends[s] != 0 && (ends[s] != 2 || self.locked[p])) {
                above.push((side as u32, at[if side % 4 < 2 { 2 } else { 0 }], p));
            }
        }
        above.sort_unstable();
        let mut last: Option<(u32, u32, usize)> = None;
        for (side, along, p) in above {
            match last {
                Some((s, a, q)) if (s, a) == (side, along) && p != q => {
                    // Skipped if an end on two sides has gone already.
                    if !self.around[p].is_empty() && !self.around[q].is_empty() {
                        self.collapse(p, q);
                    }
                }
                _ => last = Some((side, along, p)),
            }
        }
        let mut lines: Vec<(usize, usize)> = Vec::new();
        for t in (0..self.tris.len()).filter(|&t| self.alive[t]) {
            let c = self.corners(t as u32);
            let edges = [0, 1, 2].map(|k| (c[k].min(c[(k + 1) % 3]), c[k].max(c[(k + 1) % 3])));
            lines.extend(edges.iter().filter(|e| self.on_sides(e.0) & self.on_sides(e.1) != 0));
        }
        lines.sort_unstable();
        lines.dedup();
        self.sides.fill(0);
        self.locked.clone_from(&self.shared);
        self.hold(&lines);
        self.sew();
    }

    /// The land and the ring run along the line in ways of their own, and each on its own they would part as they get simpler.
    /// In the whole shape every place on a line goes to the nearest one of the way that is held there, so both sides have
    /// the same edges from then on. Then one can't leave the other, and nothing narrow is left between them.
    fn sew(&mut self) {
        for side in 0..8 {
            let axis = if side % 4 < 2 { 2 } else { 0 };
            let spot = |w: &Self, p: usize| w.mesh.verts[w.at[p][0] as usize].pos;
            let on: Vec<usize> = (0..self.at.len()).filter(|&p| !self.around[p].is_empty() && self.on_sides(p) >> side & 1 != 0).collect();
            let (mut way, rest): (Vec<usize>, Vec<usize>) = on.into_iter().partition(|&p| self.sides[p] >> side & 1 != 0);
            let off = |w: &Self, p: usize, q: usize| {
                let (a, b) = (spot(w, p), spot(w, q));
                (a[axis].abs_diff(b[axis]), a[1].abs_diff(b[1]), q)
            };
            // What has to stay doesn't go to the way: the way comes to it, as only the place next to it moves over.
            for &p in rest.iter().filter(|&&p| self.shared[p]).collect::<Vec<_>>() {
                let near = (0..way.len()).filter(|&k| !self.locked[way[k]]).min_by_key(|&k| off(self, p, way[k]));
                if let Some(k) = near.filter(|&k| self.sides[p] == 0 && self.collapse(way[k], p)) {
                    self.sides[p] = self.sides[way[k]];
                    way[k] = p;
                }
            }
            for p in rest {
                if self.sides[p] == 0 && !self.locked[p] && let Some(q) = way.iter().copied().min_by_key(|&q| off(self, p, q)) {
                    self.collapse(p, q);
                }
            }
        }
        for t in (0..self.tris.len()).filter(|&t| self.alive[t]) {
            self.normal[t] = cross(&self.pos, self.corners(t as u32)).normalize_or_zero();
        }
    }

    /// Of the edges that lie on a side, those that are needed to cover it: an island's edge
    /// above the road's adds nothing.
    fn needed(&self, edges: &[(usize, usize)], side: usize) -> Vec<(usize, usize)> {
        let axis = if side % 4 < 2 { 2 } else { 0 };
        let along = |p: usize| self.mesh.verts[self.at[p][0] as usize].pos[axis];
        let on: Vec<(usize, usize)> = edges
            .iter()
            .copied()
            .filter(|&(a, b)| (self.on_sides(a) & self.on_sides(b)) >> side & 1 != 0)
            .collect();
        // Edges that hang together.
        let mut root: FxHashMap<usize, usize> = on.iter().flat_map(|&(a, b)| [(a, a), (b, b)]).collect();
        fn find(root: &FxHashMap<usize, usize>, mut i: usize) -> usize {
            while root[&i] != i {
                i = root[&i];
            }
            i
        }
        for &(a, b) in &on {
            let (a, b) = (find(&root, a), find(&root, b));
            root.insert(a.max(b), a.min(b));
        }
        let mut chains: std::collections::BTreeMap<usize, Vec<(usize, usize)>> = Default::default();
        for &e in &on {
            chains.entry(find(&root, e.0)).or_default().push(e);
        }
        let spans = |c: &[(usize, usize)]| -> Vec<(u32, u32)> {
            c.iter().map(|&(a, b)| (along(a).min(along(b)), along(a).max(along(b)))).collect()
        };
        // Its length, its spans, its edges.
        type Chain = (u32, Vec<(u32, u32)>, Vec<(usize, usize)>);
        let mut chains: Vec<Chain> = chains
            .into_values()
            .map(|c| {
                let s = spans(&c);
                let (lo, hi) = s.iter().fold((u32::MAX, 0), |(a, b), s| (a.min(s.0), b.max(s.1)));
                (hi - lo, s, c)
            })
            .collect();
        chains.sort_unstable();
        let mut kept = vec![true; chains.len()];
        // From afar the skyline counts: what is highest along the line must be the same on both sides.
        let height = |p: usize| self.mesh.verts[self.at[p][0] as usize].pos[1];
        let high = self.metre().filter(|m| !self.goal.whole && self.goal.target.is_none() && self.goal.budget >= SKYLINE * m);
        for i in 0..chains.len() {
            kept[i] = false;
            let mut rest: Vec<(u32, u32)> =
                (0..chains.len()).filter(|&k| kept[k]).flat_map(|k| chains[k].1.iter().copied()).collect();
            rest.sort_unstable();
            let covered = |&(lo, hi): &(u32, u32)| {
                let mut end = lo;
                for &(a, b) in rest.iter().take_while(|s| s.0 < hi) {
                    if a > end {
                        break;
                    }
                    end = end.max(b);
                }
                end >= hi
            };
            kept[i] = !chains[i].1.iter().all(covered);
        }
        if let Some(m) = high {
            // Where a chain stands out over all that are kept by more than the step's error.
            let edge = |&(a, b): &(usize, usize)| {
                (along(a).min(along(b)) as f64, along(a).max(along(b)) as f64, (height(a) as f64 + height(b) as f64) / 2.0)
            };
            for i in (0..chains.len()).filter(|&i| !kept[i]).collect::<Vec<_>>() {
                let over = |e: &(usize, usize)| {
                    let (lo, hi, y) = edge(e);
                    let at = (lo + hi) / 2.0;
                    let rest = (0..chains.len()).filter(|&k| kept[k]).flat_map(|k| &chains[k].2);
                    hi > lo && rest.map(edge).filter(|o| o.0 <= at && at <= o.1).all(|o| y - o.2 > self.goal.budget.max(m))
                };
                kept[i] = chains[i].2.iter().any(over);
            }
        }
        // Where kerbs have grown into the road's edge there are several ways along. One will do.
        chains.iter().zip(kept).filter(|c| c.1).flat_map(|c| match high {
            Some(_) => high_way(&c.0.2, &along, &height),
            None => way_along(&c.0.2, &along),
        }).collect()
    }

    /// Gives for each place how many needed edges end there, by side.
    fn hold(&mut self, edges: &[(usize, usize)]) -> Vec<[u32; 8]> {
        let mut ends = vec![[0u32; 8]; self.at.len()];
        let needed: Vec<_> = (0..8).map(|side| self.needed(edges, side)).collect();
        for (side, e) in needed.iter().enumerate().flat_map(|(s, l)| l.iter().map(move |e| (s, e))) {
            for p in [e.0, e.1] {
                self.sides[p] |= 1 << side;
                ends[p][side] += 1;
            }
        }
        for (p, ends) in ends.iter().enumerate() {
            self.locked[p] |= self.sides[p].count_ones() > 1 || ends.iter().any(|&n| n != 0 && n != 2);
        }
        ends
    }

    /// Whether one side alone would get an edge on a line that passes by places of the way there: where a place beside the line
    /// slides onto it. Only in the whole shape, where both sides have the same edges, see `sew`.
    fn cuts_corner(&self, p: usize, q: usize) -> bool {
        let new = if self.goal.whole { self.sides[q] & !self.on_sides(p) } else { 0 };
        new != 0 && self.around[p].iter().any(|&t| {
            let c = self.corners(t);
            !c.contains(&q) && c.iter().any(|&r| {
                r != p && new & self.sides[r] != 0 && !self.around[q].iter().any(|&o| self.corners(o).contains(&r))
            })
        })
    }

    /// Whether a triangle would go that alone holds a piece of such an outline: after `p` has
    /// become `q`, no other triangle would have the edge from there to its third corner.
    fn opens_border(&self, p: usize, q: usize) -> bool {
        self.around[p].iter().any(|&t| {
            let c = self.corners(t);
            let Some(&r) = c.iter().find(|&&k| k != p && k != q).filter(|_| c.contains(&q)) else {
                return false;
            };
            let holds = |&o: &u32| {
                let c = self.corners(o);
                c.contains(&r) && c.contains(&p) != c.contains(&q)
            };
            self.sides[q] & self.sides[r] != 0
                && !self.around[p].iter().chain(&self.around[q]).any(holds)
        })
    }

    /// Metres in grid steps, from the inner square, which is 500 m wide.
    fn metre(&self) -> Option<f64> {
        self.goal.squares[1].map(|[x, _]| (x[1] - x[0]) as f64 / 500.0)
    }

    fn corners(&self, t: u32) -> [usize; 3] {
        self.tris[t as usize].map(|v| self.place[v as usize] as usize)
    }
    fn surface(&self, v: u32) -> &Surface {
        &self.surfaces[self.mesh.verts[v as usize].surface as usize]
    }

    fn fill_quadrics(&mut self) {
        // Metres (grid steps) of surface to one unit of UV, over the whole group.
        let (mut area, mut uv_area) = (0.0, 0.0);
        for t in &self.mesh.tris {
            let v = t.map(|v| &self.mesh.verts[v as usize]);
            if self.surface(t[0]).flags & cluster_flags::HAS_UV != 0 {
                let uv = v.map(|v| glam::DVec2::new(v.uv[0] as f64, v.uv[1] as f64));
                uv_area += (uv[1] - uv[0]).perp_dot(uv[2] - uv[0]).abs();
                area += cross(&self.pos, t.map(|v| self.place[v as usize] as usize)).length();
            }
        }
        let uv_scale = if uv_area > 0.0 { (area / uv_area).sqrt() } else { 0.0 };
        let c = self.goal.budget / self.goal.color_tolerance;
        for (i, v) in self.mesh.verts.iter().enumerate() {
            let s = &self.surfaces[v.surface as usize];
            let n = decode_normal(v.normal);
            let nw = if s.is_flat() { 0.0 } else { self.goal.budget / 0.5 };
            let uv = if s.flags & cluster_flags::HAS_UV != 0 { uv_scale } else { 0.0 };
            self.has_uv[self.place[i] as usize] |= uv > 0.0;
            let byte = |b: u8| b as f64 / 255.0 * c;
            // What the zone's own shader shows from near and the bake doesn't.
            let more = self.mesh.more.get(i).map_or([0.0; 3], |m| m.map(|v| v as f64 / 127.0 * c));
            self.values[i] = [
                byte(v.color[0]),
                byte(v.color[1]),
                byte(v.color[2]),
                byte(v.color[3]),
                byte(v.light[0]) * 0.7,
                byte(v.light[1]) * 0.7,
                n[0] as f64 * nw,
                n[1] as f64 * nw,
                n[2] as f64 * nw,
                v.uv[0] as f64 * uv,
                v.uv[1] as f64 * uv,
                more[0],
                more[1],
                more[2],
            ];
        }
        let mut edges: FxHashMap<(u32, u32), (i32, u32, bool)> = FxHashMap::default();
        for (i, t) in self.mesh.tris.iter().enumerate() {
            let p = t.map(|v| self.place[v as usize] as usize);
            let n = cross(&self.pos, p);
            let twice_area = n.length();
            if twice_area < 1e-9 {
                continue;
            }
            let q = Quadric::plane(
                n / twice_area,
                -(n / twice_area).dot(self.pos[p[0]]),
                twice_area,
            );
            let l = self.look_quadric(t, p, twice_area);
            for k in 0..3 {
                self.shape[p[k]].add(&q);
                self.look[t[k] as usize].add(&l);
                let (a, b) = (p[k] as u32, p[(k + 1) % 3] as u32);
                let e = edges.entry((a.min(b), a.max(b))).or_insert((
                    0,
                    i as u32,
                    false,
                ));
                e.0 += if a < b { 1 } else { -1 };
                let other = self.mesh.tris[e.1 as usize];
                e.2 |= self.mesh.verts[other[0] as usize].surface
                    != self.mesh.verts[t[0] as usize].surface;
                // A painted stone in a flat wall has corners of its own. When its triangles fold up, nothing else would
                // say that its colour is gone.
                e.2 |= self.goal.parts && [a, b].iter().all(|&at| {
                    let of = |t: &[u32; 3]| t.iter().copied().find(|&v| self.place[v as usize] == at);
                    of(&other).zip(of(t)).is_some_and(|(x, y)| self.apart(x, y))
                });
            }
        }
        let mut lines = Vec::new();
        // Fixed order, since the sums depend on it in the last bits.
        let mut edges: Vec<_> = edges.into_iter().collect();
        edges.sort_unstable();
        for ((a, b), (net, t, mixed)) in edges {
            if self.on_sides(a as usize) & self.on_sides(b as usize) != 0 {
                lines.push((a as usize, b as usize));
            }
            if net == 0 && !mixed {
                continue;
            }
            let (pa, pb) = (self.pos[a as usize], self.pos[b as usize]);
            let side = (pb - pa).cross(self.normal[t as usize]).normalize_or_zero();
            let w = (pb - pa).length_squared() * if net != 0 { 4.0 } else { 0.5 };
            let q = Quadric::plane(side, -side.dot(pa), w);
            self.shape[a as usize].add(&q);
            self.shape[b as usize].add(&q);
        }
        self.hold_border(&lines);
    }

    /// Ridges cost what they sink, straight down.
    fn hold_up(&mut self, ridges: &[[u32; 3]]) {
        for &[a, b, _] in ridges {
            let (a, b) = (self.place[a as usize] as usize, self.place[b as usize] as usize);
            let (pa, pb) = (self.pos[a], self.pos[b]);
            // Level across the edge, so that what slides along a sloping ridge costs nothing.
            let along = (pb - pa).normalize();
            let up = (DVec3::Y - along * along.y).normalize();
            let q = Quadric::plane(up, -up.dot(pa), (pb - pa).length_squared());
            self.shape[a].add(&q);
            self.shape[b].add(&q);
        }
    }

    /// Whether two points show clearly different colours, by the bake or by the zone's own shader from near.
    fn apart(&self, a: u32, b: u32) -> bool {
        let (x, y) = (&self.values[a as usize], &self.values[b as usize]);
        a != b && [0, 1, 2, 3, 11, 12, 13].iter().any(|&k| (x[k] - y[k]).abs() > self.goal.budget)
    }

    fn look_quadric(&self, t: &[u32; 3], p: [usize; 3], w: f64) -> LookQuadric {
        let mut l = LookQuadric::ZERO;
        let (p0, e1, e2) = (
            self.pos[p[0]],
            self.pos[p[1]] - self.pos[p[0]],
            self.pos[p[2]] - self.pos[p[0]],
        );
        let (d00, d01, d11) = (e1.dot(e1), e1.dot(e2), e2.dot(e2));
        let det = d00 * d11 - d01 * d01;
        let inv = if det > 1e-6 * d00 * d11 { 1.0 / det } else { 0.0 };
        let g1 = (e1 * d11 - e2 * d01) * inv;
        let g2 = (e2 * d00 - e1 * d01) * inv;
        l.q.w = w;
        for k in 0..ATTRS {
            let v = t.map(|v| self.values[v as usize][k]);
            let g = g1 * (v[1] - v[0]) + g2 * (v[2] - v[0]);
            let d = v[0] - g.dot(p0);
            let mut q = Quadric::plane(g, d, w);
            q.w = 0.0;
            l.q.add(&q);
            l.g[k] = [g.x * w, g.y * w, g.z * w, d * w];
        }
        l
    }

    /// Open edges at `p`: (neighbour, how many more triangles run p->neighbour than back).
    fn open_edges(&self, p: usize) -> Vec<(usize, i32)> {
        let mut list: Vec<(usize, i32)> = Vec::new();
        for &t in &self.around[p] {
            let c = self.corners(t);
            for k in 0..3 {
                let (a, b) = (c[k], c[(k + 1) % 3]);
                let (o, d) = if a == p {
                    (b, 1)
                } else if b == p {
                    (a, -1)
                } else {
                    continue;
                };
                match list.iter_mut().find(|e| e.0 == o) {
                    Some(e) => e.1 += d,
                    None => list.push((o, d)),
                }
            }
        }
        list.retain(|e| e.1 != 0);
        list
    }

    /// The point at `q` that the point `a` (at `p`) should become. False if `a` only
    /// belongs to triangles that vanish.
    fn partner(&self, a: u32, p: usize, q: usize) -> Option<(u32, bool)> {
        let mut stays = false;
        let mut linked = None;
        for &t in &self.around[p] {
            let tri = self.tris[t as usize];
            if !tri.contains(&a) {
                continue;
            }
            match tri.iter().find(|&&v| self.place[v as usize] as usize == q) {
                Some(&b) => linked = linked.max(Some(b)),
                None => stays = true,
            }
        }
        if let Some(b) = linked {
            return Some((b, stays));
        }
        let va = &self.mesh.verts[a as usize];
        let near = |b: u32| {
            let d = |k: usize| (self.values[a as usize][k] - self.values[b as usize][k]).powi(2);
            (0..ATTRS).map(d).sum::<f64>()
        };
        let same = self.at[q]
            .iter()
            .copied()
            .filter(|&b| self.mesh.verts[b as usize].surface == va.surface)
            .min_by(|&x, &y| near(x).total_cmp(&near(y)).then(x.cmp(&y)));
        if !stays {
            return same.or(self.at[q].first().copied()).map(|b| (b, false));
        }
        if self.surface(a).flags & cluster_flags::HAS_UV != 0 {
            // Off a UV seam: the picture would slide.
            return None;
        }
        // Ground that slides onto a wall would take on its normal, and a wide triangle would
        // turn dark. It keeps its own look, and the place gets one more point.
        let faces = |v: u32| glam::Vec3::from(decode_normal(self.mesh.verts[v as usize].normal));
        same.map(|b| {
            let turns = !self.surface(a).is_flat() && faces(a).dot(faces(b)) < 0.5;
            (if self.goal.carry && turns { a } else { b }, true)
        })
    }

    /// How many times more a move counts at a place, squared, since what it is on is slim there: a post, a rope, a root.
    /// Its width is the second of its three sizes, so a board or a wall isn't slim, however thin.
    /// Also its width, if that's less than `SLIM` errors, and whether it's slim at all.
    fn strictness(&self, p: usize) -> (f64, f64, bool) {
        let wide = SLIM * self.goal.budget;
        // A ring of which one sees half is as wide as it is high: then look at less of it.
        let mut width = f64::MAX;
        for part in if self.goal.near { &[1.0, 0.5, 0.25][..] } else { &[1.0] } {
            width = self.width(p, part * wide).1;
            if width < part * wide {
                break;
            }
            width = f64::MAX;
        }
        // What bends looks wider the further one looks.
        for _ in 0..3 {
            if width >= wide {
                return (1.0, f64::MAX, false);
            }
            width = width.min(self.width(p, width).1);
        }
        // `width` looks a quarter further than it's told.
        let (long, across) = self.width(p, LONG / 1.25 * width);
        if !self.goal.near && (long < LONG * width || across > 1.6 * width) {
            return (1.0, width, false);
        }
        ((wide / width.max(1e-3 * wide)).powi(2), width, true)
    }
    /// Whether a place is on a board thinner than an error. Its back could fold onto its front, and nothing would be far
    /// from where it was, but from behind one would look through it.
    fn board(&self, p: usize) -> bool {
        let mut near = self.neighbours(p);
        near.push(p);
        let mut tris: Vec<u32> = near.iter().flat_map(|&k| self.around[k].iter().copied()).collect();
        tris.sort_unstable();
        tris.dedup();
        let (mut most, mut way) = (0.0, DVec3::ZERO);
        let normals: Vec<DVec3> = tris.iter().map(|&t| cross(&self.pos, self.corners(t))).collect();
        for n in &normals {
            if n.length_squared() > most {
                (most, way) = (n.length_squared(), n.normalize());
            }
        }
        // Only what lies along it: a roof has a board on either side of its ridge.
        let (mut front, mut back, mut deep) = (0.0, 0.0, (f64::MAX, f64::MIN));
        for (n, &t) in normals.iter().zip(&tris) {
            let d = n.dot(way);
            if d.abs() < 0.9 * n.length() || d == 0.0 {
                continue;
            }
            *if d > 0.0 { &mut front } else { &mut back } += d.abs();
            for k in self.corners(t) {
                let at = self.pos[k].dot(way);
                deep = (deep.0.min(at), deep.1.max(at));
            }
        }
        back >= NARROW * front && deep.1 - deep.0 < self.goal.budget
    }
    /// What is too slim to be made out stays all the same if it's all there is of a thing longer than an error, if it holds
    /// two parts together that are seen, as the pole does a lamp, or if it goes on in another group. Not what is slimmer than
    /// half of what can't be made out: a zone has thousands of fence posts, and from afar each would take its six triangles.
    fn hold_together(&mut self) {
        let edges = |t: u32| {
            let c = self.corners(t);
            [[c[0], c[1]], [c[1], c[2]], [c[2], c[0]]]
        };
        let root = self.parted();
        // By faint part: the one part beside it, whether there are more, and its box.
        let mut parts: FxHashMap<u32, (u32, bool, DVec3, DVec3)> = FxHashMap::default();
        for p in (0..self.at.len()).filter(|&p| self.faint[p]) {
            let e = parts.entry(root[p]).or_insert((u32::MAX, false, DVec3::INFINITY, DVec3::NEG_INFINITY));
            e.1 |= self.locked[p];
            (e.2, e.3) = (e.2.min(self.pos[p]), e.3.max(self.pos[p]));
        }
        for [a, b] in (0..self.tris.len() as u32).flat_map(edges) {
            for (a, b) in [(a, b), (b, a)] {
                if self.faint[a] && !self.faint[b] {
                    let e = parts.get_mut(&root[a]).expect("a faint part");
                    e.1 |= e.0 != u32::MAX && e.0 != root[b];
                    e.0 = root[b];
                }
            }
        }
        let budget = self.goal.budget;
        for p in 0..self.at.len() {
            if self.faint[p] {
                let &(beside, holds, lo, hi) = &parts[&root[p]];
                self.faint[p] = !holds && (beside != u32::MAX || (hi - lo).length() < budget) || self.dust[p];
            }
        }
    }
    /// What hangs together of the faint, and of the rest: for each place the number of its part.
    fn parted(&self) -> Vec<u32> {
        fn find(root: &mut [u32], mut i: u32) -> u32 {
            while root[i as usize] != i {
                root[i as usize] = root[root[i as usize] as usize];
                i = root[i as usize];
            }
            i
        }
        let mut root: Vec<u32> = (0..self.at.len() as u32).collect();
        let edges = |t: u32| {
            let c = self.corners(t);
            [[c[0], c[1]], [c[1], c[2]], [c[2], c[0]]]
        };
        for [a, b] in (0..self.tris.len() as u32).flat_map(edges) {
            if self.faint[a] == self.faint[b] {
                let (a, b) = (find(&mut root, a as u32), find(&mut root, b as u32));
                root[a.max(b) as usize] = a.min(b);
            }
        }
        (0..root.len() as u32).map(|p| find(&mut root, p)).collect()
    }
    /// The faint places of posts that carry something large, which has nothing else under it: it lies higher than half their height
    /// with all of itself. They need not be joined, since a post is mostly a box that ends in the roof. What stands on a wall
    /// or on the land isn't carried, and neither is a rail by its fence posts, for that is faint itself.
    fn carriers(&self) -> Vec<usize> {
        let (root, budget) = (self.parted(), self.goal.budget);
        let mut parts: FxHashMap<u32, (DVec3, DVec3)> = FxHashMap::default();
        for p in (0..self.at.len()).filter(|&p| !self.around[p].is_empty()) {
            let e = parts.entry(root[p]).or_insert((DVec3::INFINITY, DVec3::NEG_INFINITY));
            *e = (e.0.min(self.pos[p]), e.1.max(self.pos[p]));
        }
        let large = |(lo, hi): (DVec3, DVec3)| (hi - lo).x.min((hi - lo).z) >= CARRIED * budget;
        let roofs: Vec<([DVec3; 3], u32)> = (0..self.tris.len() as u32)
            .map(|t| self.corners(t))
            .filter(|c| c.iter().all(|&p| !self.faint[p]) && large(parts[&root[c[0]]]))
            .map(|c| (c.map(|p| self.pos[p]), root[c[0]]))
            .collect();
        // Whether a face goes over or under this spot, no further than an error from it.
        let meets = |[a, b, c]: &[DVec3; 3], at: DVec3| {
            let side = |p: DVec3, q: DVec3| (q.x - p.x) * (at.z - p.z) - (q.z - p.z) * (at.x - p.x);
            let (u, v, w) = (side(*b, *c), side(*c, *a), side(*a, *b));
            let all = u + v + w;
            let inside = u.min(v).min(w) >= 0.0 || u.max(v).max(w) <= 0.0;
            inside && all != 0.0 && ((a.y * u + b.y * v + c.y * w) / all - at.y).abs() <= budget
        };
        let posts: FxHashSet<u32> = (0..self.at.len()).filter(|&p| self.faint[p] && !self.around[p].is_empty()).map(|p| root[p]).collect();
        let posts: Vec<u32> = posts.into_iter().collect();
        let carry = posts.into_par_iter().filter(|r| {
            let (lo, hi) = parts[r];
            let size = hi - lo;
            let top = ((lo + hi) / 2.0).with_y(hi.y);
            size.y >= UPRIGHT * size.x.max(size.z) && roofs.iter().any(|(face, of)| parts[of].0.y > (lo.y + hi.y) / 2.0 && meets(face, top))
        });
        let carry: FxHashSet<u32> = carry.collect();
        (0..self.at.len()).filter(|&p| self.faint[p] && carry.contains(&root[p])).collect()
    }
    /// The faint places where what lies side by side, no more than a sixth of `limit` apart or so, is wide enough all
    /// together. Each board of a walkway is slimmer than that, and one after the other would go until none is left.
    fn together(&self, limit: f64) -> Vec<usize> {
        // What all that is faint fills, in cubes of a sixth of `limit`. A post on the ground is none the wider for the ground.
        let side = limit / 6.0;
        let cube = |p: DVec3| (p / side).floor().as_i64vec3();
        let mut full: FxHashSet<glam::I64Vec3> = FxHashSet::default();
        for t in (0..self.tris.len() as u32).filter(|&t| self.corners(t).iter().all(|&p| self.faint[p])) {
            let [a, b, c] = self.corners(t).map(|p| self.pos[p]);
            let longest = (b - a).length().max((c - b).length()).max((a - c).length());
            let n = (longest / (0.7 * side)).ceil().clamp(1.0, 4096.0) as i64;
            for i in 0..=n {
                for k in 0..=n - i {
                    full.insert(cube(a + (b - a) * (i as f64 / n as f64) + (c - a) * (k as f64 / n as f64)));
                }
            }
        }
        // As far as `width` looks.
        let reach = 1.25 * limit;
        let wide = |p: usize| {
            let at = self.pos[p];
            let first = cube(at);
            let (mut seen, mut next) = (FxHashSet::from_iter([first]), vec![first]);
            let mut list = Vec::new();
            while let Some(c) = next.pop() {
                list.push((c.as_dvec3() + 0.5) * side);
                for (x, y, z) in (-2..=2).flat_map(|x| (-2..=2).flat_map(move |y| (-2..=2).map(move |z| (x, y, z)))) {
                    let k = c + glam::I64Vec3::new(x, y, z);
                    if ((k.as_dvec3() + 0.5) * side).distance(at) <= reach && full.contains(&k) && seen.insert(k) {
                        next.push(k);
                    }
                }
            }
            let (long, across, along) = crate::levels::sizes(&list);
            if across < TOGETHER * limit {
                return false;
            }
            // Bars that cross are as wide, but one looks through them: from the side that shows most, half has to be filled.
            let middle = list.iter().sum::<DVec3>() / list.len() as f64;
            let off = list.iter().map(|&q| (q - middle) - along * (q - middle).dot(along)).fold(DVec3::ZERO, |a, v| if v.length_squared() > a.length_squared() { v } else { a });
            let beside = off.normalize_or_zero();
            let shown: FxHashSet<[i64; 2]> = list.iter().map(|&q| [along, beside].map(|w| ((q - middle).dot(w) / side).round() as i64)).collect();
            shown.len() as f64 * side * side >= 0.5 * (long + side) * (across + side)
        };
        (0..self.at.len()).into_par_iter().filter(|&p| self.faint[p] && wide(p)).collect()
    }
    /// The points of loose pieces that are no larger than this from end to end, whichever way, and may move.
    fn loose(&self, size: f64) -> Vec<bool> {
        let mut out = vec![false; self.at.len()];
        let mut seen = vec![false; self.at.len()];
        for p in 0..self.at.len() {
            if std::mem::replace(&mut seen[p], true) || self.around[p].is_empty() {
                continue;
            }
            let (mut list, mut next) = (vec![p], 0);
            while next < list.len() {
                for k in self.neighbours(list[next]) {
                    if !std::mem::replace(&mut seen[k], true) {
                        list.push(k);
                    }
                }
                next += 1;
            }
            let (lo, hi) = list.iter().fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), &k| (a.min(self.pos[k]), b.max(self.pos[k])));
            if (hi - lo).max_element() <= size && !list.iter().any(|&k| self.locked[k] || self.sides[k] != 0) {
                list.iter().for_each(|&k| out[k] = true);
            }
        }
        out
    }
    /// How long the piece of each point is, whichever way it is longest, and the first point of the piece.
    fn lengths(&self) -> Vec<(f64, usize)> {
        let mut out = vec![(0.0, 0); self.at.len()];
        let mut seen = vec![false; self.at.len()];
        for p in 0..self.at.len() {
            if std::mem::replace(&mut seen[p], true) || self.around[p].is_empty() {
                continue;
            }
            let (mut list, mut next) = (vec![p], 0);
            while next < list.len() {
                for k in self.neighbours(list[next]) {
                    if !std::mem::replace(&mut seen[k], true) {
                        list.push(k);
                    }
                }
                next += 1;
            }
            let (lo, hi) = list.iter().fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), &k| (a.min(self.pos[k]), b.max(self.pos[k])));
            list.iter().for_each(|&k| out[k] = ((hi - lo).max_element(), p));
        }
        out
    }
    /// How wide what is around a place is, as far as `wide` lets one see: from there on it's no matter.
    /// How long, too.
    fn width(&self, p: usize, wide: f64) -> (f64, f64) {
        let at = self.pos[p];
        let reach = 1.25 * wide;
        let (mut seen, mut next, mut near) = (FxHashSet::from_iter([p]), std::collections::VecDeque::from([p]), vec![at]);
        let mut look = 8;
        let mut width = (0.0, 0.0);
        while let Some(o) = next.pop_front() {
            for k in self.neighbours(o) {
                let (from, to) = (self.pos[o], self.pos[k]);
                if to.distance(at) <= reach {
                    if seen.insert(k) {
                        next.push_back(k);
                        near.push(to);
                    }
                } else {
                    // As far along the edge as is still near.
                    let (d, f) = (to - from, from - at);
                    let (a, b, c) = (d.length_squared(), f.dot(d), f.length_squared() - reach * reach);
                    near.push(from + d * (((b * b - a * c).max(0.0).sqrt() - b) / a).clamp(0.0, 1.0));
                }
            }
            if near.len() >= look || next.is_empty() {
                look = near.len() * 2;
                let s = crate::levels::sizes(&near);
                width = (s.0, s.1);
                if width.1 >= wide {
                    break;
                }
            }
        }
        width
    }

    /// Cost of moving everything at `p` onto `q`, squared: shape, look.
    fn cost(&self, p: usize, q: usize) -> Option<(f64, f64)> {
        let to = self.pos[q];
        let s = &self.shape[p];
        let mut shape = if s.w > 0.0 { (s.at(to) / s.w).max(0.0) } else { 0.0 };
        if self.goal.parts {
            shape *= self.strict[p].max(self.strict[q]);
        }
        let (mut look, mut weight) = (0.0, 0.0);
        for &a in &self.at[p] {
            let (b, stays) = self.partner(a, p, q)?;
            if stays || self.look[a as usize].q.w > 0.0 {
                let l = &self.look[a as usize];
                if stays {
                    look += l.at(to, &self.values[b as usize]);
                    weight += l.q.w;
                }
            }
        }
        Some((shape, if weight > 0.0 { look / weight } else { 0.0 }))
    }

    fn push(&self, heap: &mut BinaryHeap<Candidate>, p: usize, q: usize) {
        if self.locked[p] || self.around[p].is_empty() || self.sides[p] & !self.sides[q] != 0 {
            return;
        }
        if self.beside[p] & !self.beside[q] != 0 || self.foot[p] && !self.foot[q] {
            return;
        }
        let Some((shape, look)) = self.cost(p, q) else {
            return;
        };
        // Colour that changes within a few times the error can't be made out: only its mean
        // counts, and that is kept. So looks start to matter as the steps get longer. A
        // picture that slides over its surface is a real error at any length.
        let seen = if self.has_uv[p] {
            1.0
        } else {
            (self.pos[p].distance(self.pos[q]) / (3.0 * self.goal.budget)).min(1.0) * self.fade
        };
        let cost = shape + look * seen * seen;
        let budget2 = self.goal.budget * self.goal.budget;
        if self.goal.target.is_none() && cost > budget2 {
            return;
        }
        // Among equals, short edges first: that keeps triangles well shaped.
        let len = self.pos[p].distance(self.pos[q]);
        let key = cost + budget2 * 0.02 * len / (len + self.goal.budget * 64.0);
        heap.push(Candidate {
            key,
            from: p as u32,
            to: q as u32,
            stamp: (self.stamp[p], self.stamp[q]),
        });
    }

    fn neighbours(&self, p: usize) -> Vec<usize> {
        let mut n: Vec<usize> =
            self.around[p].iter().flat_map(|&t| self.corners(t)).filter(|&q| q != p).collect();
        n.sort_unstable();
        n.dedup();
        n
    }

    /// Whether moving `p` onto `q` keeps the surface facing the right way and its open
    /// border in place.
    fn allowed(&self, p: usize, q: usize, careful: bool) -> bool {
        if self.foot[p] && !self.open_edges(p).iter().any(|e| e.0 == q) {
            return false;
        }
        if !careful {
            return true;
        }
        let open = self.open_edges(p);
        if !open.is_empty() && (open.len() != 2 || !open.iter().any(|e| e.0 == q)) {
            return false;
        }
        self.turns_none(p, q) && self.keeps(p, q)
    }
    /// Whether what is around `p` and `q` can still be seen from every side after `p` has become `q`. Without this a
    /// post thinner than the error folds into a line in its middle, and only its ends stay.
    fn keeps(&self, p: usize, q: usize) -> bool {
        if !self.goal.parts || self.faint[p] || !self.slim[p] && !self.slim[q] {
            return true;
        }
        let mut list = self.neighbours(p);
        list.extend(self.neighbours(q));
        list.extend([p, q]);
        list.sort_unstable();
        list.dedup();
        let (mut first, mut now) = ([0.0; SIDES + 6], [0.0; SIDES + 6]);
        for &k in &list {
            add(&mut first, &self.first[k], 1.0);
            add(&mut now, &self.now[k], 1.0);
        }
        let mut after = now;
        for &t in &self.around[p] {
            let c = self.corners(t);
            add(&mut after, &seen_of(cross(&self.pos, c)), -1.0);
            if !c.contains(&q) {
                add(&mut after, &seen_of(cross(&self.pos, c.map(|k| if k == p { q } else { k }))), 1.0);
            }
        }
        let most = first.iter().fold(0.0, |a: f64, b| a.max(*b));
        let (left, narrow) = if self.goal.near {
            // The steps of a stair are a fifth as high as they are deep, and without them one looks through it. From half a
            // pixel on, since at a whole one the stones along a house's wall lost their edge at 35 m.
            let pixel = 0.6 * self.goal.budget * (most / 2.0).sqrt();
            let along = first[3].min(first[4]).min(first[7]).min(first[8]);
            let left = if first[1] >= SLOPE * most && along <= EDGE * most {
                ROOF
            } else if first[1] >= most {
                FLAT
            } else {
                LEFT
            };
            (left, pixel.min(NARROW * most))
        } else {
            (LEFT, NARROW * most)
        };
        if self.goal.strip > 0.0 {
            // Wider than `SLIM` errors is wide enough to be counted as just that.
            let wide = self.wide[p].min(self.wide[q]).min(SLIM * self.goal.budget);
            let (face, edge) = thin_side(&first);
            if wide * edge > self.goal.strip / 1.7 * self.goal.budget * face {
                let after = thin_side(&after).1;
                if after < STRIP * edge && after < thin_side(&now).1 {
                    return false;
                }
            }
        }
        (0..SIDES).all(|i| first[i] < narrow || after[i] >= left * first[i] || after[i] >= now[i])
    }
    /// Whether every triangle that would move keeps the way it faces.
    fn turns_none(&self, p: usize, q: usize) -> bool {
        for &t in &self.around[p] {
            let c = self.corners(t);
            if c.contains(&q) {
                continue;
            }
            let after = c.map(|k| self.pos[if k == p { q } else { k }]);
            let n = (after[1] - after[0]).cross(after[2] - after[0]);
            let long = after[0]
                .distance_squared(after[1])
                .max(after[1].distance_squared(after[2]))
                .max(after[2].distance_squared(after[0]));
            let l = n.length();
            // What is thinner than half the error before and after has no visible side to
            // turn over: a far branch may fold flat.
            let b = c.map(|k| self.pos[k]);
            let was_long = b[0]
                .distance_squared(b[1])
                .max(b[1].distance_squared(b[2]))
                .max(b[2].distance_squared(b[0]));
            let was = (b[1] - b[0]).cross(b[2] - b[0]).length();
            let thin = 0.5 * self.goal.budget;
            if l <= thin * long.sqrt() && was <= thin * was_long.sqrt() {
                continue;
            }
            if n.dot(self.normal[t as usize]) < 0.2 * l || l < 1e-9 {
                return false;
            }
            if l < 0.02 * long {
                // A sliver, unless it was one already.
                if l / long < 0.8 * was / was_long.max(1e-9) {
                    return false;
                }
            }
        }
        true
    }

    /// Whether a shared place would lose its last triangle.
    fn lets_go(&self, p: usize, q: usize) -> bool {
        let dies = |t: &u32| self.corners(*t).contains(&q);
        self.around[p].iter().filter(|t| dies(t)).any(|&t| {
            self.corners(t).into_iter().any(|k| {
                self.shared[k]
                    && self.around[k].iter().all(|&o| {
                        let c = self.corners(o);
                        c.contains(&p) && c.contains(&q)
                    })
                    // What p brings along keeps q in use.
                    && !(k == q && self.around[p].iter().any(|o| !dies(o)))
            })
        })
    }
    /// Whether a place on a rim would leave it: it may only go to the next one along the open edge.
    fn leaves_rim(&self, p: usize, q: usize) -> bool {
        self.rim[p] && {
            let open = self.open_edges(p);
            !open.is_empty() && !open.iter().any(|e| e.0 == q)
        }
    }
    fn collapse(&mut self, p: usize, q: usize) -> bool {
        if self.leaves_rim(p, q) || self.lets_go(p, q) || self.opens_border(p, q) || self.cuts_corner(p, q) {
            return false;
        }
        let mut moves = Vec::with_capacity(self.at[p].len());
        for &a in &self.at[p] {
            match self.partner(a, p, q) {
                Some((b, _)) => moves.push((a, b)),
                None => return false,
            }
        }
        if self.goal.parts {
            let first = std::mem::replace(&mut self.first[p], [0.0; SIDES + 6]);
            add(&mut self.first[q], &first, 1.0);
            self.strict[q] = self.strict[q].max(self.strict[p]);
            for t in self.around[p].clone() {
                let c = self.corners(t);
                let s = seen_of(cross(&self.pos, c));
                c.iter().for_each(|&k| add(&mut self.now[k], &s, -1.0 / 3.0));
                if !c.contains(&q) {
                    let c = c.map(|k| if k == p { q } else { k });
                    let s = seen_of(cross(&self.pos, c));
                    c.iter().for_each(|&k| add(&mut self.now[k], &s, 1.0 / 3.0));
                }
            }
        }
        for t in std::mem::take(&mut self.around[p]) {
            let c = self.corners(t);
            if c.contains(&q) {
                self.alive[t as usize] = false;
                self.left -= 1;
                for k in c {
                    self.around[k].retain(|&o| o != t);
                }
                continue;
            }
            for v in &mut self.tris[t as usize] {
                if let Some(m) = moves.iter().find(|m| m.0 == *v) {
                    *v = m.1;
                }
            }
            self.around[q].push(t);
        }
        for (a, b) in moves {
            if a == b {
                self.place[a as usize] = q as u32;
                self.at[q].push(a);
                continue;
            }
            self.to[a as usize] = b;
            let l = self.look[a as usize];
            self.look[b as usize].add(&l);
        }
        let s = self.shape[p];
        self.shape[q].add(&s);
        self.stamp[p] += 1;
        self.stamp[q] += 1;
        self.points_left -= 1;
        if self.goal.whole {
            self.drop_twins(q);
        }
        true
    }

    /// Of triangles around a place that lie on one another, corner on corner, facing the same way and of the same surface, the
    /// first stays. A front and a back stay both, or one would see through from one side. The far record has room for a
    /// certain number of them, and where many small ones along a line fold up they would take it all.
    fn drop_twins(&mut self, q: usize) {
        let mut list: Vec<([usize; 3], u32, u32)> = self.around[q].iter().map(|&t| {
            let [a, b, c] = self.corners(t);
            // Round from this place on, so that equal ones look equal.
            let surface = self.mesh.verts[self.tris[t as usize][0] as usize].surface;
            (if a == q { [a, b, c] } else if b == q { [b, c, a] } else { [c, a, b] }, surface, t)
        }).collect();
        list.sort_unstable();
        for w in list.windows(2).filter(|w| (w[0].0, w[0].1) == (w[1].0, w[1].1)) {
            let (c, _, t) = w[1];
            self.alive[t as usize] = false;
            self.left -= 1;
            for k in c {
                self.around[k].retain(|&o| o != t);
            }
        }
    }

    fn reached_target(&self) -> bool {
        match self.goal.target {
            // `points_left` counts places; a place can hold several points.
            Some((points, tris)) => self.left <= tris && self.live_points() <= points,
            None => false,
        }
    }
    fn live_points(&self) -> usize {
        let mut v: Vec<u32> = self
            .tris
            .iter()
            .zip(&self.alive)
            .filter(|t| *t.1)
            .flat_map(|t| *t.0)
            .collect();
        v.sort_unstable();
        v.dedup();
        v.len()
    }

    fn run(&mut self, careful: bool) {
        loop {
            let before = self.left;
            let mut heap = BinaryHeap::new();
            for p in 0..self.at.len() {
                for q in self.neighbours(p) {
                    self.push(&mut heap, p, q);
                }
            }
            while let Some(c) = heap.pop() {
                if self.left <= self.goal.enough {
                    return;
                }
                if let Some((points, tris)) = self.goal.target
                    && self.left <= tris
                    && (self.points_left <= points / 2 || self.reached_target())
                    && self.reached_target()
                {
                    return;
                }
                let (p, q) = (c.from as usize, c.to as usize);
                if c.stamp != (self.stamp[p], self.stamp[q]) || !self.allowed(p, q, careful) {
                    continue;
                }
                if self.collapse(p, q) {
                    for r in self.neighbours(q) {
                        self.push(&mut heap, r, q);
                        self.push(&mut heap, q, r);
                    }
                }
            }
            // Places that were blocked may be free now.
            if self.left == before || (before - self.left) * 50 < before {
                break;
            }
        }
    }

    /// Slides points onto close ones that no edge leads to, then along edges again.
    fn join(&mut self) {
        let reach = self.goal.reach;
        if reach <= 0.0 {
            return;
        }
        let cell = |p: DVec3| (p / reach).floor().as_i64vec3().to_array();
        for _ in 0..8 {
            let before = self.left;
            let live: Vec<usize> = (0..self.at.len()).filter(|&p| !self.around[p].is_empty()).collect();
            let mut near: FxHashMap<[i64; 3], Vec<usize>> = FxHashMap::default();
            for &p in &live {
                near.entry(cell(self.pos[p])).or_default().push(p);
            }
            let mut heap = BinaryHeap::new();
            for &p in live.iter().filter(|&&p| !self.locked[p]) {
                let [x, y, z] = cell(self.pos[p]);
                let linked = self.neighbours(p);
                let mut found: Vec<(f64, usize)> = Vec::new();
                for (dx, dy, dz) in (0..27).map(|i| (i % 3 - 1, i / 3 % 3 - 1, i / 9 - 1)) {
                    for &q in near.get(&[x + dx, y + dy, z + dz]).into_iter().flatten() {
                        let d = self.pos[p].distance(self.pos[q]);
                        if q != p && d <= reach && !linked.contains(&q) {
                            found.push((d, q));
                        }
                    }
                }
                found.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
                for &(_, q) in found.iter().take(4) {
                    self.push(&mut heap, p, q);
                }
            }
            let points = self.points_left;
            while let Some(c) = heap.pop() {
                let (p, q) = (c.from as usize, c.to as usize);
                if c.stamp == (self.stamp[p], self.stamp[q]) && self.turns_none(p, q) && self.keeps(p, q) {
                    self.collapse(p, q);
                }
            }
            if self.points_left == points {
                break;
            }
            self.run(true);
            self.vanish();
            if (before - self.left) * 50 < before {
                break;
            }
        }
    }

    /// Shrinks whole pieces to a point where that moves nothing further than half the
    /// budget. Sliding along edges alone can't: the last four faces of a closed piece
    /// would have to turn over.
    fn vanish(&mut self) {
        let mut root: Vec<usize> = (0..self.at.len()).collect();
        fn find(root: &mut [usize], mut i: usize) -> usize {
            while root[i] != i {
                root[i] = root[root[i]];
                i = root[i];
            }
            i
        }
        for t in 0..self.tris.len() {
            if self.alive[t] {
                let c = self.corners(t as u32);
                for k in 1..3 {
                    let (a, b) = (find(&mut root, c[0]), find(&mut root, c[k]));
                    root[a.max(b)] = a.min(b);
                }
            }
        }
        let mut pieces: FxHashMap<usize, Vec<usize>> = FxHashMap::default();
        for (p, around) in self.around.iter().enumerate() {
            if !around.is_empty() {
                pieces.entry(find(&mut root, p)).or_default().push(p);
            }
        }
        let mut pieces: Vec<_> = pieces.into_values().collect();
        pieces.sort_unstable();
        let mut gone: Vec<(Vec<usize>, usize, f64)> = Vec::new();
        let mut stays: Vec<usize> = Vec::new();
        for list in pieces {
            if list.iter().any(|&p| self.locked[p] || self.sides[p] != 0) {
                stays.extend(list);
                continue;
            }
            let middle = list.iter().map(|&p| self.pos[p]).sum::<DVec3>() / list.len() as f64;
            let Some(&c) = list.iter().min_by(|&&a, &&b| {
                let d = |p: usize| self.pos[p].distance_squared(middle);
                d(a).total_cmp(&d(b)).then(a.cmp(&b))
            }) else {
                continue;
            };
            let reach = list.iter().map(|&p| self.pos[p].distance(self.pos[c])).fold(0.0, f64::max);
            if reach > self.goal.budget * 0.5 && !self.beads.get(c).is_some_and(|b| *b) {
                stays.extend(list);
            } else {
                gone.push((list, c, reach));
            }
        }
        // With a number of triangles to keep, the smallest go first, and only down to that.
        let floor = self.goal.target.map_or(0, |t| t.1).max(self.goal.enough);
        if floor > 0 {
            gone.sort_by(|a, b| a.2.total_cmp(&b.2).then(a.1.cmp(&b.1)));
        }
        for (list, own, reach) in gone {
            if floor > 0 && self.left <= floor {
                break;
            }
            // Onto what stays close by, which then takes on its colour. Else to its middle.
            let near = stays
                .iter()
                .map(|&p| (self.pos[p].distance(self.pos[own]), p))
                .filter(|n| n.0 + reach <= self.goal.budget * 0.95)
                .min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
            let c = near.map_or(own, |n| n.1);
            for &p in &list {
                for t in std::mem::take(&mut self.around[p]) {
                    if std::mem::take(&mut self.alive[t as usize]) {
                        self.left -= 1;
                        self.whole[t as usize] = true;
                    }
                }
                self.stamp[p] += 1;
                if p == c {
                    continue;
                }
                self.points_left -= 1;
                for a in self.at[p].clone() {
                    let surface = self.mesh.verts[a as usize].surface;
                    let same = |b: &&u32| self.mesh.verts[**b as usize].surface == surface;
                    self.to[a as usize] = *self.at[c].iter().find(same).unwrap_or(&self.at[c][0]);
                }
            }
        }
    }

    /// Triangles that are gone while something of their piece is left. A piece is what hung together at first.
    fn lost(&self) -> Vec<bool> {
        // With a number of triangles to reach there is no limit to hold.
        if !self.goal.parts || self.goal.target.is_some() {
            return vec![false; self.alive.len()];
        }
        let mut root: Vec<u32> = (0..self.at.len() as u32).collect();
        fn find(root: &mut [u32], mut i: u32) -> u32 {
            while root[i as usize] != i {
                root[i as usize] = root[root[i as usize] as usize];
                i = root[i as usize];
            }
            i
        }
        // Places of the input, not where its points have gone.
        let mut ids: FxHashMap<u64, u32> = FxHashMap::default();
        let mut start = Vec::with_capacity(self.mesh.verts.len());
        for v in &self.mesh.verts {
            let n = ids.len() as u32;
            start.push(*ids.entry(pos_key(v.pos)).or_insert(n));
        }
        for t in &self.mesh.tris {
            let c = t.map(|v| start[v as usize]);
            for k in 1..3 {
                let (a, b) = (find(&mut root, c[0]), find(&mut root, c[k]));
                root[a.max(b) as usize] = a.min(b);
            }
        }
        let piece: Vec<u32> = self.mesh.tris.iter().map(|t| find(&mut root, start[t[0] as usize])).collect();
        let mut stays = vec![false; self.at.len()];
        piece.iter().zip(&self.alive).filter(|p| *p.1).for_each(|p| stays[*p.0 as usize] = true);
        // A line stands for what is too slim to be made out.
        let faint = |t: usize| self.mesh.tris[t].iter().all(|&v| self.faint[self.place[v as usize] as usize]);
        (0..self.alive.len()).map(|t| !self.alive[t] && (stays[piece[t] as usize] || !self.whole[t]) && !faint(t)).collect()
    }

    fn finish(&self) -> Simplified {
        let mut to = self.to.clone();
        for v in &mut to {
            while self.to[*v as usize] != *v {
                *v = self.to[*v as usize];
            }
        }
        let first = |&p: &u32| self.mesh.verts[self.at[p as usize][0] as usize].pos;
        Simplified {
            pos: self.place.iter().map(first).collect(),
            to,
            tris: self.tris.iter().zip(&self.alive).filter(|t| *t.1).map(|t| *t.0).collect(),
            error: 0.0,
            let_go: self.let_go(),
            lost: self.lost(),
        }
    }
    fn let_go(&self) -> f64 {
        if self.goal.tells {
            let drawn: Vec<[glam::Vec3; 3]> = (0..self.alive.len() as u32).filter(|&t| self.alive[t as usize]).map(|t| self.corners(t).map(|p| self.pos[p].as_vec3())).collect();
            let (tree, budget) = (Bvh::new(&drawn), self.goal.budget as f32);
            let first = |p: usize| grid_vec(self.mesh.verts[self.at[p][0] as usize].pos).as_vec3();
            return (0..self.at.len()).filter(|&p| tree.near_enough(first(p), budget, budget).is_none()).map(|p| self.wide[p]).fold(0.0, f64::max);
        }
        if !self.goal.parts || self.goal.target.is_some() {
            return 0.0;
        }
        let gone = (0..self.alive.len()).filter(|&t| !self.alive[t]).map(|t| self.mesh.tris[t].map(|v| self.place[v as usize] as usize));
        gone.filter(|c| c.iter().all(|&p| self.faint[p])).flatten().map(|p| self.wide[p]).fold(0.0, f64::max)
    }
}

/// The fewest of these edges, which hang together, that lead from the first place along a side
/// to the last.
fn way_along(edges: &[(usize, usize)], along: &dyn Fn(usize) -> u32) -> Vec<(usize, usize)> {
    let mut next: std::collections::BTreeMap<usize, Vec<usize>> = Default::default();
    for &(a, b) in edges {
        next.entry(a).or_default().push(b);
        next.entry(b).or_default().push(a);
    }
    let ends = |a: &&usize, b: &&usize| along(**a).cmp(&along(**b)).then(b.cmp(a));
    let (Some(&first), Some(&last)) = (next.keys().min_by(ends), next.keys().max_by(ends)) else {
        return vec![];
    };
    let mut from: FxHashMap<usize, usize> = [(first, first)].into_iter().collect();
    let mut queue = std::collections::VecDeque::from([first]);
    while let Some(p) = queue.pop_front().filter(|&p| p != last) {
        for &q in &next[&p] {
            from.entry(q).or_insert_with(|| {
                queue.push_back(q);
                p
            });
        }
    }
    let mut way = Vec::new();
    let mut at = last;
    while at != first {
        way.push((from[&at], at));
        at = from[&at];
    }
    way
}

/// The same, but the way that stays highest: each edge costs its length along the side, times how far it
/// is below the top. Going up or down costs next to nothing.
fn high_way(
    edges: &[(usize, usize)],
    along: &dyn Fn(usize) -> u32,
    height: &dyn Fn(usize) -> u32,
) -> Vec<(usize, usize)> {
    let mut next: std::collections::BTreeMap<usize, Vec<usize>> = Default::default();
    for &(a, b) in edges {
        next.entry(a).or_default().push(b);
        next.entry(b).or_default().push(a);
    }
    let ends = |a: &&usize, b: &&usize| along(**a).cmp(&along(**b)).then(b.cmp(a));
    let (Some(&first), Some(&last)) = (next.keys().min_by(ends), next.keys().max_by(ends)) else {
        return vec![];
    };
    let top = next.keys().map(|&p| height(p)).max().unwrap_or(0) as u64;
    let mut best: FxHashMap<usize, (u64, usize)> = [(first, (0, first))].into_iter().collect();
    let mut queue = std::collections::BTreeSet::from([(0u64, first)]);
    while let Some((cost, p)) = queue.pop_first().filter(|q| q.1 != last) {
        for &q in &next[&p] {
            let below = 2 * top - height(p) as u64 - height(q) as u64;
            let new = cost + along(p).abs_diff(along(q)) as u64 * (below + 1) + 1;
            let old = best.get(&q).copied();
            if old.is_none_or(|o| new < o.0) {
                queue.remove(&(old.map_or(0, |o| o.0), q));
                queue.insert((new, q));
                best.insert(q, (new, p));
            }
        }
    }
    let mut way = Vec::new();
    let mut at = last;
    while at != first {
        way.push((best[&at].1, at));
        at = best[&at].1;
    }
    way
}

fn add(to: &mut Seen, s: &Seen, times: f64) {
    to.iter_mut().zip(s).for_each(|(a, b)| *a += b * times);
}

fn cross(pos: &[DVec3], t: [usize; 3]) -> DVec3 {
    (pos[t[1]] - pos[t[0]]).cross(pos[t[2]] - pos[t[0]])
}

/// Colour, light, how much it is ground, and how much of each look that keeps its picture.
pub type Gathered = ([u8; 4], [u8; 2], i32, [u8; 2]);

/// Mean stored colour, light and ground of the points that end at each point, weighted by the
/// area around them. This is what keeps a far view from picking one odd colour or one shadow
/// out of many.
pub fn gathered_looks(mesh: &Mesh, to: &[u32]) -> Vec<Option<Gathered>> {
    let mut sums = vec![[0f64; 10]; mesh.verts.len()];
    for t in &mesh.tris {
        let p = t.map(|v| grid_vec(mesh.verts[v as usize].pos));
        let area = (p[1] - p[0]).cross(p[2] - p[0]).length();
        for &v in t {
            let s = &mut sums[to[v as usize] as usize];
            for (s, c) in s.iter_mut().zip(mesh.verts[v as usize].color) {
                *s += area * (c as f64) * (c as f64);
            }
            s[4] += area;
            for (s, l) in s[5..7].iter_mut().zip(mesh.verts[v as usize].light) {
                *s += area * l as f64;
            }
            s[7] += area * mesh.verts[v as usize].uv[0] as f64;
            for (s, l) in s[8..].iter_mut().zip(format::far::split(mesh.verts[v as usize].uv[1])) {
                *s += area * l as f64;
            }
        }
    }
    sums.iter()
        .map(|s| {
            let color = |i: usize| (s[i] / s[4]).sqrt().round() as u8;
            let light = |i: usize| (s[i] / s[4]).round() as u8;
            (s[4] > 0.0).then(|| ([0, 1, 2, 3].map(color), [5, 6].map(light), (s[7] / s[4]).round() as i32, [8, 9].map(light)))
        })
        .collect()
}

/// For tests: `Vert`s of one plain surface.
pub fn plain(pos: [u32; 3]) -> Vert {
    Vert {
        pos,
        uv: [0; 2],
        color: [128, 128, 128, 0],
        normal: [0, 127],
        light: [255; 2],
        near: crate::mesh::NO_NEAR,
        surface: 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WIDE: u32 = 100_000;
    fn goal(budget: f64, parts: bool) -> Goal {
        Goal {
            budget,
            color_tolerance: 0.12,
            target: None,
            enough: 0,
            reach: 0.0,
            aim: 0,
            fair: 0,
            stretch: 1.0,
            squares: [None; 2],
            whole: false,
            carry: true,
            ring: false,
            rough: false,
            parts,
            faint: 0.05,
            stays: true,
            near: false,
            tells: false,
            strip: 0.0,
            own: 0.0,
            least: budget,
            seen: 0.5,
            beads: 0.0,
            together: false,
            carries: false,
            piece: 1.0 / 3.0,
        }
    }
    fn made(mesh: &Mesh, locked: &dyn Fn(u64) -> bool, goal: Goal) -> Vec<[Vert; 3]> {
        made_keeping(mesh, locked, &|_| false, goal)
    }
    fn made_keeping(mesh: &Mesh, locked: &dyn Fn(u64) -> bool, keeps: &dyn Fn(u64) -> bool, goal: Goal) -> Vec<[Vert; 3]> {
        let surfaces = [Surface { material: 0, space: 0, flags: 0 }];
        let Some(s) = simplify(mesh, &surfaces, locked, &|_| false, keeps, goal) else {
            return mesh.tris.iter().map(|t| t.map(|v| mesh.verts[v as usize])).collect();
        };
        let at = |v: u32| Vert { pos: s.pos[v as usize], ..mesh.verts[v as usize] };
        s.tris.iter().map(|t| t.map(at)).collect()
    }
    /// A round tube of `sides` corners along y, `rings` rings from 0 to `long`, bent a little as a root is.
    fn tube(sides: u32, rings: u32, wide: f64, long: f64) -> Vec<[Vert; 3]> {
        let at = |s: u32, r: u32| {
            let a = (s % sides) as f64 / sides as f64 * std::f64::consts::TAU;
            let y = r as f64 / (rings - 1) as f64;
            let bend = (y * 3.0).sin() * wide * 3.0;
            let p = [a.cos() * wide / 2.0 + bend, y * long, a.sin() * wide / 2.0].map(|v| (v + WIDE as f64).round() as u32);
            let normal = format::point::encode_normal([a.cos() as f32, 0.0, a.sin() as f32]);
            Vert { normal, ..plain(p) }
        };
        let side = |(r, s)| [[at(s, r), at(s, r + 1), at(s + 1, r)], [at(s + 1, r), at(s, r + 1), at(s + 1, r + 1)]];
        (0..rings - 1).flat_map(|r| (0..sides).map(move |s| (r, s))).flat_map(side).collect()
    }
    /// How wide what is left looks along x and along z, at a height.
    fn width(tris: &[[Vert; 3]], y: f64) -> [f64; 2] {
        let mut r = [[f64::MAX, f64::MIN]; 2];
        for t in tris {
            let p = t.map(|v| grid_vec(v.pos));
            for k in 0..3 {
                let (a, b) = (p[k], p[(k + 1) % 3]);
                if (a.y - y) * (b.y - y) < 0.0 {
                    let q = a + (b - a) * ((y - a.y) / (b.y - a.y));
                    for (r, v) in r.iter_mut().zip([q.x, q.z]) {
                        *r = [r[0].min(v), r[1].max(v)];
                    }
                }
            }
        }
        r.map(|r| (r[1] - r[0]).max(0.0))
    }
    fn thinnest(tris: &[[Vert; 3]], long: f64) -> f64 {
        (1..200).map(|i| WIDE as f64 + 0.37 + long * i as f64 / 200.0).flat_map(|y| width(tris, y)).fold(f64::MAX, f64::min)
    }

    /// A rock of 32 faces, bumpy and in two colours.
    fn rock(middle: [u32; 3], wide: f64) -> Vec<[Vert; 3]> {
        let ends = [DVec3::X, DVec3::Y, DVec3::Z, -DVec3::X, -DVec3::Y, -DVec3::Z];
        let at = |d: DVec3| {
            let d = d.normalize();
            let bump = 1.0 + 0.15 * (d.x * 7.0 + d.y * 5.0 + d.z * 3.0).sin();
            let p = d * wide / 2.0 * bump;
            let color = if d.x + 0.5 * d.z > 0.1 { [220, 210, 190, 0] } else { [60, 80, 50, 0] };
            let normal = format::point::encode_normal(d.as_vec3().to_array());
            Vert { normal, color, ..plain([p.x, p.y, p.z].iter().zip(middle).map(|(v, m)| (v + m as f64).round() as u32).collect::<Vec<_>>().try_into().unwrap()) }
        };
        let eight = [[0, 1, 2], [2, 1, 3], [3, 1, 5], [5, 1, 0], [2, 4, 0], [3, 4, 2], [5, 4, 3], [0, 4, 5]].map(|t| t.map(|i: usize| ends[i]));
        let four = |[a, b, c]: [DVec3; 3]| [[a, a + b, c + a], [a + b, b, b + c], [c + a, b + c, c], [a + b, b + c, c + a]];
        eight.into_iter().flat_map(four).map(|t| t.map(at)).collect()
    }

    /// A step that may stray twelve errors to reach its number of triangles loses rocks of six errors. With `keeps` each is
    /// there, closed, and with no more triangles than a step that may not stray leaves it.
    #[test]
    fn a_rock_longer_than_an_error_stays_where_a_step_may_stray() {
        for wide in [1500.0, 3000.0, 6000.0] {
            let row = |i: u32| [WIDE + i % 5 * 20_000, WIDE, WIDE + i / 5 * 20_000];
            let mesh = Mesh::build((0..25).flat_map(|i| rock(row(i), wide)));
            let still = made(&mesh, &|_| false, goal(1000.0, true)).len();
            let left = |all: bool| made_keeping(&mesh, &|_| false, &|_| all, Goal { aim: 10, stretch: 12.0, ..goal(1000.0, true) });
            let (without, with) = (left(false), left(true));
            println!("LOOK {wide} wide, may stray: {} without, {} with it, {still} where none may stray", without.len(), with.len());
            assert!(with.len() <= still, "{wide} wide: {} and {still}", with.len());
            let mut edges: std::collections::BTreeMap<[[u32; 3]; 2], u32> = Default::default();
            for t in &with {
                for k in 0..3 {
                    let (a, b) = (t[k].pos, t[(k + 1) % 3].pos);
                    *edges.entry([a.min(b), a.max(b)]).or_default() += 1;
                }
            }
            assert!(edges.values().all(|n| *n == 2), "{wide} wide: a hole");
            for i in 0..25 {
                let middle = DVec3::from_array(row(i).map(f64::from));
                assert!(with.iter().flatten().any(|v| grid_vec(v.pos).distance(middle) < 8000.0), "{wide} wide: rock {i} is gone");
            }
        }
    }

    /// Only what is the same from both sides is there twice for nothing.
    #[test]
    fn a_front_and_a_back_stay_and_so_do_two_surfaces() {
        let spots = [[0, 0, 0], [900, 0, 0], [0, 0, 900], [900, 0, 900]].map(|p| p.map(|v| v + WIDE));
        let verts = (0..2).flat_map(|surface| spots.map(|p| Vert { surface, ..plain(p) })).collect();
        // One, the same from its next corner on, its back, the same of another surface, and a neighbour.
        let tris = vec![[0, 1, 2], [1, 2, 0], [0, 2, 1], [4, 5, 6], [1, 3, 2]];
        let mesh = Mesh { verts, tris, more: vec![], kinds: vec![] };
        let surfaces = [Surface { material: 0, space: 0, flags: 0 }, Surface { material: 0, space: 1, flags: 0 }];
        let mut w = Work::new(&mesh, &surfaces, &|_| false, Goal { whole: true, target: Some((9, 9)), ..goal(10.0, false) });
        w.drop_twins(w.place[0] as usize);
        assert_eq!(w.alive, [true, false, true, true, true]);
        assert_eq!(w.left, 4);
    }

    /// Land of 500 m and a ring round it, whose places on the line between them aren't the same ones.
    #[test]
    fn the_whole_shape_has_the_same_edges_on_both_sides_of_the_line() {
        const M: f64 = 100.0;
        let height = |x: f64, z: f64| 9.0 * (x * 0.031).sin() * (z * 0.043).cos() + 5.0 * ((x + 2.0 * z) * 0.017).sin();
        let at = |x: f64, z: f64| plain([x, height(x, z), z].map(|v| (WIDE as f64 + v * M).round() as u32));
        let step = |i: u32, n: u32| -250.0 + 500.0 * i as f64 / n as f64;
        let mut tris = vec![];
        let mut face = |a, b, c, d| tris.extend([[a, b, c], [a, c, d]]);
        for (i, k) in (0..16).flat_map(|i| (0..16).map(move |k| (i, k))) {
            let p = |i: u32, k: u32| at(step(i, 16), step(k, 16));
            face(p(i, k), p(i, k + 1), p(i + 1, k + 1), p(i + 1, k));
        }
        for (side, i) in (0..4).flat_map(|s| (0..23).map(move |i| (s, i))) {
            let p = |i: u32, far: f64| {
                let (a, b) = (step(i, 23) * far, 250.0 * far);
                let (x, z) = [(a, b), (b, -a), (-a, -b), (-b, a)][side];
                at(x, z)
            };
            face(p(i, 1.0), p(i, 1.125), p(i + 1, 1.125), p(i + 1, 1.0));
        }
        let mesh = Mesh::build(tris.into_iter());
        let square = |half: f64| Some([[-half, half].map(|v| (WIDE as f64 + v * M) as u32); 2]);
        let squares = [square(281.25), square(250.0)];
        let goal = Goal { target: Some((60, 90)), reach: 300.0, squares, whole: true, carry: false, ..goal(500.0, false) };
        let left = made(&mesh, &|_| false, goal);
        assert!(left.len() <= 90 && left.len() > 20, "{}", left.len());
        let [x, z] = squares[1].unwrap();
        for (axis, line, along) in [(0, x[0], z), (0, x[1], z), (2, z[0], x), (2, z[1], x)] {
            let mut edges = [std::collections::BTreeSet::new(), Default::default()];
            for t in &left {
                for k in 0..3 {
                    let [a, b, c] = [0, 1, 2].map(|i| t[(k + i) % 3].pos);
                    let within = |p: [u32; 3]| p[axis] == line && along[0] <= p[2 - axis] && p[2 - axis] <= along[1];
                    if within(a) && within(b) && c[axis] != line {
                        edges[(c[axis] > line) as usize].insert((a.min(b), a.max(b)));
                    }
                }
            }
            assert_eq!(edges[0], edges[1]);
            let long: u32 = edges[0].iter().map(|e| e.0[2 - axis].abs_diff(e.1[2 - axis])).sum();
            assert_eq!(long, along[1] - along[0], "from end to end, once");
        }
    }

    #[test]
    fn a_root_thinner_than_the_error_keeps_its_middle() {
        let (wide, long) = (80.0, 6000.0);
        let mesh = Mesh::build(tube(8, 40, wide, long).into_iter());
        // Both ends hang on something that other groups hold.
        let ends: Vec<u64> = mesh.verts.iter().filter(|v| v.pos[1] == WIDE || v.pos[1] == WIDE + long as u32).map(|v| v.key()).collect();
        for budget in [30.0, 60.0, 100.0, 200.0, 400.0] {
            let left = made(&mesh, &|k| ends.contains(&k), goal(budget, true));
            println!("{budget}: {} wide with {} of {} triangles", thinnest(&left, long), left.len(), mesh.tris.len());
            assert!(thinnest(&left, long) > 0.5 * wide, "{budget}: {} wide with {} triangles", thinnest(&left, long), left.len());
            assert!(left.len() * 2 < mesh.tris.len(), "{budget}: {} of {} triangles", left.len(), mesh.tris.len());
        }
        // What this is about: before, a line was as good as a root.
        assert!(thinnest(&made(&mesh, &|k| ends.contains(&k), goal(200.0, false)), long) < 0.1 * wide);
    }

    #[test]
    fn a_board_keeps_both_its_faces() {
        // 24 by 60 and 2 thick, in 48 squares a side, at errors of 5 and 10: too wide to be slim, and thin enough to fold.
        let v = |x: u32, y: u32, z: u32| plain([WIDE + x * 400, WIDE + y * 500, WIDE + z * 200]);
        let mut tris = Vec::new();
        let mut face = |a, b, c, d| tris.extend([[a, b, c], [a, c, d]]);
        for (x, y) in (0..6).flat_map(|x| (0..12).map(move |y| (x, y))) {
            face(v(x, y, 0), v(x, y + 1, 0), v(x + 1, y + 1, 0), v(x + 1, y, 0));
            face(v(x, y, 1), v(x + 1, y, 1), v(x + 1, y + 1, 1), v(x, y + 1, 1));
        }
        for x in 0..6 {
            face(v(x, 0, 0), v(x + 1, 0, 0), v(x + 1, 0, 1), v(x, 0, 1));
            face(v(x, 12, 0), v(x, 12, 1), v(x + 1, 12, 1), v(x + 1, 12, 0));
        }
        for y in 0..12 {
            face(v(0, y, 0), v(0, y, 1), v(0, y + 1, 1), v(0, y + 1, 0));
            face(v(6, y, 0), v(6, y + 1, 0), v(6, y + 1, 1), v(6, y, 1));
        }
        let mesh = Mesh::build(tris.into_iter());
        let whole = 2400.0 * 6000.0;
        for budget in [250.0, 500.0, 1000.0] {
            let left = made(&mesh, &|_| false, Goal { faint: 0.1, ..goal(budget, true) });
            let mut sides = [0.0f64; 2];
            for t in &left {
                let p = t.map(|v| grid_vec(v.pos));
                let z = (p[1] - p[0]).cross(p[2] - p[0]).z / 2.0;
                sides[(z > 0.0) as usize] += z.abs();
            }
            println!("board at {budget}: {:.2} and {:.2} of its faces with {} triangles", sides[0] / whole, sides[1] / whole, left.len());
            assert!(sides.iter().all(|s| *s > 0.6 * whole), "{budget}: {sides:?} of {whole}");
        }
    }

    /// Boxes, each from a corner to a corner.
    fn boxes(list: &[[[u32; 3]; 2]]) -> Mesh {
        const FACES: [[usize; 4]; 6] = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
        let faces = list.iter().flat_map(|b| {
            let v = |i: usize| plain(std::array::from_fn(|k| WIDE + b[i >> k & 1][k]));
            FACES.iter().flat_map(move |f| [[f[0], f[1], f[2]], [f[0], f[2], f[3]]].map(|t| t.map(v)))
        });
        Mesh::build(faces)
    }
    /// Seen from above, a walkway of loose boards is there as long as all of it can be made out, though none of its boards can.
    #[test]
    fn a_walkway_of_loose_boards_stays() {
        let (wide, long, count) = (41, 190, 24);
        let boards: Vec<_> = (0..count).map(|i| [[0, 0, i * (wide + 2)], [long, 7, i * (wide + 2) + wide]]).collect();
        let mesh = boxes(&boards);
        let left = |together| {
            let left = made(&mesh, &|_| false, Goal { stays: false, faint: 2.0 / 1.7, strip: 2.0, seen: 2.0, together, ..goal(50.0, true) });
            shut(&left, 1, [count * (wide + 2), long], 5, 5)
        };
        let (alone, together) = (left(false), left(true));
        println!("{alone} of the walkway left with each board alone, {together} together");
        assert!(alone < 0.5 && together > 0.8, "{alone} {together}");
    }
    /// A single board of that width still goes, and so do two that lie far apart.
    #[test]
    fn a_lone_board_that_nobody_can_make_out_goes() {
        let mesh = boxes(&[[[0, 0, 0], [900, 7, 30]], [[0, 0, 400], [900, 7, 430]]]);
        let left = made(&mesh, &|_| false, Goal { stays: false, faint: 2.0 / 1.7, strip: 2.0, seen: 2.0, together: true, ..goal(50.0, true) });
        assert!(left.len() < mesh.tris.len() / 2, "{} of {}", left.len(), mesh.tris.len());
    }
    /// The posts of a pavilion are a third as wide as what can be made out from so far. They went, and its roof hung in the air.
    /// Now they stay as long as they carry it. Posts that carry nothing go as before, and so do those under a narrow beam.
    #[test]
    fn posts_stay_as_long_as_the_roof_that_they_carry() {
        const LONG: u32 = 500;
        let post = |x: u32, z: u32| [[x, 10, z], [x + 20, 310, z + 20]];
        let posts = [[40, 40], [440, 40], [40, 440], [440, 440]].map(|[x, z]| post(x, z));
        let floor = [[0, 0, 0], [LONG, 20, LONG]];
        let (roof, beam) = ([[0, 300, 0], [LONG, 330, LONG]], [[0, 300, 30], [LONG, 330, 70]]);
        // The narrowest of the four, halfway up.
        let left = |top: Option<[[u32; 3]; 2]>, carries: bool, budget: f64| {
            let list: Vec<_> = posts.into_iter().chain([floor]).chain(top).collect();
            let left = made(&boxes(&list), &|_| false, Goal { stays: false, faint: 2.0 / 1.7, strip: 2.0, seen: 2.0, carries, ..goal(budget, true) });
            let corner = |[x, z]: [u32; 2]| {
                let here = |v: u32, of: u32| v.abs_diff(WIDE + of + 10) < 100;
                let own: Vec<_> = left.iter().filter(|t| t.iter().all(|v| here(v.pos[0], x) && here(v.pos[2], z))).copied().collect();
                let [a, b] = width(&own, WIDE as f64 + 150.3);
                a.min(b)
            };
            [[40, 40], [440, 40], [40, 440], [440, 440]].map(corner).into_iter().fold(f64::MAX, f64::min)
        };
        for budget in [50.0, 100.0] {
            let [with, without] = [true, false].map(|carries| left(Some(roof), carries, budget));
            println!("at {budget}: {with} of 20 left of a post under a roof, {without} before");
            assert!(without < 5.0, "at {budget} they stayed before too, so this tests nothing");
            assert!(with >= 10.0, "at {budget} only {with} of 20 is left of a post, and the roof hangs in the air");
            assert!(left(None, true, budget) < 5.0 && left(Some(beam), true, budget) < 5.0, "at {budget} posts stay that carry nothing large");
        }
    }
    /// How much of a rectangle has something in front of it along x (0), y (1) or z (2), looked at every so many steps, but not
    /// nearer to its edge than `inside`.
    fn shut(tris: &[[Vert; 3]], along: usize, size: [u32; 2], every: u32, inside: u32) -> f64 {
        let (u, v) = ((along + 1) % 3, (along + 2) % 3);
        let (nu, nv) = ((size[0] - 2 * inside) / every, (size[1] - 2 * inside) / every);
        let seen = |i: u32, k: u32| {
            let c = [i, k].map(|n| (WIDE + inside + n * every + every / 2) as f64 + 0.31);
            tris.iter().any(|t| {
                let p = t.map(|q| [q.pos[u] as f64 - c[0], q.pos[v] as f64 - c[1]]);
                let s: [f64; 3] = std::array::from_fn(|n| p[n][0] * p[(n + 1) % 3][1] - p[n][1] * p[(n + 1) % 3][0]);
                s.iter().all(|x| *x >= 0.0) || s.iter().all(|x| *x <= 0.0)
            })
        };
        (0..nu * nv).filter(|n| seen(n % nu, n / nu)).count() as f64 / (nu * nv) as f64
    }

    #[test]
    fn a_floor_of_planks_gets_no_slits_and_a_stair_no_gaps() {
        // 16 planks, 257 wide, 6 m long and 140 thick, one beside the other, then what is left of them at twice the error.
        let planks: Vec<_> = (0..16).map(|i| [[i * 257, 0, 0], [(i + 1) * 257, 140, 6000]]).collect();
        // Five steps, 420 high and 2 m deep and 10 m wide, each on the one before.
        let steps: Vec<_> = (0..5).map(|i| [[i * 2000, i * 420, 0], [10_000, (i + 1) * 420, 10_000]]).collect();
        for (what, list, along, size, least) in [("floor", planks, 1, [6000, 16 * 257], 0.97), ("stair", steps, 0, [5 * 420, 10_000], 0.97)] {
            let mut mesh = boxes(&list);
            for budget in [125.0, 250.0, 500.0] {
                let left = made(&mesh, &|_| false, Goal { near: true, stays: false, ..goal(budget, true) });
                let shut = shut(&left, along, size, 50, 0);
                println!("{what} at {budget}: {shut:.3} shut with {} triangles", left.len());
                assert!(shut > least, "{what} at {budget}: only {shut:.3} of it is left with {} triangles", left.len());
                mesh = Mesh::build(left.into_iter());
            }
        }
    }

    /// A strand with a bead on it: the bead may go whole where it's allowed to, and the strand keeps its width.
    #[test]
    fn a_strand_loses_its_bead_and_nothing_else() {
        let mut tris = tube(3, 2, 17.0, 900.0);
        let strand = tris.len();
        let mid = tris.iter().flatten().map(|v| glam::UVec3::from(v.pos).as_dvec3()).sum::<DVec3>() / (3 * strand) as f64;
        let corner = |k: usize| plain((mid + [DVec3::X, DVec3::Z, -DVec3::X, -DVec3::Z, DVec3::Y, -DVec3::Y][k] * 20.0).round().as_uvec3().to_array());
        for k in 0..4 {
            tris.extend([[corner((k + 1) % 4), corner(k), corner(4)], [corner(k), corner((k + 1) % 4), corner(5)]]);
        }
        let mesh = Mesh::build(tris.iter().copied());
        for (beads, left) in [(0.0, strand + 1..strand + 9), (1.2, 1..strand + 1)] {
            let own = Goal { near: true, stays: false, strip: 1.0, beads, ..goal(35.7, true) };
            let made = made(&mesh, &|_| false, own);
            assert!(left.contains(&made.len()), "{beads}: {} of {} triangles, the strand has {strand}", made.len(), tris.len());
            let [_, wide] = width(&made, mid.y + 200.0);
            assert!(wide > 0.6 * 14.0, "{beads}: the strand is {wide} wide");
        }
    }
    /// Threads as they glow in Mossgate: 1.2 cm thick, 7 cm wide and 33 cm long, turned every which way. From the edge all are
    /// more than half a pixel wide until 41 m, and before the rule those that stood between the nine sides had half of it at 16 m.
    #[test]
    fn a_strip_keeps_its_thickness_whichever_way_it_stands() {
        for (degrees, budget) in [0.0f64, 11.0, 22.5, 30.0, 45.0, 67.0, 80.0].into_iter().flat_map(|d| [15.6, 31.2].map(|b| (d, b))) {
            let turned = |v: &Vert, a: f64| {
                let [x, z] = [0, 2].map(|k| v.pos[k] as f64 - WIDE as f64);
                let (sin, cos) = a.to_radians().sin_cos();
                [x * cos - z * sin, z * cos + x * sin]
            };
            let strip = boxes(&[[[0, 0, 0], [700, 3300, 120]]]);
            let mesh = Mesh::build(strip.tris.iter().map(|t| {
                t.map(|v| {
                    let v = strip.verts[v as usize];
                    let [x, z] = turned(&v, degrees).map(|k| (k + WIDE as f64).round() as u32);
                    Vert { pos: [x, v.pos[1], z], ..v }
                })
            }));
            let left = made(&mesh, &|_| false, Goal { near: true, stays: false, strip: 0.5, ..goal(budget * 10.0, true) });
            // From its edge, at 50 heights: how wide it looks there.
            let across = |y: f64| {
                let mut r = [f64::MAX, f64::MIN];
                for t in &left {
                    let p = t.map(|v| glam::DVec2::new(v.pos[1] as f64, turned(&v, -degrees)[1]));
                    for (a, b) in [(0, 1), (1, 2), (2, 0)].map(|(a, b)| (p[a], p[b])) {
                        if (a.x - y) * (b.x - y) < 0.0 {
                            let z = a.y + (b.y - a.y) * (y - a.x) / (b.x - a.x);
                            r = [r[0].min(z), r[1].max(z)];
                        }
                    }
                }
                (r[1] - r[0]).max(0.0)
            };
            let thick = (0..50).map(|i| across(WIDE as f64 + 33.3 + i as f64 * 66.0)).sum::<f64>() / 50.0;
            println!("{degrees} degrees at {budget} mm: {thick:.0} of 120 thick with {} triangles", left.len());
            assert!(thick > 0.67 * 120.0, "{degrees} degrees at {budget} mm: {thick:.0} of 120 thick with {} triangles", left.len());
        }
    }

    /// A ring of Mossgate's, as its author made it: 85 cm across, 6 cm wide and 2.4 thick. From 62 m on it was open at the top,
    /// seven pixels of it.
    #[test]
    #[rustfmt::skip]
    fn a_ring_stays_closed() {
        // In millimetres.
        const POINTS: [[i32; 3]; 48] = [
            [-330, 425, 268], [-314, 425, 285], [-287, 213, 230], [-287, 638, 230], [-285, 425, 229], [-271, 213, 248], [-271, 638, 248], [-270, 425, 246],
            [-248, 242, 196], [-248, 607, 196], [-232, 242, 215], [-232, 607, 215], [-169, 57, 129], [-169, 793, 129], [-153, 57, 147], [-153, 793, 147],
            [-146, 109, 109], [-146, 741, 109], [-131, 109, 128], [-131, 741, 128], [-8, 0, -9], [-8, 61, -9], [-8, 790, -9], [-8, 850, -9],
            [8, 0, 9], [8, 61, 9], [8, 790, 9], [8, 850, 9], [131, 109, -128], [131, 741, -128], [146, 109, -109], [146, 741, -109],
            [153, 57, -147], [153, 793, -147], [169, 57, -129], [169, 793, -129], [232, 242, -215], [232, 607, -215], [248, 242, -196], [248, 607, -196],
            [270, 425, -246], [271, 213, -248], [271, 638, -248], [285, 425, -229], [287, 213, -230], [287, 638, -230], [315, 425, -285], [331, 425, -268],
        ];
        const TRIS: [[u8; 3]; 96] = [
            [32, 20, 28], [34, 24, 32], [20, 32, 24], [24, 34, 25], [21, 28, 20], [30, 25, 34], [28, 21, 30], [25, 30, 21], [25, 18, 24], [30, 38, 28],
            [21, 16, 25], [20, 12, 21], [16, 21, 12], [18, 25, 16], [24, 14, 20], [14, 24, 18], [12, 20, 14], [18, 10, 14], [16, 8, 18], [10, 18, 8],
            [12, 2, 16], [8, 16, 2], [14, 5, 12], [5, 14, 10], [2, 12, 5], [10, 7, 5], [8, 4, 10], [7, 10, 4], [2, 0, 8], [4, 8, 0],
            [5, 1, 2], [1, 5, 7], [0, 2, 1], [7, 11, 1], [4, 9, 7], [11, 7, 9], [0, 3, 4], [9, 4, 3], [1, 6, 0], [6, 1, 11],
            [3, 0, 6], [11, 19, 6], [9, 17, 11], [19, 11, 17], [3, 13, 9], [17, 9, 13], [6, 15, 3], [15, 6, 19], [13, 3, 15], [19, 26, 15],
            [17, 22, 19], [26, 19, 22], [13, 23, 17], [22, 17, 23], [15, 27, 13], [27, 15, 26], [23, 13, 27], [26, 31, 27], [22, 29, 26], [31, 26, 29],
            [28, 36, 32], [36, 28, 38], [38, 43, 36], [34, 44, 30], [38, 30, 44], [32, 41, 34], [41, 32, 36], [44, 34, 41], [40, 36, 43], [36, 40, 41],
            [43, 39, 40], [29, 37, 31], [39, 31, 37], [37, 40, 39], [29, 22, 33], [23, 33, 22], [44, 47, 38], [43, 38, 47], [40, 37, 46], [46, 41, 40],
            [41, 46, 44], [47, 44, 46], [37, 29, 42], [42, 46, 37], [33, 42, 29], [46, 42, 47], [47, 45, 43], [45, 47, 42], [42, 33, 45], [39, 43, 45],
            [31, 39, 35], [45, 35, 39], [35, 27, 31], [35, 45, 33], [33, 23, 35], [27, 35, 23],
        ];
        let at = |i: u8| plain(POINTS[i as usize].map(|v| (WIDE as i32 + v * 10) as u32));
        let mesh = Mesh::build(TRIS.iter().map(|t| t.map(at)));
        // From 125 mm on it was taken for something wide, since one sees half of it from any of its points. In the zone, with its
        // light and corners as they are, that opened it.
        let surfaces = [Surface { material: 0, space: 0, flags: 0 }];
        for budget in [312.0, 625.0, 1250.0] {
            let own = Goal { near: true, stays: false, strip: 1.0, ..goal(budget, true) };
            let w = Work::new(&mesh, &surfaces, &|_| false, own);
            assert!(w.some_slim && w.wide.iter().all(|w| *w < 1500.0), "at {budget}: {:?}", w.wide);
        }
        let mut worst = 0.0f64;
        for (budget, strip) in [31.2, 45.0, 62.5, 90.0, 125.0].into_iter().flat_map(|b| [0.5, 1.0].map(|s| (b, s))) {
            let left = made(&mesh, &|_| false, Goal { near: true, stays: false, strip, ..goal(budget * 10.0, true) });
            // Turned by 39 degrees, one sees it from its front.
            let (sin, cos) = 39.0f64.to_radians().sin_cos();
            let flat = left.iter().map(|t| t.map(|v| grid_vec(v.pos) - DVec3::splat(WIDE as f64)).map(|p| glam::DVec2::new(p.x * cos - p.z * sin, p.y - 4250.0))).collect::<Vec<_>>();
            let open: Vec<bool> = (0..360).map(|a| {
                let way = glam::DVec2::from_angle((a as f64 + 0.123).to_radians());
                !(200..500).any(|r| flat.iter().any(|q| {
                    let (c, area) = (way * r as f64 * 10.0, (q[1] - q[0]).perp_dot(q[2] - q[0]));
                    area.abs() > 1e-6 && (0..3).all(|k| (q[(k + 1) % 3] - q[k]).perp_dot(c - q[k]) * area >= 0.0)
                }))
            }).collect();
            let long = (0..360).map(|a| (0..360).take_while(|b| open[(a + b) % 360]).count()).max().unwrap_or(0);
            let gap = long as f64 / 360.0 * std::f64::consts::TAU * 4000.0 / (budget * 10.0 / 1.7);
            println!("{budget} mm, strips from {strip}: gap of {gap:.1} pixels with {} of {} triangles", left.len(), mesh.tris.len());
            worst = worst.max(gap);
        }
        assert!(worst < 5.0, "a gap of {worst:.1} pixels");
    }

    /// The same planks as a roof: at 45 degrees the sky came through between them from 63 m on.
    #[test]
    fn a_roof_of_planks_gets_no_slits() {
        let planks: Vec<_> = (0..16).map(|i| [[i * 257, 0, 0], [(i + 1) * 257, 140, 6000]]).collect();
        for degrees in [30.0, 45.0, 50.0f64] {
            let turned = |v: Vert, a: f64| {
                let (x, y) = (v.pos[0] as f64 - WIDE as f64, v.pos[1] as f64 - WIDE as f64);
                let (sin, cos) = a.to_radians().sin_cos();
                Vert { pos: [x * cos - y * sin, x * sin + y * cos, 0.0].map(|v| (v + WIDE as f64).round() as u32), ..v }
            };
            let turn = |t: &[Vert; 3], a: f64| t.map(|v| { let mut n = turned(v, a); n.pos[2] = v.pos[2]; n });
            let flat = boxes(&planks);
            let mut mesh = Mesh::build(flat.tris.iter().map(|t| turn(&t.map(|v| flat.verts[v as usize]), degrees)));
            for budget in [125.0, 250.0, 500.0] {
                let left = made(&mesh, &|_| false, Goal { near: true, stays: false, ..goal(budget, true) });
                let back: Vec<[Vert; 3]> = left.iter().map(|t| turn(t, -degrees)).collect();
                // Its outline may lie a pixel further in. Inside of that nothing may be open.
                let shut = shut(&back, 1, [6000, 16 * 257], 50, (budget / 1.7) as u32);
                println!("roof of {degrees} degrees at {budget}: {shut:.3} shut with {} triangles", left.len());
                assert!(shut > 0.999, "roof of {degrees} degrees at {budget}: only {shut:.3} of it is left with {} triangles", left.len());
                mesh = Mesh::build(left.into_iter());
            }
        }
    }

    #[test]
    fn what_is_too_slim_to_be_seen_neither_vanishes_whole_nor_falls_in_two() {
        // A mast of 20 by 6,000 at an error of 1,000: a fiftieth of a pixel.
        let mast = tube(6, 20, 20.0, 6000.0);
        let box_at = |y: u32, s: u32| {
            let v = |i: u32| plain([WIDE - s + 2 * s * (i & 1), y + 2 * s * (i >> 1 & 1), WIDE - s + 2 * s * (i >> 2)]);
            [[0, 1, 3], [0, 3, 2], [4, 7, 5], [4, 6, 7], [0, 5, 1], [0, 4, 5], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]].map(|t| t.map(v)).to_vec()
        };
        let long = |t: &[[Vert; 3]]| {
            let y = t.iter().flatten().map(|v| v.pos[1]);
            y.clone().max().unwrap_or(0) - y.min().unwrap_or(0)
        };
        let run = |tris: Vec<[Vert; 3]>, stays, faint| {
            let mesh = Mesh::build(tris.into_iter());
            let mut left = made(&mesh, &|_| false, Goal { faint, stays, ..goal(1000.0, true) });
            left.retain(|t| { let p = t.map(|v| grid_vec(v.pos)); (p[1] - p[0]).cross(p[2] - p[0]).length() > 1.0 });
            left
        };
        assert!(long(&run(mast.clone(), true, 0.03)) > 5000);
        assert!(long(&run(mast.clone(), true, 0.05)) < 3000, "less than half of that may go");
        assert!(long(&run(mast.clone(), false, 0.03)) < 3000, "without the rule it goes");
        // Between a foot and a head it holds, though the head alone would do.
        let join = |y: u32, b: Vert| {
            let ring: Vec<Vert> = mast.iter().flatten().filter(|v| v.pos[1] == y).copied().collect();
            [ring[0], *ring.iter().find(|v| v.pos != ring[0].pos).unwrap(), b]
        };
        let (foot, head) = (box_at(WIDE - 1600, 800), box_at(WIDE + 6000, 800));
        let mut lamp = mast.clone();
        lamp.push(join(WIDE, foot[2][0]));
        lamp.push(join(WIDE + 6000, head[0][0]));
        lamp.extend(foot);
        lamp.extend(head);
        let left = run(lamp, true, 0.03);
        // It may end in a point less than an error from the head.
        let thin = (5..50).flat_map(|i| width(&left, WIDE as f64 + 0.37 + 100.0 * i as f64)).fold(f64::MAX, f64::min);
        assert!(thin > 2.0, "{thin} wide at its thinnest");
    }

    #[test]
    fn a_roof_keeps_the_height_of_its_ridge() {
        // A slab as Cratefall's roof is, closed all round: 24 rows along 7,200 steps, each slope 3,000 wide and 3,600 high.
        const ROWS: u32 = 24;
        const THICK: u32 = 160;
        let v = |k: i64, low: bool, z: u32| {
            plain([(WIDE as i64 + k * 750) as u32, WIDE + 3600 - k.unsigned_abs() as u32 * 900 - if low { THICK } else { 0 }, WIDE + z * 300])
        };
        let mut tris: Vec<[Vert; 3]> = Vec::new();
        let mut face = |a, b, c, d| tris.extend([[a, b, c], [a, c, d]]);
        for k in -4..4i64 {
            for z in 0..ROWS {
                face(v(k, false, z), v(k, false, z + 1), v(k + 1, false, z + 1), v(k + 1, false, z));
                face(v(k, true, z), v(k + 1, true, z), v(k + 1, true, z + 1), v(k, true, z + 1));
            }
            face(v(k, false, 0), v(k + 1, false, 0), v(k + 1, true, 0), v(k, true, 0));
            face(v(k, false, ROWS), v(k, true, ROWS), v(k + 1, true, ROWS), v(k + 1, false, ROWS));
        }
        for z in 0..ROWS {
            face(v(-4, false, z), v(-4, true, z), v(-4, true, z + 1), v(-4, false, z + 1));
            face(v(4, false, z), v(4, false, z + 1), v(4, true, z + 1), v(4, true, z));
        }
        let mesh = Mesh::build(tris.into_iter());
        assert!(ridges(&mesh).len() >= ROWS as usize);
        for budget in [200.0, 400.0, 600.0, 900.0, 1200.0, 1600.0, 2400.0] {
            let sunk = |parts| {
                let left = made(&mesh, &|_| false, goal(budget, parts));
                let tree = Bvh::new(&left.iter().map(|t| t.map(|v| grid_vec(v.pos).as_vec3())).collect::<Vec<_>>());
                let p = |z: u32| glam::Vec3::new(WIDE as f32, (WIDE + 3600) as f32, WIDE as f32 + 150.0 + z as f32 * 300.0);
                let most = (0..ROWS).map(|z| sinks(&tree, p(z), budget as f32)).fold(0f32, f32::max);
                (most / budget as f32, left.len())
            };
            let (with, without) = (sunk(true), sunk(false));
            println!("{budget}: sinks by {:.2} errors with {} triangles, before {:.2} with {}, of {}", with.0, with.1, without.0, without.1, mesh.tris.len());
            assert!(with.0 <= 1.001, "{budget}: {with:?}");
        }
    }

    #[test]
    fn no_triangle_joins_two_kinds() {
        // A floor of slabs in one colour, of which every third is kept damper: its shader chooses the picture by that number.
        const SIZE: u32 = 200;
        let slab = |(x, y): (u32, u32)| {
            let c = |i: u32, j: u32| Vert { near: u32::from((x + y).is_multiple_of(3)), ..plain([WIDE + (x + i) * SIZE, WIDE, WIDE + (y + j) * SIZE]) };
            [[c(0, 0), c(1, 1), c(1, 0)], [c(0, 0), c(0, 1), c(1, 1)]]
        };
        let mut mesh = Mesh::build((0..12).flat_map(|y| (0..12).map(move |x| (x, y))).flat_map(slab));
        let mixed = |mesh: &Mesh| {
            let surfaces = [Surface { material: 0, space: 0, flags: 0 }];
            let s = simplify_kept(mesh, &surfaces, &|_| false, &|_| false, &|_| false, goal(600.0, false)).expect("it gets simpler");
            let kinds = |t: &&[u32; 3]| t.iter().any(|&v| mesh.verts[v as usize].near != mesh.verts[t[0] as usize].near);
            (s.tris.iter().filter(kinds).count(), s.tris.len())
        };
        let before = mixed(&mesh);
        assert!(before.0 > 0, "the fault this is about: {before:?}");
        mesh.kinds = mesh.verts.iter().map(|v| v.near as u64).collect();
        let after = mixed(&mesh);
        assert!(after.0 == 0 && after.1 < mesh.tris.len(), "{after:?} of {}", mesh.tris.len());
    }

    #[test]
    fn a_painted_stone_in_a_flat_wall_keeps_its_area() {
        const SIZE: u32 = 200;
        let color = |x: u32, y: u32| if y == 1 && x.is_multiple_of(2) { [40, 60, 200, 0] } else { [150, 140, 130, 0] };
        let stone = |(x, y): (u32, u32)| {
            let c = |i: u32, j: u32| Vert { color: color(x, y), ..plain([WIDE + (x + i) * SIZE, WIDE + (y + j) * SIZE, WIDE]) };
            [[c(0, 0), c(1, 0), c(1, 1)], [c(0, 0), c(1, 1), c(0, 1)]]
        };
        let mesh = Mesh::build((0..3).flat_map(|y| (0..7).map(move |x| (x, y))).flat_map(stone));
        let blue = |l: &[[Vert; 3]]| -> f64 {
            l.iter().filter(|t| t[0].color[2] == 200).map(|t| { let p = t.map(|v| grid_vec(v.pos)); (p[1] - p[0]).cross(p[2] - p[0]).length() / 2.0 }).sum()
        };
        let whole = 4.0 * (SIZE * SIZE) as f64;
        let left = made(&mesh, &|_| false, goal(4.0, true));
        assert!((blue(&left) - whole).abs() < 0.05 * whole, "{} of {whole}", blue(&left));
        assert!(blue(&made(&mesh, &|_| false, goal(4.0, false))) < 0.6 * whole, "the fault this is about");
    }
}
