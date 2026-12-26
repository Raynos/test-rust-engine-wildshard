//! The far record of a zone as a calm hill: one closed skin from border to border under the zone's own outline, and a few closed
//! lumps for what floats. It stands there until a zone's own file is open, and past 16 km.
//!
//! Made when a world file is, so a zone needs no cook for it.
//!
//! The old one was the zone's own shape, simplified until it fitted into a record. Of a wood that left single leaves a hundred metres
//! wide. This one is made from above: how high the zone is, without what is slim, and only the largest rises and hollows of that.

use format::batch::Batch;
use format::group::{Group, parts};
use format::{cluster_flags, group_flags};
use format::point::{Point, encode_channel, encode_normal};
use format::world::{FarHeader, FarRecord, pack_far_triangle, unpack_far_triangle};
use format::zone::{Unpacker, ZoneFile, half};
use crate::mesh::sphere_around;
use glam::{Affine3A, DVec3, Quat, Vec3};
use std::collections::{BTreeMap, BTreeSet};

/// Metres from the middle of a cell to its edge.
const HALF: f64 = stream::pos::PITCH as f64 / 2.0;
/// Metres of a square of the height field, and how many there are on a side.
const SQUARE: f64 = 4.0;
/// Metres that the shape it's made from may be off.
const CUT: f32 = 1.0;
/// Gaps this narrow count as filled, and rises this slim as not there. In squares, to each side.
const FILL: i32 = 3;
/// Squares that a rise or a hollow needs, or it isn't there. A long wall may be slim, a mast is gone.
const FEW: usize = 40;
/// Metres between two points.
const NEAR: f64 = 10.0;
/// Metres below its lowest border at which a zone ends here. Nobody sees deeper from outside, and it would take the points.
const DEEP: f64 = 5.0;
/// A gap to the shape counts as its mean over so many squares to each side: a broad one before a sharp one.
const BROAD: i32 = 2;
/// Square metres from which on a floating rock is the land itself.
const LAND: f64 = 12_000.0;
/// With more than this share of it under tall trees, a zone is a wood.
const WOOD: f64 = 0.12;
/// Metres of air under a rock that floats.
const AIR: f64 = 25.0;
/// Points and triangles of a lump, and how wide in metres one has to be.
const LUMP: [usize; 2] = [6, 8];
const LUMP_WIDE: f64 = 24.0;

/// A triangle as the zone shows it: places, colour (linear), light (sun, sky), and how much it is ground.
#[derive(Clone, Copy)]
pub struct Seen {
    pub at: [Vec3; 3],
    pub color: [Vec3; 3],
    pub light: [f32; 2],
    pub ground: f32,
    pub moves: bool,
    /// Leaves, which have no inside.
    pub leaves: bool,
}

/// All that is drawn where a shape may be `limit` metres off.
pub fn cut(z: &ZoneFile<'_>, limit: f32, with_copies: bool) -> Result<Vec<Seen>, String> {
    let say = |e: format::Error| e.to_string();
    let on = |g: usize, size: f32| z.groups.records[g].error * size > limit;
    let (mut u, mut group, mut batch) = (Unpacker::default(), Group::default(), Batch::default());
    let mut models: BTreeMap<u16, Vec<(u32, u16, Vec<Seen>)>> = BTreeMap::new();
    let mut batches = vec![];
    for (g, r) in z.groups.records.iter().enumerate() {
        if r.flags & group_flags::BATCH != 0 {
            if with_copies && on(g, 1.0) {
                batches.push(g as u32);
            }
            continue;
        }
        if r.model != 0 && !with_copies || r.model == 0 && !on(g, 1.0) {
            continue;
        }
        z.read_group(g as u32, None, &mut u, &mut group).map_err(say)?;
        for c in &group.clusters {
            let p = group.points_of(c);
            let bright = |v: u8| (v as f32 / 63.0).powi(2);
            let list = group.corners_of(c).as_chunks::<3>().0.iter().map(|t| {
                let q = t.map(|v| &p[v as usize]);
                Seen {
                    at: q.map(|q| Vec3::from(q.at(c.unit).map(|v| v as f32))),
                    color: q.map(|q| if c.parts & parts::COLOR != 0 { Vec3::from([0, 1, 2].map(|k| bright(q.color[k]))) } else { Vec3::splat(-1.0) }),
                    light: [0, 1].map(|k| q.iter().map(|q| q.light[k] as f32 / 255.0).sum::<f32>() / 3.0),
                    ground: if c.material == format::BAKED { q.iter().map(|q| q.uv[0] as f32 * 2f32.powi(c.uv_unit as i32)).sum::<f32>() / 3.0 } else { 0.0 }.clamp(0.0, 1.0),
                    moves: false,
                    leaves: c.flags & cluster_flags::LOOSE != 0 || r.flags & group_flags::LEAVES != 0,
                }
            });
            models.entry(r.model).or_default().push((g as u32, c.source, list.collect()));
        }
    }
    // What has a picture instead of a colour is as bright as the rest of its model.
    let mean = |list: &[(u32, u16, Vec<Seen>)]| {
        let all = list.iter().flat_map(|c| &c.2).flat_map(|t| t.color).filter(|c| c.x >= 0.0);
        let (s, n) = all.fold((Vec3::ZERO, 0.0), |(s, n), c| (s + c, n + 1.0));
        if n > 0.0 { s / n } else { Vec3::splat(0.12) }
    };
    for list in models.values_mut() {
        let m = mean(list);
        list.iter_mut().flat_map(|c| &mut c.2).flat_map(|t| &mut t.color).filter(|c| c.x < 0.0).for_each(|c| *c = m);
    }
    let drawn = |c: &(u32, u16, Vec<Seen>), size: f32| on(c.0 as usize, size) && (c.1 == u16::MAX || !on(c.1 as usize, size));
    let mut out: Vec<Seen> = models.get(&0).into_iter().flatten().filter(|c| drawn(c, 1.0)).flat_map(|c| c.2.iter().copied()).collect();
    for g in batches {
        batch.read_line(z.group(g, false, &mut u).map_err(say)?).map_err(say)?;
        for r in &batch.runs {
            // Copies that have thinned out by where such a cut is seen.
            if r.gone_at > 0.0 && r.gone_at < limit * 1701.0 {
                continue;
            }
            let Some(parts) = models.get(&r.model) else { continue };
            for c in &batch.list[r.first as usize..][..r.count as usize] {
                let [x, y, w] = c.rot.map(|v| v as f32 / 32767.0);
                let turn = Quat::from_xyzw(x, y, w, (1.0 - x * x - y * y - w * w).max(0.0).sqrt());
                let size = Vec3::from(c.scale.map(half::decode));
                let to = Affine3A::from_scale_rotation_translation(size, turn, c.pos.into());
                let big = size.abs().max_element();
                for t in parts.iter().filter(|c| drawn(c, big)).flat_map(|c| &c.2) {
                    out.push(Seen { at: t.at.map(|p| to.transform_point3(p)), moves: batch.mover >= 0, ..*t });
                }
            }
        }
    }
    Ok(out)
}

