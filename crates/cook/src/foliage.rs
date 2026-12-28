//! Leaves that come as numbers (`Mesh::foliage` of a pack): their steps, and which leaf of a finished file is which.
//!
//! A leaf drops from its fine form to four points at 20 m. From 80 m on every second one stands for two, from 160 m
//! every fourth for four: of two neighbours the larger stays, takes the other's area on and has the mean of both colours. The
//! other shrinks into it. Stems go the same way: at 60 m each is straight, and from 120 m on there are fewer.
//!
//! What comes out follows from the pack alone, to the last number. So `renew` makes it once more, finds each group of the
//! file in it and stores the numbers in place of the points, after it has held the one against the other.

use crate::dag::{Dag, GroupOut};
use crate::mesh::{Cluster, Grid, Vert, morton, pack_normal, sphere_around};
use crate::wspack::{Pack, Result};
use format::leaves::{Corner, LONG_STEPS, Leaf, MAX_CORNERS, MAX_KINDS, MOST, PLACE, Said, Stem, part, tube};
use format::point::{decode_glow, encode_glow};
use format::{MAX_CLUSTER_POINTS, MAX_CLUSTER_TRIANGLES, NEVER, NONE};
use glam::{DVec3, Vec3};
use rustc_hash::FxHashMap;

/// Metres of error with which the fine form goes, then the plain one, then the half: seen from 1,000 times as far. Each is at least twice the
/// one before: a file whose steps are closer is refused.
const STEPS: [f32; 3] = [0.02, 0.08, 0.16];
/// The same for stems, whose plain form is straight.
const STEM_STEPS: [f32; 3] = [0.06, 0.12, 0.24];
/// Log2 of the metres that places count in, by step: what `round::unit` says for what stands for the step before.
const UNITS: [i8; 4] = [-10, -9, -7, -6];
/// Leaves in a group with the fine form, and with the plain one.
const FINE: usize = 252;
const PLAIN: usize = 512;
/// Groups of plain leaves whose halves are one group.
const JOINED: usize = 3;
/// Most clusters in a group.
const FULL: usize = 60;
/// Leaves of a mesh at most: a quarter of them has to fit its last group.
pub const MOST_LEAVES: usize = 3600;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Form {
    /// Points of a leaf.
    pub points: usize,
    /// Of all kinds, one after another.
    pub corners: Vec<Corner>,
    pub triangles: Vec<[u8; 3]>,
}
impl Form {
    pub fn of(&self, kind: u8) -> &[Corner] {
        &self.corners[kind as usize * self.points..][..self.points]
    }
    /// How many leaves a cluster holds.
    pub fn together(&self) -> usize {
        (MAX_CLUSTER_POINTS / self.points).min(MAX_CLUSTER_TRIANGLES / self.triangles.len())
    }
}

/// The leaves of one mesh.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Plant {
    pub fine: Form,
    pub plain: Form,
    /// Each with whether it has the fine form.
    pub leaves: Vec<(Leaf, bool)>,
    /// They are stems: `format::leaves::tube`.
    pub tubes: bool,
}

/// What a leaf becomes: a leaf of a cluster of the group above, or one point of it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Goes {
    pub cluster: u16,
    pub leaf: u8,
    pub point: Option<u8>,
}
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Tuft {
    pub leaves: Vec<Leaf>,
    /// The finer group that it stands for.
    pub source: Option<usize>,
    /// By leaf. Empty in the last group.
    pub goes: Vec<Goes>,
}
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Bunch {
    /// 0 fine, 1 plain, 2 half, 3 a quarter.
    pub step: usize,
    pub tufts: Vec<Tuft>,
    /// The group above.
    pub above: Option<usize>,
    pub tubes: bool,
}
impl Bunch {
    pub fn unit(&self) -> i8 {
        if self.tubes { UNITS[0] } else { UNITS[self.step] }
    }
    pub fn form<'a>(&self, p: &'a Plant) -> &'a Form {
        if self.step == 0 { &p.fine } else { &p.plain }
    }
}

