//! Makes a body of fewer triangles, for phones. A place only ever moves onto a neighbour, so whatever is there belongs to the
//! body: its bones, its place in the picture, its colour. What it costs is how far the surface moves (Garland and Heckbert's
//! quadrics) and how much of colour and bones changes. Small loose parts, a button say, go as a whole when they are next.
//!
//! `simplify.rs` does this for a zone, where nothing may tear between two pieces and every step has to be measured. A body is
//! one piece and small, and here it is said how many triangles it may have.

use crate::life_pack::{Corner, face, octa};
use rustc_hash::FxHashMap;
use std::cmp::Ordering;
use std::collections::BinaryHeap;

/// Another colour, bone or patch of the picture counts as if the surface moved so far, in steps of 1/4096 m.
const COLOUR: f64 = 160.0;
const BONES: f64 = 0.4;
const PATCH: f64 = 80.0;
/// How far apart two corners are at most that were one before they were rounded, in units of a file.
const CLOSE: i32 = 2;
/// How heavy a border is against the surface: that of a sleeve or an apron, and that of a colour.
const BORDER: f64 = 6.0;
const SEAM: f64 = 1.5;
/// What a loose part costs that goes: so much of its half length, all over it.
const LOOSE: f64 = 0.5;

/// Ten numbers of a symmetric 4 x 4 matrix: squared distances from planes, each as heavy as its triangle is large.
#[derive(Clone, Copy, Default)]
struct Quadric([f64; 10]);
impl Quadric {
    fn plane(&mut self, n: [f64; 3], d: f64, heavy: f64) {
        let v = [n[0], n[1], n[2], d];
        let mut k = 0;
        for i in 0..4 {
            for j in i..4 {
                self.0[k] += v[i] * v[j] * heavy;
                k += 1;
            }
        }
    }
    fn add(&mut self, o: &Self) {
        self.0.iter_mut().zip(&o.0).for_each(|(a, b)| *a += b);
    }
    fn at(&self, p: [f64; 3]) -> f64 {
        let v = [p[0], p[1], p[2], 1.0];
        let (mut k, mut sum) = (0, 0.0);
        for i in 0..4 {
            for j in i..4 {
                sum += self.0[k] * v[i] * v[j] * if i == j { 1.0 } else { 2.0 };
                k += 1;
            }
        }
        sum.max(0.0)
    }
}
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn unit(a: [f64; 3]) -> [f64; 3] {
    let l = dot(a, a).sqrt().max(1e-12);
    a.map(|v| v / l)
}

/// The next step: one place onto another, or a loose part that goes.
struct Next {
    cost: f64,
    from: u32,
    to: u32,
    stamps: [u32; 2],
}
impl Ord for Next {
    fn cmp(&self, o: &Self) -> Ordering {
        o.cost.total_cmp(&self.cost).then(o.from.cmp(&self.from)).then(o.to.cmp(&self.to))
    }
}
impl PartialOrd for Next {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}
impl PartialEq for Next {
    fn eq(&self, o: &Self) -> bool {
        self.cmp(o) == Ordering::Equal
    }
}
impl Eq for Next {}
/// `Next::to` of a part that goes.
const GOES: u32 = u32::MAX;

struct Work {
    /// What each corner is like, but for its place and the way it looks.
    likes: Vec<Corner>,
    place_of: Vec<u32>,
    places: Vec<Corner>,
    all: Vec<[u32; 3]>,
    alive: Vec<bool>,
    /// Which way each triangle faced at first: many small turns are a big one.
    first: Vec<[f64; 3]>,
    left: usize,
    round: Vec<Vec<u32>>,
    costs: Vec<Quadric>,
    /// The area round each place.
    area: Vec<f64>,
    stamps: Vec<u32>,
    part: Vec<u32>,
}