/// A square field of heights over the cell.
#[derive(Clone)]
struct Field {
    n: i32,
    at: Vec<f64>,
}
impl Field {
    fn new(v: f64) -> Self {
        let n = (HALF * 2.0 / SQUARE).ceil() as i32;
        Self { n, at: vec![v; (n * n) as usize] }
    }
    fn get(&self, x: i32, z: i32) -> f64 {
        self.at[(z.clamp(0, self.n - 1) * self.n + x.clamp(0, self.n - 1)) as usize]
    }
    fn middle(&self, i: usize) -> [f64; 2] {
        let i = i as i32;
        [i % self.n, i / self.n].map(|k| (k as f64 + 0.5) * SQUARE - HALF)
    }
    /// The highest, or with `low` the lowest, within so many squares.
    fn spread(&self, r: i32, low: bool) -> Self {
        let mut out = self.clone();
        for z in 0..self.n {
            for x in 0..self.n {
                let mut best = self.get(x, z);
                for b in -r..=r {
                    for a in -r..=r {
                        if a * a + b * b <= r * r + 1 {
                            let v = self.get(x + a, z + b);
                            best = if low { best.min(v) } else { best.max(v) };
                        }
                    }
                }
                out.at[(z * self.n + x) as usize] = best;
            }
        }
        out
    }
}

impl Field {
    /// Without rises that have fewer than so many squares: each is cut down to where it has them.
    fn without_small(&self, few: usize) -> Self {
        fn root(up: &mut [usize], mut a: usize) -> usize {
            while up[a] != a {
                up[a] = up[up[a]];
                a = up[a];
            }
            a
        }
        let n = self.n;
        let mut order: Vec<usize> = (0..self.at.len()).collect();
        order.sort_by(|a, b| self.at[*b].total_cmp(&self.at[*a]).then(a.cmp(b)));
        // From the top down. `up`: joined to, `size`: squares, `parent`: which one it goes down with.
        let (mut up, mut size) = ((0..order.len()).collect::<Vec<_>>(), vec![0usize; order.len()]);
        let mut parent: Vec<usize> = (0..order.len()).collect();
        let mut out = self.clone();
        for &i in &order {
            size[i] = 1;
            let (x, z) = (i as i32 % n, i as i32 / n);
            for [a, b] in [[1, 0], [-1, 0], [0, 1], [0, -1]] {
                let (x, z) = (x + a, z + b);
                if !(0..n).contains(&x) || !(0..n).contains(&z) || size[(z * n + x) as usize] == 0 {
                    continue;
                }
                let r = root(&mut up, (z * n + x) as usize);
                if r != i {
                    if size[r] >= few {
                        size[i] = few;
                    }
                    // The small one goes down to here, the large one stays as it is.
                    if size[r] < few {
                        parent[r] = i;
                        size[i] += size[r];
                    }
                    up[r] = i;
                }
            }
        }
        for &i in order.iter().rev() {
            if parent[i] != i {
                out.at[i] = out.at[parent[i]];
            }
        }
        out
    }
    fn turned(&self) -> Self {
        Self { n: self.n, at: self.at.iter().map(|v| -v).collect() }
    }
}

/// Goes over the squares whose middle lies under or over a triangle.
fn under(at: &[Vec3; 3], mut f: impl FnMut(usize, f64)) {
    let n = Field::new(0.0).n;
    let q = at.map(|p| p.as_dvec3());
    let area = (q[1].x - q[0].x) * (q[2].z - q[0].z) - (q[1].z - q[0].z) * (q[2].x - q[0].x);
    if area.abs() < 1e-9 {
        return;
    }
    let to = |v: f64| ((v + HALF) / SQUARE - 0.5).clamp(-1.0, n as f64);
    let ends = |k: fn(&DVec3) -> f64| {
        let v = q.each_ref().map(k);
        (to(v[0].min(v[1]).min(v[2])).ceil().max(0.0) as i32, to(v[0].max(v[1]).max(v[2])).floor().min(n as f64 - 1.0) as i32)
    };
    let ((x0, x1), (z0, z1)) = (ends(|p| p.x), ends(|p| p.z));
    for z in z0..=z1 {
        for x in x0..=x1 {
            let (px, pz) = ((x as f64 + 0.5) * SQUARE - HALF, (z as f64 + 0.5) * SQUARE - HALF);
            let e = |a: usize, b: usize| ((q[b].x - q[a].x) * (pz - q[a].z) - (q[b].z - q[a].z) * (px - q[a].x)) / area;
            let l = [e(1, 2), e(2, 0), e(0, 1)];
            if l.iter().all(|l| *l >= -1e-9) {
                f((z * n + x) as usize, l[0] * q[0].y + l[1] * q[1].y + l[2] * q[2].y);
            }
        }
    }
}