impl Plant {
    pub fn read(pack: &Pack, mesh: usize) -> Result<Option<Self>> {
        let m = &pack.json.meshes[mesh];
        let Some(f) = &m.foliage else { return Ok(None) };
        let what = format!("meshes[{mesh}] ({}).foliage", m.name);
        let form = |f: &crate::wspack::LeafForm| -> Result<Form> {
            let list = pack.vectors::<6>(f.corners, &format!("{what}.corners"))?;
            let n = f.points;
            let near = |v: f32, by: f32| (v * by).round().clamp(-32_768.0, 32_767.0) as i16;
            let corners = list.iter().map(|c| Corner {
                along: near(c[0], 16_384.0),
                across: near(c[1], 16_384.0),
                side: c[2] as i8,
                uv: [near(c[3], 4096.0), near(c[4], 4096.0)],
                to: c[5] as u8,
            });
            let triangles = f.triangles.as_chunks::<3>().0.to_vec();
            let good = (3..=MAX_CORNERS).contains(&n)
                && list.len() % n == 0
                && (1..=MAX_KINDS).contains(&(list.len() / n))
                && list.iter().all(|c| (-1.0..=1.0).contains(&c[2]) && c[5] >= 0.0 && (c[5] as usize) < MAX_CORNERS)
                && !triangles.is_empty()
                && triangles.len() * 3 == f.triangles.len()
                && triangles.len() <= MAX_CLUSTER_TRIANGLES
                && triangles.iter().flatten().all(|&v| (v as usize) < n);
            if good { Ok(Form { points: n, corners: corners.collect(), triangles }) } else { Err(format!("{what}: a form that no leaf can have")) }
        };
        let (fine, mut plain) = (form(&f.fine)?, form(&f.plain)?);
        let kinds = plain.corners.len() / plain.points;
        // A plain leaf becomes another plain one, point by point.
        let n = plain.points;
        plain.corners.iter_mut().enumerate().for_each(|(i, c)| c.to = (i % n) as u8);
        let rows = pack.vectors::<20>(f.rows, &format!("{what}.rows"))?;
        if fine.corners.len() / fine.points != kinds || fine.corners.iter().any(|c| c.to as usize >= plain.points) {
            return Err(format!("{what}: its forms have other kinds"));
        }
        let most = MOST_LEAVES.min(FULL * 4 * plain.together());
        if rows.is_empty() || rows.len() > most {
            return Err(format!("{what}: {} leaves; 1 to {most} may be in a mesh", rows.len()));
        }
        if rows.iter().any(|r| r[10] < 0.0 || r[10] as usize >= kinds || r[..3].iter().any(|v| v.abs() > 4000.0)) {
            return Err(format!("{what}: a leaf of a kind that there isn't, or too far from its middle"));
        }
        if f.tubes {
            let far = |r: &[f32; 20]| r[3..9].iter().any(|v| v.abs() > tube::FAR) || !(0.0..=tube::THICKEST).contains(&r[9]) || r[10] != 0.0;
            if rows.iter().any(far) || [&fine, &plain].iter().any(|f| f.corners.iter().any(|c| c.along < 0)) {
                return Err(format!("{what}: a stem longer than {} m or thicker than {} m", tube::FAR, tube::THICKEST));
            }
            let stem = |r: &[f32; 20]| Stem { at: [r[0], r[1], r[2]], mid: [r[3], r[4], r[5]], end: [r[6], r[7], r[8]], thick: r[9], turn: r[15], color: [r[11], r[12], r[13], r[14]] };
            let leaves = rows.iter().map(|r| (Leaf::stem(&stem(r)), r[19] > 0.5)).collect();
            return Ok(Some(Self { leaves, fine, plain, tubes: true }));
        }
        let leaves = rows.iter().map(|r| {
            let s = Said {
                at: [r[0], r[1], r[2]],
                yaw: r[3],
                rise: r[4],
                droop: r[5],
                roll: r[6],
                fold: r[7],
                long: r[8],
                wide: r[9],
                kind: r[10] as u8,
                color: [r[11], r[12], r[13], r[14]],
                out: [r[15], r[16], r[17]],
                round: r[18],
            };
            (Leaf::nearest(&s), r[19] > 0.5)
        });
        Ok(Some(Self { leaves: leaves.collect(), fine, plain, tubes: false }))
    }

