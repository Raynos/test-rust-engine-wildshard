//! A group of clusters in its two forms. `docs/format.md` has the layout.
//!
//! - **Line form**: numbers as differences, column by column, made to be packed. Read once, on arrival.
//! - **Card form**: one run of whole KB in which a shader finds any corner of any triangle by itself.
//!
//! [`Group`] is what lies between them. [`Group::read_line`] checks every count and every number, so
//! that nothing it lets through can make [`Group::write_card`] fail. Both reuse their buffers.

use crate::read::{Error, Result};
use crate::{MAX_CLUSTER_POINTS, MAX_CLUSTER_TRIANGLES};

/// Most clusters in a group.
pub const MAX_GROUP_CLUSTERS: usize = 252;
/// An aim has 6 bits for a cluster, and the last number means "no aim". So a slot reaches 63 clusters,
/// and a group with more of them takes a slot for each 63.
pub const BANK: usize = 63;
pub const MAX_GROUP_SLOTS: usize = 15;
pub const MAX_GROUP_TEXTURES: usize = 255;
/// A cluster that no finer group replaces.
pub const NO_SOURCE: u16 = u16::MAX;
/// A point that stays where it is.
pub const NO_AIM: u16 = u16::MAX;
/// The first four bits of an aim that is a point of its own group.
pub const OWN: u16 = 15;
/// Runs on the card start at whole KB.
pub const RUN_WORDS: usize = 256;
pub const HEAD_WORDS: usize = 12;
pub const ROW_WORDS: usize = 10;
/// Cutoff of a cone that never hides its cluster.
pub const NO_CONE: i8 = 127;

/// The parts of a point's look that a cluster may hold, one bit each, in this order.
pub mod parts {
    /// 2 x 8 bits signed, octahedral, in 63rds.
    pub const NORMAL: u8 = 1;
    /// Baked sun and sky, 5 bits each.
    pub const LIGHT: u8 = 2;
    /// In steps of `Cluster::uv_unit`. Without `HAS_UV` u is how much is ground, of 1.
    pub const UV: u8 = 4;
    /// The point of a coarser group that this one becomes: see [`super::aim`].
    pub const AIM: u8 = 8;
    /// The baked colour before light, and glow: square roots in 63rds, as `Point::color`.
    pub const COLOR: u8 = 16;
    /// The colour with its light, before fog: `sqrt(v / (1 + v))` in 63rds. Then how much is ground.
    pub const LIT: u8 = 32;
    /// The author's colour: square roots in 255ths over the group's range.
    pub const AUTHOR: u8 = 64;
    /// The shader's extra values: see [`super::extra`].
    pub const EXTRA: u8 = 128;
}

/// The extra value that `v` stands for. A group has one range for each of the four. Mostly that is lowest and
/// highest, with 1,023 even steps between. Where small values stand beside very large ones, such steps would lose
/// the small ones. Then the range is one of [`halves`], whose second number is below the first.
pub fn extra(v: u16, range: [f32; 2]) -> f32 {
    match range {
        [lo, hi] if lo <= hi => lo + (hi - lo) * v as f32 / 1023.0,
        [shift, base] => {
            let order = ((v as u32 + (-base) as u32 - 1) << (shift as u32 & 15)).min(0xffff) as i32 - 0x8000;
            let size = order.unsigned_abs().min(0x7bff) as u16;
            crate::zone::half::decode(if order < 0 { size | 0x8000 } else { size })
        }
    }
}
/// The range for 16-bit floats, numbered by size with 0 at 32,768. `shift` low bits are left out, and `base` is the
/// lowest number that is left then: values count from there.
pub fn halves(shift: u32, base: u16) -> [f32; 2] {
    [shift as f32, -(base as f32) - 1.0]
}
/// The number of a value by size, before `shift` and `base`.
pub fn half_order(v: f32) -> u16 {
    let h = crate::zone::half::encode(v);
    let size = (h & 0x7fff) as i32;
    (0x8000 + if h & 0x8000 != 0 { -size } else { size }) as u16
}
/// The number that stands for a value: the other way round is [`extra`].
pub fn put_extra(v: f32, range: [f32; 2]) -> u16 {
    match range {
        [lo, hi] if lo <= hi => {
            let share = if hi > lo { ((v - lo) / (hi - lo)).clamp(0.0, 1.0) } else { 0.0 };
            (share * 1023.0).round() as u16
        }
        [shift, base] => {
            let (shift, base) = (shift as u32 & 15, (-base) as u32 - 1);
            let order = (half_order(v) as u32 + (1 << shift >> 1)).min(0xfbff) >> shift;
            order.saturating_sub(base) as u16
        }
    }
}
/// The most that a value may be, or None for a range that means nothing.
pub(crate) fn most_extra(range: [f32; 2]) -> Option<u16> {
    let [lo, hi] = range;
    if lo <= hi {
        return Some(1023);
    }
    let good = lo.fract() == 0.0 && (0.0..=MAX_SHIFT as f32).contains(&lo) && hi.fract() == 0.0 && (-65536.0..=-1.0).contains(&hi);
    good.then(|| (0xffffu32 >> lo as u32).checked_sub((-hi) as u32 - 1).map(|v| v as u16))?
}
/// Low bits of a half that may be left out.
pub const MAX_SHIFT: u32 = 6;
pub const PARTS: usize = 8;
/// Bits of each number of a part where it is stored whole, in a palette.
const FULL: [[u32; 4]; PARTS] =
    [[8, 8, 0, 0], [5, 5, 0, 0], [32, 32, 0, 0], [16, 0, 0, 0], [6; 4], [6; 4], [8; 4], [10; 4]];
/// Words with the lowest numbers of a part that is stored as differences from them.
const BASE_WORDS: [usize; PARTS] = [1, 1, 2, 1, 2, 2, 2, 2];
/// Numbers of a point in the line form.
const COLUMNS: usize = 32;

