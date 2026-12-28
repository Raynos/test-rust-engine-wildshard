//! Walls as rectangles: `packing::PANELS`. What stands out of a house's front, seen from some way off, is panes, sills,
//! sides of boxes: four corners each, on whole steps of 1/256 m in the frame of their own wall. A group of nothing else
//! stores those steps, and what goes with them, in 3 to 4 bytes a triangle where corner by corner takes 15. A reader
//! unfolds them into the same [`Group`] that every other packing opens to, so nothing behind it knows.
//!
//! The author says which rectangles there are (`panels` in the SDK) and places them by [`Wall::place`]'s own sum, so a
//! place is off by the last step of the group's own grid and no more. Numbers that a shader reads and that go by a side's
//! length may be left out too: see [`Panels::laws`].
//!
//! [`panels`] serves writer, counter and reader alike, as [`super`] asks for: `s` is None for the reader.

use super::{BAD, Coder, OF_PANELS, first};
use crate::group::{Cluster, Group, Kind, MAX_GROUP_CLUSTERS, NO_CONE, NO_SOURCE, Point, Worn, parts, put_extra};
use crate::read::Result;

/// Steps of a metre in a wall's frame.
pub const STEPS: i32 = 256;
/// Steps of a metre for where a wall stands, and what its turn's two numbers are parts of.
pub const PLACES: i32 = 4096;
pub const TURN: i32 = 16384;
/// Rectangles of a full cluster, and how many one needs before the next wall may start another.
const EACH: usize = 16;
const FEW: usize = 9;
pub const MAX_PANELS: usize = MAX_GROUP_CLUSTERS * EACH;

/// Where a wall's frame lies: along it to the right as one sees it from outside, up, and out of it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Wall {
    /// In steps of 1/4096 m from the model's own origin.
    pub at: [i32; 3],
    /// Cosine and sine of its turn about the upright, of [`TURN`].
    pub turn: [i16; 2],
}
impl Wall {
    /// A corner in steps of `unit`, the power of two metres that a group's places count in. Whole numbers only, so it is
    /// the same everywhere.
    pub fn place(&self, c: [i32; 3], unit: i8) -> [i32; 3] {
        let [cos, sin] = self.turn.map(|v| v as i64);
        let [x, y, z] = c.map(|v| v as i64);
        // all in steps of 1 / 2^22 m
        let sum = [
            ((self.at[0] as i64) << 10) + x * cos + z * sin,
            ((self.at[1] as i64) << 10) + (y << 14),
            ((self.at[2] as i64) << 10) - x * sin + z * cos,
        ];
        let by = (22 + unit as i32).clamp(1, 40) as u32;
        sum.map(|v| ((v + (1 << (by - 1))) >> by) as i32)
    }
    /// The normal of a rectangle whose sides are `a` and `b`, seen from where they run against the clock.
    fn normal(&self, a: [i32; 3], b: [i32; 3]) -> [i8; 2] {
        let [a, b] = [a, b].map(|v| v.map(|v| v as f32));
        let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        let [cos, sin] = self.turn.map(|v| v as f32 / TURN as f32);
        super::linked::octahedral([n[0] * cos + n[2] * sin, n[1], -n[0] * sin + n[2] * cos])
    }
}

/// One rectangle, or any four corners: triangles 0 1 2 and 0 2 3.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Panel {
    /// Which of `Panels::walls`.
    pub wall: u16,
    pub at: [[i32; 3]; 4],
    /// The author's colour, as `Point::author`: three of it for all, the fourth for each corner.
    pub paint: [u8; 3],
    pub tones: [u8; 4],
    /// The shader's extra values, whole numbers: three for all, the fourth for each corner.
    pub says: [i32; 3],
    pub outs: [i32; 4],
    /// The baked colour, as `Point::color`. One for all that wear a paint and look the same way.
    pub baked: [u8; 4],
}

/// Everything of a group.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Panels {
    pub material: u16,
    pub space: u8,
    pub flags: u32,
    pub unit: i8,
    pub uv_unit: i8,
    pub light: [u8; 2],
    pub ranges: [[f32; 2]; 8],
    pub textures: Vec<Worn>,
    /// What a metre adds to an extra value: the second goes by the side from the first corner to the second, the third by
    /// that from the first to the last, the fourth by how far a corner stands out of the wall. 0 for one that doesn't.
    pub laws: [u16; 3],
    pub walls: Vec<Wall>,
    pub list: Vec<Panel>,
}

