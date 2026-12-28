//! Leaves as numbers: `packing::LEAVES`. A plant's leaves are all of a few shapes, each bent, folded, turned and dyed in its
//! own way. A group of such leaves stores these numbers, about 11 bytes for each, and the shapes once. A reader unfolds
//! them into the same [`Group`] that every other packing opens to, so nothing behind it knows.
//!
//! A leaf lies along a rib that starts at `at`, points to `yaw`, climbs by `rise` and bends down evenly by `droop`. To
//! both sides of the rib its blade is folded up by `fold`, and all of it is rolled by `roll` about the rib.
//!
//! Stems are told the same way, in groups of their own ([`Leaves::tubes`]): a thin tube along three points, whose parts are
//! those of [`tube`] where a leaf has its turns and bends.
//!
//! The same numbers give the same points to the last bit on every machine: only sums, products and square roots are
//! used, no library's sine.

use crate::group::{Cluster, Group, MAX_GROUP_CLUSTERS, MAX_GROUP_SLOTS, NO_AIM, NO_CONE, Point, Slot, Worn, parts};
use crate::read::{Error, Result};
use crate::{MAX_CLUSTER_POINTS, MAX_CLUSTER_TRIANGLES};

/// Most leaves in a group, so that a phone's loader is through with one in about 5 ms.
pub const MAX_LEAVES: usize = 1024;
/// Most kinds of leaf in a group, and points of one.
pub const MAX_KINDS: usize = 16;
pub const MAX_CORNERS: usize = 16;
/// Metres of a step of `Leaf::at`.
pub const PLACE: f32 = 1.0 / 512.0;

/// A leaf's numbers other than where it is, and the most that each can be.
pub mod part {
    /// Of a whole turn.
    pub const YAW: usize = 0;
    /// -1.7 to 1.7.
    pub const RISE: usize = 1;
    /// -0.4 to 1.3.
    pub const DROOP: usize = 2;
    /// -pi to pi, and 0 is a step.
    pub const ROLL: usize = 3;
    /// 0 to 0.5: metres up for each metre to the side.
    pub const FOLD: usize = 4;
    /// How long the rib is: 2^-6 to 2^1.5 m in even steps of the power.
    pub const LONG: usize = 5;
    /// 0.25 to 1.375: how much broader than its kind, and 1 is a step.
    pub const WIDE: usize = 6;
    /// Which of the group's kinds.
    pub const KIND: usize = 7;
    /// Square roots of the author's red, green and blue.
    pub const RED: usize = 8;
    pub const GREEN: usize = 9;
    pub const BLUE: usize = 10;
    /// The author's fourth colour, as it is.
    pub const FOURTH: usize = 11;
    /// Which way its bush faces there, each -1 to 1, and how much of the leaf's own way gives way to that, 0 to 1.
    pub const OUT: usize = 12;
    pub const ROUND: usize = 15;
}
/// What the parts of a stem are, but for its kind and its colours, which lie where a leaf's do. Its foot is at `at`, and
/// its middle and its end are said from there.
pub mod tube {
    /// The low eight bits of the middle's x, y and z, and of the end's: steps of `PLACE / 2`, with 2,048 for none.
    pub const MID: usize = 0;
    pub const END: usize = 3;
    /// How far its points are from its line at its foot, in steps of 1/5,120 m. At its end it is .55 of that.
    pub const THICK: usize = 6;
    /// Their upper four bits: the middle's, and 16 times the end's.
    pub const HIGH: usize = 12;
    /// How far its first ring is turned about its line, of a whole turn.
    pub const TURN: usize = 15;
    /// The farthest that a middle or an end can be from the foot, along each axis.
    pub const FAR: f32 = 1.99;
    pub const THICKEST: f32 = 255.0 / 5120.0;
}
pub const PARTS: usize = 16;
pub const MOST: [u8; PARTS] = [255, 127, 31, 126, 15, 127, 15, 15, 63, 63, 63, 31, 15, 15, 15, 7];
/// The same for a stem.
pub const MOST_TUBE: [u8; PARTS] = [255, 255, 255, 255, 255, 255, 255, 15, 63, 63, 63, 31, 255, 255, 255, 255];
/// Which are written as differences from the leaf before: colours and lengths go with their bush.
const CLOSE: [bool; PARTS] = [false, false, false, false, false, true, false, false, true, true, true, false, false, false, false, false];
/// Steps of `Leaf::parts[LONG]` that make a leaf twice as long: 127 / 7.5.
pub const LONG_STEPS: f32 = 127.0 / 7.5;

