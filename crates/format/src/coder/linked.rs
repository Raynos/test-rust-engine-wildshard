//! What each number of a [`Group`] is guessed from, by `packing::LEARNT` and `packing::LINKED`. This is `model` with
//! better guesses. It has the kinds of numbers after the old ones, and a table of its own. A group that nothing finer
//! leads into may be written with the coarser groups in view that its slots name: most of its points are theirs too.
//!
//! First the head of the group, then its clusters with their triangles and places, then what every point
//! looks like: by then all places are known, so normals and uvs can be guessed from the shape.
//!
//! `s` is always the true thing, and None for the reader. The numbers a reader sees may be anything, so
//! sums of them wrap round, and every place in a list is looked up with `get`.

use super::{BAD, Coder, Echo, Loss, OF_LINKED, first};
use crate::group::*;
use crate::point::{decode_normal, encode_normal};
use crate::read::Result;
use crate::{MAX_CLUSTER_POINTS, MAX_CLUSTER_TRIANGLES};

// First context of each kind: see `FAMILIES`.
const AT: usize = OF_LINKED.start;
const TRIANGLES: usize = first(AT);
const PLACES: usize = first(AT + 1);
const NORMALS: usize = first(AT + 2);
const COLORS: usize = first(AT + 3);
const LIGHTS: usize = first(AT + 4);
const UVS: usize = first(AT + 5);
const AIMS: usize = first(AT + 6);
const AUTHORS: usize = first(AT + 7);
const EXTRAS: usize = AUTHORS + 18;
const HEADS: usize = first(AT + 8);
const LITS: usize = first(AT + 9);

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
pub(super) fn octahedral(n: V) -> [i8; 2] {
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

/// A coarser group by its number in the zone.
#[derive(Clone, Copy, Debug)]
pub struct Above<'a> {
    pub number: u16,
    pub group: &'a Group,
}
/// A coarser group that a group leads into: what its slot of that number means.
#[derive(Clone, Copy)]
struct Upper<'a> {
    group: &'a Group,
    bank: u8,
}

/// The points of the coarser groups by their places, in a grid whose cells are found by hash.
#[derive(Default)]
struct Coarse<'u> {
    /// Sorted by cell.
    points: Vec<Known<'u>>,
    /// By the hash of a cell: where its points begin in that list. One more at the end.
    begin: Vec<u32>,
    /// Cells to a metre.
    fine: f64,
    /// By point of the finer group: one of the points it stands on, or `NONE`.
    of: Vec<u32>,
}
#[derive(Clone, Copy)]
struct Known<'u> {
    at: [f64; 3],
    cell: [i32; 3],
    p: &'u Point,
    uv_unit: i8,
    parts: u8,
    /// Its place is taken by a point of the finer group.
    taken: bool,
}
/// How many places round a guess can be named.
const ROUND: usize = 64;
/// Their distances, each with its number in its lowest bits, and which points they are.
struct Round {
    key: [u32; ROUND],
    point: [u32; ROUND],
}
impl<'u> Coarse<'u> {
    /// Notes the points of the clusters that are named, a bit for each of a slot's bank.
    fn new(up: &[Upper<'u>], named: &[u64]) -> Self {
        let clusters = || {
            up.iter().zip(named).flat_map(|(u, bits)| {
                let bank = u.group.clusters.iter().skip(u.bank as usize * BANK).take(BANK);
                bank.enumerate().filter(move |(i, _)| bits >> i & 1 != 0).map(|(_, c)| (u.group, c))
            })
        };
        let n = clusters().map(|(_, c)| c.points as usize).sum::<usize>();
        if n == 0 {
            return Self::default();
        }
        let mut all: Vec<Known> = Vec::with_capacity(n);
        let (mut low, mut high) = ([f64::MAX; 3], [f64::MIN; 3]);
        for (g, c) in clusters() {
            for p in g.points_of(c) {
                let at = p.at(c.unit).map(|v| v + 0.0);
                (0..3).for_each(|k| (low[k], high[k]) = (low[k].min(at[k]), high[k].max(at[k])));
                all.push(Known { at, cell: [0; 3], p, uv_unit: c.uv_unit, parts: c.parts, taken: false });
            }
        }
        // They lie on surfaces, so this many times their distance, more or less, is a cell.
        let long = (0..3).map(|k| high[k] - low[k]).fold(0.0, f64::max);
        let mut to = Self { fine: (n as f64).sqrt() / (long.max(1e-6) * WIDE), ..Default::default() };
        let size = n.next_power_of_two();
        to.begin = vec![0; size + 1];
        all.iter_mut().for_each(|k| k.cell = to.cell(k.at));
        let hashes: Vec<u32> = all.iter().map(|k| Self::hash(k.cell) & (size as u32 - 1)).collect();
        hashes.iter().for_each(|h| to.begin[*h as usize + 1] += 1);
        // Each look goes through a whole bucket. A made-up file could have all its points in one and take a second to read.
        if to.begin.iter().any(|n| *n > CROWD) {
            return Self::default();
        }
        (0..size).for_each(|i| to.begin[i + 1] += to.begin[i]);
        let mut next = to.begin.clone();
        to.points = all.clone();
        for (k, h) in all.iter().zip(&hashes) {
            to.points[next[*h as usize] as usize] = *k;
            next[*h as usize] += 1;
        }
        to
    }
    #[inline(always)]
    fn cell(&self, at: [f64; 3]) -> [i32; 3] {
        at.map(|v| (v * self.fine).floor() as i32)
    }
    #[inline(always)]
    fn hash(c: [i32; 3]) -> u32 {
        let h = (c[0] as u32).wrapping_mul(0x9e37_79b1) ^ (c[1] as u32).wrapping_mul(0x85eb_ca77) ^ (c[2] as u32).wrapping_mul(0xc2b2_ae3d);
        h ^ h >> 15
    }
    /// The points with this hash.
    #[inline(always)]
    fn bucket(&self, c: [i32; 3]) -> std::ops::Range<usize> {
        let h = Self::hash(c) as usize & (self.begin.len() - 2);
        self.begin[h] as usize..self.begin[h + 1] as usize
    }
    /// The places in the eight cells round a guess that no point has taken yet, and how far they are.
    #[inline(always)]
    fn round(&self, guess: [f64; 3]) -> Round {
        let mut to = Round { key: [u32::MAX; ROUND], point: [0; ROUND] };
        // The guess's own cell, and in each direction the one that it is nearer to.
        let low = guess.map(|v| (v * self.fine - 0.5).floor() as i32);
        let mut n = 0;
        for i in 0..8 {
            let c: [i32; 3] = std::array::from_fn(|k| low[k].wrapping_add(i >> k & 1));
            for at in self.bucket(c) {
                let k = &self.points[at];
                if k.taken || n == ROUND || k.cell != c {
                    continue;
                }
                let d: [f32; 3] = std::array::from_fn(|i| (k.at[i] - guess[i]) as f32);
                to.key[n] = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).to_bits() & !63 | n as u32;
                to.point[n] = at as u32;
                n += 1;
            }
        }
        to
    }
    /// Which of the places round the guess is the one with `nth` nearer ones.
    fn nth(&self, guess: [f64; 3], nth: usize) -> Option<u32> {
        if nth >= ROUND {
            return None;
        }
        let mut to = self.round(guess);
        let mut one = u32::MAX;
        for _ in 0..=nth {
            one = to.key.iter().fold(u32::MAX, |a, b| if *b < a { *b } else { a });
            if one == u32::MAX {
                return None;
            }
            to.key[one as usize & 63] = u32::MAX;
        }
        Some(to.point[one as usize & 63])
    }
    /// For the writer: how many are nearer than this place, if it can be named.
    fn rank(&self, guess: [f64; 3], at: [f64; 3]) -> Option<usize> {
        (0..ROUND).map_while(|nth| self.nth(guess, nth)).position(|i| self.points[i as usize].at == at)
    }
    /// For the writer: a point at this place that isn't taken.
    fn find(&self, at: [f64; 3]) -> Option<u32> {
        let i = self.bucket(self.cell(at)).find(|i| self.points[*i].at == at && !self.points[*i].taken)?;
        (i < 1 << 16).then_some(i as u32)
    }
    /// Takes the place of this point, with all points that are there.
    fn take(&mut self, i: u32) -> [f64; 3] {
        let at = self.points[i as usize].at;
        for k in self.bucket(self.points[i as usize].cell) {
            let k = &mut self.points[k];
            k.taken |= k.at == at;
        }
        at
    }
    /// The points at the place of the finer group's point `i`.
    #[inline(always)]
    fn at(&self, i: usize) -> impl Iterator<Item = &Known<'u>> {
        let of = self.of.get(i).filter(|n| **n != NONE).map(|n| self.points[*n as usize].at);
        let bucket = of.map_or(0..0, |at| self.bucket(self.cell(at)));
        self.points[bucket].iter().filter(move |k| Some(k.at) == of)
    }
}
/// How many times their usual distance the cells of the coarser form's places are wide.
const WIDE: f64 = 2.5;
/// With more points than this in one bucket the coarser form isn't looked at.
const CROWD: u32 = 1024;