impl Work {
    fn at(&self, p: u32) -> [i32; 3] {
        self.places[p as usize].at
    }
    fn seats(&self, t: u32) -> [u32; 3] {
        self.all[t as usize].map(|c| self.place_of[c as usize])
    }
    fn face(&self, t: u32) -> [f64; 3] {
        face(self.seats(t).map(|p| self.at(p)))
    }
    fn new(corners: &[Corner], all: &[[u32; 3]]) -> Self {
        let (mut likes, mut place_of, mut places) = (Vec::new(), Vec::new(), Vec::<Corner>::new());
        let (mut known, mut seats) = (FxHashMap::default(), FxHashMap::<[i32; 3], Vec<u32>>::default());
        let mut own = vec![u32::MAX; corners.len()];
        for &v in all.as_flattened() {
            if own[v as usize] != u32::MAX {
                continue;
            }
            let c = corners[v as usize];
            // Places that miss each other by a rounding are one: the surface would tear there.
            let cell = c.at.map(|v| v.div_euclid(8));
            let near = (0..27).flat_map(|i| {
                seats.get(&[cell[0] + i % 3 - 1, cell[1] + i / 3 % 3 - 1, cell[2] + i / 9 - 1]).into_iter().flatten()
            });
            let far = |p: u32| (0..3).map(|k| (places[p as usize].at[k] - c.at[k]).abs()).max().unwrap_or(0);
            let known_place = near.copied().filter(|&p| far(p) <= CLOSE).min_by_key(|&p| (far(p), p));
            let place = known_place.unwrap_or_else(|| {
                places.push(c);
                let new = places.len() as u32 - 1;
                seats.entry(cell).or_insert_with(Vec::new).push(new);
                new
            });
            let like = Corner { at: [0; 3], bones: [0; 4], weights: [0; 4], normal: [0; 2], ..c };
            own[v as usize] = *known.entry((place, like)).or_insert_with(|| {
                likes.push(like);
                place_of.push(place);
                likes.len() as u32 - 1
            });
        }
        let many = places.len();
        let mut w = Self {
            likes,
            place_of,
            places,
            all: all.iter().map(|t| t.map(|c| own[c as usize])).collect(),
            alive: vec![true; all.len()],
            first: vec![[0.0; 3]; all.len()],
            left: all.len(),
            round: vec![Vec::new(); many],
            costs: vec![Quadric::default(); many],
            area: vec![0.0; many],
            stamps: vec![0; many],
            part: (0..many as u32).collect(),
        };
        let mut edges: FxHashMap<(u32, u32), Vec<u32>> = FxHashMap::default();
        for t in 0..w.all.len() as u32 {
            let s = w.seats(t);
            if s[0] == s[1] || s[1] == s[2] || s[2] == s[0] {
                w.alive[t as usize] = false;
                w.left -= 1;
                continue;
            }
            let n = w.face(t);
            let area = dot(n, n).sqrt() / 2.0;
            let own = unit(n);
            w.first[t as usize] = own;
            let d = -dot(own, w.at(s[0]).map(f64::from));
            for k in 0..3 {
                w.round[s[k] as usize].push(t);
                w.costs[s[k] as usize].plane(own, d, area);
                w.area[s[k] as usize] += area;
                let (a, b) = (s[k], s[(k + 1) % 3]);
                edges.entry((a.min(b), a.max(b))).or_default().push(t);
                let [a, b] = [w.top(a), w.top(b)];
                w.part[a as usize] = b;
            }
        }
        // The body's borders, and those between two colours or patches, stay where they are.
        let mut edges: Vec<_> = edges.into_iter().collect();
        edges.sort_unstable();
        for ((a, b), sides) in edges {
            let of = |t: u32, p: u32| {
                let k = w.seats(t).iter().position(|&s| s == p).unwrap_or(0);
                w.all[t as usize][k]
            };
            let same = sides.len() == 2 && [a, b].iter().all(|&p| of(sides[0], p) == of(sides[1], p));
            if same {
                continue;
            }
            let (p, q) = (w.at(a).map(f64::from), w.at(b).map(f64::from));
            let along: [f64; 3] = std::array::from_fn(|i| q[i] - p[i]);
            let heavy = dot(along, along) * if sides.len() == 1 { BORDER } else { SEAM };
            for &t in &sides {
                let n = unit(cross(along, w.face(t)));
                for s in [a, b] {
                    w.costs[s as usize].plane(n, -dot(n, p), heavy);
                }
            }
        }
        w
    }
    /// The number of the part that a place belongs to.
    fn top(&mut self, mut p: u32) -> u32 {
        while self.part[p as usize] != p {
            let up = self.part[self.part[p as usize] as usize];
            self.part[p as usize] = up;
            p = up;
        }
        p
    }
    fn around(&self, p: u32) -> impl Iterator<Item = u32> + '_ {
        self.round[p as usize].iter().copied().filter(|&t| self.alive[t as usize])
    }
    /// What becomes of the corners at `a` if it goes to `b`: for each of them the one there that goes on with the same patch.
    /// None: there is none, and one is made.
    fn goes_on(&self, a: u32, b: u32) -> Vec<(u32, Option<u32>)> {
        let mut out: Vec<(u32, Option<u32>)> = Vec::new();
        for t in self.around(a) {
            let s = self.seats(t);
            let own = |p: u32| s.iter().position(|&s| s == p).map(|k| self.all[t as usize][k]);
            let Some(c) = own(a) else { continue };
            let i = out.iter().position(|o| o.0 == c).unwrap_or_else(|| {
                out.push((c, None));
                out.len() - 1
            });
            out[i].1 = out[i].1.or(own(b));
        }
        for (c, to) in out.iter_mut().filter(|o| o.1.is_none()) {
            let c = &self.likes[*c as usize];
            let there = self.around(b).flat_map(|t| self.all[t as usize]).filter(|&o| self.place_of[o as usize] == b);
            *to = there
                .map(|o| (o, apart(c, &self.likes[o as usize])))
                .filter(|o| o.1 < 0.02)
                .min_by(|x, y| x.1.total_cmp(&y.1))
                .map(|o| o.0);
        }
        out
    }
    fn cost(&self, a: u32, b: u32) -> f64 {
        let to = self.at(b).map(f64::from);
        let mut sum = self.costs[a as usize];
        sum.add(&self.costs[b as usize]);
        let on = self.goes_on(a, b);
        let mut other = 0.0;
        for (c, o) in &on {
            other += o.map_or(PATCH * PATCH, |o| apart(&self.likes[*c as usize], &self.likes[o as usize]) * COLOUR * COLOUR);
        }
        let (p, q) = (&self.places[a as usize], &self.places[b as usize]);
        let edge: f64 = (0..3).map(|i| f64::from(p.at[i] - q.at[i]).powi(2)).sum();
        let bones = bones_apart(p, q);
        let area = self.area[a as usize] / 3.0;
        sum.at(to) + area * (other / on.len().max(1) as f64 + bones * bones * edge * BONES * BONES)
    }
    /// No triangle turns over if `a` goes to `b`, and the surface doesn't grow together with itself there.
    fn can(&self, a: u32, b: u32, least: f64) -> bool {
        if least > 0.0 {
            let there = self.neighbours(b);
            let both = self.neighbours(a).iter().filter(|p| there.binary_search(p).is_ok()).count();
            if both > self.around(a).filter(|&t| self.seats(t).contains(&b)).count() {
                return false;
            }
        }
        self.around(a).all(|t| {
            let s = self.seats(t);
            if s.contains(&b) {
                return true;
            }
            let (was, is) = (self.face(t), face(s.map(|p| self.at(if p == a { b } else { p }))));
            let long = dot(is, is).sqrt();
            dot(was, is) > least * dot(was, was).sqrt() * long && dot(self.first[t as usize], is) > least * long && long > 0.0
        })
    }
    fn push(&self, heap: &mut BinaryHeap<Next>, a: u32, b: u32) {
        let stamps = [self.stamps[a as usize], self.stamps[b as usize]];
        heap.push(Next { cost: self.cost(a, b), from: a, to: b, stamps });
    }
    fn neighbours(&self, p: u32) -> Vec<u32> {
        let mut out: Vec<u32> = self.around(p).flat_map(|t| self.seats(t)).filter(|&o| o != p).collect();
        out.sort_unstable();
        out.dedup();
        out
    }
    fn go(&mut self, a: u32, b: u32) {
        for (c, to) in self.goes_on(a, b) {
            let to = to.unwrap_or_else(|| {
                self.likes.push(self.likes[c as usize]);
                self.place_of.push(b);
                self.likes.len() as u32 - 1
            });
            for i in 0..self.round[a as usize].len() {
                let t = self.round[a as usize][i] as usize;
                self.all[t].iter_mut().filter(|o| **o == c).for_each(|o| *o = to);
            }
        }
        for t in std::mem::take(&mut self.round[a as usize]) {
            if !self.alive[t as usize] {
                continue;
            }
            let s = self.seats(t);
            if s[0] == s[1] || s[1] == s[2] || s[2] == s[0] {
                self.alive[t as usize] = false;
                self.left -= 1;
            } else {
                self.round[b as usize].push(t);
            }
        }
        let was = self.costs[a as usize];
        self.costs[b as usize].add(&was);
        self.area[b as usize] += self.area[a as usize];
        self.stamps[a as usize] += 1;
        self.stamps[b as usize] += 1;
        let alive = std::mem::take(&mut self.round[b as usize]);
        self.round[b as usize] = alive.into_iter().filter(|&t| self.alive[t as usize]).collect();
    }
    fn down_to(&mut self, most: usize) {
        let many = self.places.len() as u32;
        // Its area, the box round it, and its triangles.
        type Of = (f64, [i32; 3], [i32; 3], Vec<u32>);
        let mut parts: FxHashMap<u32, Of> = FxHashMap::default();
        for t in (0..self.all.len() as u32).filter(|&t| self.alive[t as usize]).collect::<Vec<_>>() {
            let s = self.seats(t);
            let (n, own) = (self.face(t), self.top(s[0]));
            let of = parts.entry(own).or_insert((0.0, [i32::MAX; 3], [i32::MIN; 3], Vec::new()));
            of.0 += dot(n, n).sqrt() / 2.0;
            of.3.push(t);
            for p in s.map(|p| self.places[p as usize].at) {
                (0..3).for_each(|i| (of.1[i], of.2[i]) = (of.1[i].min(p[i]), of.2[i].max(p[i])));
            }
        }
        for least in [0.25, -2.0] {
            let mut heap = BinaryHeap::new();
            for a in 0..many {
                self.neighbours(a).into_iter().for_each(|b| self.push(&mut heap, a, b));
            }
            for (&part, (area, low, high, _)) in &parts {
                let long: f64 = (0..3).map(|i| f64::from(high[i] - low[i]).powi(2)).sum::<f64>() / 4.0;
                heap.push(Next { cost: area * long * LOOSE * LOOSE, from: part, to: GOES, stamps: [0; 2] });
            }
            while self.left > most {
                let Some(n) = heap.pop() else { break };
                if n.to == GOES {
                    for &t in &parts[&n.from].3 {
                        if std::mem::replace(&mut self.alive[t as usize], false) {
                            self.left -= 1;
                        }
                    }
                    continue;
                }
                let now = [n.from, n.to].map(|p| self.stamps[p as usize]);
                if now != n.stamps || !self.can(n.from, n.to, least) || self.around(n.from).next().is_none() {
                    continue;
                }
                self.go(n.from, n.to);
                for o in self.neighbours(n.to) {
                    self.push(&mut heap, n.to, o);
                    self.push(&mut heap, o, n.to);
                }
            }
        }
    }
    /// The corners anew. The faces round a place that go over into each other look the same way there; `crease`, a cosine, is
    /// how far two of them may be bent. Corners that nobody could tell apart become one.
    fn finish(&self, crease: f64) -> (Vec<Corner>, Vec<[u32; 3]>) {
        let faces: Vec<[f64; 3]> =
            (0..self.all.len() as u32).map(|t| if self.alive[t as usize] { self.face(t) } else { [0.0; 3] }).collect();
        let mut out = vec![[0; 3]; self.all.len()];
        let mut corners: Vec<Corner> = Vec::new();
        for p in 0..self.places.len() as u32 {
            let around: Vec<u32> = self.around(p).collect();
            let mut group: Vec<usize> = (0..around.len()).collect();
            for i in 0..around.len() {
                for j in 0..i {
                    let bent = dot(unit(faces[around[i] as usize]), unit(faces[around[j] as usize]));
                    let (a, b) = (group[i], group[j]);
                    if bent >= crease && a != b {
                        group.iter_mut().filter(|g| **g == a).for_each(|g| *g = b);
                    }
                }
            }
            let (place, first) = (&self.places[p as usize], corners.len());
            for (i, &t) in around.iter().enumerate() {
                let own = around.iter().zip(&group).filter(|(_, g)| **g == group[i]).map(|(t, _)| faces[*t as usize]);
                let normal = octa(own.fold([0.0; 3], |sum, n| std::array::from_fn(|k| sum[k] + n[k])));
                for k in (0..3).filter(|&k| self.seats(t)[k] == p) {
                    let like = self.likes[self.all[t as usize][k] as usize];
                    let c = Corner { at: place.at, bones: place.bones, weights: place.weights, normal, ..like };
                    let same = corners[first..].iter().position(|o| {
                        let uv = c.uv.iter().zip(&o.uv).all(|(a, b)| (a - b).abs() <= 6);
                        o.normal == c.normal && o.kind == c.kind && uv && apart(o, &c) < 0.0008
                    });
                    out[t as usize][k] = same.map_or(corners.len(), |i| first + i) as u32;
                    if same.is_none() {
                        corners.push(c);
                    }
                }
            }
        }
        let alive = out.iter().zip(&self.alive).filter(|t| *t.1).map(|t| *t.0);
        (corners, alive.collect())
    }
}
/// How far two corners are from looking the same, 0 to 1 and more: 1 is black beside white.
fn apart(a: &Corner, b: &Corner) -> f64 {
    let part = |a: &[i32], b: &[i32]| a.iter().zip(b).map(|(a, b)| (f64::from(a - b) / 255.0).powi(2)).sum::<f64>();
    let uv: f64 = a.uv.iter().zip(&b.uv).map(|(a, b)| (f64::from(a - b) / 4096.0).powi(2)).sum();
    // Two corners on one patch are apart in the picture because they are apart on the body. That is no fault.
    let other = if a.kind == b.kind { 0.0 } else { 1.0 };
    part(&a.colour, &b.colour) / 3.0 + part(&a.stuff, &b.stuff) / 3.0 + other + uv.min(0.02) * 0.1
}
/// How much of two places hangs on different bones, 0 to 1.
fn bones_apart(a: &Corner, b: &Corner) -> f64 {
    let of = |c: &Corner, bone: i32| {
        c.bones.iter().zip(&c.weights).filter(|(b, w)| **b == bone && **w > 0).map(|(_, w)| w).sum::<i32>()
    };
    let less: i32 = (0..4).map(|k| (of(a, a.bones[k]).min(a.weights[k]) - of(b, a.bones[k])).max(0).min(a.weights[k])).sum();
    f64::from(less) / 255.0
}