/// `source` is a number in the zone.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Cluster {
    pub first_point: u32,
    /// In corners: three for each triangle.
    pub first_corner: u32,
    pub points: u8,
    pub triangles: u8,
    pub parts: u8,
    pub space: u8,
    pub material: u16,
    pub source: u16,
    /// Log2 of the metres that places count in.
    pub unit: i8,
    /// Log2 of the step of u and v.
    pub uv_unit: i8,
    /// As in `cluster_flags`.
    pub flags: u32,
    /// See [`ball`].
    pub ball: [u8; 4],
    /// Octahedral axis in 127ths, then the cutoff, as in `Cluster::cone` of old pages.
    pub cone: [i8; 3],
}

/// Everything about a point, as whole numbers. What its cluster doesn't hold is 0.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Point {
    pub place: [i32; 3],
    /// `fine_bits` more bits of the place, for one that must stay as fine as a neighbour has it.
    pub fine: [u16; 3],
    pub fine_bits: u8,
    pub normal: [i8; 2],
    pub light: [u8; 2],
    pub uv: [i32; 2],
    pub aim: u16,
    pub color: [u8; 4],
    pub lit: [u8; 4],
    pub author: [u8; 4],
    pub extra: [u16; 4],
}

pub fn aim(which: u16, cluster: u16, point: u16) -> u16 {
    which << 12 | cluster << 6 | point
}
/// Which slot of the group (or `OWN`), which cluster of its bank, which point of that.
pub fn aim_parts(aim: u16) -> [u16; 3] {
    [aim >> 12, aim >> 6 & 63, aim & 63]
}

impl Point {
    /// In metres.
    pub fn at(&self, unit: i8) -> [f64; 3] {
        let (step, fine) = (2f64.powi(unit as i32), 2f64.powi(-(self.fine_bits as i32)));
        std::array::from_fn(|k| (self.place[k] as f64 + self.fine[k] as f64 * fine) * step)
    }
    fn part(&self, k: usize) -> [i32; 4] {
        let wide = |v: [u8; 4]| v.map(|v| v as i32);
        match k {
            0 => [self.normal[0] as i32, self.normal[1] as i32, 0, 0],
            1 => [self.light[0] as i32, self.light[1] as i32, 0, 0],
            2 => [self.uv[0], self.uv[1], 0, 0],
            3 => [self.aim as i32, 0, 0, 0],
            4 => wide(self.color),
            5 => wide(self.lit),
            6 => wide(self.author),
            _ => self.extra.map(|v| v as i32),
        }
    }
    fn set_part(&mut self, k: usize, v: [i32; 4]) {
        let first = [7, 9, 11, 13, 14, 18, 22, 26][k];
        for i in (0..4).filter(|i| FULL[k][*i] > 0) {
            self.set_column(first + i, v[i]);
        }
    }
    fn columns(&self) -> [i32; COLUMNS] {
        let mut c = [0; COLUMNS];
        for k in 0..3 {
            c[k] = self.place[k];
            c[3 + k] = self.fine[k] as i32;
        }
        c[6] = self.fine_bits as i32;
        let mut at = 7;
        for (k, full) in FULL.iter().enumerate() {
            let v = self.part(k);
            for (v, _) in v.iter().zip(full).filter(|(_, bits)| **bits > 0) {
                c[at] = *v;
                at += 1;
            }
        }
        c
    }
    /// Sets a number of the line form. False if it doesn't even fit its field: see [`Point::good`].
    fn set_column(&mut self, k: usize, v: i32) -> bool {
        let (byte, short) = (v as u8, v as u16);
        match k {
            0..3 => self.place[k] = v,
            3..6 => self.fine[k - 3] = short,
            6 => self.fine_bits = byte,
            7 | 8 => self.normal[k - 7] = v as i8,
            9 | 10 => self.light[k - 9] = byte,
            11 | 12 => self.uv[k - 11] = v,
            13 => self.aim = short,
            14..18 => self.color[k - 14] = byte,
            18..22 => self.lit[k - 18] = byte,
            22..26 => self.author[k - 22] = byte,
            _ => self.extra[k - 26] = short,
        }
        match k {
            0..3 | 11 | 12 => true,
            7 | 8 => v == v as i8 as i32,
            6 | 9 | 10 | 14..26 => v == byte as i32,
            _ => v == short as i32,
        }
    }
    /// Whether every number is in its range, and none belongs to a part the cluster doesn't have.
    fn good(&self, has: u8) -> bool {
        let no = |part: u8| has & part == 0;
        let word = u32::from_le_bytes;
        let bits = self.fine_bits as u32;
        let fine = self.fine[0] | self.fine[1] | self.fine[2];
        let extra = self.extra[0] | self.extra[1] | self.extra[2] | self.extra[3];
        let wrong = bits > 16
            || fine as u32 >> bits.min(16) != 0
            || self.normal[0] == i8::MIN
            || self.normal[1] == i8::MIN
            || self.normal[0].abs().max(self.normal[1].abs()) > 63
            || (self.light[0] | self.light[1]) > 31
            || (word(self.color) | word(self.lit)) & 0xc0c0_c0c0 != 0;
        let more = no(parts::NORMAL) && self.normal != [0; 2]
            || no(parts::LIGHT) && self.light != [0; 2]
            || no(parts::UV) && self.uv != [0; 2]
            || no(parts::AIM) && self.aim != 0
            || no(parts::COLOR) && self.color != [0; 4]
            || no(parts::LIT) && self.lit != [0; 4]
            || no(parts::AUTHOR) && self.author != [0; 4]
            || no(parts::EXTRA) && extra != 0;
        !wrong && !more
    }
}