/// `above` has to have every group that a slot names, or be None: then none is looked at.
pub(super) fn group<C: Coder>(c: &mut C, s: Option<&Group>, above: Option<&[Above]>, to: &mut Group) -> Result<Vec<Way>> {
    let s = if C::READS { None } else { s };
    to.clear();
    let (ways, coarse) = shape(c, s, above, to)?;
    looks(c, s, to, &ways, None, &coarse);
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
    shape(&mut Walk, Some(group), None, &mut Group::default()).map(|v| v.0)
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
    looks(c, s, to, &ways, Some(base), &Coarse::default());
    to.points.iter_mut().for_each(|p| p.place = [0; 3]);
    Ok(())
}

/// What a reader will have of a group that was written with this loss. For pictures, before any table.
/// Of a near part if `base` is there, which must be as the reader has it.
pub fn as_read(s: &Group, base: Option<&Group>, loss: Loss) -> Result<Group> {
    let mut to = Group::default();
    match base {
        None => drop(group(&mut Echo(loss), Some(s), None, &mut to)?),
        Some(b) => near(&mut Echo(loss), Some(s), b, &walk(b)?, &mut to)?,
    }
    to.check()?;
    Ok(to)
}

fn ranges<C: Coder>(c: &mut C, s: Option<&Group>, to: &mut Group) {
    let s = if C::READS { None } else { s };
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
    let v = if C::READS { None } else { v };
    guess.wrapping_add(c.signed(context, v.map_or(0, |v| v.wrapping_sub(guess) as i32)) as i8)
}

