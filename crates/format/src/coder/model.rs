//! What each number of a [`Group`] is guessed from.
//!
//! First the head of the group, then its clusters with their triangles and places, then what every point
//! looks like: by then all places are known, so normals and uvs can be guessed from the shape.
//!
//! `s` is always the true thing, and None for the reader. The numbers a reader sees may be anything, so
//! sums of them wrap round, and every place in a list is looked up with `get`.

use super::{BAD, Coder, Echo, Loss, first};
use crate::group::*;
use crate::point::{decode_normal, encode_normal};
use crate::read::Result;
use crate::{MAX_CLUSTER_POINTS, MAX_CLUSTER_TRIANGLES};

// First context of each kind: see `FAMILIES`.
const TRIANGLES: usize = first(0);
const PLACES: usize = first(1);
const NORMALS: usize = first(2);
const COLORS: usize = first(3);
const LIGHTS: usize = first(4);
const UVS: usize = first(5);
const AIMS: usize = first(6);
const AUTHORS: usize = first(7);
const EXTRAS: usize = AUTHORS + 18;
const HEADS: usize = first(8);
const LITS: usize = first(9);

/// None, a little or much: how far the number before was off says how far this one may be.
#[inline(always)]
pub(super) fn size(v: i32) -> usize {
    match v.unsigned_abs() {
        0 => 0,
        1..=5 => 1,
        _ => 2,
    }
}

type V = [f32; 3];
#[inline(always)]
fn sub(a: [i32; 3], b: [i32; 3]) -> V {
    std::array::from_fn(|k| a[k].wrapping_sub(b[k]) as f32)
}
#[inline(always)]
fn dot(a: V, b: V) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
#[inline(always)]
fn cross(e: V, f: V) -> V {
    [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
}
/// Octahedral, in 63rds, as `Point::normal`.
#[inline(always)]
fn octahedral(n: V) -> [i8; 2] {
    let s = n[0].abs() + n[1].abs() + n[2].abs();
    if s == 0.0 {
        return [0, 0];
    }
    let (mut x, mut y) = (n[0] / s, n[1] / s);
    if n[2] < 0.0 {
        let sign = |v: f32| if v < 0.0 { -1.0 } else { 1.0 };
        (x, y) = ((1.0 - y.abs()) * sign(x), (1.0 - x.abs()) * sign(y));
    }
    [(x * 63.0).round() as i8, (y * 63.0).round() as i8]
}
/// `powi` needn't be exact, but this is.
fn two_to(n: i8) -> f64 {
    f64::from_bits(((1023 + n as i64) as u64) << 52)
}

const NO: u8 = u8::MAX;
const NONE: u32 = u32::MAX;
/// How a point was come to.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Way {
    /// Points of its cluster: the edge it was found over, and the third point of the triangle behind
    /// that edge. Or `a` twice if it is joined to one point only. `NO` where there is none.
    a: u8,
    b: u8,
    d: u8,
    /// Its first triangle in the cluster.
    triangle: u8,
    /// An earlier point of the group at the same place.
    twin: u32,
}
impl Way {
    fn new(a: u8, b: u8, d: u8, triangle: u8) -> Self {
        Self { a, b, d, triangle, twin: NONE }
    }
    /// 0: over an edge of a known triangle. 1: beside a point. 2: out of nothing.
    fn kind(&self) -> usize {
        match (self.a, self.d) {
            (NO, _) => 2,
            (_, NO) => 1,
            _ => 0,
        }
    }
}

/// The values met last, newest first.
struct Recent<T>(Vec<T>);
impl<T: Copy> Recent<T> {
    const MOST: usize = 48;
    fn take(&mut self, i: usize) -> Option<T> {
        let v = *self.0.get(i)?;
        self.0[..=i].rotate_right(1);
        Some(v)
    }
    fn add(&mut self, v: T) {
        self.0.truncate(Self::MOST - 1);
        self.0.insert(0, v);
    }
    fn find(&self, f: impl Fn(&T) -> bool) -> Option<u32> {
        self.0.iter().position(f).map(|i| i as u32)
    }
}

/// Where the writer finds the latest point at a place. Points and units are those of the true group.
struct Places<'a> {
    points: &'a [Point],
    /// The latest point and its cluster's unit.
    slots: Vec<(u32, i8)>,
}
impl<'a> Places<'a> {
    fn new(points: &'a [Point]) -> Self {
        let slots = if points.is_empty() { 0 } else { (points.len() * 2).next_power_of_two() };
        Self { points, slots: vec![(NONE, 0); slots] }
    }
    fn slot(&self, p: &Point, unit: i8) -> usize {
        let mut h = (unit as u8 as u32) << 8 | p.fine_bits as u32;
        for k in 0..3 {
            h = (h ^ p.place[k] as u32 ^ (p.fine[k] as u32) << 16).wrapping_mul(0x9e37_79b1).rotate_left(13);
        }
        let mut i = h as usize & (self.slots.len() - 1);
        loop {
            let (at, u) = self.slots[i];
            if at == NONE {
                return i;
            }
            let q = &self.points[at as usize];
            if u == unit && (q.place, q.fine, q.fine_bits) == (p.place, p.fine, p.fine_bits) {
                return i;
            }
            i = (i + 1) & (self.slots.len() - 1);
        }
    }
    fn find(&self, p: &Point, unit: i8) -> Option<u32> {
        Some(self.slots[self.slot(p, unit)].0).filter(|i| *i != NONE)
    }
    fn set(&mut self, i: usize, unit: i8) {
        let slot = self.slot(&self.points[i], unit);
        self.slots[slot] = (i as u32, unit);
    }
}

pub(super) fn group<C: Coder>(c: &mut C, s: Option<&Group>, to: &mut Group) -> Result<Vec<Way>> {
    to.clear();
    let ways = shape(c, s, to)?;
    looks(c, s, to, &ways, None);
    Ok(ways)
}

/// The ways of a group that is there: those that its reader found.
pub(super) fn walk(group: &Group) -> Result<Vec<Way>> {
    struct Walk;
    impl Coder for Walk {
        const HEADS: bool = false;
        #[inline(always)]
        fn token(&mut self, _: usize, v: u32) -> u32 {
            v
        }
        #[inline(always)]
        fn bits(&mut self, v: u32, _: u32) -> u32 {
            v
        }
    }
    shape(&mut Walk, Some(group), &mut Group::default())
}