    /// Its middle in metres and its area, with the plain form.
    fn measure(&self, l: &Leaf) -> (Vec3, f32) {
        let (b, c) = (l.bent(self.tubes), self.plain.of(l.parts[part::KIND]));
        let foot = Vec3::from(l.at.map(|v| v as f32 * PLACE));
        let p: Vec<Vec3> = c.iter().map(|c| foot + Vec3::from(b.corner(c).0)).collect();
        let area = self.plain.triangles.iter().map(|t| {
            let [a, b, c] = t.map(|v| p[v as usize]);
            (b - a).cross(c - a).length() / 2.0
        });
        (p.iter().sum::<Vec3>() / p.len() as f32, area.sum())
    }

    /// One leaf for two: the larger, with the area of both.
    fn one_of(&self, a: &Leaf, b: &Leaf) -> (Leaf, bool) {
        let ((ma, sa), (mb, sb)) = (self.measure(a), self.measure(b));
        let first = sa >= sb;
        let (mut out, other, mid, own, more) = if first { (*a, b, ma, sa, sb) } else { (*b, a, mb, sb, sa) };
        if self.tubes {
            // (a stem stays as long as it is, and grows thicker)
            let thick = &mut out.parts[tube::THICK];
            *thick = (*thick as f32 * (1.0 + more / own.max(1e-9)).min(2.0)).round() as u8;
        } else {
            let grown = ((own + more) / own.max(1e-9)).sqrt().min(2.0);
            let long = &mut out.parts[part::LONG];
            *long = (*long + (grown.log2() * LONG_STEPS).round() as u8).min(MOST[part::LONG]);
        }
        if out.parts[part::KIND] == other.parts[part::KIND] {
            let share = more / (own + more);
            for k in part::RED..=part::FOURTH {
                // The first three are square roots.
                let of = |l: &Leaf| (l.parts[k] as f32).powi(if k < part::FOURTH { 2 } else { 1 });
                let v = of(&out) * (1.0 - share) + of(other) * share;
                out.parts[k] = (if k < part::FOURTH { v.sqrt() } else { v }).round() as u8;
            }
        }
        // It grows about its middle and not from its stem.
        let moved = mid - self.measure(&out).0;
        out.at = [0, 1, 2].map(|k| out.at[k] + (moved[k] / PLACE).round() as i32);
        (out, first)
    }