/// A leaf as its maker says it, in metres and radians: see [`Leaf::nearest`].
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Said {
    pub at: [f32; 3],
    pub yaw: f32,
    pub rise: f32,
    pub droop: f32,
    pub roll: f32,
    pub fold: f32,
    pub long: f32,
    pub wide: f32,
    pub kind: u8,
    /// The author's four, 0 to 1.
    pub color: [f32; 4],
    pub out: [f32; 3],
    pub round: f32,
}
/// A stem as its maker says it: see [`Leaf::stem`].
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Stem {
    pub at: [f32; 3],
    /// From `at`.
    pub mid: [f32; 3],
    pub end: [f32; 3],
    pub thick: f32,
    /// Of a whole turn.
    pub turn: f32,
    pub color: [f32; 4],
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Leaf {
    /// Where its rib starts, in steps of [`PLACE`].
    pub at: [i32; 3],
    pub parts: [u8; PARTS],
}
/// A point of a kind of leaf. `along` and `across` are in lengths of the rib, x 16,384. Of a stem: `along` is 0 at its foot,
/// 8,192 at its middle and 16,384 at its end, and `across` is how far round the line, 16,384 for a whole turn.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Corner {
    /// Below 0 for a lobe behind the stem.
    pub along: i16,
    pub across: i16,
    /// The side of the blade it is on: -1, 0 on the rib, 1.
    pub side: i8,
    /// Which point of the leaf that this one becomes it goes to.
    pub to: u8,
    /// On the picture, in steps of `Leaves::uv_unit`.
    pub uv: [i16; 2],
}
const CORNER: usize = 10;

/// A cluster of leaves that follow one another.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Row {
    pub leaves: u8,
    /// As in [`Cluster`].
    pub source: u16,
    pub ball: [u8; 4],
}
/// What a leaf becomes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Next {
    /// The first point of that leaf, as a point's `aim`. `NO_AIM` for one that stays.
    pub aim: u16,
    /// It has no coarser form of its own: all of it goes to that one point.
    pub ends: bool,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Leaves {
    pub material: u16,
    pub space: u8,
    /// `cluster_flags` of all clusters.
    pub flags: u32,
    pub unit: i8,
    pub uv_unit: i8,
    pub textures: Vec<Worn>,
    pub slots: Vec<Slot>,
    /// Triangles of every kind here, by corner. All kinds of a group have the same.
    pub triangles: Vec<[u8; 3]>,
    /// The points of each kind, one kind after another.
    pub corners: Vec<Corner>,
    pub kinds: u8,
    pub rows: Vec<Row>,
    pub leaves: Vec<Leaf>,
    /// By leaf. Empty if nothing here becomes anything else.
    pub next: Vec<Next>,
    /// By kind: what of 255 is left of the author's colour (its square root) once the leaf's picture has had its share. Its
    /// points then have that as their colour in the baked look, and the whole light. The fourth is how strongly they glow
    /// (`point::encode_glow`): 0, but where the zone's shader gives finished light. Empty if they have none.
    pub dyes: Vec<[u8; 4]>,
    /// They are stems.
    pub tubes: bool,
}

const HEAD: usize = 24;
const BAD: Error = Error::Bad("leaves");

fn zigzag(d: i32) -> u32 {
    ((d << 1) ^ (d >> 31)) as u32
}
fn unzigzag(v: u32) -> i32 {
    ((v >> 1) as i32) ^ -((v & 1) as i32)
}