/// `v` steps of the frame, `by` to the metre, to the nearest whole number.
pub fn law(v: i32, by: u16) -> i32 {
    ((v.wrapping_mul(by as i32) * 2 + STEPS).div_euclid(STEPS * 2)).max(0)
}
fn less(a: [i32; 3], b: [i32; 3]) -> [i32; 3] {
    std::array::from_fn(|k| a[k].wrapping_sub(b[k]))
}
fn long(v: [i32; 3]) -> i32 {
    match v {
        [x, 0, 0] | [0, x, 0] | [0, 0, x] => x.saturating_abs(),
        _ => {
            let sum: i64 = v.iter().map(|v| (*v as i64).pow(2)).sum();
            (sum as f64).sqrt().round() as i32
        }
    }
}
impl Panel {
    /// What the laws say of its extra values.
    fn by_law(&self, laws: &[u16; 3]) -> ([i32; 2], [i32; 4]) {
        let sides = [long(less(self.at[1], self.at[0])), long(less(self.at[3], self.at[0]))];
        ([law(sides[0], laws[0]), law(sides[1], laws[1])], self.at.map(|p| law(p[2], laws[2])))
    }
    /// Which way it looks in its wall's frame: 0 to 5, and 6 for any other.
    pub fn look(&self) -> usize {
        match self.way() {
            24 => 6,
            way => of_way(way).2 * 2 + (way & 1 ^ way >> 1 & 1 ^ way >> 2 & 1),
        }
    }
    /// Which way its sides run, if those lie along the frame's axes: 0 to 23. The rest is 24.
    pub fn way(&self) -> usize {
        let (a, b) = (less(self.at[1], self.at[0]), less(self.at[3], self.at[0]));
        let axis = |v: [i32; 3]| match v {
            [x, 0, 0] if x != 0 => Some((0, x < 0)),
            [0, x, 0] if x != 0 => Some((1, x < 0)),
            [0, 0, x] if x != 0 => Some((2, x < 0)),
            _ => None,
        };
        let square = less(self.at[2], self.at[1]) == b;
        match (axis(a), axis(b)) {
            (Some((i, p)), Some((j, q))) if i != j && square => (i * 2 + (j + 2 - i) % 3) * 4 + p as usize * 2 + q as usize,
            _ => 24,
        }
    }
}
/// The axis of each side, whether it runs down it, and the axis that both leave out.
fn of_way(way: usize) -> ([usize; 2], [bool; 2], usize) {
    let (i, other) = (way / 8, way / 4 % 2);
    let j = (i + 1 + other) % 3;
    ([i, j], [way & 2 != 0, way & 1 != 0], 3 - i - j)
}

// First context of each kind: see `FAMILIES`.
const AT: usize = OF_PANELS.start;
const HEADS: usize = first(AT);
const WALLS: usize = first(AT + 1);
const WHAT: usize = first(AT + 2);
const SPANS: usize = first(AT + 3);
const PLACED: usize = first(AT + 4);
const FREE: usize = first(AT + 5);
const PAINTS: usize = first(AT + 6);
const TONES: usize = first(AT + 7);
const SAID: usize = first(AT + 8);
const BAKED: usize = first(AT + 9);

/// The place of `v` in a list of what was seen, the last one first, or 0 for a new one, which `read` gets.
fn recent<T: Copy + PartialEq>(list: &mut Vec<T>, n: usize, new: impl FnOnce() -> T) -> Option<T> {
    let v = match n {
        0 => new(),
        n if n <= list.len() => list.remove(n - 1),
        _ => return None,
    };
    list.insert(0, v);
    Some(v)
}
fn seen<T: PartialEq>(list: &[T], v: Option<&T>) -> u32 {
    v.and_then(|v| list.iter().position(|x| x == v)).map_or(0, |i| i as u32 + 1)
}