/// The head of a cluster, without counts of points, ball and cone. `last` is the cluster before it, and
/// `source` the last one that was named.
fn head<C: Coder>(c: &mut C, s: Option<&Cluster>, last: &Cluster, source: &mut u16) -> Cluster {
    let s = if C::READS { None } else { s };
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
    let s = if C::READS { None } else { s };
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

/// How many of the last places can be named.
const RECENT: usize = 30;
/// Points of a group while it is read, and what guesses at places need.
struct Shaper<'a, 'b, 'u> {
    s: Option<&'a Group>,
    up: &'b [Upper<'u>],
    /// The points of the coarser groups.
    coarse: Coarse<'u>,
    /// By place: which of those it stands on.
    spot_of: Vec<u32>,
    aims: Aims,
    /// The last new place was one of the coarser form.
    stayed: bool,
    to: &'b mut Group,
    ways: Vec<Way>,
    known: Places<'a>,
    /// Places by number: that of each point, and the latest point at each.
    place_of: Vec<u32>,
    latest: Vec<u32>,
    /// The last places used, newest first.
    recent: [u32; RECENT],
    /// The last point was at an old place, and which old point was named last.
    was_old: bool,
    old: i32,
    /// The last point, in units of its cluster.
    last: Point,
}
impl Shaper<'_, '_, '_> {
    /// Where the point that an aim names is, in units of the cluster that is being read, if that is known by now.
    fn target(&self, aim: u16, cl: &Cluster, from: usize) -> Option<[i32; 3]> {
        if aim == NO_AIM {
            return None;
        }
        let [slot, cluster, point] = aim_parts(aim).map(|v| v as usize);
        let one = |g: &Group, c: &Cluster| Some(g.points.get(c.first_point as usize + point)?.at(c.unit));
        let at = if slot == OWN as usize {
            match self.to.clusters.get(cluster) {
                Some(c) => one(self.to, c),
                None if cluster == self.to.clusters.len() => Some(self.to.points.get(from + point)?.at(cl.unit)),
                None => None,
            }
        } else {
            let u = self.up.get(slot)?;
            one(u.group, u.group.clusters.get(u.bank as usize * BANK + cluster)?)
        }?;
        Some(within(at, cl.unit))
    }
    /// The next point of the cluster `cl`, whose points start at `from`. `w` has no twin yet.
    fn point<C: Coder>(&mut self, c: &mut C, cl: &Cluster, from: usize, mut w: Way) {
        let Way { a, b, d, .. } = w;
        let (n, kind) = (self.to.points.len() as u32, w.kind());
        let s = if C::READS { None } else { self.s.map(|s| &s.points[n as usize]) };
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
                self.recent.iter().filter(choice).nth(how - 2).and_then(|p| self.latest.get(*p as usize)).copied().unwrap_or(0)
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
                p.aim = q.aim;
            }
            if cl.parts & parts::AIM != 0 {
                let beside = if a == NO { self.last.aim } else { self.to.points[from + a as usize].aim };
                p.aim = self.aims.aim(c, s.map(|s| s.aim), &w, p.aim, beside);
            } else {
                p.aim = 0;
            }
        } else {
            let near = |v: u8| if v == NO { self.last } else { self.to.points[from + v as usize] };
            let (pa, pb) = (near(a), near(b));
            // The fourth corner of a parallelogram, or where the point beside it is.
            let guess: [i32; 3] = std::array::from_fn(|k| match d {
                NO => pa.place[k],
                _ => pa.place[k].wrapping_add(pb.place[k]).wrapping_sub(near(d).place[k]),
            });
            let mut stays = false;
            let mut on = NONE;
            if !self.coarse.points.is_empty() {
                let step = two_to(cl.unit);
                let from = guess.map(|v| v as f64 * step);
                // 0: none of them. 1: one that is farther off. Then the ones round the guess, the nearest first.
                let there = s.filter(|s| s.fine_bits == 0).map(|s| s.at(cl.unit));
                let rank = there.map_or(0, |at| match self.coarse.rank(from, at) {
                    Some(r) => r as u32 + 2,
                    None => self.coarse.find(at).is_some() as u32,
                });
                let rank = c.number(AIMS + 18 + kind * 2 + self.stayed as usize, rank);
                self.stayed = rank > 0;
                let found = match rank {
                    0 => None,
                    1 => {
                        let i = there.and_then(|at| self.coarse.find(at)).unwrap_or(0);
                        let n = u32::BITS - (self.coarse.points.len() as u32 - 1).leading_zeros();
                        Some(c.bits(i, n.min(16)).min(self.coarse.points.len() as u32 - 1))
                    }
                    _ => self.coarse.nth(from, rank as usize - 2),
                };
                if let Some(i) = found {
                    stays = true;
                    on = i;
                    p.place = within(self.coarse.take(i), cl.unit);
                }
            }
            if cl.parts & parts::AIM != 0 {
                if stays && c.token(AIMS + 24, s.map_or(0, |s| (s.aim != NO_AIM) as u32)) == 0 {
                    p.aim = NO_AIM;
                } else {
                    p.aim = self.aims.aim(c, s.map(|s| s.aim), &w, pa.aim, pb.aim);
                }
            }
            self.spot_of.push(on);
            let mut most = 0;
            let to = if stays { None } else { self.target(p.aim, cl, from).filter(|_| cl.parts & parts::AIM != 0) };
            for k in 0..3 {
                if stays {
                    break;
                }
                // Between where it is guessed to be and where it goes.
                let (guess, turn, context) = match to {
                    Some(t) => {
                        let gap = guess[k].wrapping_sub(t[k]);
                        let far = (32 - gap.unsigned_abs().leading_zeros()).min(11) as usize;
                        (t[k], gap < 0, PLACES + 18 + far * 3 + most)
                    }
                    None => (guess[k], false, PLACES + kind.min(1) * 9 + k * 3 + most),
                };
                let turned = |v: i32| if turn { v.wrapping_neg() } else { v };
                let off = turned(c.signed(context, s.map_or(0, |s| turned(s.place[k].wrapping_sub(guess)))));
                p.place[k] = guess.wrapping_add(off);
                most = most.max(size(off));
            }
            let fine = (pa.fine_bits > 0) as usize + (pb.fine_bits > 0) as usize;
            p.fine_bits = if stays { 0 } else { c.token(HEADS + 26 + fine, s.map_or(0, |s| s.fine_bits as u32)) as u8 };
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
        let at = if how > 0 { self.recent.iter().position(|p| *p == place) } else { None };
        match at {
            Some(i) => self.recent[..=i].rotate_right(1),
            None => {
                let old = self.recent;
                self.recent[1..].copy_from_slice(&old[..RECENT - 1]);
                self.recent[0] = place;
            }
        }
        self.ways.push(w);
        self.last = p;
        self.to.points.push(p);
    }

    /// Triangles over the open edges of those before them, each point at its first use.
    fn triangles<C: Coder>(&mut self, c: &mut C, cl: &Cluster, from: usize, s: Option<&[[u8; 3]]>) -> Result<()> {
        let s = if C::READS { None } else { s };
        // Both ends of an edge as the triangle beside it will have them, and the point across.
        let mut edges: Vec<[u8; 3]> = Vec::with_capacity(3 * MAX_CLUSTER_TRIANGLES);
        let (mut before, mut top) = (2, 0u8);
        for i in 0..cl.triangles as usize {
            let t = if C::READS { None } else { s.map(|s| s[i]) };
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
        let s = if C::READS { None } else { s };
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

/// A place in whole units.
fn within(at: [f64; 3], unit: i8) -> [i32; 3] {
    at.map(|v| (v * two_to(-unit)).round() as i32)
}

fn shape<'u, C: Coder>(c: &mut C, s: Option<&Group>, above: Option<&[Above<'u>]>, to: &mut Group) -> Result<(Vec<Way>, Coarse<'u>)> {
    let s = if C::READS { None } else { s };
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
    let find = |s: &Slot| above?.iter().find(|a| a.number == s.group).map(|a| Upper { group: a.group, bank: s.bank });
    let up: Vec<Upper<'u>> = if above.is_some() { to.slots.iter().map(find).collect::<Option<_>>().ok_or(BAD)? } else { vec![] };

    let mut last = Cluster { source: NO_SOURCE, ..Default::default() };
    let mut source = 0;
    // Which of the coarser clusters it has to do with.
    let mut named = vec![0u64; up.len()];
    if let (false, Some(s)) = (C::READS, s) {
        for p in &s.points {
            if p.aim != NO_AIM {
                let [slot, cluster, _] = aim_parts(p.aim).map(|v| v as usize);
                if let Some(n) = named.get_mut(slot) {
                    *n |= 1 << cluster;
                }
            }
        }
        let own: std::collections::HashSet<_> =
            s.clusters.iter().flat_map(|c| s.points_of(c).iter().map(|p| p.at(c.unit).map(|v| (v + 0.0).to_bits()))).collect();
        for (u, n) in up.iter().zip(&mut named) {
            for (i, c) in u.group.clusters.iter().skip(u.bank as usize * BANK).take(BANK).enumerate() {
                let there = u.group.points_of(c).iter().any(|p| own.contains(&p.at(c.unit).map(|v| (v + 0.0).to_bits())));
                *n |= (there as u64) << i;
            }
        }
    }
    for (u, n) in up.iter().zip(&mut named) {
        let (all, mut before) = (std::mem::take(n), 0);
        for i in 0..u.group.clusters.len().saturating_sub(u.bank as usize * BANK).min(BANK) {
            before = c.token(AIMS + 25 + before, (all >> i & 1) as u32) as usize & 1;
            *n |= (before as u64) << i;
        }
    }
    let mut x = Shaper {
        s,
        up: &up,
        coarse: Coarse::new(&up, &named),
        spot_of: vec![],
        aims: Aims { seen: Vec::with_capacity(256), newest: 0 },
        stayed: false,
        to,
        ways: Vec::with_capacity(clusters * 48),
        known: Places::new(s.map_or(&[], |s| &s.points)),
        place_of: Vec::with_capacity(clusters * 48),
        latest: Vec::with_capacity(clusters * 32),
        recent: [NONE - 1; RECENT],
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
    x.coarse.of = x.place_of.iter().map(|p| x.spot_of.get(*p as usize).copied().unwrap_or(NONE)).collect();
    Ok((x.ways, x.coarse))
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
    let s = if C::READS { None } else { s };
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

/// One number of a uv as a straight function of the place, both in metres. `per`: steps to a metre.
#[derive(Clone, Copy, Debug, Default)]
struct Line {
    slope: [f64; 3],
    from: f64,
}
impl Line {
    #[inline(always)]
    fn at(&self, p: [f64; 3], per: f64) -> i32 {
        let [x, y, z] = self.slope;
        ((x * p[0] + y * p[1] + z * p[2] + self.from) * per).round_ties_even().clamp(-1e9, 1e9) as i32
    }
}
/// How many of the newest lines a new triangle is held against.
const KNOWN: usize = 4;
/// How many lines are kept.
const LINES: usize = 24;
/// How near a number has to be to be written as lying on a line.
const ON_LINE: u32 = 4;
/// For the writer: which of the last lines u and v lie on.
fn laid(lines: &Recent<Line>, uv: [i32; 2], at: [f64; 3], step: f64) -> Option<[u32; 2]> {
    let per = 1.0 / step;
    let one = |v: i32| {
        let far = |l: &Line| l.at(at, per).wrapping_sub(v).unsigned_abs();
        lines.find(|l| far(l) <= 1).or_else(|| lines.find(|l| far(l) <= ON_LINE))
    };
    Some([one(uv[0])?, one(uv[1])?])
}
/// The two lines that the picture on a triangle follows. New ones are noted.
fn learn(lines: &mut Recent<Line>, t: [([f64; 3], [i32; 2]); 3], step: f64) -> Option<[Line; 2]> {
    let less = |a: [f64; 3], b: [f64; 3]| [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let (e, f) = (less(t[1].0, t[0].0), less(t[2].0, t[0].0));
    let (ee, ef, ff) = (dot(e, e), dot(e, f), dot(f, f));
    let det = ee * ff - ef * ef;
    if det <= ee * ff * 1e-4 {
        return None;
    }
    let (mut out, per) = ([Line::default(); 2], 1.0 / step);
    for k in 0..2 {
        let known = lines.0[..lines.0.len().min(KNOWN)].iter().position(|l| t.iter().all(|(p, uv)| l.at(*p, per).wrapping_sub(uv[k]).unsigned_abs() <= 2));
        if let Some(i) = known {
            out[k] = lines.take(i)?;
            continue;
        }
        let u = t.map(|t| t.1[k] as f64 * step);
        let (q1, q2) = (u[1] - u[0], u[2] - u[0]);
        let (v, w) = ((ff * q1 - ef * q2) / det, (ee * q2 - ef * q1) / det);
        let mut slope = [0, 1, 2].map(|k| e[k] * v + f[k] * w);
        // Along an axis it is mostly a round scale. The rounded places only come near it.
        let axis = (0..3).fold(0, |a, b| if slope[b].abs() > slope[a].abs() { b } else { a });
        let steep = slope[axis];
        if q1.abs().max(q2.abs()) >= 32.0 * step {
            for scale in [1.0, 0.5, 0.25, 2.0] {
                let s = if steep < 0.0 { -scale } else { scale };
                let off = |i: usize, q: f64| (q - s * (t[i].0[axis] - t[0].0[axis])).abs();
                if off(1, q1) <= 2.5 * step && off(2, q2) <= 2.5 * step {
                    slope = [0.0; 3];
                    slope[axis] = s;
                }
            }
        }
        out[k] = Line { slope, from: u[0] - dot(slope, t[0].0) };
        lines.0.truncate(LINES - 1);
        lines.add(out[k]);
    }
    Some(out)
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
    /// The axis its first triangle looks along most.
    face: usize,
}
/// uvs so far.
struct Pictures {
    last: Recent<[i32; 2]>,
    lines: Recent<Line>,
    /// How the picture lay last on faces that look along x, y and z: the lines of u and v.
    maps: [Option<[Line; 2]>; 3],
    /// Whether that was right for the latest point of such a face.
    sure: [bool; 3],
    /// Steps of the uv to one unit of a place, on the last edge.
    scale: f32,
}
impl Pictures {
    /// `beside` is that of its twin, or of `a`.
    #[inline(always)]
    fn uv<C: Coder>(&mut self, c: &mut C, s: Option<[i32; 2]>, w: &Way, p: Spot, beside: [i32; 2]) -> [i32; 2] {
        let s = if C::READS { None } else { s };
        let Spot { q, a, b, d, unit, step, face } = p;
        let kind = w.kind();
        let whole = |v: f32| v.round().clamp(-1e9, 1e9) as i32;
        // Worked out only where it's needed: a reader knows by then which guess the file names.
        let by_edge = || {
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
            guess
        };
        // Pictures are seldom stretched. So two points give the third but for a mirror, and one gives the
        // next if the picture lies along the edge.
        let scale = self.scale;
        let others = |guess: [i32; 2]| -> [[i32; 2]; 4] {
          if d.is_some() || w.a == NO {
            [guess; 4]
        } else if w.a == w.b {
            let e = sub(q.place, a.place);
            let l = (dot(e, e).sqrt() * scale).round().min(1e9) as i32;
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
          }
        };
        let at = q.at(unit);
        let per = 1.0 / step;
        let map_said = self.maps[face].map(|m| m.map(|l| l.at(at, per)));
        let sure = self.sure[face] && map_said.is_some();
        // While the picture lies as it did, that is the best guess, and the edge's is the other one.
        let mut found = [0u32; 2];
        let off = |s: [i32; 2], g: [i32; 2]| {
            s[0].wrapping_sub(g[0]).unsigned_abs().max(s[1].wrapping_sub(g[1]).unsigned_abs())
        };
        // 0: as guessed. 1: as beside it. 2: near the guess. 3 to 6: near one of the others. 7: along an
        // axis. Then one of the last ones.
        let how = s.map_or(0, |s| {
            let edge = by_edge();
            let (guess, map) = match map_said { Some(m) if sure => (m, Some(edge)), m => (edge, m) };
            let other = others(edge);
            if s == guess {
                return 0;
            }
            if s == beside {
                return 1;
            }
            if let Some(i) = self.last.find(|t| *t == s) {
                return i + 9;
            }
// Else what takes the fewest bits, roughly: two for each doubling of how far it is off.
            let bits = |g: [i32; 2]| {
                let one = |k: usize| 32 - s[k].wrapping_sub(g[k]).unsigned_abs().leading_zeros();
                4 * (one(0) + one(1)) / 3
            };
            let mut best = (bits(guess) + 2, 2);
            let offer = |best: &mut (u32, u32), cost: u32, how: u32| *best = (*best).min((cost, how));
            if let Some(m) = map {
                offer(&mut best, bits(m) + 3, 8);
            }
            (0..4).for_each(|k| offer(&mut best, bits(other[k]) + 4, k as u32 + 3));
            if best.0 > 9 && let Some(f) = laid(&self.lines, s, at, step) {
                found = f;
                let far = |i: u32| 2 * (32 - i.leading_zeros()).min(5);
                offer(&mut best, 6 + (far(f[0]) + far(f[1])) * 3 / 4, 7);
            }
            best.1
        });
        let how = c.token(UVS + kind + 3 * (w.twin != NONE) as usize + 22 * sure as usize, how) as usize;
        let first = || match map_said { Some(m) if sure => m, _ => by_edge() };
        let mut uv = [0; 2];
        let mut laid_as = [Line::default(); 2];
        match how {
            0 => uv = first(),
            1 => uv = beside,
            2 => {
                let guess = first();
                let context = if sure { UVS + 28 } else { UVS + 6 + kind.min(1) * 4 };
                let first = c.signed(context, s.map_or(0, |s| s[0].wrapping_sub(guess[0])));
                let second = c.signed(context + 1 + size(first), s.map_or(0, |s| s[1].wrapping_sub(guess[1])));
                uv = [guess[0].wrapping_add(first), guess[1].wrapping_add(second)];
            }
            3..=6 => {
                let g = others(by_edge())[how - 3];
                for k in 0..2 {
                    let context = UVS + 14 + k + 2 * (w.a == w.b) as usize;
                    uv[k] = g[k].wrapping_add(c.signed(context, s.map_or(0, |s| s[k].wrapping_sub(g[k]))));
                }
            }
            7 => {
                for k in 0..2 {
let i = c.token(UVS + 18 + k, found[k]);
                    let line = self.lines.take(i as usize).unwrap_or_default();
                    // Taking the first one has moved the second.
                    if k == 0 && found[1] <= i {
                        found[1] = if found[1] == i { 0 } else { found[1] + 1 };
                    }
                    laid_as[k] = line;
                    let g = line.at(at, per);
                    uv[k] = g.wrapping_add(c.signed(UVS + 20, s.map_or(0, |s| s[k].wrapping_sub(g))));
                }
            }
            8 => {
                let g = match map_said { Some(m) if !sure => m, _ => by_edge() };
                for k in 0..2 {
                    let first = if k == 0 { 0 } else { 1 + size(uv[0].wrapping_sub(g[0])) };
                    uv[k] = g[k].wrapping_add(c.signed(UVS + 32 + first, s.map_or(0, |s| s[k].wrapping_sub(g[k]))));
                }
            }
            _ => uv = self.last.take(how - 9).unwrap_or_default(),
        }
        // Only a map that told a point before it was read is sure.
        let hit = map_said.is_some_and(|m| off(uv, m) <= 4);
        self.sure[face] = hit || how == 7;
        if how == 7 {
            self.maps[face] = Some(laid_as);
        }
        if w.a != NO {
            let (e, t) = (sub(q.place, a.place), [uv[0] as f32 - a.uv[0] as f32, uv[1] as f32 - a.uv[1] as f32]);
            let (ee, tt) = (dot(e, e), t[0] * t[0] + t[1] * t[1]);
            if ee > 0.0 && tt > 0.0 {
                self.scale = (tt / ee).sqrt();
            }
            if w.a != w.b
                && !hit
                && how != 7
                && how != 0
                && let Some(m) = learn(&mut self.lines, [(a.at(unit), a.uv), (b.at(unit), b.uv), (at, uv)], step)
            {
                self.maps[face] = Some(m);
            }
        }
        if how == 0 || (2..7).contains(&how) || how == 8 {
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
        let s = if C::READS { None } else { s };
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

/// The last points of a cluster by where they are and where they look, for a quick look at all of them.
struct Faces {
    at: [[f32; LAST]; 3],
    normal: [[i32; LAST]; 2],
}
/// How many of the last points are looked at. A power of two.
const LAST: usize = 32;
impl Faces {
    fn new() -> Self {
        Self { at: [[0.0; LAST]; 3], normal: [[i32::MAX / 2; LAST]; 2] }
    }
    #[inline(always)]
    fn put(&mut self, i: usize, p: &Point) {
        let i = i % LAST;
        (0..3).for_each(|k| self.at[k][i] = p.place[k] as f32);
        (0..2).for_each(|k| self.normal[k][i] = p.normal[k] as i32);
    }
    /// The nearest two before point `i` whose normal is that of `i` but for a step. `i` was put in last.
    #[inline(always)]
    fn near(&self, i: usize) -> (Option<usize>, Option<usize>) {
        let own = i % LAST;
        let ([x, y, z], [u, v]) = (&self.at, &self.normal);
        // A distance with the number of its place in its lowest bits, so that the least one says which it is.
        let mut key = [0u32; LAST];
        for k in 0..LAST {
            let (a, b, c) = (x[k] - x[own], y[k] - y[own], z[k] - z[own]);
            let far = (a * a + b * b + c * c).to_bits() & !(LAST as u32 - 1) | k as u32;
            let good = ((u[k] - u[own] + 1) as u32 <= 2) & ((v[k] - v[own] + 1) as u32 <= 2);
            key[k] = if good { far } else { u32::MAX };
        }
        key[own] = u32::MAX;
        let least = |key: &[u32; LAST]| key.iter().fold(u32::MAX, |a, b| if *b < a { *b } else { a });
        let one = least(&key);
        if one == u32::MAX {
            return (None, None);
        }
        key[one as usize % LAST] = u32::MAX;
        let two = least(&key);
        // The place in the cluster: the last one before `i` that has this place here.
        let back = |k: u32| i - (own + LAST - k as usize % LAST) % LAST;
        (Some(back(one)), (two != u32::MAX).then(|| back(two)))
    }
}

/// By point of a cluster: its faces' directions, each as long as its face is large.
fn sum_faces(sum: &mut [[f32; 3]], corners: &[[u8; 3]], points: &[Point]) {
    sum.fill([0.0; 3]);
    for t in corners {
        let [p, q, r] = t.map(|v| points[v as usize].place);
        let x = cross(sub(q, p), sub(r, p));
        for v in t {
            let to = &mut sum[*v as usize];
            (0..3).for_each(|k| to[k] += x[k]);
        }
    }
}

/// What each point looks like. `base` is there for a near part, whose clusters have no triangles.
fn looks<C: Coder>(c: &mut C, s: Option<&Group>, to: &mut Group, ways: &[Way], base: Option<&Group>, coarse: &Coarse) {
    let s = if C::READS { None } else { s };
    let loss = c.loss();
    let (color_near, author_near, normal_near) = (loss.color as i32, loss.author as i32, loss.normal as i32);
    let mut last = Point::default();
    let mut twin_differed = 0;
    let mut sum = [[0f32; 3]; MAX_CLUSTER_POINTS];
    let mut faces = Faces::new();
    let mut pictures = Pictures { last: Recent(vec![[0; 2]]), lines: Recent([0, 1, 2].map(|k| Line { slope: std::array::from_fn(|i| (i == k) as u32 as f64), from: 0.0 }).to_vec()), maps: [None; 3], sure: [false; 3], scale: 0.0 };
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
        faces.normal[0].fill(i32::MAX / 2);
        let on = |part: u8| cl.parts & part != 0;
        let (unit, step) = (base.map_or(cl.unit, |b| b.clusters[k].unit), two_to(cl.uv_unit));
        let points = &mut to.points;
        let mut summed = false;
        let far = |a: [u8; 4], b: [u8; 4], near: i32| (0..4).any(|k| (a[k] as i32 - b[k] as i32).abs() > near);
        let apart = |a: [i8; 2], b: [i8; 2]| (0..2).map(|k| (a[k] as i32 - b[k] as i32).abs()).max().unwrap_or(0);
        for i in 0..n {
            let w = &ways[from + i];
            let s = if C::READS { None } else { s.map(|s| &s.points[from + i]) };
            let twin = points.get(w.twin as usize).copied();
            let mut q = points[from + i];
            if let Some(t) = &twin {
                // What the cluster doesn't hold must stay 0, whatever the loss.
                let near = |part: u8, near: i32| if on(part) { near } else { 0 };
                let differs = c.token(TRIANGLES + 22 + twin_differed, s.map_or(0, |s| {
                    ((s.light, s.uv, s.extra) != (t.light, t.uv, t.extra)
                        || apart(s.normal, t.normal) > near(parts::NORMAL, normal_near)
                        || far(s.color, t.color, near(parts::COLOR, color_near))
                        || far(s.lit, t.lit, near(parts::LIT, color_near))
                        || far(s.author, t.author, near(parts::AUTHOR, author_near))) as u32
                }));
                twin_differed = (differs != 0) as usize;
                if differs == 0 {
                    last = Point { place: q.place, fine: q.fine, fine_bits: q.fine_bits, aim: q.aim, ..*t };
                    faces.put(i, &last);
                    points[from + i] = last;
                    continue;
                }
            }
            let near = |v: u8| if v == NO { last } else { points[from + v as usize] };
            let (a, b, d) = (near(w.a), near(w.b), (w.d != NO).then(|| near(w.d)));
            let (kind, has) = (w.kind(), twin.is_some() as usize);
            let beside = twin.as_ref().unwrap_or(&a);
            // The coarser form may have the very same point: then it has all but what only the shader reads.
            const ALL: u8 = parts::NORMAL | parts::COLOR | parts::LIGHT;
            let mut copied = false;
            let mut said = None;
            if cl.parts & ALL == ALL && coarse.of.get(from + i).is_some_and(|n| *n != NONE) {
                let find = |s: &Point| coarse.at(from + i).position(|k| {
                    k.parts & ALL == ALL && (k.p.normal, k.p.color, k.p.light) == (s.normal, s.color, s.light)
                });
                let which = c.number(HEADS + 34 + has, s.and_then(find).map_or(0, |i| i as u32 + 1)) as usize;
                let known = which.checked_sub(1).and_then(|n| coarse.at(from + i).nth(n));
                if let Some(&Known { p, uv_unit, parts, .. }) = known {
                    (q.normal, q.color, q.light) = (p.normal, p.color, p.light);
                    copied = true;
                    if parts & cl.parts & parts::UV != 0 {
                        let by = two_to(uv_unit) / step;
                        said = Some(p.uv.map(|v| (v as f64 * by).round().clamp(-1e9, 1e9) as i32));
                    }
                }
            }
            if on(parts::NORMAL) && !copied {
                // Both are worked out only if they're asked for.
                let mut mean = || {
                    if !summed {
                        sum_faces(&mut sum[..n], corners, &points[from..]);
                        summed = true;
                    }
                    octahedral(sum[i])
                };
                let face = |mean: &mut dyn FnMut() -> [i8; 2]| match corners.get(w.triangle as usize) {
                    Some(t) => {
                        let [x, y, z] = t.map(|v| points[from + v as usize].place);
                        octahedral(cross(sub(y, x), sub(z, x)))
                    }
                    None => mean(),
                };
                // 0: the mean of its faces. 1: as beside it. 2: its first face's. 3: a step from the mean.
                let how = c.token(NORMALS + kind + 3 * has, s.map_or(0, |s| {
                    let of = [mean(), beside.normal, face(&mut mean)];
                    let exact = of.iter().position(|g| *g == s.normal);
                    exact.or_else(|| of.iter().position(|g| apart(*g, s.normal) <= normal_near)).unwrap_or(3) as u32
                }));
                q.normal = match how {
                    0 => mean(),
                    1 => beside.normal,
                    2 => face(&mut mean),
                    _ => {
                        let mean = mean();
                        let one = small(c, NORMALS + 6, s.map(|s| s.normal[0]), mean[0]);
                        let much = size(one.wrapping_sub(mean[0]) as i32) > 1;
                        [one, small(c, NORMALS + 7 + much as usize, s.map(|s| s.normal[1]), mean[1])]
                    }
                };
            }
            // The two nearest points before it that look the same way: most likely on the same face.
            let (same, second) = if on(parts::COLOR | parts::LIGHT) {
                faces.put(i, &q);
                if copied { (None, None) } else { faces.near(i) }
            } else {
                (None, None)
            };
            let same = same.map(|u| points[from + u]);
            let second = second.map(|u| points[from + u]);
            if on(parts::COLOR) && !copied {
                let (a, b) = match (&same, &second) {
                    (Some(a), Some(b)) => (a, b),
                    _ => (&a, &b),
                };
                let x = Beside { a: wide(a.color), b: wide(b.color), twin: same.or(twin).map(|t| wide(t.color)), near: color_near };
                q.color = bytes(four(c, COLORS, s.map(|s| wide(s.color)), x, None), 63);
            }
            if on(parts::LIT) {
                let x = Beside { a: wide(a.lit), b: wide(b.lit), twin: twin.map(|t| wide(t.lit)), near: color_near };
                q.lit = bytes(four(c, LITS, s.map(|s| wide(s.lit)), x, None), 63);
            }
            if on(parts::LIGHT) && !copied {
                let like = same.or(twin);
                let beside = like.as_ref().unwrap_or(&a);
                let even = like.is_some() as usize * 2 + (a.light == b.light) as usize;
                if c.token(LIGHTS + even, s.map_or(0, |s| (s.light != beside.light) as u32)) == 0 {
                    q.light = beside.light;
                } else {
                    let mut much = size(a.light[0] as i32 - b.light[0] as i32);
                    for k in 0..2 {
                        let mean = (a.light[k] as i32 + b.light[k] as i32) >> 1;
                        let guess = like.map_or(mean, |t| t.light[k] as i32);
                        let off = c.signed(LIGHTS + 4 + k * 5 + much, s.map_or(0, |s| s.light[k] as i32 - guess));
                        q.light[k] = guess.wrapping_add(off) as u8;
                        much = size(off);
                    }
                }
            }
            if let Some(uv) = said && c.token(HEADS + 36, s.map_or(0, |s| (s.uv != uv) as u32)) == 0 {
                q.uv = uv;
            } else if on(parts::UV) {
                let face = corners.get(w.triangle as usize).map_or(1, |t| {
                    let [x, y, z] = t.map(|v| points[from + v as usize].place);
                    let n = cross(sub(y, x), sub(z, x)).map(f32::abs);
                    if n[1] >= n[0] && n[1] >= n[2] { 1 } else if n[0] >= n[2] { 0 } else { 2 }
                });
                let spot = Spot { q: &q, a: &a, b: &b, d, unit, step, face };
                q.uv = pictures.uv(c, s.map(|s| s.uv), w, spot, beside.uv);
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
                            guess.wrapping_add(off) as u16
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

#[cfg(test)]
mod uv_tests {
    use super::*;
    const STEP: f64 = 1.0 / 1024.0;
    fn on(l: [Line; 2], p: [f64; 3]) -> ([f64; 3], [i32; 2]) {
        (p, l.map(|l| l.at(p, 1.0 / STEP)))
    }
    fn none() -> Recent<Line> {
        Recent(vec![])
    }

    #[test]
    fn a_turned_picture_goes_on_past_its_triangle() {
        // A face of a box that is turned by 30 degrees, with a shift of its own.
        let (c, s) = (0.866_025_403_784, 0.5);
        let picture = [Line { slope: [c, 0.0, s], from: 7.3 }, Line { slope: [0.0, 1.0, 0.0], from: -250.0 }];
        let at = |along: f64, up: f64| [along * c, up, along * s];
        let t = [at(0.0, 0.0), at(2.0, 0.0), at(2.0, 3.0)].map(|p| on(picture, p));
        let mut lines = none();
        let found = learn(&mut lines, t, STEP).expect("two lines");
        for p in [at(0.0, 3.0), at(4.0, -1.0), at(-3.0, 5.0)] {
            for k in 0..2 {
                assert!((found[k].at(p, 1.0 / STEP) - picture[k].at(p, 1.0 / STEP)).abs() <= 3);
            }
        }
        // Up the wall is one to one, so that line is exact. And both are known the next time.
        assert_eq!(found[1].slope, [0.0, 1.0, 0.0]);
        learn(&mut lines, t, STEP).expect("two lines");
        assert_eq!(lines.0.len(), 2);
        let q = on(picture, at(1.0, 1.0));
        assert!(laid(&lines, q.1, q.0, STEP).is_some());
        assert!(laid(&lines, [q.1[0] + 5000, q.1[1]], q.0, STEP).is_none());
    }

    #[test]
    fn triangles_without_an_area_teach_nothing() {
        let p = [1.0, 2.0, 3.0];
        for t in [[p; 3], [p, p, [4.0, 2.0, 3.0]], [p, [2.0, 3.0, 4.0], [3.0, 4.0, 5.0]]] {
            let mut lines = none();
            assert!(learn(&mut lines, t.map(|p| (p, [1, 2])), STEP).is_none());
            assert!(lines.0.is_empty());
        }
    }

    #[test]
    fn wild_numbers_stay_numbers() {
        let ends = [i32::MIN, i32::MIN + 1, -1, 0, i32::MAX];
        let places = [0.0, 1e-12, -3.0, 1e9, 1e300, f64::INFINITY, f64::NAN];
        let mut lines = none();
        for (i, a) in places.into_iter().enumerate() {
            for (j, b) in places.into_iter().enumerate() {
                let uv = |k: usize| [ends[(i + k) % 5], ends[(j + 2 * k) % 5]];
                let t = [([a, b, 0.0], uv(0)), ([b, a, 1.0], uv(1)), ([0.0, a, b], uv(2))];
                for step in [STEP, 2f64.powi(-60), 2f64.powi(60)] {
                    learn(&mut lines, t, step);
                    laid(&lines, uv(0), [a, b, a], step);
                    lines.0.iter().for_each(|l| assert!(l.at([b, a, b], 1.0 / step).abs() <= 1_000_000_000));
                    assert!(lines.0.len() <= Recent::<Line>::MOST);
                }
            }
        }
    }
}