/// Sine and cosine to about 1 in 10 million.
fn sin_cos(a: f32) -> (f32, f32) {
    let q = (a * std::f32::consts::FRAC_2_PI).round();
    let r = a - q * std::f32::consts::FRAC_PI_2;
    let z = r * r;
    let s = r + r * z * (-1.666_665_5e-1 + z * (8.332_161e-3 - z * 1.951_529_6e-4));
    let c = 1.0 - 0.5 * z + z * z * (4.166_664_6e-2 + z * (-1.388_731_6e-3 + z * 2.443_315_7e-5));
    match q as i32 & 3 {
        0 => (s, c),
        1 => (c, -s),
        2 => (-s, -c),
        _ => (-c, s),
    }
}
/// 2^v for -8 to 8, by the same rule everywhere.
fn power(v: f32) -> f32 {
    let whole = v.floor();
    let x = (v - whole) * std::f32::consts::LN_2;
    let part = 1.0 + x * (1.0 + x * (0.5 + x * (1.0 / 6.0 + x * (1.0 / 24.0 + x * (1.0 / 120.0 + x / 720.0)))));
    part * f32::from_bits(((127 + whole as i32) as u32) << 23)
}
/// `Point::normal`.
fn octahedral(n: [f32; 3]) -> [i8; 2] {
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

fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
/// Of length one, or `or` if it has none.
fn one(v: [f32; 3], or: [f32; 3]) -> [f32; 3] {
    let l = dot(v, v).sqrt();
    if l > 1e-6 { v.map(|x| x / l) } else { or }
}

/// A leaf or a stem made ready: what all its points share.
pub enum Bent {
    Blade(Blade),
    Tube(Tube),
}
/// Where a ring is from the foot, how wide, and two ways across the line there.
type Ring = ([f32; 3], f32, [f32; 3], [f32; 3]);
pub struct Tube {
    at: [f32; 3],
    rings: [Ring; 3],
}
pub struct Blade {
    at: [f32; 3],
    yaw: (f32, f32),
    roll: (f32, f32),
    rise: f32,
    droop: f32,
    fold: f32,
    long: f32,
    wide: f32,
    out: [f32; 3],
    round: f32,
}
impl Leaf {
    /// The leaf that is nearest to one. Only the cook asks, so this may differ by a step from one machine to another.
    pub fn nearest(s: &Said) -> Self {
        use part::*;
        use std::f32::consts::{PI, TAU};
        let mut parts = [0; PARTS];
        let mut put = |k: usize, share: f32| parts[k] = (share.clamp(0.0, 1.0) * MOST[k] as f32).round() as u8;
        put(YAW, (s.yaw / TAU).rem_euclid(1.0));
        put(RISE, (s.rise + 1.7) / 3.4);
        put(DROOP, (s.droop + 0.4) / 1.7);
        put(ROLL, ((s.roll + PI) / TAU).rem_euclid(1.0));
        put(FOLD, s.fold / 0.5);
        put(LONG, (s.long.max(1e-6).log2() + 6.0) / 7.5);
        put(WIDE, (s.wide - 0.25) / 1.125);
        for k in 0..3 {
            put(RED + k, s.color[k].max(0.0).sqrt());
            put(OUT + k, (s.out[k] + 1.0) / 2.0);
        }
        put(FOURTH, s.color[3]);
        put(ROUND, s.round);
        parts[KIND] = s.kind;
        Self { at: s.at.map(|v| (v / PLACE).round() as i32), parts }
    }
    /// The stem that is nearest to one, as with [`Leaf::nearest`].
    pub fn stem(s: &Stem) -> Self {
        use part::*;
        let mut parts = [0; PARTS];
        for k in 0..3 {
            let of = |v: f32| ((v / PLACE * 2.0).round() as i32 + 2048).clamp(0, 4095);
            let (m, e) = (of(s.mid[k]), of(s.end[k]));
            parts[tube::MID + k] = m as u8;
            parts[tube::END + k] = e as u8;
            parts[tube::HIGH + k] = (m >> 8 | e >> 8 << 4) as u8;
            parts[RED + k] = (s.color[k].clamp(0.0, 1.0).sqrt() * MOST[RED] as f32).round() as u8;
        }
        parts[tube::THICK] = (s.thick * 5120.0).round().clamp(1.0, 255.0) as u8;
        parts[tube::TURN] = (s.turn.rem_euclid(1.0) * 255.0).round() as u8;
        parts[FOURTH] = (s.color[3].clamp(0.0, 1.0) * MOST[FOURTH] as f32).round() as u8;
        Self { at: s.at.map(|v| (v / PLACE).round() as i32), parts }
    }
    fn tube(&self) -> Tube {
        let of = |low: u8, high: u8| ((low as i32 | (high as i32) << 8) - 2048) as f32 * (PLACE * 0.5);
        let mid: [f32; 3] = std::array::from_fn(|k| of(self.parts[tube::MID + k], self.parts[tube::HIGH + k] & 15));
        let end: [f32; 3] = std::array::from_fn(|k| of(self.parts[tube::END + k], self.parts[tube::HIGH + k] >> 4));
        let thick = self.parts[tube::THICK] as f32 / 5120.0;
        let way = one(end, [0.0, 1.0, 0.0]);
        let ways = [one(mid, way), way, one(std::array::from_fn(|k| end[k] - mid[k]), way)];
        let d = ways[0];
        let side = one(cross(d, if d[1].abs() > 0.9 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] }), [1.0, 0.0, 0.0]);
        let (sn, cs) = sin_cos(self.parts[tube::TURN] as f32 * (std::f32::consts::TAU / 255.0));
        let up = cross(side, d);
        let mut side: [f32; 3] = std::array::from_fn(|k| side[k] * cs + up[k] * sn);
        let rings = std::array::from_fn(|i| {
            // Each ring goes on from the one before, or the stem would twist where it bends.
            let (d, off) = (ways[i], dot(side, ways[i]));
            side = one(std::array::from_fn(|k| side[k] - d[k] * off), side);
            ([[0.0; 3], mid, end][i], thick * (1.0 - 0.225 * i as f32), side, cross(side, d))
        });
        Tube { at: self.at.map(|v| v as f32 * PLACE), rings }
    }
    fn part(&self, k: usize) -> f32 {
        self.parts[k] as f32 / MOST[k] as f32
    }
    pub fn bent(&self, tubes: bool) -> Bent {
        if tubes { Bent::Tube(self.tube()) } else { Bent::Blade(self.blade()) }
    }
    fn blade(&self) -> Blade {
        use part::*;
        Blade {
            at: self.at.map(|v| v as f32 * PLACE),
            yaw: sin_cos(self.part(YAW) * std::f32::consts::TAU),
            roll: sin_cos((self.parts[ROLL] as f32 - 63.0) * (std::f32::consts::PI / 63.0)),
            rise: self.part(RISE) * 3.4 - 1.7,
            droop: self.part(DROOP) * 1.7 - 0.4,
            fold: self.part(FOLD) * 0.5,
            long: power(self.part(LONG) * 7.5 - 6.0),
            wide: 0.25 + self.part(WIDE) * 1.125,
            out: std::array::from_fn(|k| self.part(OUT + k) * 2.0 - 1.0),
            round: self.part(ROUND),
        }
    }
    /// The author's colour in the range 0 to 1 for all four, as `Point::author`.
    pub fn author(&self) -> [u8; 4] {
        use part::*;
        let root = |k: usize| (self.part(k) * 255.0).round() as u8;
        [root(RED), root(GREEN), root(BLUE), (self.part(FOURTH).sqrt() * 255.0).round() as u8]
    }
}
impl Leaf {
    /// `Point::color` with one of `Leaves::dyes`.
    pub fn painted(&self, dye: [u8; 4]) -> [u8; 4] {
        let a = self.author();
        // By way of the 255 steps of a page, so that a page made from either says the same.
        let c = |k: usize| (((a[k] as u32 * dye[k] as u32 + 127) / 255 * 63 + 127) / 255) as u8;
        [c(0), c(1), c(2), ((dye[3] as u32 * 63 + 127) / 255) as u8]
    }
}
impl Bent {
    /// Metres from where it starts, and a normal that isn't of length one yet.
    pub fn corner(&self, c: &Corner) -> ([f32; 3], [f32; 3]) {
        match self {
            Bent::Blade(b) => b.corner(c),
            Bent::Tube(t) => t.corner(c),
        }
    }
    /// The same in whole steps of 2^`unit` m, and as `Point::normal`.
    pub fn point(&self, c: &Corner, unit: i8) -> ([i32; 3], [i8; 2]) {
        let (p, n) = self.corner(c);
        let at = match self {
            Bent::Blade(b) => &b.at,
            Bent::Tube(t) => &t.at,
        };
        let step = f32::from_bits(((127 - unit as i32) as u32) << 23);
        // Where it starts is a whole number of steps, so nothing is lost far from the middle.
        (std::array::from_fn(|k| (at[k] * step).round() as i32 + (p[k] * step).round() as i32), octahedral(n))
    }
}
impl Tube {
    fn corner(&self, c: &Corner) -> ([f32; 3], [f32; 3]) {
        let (line, wide, side, up) = &self.rings[((c.along as i32 + 4096) / 8192).clamp(0, 2) as usize];
        let (sn, cs) = sin_cos(c.across as f32 * (std::f32::consts::TAU / 16_384.0));
        let out: [f32; 3] = std::array::from_fn(|k| side[k] * cs + up[k] * sn);
        (std::array::from_fn(|k| line[k] + out[k] * wide), out)
    }
}
impl Blade {
    fn corner(&self, c: &Corner) -> ([f32; 3], [f32; 3]) {
        const LENGTH: f32 = 1.0 / 16_384.0;
        let along = c.along as f32 * LENGTH;
        let (up, back) = (along.max(0.0), along.min(0.0) * self.long);
        let (sa, ca) = sin_cos(self.rise - self.droop * up);
        let (sm, cm) = sin_cos(self.rise - self.droop * up * 0.5);
        let ((sy, cy), (sr, cr)) = (self.yaw, self.roll);
        let (h, y) = (cm * up * self.long, sm * up * self.long);
        let way = [ca * cy, sa, ca * sy];
        let (top, side) = ([-sa * cy, ca, -sa * sy], [-sy, 0.0, cy]);
        let d = c.across as f32 * LENGTH * self.long * self.wide;
        let (lift, tilt) = (d.abs() * self.fold, c.side as f32 * self.fold);
        let rib = [h * cy, y, h * sy];
        let mut place = [0.0; 3];
        let mut normal = [0.0; 3];
        for i in 0..3 {
            let (up, side) = (top[i] * cr - side[i] * sr, side[i] * cr + top[i] * sr);
            place[i] = rib[i] + way[i] * back + side * d + up * lift;
            normal[i] = (up - side * tilt) * (1.0 - self.round) + self.out[i] * self.round;
        }
        (place, normal)
    }
}

