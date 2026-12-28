//! Packs bodies and movements as `packages/sdk/src/life-pack.ts` does, for the file for phones: `format::life::Body` reads
//! both. Whoever changes one of the three changes all.

use format::life::CORNER;
use rustc_hash::FxHashMap;

/// So many triangles back, one that shares an edge is looked for.
const BACK: usize = 12;

/// A corner in the whole numbers that are written.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct Corner {
    pub at: [i32; 3],
    pub bones: [i32; 4],
    /// 255 together, the largest first.
    pub weights: [i32; 4],
    /// Normals on eight faces, in steps of 1/127.
    pub normal: [i32; 2],
    /// In steps of 1/4096. Only if bit 0 of `kind` is set.
    pub uv: [i32; 2],
    pub colour: [i32; 4],
    pub stuff: [i32; 3],
    pub kind: i32,
}
impl Corner {
    /// As it lies on the card.
    pub fn read(b: &[u8]) -> Self {
        let short = |k: usize| u16::from_le_bytes([b[k], b[k + 1]]);
        let kind = i32::from(short(6));
        Self {
            at: [0, 2, 4].map(|k| i32::from(short(k))),
            kind,
            normal: [8, 10].map(|k| (f32::from(short(k) as i16) / 258.0).round() as i32),
            uv: [12, 14].map(|k| if kind & 1 == 1 { (long(short(k)) * 4096.0).round() as i32 } else { 0 }),
            bones: [16, 17, 18, 19].map(|k| i32::from(b[k])),
            weights: [20, 21, 22, 23].map(|k| i32::from(b[k])),
            colour: [24, 25, 26, 27].map(|k| i32::from(b[k])),
            stuff: [28, 29, 30].map(|k| i32::from(b[k])),
        }
    }
    pub fn all(b: &[u8]) -> Vec<Self> {
        b.as_chunks::<CORNER>().0.iter().map(|b| Self::read(b)).collect()
    }
    fn place(&self) -> Place {
        (self.at, self.bones, self.weights)
    }
}
type Place = ([i32; 3], [i32; 4], [i32; 4]);
/// A short float as a long one.
fn long(h: u16) -> f32 {
    let (sign, exp, man) = (if h >> 15 == 1 { -1.0 } else { 1.0 }, i32::from(h >> 10 & 31), f32::from(h & 1023));
    sign * if exp == 0 { man * 2f32.powi(-24) } else { (1.0 + man / 1024.0) * 2f32.powi(exp - 15) }
}
/// Normals on eight faces, in steps of 1/127: a half goes up, as in the page.
pub fn octa(n: [f64; 3]) -> [i32; 2] {
    let l = match n.iter().map(|v| v.abs()).sum::<f64>() {
        0.0 => 1.0,
        l => l,
    };
    let (mut x, mut y) = (n[0] / l, n[1] / l);
    if n[2] < 0.0 {
        let sign = |v: f64| if v < 0.0 { -1.0 } else { 1.0 };
        (x, y) = ((1.0 - y.abs()) * sign(x), (1.0 - x.abs()) * sign(y));
    }
    [x, y].map(|v| (v * 127.0 + 0.5).floor() as i32)
}

/// Numbers of either sign, and a plane for each of their bytes.
#[derive(Default)]
struct Plane(Vec<u32>);
impl Plane {
    fn put(&mut self, v: i32) {
        self.0.push(((v << 1) ^ (v >> 31)) as u32);
    }
    fn write(&self, out: &mut Vec<u8>) {
        let most = self.0.iter().copied().max().unwrap_or(0);
        let wide = if most >> 16 > 0 { 4 } else if most >> 8 > 0 { 2 } else { 1 };
        out.extend((self.0.len() as u32).to_le_bytes());
        out.extend((wide as u32).to_le_bytes());
        for k in 0..wide {
            out.extend(self.0.iter().map(|v| (v >> (k * 8)) as u8));
        }
    }
}