/// What a line form holds.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
#[repr(u8)]
pub enum Kind {
    #[default]
    Base = 0,
    /// Live values of some clusters of a far group, for when they are seen from close by. The
    /// clusters are all there, but those without live values have no parts. No places, no corners.
    Near = 1,
}

/// A texture that the group's clusters wear, and the finest mip that can ever show on them.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Worn {
    pub texture: u16,
    pub mip: u8,
}

/// A group that aims point into: `bank` x 63 is the first cluster that they reach. A group is its own
/// slot `OWN`, bank 0; for its further banks it is in this list too.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Slot {
    pub group: u16,
    pub bank: u8,
}

/// Keep one for each worker: its buffers are reused.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Group {
    pub kind: Kind,
    pub clusters: Vec<Cluster>,
    pub points: Vec<Point>,
    pub corners: Vec<u8>,
    pub textures: Vec<Worn>,
    pub slots: Vec<Slot>,
    /// Lowest and highest of the author's four colours, then a range for each of the four extra values: see
    /// [`extra`].
    pub ranges: [[f32; 2]; 8],
}

fn zigzag(d: i32) -> u32 {
    ((d << 1) ^ (d >> 31)) as u32
}
fn unzigzag(v: u32) -> i32 {
    ((v >> 1) as i32) ^ -((v & 1) as i32)
}

const LINE_HEAD: usize = 12;
/// Has `ranges`.
const RANGED: u8 = 1;
/// Bytes of a cluster in the line form, column by column.
const LINE_CLUSTER: usize = 21;

fn cluster_bytes(c: &Cluster) -> [u8; LINE_CLUSTER] {
    let (m, s, f) = (c.material.to_le_bytes(), c.source.to_le_bytes(), c.flags.to_le_bytes());
    let cone = c.cone.map(|v| v as u8);
    [
        c.points, c.triangles, c.parts, c.space, m[0], m[1], s[0], s[1], c.unit as u8, c.uv_unit as u8, f[0],
        f[1], f[2], f[3], c.ball[0], c.ball[1], c.ball[2], c.ball[3], cone[0], cone[1], cone[2],
    ]
}
fn cluster_from(b: &[u8; LINE_CLUSTER]) -> Cluster {
    Cluster {
        points: b[0],
        triangles: b[1],
        parts: b[2],
        space: b[3],
        material: u16::from_le_bytes([b[4], b[5]]),
        source: u16::from_le_bytes([b[6], b[7]]),
        unit: b[8] as i8,
        uv_unit: b[9] as i8,
        flags: u32::from_le_bytes([b[10], b[11], b[12], b[13]]),
        ball: [b[14], b[15], b[16], b[17]],
        cone: [b[18] as i8, b[19] as i8, b[20] as i8],
        ..Default::default()
    }
}

/// Most bytes that a line form can have: what a reader needs as room to unpack it into.
pub const MAX_LINE: usize = LINE_HEAD
    + 64
    + (MAX_GROUP_TEXTURES + MAX_GROUP_SLOTS) * 4
    + MAX_GROUP_CLUSTERS * (LINE_CLUSTER + MAX_CLUSTER_TRIANGLES * 3 + MAX_CLUSTER_POINTS * COLUMNS * 4)
    + COLUMNS;

impl Group {
    pub fn clear(&mut self) {
        self.kind = Kind::Base;
        self.clusters.clear();
        self.points.clear();
        self.corners.clear();
        self.textures.clear();
        self.slots.clear();
        self.ranges = [[0.0; 2]; 8];
    }
    pub fn triangles(&self) -> usize {
        self.corners.len() / 3
    }
    fn ranged(&self) -> bool {
        self.clusters.iter().any(|c| c.parts & (parts::AUTHOR | parts::EXTRA) != 0)
    }
    pub fn points_of(&self, c: &Cluster) -> &[Point] {
        &self.points[c.first_point as usize..][..c.points as usize]
    }
    /// Middle and radius in metres of the ball round a cluster at every moment of its change.
    pub fn ball(&self, c: &Cluster) -> [f32; 4] {
        c.ball_with(self.points_of(c))
    }
    pub fn corners_of(&self, c: &Cluster) -> &[u8] {
        &self.corners[c.first_corner as usize..][..c.triangles as usize * 3]
    }