/// A rock with air under it, over one square.
#[derive(Clone, Copy)]
struct Hang {
    low: f64,
    high: f64,
    square: usize,
}

/// The rocks that float, the largest first: their squares. And how high the rest is.
fn part(seen: &[Seen], n: i32, road: f64) -> (Vec<Vec<Hang>>, Field) {
    // By square: height, whether it looks up, whether it's a leaf.
    let mut hits: Vec<Vec<(f64, bool, bool)>> = vec![vec![]; (n * n) as usize];
    for t in seen {
        let up = (t.at[1] - t.at[0]).cross(t.at[2] - t.at[0]).y > 0.0;
        under(&t.at, |i, y| hits[i].push((y, up, t.leaves)));
    }
    let mut hangs: Vec<Hang> = vec![];
    let mut by: Vec<Vec<usize>> = vec![vec![]; hits.len()];
    for (i, h) in hits.iter_mut().enumerate() {
        h.sort_by(|a, b| a.0.total_cmp(&b.0));
        let (mut last, mut open) = (None::<f64>, None::<Hang>);
        for &(y, up, _) in h.iter().filter(|h| !h.2) {
            match (up, &mut open) {
                (false, None) if last.is_none_or(|l| y > l + AIR) => open = Some(Hang { low: y, high: y, square: i }),
                (false, Some(o)) if y > o.high + AIR => {
                    // The lowest is the land itself, also where that has an underside.
                    if last.is_some() || !by[i].is_empty() || o.low > road + AIR {
                        by[i].push(hangs.len());
                        hangs.push(*o);
                    }
                    last = Some(o.high);
                    *o = Hang { low: y, high: y, square: i };
                }
                (true, Some(o)) => o.high = y,
                (true, None) => last = Some(y),
                _ => {}
            }
        }
        // With nothing under it, it's the land itself, unless it's high over the road.
        if let Some(o) = open.filter(|o| last.is_some() || !by[i].is_empty() || o.low > road + AIR) {
            by[i].push(hangs.len());
            hangs.push(o);
        }
    }
    let beside = |a: usize, by: &Vec<Vec<usize>>| -> Vec<usize> {
        let (h, x, z) = (hangs[a], hangs[a].square as i32 % n, hangs[a].square as i32 / n);
        let near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(|[a, b]| [x + a, z + b]);
        let near = near.into_iter().filter(|p| p.iter().all(|v| (0..n).contains(v)));
        near.filter_map(|[x, z]| by[(z * n + x) as usize].iter().copied().find(|&b| hangs[b].low < h.high && hangs[b].high > h.low)).collect()
    };
    // Ropes and rails are slim: what isn't two squares away from its own edge is gone, but for what lies beside the rest.
    let mut keep = vec![true; hangs.len()];
    for _ in 0..2 {
        keep = (0..hangs.len()).map(|a| keep[a] && beside(a, &by).iter().filter(|&&b| keep[b]).count() == 4).collect();
    }
    for _ in 0..2 {
        keep = (0..hangs.len()).map(|a| keep[a] || beside(a, &by).iter().any(|&b| keep[b])).collect();
    }
    let mut of = vec![false; hangs.len()];
    let mut out: Vec<Vec<Hang>> = vec![];
    let mut land = vec![f64::MIN; hits.len()];
    let mut lowest = vec![f64::MAX; hits.len()];
    for a in 0..hangs.len() {
        if !keep[a] || of[a] {
            continue;
        }
        let (mut line, mut mine) = (vec![a], vec![]);
        of[a] = true;
        while let Some(a) = line.pop() {
            mine.push(hangs[a]);
            for b in beside(a, &by) {
                if keep[b] && !of[b] {
                    of[b] = true;
                    line.push(b);
                }
            }
        }
        let wide = mine.len() as f64 * SQUARE * SQUARE >= LAND;
        let land_too = wide && mine.iter().filter(|h| h.low < road + AIR).count() * 2 > mine.len();
        if land_too {
            mine.iter().for_each(|h| land[h.square] = land[h.square].max(h.high));
        }
        // A crown's branches aren't a rock.
        let leafy = mine.iter().filter(|h| hits[h.square].iter().any(|l| l.2 && l.0 > h.low - 5.0 && l.0 < h.high + 15.0)).count();
        if leafy * 10 >= mine.len() * 4 || land_too {
            continue;
        }
        // What grows on it or hangs from it isn't land either.
        for h in &mine {
            let (x, z) = (h.square as i32 % n, h.square as i32 / n);
            for (a, b) in (-3..=3).flat_map(|b| (-3..=3).map(move |a| (x + a, z + b))).filter(|(a, b)| (0..n).contains(a) && (0..n).contains(b)) {
                let l = &mut lowest[(b * n + a) as usize];
                *l = l.min(h.low);
            }
        }
        if mine.len() as f64 * SQUARE * SQUARE > LUMP_WIDE * LUMP_WIDE {
            out.push(mine);
        }
    }
    out.sort_by(|a, b| b.len().cmp(&a.len()).then(a[0].square.cmp(&b[0].square)));
    // From above without them: the land, and the leaves that aren't on one of them.
    let mut top = Field::new(f64::MIN);
    for (i, h) in hits.iter().enumerate() {
        let slim: Vec<&Hang> = by[i].iter().map(|&b| &hangs[b]).collect();
        for &(y, _, leaf) in h {
            if y < lowest[i] - 0.01 && (leaf || y <= land[i] || !slim.iter().any(|h| y >= h.low && y <= h.high)) {
                top.at[i] = top.at[i].max(y);
            }
        }
    }
    (out, top)
}