/// Triangles so that each shares an edge with one shortly before it, wherever there is one.
fn walked(all: &[[u32; 3]], place: impl Fn(u32) -> u32) -> Vec<[u32; 3]> {
    let key = |t: &[u32; 3], k: usize| {
        let (p, q) = (place(t[k]), place(t[(k + 1) % 3]));
        (p.min(q), p.max(q))
    };
    let mut edges: FxHashMap<_, Vec<usize>> = FxHashMap::default();
    for (i, t) in all.iter().enumerate() {
        (0..3).for_each(|k| edges.entry(key(t, k)).or_default().push(i));
    }
    let (mut done, mut out, mut line) = (vec![false; all.len()], Vec::with_capacity(all.len()), Vec::new());
    for first in 0..all.len() {
        line.push(first);
        while let Some(i) = line.pop() {
            if std::mem::replace(&mut done[i], true) {
                continue;
            }
            out.push(all[i]);
            for k in (0..3).rev() {
                line.extend(edges[&key(&all[i], k)].iter().filter(|&&o| !done[o]));
            }
        }
    }
    out
}

/// Shapes, each a list of its own, and movements: every bone's four numbers of a turn and three of a shift, moment by moment.
/// What `Body::shape` reads.
pub fn pack(corners: &[Corner], lists: &[Vec<[u32; 3]>], moves: &[Vec<Vec<[i32; 7]>>]) -> Vec<u8> {
    let mut p: [Plane; 19] = Default::default();
    let mut seats: FxHashMap<Place, u32> = FxHashMap::default();
    let place_of: Vec<u32> = corners
        .iter()
        .map(|c| {
            let next = seats.len() as u32;
            *seats.entry(c.place()).or_insert(next)
        })
        .collect();
    let q = |v: u32| place_of[v as usize];
    let mut number = vec![u32::MAX; corners.len()];
    let mut seat = vec![u32::MAX; seats.len()];
    let (mut seen, mut many_seats): (Vec<u32>, u32) = (Vec::new(), 0);
    let mut ordered: Vec<[u32; 3]> = Vec::new();
    let mut runs = Vec::new();
    for list in lists {
        let from = ordered.len();
        // Two corners at one place are nothing to see.
        let some: Vec<_> = list.iter().copied().filter(|t| t[0] != t[1] && t[1] != t[2] && t[2] != t[0]).collect();
        ordered.extend(walked(&some, q));
        runs.push([from, ordered.len() - from]);
    }
    for (n, t) in ordered.iter().enumerate() {
        for k in 0..3 {
            let v = t[k] as usize;
            if number[v] != u32::MAX {
                p[1].put((seen.len() as u32 - number[v]) as i32);
                continue;
            }
            p[1].put(0);
            number[v] = seen.len() as u32;
            let near = if k == 0 { seen.last().copied() } else { Some(t[k - 1]) };
            let was = near.map(|v| corners[v as usize]).unwrap_or_default();
            let c = &corners[v];
            let own = q(t[k]) as usize;
            if seat[own] != u32::MAX {
                p[2].put((many_seats - seat[own]) as i32);
            } else {
                p[2].put(0);
                seat[own] = many_seats;
                many_seats += 1;
                let mut guess = was.at;
                if k == 2 {
                    let (a, b) = (q(t[0]), q(t[1]));
                    let at = |c: u32| corners[c as usize].at;
                    let sum: [i32; 3] = std::array::from_fn(|i| at(t[0])[i] + at(t[1])[i]);
                    let before = ordered[n.saturating_sub(BACK)..n].iter().rev();
                    let across = before.filter(|l| l.iter().any(|&c| q(c) == a) && l.iter().any(|&c| q(c) == b));
                    let across = across.map(|l| l.iter().find(|&&c| q(c) != a && q(c) != b)).next().flatten();
                    guess = std::array::from_fn(|i| across.map_or(sum[i] >> 1, |&d| sum[i] - at(d)[i]));
                }
                for i in 0..3 {
                    p[3 + i].put(c.at[i] - guess[i]);
                }
                for i in 0..4 {
                    p[6].put(c.bones[i] - was.bones[i]);
                    if i > 0 {
                        p[7].put(c.weights[i] - was.weights[i]);
                    }
                }
            }
            p[15].put(if near.is_some() && was.kind == c.kind { 0 } else { c.kind + 1 });
            if c.kind & 1 == 1 {
                (0..2).for_each(|i| p[8].put(c.uv[i] - was.uv[i]));
            }
            (0..4).for_each(|i| p[10 + i].put(c.colour[i] - was.colour[i]));
            (0..3).for_each(|i| p[14].put(c.stuff[i] - was.stuff[i]));
            seen.push(t[k]);
        }
    }
    let mut sums = vec![[0f64; 3]; corners.len()];
    for t in &ordered {
        let n = face(t.map(|c| corners[c as usize].at));
        t.iter().for_each(|&c| (0..3).for_each(|i| sums[c as usize][i] += n[i]));
    }
    for &v in &seen {
        let guess = octa(sums[v as usize]);
        (0..2).for_each(|i| p[9].put(((corners[v as usize].normal[i] - guess[i] + 128) & 255) - 128));
    }
    for r in runs {
        // One run each, and it begins where the list before it ended. A reader counts from its own list's beginning.
        [1, r[0], r[1]].iter().for_each(|&v| p[16].put(v as i32));
    }
    for m in moves {
        let bones = m.first().map_or(0, Vec::len);
        let none = vec![[0; 7]; bones];
        for (n, now) in m.iter().enumerate() {
            let one = if n > 0 { &m[n - 1] } else { &none };
            let two = if n > 1 { &m[n - 2] } else { &none };
            for b in 0..bones {
                for i in 0..7 {
                    let guess = if n > 1 { 2 * one[b][i] - two[b][i] } else { one[b][i] };
                    p[if i < 4 { 17 } else { 18 }].put(now[b][i] - guess);
                }
            }
        }
    }
    let moments = moves.iter().map(Vec::len).sum();
    [ordered.len(), seen.len(), many_seats as usize, lists.len(), moments].iter().for_each(|&v| p[0].put(v as i32));
    let mut out = Vec::new();
    p.iter().for_each(|p| p.write(&mut out));
    out
}
/// Which way a triangle looks, as long as twice its area.
pub fn face(at: [[i32; 3]; 3]) -> [f64; 3] {
    let u: [f64; 3] = std::array::from_fn(|i| f64::from(at[1][i] - at[0][i]));
    let w: [f64; 3] = std::array::from_fn(|i| f64::from(at[2][i] - at[0][i]));
    [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
}
/// Three rows of four as the seven numbers of a bone: a turn, whose size goes with it, and a shift.
pub fn bone(m: &[f32]) -> [f64; 7] {
    let r = |i: usize, k: usize| f64::from(m[i * 4 + k]);
    let det = r(0, 0) * (r(1, 1) * r(2, 2) - r(1, 2) * r(2, 1)) - r(0, 1) * (r(1, 0) * r(2, 2) - r(1, 2) * r(2, 0))
        + r(0, 2) * (r(1, 0) * r(2, 1) - r(1, 1) * r(2, 0));
    let size = det.cbrt();
    let mut turn = [0.0; 4];
    if size > 1e-6 {
        let r = |i: usize, k: usize| r(i, k) / size;
        let diagonal = [r(0, 0), r(1, 1), r(2, 2)];
        let of = |k: usize| 1.0 + 2.0 * diagonal[k] - diagonal.iter().sum::<f64>();
        let t = [of(0), of(1), of(2), 1.0 + diagonal.iter().sum::<f64>()];
        let k = (0..4).fold(0, |m, k| if t[k] > t[m] { k } else { m });
        let h = 2.0 * t[k].sqrt();
        let d = [r(2, 1) - r(1, 2), r(0, 2) - r(2, 0), r(1, 0) - r(0, 1)];
        let e = |a: usize, b: usize| r(a, b) + r(b, a);
        turn = match k {
            0 => [h * h / 4.0, e(0, 1), e(0, 2), d[0]],
            1 => [e(0, 1), h * h / 4.0, e(1, 2), d[1]],
            2 => [e(0, 2), e(1, 2), h * h / 4.0, d[2]],
            _ => [d[0], d[1], d[2], h * h / 4.0],
        }
        .map(|v| v / h * size.sqrt());
    }
    [turn[0], turn[1], turn[2], turn[3], f64::from(m[3]), f64::from(m[7]), f64::from(m[11])]
}

#[cfg(test)]
mod tests {
    use super::*;
    use format::life::Body;

    /// A tube of two bones with a seam in its picture, and a lid of another kind.
    pub(crate) fn tube(round: u32, high: u32) -> (Vec<Corner>, Vec<[u32; 3]>) {
        let mut corners = Vec::new();
        for y in 0..=high {
            for k in 0..=round {
                let a = f64::from(k % round) / f64::from(round) * std::f64::consts::TAU;
                let part = (255 * y / high) as i32;
                let [one, two] = [part.max(255 - part), part.min(255 - part)];
                let first = i32::from(part > 127);
                corners.push(Corner {
                    at: [(a.cos() * 400.0) as i32 + 9000, (y * 6000 / high) as i32, (a.sin() * 400.0) as i32 + 9000],
                    bones: if two > 0 { [first, 1 - first, 0, 0] } else { [first, 0, 0, 0] },
                    weights: [one, two, 0, 0],
                    normal: octa([a.cos(), 0.0, a.sin()]),
                    // What a short float can say.
                    uv: [(k * 4096 / round) as i32 & !3, (y * 4096 / high) as i32 & !3],
                    colour: [200, 100, (y * 255 / high) as i32, 255],
                    stuff: [9, 0, 77],
                    kind: 1,
                });
            }
        }
        let mut all = Vec::new();
        let at = |y: u32, k: u32| y * (round + 1) + k;
        for y in 0..high {
            for k in 0..round {
                all.push([at(y, k), at(y + 1, k), at(y, k + 1)]);
                all.push([at(y, k + 1), at(y + 1, k), at(y + 1, k + 1)]);
            }
        }
        let first = corners.len() as u32;
        for k in 0..round {
            let rim = corners[at(high, k) as usize];
            corners.push(Corner { uv: [0; 2], normal: octa([0.0, 1.0, 0.0]), kind: 6, colour: [9; 4], ..rim });
        }
        all.extend((1..round - 1).map(|k| [first, first + k + 1, first + k]));
        (corners, all)
    }

    #[test]
    fn the_page_reads_back_what_was_written() {
        let (corners, all) = tube(12, 9);
        // The second list begins after the first, and looks into the same corners.
        let lists = [all.clone(), all[30..90].to_vec()];
        let raw = pack(&corners, &lists, &[]);
        let body = Body::shape(&raw, 2).unwrap();
        for (list, was) in body.lists.iter().zip(&lists) {
            let own = &body.indexes[list.first as usize..][..list.many as usize];
            let read = Corner::all(&body.corners);
            let key = |t: [Corner; 3]| {
                let least = (0..3).min_by_key(|&k| (t[k].at, t[k].uv)).unwrap();
                format!("{:?}", [t[least], t[(least + 1) % 3], t[(least + 2) % 3]])
            };
            let mut is: Vec<_> = own.as_chunks::<3>().0.iter().map(|t| key(t.map(|i| read[(u32::from(i) + list.base) as usize]))).collect();
            let mut should: Vec<_> = was.iter().map(|t| key(t.map(|i| corners[i as usize]))).collect();
            is.sort();
            should.sort();
            assert_eq!(is, should);
        }
    }
    #[test]
    fn a_bone_is_the_same_again() {
        let q = glam::Quat::from_euler(glam::EulerRot::XYZ, 0.4, -2.0, 1.1);
        for (q, size) in [(q, 1.0), (-q, 0.5), (glam::Quat::from_rotation_y(3.1), 1.0), (glam::Quat::IDENTITY, 0.0)] {
            let m = glam::Mat3::from_quat(q) * size;
            let rows: Vec<f32> = (0..3).flat_map(|i| m.row(i).extend(i as f32).to_array()).collect();
            let b = bone(&rows);
            let is = glam::DQuat::from_xyzw(b[0], b[1], b[2], b[3]);
            assert!((is.length_squared() - f64::from(size)).abs() < 1e-5);
            assert!(size == 0.0 || is.normalize().dot(q.as_dquat()).abs() > 0.999_999);
            assert_eq!(b[4..], [0.0, 1.0, 2.0]);
        }
    }
}
#[cfg(test)]
pub(crate) use tests::tube;