    /// Everything the two writers rely on. The reader of the line form runs it too.
    pub fn check(&self) -> Result<()> {
        const BAD: Error = Error::Bad("group");
        if self.clusters.is_empty() || self.clusters.len() > MAX_GROUP_CLUSTERS || self.textures.len() > MAX_GROUP_TEXTURES {
            return Err(BAD);
        }
        if self.slots.len() > MAX_GROUP_SLOTS || self.slots.iter().any(|s| s.bank > 3) {
            return Err(BAD);
        }
        if self.ranges.iter().flatten().any(|v| !v.is_finite()) || !self.ranged() && self.ranges != [[0.0; 2]; 8] {
            return Err(Error::Bad("group's ranges"));
        }
        if self.ranges[..4].iter().any(|r| r[0] > r[1]) {
            return Err(Error::Bad("group's ranges"));
        }
        let mut most = [0; 4];
        for (m, r) in most.iter_mut().zip(&self.ranges[4..]) {
            *m = most_extra(*r).ok_or(Error::Bad("group's ranges"))?;
        }
        let (mut points, mut corners) = (0u32, 0u32);
        for c in &self.clusters {
            if c.first_point != points || c.first_corner != corners {
                return Err(BAD);
            }
            let some = (1..=MAX_CLUSTER_POINTS).contains(&(c.points as usize));
            let triangles = if self.kind == Kind::Near { 0 } else { MAX_CLUSTER_TRIANGLES };
            // A near part has nothing of a cluster that needs none.
            let none = self.kind == Kind::Near && c.points == 0 && c.parts == 0;
            if !(some || none) || c.triangles as usize > triangles || !(-20..=20).contains(&c.unit) || !(-20..=20).contains(&c.uv_unit) {
                return Err(BAD);
            }
            points += c.points as u32;
            corners += c.triangles as u32 * 3;
            if points as usize > self.points.len() || corners as usize > self.corners.len() {
                return Err(BAD);
            }
            if self.corners_of(c).iter().any(|&v| v >= c.points) {
                return Err(Error::Bad("corner"));
            }
            let list = self.points_of(c);
            if self.kind == Kind::Near && (c.parts & parts::AIM != 0 || list.iter().any(|p| p.place != [0; 3] || p.fine_bits != 0)) {
                return Err(BAD);
            }
            let (lo, hi) = box_of(list);
            if (0..3).any(|k| !list.is_empty() && (hi[k] as i64 - lo[k] as i64) >= 1 << 31) {
                return Err(Error::Bad("place"));
            }
            for p in list {
                if !p.good(c.parts) || (0..4).any(|k| p.extra[k] > most[k]) {
                    return Err(Error::Bad("point"));
                }
                // What it points at inside another group only that group can tell.
                if c.parts & parts::AIM != 0 && p.aim != NO_AIM {
                    let [slot, cluster, point] = aim_parts(p.aim);
                    let own = || self.clusters.get(cluster as usize).is_some_and(|c| point < c.points as u16);
                    if if slot == OWN { !own() } else { slot as usize >= self.slots.len() } {
                        return Err(Error::Bad("aim"));
                    }
                }
            }
        }
        if points as usize != self.points.len() || corners as usize != self.corners.len() {
            return Err(BAD);
        }
        Ok(())
    }

    /// Appends the line form, not packed yet.
    pub fn write_line(&self, out: &mut Vec<u8>) -> Result<()> {
        self.check()?;
        let ranged = self.ranged();
        let slots = (self.slots.len() as u8) << 4;
        out.extend([self.kind as u8, if ranged { slots | RANGED } else { slots }, self.clusters.len() as u8, self.textures.len() as u8]);
        out.extend((self.points.len() as u32).to_le_bytes());
        out.extend((self.corners.len() as u32).to_le_bytes());
        if ranged {
            out.extend(self.ranges.iter().flatten().flat_map(|v| v.to_le_bytes()));
        }
        out.extend(self.textures.iter().flat_map(|t| {
            let n = t.texture.to_le_bytes();
            [n[0], n[1], t.mip, 0]
        }));
        out.extend(self.slots.iter().flat_map(|t| {
            let n = t.group.to_le_bytes();
            [n[0], n[1], t.bank, 0]
        }));
        for k in 0..LINE_CLUSTER {
            out.extend(self.clusters.iter().map(|c| cluster_bytes(c)[k]));
        }
        // How far below the next new point: 0 is the new one.
        for c in &self.clusters {
            let mut next = 0u8;
            for &v in self.corners_of(c) {
                out.push(next.wrapping_sub(v));
                next += (v == next) as u8;
            }
        }
        for k in 0..COLUMNS {
            let mut before = 0;
            let of = |p: &Point, before: &mut i32| {
                let v = p.columns()[k];
                zigzag(v.wrapping_sub(std::mem::replace(before, v)))
            };
            let top = self.points.iter().fold(0, |a, p| a | of(p, &mut before));
            let bytes = (32 - top.leading_zeros()).div_ceil(8);
            out.push(bytes as u8);
            for b in 0..bytes {
                before = 0;
                out.extend(self.points.iter().map(|p| (of(p, &mut before) >> (8 * b)) as u8));
            }
        }
        Ok(())
    }

    /// Reads a line form. `self` is empty or half full after an error.
    pub fn read_line(&mut self, bytes: &[u8]) -> Result<()> {
        const SHORT: Error = Error::Short("group");
        self.clear();
        let mut rest = bytes;
        let mut take = |n: usize| -> Result<&[u8]> {
            let (a, b) = rest.split_at_checked(n).ok_or(SHORT)?;
            rest = b;
            Ok(a)
        };
        let h = take(LINE_HEAD)?;
        self.kind = match h[0] {
            0 => Kind::Base,
            1 => Kind::Near,
            _ => return Err(Error::Bad("kind of group")),
        };
        let (flags, slots, n, worn) = (h[1] & 15, h[1] >> 4, h[2] as usize, h[3] as usize);
        let points = u32::from_le_bytes([h[4], h[5], h[6], h[7]]) as usize;
        let corners = u32::from_le_bytes([h[8], h[9], h[10], h[11]]) as usize;
        if flags & !RANGED != 0
            || n > MAX_GROUP_CLUSTERS
            || points > n * MAX_CLUSTER_POINTS
            || corners > n * MAX_CLUSTER_TRIANGLES * 3
        {
            return Err(Error::Bad("group"));
        }
        if flags & RANGED != 0 {
            for (r, b) in self.ranges.iter_mut().flatten().zip(take(64)?.as_chunks::<4>().0) {
                *r = f32::from_le_bytes(*b);
            }
        }
        for b in take(worn * 4)?.as_chunks::<4>().0 {
            if b[3] != 0 {
                return Err(Error::Bad("group"));
            }
            self.textures.push(Worn { texture: u16::from_le_bytes([b[0], b[1]]), mip: b[2] });
        }
        for b in take(slots as usize * 4)?.as_chunks::<4>().0 {
            if b[3] != 0 {
                return Err(Error::Bad("group"));
            }
            self.slots.push(Slot { group: u16::from_le_bytes([b[0], b[1]]), bank: b[2] });
        }
        let b = take(n * LINE_CLUSTER)?;
        let (mut first_point, mut first_corner) = (0u32, 0u32);
        for i in 0..n {
            let c = cluster_from(&std::array::from_fn(|k| b[k * n + i]));
            self.clusters.push(Cluster { first_point, first_corner, ..c });
            first_point += c.points as u32;
            first_corner += c.triangles as u32 * 3;
        }
        if first_point as usize != points || first_corner as usize != corners {
            return Err(Error::Bad("group"));
        }
        let b = take(corners)?;
        for c in &self.clusters {
            let mut next = 0u8;
            for &d in &b[c.first_corner as usize..][..c.triangles as usize * 3] {
                let v = next.wrapping_sub(d);
                self.corners.push(v);
                next = next.wrapping_add((v == next) as u8);
            }
        }
        self.points.resize(points, Point::default());
        for k in 0..COLUMNS {
            let bytes = take(1)?[0] as usize;
            if bytes > 4 {
                return Err(Error::Bad("column"));
            }
            let b = take(bytes * points)?;
            if bytes == 0 {
                continue;
            }
            let (mut now, mut fits) = (0i32, true);
            let mut add = |p: &mut Point, d: u32| {
                now = now.wrapping_add(unzigzag(d));
                fits &= p.set_column(k, now);
            };
            if bytes == 1 {
                self.points.iter_mut().zip(b).for_each(|(p, d)| add(p, *d as u32));
            } else {
                for (i, p) in self.points.iter_mut().enumerate() {
                    add(p, (0..bytes).fold(0, |d, k| d | (b[k * points + i] as u32) << (8 * k)));
                }
            }
            if !fits {
                return Err(Error::Bad("point"));
            }
        }
        if !rest.is_empty() {
            return Err(Error::Bad("bytes after a group"));
        }
        self.check()
    }