impl Leaves {
    /// Points of a leaf.
    pub fn points(&self) -> usize {
        self.corners.len() / (self.kinds as usize).max(1)
    }
    fn check(&self) -> Result<()> {
        let (p, t, n) = (self.points(), self.triangles.len(), self.leaves.len());
        let kinds = self.kinds as usize;
        let ok = (1..=MAX_KINDS).contains(&kinds)
            && (3..=MAX_CORNERS).contains(&p)
            && self.corners.len() == kinds * p
            && (1..=MAX_CLUSTER_TRIANGLES).contains(&t)
            && (1..=MAX_LEAVES).contains(&n)
            && (1..=MAX_GROUP_CLUSTERS).contains(&self.rows.len())
            && self.slots.len() <= MAX_GROUP_SLOTS
            && self.textures.len() <= crate::group::MAX_GROUP_TEXTURES
            && (self.next.is_empty() || self.next.len() == n)
            && (self.dyes.is_empty() || self.dyes.len() == kinds)
            // Leaves reach a few hundred metres at most, in steps that a float holds.
            && (-13..=0).contains(&self.unit)
            && (-20..=20).contains(&self.uv_unit)
            && self.triangles.iter().flatten().all(|&v| (v as usize) < p)
            && self.corners.iter().all(|c| (-1..=1).contains(&c.side) && (c.to as usize) < MAX_CORNERS)
            && self.rows.iter().map(|r| r.leaves as usize).sum::<usize>() == n
            && self.rows.iter().all(|r| {
                let k = r.leaves as usize;
                k > 0 && k * p <= MAX_CLUSTER_POINTS && k * t <= MAX_CLUSTER_TRIANGLES
            })
            && self.leaves.iter().all(|l| {
                l.at.iter().all(|v| v.abs() < 1 << 21) && l.parts.iter().zip(if self.tubes { MOST_TUBE } else { MOST }).all(|(v, m)| *v <= m) && l.parts[part::KIND] < self.kinds
            });
        if ok { Ok(()) } else { Err(BAD) }
    }