/// That shape with no more than `most` triangles, and corners of its own. `crease`: the cosine of an angle that is an edge
/// to the eye. Whatever is small enough stays as it is.
pub fn fewer(corners: &[Corner], all: &[[u32; 3]], most: usize, crease: f64) -> (Vec<Corner>, Vec<[u32; 3]>) {
    if all.len() <= most {
        let (mut own, mut to) = (Vec::new(), vec![u32::MAX; corners.len()]);
        let all = all.iter().map(|t| {
            t.map(|c| {
                if to[c as usize] == u32::MAX {
                    to[c as usize] = own.len() as u32;
                    own.push(corners[c as usize]);
                }
                to[c as usize]
            })
        });
        let all = all.collect();
        return (own, all);
    }
    let mut w = Work::new(corners, all);
    w.down_to(most);
    w.finish(crease)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::life_pack::tube;

    #[test]
    fn a_tube_stays_a_tube() {
        let (corners, all) = tube(48, 60);
        for most in [3000, 1000, 200] {
            let (own, few) = fewer(&corners, &all, most, 0.5);
            assert!(few.len() <= most && few.len() > most * 9 / 10 && !own.is_empty(), "{} of {most}", few.len());
            let [low, high] = [i32::min, i32::max].map(|f| own.iter().map(|c| c.at[1]).reduce(f).unwrap());
            assert!(low < 60 && high > 5940, "{low} to {high}");
            // No corner is a new one, but for the way that it looks.
            let known = |c: &Corner| corners.iter().any(|o| (o.at, o.kind, o.uv, o.bones) == (c.at, c.kind, c.uv, c.bones));
            assert!(own.iter().all(known) || most == 200);
            // The lid has its colour still, and a triangle is of one kind.
            assert!(own.iter().any(|c| c.kind == 6));
            assert!(few.iter().all(|t| { t.iter().all(|&c| own[c as usize].kind == own[t[0] as usize].kind) }));
            // As large as before, to a tenth.
            let area = |c: &[Corner], all: &[[u32; 3]]| {
                all.iter().map(|t| face(t.map(|i| c[i as usize].at))).map(|n| dot(n, n).sqrt()).sum::<f64>()
            };
            assert!((area(&own, &few) / area(&corners, &all) - 1.0).abs() < 0.1);
        }
    }
    #[test]
    fn small_enough_is_left_alone() {
        let (corners, all) = tube(6, 2);
        let seen = |c: &[Corner], all: &[[u32; 3]]| all.iter().map(|t| t.map(|i| c[i as usize])).collect::<Vec<_>>();
        let (own, few) = fewer(&corners, &all, 100, 0.5);
        assert_eq!(seen(&own, &few), seen(&corners, &all));
    }
}