    /// Appends the card form: `number` is the group's own in its zone. The run ends at a whole KB.
    /// Returns its length in KB.
    ///
    /// Run this only on a group that [`Group::check`] has passed.
    pub fn write_card(&self, number: u16, out: &mut Vec<u32>) -> Result<usize> {
        let start = out.len();
        let n = self.clusters.len();
        let ranged = self.ranged();
        let mut head = [0u32; HEAD_WORDS];
        head[0] = n as u32 | (self.slots.len() as u32) << 8 | (self.kind as u32) << 16;
        head[1] = number as u32;
        for (i, s) in self.slots.iter().enumerate() {
            head[2 + i / 2] |= (s.group as u32) << (16 * (i % 2));
            head[10] |= (s.bank as u32) << (2 * i);
        }
        let per = if self.kind == Kind::Near { 1 } else { ROW_WORDS };
        let after = HEAD_WORDS + n * per;
        head[11] = if ranged { after as u32 } else { 0 };
        out.extend(head);
        out.resize(start + after, 0);
        if ranged {
            out.extend(self.ranges.iter().flatten().map(|v| v.to_bits()));
        }
        for (i, c) in self.clusters.iter().enumerate() {
            let list = self.points_of(c);
            if list.is_empty() {
                continue;
            }
            let at = out.len() - start;
            if at > u16::MAX as usize {
                return Err(Error::Bad("group is too large for the card"));
            }
            let (lo, hi) = box_of(list);
            let w: [u32; 3] = std::array::from_fn(|k| width(lo[k], hi[k]));
            let corner = width(0, list.len() as i32 - 1);
            let fine = list.iter().map(|p| p.fine_bits as u32).max().unwrap_or(0);
            let coded: [Option<Coded>; PARTS] = std::array::from_fn(|k| (c.parts >> k & 1 == 1).then(|| Coded::new(k, list)));
            let from = out.len();
            if self.kind == Kind::Near {
                out.push(c.parts as u32 | (c.points as u32) << 8);
            }
            for (k, coded) in coded.iter().enumerate().filter_map(|(k, c)| Some((k, c.as_ref()?))) {
                coded.head(k, out);
                if k == 2 {
                    out.push(c.uv_unit as i32 as u32);
                }
            }
            let heads = out.len() - from;
            let mut b = Bits::new(out);
            if self.kind == Kind::Base {
                for &v in self.corners_of(c) {
                    b.put(v as u32, corner);
                }
                for p in list {
                    for k in 0..3 {
                        b.put(p.place[k].wrapping_sub(lo[k]) as u32, w[k]);
                    }
                }
                if fine > 0 {
                    for p in list {
                        b.put((p.fine_bits > 0) as u32, 1);
                    }
                    for p in list.iter().filter(|p| p.fine_bits > 0) {
                        for v in p.fine {
                            b.put((v as u32) << (fine - p.fine_bits as u32), fine);
                        }
                    }
                }
            }
            coded.iter().flatten().for_each(|c| c.bits(list.len(), &mut b));
            b.end();
            let row = start + HEAD_WORDS + i * per;
            if self.kind == Kind::Near {
                out[row] = at as u32 | (heads as u32) << 16;
                // The first word of a cluster's near part says what it holds.
                continue;
            }
            let cone = c.cone.map(|v| v as u8 as u32);
            out[row..row + ROW_WORDS].copy_from_slice(&[
                c.points as u32 | (c.triangles as u32) << 7 | w[0] << 14 | w[1] << 19 | w[2] << 24 | corner << 29,
                lo[0] as u32,
                lo[1] as u32,
                lo[2] as u32,
                number as u32 | (c.source as u32) << 16,
                c.material as u32 | (c.space as u32) << 16 | (c.unit as u8 as u32) << 24,
                u32::from_le_bytes(c.ball),
                cone[0] | cone[1] << 8 | cone[2] << 16 | (c.parts as u32) << 24,
                at as u32 | (heads as u32) << 16 | fine << 27,
                c.flags,
            ]);
        }
        out.resize(start + (out.len() - start).next_multiple_of(RUN_WORDS), 0);
        Ok((out.len() - start) / RUN_WORDS)
    }
}