    /// The bytes before zstd: a head, then every number of all leaves after one another.
    pub fn write(&self) -> Result<Vec<u8>> {
        self.check()?;
        let mut out = vec![self.kinds, self.points() as u8, self.triangles.len() as u8, self.rows.len() as u8];
        out.extend((self.leaves.len() as u16).to_le_bytes());
        out.extend(self.material.to_le_bytes());
        out.extend(self.flags.to_le_bytes());
        out.extend([self.space, self.unit as u8, self.uv_unit as u8, self.slots.len() as u8, self.textures.len() as u8]);
        let glows = self.dyes.iter().any(|d| d[3] != 0);
        out.push(!self.next.is_empty() as u8 | (!self.dyes.is_empty() as u8) << 1 | (self.tubes as u8) << 2 | (glows as u8) << 3);
        out.resize(HEAD, 0);
        for t in &self.textures {
            let n = t.texture.to_le_bytes();
            out.extend([n[0], n[1], t.mip]);
        }
        for s in &self.slots {
            let n = s.group.to_le_bytes();
            out.extend([n[0], n[1], s.bank]);
        }
        out.extend(self.triangles.iter().flatten());
        for c in &self.corners {
            let ([a, b], [d, e]) = (c.along.to_le_bytes(), c.across.to_le_bytes());
            let ([u, v], [w, x]) = (c.uv[0].to_le_bytes(), c.uv[1].to_le_bytes());
            out.extend([a, b, d, e, c.side as u8, c.to, u, v, w, x]);
        }
        out.extend(self.dyes.iter().flat_map(|d| [d[0], d[1], d[2]]));
        if glows {
            out.extend(self.dyes.iter().map(|d| d[3]));
        }
        for k in 0..7 {
            out.extend(self.rows.iter().map(|r| {
                let s = r.source.to_le_bytes();
                [r.leaves, s[0], s[1], r.ball[0], r.ball[1], r.ball[2], r.ball[3]][k]
            }));
        }
        for k in 0..3 {
            let mut before = 0;
            let steps: Vec<u32> = self.leaves.iter().map(|l| zigzag(l.at[k] - std::mem::replace(&mut before, l.at[k]))).collect();
            for b in 0..3 {
                out.extend(steps.iter().map(|v| (v >> (8 * b)) as u8));
            }
        }
        for (k, close) in CLOSE.iter().enumerate() {
            let mut before = 0;
            out.extend(self.leaves.iter().map(|l| {
                let was = std::mem::replace(&mut before, l.parts[k]);
                // (round a byte: a stem has all of it there, and the way from 0 to 255 is one step back)
                if *close { zigzag(l.parts[k].wrapping_sub(was) as i8 as i32) as u8 } else { l.parts[k] }
            }));
        }
        if !self.next.is_empty() {
            let mut before = 0;
            let steps: Vec<u32> = self.next.iter().map(|n| zigzag(n.aim as i32 - std::mem::replace(&mut before, n.aim) as i32)).collect();
            for b in 0..3 {
                out.extend(steps.iter().map(|v| (v >> (8 * b)) as u8));
            }
            out.extend(self.next.iter().map(|n| n.ends as u8));
        }
        Ok(out)
    }