/// Triangles over points in the plane that grow point by point. Always as near to even as they can be.
struct Net {
    at: Vec<DVec3>,
    tris: Vec<[usize; 3]>,
}
impl Net {
    fn side(a: DVec3, b: DVec3, c: DVec3) -> f64 {
        (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
    }
    fn weights(&self, t: &[usize; 3], x: f64, z: f64) -> [f64; 3] {
        let q = t.map(|v| self.at[v]);
        let (p, whole) = (DVec3::new(x, 0.0, z), Self::side(q[0], q[1], q[2]));
        [Self::side(q[1], q[2], p) / whole, Self::side(q[2], q[0], p) / whole, Self::side(q[0], q[1], p) / whole]
    }
    fn find(&self, x: f64, z: f64) -> (usize, [f64; 3]) {
        let mut best = (0, [0.0; 3], f64::MIN);
        for (i, t) in self.tris.iter().enumerate() {
            let w = self.weights(t, x, z);
            let least = w[0].min(w[1]).min(w[2]);
            if least > best.2 {
                best = (i, w, least);
            }
        }
        (best.0, best.1)
    }
    fn height(&self, x: f64, z: f64) -> f64 {
        let (t, w) = self.find(x, z);
        (0..3).map(|k| self.at[self.tris[t][k]].y * w[k]).sum()
    }
    fn add(&mut self, p: DVec3) {
        let (t, _) = self.find(p.x, p.z);
        let n = self.at.len();
        self.at.push(p);
        // On an edge both triangles beside it are split.
        let old = self.tris[t];
        let flat = |a: usize, b: usize| Self::side(self.at[a], self.at[b], p).abs() < 1e-6 * (self.at[a] - self.at[b]).length().max(1.0);
        let on = (0..3).find(|&k| flat(old[k], old[(k + 1) % 3]));
        let mut line = vec![];
        if let Some(k) = on {
            let (a, b) = (old[k], old[(k + 1) % 3]);
            let sharing: Vec<usize> = (0..self.tris.len()).filter(|&i| self.tris[i].contains(&a) && self.tris[i].contains(&b)).collect();
            for i in sharing {
                let t = self.tris[i];
                self.tris[i] = t.map(|v| if v == a { n } else { v });
                self.tris.push(t.map(|v| if v == b { n } else { v }));
                let c = t.into_iter().find(|v| *v != a && *v != b).unwrap();
                line.extend([(a, c), (b, c)]);
            }
        } else {
            self.tris[t] = [old[0], old[1], n];
            self.tris.extend([[old[1], old[2], n], [old[2], old[0], n]]);
            line.extend([(old[0], old[1]), (old[1], old[2]), (old[2], old[0])]);
        }
        while let Some((a, b)) = line.pop() {
            let both: Vec<usize> = (0..self.tris.len()).filter(|&i| self.tris[i].contains(&a) && self.tris[i].contains(&b)).collect();
            let [i, j] = both[..] else { continue };
            let other = |i: usize| self.tris[i].into_iter().find(|v| *v != a && *v != b).unwrap();
            let (c, d) = (other(i), other(j));
            let corner = |c: usize| {
                let (u, v) = (self.at[a] - self.at[c], self.at[b] - self.at[c]);
                let (u, v) = (DVec3::new(u.x, 0.0, u.z), DVec3::new(v.x, 0.0, v.z));
                (u.dot(v) / (u.length() * v.length()).max(1e-12)).clamp(-1.0, 1.0).acos()
            };
            if corner(c) + corner(d) <= std::f64::consts::PI + 1e-9 {
                continue;
            }
            // `a` and `b` have to lie on both sides of the new edge, or a triangle would turn over.
            let (s, t) = (Self::side(self.at[c], self.at[d], self.at[a]), Self::side(self.at[c], self.at[d], self.at[b]));
            if s * t >= -1e-9 {
                continue;
            }
            let up = Self::side(self.at[self.tris[i][0]], self.at[self.tris[i][1]], self.at[self.tris[i][2]]) > 0.0;
            let turned = |t: [usize; 3]| if (Self::side(self.at[t[0]], self.at[t[1]], self.at[t[2]]) > 0.0) == up { t } else { [t[0], t[2], t[1]] };
            let (one, two) = (turned([c, d, a]), turned([d, c, b]));
            (self.tris[i], self.tris[j]) = (one, two);
            line.extend([(a, c), (a, d), (b, c), (b, d)].into_iter().filter(|e| *e != (a, b)));
            if line.len() > 4000 {
                return;
            }
        }
    }
}

/// How much of a zone lies under leaves high over the road.
fn woody(seen: &[Seen], top: &Field, road: f64) -> f64 {
    let mut leaves = vec![false; top.at.len()];
    for t in seen.iter().filter(|t| t.leaves) {
        under(&t.at, |i, y| leaves[i] |= y > road + AIR && y > top.at[i] - 1.0);
    }
    leaves.iter().filter(|l| **l).count() as f64 / leaves.len() as f64
}

/// Metres between two treetops, how far beside each other two of them have a gap between them, and how much higher than the wood
/// round it one stands.
const TOPS: f64 = 34.0;
const GAP: f64 = 95.0;
const OVER: f64 = 40.0;

/// Points for a wood, so that its upper edge is ragged: a low rim of it all round, the tops of its tall trees, and the gaps between them.
fn treetops(top: &Field, most: usize) -> Vec<DVec3> {
    let n = top.n;
    let place = |i: usize| top.middle(i);
    // The low wood: what a third of the squares round here lie under.
    let around = |x: i32, z: i32, r: i32, share: f64| {
        let mut v: Vec<f64> = (-r..=r).flat_map(|b| (-r..=r).map(move |a| (a, b))).map(|(a, b)| top.get(x + a, z + b)).collect();
        v.sort_by(f64::total_cmp);
        v[((v.len() - 1) as f64 * share) as usize]
    };
    let mut out = vec![];
    let inset = (28.0 / SQUARE) as i32;
    for k in 0..20 {
        let (side, t) = (k / 5, inset + (n - 1 - 2 * inset) * (k % 5) / 5);
        let [x, z] = [[t, inset], [n - 1 - inset, t], [n - 1 - t, n - 1 - inset], [inset, n - 1 - t]][side as usize];
        let [px, pz] = place((z * n + x) as usize);
        out.push(DVec3::new(px, around(x, z, 3, 0.5), pz));
    }
    // A top is as high as the mean of what lies within 6 m, so that no twig makes one.
    let mean = |i: usize| (-1..=1).flat_map(|b| (-1..=1).map(move |a| (a, b))).map(|(a, b)| top.get(i as i32 % n + a, i as i32 / n + b)).sum::<f64>() / 9.0;
    let mut order: Vec<(f64, usize)> = (0..top.at.len()).map(|i| (mean(i), i)).collect();
    order.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
    let mut tops: Vec<DVec3> = vec![];
    for (y, i) in order {
        let [x, z] = place(i);
        let free = tops.iter().all(|p| (p.x - x).hypot(p.z - z) > TOPS);
        if tops.len() < most * 2 / 5 && free && y > around(i as i32 % n, i as i32 / n, 9, 0.3) + OVER {
            tops.push(DVec3::new(x, y, z));
        }
    }
    let mut gaps: Vec<(f64, DVec3)> = vec![];
    for (i, a) in tops.iter().enumerate() {
        for b in &tops[i + 1..] {
            let (far, m) = ((a.x - b.x).hypot(a.z - b.z), (*a + *b) / 2.0);
            // Only between neighbours: no third one nearer to the middle.
            if far > GAP || tops.iter().any(|c| c != a && c != b && (c.x - m.x).hypot(c.z - m.z) < far / 2.0) {
                continue;
            }
            // The lowest place across the way from one to the other, near its middle.
            let to = |v: f64| (((v + HALF) / SQUARE).floor() as i32).clamp(0, n - 1);
            let (x, z) = (to(m.x), to(m.z));
            let near = (-2..=2).flat_map(|b| (-2..=2).map(move |a| (x + a, z + b))).filter(|p| (0..n).contains(&p.0) && (0..n).contains(&p.1));
            let Some((x, z)) = near.min_by(|p, q| top.get(p.0, p.1).total_cmp(&top.get(q.0, q.1))) else { continue };
            let [px, pz] = place((z * n + x) as usize);
            let y = around(x, z, 1, 0.5);
            gaps.push((a.y.min(b.y) - y, DVec3::new(px, y, pz)));
        }
    }
    gaps.sort_by(|a, b| b.0.total_cmp(&a.0));
    out.extend(tops);
    out.extend(gaps.into_iter().map(|g| g.1));
    out.truncate(most);
    out
}

/// What the new record is like, for a report.
#[derive(Clone, Debug, Default)]
pub struct Told {
    pub points: usize,
    pub tris: usize,
    pub border: usize,
    pub lumps: usize,
    pub floating: usize,
    /// Share of the squares over which there is no ground at all.
    pub hollow: f64,
    /// The most metres it stands above the zone within 8 m, before it is rounded.
    pub above: f64,
    /// Share of it under leaves high over the road.
    pub leaves: f64,
    pub wood: bool,
}

impl std::fmt::Display for Told {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let what = if self.wood { "a wood" } else { "a hill" };
        write!(f, "{what} of {} points and {} triangles, {} floating rocks of {}, at most {:.1} m over the zone", self.points, self.tris, self.lumps, self.floating, self.above)
    }
}