    /// All groups, finer ones first.
    pub fn bunches(&self) -> Vec<Bunch> {
        let code = |l: &Leaf| morton(DVec3::from(l.at.map(|v| ((v >> 3) + (1 << 17)) as f64)));
        let mut all = self.leaves.clone();
        all.sort_by_key(|(l, fine)| (code(l), l.at, l.parts, *fine));
        let mut out: Vec<Bunch> = Vec::new();
        // Puts leaves into clusters of one group. Tells where each went.
        let fill = |tufts: &mut Vec<Tuft>, list: &[Leaf], source: Option<usize>, together: usize| -> Vec<Goes> {
            let mut went = Vec::with_capacity(list.len());
            for c in list.chunks(together) {
                went.extend((0..c.len()).map(|i| Goes { cluster: tufts.len() as u16, leaf: i as u8, point: None }));
                tufts.push(Tuft { leaves: c.to_vec(), source, goes: vec![] });
            }
            went
        };
        let send = |b: &mut Bunch, to: &[Goes], above: usize| {
            b.above = Some(above);
            let mut to = to.iter().copied();
            for t in &mut b.tufts {
                t.goes = to.by_ref().take(t.leaves.len()).collect();
            }
        };
        // Pairs of neighbours, in the order that these leaves have in their group, become one each.
        let halve = |list: &[Leaf]| -> (Vec<Leaf>, Vec<(usize, Option<u8>)>) {
            let mut order: Vec<usize> = (0..list.len()).collect();
            order.sort_by_key(|&i| (code(&list[i]), i));
            let (mut kept, mut to) = (Vec::new(), vec![(0, None); list.len()]);
            for pair in order.chunks(2) {
                let n = kept.len();
                let &[a, b] = pair else {
                    kept.push(list[pair[0]]);
                    to[pair[0]] = (n, None);
                    continue;
                };
                let (one, first) = self.one_of(&list[a], &list[b]);
                let (stays, ends) = if first { (a, b) } else { (b, a) };
                let (mid, bent, foot) = (self.measure(&list[ends]).0, one.bent(self.tubes), Vec3::from(one.at.map(|v| v as f32 * PLACE)));
                let off = |c: &Corner| (foot + Vec3::from(bent.corner(c).0)).distance_squared(mid);
                let near = self.plain.of(one.parts[part::KIND]).iter().enumerate().min_by(|a, b| off(a.1).total_cmp(&off(b.1)));
                to[stays] = (n, None);
                to[ends] = (n, Some(near.map_or(0, |n| n.0 as u8)));
                kept.push(one);
            }
            (kept, to)
        };
        let flat = |b: &Bunch| -> Vec<Leaf> { b.tufts.iter().flat_map(|t| t.leaves.iter().copied()).collect() };

        let mut plain = Vec::new();
        let (fits, joined) = if self.tubes { (PLAIN.min(FULL * self.plain.together()), 2) } else { (PLAIN, JOINED) };
        for chunk in all.chunks(fits) {
            let fine: Vec<Leaf> = chunk.iter().filter(|l| l.1).map(|l| l.0).collect();
            let rest: Vec<Leaf> = chunk.iter().filter(|l| !l.1).map(|l| l.0).collect();
            let mut b = Bunch { step: 1, tubes: self.tubes, ..Default::default() };
            let first = out.len();
            let above = first + fine.len().div_ceil(FINE);
            for part in fine.chunks(FINE) {
                let mut f = Bunch { tubes: self.tubes, ..Default::default() };
                fill(&mut f.tufts, part, None, self.fine.together());
                let went = fill(&mut b.tufts, part, Some(out.len()), self.plain.together());
                send(&mut f, &went, above);
                out.push(f);
            }
            fill(&mut b.tufts, &rest, None, self.plain.together());
            plain.push(out.len());
            out.push(b);
        }
        // Every group of one step hands its half on to the group above.
        let join = |list: &[usize], step: usize, out: &mut Vec<Bunch>| {
            let above = out.len();
            let mut b = Bunch { step, tubes: self.tubes, ..Default::default() };
            for &g in list {
                let (kept, to) = halve(&flat(&out[g]));
                let went = fill(&mut b.tufts, &kept, Some(g), self.plain.together());
                let to: Vec<Goes> = to.iter().map(|&(n, point)| Goes { point, ..went[n] }).collect();
                send(&mut out[g], &to, above);
            }
            out.push(b);
            above
        };
        let half: Vec<usize> = plain.chunks(joined).map(|l| join(l, 2, &mut out)).collect();
        join(&half, 3, &mut out);
        out
    }

    /// The box round all points of all steps, in metres.
    pub fn bounds(&self, all: &[Bunch]) -> (Vec3, Vec3) {
        let mut b = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        for g in all {
            let step = 2f32.powi(g.unit() as i32);
            for l in g.tufts.iter().flat_map(|t| &t.leaves) {
                let bent = l.bent(self.tubes);
                for c in g.form(self).of(l.parts[part::KIND]) {
                    let p = Vec3::from(bent.point(c, g.unit()).0.map(|v| v as f32)) * step;
                    b = (b.0.min(p), b.1.max(p));
                }
            }
        }
        b
    }