    /// Reads what [`Leaves::write`] wrote.
    pub fn read(bytes: &[u8]) -> Result<Self> {
        let mut rest = bytes;
        let mut take = |n: usize| -> Result<&[u8]> {
            let (a, b) = rest.split_at_checked(n).ok_or(Error::Short("leaves"))?;
            rest = b;
            Ok(a)
        };
        let h = take(HEAD)?;
        let (kinds, points, triangles, rows) = (h[0], h[1] as usize, h[2] as usize, h[3] as usize);
        let n = u16::from_le_bytes([h[4], h[5]]) as usize;
        if h[17] > 15 || h[17] & 10 == 8 || h[18..].iter().any(|v| *v != 0) || n > MAX_LEAVES || kinds as usize > MAX_KINDS || points > MAX_CORNERS {
            return Err(BAD);
        }
        let mut out = Self {
            kinds,
            material: u16::from_le_bytes([h[6], h[7]]),
            flags: u32::from_le_bytes([h[8], h[9], h[10], h[11]]),
            space: h[12],
            unit: h[13] as i8,
            uv_unit: h[14] as i8,
            tubes: h[17] & 4 != 0,
            ..Default::default()
        };
        let short = |a: u8, b: u8| i16::from_le_bytes([a, b]);
        let (slots, textures) = (h[15] as usize, h[16] as usize);
        out.textures = take(textures * 3)?.as_chunks::<3>().0.iter().map(|b| Worn { texture: short(b[0], b[1]) as u16, mip: b[2] }).collect();
        out.slots = take(slots * 3)?.as_chunks::<3>().0.iter().map(|b| Slot { group: short(b[0], b[1]) as u16, bank: b[2] }).collect();
        out.triangles = take(triangles * 3)?.as_chunks::<3>().0.to_vec();
        out.corners = take(kinds as usize * points * CORNER)?.as_chunks::<CORNER>().0.iter().map(|b| Corner {
            along: short(b[0], b[1]),
            across: short(b[2], b[3]),
            side: b[4] as i8,
            to: b[5],
            uv: [short(b[6], b[7]), short(b[8], b[9])],
        }).collect();
        if h[17] & 2 != 0 {
            out.dyes = take(kinds as usize * 3)?.as_chunks::<3>().0.iter().map(|d| [d[0], d[1], d[2], 0]).collect();
        }
        if h[17] & 8 != 0 {
            for (d, glow) in out.dyes.iter_mut().zip(take(kinds as usize)?) {
                d[3] = *glow;
            }
        }
        let b = take(rows * 7)?;
        out.rows = (0..rows).map(|i| {
            let v = |k: usize| b[k * rows + i];
            Row { leaves: v(0), source: u16::from_le_bytes([v(1), v(2)]), ball: [v(3), v(4), v(5), v(6)] }
        }).collect();
        out.leaves.resize(n, Leaf::default());
        let far = |b: &[u8], i: usize| unzigzag(b[i] as u32 | (b[n + i] as u32) << 8 | (b[2 * n + i] as u32) << 16);
        for k in 0..3 {
            let (b, mut now) = (take(n * 3)?, 0i32);
            for (i, l) in out.leaves.iter_mut().enumerate() {
                now = now.wrapping_add(far(b, i));
                l.at[k] = now;
            }
        }
        for (k, close) in CLOSE.iter().enumerate() {
            let (b, mut now) = (take(n)?, 0u8);
            for (l, v) in out.leaves.iter_mut().zip(b) {
                now = if *close { now.wrapping_add(unzigzag(*v as u32) as u8) } else { *v };
                l.parts[k] = now;
            }
        }
        if h[17] & 1 != 0 {
            let (b, mut now) = (take(n * 3)?, 0i32);
            let ends = take(n)?;
            for (i, e) in ends.iter().enumerate() {
                now = now.wrapping_add(far(b, i));
                out.next.push(Next { aim: u16::try_from(now).map_err(|_| BAD)?, ends: *e != 0 });
            }
        }
        if !rest.is_empty() {
            return Err(BAD);
        }
        out.check()?;
        Ok(out)
    }

    /// All of it as points and triangles. The result has passed [`Group::check`].
    pub fn unfold(&self, to: &mut Group) -> Result<()> {
        self.check()?;
        to.clear();
        to.textures.extend(&self.textures);
        to.slots.extend(&self.slots);
        to.ranges[..4].fill([0.0, 1.0]);
        let p = self.points();
        let has = parts::NORMAL
            | parts::UV
            | parts::AUTHOR
            | if self.next.is_empty() { 0 } else { parts::AIM }
            | if self.dyes.is_empty() { 0 } else { parts::COLOR | parts::LIGHT };
        let mut at = 0;
        for r in &self.rows {
            let (first_point, first_corner) = (to.points.len() as u32, to.corners.len() as u32);
            for (i, l) in self.leaves[at..][..r.leaves as usize].iter().enumerate() {
                let (bent, author) = (l.bent(self.tubes), l.author());
                let next = self.next.get(at + i).copied().unwrap_or_default();
                let (color, light) = match self.dyes.get(l.parts[part::KIND] as usize) {
                    Some(d) => (l.painted(*d), [31; 2]),
                    None => ([0; 4], [0; 2]),
                };
                for c in &self.corners[l.parts[part::KIND] as usize * p..][..p] {
                    let (place, normal) = bent.point(c, self.unit);
                    let aim = match next {
                        _ if self.next.is_empty() => 0,
                        Next { aim: NO_AIM, .. } => NO_AIM,
                        Next { aim, ends: true } => aim,
                        // A leaf's points follow one another within a cluster, whose points have the lowest six bits.
                        Next { aim, .. } if (aim & 63) + (c.to as u16) < 64 => aim + c.to as u16,
                        _ => return Err(BAD),
                    };
                    to.points.push(Point { place, normal, uv: c.uv.map(i32::from), author, aim, color, light, ..Default::default() });
                }
                let first = (i * p) as u8;
                to.corners.extend(self.triangles.iter().flatten().map(|v| v + first));
            }
            at += r.leaves as usize;
            to.clusters.push(Cluster {
                first_point,
                first_corner,
                points: r.leaves * p as u8,
                triangles: r.leaves * self.triangles.len() as u8,
                parts: has,
                space: self.space,
                material: self.material,
                source: r.source,
                unit: self.unit,
                uv_unit: self.uv_unit,
                flags: self.flags,
                ball: r.ball,
                cone: [0, 0, NO_CONE],
            });
        }
        to.check()
    }
}