pub(super) fn panels<C: Coder>(c: &mut C, s: Option<&Panels>) -> Result<Panels> {
    let mut to = Panels::default();
    let of = |f: fn(&Panels) -> u32| s.map_or(0, f);
    let many = c.number(HEADS, of(|s| s.list.len() as u32)) as usize;
    let walls = c.number(HEADS, of(|s| s.walls.len() as u32)) as usize;
    let worn = c.number(HEADS + 1, of(|s| s.textures.len() as u32)) as usize;
    if many == 0 || many > MAX_PANELS || walls == 0 || walls > many || worn > crate::group::MAX_GROUP_TEXTURES {
        return Err(BAD);
    }
    to.material = c.bits(of(|s| s.material as u32), 16) as u16;
    to.space = c.bits(of(|s| s.space as u32), 8) as u8;
    to.flags = c.word(of(|s| s.flags));
    to.unit = c.signed(HEADS + 2, s.map_or(0, |s| s.unit as i32)) as i8;
    to.uv_unit = c.signed(HEADS + 2, s.map_or(0, |s| s.uv_unit as i32)) as i8;
    if !(-20..=0).contains(&to.unit) || !(-14..=0).contains(&to.uv_unit) {
        return Err(BAD);
    }
    for k in 0..2 {
        to.light[k] = c.bits(s.map_or(0, |s| s.light[k] as u32), 5) as u8;
    }
    for k in 0..8 {
        // The author's colours mostly take all from 0 to 1.
        let all = [0.0, 1.0];
        if c.token(HEADS + 3, s.map_or(0, |s| (s.ranges[k] != all) as u32)) == 0 {
            to.ranges[k] = all;
            continue;
        }
        for i in 0..2 {
            to.ranges[k][i] = f32::from_bits(c.word(s.map_or(0, |s| s.ranges[k][i].to_bits())));
        }
        // As a group's own check has it, but here, for `unfold` already counts with them.
        let [lo, hi] = to.ranges[k];
        let good = if k < 4 { lo <= hi } else { crate::group::most_extra([lo, hi]).is_some() };
        if !good || !lo.is_finite() || !hi.is_finite() {
            return Err(BAD);
        }
    }
    for k in 0..3 {
        to.laws[k] = c.bits(s.map_or(0, |s| s.laws[k] as u32), 10) as u16;
    }
    let mut last = 0;
    for i in 0..worn {
        let t = s.map_or(Worn::default(), |s| s.textures[i]);
        last = c.signed(HEADS + 4, (t.texture as i32).wrapping_sub(last)).wrapping_add(last);
        let mip = c.number(HEADS + 5, t.mip as u32);
        to.textures.push(Worn { texture: last as u16, mip: mip as u8 });
    }

    let mut wall = Wall::default();
    let mut said = [[0i32; 3]; 8];
    let (mut way_was, mut paint_was) = (0, 0);
    let mut box_ = [[0i32; 2]; 3];
    let mut paints: Vec<([u8; 3], usize)> = vec![];
    let mut tones: [Vec<[u8; 4]>; 3] = Default::default();
    let mut kinds: Vec<i32> = vec![];
    let mut baked: Vec<[Option<[u8; 4]>; 7]> = vec![];
    for i in 0..many {
        let t = s.map(|s| &s.list[i]);
        let mut p = Panel::default();
        // The walls come in their order, each at its first rectangle.
        let next = i == 0 || c.token(WALLS, t.map_or(0, |t| (t.wall as usize == to.walls.len()) as u32)) != 0;
        if next {
            let w = s.map_or(Wall::default(), |s| s.walls[to.walls.len().min(s.walls.len() - 1)]);
            for k in 0..2 {
                wall.turn[k] = (wall.turn[k] as i32).wrapping_add(c.signed(WALLS + 1 + k, w.turn[k] as i32 - wall.turn[k] as i32)) as i16;
            }
            for k in 0..3 {
                wall.at[k] = wall.at[k].wrapping_add(c.signed(WALLS + 3 + k, w.at[k].wrapping_sub(wall.at[k])));
            }
            if wall.at.iter().any(|v| v.unsigned_abs() > 1 << 26) {
                return Err(BAD);
            }
            to.walls.push(wall);
            box_ = [[0; 2]; 3];
        }
        p.wall = to.walls.len() as u16 - 1;

        // The way it looks, then each side of the box round it, against the box before: its sides mostly come together.
        let way = c.token(WHAT + way_was, t.map_or(0, |t| t.way() as u32)) as usize;
        let flat;
        if way < 24 {
            let (axes, down, rest) = of_way(way);
            flat = rest;
            let mut b = box_;
            for k in 0..3 {
                let at = t.map(|t| (t.at.map(|p| p[k]).into_iter().min().unwrap_or(0), t.at.map(|p| p[k]).into_iter().max().unwrap_or(0)));
                let what = SPANS + (rest * 3 + k) * 2 + (way_was == 24) as usize;
                if k == rest {
                    let n = c.token(what, at.map_or(0, |a| if a.0 == b[k][0] { 0 } else if a.0 == b[k][1] { 1 } else { 2 }));
                    let v = match n {
                        0 => b[k][0],
                        1 => b[k][1],
                        _ => b[k][0].wrapping_add(c.signed(PLACED + k, at.map_or(0, |a| a.0.wrapping_sub(b[k][0])))),
                    };
                    p.at.iter_mut().for_each(|p| p[k] = v);
                    if n > 1 {
                        box_[k] = [v; 2];
                    }
                    continue;
                }
                // 0: as it was. 1: as long, 2: from the same place, 3: to the same place, 4: from where the last one ends
                let n = c.token(what, at.map_or(0, |a| {
                    let same = [[a.0, a.1] == b[k], a.1 - a.0 == b[k][1] - b[k][0], a.0 == b[k][0], a.1 == b[k][1], a.0 == b[k][1]];
                    same.iter().position(|v| *v).unwrap_or(5) as u32
                }));
                let from = |c: &mut C, was: i32| was.wrapping_add(c.signed(PLACED + 3 + k, at.map_or(0, |a| a.0.wrapping_sub(was))));
                let len = |c: &mut C| c.number(PLACED + 6 + k, at.map_or(0, |a| (a.1 - a.0) as u32)) as i32;
                b[k] = match n {
                    0 => b[k],
                    1 => {
                        let v = from(c, b[k][0]);
                        [v, v.wrapping_add(b[k][1].wrapping_sub(b[k][0]))]
                    }
                    2 => [b[k][0], b[k][0].wrapping_add(len(c))],
                    3 => [b[k][1].wrapping_sub(len(c)), b[k][1]],
                    4 => [b[k][1], b[k][1].wrapping_add(len(c))],
                    _ => {
                        let v = from(c, b[k][0]);
                        [v, v.wrapping_add(len(c))]
                    }
                };
                box_[k] = b[k];
                let side = (axes[1] == k) as usize;
                for (i, p) in p.at.iter_mut().enumerate() {
                    let end = if side == 0 { i == 1 || i == 2 } else { i > 1 };
                    p[k] = b[k][(end != down[side]) as usize];
                }
            }
        } else if way == 24 {
            flat = 3;
            for k in 0..3 {
                let a = |i: usize| t.map_or(0, |t| t.at[i][k]);
                p.at[0][k] = box_[k][0].wrapping_add(c.signed(FREE + k, a(0).wrapping_sub(box_[k][0])));
                p.at[1][k] = p.at[0][k].wrapping_add(c.signed(FREE + 3 + k, a(1).wrapping_sub(p.at[0][k])));
                p.at[3][k] = p.at[0][k].wrapping_add(c.signed(FREE + 6 + k, a(3).wrapping_sub(p.at[0][k])));
                // mostly the fourth corner of a slanting rectangle
                let guess = p.at[1][k].wrapping_add(p.at[3][k]).wrapping_sub(p.at[0][k]);
                p.at[2][k] = guess.wrapping_add(c.signed(FREE + 9 + k, a(2).wrapping_sub(guess)));
                box_[k] = [p.at[0][k]; 2];
            }
        } else {
            return Err(BAD);
        }
        // A tile of a zone is no larger than this, and no sum above can run over with it.
        if p.at.iter().flatten().any(|v| v.unsigned_abs() > 1 << 17) {
            return Err(BAD);
        }
        let look = p.look();

        let n = c.number(PAINTS + (way_was == way) as usize + 2 * paint_was, seen(&paints, t.and_then(|t| paints.iter().find(|p| p.0 == t.paint)))) as usize;
        let fresh = baked.len();
        let paint = recent(&mut paints, n, || {
            let v = std::array::from_fn(|k| c.number(PAINTS + 6 + k, t.map_or(0, |t| t.paint[k] as u32)) as u8);
            baked.push([None; 7]);
            (v, fresh)
        }).ok_or(BAD)?;
        paint_was = n.min(2);
        p.paint = paint.0;
        let list = &mut tones[flat.min(2)];
        let n = c.number(TONES + flat, seen(list, t.map(|t| &t.tones))) as usize;
        p.tones = recent(list, n, || {
            let mut was = 0i32;
            std::array::from_fn(|k| {
                was = was.wrapping_add(c.signed(TONES + 4 + (k > 0) as usize, t.map_or(0, |t| t.tones[k] as i32).wrapping_sub(was)));
                was as u8
            })
        }).ok_or(BAD)?;

        let n = c.number(SAID + (way_was == way) as usize, seen(&kinds, t.map(|t| &t.says[0]))) as usize;
        p.says[0] = recent(&mut kinds, n, || c.signed(SAID + 2, t.map_or(0, |t| t.says[0]))).ok_or(BAD)?;
        // The lowest bits mostly say what kind of thing it is.
        let kind = (p.says[0] & 7) as usize;
        let (sides, outs) = p.by_law(&to.laws);
        let was = &mut said[kind];
        for k in 0..2 {
            was[k] = was[k].wrapping_add(c.signed(SAID + 3 + k * 8 + kind, t.map_or(0, |t| (t.says[1 + k].wrapping_sub(sides[k])).wrapping_sub(was[k]))));
            p.says[1 + k] = was[k].wrapping_add(sides[k]);
        }
        let over = t.map(|t| std::array::from_fn::<i32, 4, _>(|k| t.outs[k].wrapping_sub(outs[k])));
        was[2] = was[2].wrapping_add(c.signed(SAID + 19 + kind, over.map_or(0, |o| o[0].wrapping_sub(was[2]))));
        p.outs[0] = was[2].wrapping_add(outs[0]);
        let bent = c.token(SAID + 27 + kind, over.map_or(0, |o| (o != [o[0]; 4]) as u32)) != 0;
        for k in 1..4 {
            let more = if bent { c.signed(SAID + 35, over.map_or(0, |o| o[k].wrapping_sub(o[0]))) } else { 0 };
            p.outs[k] = was[2].wrapping_add(more).wrapping_add(outs[k]);
        }

        let place = baked.get_mut(paint.1).ok_or(BAD)?;
        p.baked = match place[look] {
            Some(v) => v,
            None => {
                let was = place.iter().flatten().next().copied();
                let from = was.unwrap_or([40, 40, 40, 2]);
                let v = std::array::from_fn(|k| (from[k] as i32).wrapping_add(c.signed(BAKED + k + 4 * was.is_some() as usize, t.map_or(0, |t| t.baked[k] as i32 - from[k] as i32))) as u8);
                place[look] = Some(v);
                v
            }
        };
        way_was = way;
        to.list.push(p);
    }
    if to.walls.len() != walls {
        return Err(BAD);
    }
    Ok(to)
}