    /// By kind what `Leaves::dyes` says, from the baked look of its triangles: `seen` has a place on the picture, the
    /// baked colour there and the author's. `unlit`: the baked colour is finished light, which nothing falls on any more,
    /// so all of it has to glow.
    pub fn dyes(&self, seen: impl Iterator<Item = ([i32; 2], [f32; 3], [f32; 3])>, unlit: bool) -> Vec<[u8; 4]> {
        let mut kinds: FxHashMap<[i32; 2], usize> = FxHashMap::default();
        for f in [&self.fine, &self.plain] {
            kinds.extend(f.corners.iter().enumerate().map(|(i, c)| (c.uv.map(i32::from), i / f.points)));
        }
        let mut sums = vec![[[0f64; 3]; 2]; self.plain.corners.len() / self.plain.points];
        for (uv, baked, author) in seen {
            let Some(&k) = kinds.get(&uv) else { continue };
            for c in 0..3 {
                sums[k][0][c] += baked[c] as f64;
                sums[k][1][c] += author[c] as f64;
            }
        }
        let share = |a: f64, b: f64| if b > 0.0 { ((a / b).clamp(0.0, 1.0).sqrt() * 255.0).round() as u8 } else { 255 };
        let dye = |s: &[[f64; 3]; 2]| {
            let glow = if unlit { (0..3).filter(|&c| s[1][c] > 0.0).map(|c| s[0][c] / s[1][c]).fold(0.0, f64::max) } else { 0.0 };
            // (as the file will have it: what is lost there is made good in the colour)
            let byte = encode_glow(glow as f32);
            let by = if unlit { (decode_glow(byte) as f64).max(1e-6) } else { 1.0 };
            [share(s[0][0], s[1][0] * by), share(s[0][1], s[1][1] * by), share(s[0][2], s[1][2] * by), byte]
        };
        sums.iter().map(dye).collect()
    }