/// The lowest and the highest place.
fn box_of(list: &[Point]) -> ([i32; 3], [i32; 3]) {
    let (mut lo, mut hi) = ([i32::MAX; 3], [i32::MIN; 3]);
    for p in list {
        for k in 0..3 {
            lo[k] = lo[k].min(p.place[k]);
            hi[k] = hi[k].max(p.place[k]);
        }
    }
    (lo, hi)
}

/// Bits that hold every number from `lo` to `hi`.
fn width(lo: i32, hi: i32) -> u32 {
    32 - (hi.wrapping_sub(lo) as u32).leading_zeros()
}

struct Bits<'a> {
    out: &'a mut Vec<u32>,
    held: u64,
    n: u32,
}
impl<'a> Bits<'a> {
    fn new(out: &'a mut Vec<u32>) -> Self {
        Self { out, held: 0, n: 0 }
    }
    fn put(&mut self, v: u32, bits: u32) {
        if bits == 0 {
            return;
        }
        self.held |= ((v & (u32::MAX >> (32 - bits))) as u64) << self.n;
        self.n += bits;
        if self.n >= 32 {
            self.out.push(self.held as u32);
            self.held >>= 32;
            self.n -= 32;
        }
    }
    fn end(self) {
        if self.n > 0 {
            self.out.push(self.held as u32);
        }
    }
}

/// How a part of one cluster is stored: every point's differences from the lowest numbers, or a
/// place in a list of the different values, whichever is shorter.
struct Coded {
    lo: [i32; 4],
    widths: [u32; 4],
    values: [[i32; 4]; MAX_CLUSTER_POINTS],
    /// For each different value, in their order, a point that has it.
    palette: [u8; MAX_CLUSTER_POINTS],
    /// For each point its value's place in the palette.
    rank: [u8; MAX_CLUSTER_POINTS],
    /// 0: differences.
    count: usize,
}
impl Coded {
    fn new(k: usize, list: &[Point]) -> Self {
        let mut c = Self {
            lo: [i32::MAX; 4],
            widths: [0; 4],
            values: [[0; 4]; MAX_CLUSTER_POINTS],
            palette: [0; MAX_CLUSTER_POINTS],
            rank: [0; MAX_CLUSTER_POINTS],
            count: 0,
        };
        let mut hi = [i32::MIN; 4];
        for (p, to) in list.iter().zip(&mut c.values) {
            let v = p.part(k);
            *to = v;
            for i in 0..4 {
                c.lo[i] = c.lo[i].min(v[i]);
                hi[i] = hi[i].max(v[i]);
            }
        }
        c.widths = std::array::from_fn(|i| width(c.lo[i], hi[i]));
        // Extra values of more than 10 bits don't go into a palette, whose entries all have the same bits.
        let large = k == 7 && hi.iter().any(|&v| v > 1023);
        let bits = if large { [16; 4] } else { FULL[k] };
        // One number for each value, in the same order: no part has more than 64 bits.
        let mut keys = [(0u64, 0u8); MAX_CLUSTER_POINTS];
        let keys = &mut keys[..list.len()];
        for (i, (key, v)) in keys.iter_mut().zip(&c.values).enumerate() {
            let one = (0..4).fold(0u64, |a, d| a << bits[d] | v[d].wrapping_sub(c.lo[d]) as u32 as u64);
            *key = (one, i as u8);
        }
        if keys.iter().any(|v| v.0 != keys[0].0) {
            keys.sort_unstable();
        }
        let mut n = 0;
        for i in 0..keys.len() {
            if i == 0 || keys[i].0 != keys[i - 1].0 {
                c.palette[n] = keys[i].1;
                n += 1;
            }
            c.rank[keys[i].1 as usize] = n as u8 - 1;
        }
        let full: u32 = FULL[k].iter().sum();
        let index = (n as u32 * full).next_multiple_of(32) + list.len() as u32 * width(0, n as i32 - 1);
        // Widths over 31 bits don't fit a head: only u and v can have them, and a list holds those.
        let wide = c.widths.iter().any(|&w| w > 31);
        if !large && (wide || index < BASE_WORDS[k] as u32 * 32 + list.len() as u32 * c.widths.iter().sum::<u32>()) {
            c.count = n;
        }
        c
    }
    fn head(&self, k: usize, out: &mut Vec<u32>) {
        if self.count == 0 {
            let w = self.widths;
            out.push(w[0] << 2 | w[1] << 7 | w[2] << 12 | w[3] << 17);
            match BASE_WORDS[k] {
                2 if k == 2 => out.extend([self.lo[0] as u32, self.lo[1] as u32]),
                n => {
                    let half = |v: i32| v as u16 as u32;
                    out.extend((0..n).map(|i| half(self.lo[2 * i]) | half(self.lo[2 * i + 1]) << 16));
                }
            }
            return;
        }
        out.push(1 | width(0, self.count as i32 - 1) << 2 | (self.count as u32) << 7);
        let mut b = Bits::new(out);
        for &at in &self.palette[..self.count] {
            for (v, bits) in self.values[at as usize].iter().zip(FULL[k]) {
                b.put(*v as u32, bits);
            }
        }
        b.end();
    }
    fn bits(&self, points: usize, b: &mut Bits) {
        if self.count > 0 {
            let index = width(0, self.count as i32 - 1);
            self.rank[..points].iter().for_each(|&at| b.put(at as u32, index));
            return;
        }
        let w = self.widths;
        for v in &self.values[..points] {
            let d: [u32; 4] = std::array::from_fn(|i| v[i].wrapping_sub(self.lo[i]) as u32);
            if w[0] + w[1] + w[2] + w[3] < 32 {
                b.put(d[0] | d[1] << w[0] | d[2] << (w[0] + w[1]) | d[3] << (w[0] + w[1] + w[2]), w[0] + w[1] + w[2] + w[3]);
            } else {
                (0..4).for_each(|i| b.put(d[i], w[i]));
            }
        }
    }
}