/// Most bytes before zstd.
pub const MAX_RAW: usize = HEAD
    + (crate::group::MAX_GROUP_TEXTURES + MAX_GROUP_SLOTS + MAX_CLUSTER_TRIANGLES) * 3
    + MAX_KINDS * (MAX_CORNERS * CORNER + 3)
    + MAX_GROUP_CLUSTERS * 7
    + MAX_LEAVES * (9 + PARTS + 4);

#[cfg(test)]
mod tests {
    use super::*;

    /// Two kinds, of four points and two triangles.
    pub fn some(n: usize) -> Leaves {
        let corner = |along: i16, across: i16, side, to| Corner { along, across, side, to, uv: [along / 4, across / 4] };
        let kind = |w: i16| [corner(0, 0, 0, 0), corner(16_384, 0, 0, 1), corner(8_000, -w, -1, 2), corner(8_000, w, 1, 3)];
        let mut dice = 7u32;
        let mut roll = |most: u32| {
            dice = dice.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (dice >> 8) % (most + 1)
        };
        let leaves: Vec<Leaf> = (0..n)
            .map(|i| {
                let mut l = Leaf { at: [i as i32 * 9 - 700, 4_000 + roll(300) as i32, -(roll(900) as i32)], parts: MOST.map(|m| roll(m as u32) as u8) };
                l.parts[part::KIND] = roll(1) as u8;
                l
            })
            .collect();
        let rows = (0..n.div_ceil(16)).map(|r| Row { leaves: (n - r * 16).min(16) as u8, source: r as u16, ball: [128, 128, 128, 90] }).collect();
        let next = (0..n).map(|i| Next { aim: (((i / 32 % 63) << 6) | ((i % 32 / 2) * 4)) as u16, ends: i % 2 == 1 }).collect();
        Leaves {
            material: 3,
            space: 1,
            flags: 65,
            unit: -11,
            uv_unit: -12,
            textures: vec![Worn { texture: 5, mip: 1 }],
            slots: vec![Slot { group: 9, bank: 0 }],
            triangles: vec![[0, 1, 2], [0, 3, 1]],
            corners: [kind(3_000), kind(6_000)].concat(),
            kinds: 2,
            rows,
            leaves,
            next,
            dyes: vec![[200, 100, 50, 0], [255, 0, 9, 0]],
            tubes: false,
        }
    }

    #[test]
    fn numbers_come_back_and_unfold_the_same() {
        let a = some(500);
        let b = Leaves::read(&a.write().unwrap()).unwrap();
        assert_eq!(a, b);
        let (mut g, mut h) = (Group::default(), Group::default());
        a.unfold(&mut g).unwrap();
        b.unfold(&mut h).unwrap();
        assert_eq!(g, h);
        assert_eq!((g.triangles(), g.clusters.len(), g.points.len()), (1000, 32, 2000));
        // And through the line form that other packings have.
        let mut line = vec![];
        g.write_line(&mut line).unwrap();
        h.read_line(&line).unwrap();
        assert_eq!(g, h);
    }

    /// Where a zone gives finished light, leaves without a glow were black from afar.
    #[test]
    fn leaves_that_glow_say_so_and_others_cost_nothing_more() {
        let mut a = some(40);
        let plain = a.write().unwrap().len();
        a.dyes[1][3] = 90;
        let bytes = a.write().unwrap();
        assert_eq!(bytes.len(), plain + 2);
        let b = Leaves::read(&bytes).unwrap();
        assert_eq!(a, b);
        let mut g = Group::default();
        b.unfold(&mut g).unwrap();
        for (l, p) in b.leaves.iter().zip(g.points.chunks(4)) {
            assert!(p.iter().all(|p| p.color[3] == [0, 22][l.parts[part::KIND] as usize]));
        }
    }

    #[test]
    fn a_leaf_that_ends_goes_to_one_point() {
        let a = some(40);
        let mut g = Group::default();
        a.unfold(&mut g).unwrap();
        let aims = |i: usize| g.points[i * 4..][..4].iter().map(|p| p.aim).collect::<Vec<_>>();
        assert_eq!(aims(0), [0, 1, 2, 3]);
        assert_eq!(aims(1), [0, 0, 0, 0]);
    }

    #[test]
    fn a_flat_leaf_lies_where_it_should() {
        let mut l = Leaf { at: [512, 1024, 0], parts: [0; PARTS] };
        // Level, no bend, no roll that counts, a metre long, half a metre to the side.
        l.parts[part::RISE] = 64;
        l.parts[part::DROOP] = 7;
        l.parts[part::ROLL] = 63;
        l.parts[part::LONG] = 102;
        l.parts[part::WIDE] = 10;
        let (p, n) = l.bent(false).point(&Corner { along: 16_384, across: 8_192, side: 1, ..Default::default() }, -11);
        let at = p.map(|v| v as f32 / 2048.0);
        assert!((at[0] - 2.0).abs() < 0.03 && (at[1] - 2.0).abs() < 0.03 && (at[2] - 0.5).abs() < 0.02, "{at:?}");
        assert!(n[1] > 58, "{n:?}");
    }