    /// The steps as the rest of the cook has them. `number` gives a colour its place among the near points.
    pub fn dag(&self, all: &[Bunch], dyes: &[[u8; 4]], grid: Grid, surface: u32, mut number: impl FnMut([f32; 4]) -> u32) -> Result<Dag> {
        let mut verts: Vec<Vec<Vec<Vert>>> = Vec::with_capacity(all.len());
        for g in all {
            let step = 2f64.powi(g.unit() as i32);
            let mut tufts = Vec::with_capacity(g.tufts.len());
            for t in &g.tufts {
                let mut list = Vec::new();
                for l in &t.leaves {
                    let (bent, author) = (l.bent(self.tubes), l.author());
                    let near = number(author.map(|v| (v as f32 / 255.0).powi(2)));
                    let dye = dyes[l.parts[part::KIND] as usize];
                    let color = [0, 1, 2, 3].map(|k| if k < 3 { ((author[k] as u32 * dye[k] as u32 + 127) / 255) as u8 } else { dye[3] });
                    for c in g.form(self).of(l.parts[part::KIND]) {
                        let at = DVec3::from(bent.point(c, g.unit()).0.map(|v| v as f64)) * step;
                        let pos = grid.encode(at);
                        if grid.decode(pos) != at {
                            return Err(format!("a leaf at {at:?} has no place on its mesh's grid"));
                        }
                        let uv = c.uv.map(|v| v as i32);
                        list.push(Vert { pos, uv, color, normal: pack_normal(bent.corner(c).1.into()), light: [255; 2], near, surface });
                    }
                }
                tufts.push(list);
            }
            verts.push(tufts);
        }
        let steps = if self.tubes { STEM_STEPS } else { STEPS };
        let mut groups: Vec<GroupOut> = Vec::with_capacity(all.len());
        for (g, b) in all.iter().enumerate() {
            let form = b.form(self);
            let clusters: Vec<Cluster> = b.tufts.iter().zip(&verts[g]).map(|(t, v)| Cluster {
                verts: v.clone(),
                tris: (0..t.leaves.len()).flat_map(|i| form.triangles.iter().map(move |t| t.map(|v| v + (i * form.points) as u8))).collect(),
                surface,
                source: t.source.map_or(NONE, |s| s as u32),
                source_error: t.source.map_or(0.0, |s| groups[s].error),
                source_sphere: t.source.map_or([0.0; 4], |s| groups[s].sphere),
                own_error: t.source.map_or(0.0, |s| groups[s].error),
                leaves: vec![],
                crown: false,
                fine: self.tubes,
            }).collect();
            let targets = b.tufts.iter().enumerate().map(|(c, t)| {
                let Some(above) = b.above else { return verts[g][c].clone() };
                let ends = t.leaves.iter().zip(&t.goes).flat_map(|(l, to)| {
                    let there = &verts[above][to.cluster as usize][to.leaf as usize * self.plain.points..][..self.plain.points];
                    form.of(l.parts[part::KIND]).iter().enumerate().map(move |(i, c)| {
                        // From the fine form each point has one to go to, later they are the same ones.
                        let own = if b.step == 0 { c.to as usize } else { i };
                        there[to.point.map_or(own, usize::from)]
                    })
                });
                ends.collect()
            }).collect();
            let points = clusters.iter().flat_map(|c| &c.verts).map(|v| {
                let p = grid.decode(v.pos);
                [p.x, p.y, p.z, 0.0]
            });
            let list: Vec<[f64; 4]> = points.chain(b.tufts.iter().filter_map(|t| t.source).map(|s| groups[s].sphere)).collect();
            let mut sphere = sphere_around(&list);
            sphere[3] = sphere[3] * 1.00001 + 1e-3;
            let own_error = clusters.iter().map(|c| c.own_error).fold(0.0, f32::max);
            groups.push(GroupOut { clusters, targets, error: if b.above.is_some() { steps[b.step] } else { NEVER }, own_error, sphere, batch: None, vanished: vec![] });
        }
        Ok(Dag { grid, top_group: Some(groups.len() - 1), groups, top: vec![], scale: 1.0, ball: None, note: String::new(), holes: vec![], far_left: None })
    }
}

/// The leaves of a finished file, found by where their points are.
pub struct Table {
    pub plants: Vec<(Plant, Vec<Bunch>)>,
    /// Rectangles on walls, which are numbers as well.
    pub walls: crate::panels::Table,
    /// By the first points of a cluster and how many it has: plant, group, and number in it.
    by: FxHashMap<Key, Vec<[u32; 3]>>,
}
/// Places in steps of 1/1024 m.
type Key = ([[i32; 3]; 3], usize);
const FINEST: i8 = -10;