/// `base` is the group whose near part this is, as the reader has it, and `of_base` its ways. It has passed
/// [`Group::check`].
pub(super) fn near<C: Coder>(
    c: &mut C,
    s: Option<&Group>,
    base: &Group,
    of_base: &[Way],
    to: &mut Group,
) -> Result<()> {
    to.clear();
    to.kind = Kind::Near;
    ranges(c, s, to);
    let mut parts = 0;
    let mut ways: Vec<Way> = Vec::with_capacity(base.points.len());
    // The number that a point of the base has here. Clusters without live values have none.
    let mut here = vec![NONE; base.points.len()];
    for (k, b) in base.clusters.iter().enumerate() {
        let t = s.map(|s| &s.clusters[k]);
        if c.token(HEADS + 20, t.map_or(0, |t| (t.parts != parts) as u32)) != 0 {
            parts = c.bits(t.map_or(0, |t| t.parts as u32), 8) as u8;
        }
        let guess = if b.triangles == 0 { 0 } else { b.uv_unit };
        let off = c.signed(HEADS + 21, t.map_or(0, |t| t.uv_unit.wrapping_sub(guess) as i32));
        let points = if parts == 0 { 0 } else { b.points };
        let uv_unit = guess.wrapping_add(off as i8);
        to.clusters.push(Cluster { first_point: to.points.len() as u32, points, parts, uv_unit, ..Default::default() });
        if parts != 0 {
            for (p, i) in base.points_of(b).iter().zip(b.first_point as usize..) {
                here[i] = to.points.len() as u32;
                let w = of_base[i];
                ways.push(Way { twin: here.get(w.twin as usize).copied().unwrap_or(NONE), ..w });
                to.points.push(Point { place: p.place, ..Default::default() });
            }
        }
    }
    looks(c, s, to, &ways, Some(base));
    to.points.iter_mut().for_each(|p| p.place = [0; 3]);
    Ok(())
}

/// What a reader will have of a group that was written with this loss. For pictures, before any table.
/// Of a near part if `base` is there, which must be as the reader has it.
pub fn as_read(s: &Group, base: Option<&Group>, loss: Loss) -> Result<Group> {
    let mut to = Group::default();
    match base {
        None => drop(group(&mut Echo(loss), Some(s), &mut to)?),
        Some(b) => near(&mut Echo(loss), Some(s), b, &walk(b)?, &mut to)?,
    }
    to.check()?;
    Ok(to)
}

fn ranges<C: Coder>(c: &mut C, s: Option<&Group>, to: &mut Group) {
    if c.bits(s.map_or(0, |s| (s.ranges != [[0.0; 2]; 8]) as u32), 1) == 0 {
        return;
    }
    let mut before = [0f32; 2];
    for k in 0..8 {
        let t = s.map_or([0.0; 2], |s| s.ranges[k]);
        let how = match t {
            _ if s.is_none() => 0,
            [0.0, 0.0] => 0,
            [0.0, 1.0] => 1,
            _ if t == before => 2,
            [a, b] if a == b => 3,
            [0.0, _] => 4,
            _ => 5,
        };
        let word = |c: &mut C, v: f32| f32::from_bits(c.word(v.to_bits()));
        before = match c.token(HEADS + 22, how) {
            0 => [0.0; 2],
            1 => [0.0, 1.0],
            2 => before,
            3 => [word(c, t[0]); 2],
            4 => [0.0, word(c, t[1])],
            _ => [word(c, t[0]), word(c, t[1])],
        };
        to.ranges[k] = before;
    }
}

/// A number of 16 bits, as the way from the one before it.
fn id<C: Coder>(c: &mut C, context: usize, v: Option<u16>, before: u16) -> u16 {
    before.wrapping_add(c.signed(context, v.map_or(0, |v| v.wrapping_sub(before) as i16 as i32)) as u16)
}
fn small<C: Coder>(c: &mut C, context: usize, v: Option<i8>, guess: i8) -> i8 {
    guess.wrapping_add(c.signed(context, v.map_or(0, |v| v.wrapping_sub(guess) as i32)) as i8)
}

/// The head of a cluster, without counts of points, ball and cone. `last` is the cluster before it, and
/// `source` the last one that was named.
fn head<C: Coder>(c: &mut C, s: Option<&Cluster>, last: &Cluster, source: &mut u16) -> Cluster {
    let mut o = Cluster { first_point: 0, first_corner: 0, ..*last };
    let differs = |v: [bool; 4]| (0..4).fold(0, |a, i| a | (v[i] as u32) << i);
    let one = c.token(HEADS, s.map_or(0, |s| {
        differs([s.material != last.material, s.source != last.source, s.parts != last.parts, s.unit != last.unit])
    }));
    let two = c.token(HEADS + 1, s.map_or(0, |s| {
        differs([s.space != last.space, s.flags != last.flags, s.uv_unit != last.uv_unit, false])
    }));
    if one & 1 != 0 {
        o.material = id(c, HEADS + 2, s.map(|s| s.material), last.material);
    }
    if one & 2 != 0 {
        o.source = NO_SOURCE;
        if c.token(HEADS + 3, s.map_or(0, |s| (s.source == NO_SOURCE) as u32)) == 0 {
            *source = id(c, HEADS + 4, s.map(|s| s.source), *source);
            o.source = *source;
        }
    }
    if one & 4 != 0 {
        o.parts = c.bits(s.map_or(0, |s| s.parts as u32), 8) as u8;
    }
    if one & 8 != 0 {
        o.unit = small(c, HEADS + 5, s.map(|s| s.unit), last.unit);
    }
    if two & 1 != 0 {
        o.space = c.bits(s.map_or(0, |s| s.space as u32), 8) as u8;
    }
    if two & 2 != 0 {
        o.flags = c.word(s.map_or(0, |s| s.flags));
    }
    if two & 4 != 0 {
        o.uv_unit = small(c, HEADS + 6, s.map(|s| s.uv_unit), last.uv_unit);
    }
    o.triangles = c.bits(s.map_or(0, |s| s.triangles as u32), 7) as u8;
    o
}