/// Reads the card form as a shader does: any cluster, any corner, any point, nothing else unpacked.
/// It is the model for the shader and for tests, not for untrusted runs: a run is only ever made by
/// [`Group::write_card`]. Reading past the end gives 0, as on a card.
pub mod card {
    use super::*;

    fn word(run: &[u32], at: usize) -> u32 {
        run.get(at).copied().unwrap_or(0)
    }
    /// `n` bits from bit `at` on.
    pub fn bits(run: &[u32], at: u32, n: u32) -> u32 {
        if n == 0 {
            return 0;
        }
        let (i, s) = (at as usize >> 5, at & 31);
        let mut v = word(run, i) >> s;
        if s + n > 32 {
            v |= word(run, i + 1) << (32 - s);
        }
        v & (u32::MAX >> (32 - n))
    }
    fn signed(v: u32, n: u32) -> i32 {
        if n == 0 { 0 } else { ((v << (32 - n)) as i32) >> (32 - n) }
    }

    /// The ten words of a cluster.
    #[derive(Clone, Copy)]
    pub struct Row(pub [u32; ROW_WORDS]);
    impl Row {
        pub fn of(run: &[u32], cluster: usize) -> Self {
            Self(std::array::from_fn(|k| word(run, HEAD_WORDS + cluster * ROW_WORDS + k)))
        }
        pub fn points(&self) -> u32 {
            self.0[0] & 127
        }
        pub fn triangles(&self) -> u32 {
            self.0[0] >> 7 & 127
        }
        pub fn group(&self) -> u16 {
            self.0[4] as u16
        }
        pub fn source(&self) -> u16 {
            (self.0[4] >> 16) as u16
        }
        pub fn material(&self) -> u16 {
            self.0[5] as u16
        }
        pub fn space(&self) -> u8 {
            (self.0[5] >> 16) as u8
        }
        pub fn unit(&self) -> i8 {
            (self.0[5] >> 24) as i8
        }
        pub fn parts(&self) -> u8 {
            (self.0[7] >> 24) as u8
        }
        pub fn flags(&self) -> u32 {
            self.0[9]
        }
        /// Middle and radius in metres.
        pub fn ball(&self) -> [f32; 4] {
            let lo = [1, 2, 3].map(|k| self.0[k] as i32);
            let size = [14, 19, 24].map(|s| self.0[0] >> s & 31);
            super::ball(self.0[6].to_le_bytes(), lo, size, self.unit())
        }
        fn heads(&self) -> usize {
            (self.0[8] & 0xffff) as usize
        }
        fn first_bit(&self) -> u32 {
            (self.heads() as u32 + (self.0[8] >> 16 & 0x7ff)) * 32
        }
    }

    pub fn clusters(run: &[u32]) -> usize {
        (word(run, 0) & 0xff) as usize
    }
    pub fn slots(run: &[u32]) -> impl Iterator<Item = Slot> + '_ {
        (0..(word(run, 0) >> 8 & 15) as usize).map(|i| Slot {
            group: (word(run, 2 + i / 2) >> (16 * (i % 2))) as u16,
            bank: (word(run, 10) >> (2 * i) & 3) as u8,
        })
    }
    pub fn ranges(run: &[u32]) -> [[f32; 2]; 8] {
        let at = word(run, 11) as usize;
        let get = |k: usize| if at == 0 { 0.0 } else { f32::from_bits(word(run, at + k)) };
        std::array::from_fn(|k| [get(k * 2), get(k * 2 + 1)])
    }
    /// Which point is corner 0, 1 or 2 of a triangle.
    pub fn corner(run: &[u32], cluster: usize, triangle: u32, k: u32) -> u32 {
        let r = Row::of(run, cluster);
        let w = r.0[0] >> 29;
        bits(run, r.first_bit() + (triangle * 3 + k) * w, w)
    }

    /// Goes through the parts of one cluster.
    struct Parts<'a> {
        run: &'a [u32],
        head: usize,
        bit: u32,
        points: u32,
        parts: u8,
    }
    impl Parts<'_> {
        fn read(mut self, i: u32, p: &mut Point) -> i8 {
            let mut uv_unit = 0;
            for (k, full) in FULL.iter().enumerate().filter(|(k, _)| self.parts >> k & 1 == 1) {
                let h = word(self.run, self.head);
                let mut v = [0; 4];
                if h & 3 == 0 {
                    let w = [2, 7, 12, 17].map(|s| h >> s & 31);
                    let all: u32 = w.iter().sum();
                    let mut at = self.bit + i * all;
                    for j in 0..4 {
                        let lo = if k == 2 {
                            if j < 2 { word(self.run, self.head + 1 + j) as i32 } else { 0 }
                        } else if j / 2 < BASE_WORDS[k] {
                            let half = word(self.run, self.head + 1 + j / 2) >> (16 * (j % 2));
                            if k == 0 { half as u16 as i16 as i32 } else { half as u16 as i32 }
                        } else {
                            0
                        };
                        v[j] = lo.wrapping_add(bits(self.run, at, w[j]) as i32);
                        at += w[j];
                    }
                    self.head += 1 + BASE_WORDS[k];
                    self.bit += self.points * all;
                } else {
                    let (w, count) = (h >> 2 & 31, h >> 7 & 127);
                    let all: u32 = full.iter().sum();
                    let mut at = (self.head as u32 + 1) * 32 + bits(self.run, self.bit + i * w, w) * all;
                    for j in 0..4 {
                        let b = bits(self.run, at, full[j]);
                        v[j] = if k == 0 || k == 2 { signed(b, full[j]) } else { b as i32 };
                        at += full[j];
                    }
                    self.head += 1 + (count * all).div_ceil(32) as usize;
                    self.bit += self.points * w;
                }
                if k == 2 {
                    uv_unit = word(self.run, self.head) as i8;
                    self.head += 1;
                }
                p.set_part(k, v);
            }
            uv_unit
        }
    }

    /// A point, and the step of its u and v. Extra bits of the place come back at the cluster's width.
    pub fn point(run: &[u32], cluster: usize, i: u32) -> (Point, i8) {
        let r = Row::of(run, cluster);
        let n = r.points();
        let mut at = r.first_bit() + r.triangles() * 3 * (r.0[0] >> 29);
        let w = [14, 19, 24].map(|s| r.0[0] >> s & 31);
        let all: u32 = w.iter().sum();
        let mut p = Point::default();
        let mut b = at + i * all;
        for k in 0..3 {
            p.place[k] = (r.0[1 + k] as i32).wrapping_add(bits(run, b, w[k]) as i32);
            b += w[k];
        }
        at += n * all;
        let fine = r.0[8] >> 27;
        if fine > 0 {
            let ones = |to: u32| (0..to).map(|j| bits(run, at + j, 1)).sum::<u32>();
            if bits(run, at + i, 1) == 1 {
                p.fine_bits = fine as u8;
                let from = at + n + ones(i) * 3 * fine;
                p.fine = std::array::from_fn(|k| bits(run, from + k as u32 * fine, fine) as u16);
            }
            at += n + ones(n) * 3 * fine;
        }
        let uv = Parts { run, head: r.heads(), bit: at, points: n, parts: r.parts() }.read(i, &mut p);
        (p, uv)
    }

    /// The live values of a point from its group's near part, or None if its cluster has none.
    pub fn near(run: &[u32], cluster: usize, i: u32) -> Option<(Point, u8, i8)> {
        let row = word(run, HEAD_WORDS + cluster);
        if row == 0 {
            return None;
        }
        let at = (row & 0xffff) as usize;
        let h = word(run, at);
        let mut p = Point::default();
        let list = Parts { run, head: at + 1, bit: (at as u32 + (row >> 16)) * 32, points: h >> 8, parts: h as u8 };
        let uv = list.read(i, &mut p);
        Some((p, h as u8, uv))
    }
}