/// The calm record of a zone. `old` is the one in its file: its border stays, point for point, and its place in the grid.
pub fn calm(z: &ZoneFile<'_>, old: &FarRecord) -> Result<(FarRecord, Told), String> {
    let seen: Vec<Seen> = cut(z, CUT, true)?.into_iter().filter(|t| !t.moves).collect();
    // The border is the old one's, point for point: the zones beside it and its own finer steps meet it there.
    let used: BTreeSet<u32> = old.triangles().iter().flat_map(|&t| unpack_far_triangle(t).0).collect();
    let all = old.points();
    let places: Vec<(DVec3, Point)> = used.iter().map(|&v| (Vec3::from(old.position(&all[v as usize])).as_dvec3(), all[v as usize])).collect();
    let reach = places.iter().map(|p| p.0.x.abs().max(p.0.z.abs())).fold(0.0, f64::max);
    let near = |v: f64| (v.abs() - reach).abs() < 0.05;
    let border: Vec<(DVec3, Point)> = places.into_iter().filter(|(p, _)| near(p.x) || near(p.z)).collect();
    let mut road: Vec<f64> = border.iter().map(|p| p.0.y).collect();
    road.sort_by(f64::total_cmp);
    let road = *road.get(road.len() / 2).ok_or("a far record without a border")?;
    let (rocks, mut top) = part(&seen, Field::new(0.0).n, road);
    let mut told = Told { floating: rocks.len(), ..Default::default() };
    // Where a third of a zone has no ground, what stands high is a rock that lost its underside, not a hill.
    let groundless = top.at.iter().filter(|y| **y == f64::MIN).count() * 3 > top.at.len();
    if groundless {
        top.at.iter_mut().filter(|y| **y > road + AIR).for_each(|y| *y = f64::MIN);
    }
    let bare: Vec<bool> = top.at.iter().map(|y| *y == f64::MIN).collect();
    told.hollow = bare.iter().filter(|b| **b).count() as f64 / bare.len() as f64;
    // Over a hole it's as high as the lowest beside it.
    let mut left = bare.clone();
    while left.contains(&true) && left.contains(&false) {
        let (was, open) = (top.clone(), left.clone());
        for i in (0..open.len()).filter(|&i| open[i]) {
            let (x, z) = (i as i32 % top.n, i as i32 / top.n);
            let beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(|[a, b]| was.get(x + a, z + b));
            if let Some(y) = beside.into_iter().filter(|y| *y > f64::MIN).min_by(f64::total_cmp) {
                (top.at[i], left[i]) = (y, false);
            }
        }
    }
    let mut net = Net { at: vec![], tris: vec![] };
    for [x, z] in [[-1.0, -1.0], [1.0, -1.0], [1.0, 1.0], [-1.0, 1.0]] {
        let c = border.iter().min_by(|a, b| {
            let d = |p: &DVec3| (p.x - x * reach).hypot(p.z - z * reach);
            d(&a.0).total_cmp(&d(&b.0))
        });
        net.at.push(c.ok_or("a far record without a border")?.0);
    }
    if (0..4).any(|i| !near(net.at[i].x) || !near(net.at[i].z)) {
        return Err("a far record without its four corners".into());
    }
    net.tris = vec![[0, 1, 2], [0, 2, 3]];
    // Two at one place, one below the other, are a wall there. The upper one counts.
    let mut rim: Vec<DVec3> = border.iter().map(|b| b.0).collect();
    rim.sort_by(|a, b| (a.x, a.z, -a.y).partial_cmp(&(b.x, b.z, -b.y)).unwrap());
    rim.dedup_by(|a, b| (a.x - b.x).abs() < 0.01 && (a.z - b.z).abs() < 0.01);
    let floor = road - DEEP;
    top.at.iter_mut().for_each(|y| *y = y.max(floor));
    told.leaves = woody(&seen, &top, road);
    let wood = told.leaves > WOOD;
    // A wood's edge and floating rocks need more than a hill does.
    let most = if wood || groundless { format::world::FAR_TRIANGLES } else { old.header.triangle_count as usize };
    let fill = if wood { 1 } else { FILL };
    let wide = top.spread(fill, false);
    let calm = wide.spread(fill, true).without_small(FEW).turned().without_small(FEW).turned();

    for p in rim {
        if !net.at.iter().any(|q| (q.x - p.x).abs() < 0.01 && (q.z - p.z).abs() < 0.01) {
            net.add(p);
        }
    }
    told.border = net.at.len();
    let fixed = net.at.len();
    told.wood = wood;

    // Only where one sees it float: over the road and over the land under it.
    let high = net.at[..fixed].iter().map(|p| p.y).fold(f64::MIN, f64::max);
    let free = |r: &Vec<Hang>| r.iter().filter(|h| h.low > calm.at[h.square].max(high) + AIR / 2.0).count() * 10 > r.len() * 8;
    let mut lumps: Vec<&Vec<Hang>> = rocks.iter().filter(|r| free(r)).collect();
    let base = net.tris.len();
    lumps.truncate((most.saturating_sub(base) * 7 / 10 / LUMP[1]).min((format::world::FAR_POINTS - fixed) * 6 / 10 / LUMP[0]));
    let room = most.saturating_sub(base + lumps.len() * LUMP[1]) / 2;
    let room = room.min(format::world::FAR_POINTS - fixed - lumps.len() * LUMP[0]);
    if wood {
        for p in treetops(&wide, room * 9 / 10) {
            if !net.at.iter().any(|q| (p.x - q.x).hypot(p.z - q.z) < NEAR) {
                net.add(p);
            }
        }
    }
    while net.at.len() < fixed + room {
        let off = Field { n: calm.n, at: (0..calm.at.len()).map(|i| calm.middle(i)).zip(&calm.at).map(|([x, z], y)| y - net.height(x, z)).collect() };
        let mut worst = (1.0, None);
        for i in 0..calm.at.len() {
            let [x, z] = calm.middle(i);
            if net.at.iter().any(|p| (p.x - x).hypot(p.z - z) < NEAR) {
                continue;
            }
            let (a, b) = (i as i32 % calm.n, i as i32 / calm.n);
            let sum: f64 = (0..(2 * BROAD + 1).pow(2)).map(|k| off.get(a + k % (2 * BROAD + 1) - BROAD, b + k / (2 * BROAD + 1) - BROAD)).sum();
            let much = (sum / (2 * BROAD + 1).pow(2) as f64).abs() + 0.2 * off.at[i].abs();
            if much > worst.0 {
                worst = (much, Some(DVec3::new(x, calm.at[i], z)));
            }
        }
        let Some(p) = worst.1 else { break };
        net.add(p);
    }
    // Nowhere above the zone, nor under its floor.
    let bound = if wood { top.spread(FILL, false) } else { wide.clone() };
    for _ in 0..600 {
        let mut lower = vec![0.0f64; net.at.len()];
        for i in 0..bound.at.len() {
            let [x, z] = bound.middle(i);
            let (t, w) = net.find(x, z);
            let t = net.tris[t];
            let over = (0..3).map(|k| net.at[t[k]].y * w[k]).sum::<f64>() - bound.at[i];
            let free: f64 = (0..3).filter(|&k| t[k] >= fixed && net.at[t[k]].y > floor).map(|k| w[k] * w[k]).sum();
            if over > 0.25 && free > 0.01 {
                for k in (0..3).filter(|&k| t[k] >= fixed && net.at[t[k]].y > floor) {
                    lower[t[k]] = lower[t[k]].max((over * w[k] / free).min(over));
                }
            }
        }
        if lower.iter().all(|l| *l == 0.0) {
            break;
        }
        net.at.iter_mut().zip(&lower).for_each(|(p, l)| p.y = (p.y - l * 0.7).max(floor.min(p.y)));
    }
    for i in 0..bound.at.len() {
        let [x, z] = bound.middle(i);
        told.above = told.above.max(net.height(x, z) - bound.at[i]);
    }

    let mut tris: Vec<[usize; 3]> = net.tris.clone();
    let mut at = net.at.clone();
    let ground_points = at.len();
    for rock in &lumps {
        let field = Field::new(0.0);
        let there: BTreeMap<usize, &Hang> = rock.iter().map(|h| (h.square, h)).collect();
        let n = rock.len() as f64;
        let [cx, cz] = [0, 1].map(|k| rock.iter().map(|h| field.middle(h.square)[k]).sum::<f64>() / n);
        let is = |x: f64, z: f64| {
            let [a, b] = [x, z].map(|v| ((v + HALF) / SQUARE).floor() as i32);
            let inside = (0..field.n).contains(&a) && (0..field.n).contains(&b);
            inside.then(|| there.get(&((b * field.n + a) as usize))).flatten()
        };
        let part = |mut v: Vec<f64>, share: f64| {
            v.sort_by(f64::total_cmp);
            v[((v.len() - 1) as f64 * share) as usize]
        };
        let high = part(rock.iter().map(|h| h.high).collect(), 0.7);
        let low = part(rock.iter().map(|h| h.low).collect(), 0.05).min(high - 1.0);
        let first = at.len();
        for k in 0..4 {
            let (s, c) = (k as f64 * std::f64::consts::TAU / 4.0 + 0.4).sin_cos();
            let mut r = SQUARE;
            while is(cx + c * (r + SQUARE), cz + s * (r + SQUARE)).is_some() {
                r += SQUARE;
            }
            at.push(DVec3::new(cx + c * r, low + (high - low) * 0.75, cz + s * r));
        }
        at.push(DVec3::new(cx, high, cz));
        at.push(DVec3::new(cx, low, cz));
        for k in 0..4 {
            let (a, b) = (first + k, first + (k + 1) % 4);
            tris.push([a, b, first + 4]);
            tris.push([b, a, first + 5]);
        }
    }
    told.lumps = lumps.len();

    // Every triangle looks up or out.
    for (i, t) in tris.iter_mut().enumerate() {
        let n = (at[t[1]] - at[t[0]]).cross(at[t[2]] - at[t[0]]);
        let out = if i < net.tris.len() {
            n.y
        } else {
            let first = ground_points + (i - net.tris.len()) / LUMP[1] * LUMP[0];
            let middle = at[first..first + LUMP[0]].iter().sum::<DVec3>() / LUMP[0] as f64;
            n.dot((at[t[0]] + at[t[1]] + at[t[2]]) / 3.0 - middle)
        };
        if out < 0.0 {
            t.swap(1, 2);
        }
    }
    let mut normal = vec![DVec3::ZERO; at.len()];
    for t in &tris {
        let n = (at[t[1]] - at[t[0]]).cross(at[t[2]] - at[t[0]]);
        t.iter().for_each(|&v| normal[v] += n);
    }

    // The zone's colour and light by how much of it there is, but nothing of what lies under its border.
    let floor = net.at[..fixed].iter().map(|p| p.y).fold(f64::MAX, f64::min) as f32 - 1.0;
    let list: Vec<(Vec3, f32, Vec3, [f32; 2], f32)> = (seen.iter().map(|t| {
        let area = (t.at[1] - t.at[0]).cross(t.at[2] - t.at[0]).length() / 2.0;
        ((t.at[0] + t.at[1] + t.at[2]) / 3.0, area, (t.color[0] + t.color[1] + t.color[2]) / 3.0, t.light, t.ground)
    }))
    .filter(|t| t.0.y > floor && t.1 > 0.0)
    .collect();
    let about = |x: f64, y: f64, z: f64, wide: f32| {
        let (mut c, mut l, mut g, mut sum) = (Vec3::ZERO, [0f32; 2], 0f32, 0f32);
        for t in &list {
            let w = (-(t.0 - Vec3::new(x as f32, y as f32, z as f32)).length_squared() / (2.0 * wide * wide)).exp() * t.1;
            if w > 0.0 {
                (c, l, g, sum) = (c + t.2 * w, [0, 1].map(|k| l[k] + t.3[k] * w), g + t.4 * w, sum + w);
            }
        }
        if sum > 0.0 { (c / sum, l.map(|v| v / sum), g / sum) } else { (Vec3::from(old.header.average), [0.7, 0.8], 0.0) }
    };
    let whole = about(0.0, 0.0, 0.0, 1e6);

    let mut r: FarRecord = bytemuck::Zeroable::zeroed();
    let (h, step) = (&old.header, 2f64.powi(-old.header.grid_log2));
    if at.len() > format::world::FAR_POINTS || tris.len() > most.min(format::world::FAR_TRIANGLES) {
        return Err(format!("{} points and {} triangles are too many", at.len(), tris.len()));
    }
    let mut ball: Vec<[f64; 4]> = vec![];
    for (i, p) in at.iter().enumerate() {
        let q: [f64; 3] = [p.x - h.origin[0] as f64, p.y - h.origin[1] as f64, p.z - h.origin[2] as f64].map(|v| (v / step).round().clamp(0.0, 262_143.0));
        let mut o = Point::default();
        // A border's point stays what it was: the same place, the same look.
        let was = border.iter().filter(|b| i < fixed && (b.0 - *p).length() < 0.02).map(|b| b.1).next();
        o.set_pos(was.map_or(q.map(|v| v as u32), |w| w.pos()));
        let (c, l, g) = about(p.x, p.y, p.z, 25.0);
        let [cr, cg, cb] = c.to_array().map(encode_channel);
        o.set_color([cr, cg, cb, 0]);
        o.set_light(l.map(|v| (v * 255.0).round() as u8));
        o.set_normal(encode_normal(normal[i].normalize_or(DVec3::Y).as_vec3().to_array()));
        o.set_uv([(g.clamp(0.0, 1.0) * 65535.0).round() as u16, 0]);
        o.set_target(i as u32);
        r.points[i] = o;
        let [x, y, z] = o.pos().map(|v| v as f64 * step);
        ball.push([x + h.origin[0] as f64, y + h.origin[1] as f64, z + h.origin[2] as f64, 0.0]);
    }
    // In the space and with the marks that most of the old one had.
    let mut marks: BTreeMap<(u32, u32), usize> = BTreeMap::new();
    old.triangles().iter().for_each(|&t| *marks.entry((unpack_far_triangle(t).1, t & format::world::FAR_TRI_UNLIT)).or_default() += 1);
    let mark = marks.iter().max_by_key(|m| *m.1).map_or((0, 0), |m| *m.0);
    for (i, t) in tris.iter().enumerate() {
        r.triangles[i] = pack_far_triangle(t.map(|v| v as u32), mark.0, mark.1);
    }
    (told.points, told.tris) = (at.len(), tris.len());
    r.header = FarHeader { point_count: at.len() as u16, triangle_count: tris.len() as u16, average: whole.0.to_array(), sphere: sphere_around(&ball).map(|v| v as f32), ..*h };
    r.check().map_err(|e| e.to_string())?;
    Ok((r, told))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn field(f: impl Fn(f64, f64) -> f64) -> Field {
        let mut out = Field::new(0.0);
        for i in 0..out.at.len() {
            let [x, z] = out.middle(i);
            out.at[i] = f(x, z);
        }
        out
    }

    #[test]
    fn a_mast_goes_and_a_long_wall_stays() {
        let f = field(|x, z| if x.abs() < 8.0 && z.abs() < 8.0 { 90.0 } else if (200.0..205.0).contains(&x) { 30.0 } else { 1.0 });
        let out = f.without_small(FEW);
        let at = |x: f64, z: f64| out.get(((x + HALF) / SQUARE) as i32, ((z + HALF) / SQUARE) as i32);
        assert_eq!((at(1.0, 1.0), at(202.0, 100.0), at(-100.0, 9.0)), (1.0, 30.0, 1.0));
        assert!(out.at.iter().zip(&f.at).all(|(a, b)| a <= b), "higher than before");
    }

    #[test]
    fn a_net_has_no_holes_and_nothing_twice() {
        let p = |x: f64, z: f64| DVec3::new(x, 0.0, z);
        let mut n = Net { at: vec![p(-100.0, -100.0), p(100.0, -100.0), p(100.0, 100.0), p(-100.0, 100.0)], tris: vec![[0, 1, 2], [0, 2, 3]] };
        // On an edge, on the border, and wherever.
        for k in 0..60 {
            let (x, z) = [(k as f64 * 3.0 - 90.0, k as f64 * 3.0 - 90.0), (k as f64 * 3.0 - 95.0, -100.0), ((k * 37 % 190) as f64 - 95.0, (k * 71 % 190) as f64 - 94.5)][k % 3];
            n.add(p(x, z));
        }
        let area: f64 = n.tris.iter().map(|t| Net::side(n.at[t[0]], n.at[t[1]], n.at[t[2]]) / 2.0).sum();
        assert!((area - 40_000.0).abs() < 1e-6, "{area}");
        assert!(n.tris.iter().all(|t| Net::side(n.at[t[0]], n.at[t[1]], n.at[t[2]]) > 0.0), "one is turned over");
        assert_eq!(n.tris.len(), 2 * n.at.len() - 2 - n.at.iter().filter(|p| p.x.abs() == 100.0 || p.z.abs() == 100.0).count());
    }

    fn slab(out: &mut Vec<Seen>, x: [f32; 2], y: [f32; 2], z: [f32; 2]) {
        for (y, up) in [(y[0], false), (y[1], true)] {
            let q = [[x[0], z[0]], [x[0], z[1]], [x[1], z[1]], [x[1], z[0]]].map(|[x, z]| Vec3::new(x, y, z));
            for t in [[0, 1, 2], [0, 2, 3]] {
                let mut at = t.map(|k| q[k]);
                if !up {
                    at.swap(1, 2);
                }
                out.push(Seen { at, color: [Vec3::ONE; 3], light: [1.0; 2], ground: 0.0, moves: false, leaves: false });
            }
        }
    }

    #[test]
    fn a_rock_in_the_air_is_no_land_and_a_rope_is_nothing() {
        let mut s = vec![];
        slab(&mut s, [-280.0, 280.0], [-5.0, 0.0], [-280.0, 280.0]);
        slab(&mut s, [50.0, 100.0], [80.0, 110.0], [50.0, 100.0]);
        slab(&mut s, [-250.0, 50.0], [90.0, 91.0], [70.0, 73.0]);
        let (rocks, top) = part(&s, Field::new(0.0).n, 0.0);
        assert_eq!(rocks.len(), 1);
        assert!(rocks[0].len() > 100 && rocks[0].iter().all(|h| (h.low - 80.0).abs() < 1e-6 && (h.high - 110.0).abs() < 1e-6));
        assert!(top.at.iter().all(|y| *y < 1e-6), "a rock or a rope counts as land");
    }
}