/// 2^(i / 11) for i from 1 to 10: a ball's radius has 11 steps to a doubling.
const ELEVENTHS: [f64; 10] = [
    1.0650410894399627,
    1.1343125221954626,
    1.2080894444044472,
    1.2866648980094317,
    1.3703509847201236,
    1.4594801056814461,
    1.5544062817709192,
    1.6555065597696215,
    1.7631825099920424,
    1.8778618213234126,
];
/// As `Cluster::enclose` does it for the points alone, but alike on every machine: it needn't be the same
/// ball, since the difference is written.
fn ball_of(points: &[Point], unit: i8) -> [u8; 4] {
    let (mut low, mut high) = ([i32::MAX; 3], [i32::MIN; 3]);
    for p in points {
        for k in 0..3 {
            low[k] = low[k].min(p.place[k]);
            high[k] = high[k].max(p.place[k]);
        }
    }
    if points.is_empty() {
        (low, high) = ([0; 3], [0; 3]);
    }
    let step = two_to(unit);
    let side: [f64; 3] = std::array::from_fn(|k| {
        let bits = 32 - (high[k].wrapping_sub(low[k]) as u32).leading_zeros();
        ((1u64 << bits) - 1) as f64
    });
    let at = |p: &Point, k: usize| p.place[k] as f64 + p.fine[k] as f64 * two_to(-(p.fine_bits.min(16) as i8));
    let mid: [u8; 3] = std::array::from_fn(|k| {
        let (mut a, mut b) = (f64::MAX, f64::MIN);
        for p in points {
            let v = at(p, k) * step;
            (a, b) = (a.min(v), b.max(v));
        }
        let m = ((a + b) * 0.5 / step - low[k] as f64) / side[k].max(1.0);
        (m.clamp(0.0, 1.0) * 255.0).round() as u8
    });
    let m: [f64; 3] = std::array::from_fn(|k| {
        ((low[k] as f32 + side[k] as f32 * (mid[k] as f32 / 255.0)) * step as f32) as f64
    });
    let far = points.iter().fold(0f64, |a, p| {
        let d: [f64; 3] = std::array::from_fn(|k| at(p, k) * step - m[k]);
        a.max((d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt())
    });
    let r = (far / step * 1.001 + 0.01).max(1.0);
    let doubled = (r.to_bits() >> 52) as i64 - 1023;
    let rest = f64::from_bits(r.to_bits() & ((1 << 52) - 1) | 1023 << 52);
    let part = if rest == 1.0 { 0 } else { 1 + ELEVENTHS.iter().take_while(|v| **v < rest).count() as i64 };
    [mid[0], mid[1], mid[2], (doubled * 11 + part).clamp(0, 255) as u8]
}

/// Ball and cone lie close to what the points and triangles alone would give.
fn bounds<C: Coder>(c: &mut C, s: Option<&Cluster>, o: &mut Cluster, points: &[Point], corners: &[[u8; 3]]) {
    let ball = ball_of(points, o.unit);
    for k in 0..4 {
        let off = c.signed(HEADS + 7 + (k == 3) as usize, s.map_or(0, |s| s.ball[k].wrapping_sub(ball[k]) as i8 as i32));
        o.ball[k] = ball[k].wrapping_add(off as u8);
    }
    o.cone = [0, 0, NO_CONE];
    if c.token(HEADS + 9, s.map_or(0, |s| (s.cone != o.cone) as u32)) == 0 {
        return;
    }
    let mut normals = [[0f32; 3]; MAX_CLUSTER_TRIANGLES];
    let mut n = 0;
    for t in corners {
        let [a, b, d] = t.map(|v| points[v as usize].place);
        let x = cross(sub(b, a), sub(d, a));
        let l = dot(x, x).sqrt();
        if l > 0.0 {
            normals[n] = x.map(|v| v / l);
            n += 1;
        }
    }
    let normals = &normals[..n];
    let mean = normals.iter().fold([0f32; 3], |a, n| std::array::from_fn(|k| a[k] + n[k]));
    let l = dot(mean, mean).sqrt().max(1e-9);
    let axis = encode_normal(mean.map(|v| v / l));
    for k in 0..2 {
        o.cone[k] = small(c, HEADS + 10 + k, s.map(|s| s.cone[k]), axis[k]);
    }
    let axis = decode_normal([o.cone[0], o.cone[1]]);
    let least = normals.iter().map(|n| dot(*n, axis)).fold(1.0, f32::min).clamp(0.0, 1.0);
    let wide = ((1.0 - least * least).max(0.0).sqrt() * 127.0 + 0.5).ceil().min(126.0) as i8;
    o.cone[2] = small(c, HEADS + 12, s.map(|s| s.cone[2]), wide);
}

/// Points of a group while it is read, and what guesses at places need.
struct Shaper<'a, 'b> {
    s: Option<&'a Group>,
    to: &'b mut Group,
    ways: Vec<Way>,
    known: Places<'a>,
    /// Places by number: that of each point, and the latest point at each.
    place_of: Vec<u32>,
    latest: Vec<u32>,
    /// The last places used, newest first.
    recent: Vec<u32>,
    /// The last point was at an old place, and which old point was named last.
    was_old: bool,
    old: i32,
    /// The last point, in units of its cluster.
    last: Point,
}
impl Shaper<'_, '_> {
    const RECENT: usize = 30;
    /// The next point of the cluster `cl`, whose points start at `from`. `w` has no twin yet.
    fn point<C: Coder>(&mut self, c: &mut C, cl: &Cluster, from: usize, mut w: Way) {
        let Way { a, b, d, .. } = w;
        let (n, kind) = (self.to.points.len() as u32, w.kind());
        let s = self.s.map(|s| &s.points[n as usize]);
        let twin = s.and_then(|s| self.known.find(s, cl.unit));
        // The places at the ends of the edge are no choice.
        let beside = if a == NO { [NONE; 2] } else { [a, b].map(|v| self.place_of[from + v as usize]) };
        let choice = |p: &&u32| !beside.contains(p);
        // 0: new. 1: told from the old point named last, or from here. Then one of the last places.
        let how = twin.map_or(0, |t| {
            if t as i32 == self.old + 1 {
                return 1;
            }
            let place = self.place_of[t as usize];
            self.recent.iter().filter(choice).position(|p| *p == place).map_or(1, |i| i as u32 + 2)
        });
        let how = c.token(TRIANGLES + 11 + kind * 3 + self.was_old as usize, how) as usize;
        let was_old = std::mem::replace(&mut self.was_old, how > 0);
        let mut p = Point::default();
        let mut place = self.latest.len() as u32;
        if how > 0 {
            let at = if how > 1 {
                self.recent.iter().filter(choice).nth(how - 2).map_or(0, |p| self.latest[*p as usize])
            } else if was_old {
                let next = self.old + 1;
                next.wrapping_add(c.signed(TRIANGLES + 21, twin.map_or(0, |t| t as i32 - next))) as u32
            } else {
                n.wrapping_sub(1).wrapping_sub(c.number(TRIANGLES + 20, twin.map_or(0, |t| n - 1 - t)))
            };
            let at = at.min(n.saturating_sub(1));
            self.old = at as i32;
            if let Some(q) = self.to.points.get(at as usize) {
                w.twin = at;
                place = self.place_of[at as usize];
                (p.place, p.fine, p.fine_bits) = (q.place, q.fine, q.fine_bits);
            }
        } else {
            let near = |v: u8| if v == NO { self.last } else { self.to.points[from + v as usize] };
            let (pa, pb) = (near(a), near(b));
            // The fourth corner of a parallelogram, or where the point beside it is.
            let guess: [i32; 3] = std::array::from_fn(|k| match d {
                NO => pa.place[k],
                _ => pa.place[k].wrapping_add(pb.place[k]).wrapping_sub(near(d).place[k]),
            });
            let context = PLACES + kind.min(1) * 9;
            let mut most = 0;
            for k in 0..3 {
                let off = c.signed(context + k * 3 + most, s.map_or(0, |s| s.place[k].wrapping_sub(guess[k])));
                p.place[k] = guess[k].wrapping_add(off);
                most = most.max(size(off));
            }
            let fine = (pa.fine_bits > 0) as usize + (pb.fine_bits > 0) as usize;
            p.fine_bits = c.token(HEADS + 26 + fine, s.map_or(0, |s| s.fine_bits as u32)) as u8;
            if p.fine_bits > 0 {
                for k in 0..3 {
                    p.fine[k] = c.bits(s.map_or(0, |s| s.fine[k] as u32), p.fine_bits.min(16) as u32) as u16;
                }
            }
        }
        if s.is_some() {
            self.known.set(n as usize, cl.unit);
        }
        match self.latest.get_mut(place as usize) {
            Some(l) => *l = n,
            None => self.latest.push(n),
        }
        self.place_of.push(place);
        match self.recent.iter().position(|p| *p == place) {
            Some(i) => self.recent[..=i].rotate_right(1),
            None => {
                self.recent.truncate(Self::RECENT - 1);
                self.recent.insert(0, place);
            }
        }
        self.ways.push(w);
        self.last = p;
        self.to.points.push(p);
    }

    /// Triangles over the open edges of those before them, each point at its first use.
    fn triangles<C: Coder>(&mut self, c: &mut C, cl: &Cluster, from: usize, s: Option<&[[u8; 3]]>) -> Result<()> {
        // Both ends of an edge as the triangle beside it will have them, and the point across.
        let mut edges: Vec<[u8; 3]> = Vec::with_capacity(3 * MAX_CLUSTER_TRIANGLES);
        let (mut before, mut top) = (2, 0u8);
        for i in 0..cl.triangles as usize {
            let t = s.map(|s| s[i]);
            // 0 to 15: over which open edge. 16: over none. And 17 more if its last point is an old one.
            let how = t.map_or(0, |t| {
                let edge = edges.iter().rev().take(16).position(|e| e[..2] == t[..2]);
                let next = t[..2].iter().fold(top, |a, v| a.max(v + 1));
                edge.map_or(16, |e| e as u32) + if t[2] == next { 0 } else { 17 }
            });
            let how = c.token(TRIANGLES + if edges.is_empty() { 7 } else { before }, how);
            let (edge, old) = (how % 17, how >= 17);
            before = match (edge, old) {
                (0, false) => 0,
                (1, false) => 1,
                (16, _) => 2,
                (0, true) => 3,
                (1, true) => 4,
                (_, false) => 5,
                _ => 6,
            };
            let (mut tri, mut d) = ([0u8; 3], NO);
            let mut known = 0;
            if edge < 16 {
                let at = edges.len().checked_sub(1 + edge as usize).ok_or(BAD)?;
                let e = std::mem::replace(&mut edges[at], [NO; 3]);
                if e[0] == NO {
                    return Err(BAD);
                }
                (tri, d) = ([e[0], e[1], 0], e[2]);
                known = 2;
            }
            for j in known..3 {
                let old = if j == 2 { old } else { c.token(TRIANGLES + 8, t.map_or(0, |t| (t[j] != top) as u32)) != 0 };
                if old {
                    let below = c.number(TRIANGLES + 9 + (known == 0) as usize, t.map_or(0, |t| (top - 1 - t[j]) as u32));
                    tri[j] = (top as u32).checked_sub(1).and_then(|v| v.checked_sub(below)).ok_or(BAD)? as u8;
                    continue;
                }
                if top as usize >= MAX_CLUSTER_POINTS {
                    return Err(BAD);
                }
                tri[j] = top;
                top += 1;
                let (a, b) = match j {
                    0 => (NO, NO),
                    1 => (tri[0], tri[0]),
                    _ => (tri[0], tri[1]),
                };
                self.point(c, cl, from, Way::new(a, b, d, i as u8));
            }
            edges.push([tri[0], tri[2], tri[1]]);
            edges.push([tri[2], tri[1], tri[0]]);
            if known == 0 {
                edges.push([tri[1], tri[0], tri[2]]);
            }
            self.to.corners.extend(tri);
        }
        Ok(())
    }

    /// Corners as they lie, then the points one after the other.
    fn loose<C: Coder>(&mut self, c: &mut C, cl: &Cluster, from: usize, s: Option<(&Cluster, &[u8])>) -> Result<()> {
        let n = c.bits(s.map_or(0, |s| s.0.points as u32), 7);
        if n as usize > MAX_CLUSTER_POINTS {
            return Err(BAD);
        }
        let mut next = 0u8;
        for i in 0..cl.triangles as usize * 3 {
            let below = c.number(HEADS + 18, s.map_or(0, |s| next.wrapping_sub(s.1[i]) as u32)) as u8;
            let v = next.wrapping_sub(below);
            self.to.corners.push(v);
            next = next.wrapping_add((v == next) as u8);
        }
        for i in 0..n as u8 {
            let a = i.checked_sub(1).unwrap_or(NO);
            self.point(c, cl, from, Way::new(a, a, NO, 0));
        }
        Ok(())
    }
}

/// Points in the order of their first use, and none without a triangle: true but for leaves and for
/// clusters that keep a point for others to aim at.
fn tidy(c: &Cluster, corners: &[u8]) -> bool {
    let mut next = 0;
    corners.iter().all(|&v| {
        let good = v <= next;
        next += (v == next) as u8;
        good
    }) && next == c.points
}

fn shape<C: Coder>(c: &mut C, s: Option<&Group>, to: &mut Group) -> Result<Vec<Way>> {
    let clusters = c.bits(s.map_or(0, |s| s.clusters.len() as u32), 8) as usize;
    ranges(c, s, to);
    let n = c.bits(s.map_or(0, |s| s.textures.len() as u32), 8) as usize;
    let mut last = Worn::default();
    for i in 0..n {
        let t = s.map(|s| s.textures[i]);
        last.texture = id(c, HEADS + 13, t.map(|t| t.texture), last.texture);
        last.mip = small(c, HEADS + 14, t.map(|t| t.mip as i8), last.mip as i8) as u8;
        to.textures.push(last);
    }
    let n = c.bits(s.map_or(0, |s| s.slots.len() as u32), 4) as usize;
    let mut group = 0;
    for i in 0..n {
        let t = s.map(|s| s.slots[i]);
        group = id(c, HEADS + 15, t.map(|t| t.group), group);
        let bank = c.token(HEADS + 16, t.map_or(0, |t| t.bank as u32)) as u8;
        to.slots.push(Slot { group, bank });
    }

    let mut last = Cluster { source: NO_SOURCE, ..Default::default() };
    let mut source = 0;
    let mut x = Shaper {
        s,
        to,
        ways: Vec::with_capacity(clusters * 48),
        known: Places::new(s.map_or(&[], |s| &s.points)),
        place_of: Vec::with_capacity(clusters * 48),
        latest: Vec::with_capacity(clusters * 32),
        recent: Vec::with_capacity(Shaper::RECENT + 1),
        was_old: false,
        old: 0,
        last: Point::default(),
    };
    for k in 0..clusters {
        let t = s.map(|s| (&s.clusters[k], s.corners_of(&s.clusters[k])));
        let mut cl = head(c, t.map(|t| t.0), &last, &mut source);
        let from = x.to.points.len();
        (cl.first_point, cl.first_corner) = (from as u32, x.to.corners.len() as u32);
        if cl.triangles as usize > MAX_CLUSTER_TRIANGLES || !(-20..=20).contains(&cl.unit) {
            return Err(BAD);
        }
        if k > 0 {
            let finer = last.unit as i32 - cl.unit as i32;
            x.last.place = x.last.place.map(|v| if finer > 0 { v.wrapping_shl(finer as u32) } else { v >> (-finer).min(31) });
        }
        if c.token(HEADS + 17, t.map_or(0, |t| !tidy(t.0, t.1) as u32)) != 0 {
            x.loose(c, &cl, from, t)?;
        } else {
            x.triangles(c, &cl, from, t.map(|t| t.1.as_chunks().0))?;
        }
        cl.points = (x.to.points.len() - from) as u8;
        if C::HEADS {
            let corners = x.to.corners[cl.first_corner as usize..].as_chunks::<3>().0;
            if corners.iter().flatten().any(|v| *v >= cl.points) {
                return Err(BAD);
            }
            bounds(c, t.map(|t| t.0), &mut cl, &x.to.points[from..], corners);
        }
        last = cl;
        x.to.clusters.push(cl);
    }
    Ok(x.ways)
}

fn wide(v: [u8; 4]) -> [i32; 4] {
    v.map(|v| v as i32)
}

/// What stands beside four values: both ends of the edge, the twin, and how near is near enough.
struct Beside {
    a: [i32; 4],
    b: [i32; 4],
    twin: Option<[i32; 4]>,
    near: i32,
}
/// Four values. The second goes first, since the first and third tend to be off as much as it is.
#[inline(always)]
fn four<C: Coder>(c: &mut C, at: usize, s: Option<[i32; 4]>, x: Beside, mut list: Option<&mut Recent<[i32; 4]>>) -> [i32; 4] {
    let (has, like) = (x.twin.is_some() as usize, x.twin.unwrap_or(x.a));
    let alike = |s: [i32; 4], t: &[i32; 4]| (0..4).all(|k| (s[k] - t[k]).abs() <= x.near);
    let snap = |off: i32| if off.abs() <= x.near { 0 } else { off };
    // 0: as beside it. 1: new. Then one of the last ones.
    let how = s.map_or(0, |s| {
        if alike(s, &like) {
            return 0;
        }
        list.as_ref().and_then(|l| l.find(|t| alike(s, t))).map_or(1, |i| i + 2)
    });
    let how = c.token(at + has * 2 + (x.a == x.b) as usize, how) as usize;
    if how != 1 {
        let old = if how == 0 { None } else { list.and_then(|l| l.take(how - 2)) };
        return old.unwrap_or(like);
    }
    let guess: [i32; 4] = std::array::from_fn(|k| if has == 1 { like[k] } else { (x.a[k] + x.b[k]) >> 1 });
    let mut q = [0; 4];
    let context = at + 12 + size(x.a[1] - x.b[1]) + 3 * has;
    let off = c.signed(context, s.map_or(0, |s| snap(s[1] - guess[1])));
    q[1] = guess[1].wrapping_add(off);
    for (i, k) in [0, 2].into_iter().enumerate() {
        let guess = guess[k].wrapping_add(off);
        q[k] = guess.wrapping_add(c.signed(at + 5 + i * 3 + size(off), s.map_or(0, |s| snap(s[k] - guess))));
    }
    q[3] = guess[3].wrapping_add(c.signed(at + 11, s.map_or(0, |s| snap(s[3] - guess[3]))));
    if let Some(l) = &mut list {
        l.add(q);
    }
    q
}
fn bytes(v: [i32; 4], most: i32) -> [u8; 4] {
    v.map(|v| v.clamp(0, most) as u8)
}

/// Pictures that lie along an axis of the world: metres of the picture to one of the world, 24 ways.
const WAYS: u32 = 24;
fn slope(way: u32) -> (f64, usize) {
    let s = [1.0, 0.5, 0.25, 2.0][way as usize / 6 % 4];
    (if way & 1 == 1 { -s } else { s }, way as usize % 6 / 2)
}
#[inline(always)]
fn lay(way: u32, at: [f64; 3], from: f64, step: f64) -> i32 {
    let (s, axis) = slope(way);
    ((s * at[axis] + from) / step).round() as i32
}
/// For the writer: the way of u and of v, and which of the last offsets.
fn laid(offsets: &Recent<f64>, uv: [i32; 2], at: [f64; 3], step: f64) -> Option<[(u32, u32); 2]> {
    let one = |v: i32| {
        offsets.0.iter().zip(0..).find_map(|(from, i)| {
            (0..WAYS).find(|w| lay(*w, at, *from, step).wrapping_sub(v).unsigned_abs() <= 2).map(|w| (w, i))
        })
    };
    Some([one(uv[0])?, one(uv[1])?])
}
/// Notes the offsets of a triangle whose picture lies along the axes.
fn learn(offsets: &mut Recent<f64>, t: [([f64; 3], [i32; 2]); 3], step: f64) {
    for k in 0..2 {
        let u = t.map(|t| t.1[k] as f64 * step);
        let (q1, q2) = (u[1] - u[0], u[2] - u[0]);
        if q1.abs().max(q2.abs()) < 32.0 * step {
            continue;
        }
        let fits = |way: &u32| {
            let (s, a) = slope(*way);
            let off = |i: usize, q: f64| (q - s * (t[i].0[a] - t[0].0[a])).abs();
            off(1, q1) <= 2.5 * step && off(2, q2) <= 2.5 * step
        };
        if let Some(way) = (0..WAYS).find(fits) {
            let (s, a) = slope(way);
            let from = ((u[0] - s * t[0].0[a]) * 256.0).round() / 256.0;
            match offsets.find(|o| (o - from).abs() < 0.003) {
                Some(i) => {
                    offsets.take(i as usize);
                }
                None => offsets.add(from),
            }
        }
    }
}

/// Where a point stands: itself, both ends of the edge it was found over, the point behind that edge, and
/// the units of its places and the metres to a step of its uv.
struct Spot<'a> {
    q: &'a Point,
    a: &'a Point,
    b: &'a Point,
    d: Option<Point>,
    unit: i8,
    step: f64,
}
/// uvs so far.
struct Pictures {
    last: Recent<[i32; 2]>,
    offsets: Recent<f64>,
    /// Steps of the uv to one unit of a place, on the last edge.
    scale: f32,
}
impl Pictures {
    /// `beside` is that of its twin, or of `a`.
    #[inline(always)]
    fn uv<C: Coder>(&mut self, c: &mut C, s: Option<[i32; 2]>, w: &Way, p: Spot, beside: [i32; 2]) -> [i32; 2] {
        let Spot { q, a, b, d, unit, step } = p;
        let kind = w.kind();
        let whole = |v: f32| v.round().clamp(-1e9, 1e9) as i32;
        let mut guess = a.uv;
        if let Some(d) = &d {
            // As the picture on the triangle behind the edge would go on.
            let (e1, e2, e3) = (sub(b.place, a.place), sub(d.place, a.place), sub(q.place, a.place));
            let (d11, d12, d22, d31, d32) = (dot(e1, e1), dot(e1, e2), dot(e2, e2), dot(e3, e1), dot(e3, e2));
            let det = d11 * d22 - d12 * d12;
            if det > d11 * d22 * 1e-6 {
                let (v, w) = ((d22 * d31 - d12 * d32) / det, (d11 * d32 - d12 * d31) / det);
                guess = std::array::from_fn(|k| {
                    let (a, b, d) = (a.uv[k] as f32, b.uv[k] as f32, d.uv[k] as f32);
                    whole(a + v * (b - a) + w * (d - a))
                });
            }
        }
        // Pictures are seldom stretched. So two points give the third but for a mirror, and one gives the
        // next if the picture lies along the edge.
        let other: [[i32; 2]; 4] = if d.is_some() || w.a == NO {
            [guess; 4]
        } else if w.a == w.b {
            let e = sub(q.place, a.place);
            let l = (dot(e, e).sqrt() * self.scale).round().min(1e9) as i32;
            let [u, v] = a.uv;
            [[u.wrapping_add(l), v], [u, v.wrapping_add(l)], [u.wrapping_sub(l), v], [u, v.wrapping_sub(l)]]
        } else {
            let (e, f) = (sub(b.place, a.place), sub(q.place, a.place));
            let (ee, x) = (dot(e, e).max(1e-9), cross(e, f));
            let (along, up) = (dot(e, f) / ee, dot(x, x).sqrt() / ee);
            let t: [f32; 2] = std::array::from_fn(|k| b.uv[k] as f32 - a.uv[k] as f32);
            let at = |up: f32| {
                let m = [whole(t[0] * along - t[1] * up), whole(t[1] * along + t[0] * up)];
                [a.uv[0].wrapping_add(m[0]), a.uv[1].wrapping_add(m[1])]
            };
            [at(up), at(-up), guess, guess]
        };
        let at = q.at(unit);
        let mut found = [(0u32, 0u32); 2];
        let off = |s: [i32; 2], g: [i32; 2]| {
            s[0].wrapping_sub(g[0]).unsigned_abs().max(s[1].wrapping_sub(g[1]).unsigned_abs())
        };
        // 0: as guessed. 1: as beside it. 2: near the guess. 3 to 6: near one of the others. 7: along an
        // axis. Then one of the last ones.
        let how = s.map_or(0, |s| {
            if s == guess {
                return 0;
            }
            if s == beside {
                return 1;
            }
            if let Some(i) = self.last.find(|t| *t == s) {
                return i + 8;
            }
            if let Some(f) = laid(&self.offsets, s, at, step) {
                found = f;
                return 7;
            }
            let k = (0..4).min_by_key(|k| off(s, other[*k])).unwrap_or(0);
            let far = off(s, other[k]);
            if far < 6 && far < off(s, guess) { k as u32 + 3 } else { 2 }
        });
        let how = c.token(UVS + kind + 3 * (w.twin != NONE) as usize, how) as usize;
        let mut uv = [0; 2];
        match how {
            0 => uv = guess,
            1 => uv = beside,
            2 => {
                let context = UVS + 6 + kind.min(1) * 4;
                let first = c.signed(context, s.map_or(0, |s| s[0].wrapping_sub(guess[0])));
                let second = c.signed(context + 1 + size(first), s.map_or(0, |s| s[1].wrapping_sub(guess[1])));
                uv = [guess[0].wrapping_add(first), guess[1].wrapping_add(second)];
            }
            3..=6 => {
                let g = other[how - 3];
                for k in 0..2 {
                    let context = UVS + 14 + k + 2 * (w.a == w.b) as usize;
                    uv[k] = g[k].wrapping_add(c.signed(context, s.map_or(0, |s| s[k].wrapping_sub(g[k]))));
                }
            }
            7 => {
                for k in 0..2 {
                    let way = c.token(UVS + 18, found[k].0).min(WAYS - 1);
                    let i = c.token(UVS + 19, found[k].1);
                    let from = self.offsets.take(i as usize).unwrap_or(0.0);
                    // Taking the first one has moved the second.
                    if k == 0 && found[1].1 <= i {
                        found[1].1 = if found[1].1 == i { 0 } else { found[1].1 + 1 };
                    }
                    let g = lay(way, at, from, step);
                    uv[k] = g.wrapping_add(c.signed(UVS + 20, s.map_or(0, |s| s[k].wrapping_sub(g))));
                }
            }
            _ => uv = self.last.take(how - 8).unwrap_or_default(),
        }
        if w.a != NO {
            let (e, t) = (sub(q.place, a.place), [uv[0] as f32 - a.uv[0] as f32, uv[1] as f32 - a.uv[1] as f32]);
            let (ee, tt) = (dot(e, e), t[0] * t[0] + t[1] * t[1]);
            if ee > 0.0 && tt > 0.0 {
                self.scale = (tt / ee).sqrt();
            }
            if w.a != w.b && (2..7).contains(&how) {
                learn(&mut self.offsets, [(a.at(unit), a.uv), (b.at(unit), b.uv), (at, uv)], step);
            }
        }
        if how == 0 || (2..7).contains(&how) {
            self.last.add(uv);
        }
        uv
    }
}