/// Steps of the radius to one doubling.
const RADIUS_STEPS: f32 = 11.0;

/// A cluster's ball from its four bytes: the middle in 255ths of the box round its own points, whose
/// lowest corner is `lo` and whose sides are 2^`size` - 1 units, and the radius as a power of two.
pub fn ball(b: [u8; 4], lo: [i32; 3], size: [u32; 3], unit: i8) -> [f32; 4] {
    let step = 2f32.powi(unit as i32);
    let mid = |k: usize| (lo[k] as f32 + ((1u64 << size[k]) - 1) as f32 * (b[k] as f32 / 255.0)) * step;
    [mid(0), mid(1), mid(2), 2f32.powf(b[3] as f32 / RADIUS_STEPS) * step]
}

impl Cluster {
    /// Its ball in metres, middle and radius, if these are its points.
    pub fn ball_with(&self, points: &[Point]) -> [f32; 4] {
        let (lo, hi) = box_of(points);
        ball(self.ball, lo, std::array::from_fn(|k| width(lo[k], hi[k])), self.unit)
    }
    /// The least ball of [`ball`]'s kind that holds all of `points` and `also` (metres): the places its
    /// points slide to. None if it would be too large to write.
    pub fn enclose(&mut self, points: &[Point], also: impl Iterator<Item = [f64; 3]> + Clone) -> Option<()> {
        self.enclose_round(points, also, None)
    }
    /// The same round a given middle, or as near to it as can be written, and at least as wide as the given ball.
    pub fn enclose_round(&mut self, points: &[Point], also: impl Iterator<Item = [f64; 3]> + Clone, round: Option<[f64; 4]>) -> Option<()> {
        let lo: [i32; 3] = std::array::from_fn(|k| points.iter().map(|p| p.place[k]).min().unwrap_or(0));
        let size = std::array::from_fn(|k| width(lo[k], points.iter().map(|p| p.place[k]).max().unwrap_or(0)));
        let all = points.iter().map(|p| p.at(self.unit)).chain(also);
        let (mut a, mut b) = ([f64::MAX; 3], [f64::MIN; 3]);
        for p in all.clone() {
            for k in 0..3 {
                a[k] = a[k].min(p[k]);
                b[k] = b[k].max(p[k]);
            }
        }
        let step = 2f64.powi(self.unit as i32);
        let mid: [u8; 3] = std::array::from_fn(|k| {
            let side = ((1u64 << size[k]) - 1) as f64;
            let at = (round.map_or((a[k] + b[k]) * 0.5, |r| r[k]) / step - lo[k] as f64) / side.max(1.0);
            (at.clamp(0.0, 1.0) * 255.0).round() as u8
        });
        let m = ball([mid[0], mid[1], mid[2], 0], lo, size, self.unit);
        let far = all.map(|p| (0..3).map(|k| (p[k] - m[k] as f64).powi(2)).sum::<f64>().sqrt()).fold(0.0, f64::max);
        // A little more than needed, so that no card's own rounding cuts anything off.
        let least = far / step * 1.001 + 0.01;
        let steps = (least.max(round.map_or(1.0, |r| r[3] / step)).max(1.0).log2() * RADIUS_STEPS as f64).ceil();
        if steps > 255.0 {
            return None;
        }
        self.ball = [mid[0], mid[1], mid[2], steps as u8];
        Some(())
    }
}