impl Panels {
    /// The group that a reader makes of it. Its clusters are the rectangles in their order, sixteen at a time.
    pub fn unfold(&self, to: &mut Group) -> Result<()> {
        to.clear();
        to.kind = Kind::Base;
        to.textures.extend(&self.textures);
        to.ranges = self.ranges;
        let one = 1i32 << -(self.uv_unit.clamp(-14, 0) as i32);
        let has = parts::NORMAL | parts::LIGHT | parts::UV | parts::COLOR | parts::AUTHOR | parts::EXTRA;
        let mut from = 0;
        while from < self.list.len() {
            let wall = |i: usize| self.list[i].wall;
            let mut end = (from + EACH).min(self.list.len());
            // A wall of its own is a cluster of its own, or the balls get large.
            if let Some(i) = (from + FEW..end).find(|&i| wall(i) != wall(i - 1)) {
                end = i;
            }
            let (first_point, first_corner) = (to.points.len() as u32, to.corners.len() as u32);
            for (n, p) in self.list[from..end].iter().enumerate() {
                let w = self.walls.get(p.wall as usize).ok_or(BAD)?;
                let (a, b) = (less(p.at[1], p.at[0]), less(p.at[3], p.at[0]));
                let normal = w.normal(a, b);
                for k in 0..4 {
                    let mut extra = [0; 4];
                    for (e, v) in [p.says[0], p.says[1], p.says[2], p.outs[k]].into_iter().enumerate() {
                        extra[e] = put_extra(v as f32, self.ranges[4 + e]);
                    }
                    to.points.push(Point {
                        place: w.place(p.at[k], self.unit),
                        normal,
                        light: self.light,
                        uv: [[0, 0], [one, 0], [one, one], [0, one]][k],
                        color: p.baked,
                        author: [p.paint[0], p.paint[1], p.paint[2], p.tones[k]],
                        extra,
                        ..Default::default()
                    });
                }
                let k = n as u8 * 4;
                to.corners.extend([k, k + 1, k + 2, k, k + 2, k + 3]);
            }
            let n = (end - from) as u8;
            let mut c = Cluster {
                first_point,
                first_corner,
                points: n * 4,
                triangles: n * 2,
                parts: has,
                space: self.space,
                material: self.material,
                source: NO_SOURCE,
                unit: self.unit,
                uv_unit: self.uv_unit,
                flags: self.flags,
                ball: [0; 4],
                cone: [0, 0, NO_CONE],
            };
            c.enclose(&to.points[first_point as usize..], std::iter::empty()).ok_or(BAD)?;
            to.clusters.push(c);
            from = end;
        }
        to.check()
    }
}