/// Aims so far.
struct Aims {
    seen: Vec<u16>,
    newest: u16,
}
impl Aims {
    #[inline(always)]
    fn aim<C: Coder>(&mut self, c: &mut C, s: Option<u16>, w: &Way, a: u16, b: u16) -> u16 {
        let (next, newest) = (self.newest.wrapping_add(1), self.newest);
        // 0, 1: that of either end of the edge. 2: none. 3: the one after the newest. 4: another of its
        // cluster. 5: one named before. 6: any.
        let how = s.map_or(0, |t| match t {
            _ if t == a => 0,
            _ if t == b => 1,
            NO_AIM => 2,
            _ if t == next => 3,
            _ if self.seen.contains(&t) => 5,
            _ if t >> 6 == newest >> 6 => 4,
            _ => 6,
        });
        let how = c.token(AIMS + w.kind() + 3 * (w.twin != NONE) as usize, how);
        let aim = match how {
            0 => return a,
            1 => return b,
            2 => return NO_AIM,
            3 => next,
            4 => {
                let off = c.signed(AIMS + 6, s.map_or(0, |s| s as i32 - newest as i32));
                newest & !63 | newest.wrapping_add(off as u16) & 63
            }
            5 => {
                let n = self.seen.len();
                let i = s.and_then(|s| self.seen.iter().rposition(|t| *t == s)).map_or(0, |i| n - 1 - i);
                let i = c.number(AIMS + 7, i as u32) as usize;
                return n.checked_sub(1).and_then(|n| n.checked_sub(i)).map_or(NO_AIM, |i| self.seen[i]);
            }
            _ => {
                let other = c.token(AIMS + 8, s.map_or(0, |s| (s >> 12 != newest >> 12) as u32)) != 0;
                let slot = if other { c.bits(s.map_or(0, |s| s as u32 >> 12), 4) as u16 } else { newest >> 12 };
                let guess = if other { 0 } else { newest >> 6 & 63 };
                let off = c.signed(AIMS + 9 + other as usize, s.map_or(0, |s| (s >> 6 & 63) as i32 - guess as i32));
                let cluster = guess.wrapping_add(off as u16) & 63;
                aim(slot, cluster, c.number(AIMS + 11, s.map_or(0, |s| s as u32 & 63)) as u16 & 63)
            }
        };
        self.newest = aim;
        self.seen.push(aim);
        aim
    }
}