    /// Against the sums of the one who draws it: a ring round each point of the line, each going on from the one before.
    #[test]
    fn a_stem_lies_along_its_line() {
        let s = Stem { at: [3.0, -2.5, 0.125], mid: [0.1, 0.25, 0.0], end: [0.3, 0.3, 0.1], thick: 0.006, turn: 0.0, color: [0.25, 0.5, 1.0, 0.4] };
        let l = Leaf::stem(&s);
        assert!(l.parts.iter().zip(MOST_TUBE).all(|(v, m)| *v <= m));
        let b = l.bent(true);
        for (along, line, thick) in [(0, [0.0; 3], 0.006), (8_192, s.mid, 0.00465), (16_384, s.end, 0.0033)] {
            let ring: Vec<_> = (0..3).map(|j| b.corner(&Corner { along, across: j * 5461, ..Default::default() })).collect();
            for (p, n) in &ring {
                let off: [f32; 3] = std::array::from_fn(|k| p[k] - line[k]);
                assert!((dot(off, off).sqrt() - thick).abs() < 0.0009 && (dot(*n, *n) - 1.0).abs() < 1e-3, "{off:?} {n:?}");
            }
            let mid: [f32; 3] = std::array::from_fn(|k| ring.iter().map(|r| r.0[k]).sum::<f32>() / 3.0 - line[k]);
            assert!(dot(mid, mid).sqrt() < 0.0009, "{mid:?}");
        }
        // One without any length still has rings.
        assert!(Leaf::stem(&Stem::default()).bent(true).corner(&Corner::default()).0.iter().all(|v| v.is_finite()));
        // And all of it comes back from its bytes.
        let mut a = some(40);
        a.tubes = true;
        // Each unlike the one before, by up to all that a part can hold.
        for (i, x) in a.leaves.iter_mut().enumerate() {
            let parts = std::array::from_fn(|k| match k {
                part::KIND => 0,
                _ => ((i * i * 37 + k * 91) % (MOST_TUBE[k] as usize + 1)) as u8,
            });
            *x = Leaf { at: x.at, parts: if i == 0 { l.parts } else { parts } };
        }
        (a.leaves[1].parts[part::LONG], a.leaves[2].parts[part::LONG], a.leaves[3].parts[part::LONG]) = (0, 255, 90);
        assert_eq!(Leaves::read(&a.write().unwrap()).unwrap(), a);
    }

    #[test]
    fn the_nearest_leaf_is_near() {
        let s = Said { at: [3.0, -2.5, 0.125], yaw: -1.0, rise: 0.4, droop: 0.5, roll: 3.0, fold: 0.3, long: 0.2, wide: 1.0, kind: 1, color: [0.25, 0.5, 1.0, 0.4], out: [0.0, 1.0, 0.0], round: 0.5 };
        let l = Leaf::nearest(&s);
        let b = l.blade();
        assert_eq!(b.at, s.at);
        assert_eq!((b.wide, l.parts[part::KIND]), (1.0, 1));
        assert!((b.rise - 0.4).abs() < 0.014 && (b.droop - 0.5).abs() < 0.03 && (b.fold - 0.3).abs() < 0.02 && (b.long / 0.2 - 1.0).abs() < 0.021);
        assert!((b.yaw.0 - (-1f32).sin()).abs() < 0.013 && (b.roll.1 - 3f32.cos()).abs() < 0.026);
        assert_eq!(l.author()[..3], [130, 182, 255]);
        assert_eq!(l.painted([255, 255, 0, 0]), [32, 45, 0, 0]);
        assert_eq!(l.painted([255, 255, 0, 255]), [32, 45, 0, 63]);
    }

    #[test]
    fn sines_and_powers_are_near_enough() {
        for i in -400..400 {
            let a = i as f32 * 0.02;
            let (s, c) = sin_cos(a);
            assert!((s - a.sin()).abs() < 2e-6 && (c - a.cos()).abs() < 2e-6, "{a}");
            let v = i as f32 * 0.018;
            assert!((power(v) / 2f32.powf(v) - 1.0).abs() < 1e-5, "{v}");
        }
    }

    /// Whatever stands there, reading gives an error or something that passes every check, and never panics.
    #[test]
    fn broken_bytes_are_refused() {
        let good = some(300).write().unwrap();
        let mut g = Group::default();
        for i in 0..good.len() {
            assert!(Leaves::read(&good[..i]).is_err());
            for v in [0, 255, good[i] ^ 128, good[i].wrapping_add(1)] {
                let mut bad = good.clone();
                bad[i] = v;
                if let Ok(l) = Leaves::read(&bad) {
                    let _ = l.unfold(&mut g);
                }
            }
        }
        assert!(good.len() <= MAX_RAW);
    }
}