impl Table {
    pub fn of(pack: &Pack) -> Result<Self> {
        let mut plants = Vec::new();
        for i in 0..pack.json.meshes.len() {
            if let Some(p) = Plant::read(pack, i)? {
                let b = p.bunches();
                plants.push((p, b));
            }
        }
        let mut by: FxHashMap<Key, Vec<[u32; 3]>> = FxHashMap::default();
        for (n, (p, all)) in plants.iter().enumerate() {
            for (g, b) in all.iter().enumerate() {
                for (c, t) in b.tufts.iter().enumerate() {
                    let l = &t.leaves[0];
                    let (bent, form) = (l.bent(p.tubes), b.form(p).of(l.parts[part::KIND]));
                    let first = [0, 1, 2].map(|i| bent.point(&form[i], b.unit()).0.map(|v| v << (b.unit() - FINEST)));
                    by.entry((first, t.leaves.len() * b.form(p).points)).or_default().push([n as u32, g as u32, c as u32]);
                }
            }
        }
        Ok(Self { plants, walls: crate::panels::Table::of(pack)?, by })
    }
    /// Whether nothing of the pack came as numbers.
    pub fn is_empty(&self) -> bool {
        self.plants.is_empty() && self.walls.said.is_empty()
    }
    /// The clusters that begin with these points and have so many.
    pub fn find(&self, first: [[i32; 3]; 3], points: usize) -> &[[u32; 3]] {
        self.by.get(&(first, points)).map_or(&[], |l| l)
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn plant(n: usize) -> Plant {
        let corner = |along: i16, across: i16, side, to| Corner { along, across, side, to, uv: [along / 4, across / 4] };
        let plain = vec![corner(0, 0, 0, 0), corner(16_384, 0, 0, 1), corner(8_000, -4_000, -1, 2), corner(8_000, 4_000, 1, 3)];
        let fine = vec![corner(0, 0, 0, 0), corner(8_000, -4_000, -1, 2), corner(8_000, 0, 0, 1), corner(8_000, 4_000, 1, 3), corner(16_384, 0, 0, 1)];
        let mut dice = 7u32;
        let mut roll = || {
            dice = dice.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (dice >> 8) as f32 / (1 << 24) as f32
        };
        let leaves = (0..n).map(|i| {
            let s = Said { at: [roll() * 9.0 - 4.0, roll() * 3.0, roll() * 8.0], yaw: roll() * 6.0, rise: roll(), droop: roll(), roll: roll(), fold: 0.2, long: 0.05 + roll() * 0.2, wide: 1.0, kind: 0, color: [roll(), roll(), roll(), roll()], out: [0.0, 1.0, 0.0], round: 0.0 };
            (Leaf::nearest(&s), i % 3 > 0)
        });
        Plant {
            fine: Form { points: 5, corners: fine, triangles: vec![[0, 2, 1], [0, 3, 2], [1, 2, 4], [2, 3, 4]] },
            plain: Form { points: 4, corners: plain, triangles: vec![[0, 1, 2], [0, 3, 1]] },
            leaves: leaves.collect(),
            tubes: false,
        }
    }
    /// Three points, three sides.
    pub(crate) fn stems(n: usize) -> Plant {
        let ring = |along: i16, to: usize| (0..3).map(move |j| Corner { along, across: (j * 5461) as i16, side: 0, to: (to * 3 + j) as u8, uv: [9, 9] });
        let band = |a: u8| (0..3).flat_map(move |j| { let k = (j + 1) % 3; [[a + j, a + 3 + k, a + k], [a + j, a + 3 + j, a + 3 + k]] });
        let mut dice = 7u32;
        let mut roll = || {
            dice = dice.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (dice >> 8) as f32 / (1 << 24) as f32
        };
        Plant {
            fine: Form { points: 9, corners: ring(0, 0).chain(ring(8192, 1)).chain(ring(16384, 1)).collect(), triangles: band(0).chain(band(3)).collect() },
            plain: Form { points: 6, corners: ring(0, 0).chain(ring(16384, 1)).collect(), triangles: band(0).collect() },
            leaves: (0..n).map(|_| (Leaf::stem(&Stem { at: [roll() * 9.0 - 4.0, roll() * 3.0, roll() * 8.0], mid: [roll() * 0.1, 0.1, 0.0], end: [0.1, roll() * 0.3, roll() * 0.2], thick: 0.004 + roll() * 0.004, turn: roll(), color: [roll(), roll(), 0.1, 0.7] }), true)).collect(),
            tubes: true,
        }
    }

    /// What the reader asks of every step.
    fn twice(dag: &Dag) {
        for g in &dag.groups {
            assert!(g.clusters.iter().all(|c| c.source == NONE || g.error >= 2.0 * dag.groups[c.source as usize].error));
        }
    }

    #[test]
    fn stems_become_straight_and_then_fewer() {
        let p = stems(2300);
        let all = p.bunches();
        let count = |s: usize| all.iter().filter(|b| b.step == s).flat_map(|b| &b.tufts).map(|t| t.leaves.len()).sum::<usize>();
        assert_eq!([count(0), count(1)], [2300, 2300]);
        assert!(count(2).abs_diff(1150) <= 6 && count(3).abs_diff(575) <= 6, "{} {}", count(2), count(3));
        assert!(all.iter().all(|b| b.tufts.len() < format::group::BANK));
        let (min, max) = p.bounds(&all);
        let mut dag = p.dag(&all, &[[200, 180, 90, 0]], Grid::fit(min, max), 0, |_| 0).unwrap();
        twice(&dag);
        let before = dag.groups.clone();
        assert_eq!(crate::round::round(&mut dag, &[]), (0.0, 0));
        assert!(before == dag.groups);
    }

    #[test]
    fn every_leaf_has_one_to_become() {
        let p = plant(2900);
        let all = p.bunches();
        let count = |s: usize| all.iter().filter(|b| b.step == s).flat_map(|b| &b.tufts).map(|t| t.leaves.len()).sum::<usize>();
        assert_eq!([count(0), count(1)], [p.leaves.iter().filter(|l| l.1).count(), 2900]);
        assert!(count(2).abs_diff(1450) <= 6 && count(3).abs_diff(725) <= 6, "{} {}", count(2), count(3));
        assert_eq!(all.iter().filter(|b| b.above.is_none()).count(), 1);
        for (g, b) in all.iter().enumerate() {
            assert!(b.tufts.len() < format::group::BANK && b.tufts.iter().map(|t| t.leaves.len()).sum::<usize>() <= format::leaves::MAX_LEAVES);
            let Some(above) = b.above else { continue };
            assert!(above > g && all[above].step == b.step + 1);
            for t in &b.tufts {
                assert_eq!(t.goes.len(), t.leaves.len());
                for to in &t.goes {
                    let there = &all[above].tufts[to.cluster as usize];
                    assert!((to.leaf as usize) < there.leaves.len() && there.source == Some(g));
                }
            }
        }
    }

    #[test]
    fn steps_stay_as_they_are_when_rounded() {
        let p = plant(1700);
        let all = p.bunches();
        let (min, max) = p.bounds(&all);
        let mut dag = p.dag(&all, &[[200, 180, 90, 0]], Grid::fit(min, max), 0, |_| 0).unwrap();
        twice(&dag);
        let before = dag.groups.clone();
        let (far, fell) = crate::round::round(&mut dag, &[]);
        assert_eq!((far, fell), (0.0, 0));
        assert!(before == dag.groups);
        for (g, b) in all.iter().enumerate() {
            for (c, t) in dag.groups[g].clusters.iter().zip(&b.tufts) {
                assert_eq!(crate::round::unit(c, 1.0), b.unit() as i32 - (t.source.is_none() && b.step == 1) as i32);
            }
        }
    }

    #[test]
    fn the_same_leaves_are_found_again() {
        let p = plant(600);
        assert_eq!(p.bunches(), p.bunches());
        let dyes = p.dyes([([0, 0], [0.25, 0.5, 0.0], [1.0, 0.5, 0.3])].into_iter(), false);
        assert_eq!(dyes, [[128, 255, 0, 0]]);
    }

    /// Finished light comes back as it was: the author's colour, times the dye, times the glow.
    #[test]
    fn finished_light_glows() {
        let p = plant(600);
        for (light, author) in [([0.02, 0.05, 0.004], [0.2, 0.3, 0.1]), ([3.0, 2.0, 0.5], [0.5, 0.5, 0.5]), ([0.0; 3], [0.5; 3])] {
            let d = p.dyes([([0, 0], light, author)].into_iter(), true)[0];
            for c in 0..3 {
                let back = author[c] * (d[c] as f32 / 255.0).powi(2) * decode_glow(d[3]);
                assert!((back - light[c]).abs() <= light[c] * 0.03 + 1e-4, "{light:?} {author:?}: {back} for {}", light[c]);
            }
        }
    }
}