/// What each point looks like. `base` is there for a near part, whose clusters have no triangles.
fn looks<C: Coder>(c: &mut C, s: Option<&Group>, to: &mut Group, ways: &[Way], base: Option<&Group>) {
    let loss = c.loss();
    let (color_near, author_near, normal_near) = (loss.color as i32, loss.author as i32, loss.normal as i32);
    let mut last = Point::default();
    let mut twin_differed = 0;
    let mut sum = [[0f32; 3]; MAX_CLUSTER_POINTS];
    let mut aims = Aims { seen: Vec::with_capacity(256), newest: 0 };
    let mut pictures = Pictures { last: Recent(vec![[0; 2]]), offsets: Recent(vec![0.0]), scale: 0.0 };
    let (mut authors, mut extras) = (Recent(vec![[0; 4]]), Recent(vec![[0u16; 4]]));
    for k in 0..to.clusters.len() {
        let cl = to.clusters[k];
        let (from, n) = (cl.first_point as usize, cl.points as usize);
        if n == 0 {
            continue;
        }
        let corners = match base {
            Some(b) => b.corners_of(&b.clusters[k]),
            None => &to.corners[cl.first_corner as usize..][..cl.triangles as usize * 3],
        };
        let corners = corners.as_chunks::<3>().0;
        let on = |part: u8| cl.parts & part != 0;
        let (unit, step) = (base.map_or(cl.unit, |b| b.clusters[k].unit), two_to(cl.uv_unit));
        let points = &mut to.points;
        if on(parts::NORMAL) {
            sum[..n].fill([0.0; 3]);
            for t in corners {
                let [p, q, r] = t.map(|v| points[from + v as usize].place);
                let x = cross(sub(q, p), sub(r, p));
                for v in t {
                    let to = &mut sum[*v as usize];
                    (0..3).for_each(|k| to[k] += x[k]);
                }
            }
        }
        let far = |a: [u8; 4], b: [u8; 4], near: i32| (0..4).any(|k| (a[k] as i32 - b[k] as i32).abs() > near);
        let apart = |a: [i8; 2], b: [i8; 2]| (0..2).map(|k| (a[k] as i32 - b[k] as i32).abs()).max().unwrap_or(0);
        for i in 0..n {
            let w = &ways[from + i];
            let s = s.map(|s| &s.points[from + i]);
            let twin = points.get(w.twin as usize).copied();
            let mut q = points[from + i];
            if let Some(t) = &twin {
                // What the cluster doesn't hold must stay 0, whatever the loss.
                let near = |part: u8, near: i32| if on(part) { near } else { 0 };
                let differs = c.token(TRIANGLES + 22 + twin_differed, s.map_or(0, |s| {
                    ((s.light, s.uv, s.aim, s.extra) != (t.light, t.uv, t.aim, t.extra)
                        || apart(s.normal, t.normal) > near(parts::NORMAL, normal_near)
                        || far(s.color, t.color, near(parts::COLOR, color_near))
                        || far(s.lit, t.lit, near(parts::LIT, color_near))
                        || far(s.author, t.author, near(parts::AUTHOR, author_near))) as u32
                }));
                twin_differed = (differs != 0) as usize;
                if differs == 0 {
                    last = Point { place: q.place, fine: q.fine, fine_bits: q.fine_bits, ..*t };
                    points[from + i] = last;
                    continue;
                }
            }
            let near = |v: u8| if v == NO { last } else { points[from + v as usize] };
            let (a, b, d) = (near(w.a), near(w.b), (w.d != NO).then(|| near(w.d)));
            let (kind, has) = (w.kind(), twin.is_some() as usize);
            let beside = twin.as_ref().unwrap_or(&a);
            if on(parts::NORMAL) {
                let mean = octahedral(sum[i]);
                let face = corners.get(w.triangle as usize).map_or(mean, |t| {
                    let [x, y, z] = t.map(|v| points[from + v as usize].place);
                    octahedral(cross(sub(y, x), sub(z, x)))
                });
                // 0: the mean of its faces. 1: as beside it. 2: its first face's. 3: a step from the mean.
                let how = c.token(NORMALS + kind + 3 * has, s.map_or(0, |s| {
                    let of = [mean, beside.normal, face];
                    let exact = of.iter().position(|g| *g == s.normal);
                    exact.or_else(|| of.iter().position(|g| apart(*g, s.normal) <= normal_near)).unwrap_or(3) as u32
                }));
                q.normal = match how {
                    0 => mean,
                    1 => beside.normal,
                    2 => face,
                    _ => {
                        let one = small(c, NORMALS + 6, s.map(|s| s.normal[0]), mean[0]);
                        let much = size(one.wrapping_sub(mean[0]) as i32) > 1;
                        [one, small(c, NORMALS + 7 + much as usize, s.map(|s| s.normal[1]), mean[1])]
                    }
                };
            }
            if on(parts::COLOR) {
                let x = Beside { a: wide(a.color), b: wide(b.color), twin: twin.map(|t| wide(t.color)), near: color_near };
                q.color = bytes(four(c, COLORS, s.map(|s| wide(s.color)), x, None), 63);
            }
            if on(parts::LIT) {
                let x = Beside { a: wide(a.lit), b: wide(b.lit), twin: twin.map(|t| wide(t.lit)), near: color_near };
                q.lit = bytes(four(c, LITS, s.map(|s| wide(s.lit)), x, None), 63);
            }
            if on(parts::LIGHT) {
                let same = has * 2 + (a.light == b.light) as usize;
                if c.token(LIGHTS + same, s.map_or(0, |s| (s.light != beside.light) as u32)) == 0 {
                    q.light = beside.light;
                } else {
                    let mut much = size(a.light[0] as i32 - b.light[0] as i32);
                    for k in 0..2 {
                        let mean = (a.light[k] as i32 + b.light[k] as i32) >> 1;
                        let guess = twin.map_or(mean, |t| t.light[k] as i32);
                        let off = c.signed(LIGHTS + 4 + k * 5 + much, s.map_or(0, |s| s.light[k] as i32 - guess));
                        q.light[k] = guess.wrapping_add(off) as u8;
                        much = size(off);
                    }
                }
            }
            if on(parts::UV) {
                let spot = Spot { q: &q, a: &a, b: &b, d, unit, step };
                q.uv = pictures.uv(c, s.map(|s| s.uv), w, spot, beside.uv);
            }
            if on(parts::AIM) {
                q.aim = aims.aim(c, s.map(|s| s.aim), w, a.aim, b.aim);
            }
            if on(parts::AUTHOR) {
                let x = Beside { a: wide(a.author), b: wide(b.author), twin: twin.map(|t| wide(t.author)), near: author_near };
                q.author = bytes(four(c, AUTHORS, s.map(|s| wide(s.author)), x, Some(&mut authors)), 255);
            }
            if on(parts::EXTRA) {
                // 0: as beside it. 1: new. Then one of the last ones.
                let how = s.map_or(0, |s| {
                    if s.extra == beside.extra {
                        return 0;
                    }
                    extras.find(|t| *t == s.extra).map_or(1, |i| i + 2)
                });
                q.extra = match c.token(EXTRAS + has * 2 + (a.extra == b.extra) as usize, how) as usize {
                    0 => beside.extra,
                    1 => {
                        let v = std::array::from_fn(|k| {
                            let (x, y) = (a.extra[k] as i32, b.extra[k] as i32);
                            let guess = twin.map_or((x + y) >> 1, |t| t.extra[k] as i32);
                            let off = c.signed(EXTRAS + 4 + k * 4 + size(x - y), s.map_or(0, |s| s.extra[k] as i32 - guess));
                            guess.wrapping_add(off) as u16 & 1023
                        });
                        extras.add(v);
                        v
                    }
                    i => extras.take(i - 2).unwrap_or_default(),
                };
            }
            points[from + i] = q;
            last = q;
        }
    }
}
