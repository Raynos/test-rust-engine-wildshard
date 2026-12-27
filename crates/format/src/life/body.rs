//! Unpacks bodies and movements as `packages/sdk/src/life-pack.ts` packed them: each number was guessed from what is
//! known by then, and the file says only how far off that was. Whoever changes one changes both.

use super::MOST_BONES;
use crate::read::{Error, Result};

/// Bytes of a corner.
pub const CORNER: usize = 32;
/// Triangles of a level: the corner that they count from, the first index and how many indexes.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct List {
    pub base: u32,
    pub first: u32,
    pub many: u32,
}

/// Metres of one step of a place.
const STEP: f32 = 1.0 / 4096.0;
/// Places of a file lie in a box of this size, from its lowest corner.
pub const BOX: f32 = 65535.0 * STEP;
const SHIFT: f32 = 1.0 / 4096.0;
const TURN: f32 = 1.0 / 8192.0;
const UV: f32 = 1.0 / 4096.0;
/// So many triangles back, one that shares an edge is looked for.
const BACK: usize = 12;
/// More than any zone has, and little enough for a phone.
const MOST: usize = 1 << 25;

/// Bodies and movements.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Body {
    /// The lowest corner of the box that all corners lie in: it is `BOX` wide.
    pub low: [f32; 3],
    /// So many bones each moment has room for: as many as the largest skeleton.
    pub bones: u32,
    /// `CORNER` bytes each.
    pub corners: Vec<u8>,
    /// Three for a triangle, counted from its list's `base`.
    pub indexes: Vec<u16>,
    /// Three rows of four for each bone, moment after moment. Bones that a skeleton hasn't got are zeros.
    pub moments: Vec<f32>,
    /// Instead of those in the file for phones: three words for each bone that there is, as [`few`] writes them.
    pub turns: Vec<u32>,
    pub lists: Vec<List>,
}

/// Numbers of either sign, a plane for each of their bytes.
struct Plane<'a> {
    bytes: &'a [u8],
    many: usize,
    wide: usize,
    at: usize,
}
impl<'a> Plane<'a> {
    // Each plane is 1, 2 or 4 bytes wide. Inlined, the optimizer looks at all ways in which 19 of them can be, and doesn't
    // come to an end.
    #[inline(never)]
    fn cut(from: &mut &'a [u8]) -> Result<Self> {
        let (head, rest) = from.split_at_checked(8).ok_or(Error::Short("bodies"))?;
        let word = |k: usize| u32::from_le_bytes(std::array::from_fn(|i| head[k + i])) as usize;
        let (many, wide) = (word(0), word(4));
        if many > MOST || !matches!(wide, 1 | 2 | 4) {
            return Err(Error::Bad("a plane"));
        }
        let (bytes, rest) = rest.split_at_checked(many * wide).ok_or(Error::Short("bodies"))?;
        *from = rest;
        Ok(Self {
            bytes,
            many,
            wide,
            at: 0,
        })
    }
    fn next(&mut self) -> Result<i32> {
        if self.at >= self.many {
            return Err(Error::Bad("a plane ends early"));
        }
        let byte = |k: usize| u32::from(self.bytes[k * self.many + self.at]);
        let v = match self.wide {
            1 => byte(0),
            2 => byte(0) | byte(1) << 8,
            _ => byte(0) | byte(1) << 8 | byte(2) << 16 | byte(3) << 24,
        };
        self.at += 1;
        Ok((v >> 1) as i32 ^ -((v & 1) as i32))
    }
    fn count(&mut self) -> Result<usize> {
        let n = usize::try_from(self.next()?).ok().filter(|&n| n <= MOST);
        n.ok_or(Error::Bad("a count"))
    }
}

/// What a corner is like, but for its place.
#[derive(Clone, Copy, Default)]
struct Like {
    place: u32,
    uv: [i32; 2],
    colour: [i32; 4],
    stuff: [i32; 3],
    kind: i32,
}
#[derive(Clone, Copy, Default)]
struct Place {
    at: [i32; 3],
    bones: [i32; 4],
    weights: [i32; 4],
}

/// Normals on eight faces, in steps of 1/127.
fn octa(n: [f64; 3]) -> [i32; 2] {
    let l = match n.iter().map(|v| v.abs()).sum::<f64>() {
        0.0 => 1.0,
        l => l,
    };
    let (mut x, mut y) = (n[0] / l, n[1] / l);
    if n[2] < 0.0 {
        let sign = |v: f64| if v < 0.0 { -1.0 } else { 1.0 };
        (x, y) = ((1.0 - y.abs()) * sign(x), (1.0 - x.abs()) * sign(y));
    }
    // As the packer rounds: a half goes up.
    [x, y].map(|v| (v * 127.0 + 0.5).floor() as i32)
}

/// The nearest short float. Nothing here is larger than one can be.
fn half(v: f32) -> u16 {
    let b = v.to_bits();
    let (sign, exp, man) = (
        (b >> 16) & 0x8000,
        ((b >> 23) & 255) as i32 - 112,
        b & 0x7f_ffff,
    );
    (match exp {
        ..-10 => sign,
        -10..=0 => sign | ((((man | 0x80_0000) >> (1 - exp)) + 0x1000) >> 13),
        1..31 => sign | (((exp as u32) << 10) + ((man + 0x1000) >> 13)).min(0x7bff),
        _ => sign | 0x7bff,
    }) as u16
}

fn byte(v: i32) -> Result<u8> {
    u8::try_from(v).map_err(|_| Error::Bad("a corner"))
}

/// A turn's part of 1, and how many steps of its size are 1: see [`few`].
const PART: f64 = 2047.0 * std::f64::consts::SQRT_2;
const SIZE: f64 = 256.0;
/// A bone's seven numbers in three words, for phones. The largest of a turn's four isn't written, as all four together have
/// the length 1: two bits say which it is, and the others have twelve each. Then ten for the size, and a short number for
/// each way that it is shifted, in steps of `coarse` as wide as those of the file. bodies_few.wgsl reads it.
pub fn few(n: &[i32], coarse: u32) -> [u32; 3] {
    let q: [f64; 4] = std::array::from_fn(|k| f64::from(n[k]) * f64::from(TURN));
    let size = q.iter().map(|v| v * v).sum::<f64>();
    let most = (0..4).fold(0, |m, k| if q[k].abs() > q[m].abs() { k } else { m });
    let one = q[most].signum() / size.sqrt().max(1e-9);
    let mut parts = (0..4).filter(|&k| k != most).map(|k| (q[k] * one * PART).round().clamp(-2047.0, 2047.0) as i32 + 2047);
    let [a, b, c] = std::array::from_fn(|_| parts.next().unwrap_or(2047) as u32);
    let size = (size * SIZE).round().min(1023.0) as u32;
    let half = i32::try_from(coarse / 2).unwrap_or(0);
    let [x, y, z] = std::array::from_fn(|k| {
        let v = (n[4 + k] + half).div_euclid(coarse.max(1) as i32);
        u32::from(v.clamp(-32768, 32767) as i16 as u16)
    });
    [most as u32 | a << 2 | b << 14 | size << 26, c | size >> 6 << 12 | x << 16, y | z << 16]
}

/// Three rows of four from a turn with its size and a shift.
fn unturned(n: &[i32]) -> [f32; 12] {
    let [x, y, z, w] = std::array::from_fn(|k| n[k] as f32 * TURN);
    let [a, b, c] = std::array::from_fn(|k| n[4 + k] as f32 * SHIFT);
    let (xx, yy, zz, ww) = (x * x, y * y, z * z, w * w);
    [
        ww + xx - yy - zz,
        2.0 * (x * y - w * z),
        2.0 * (x * z + w * y),
        a,
        2.0 * (x * y + w * z),
        ww - xx + yy - zz,
        2.0 * (y * z - w * x),
        b,
        2.0 * (x * z - w * y),
        2.0 * (y * z + w * x),
        ww - xx - yy + zz,
        c,
    ]
}

/// Where a triangle's third corner should be: as far over its edge as that of a triangle shortly before, on the edge's
/// other side. `last` has those, up to the `n`th.
#[inline(never)]
fn beyond(places: &[Place], last: &[[u32; 3]; BACK], n: usize, edge: [u32; 2]) -> Result<[i32; 3]> {
    let at = |p: u32| places[p as usize].at;
    let [a, b] = edge;
    let (pa, pb) = (at(a), at(b));
    for i in 1..=BACK.min(n) {
        let l = last[(n - i) % BACK];
        if l.contains(&a) && l.contains(&b) {
            let across = l.into_iter().find(|&o| o != a && o != b);
            let d = at(across.ok_or(Error::Bad("a triangle"))?);
            return Ok(std::array::from_fn(|i| pa[i] + pb[i] - d[i]));
        }
    }
    Ok(std::array::from_fn(|i| (pa[i] + pb[i]) >> 1))
}

impl Body {
    /// `moves`: how many moments each movement has, and how many bones. `coarse`: they become [`Body::turns`], see [`few`].
    pub fn unpack(raw: &[u8], moves: &[(u32, u32)], coarse: Option<u32>) -> Result<Self> {
        let (head, planes) = raw.split_at_checked(12).ok_or(Error::Short("bodies"))?;
        let low = std::array::from_fn(|k| {
            f32::from_le_bytes(std::array::from_fn(|i| head[k * 4 + i]))
        });
        if !low.iter().all(|v: &f32| v.is_finite()) {
            return Err(Error::Bad("where bodies lie"));
        }
        let most = moves.iter().map(|m| m.1).max().unwrap_or(1);
        if !(1..=MOST_BONES).contains(&most) {
            return Err(Error::Bad("a skeleton"));
        }
        Ok(Self { low, bones: most, ..unpack(planes, most as usize, moves, coarse)? })
    }
    /// One shape alone, of the file for phones: its places lie in the box of all others.
    pub fn shape(raw: &[u8], bones: u32) -> Result<Self> {
        unpack(raw, bones as usize, &[], None)
    }
}

fn unpack(mut raw: &[u8], bones: usize, moves: &[(u32, u32)], coarse: Option<u32>) -> Result<Body> {
    let from = &mut raw;
    let mut next = || Plane::cut(from);
    let (mut counts, mut corner, mut place) = (next()?, next()?, next()?);
    let mut axes = [next()?, next()?, next()?];
    let (mut bone, mut weight, mut uvs, mut normal) = (next()?, next()?, next()?, next()?);
    let mut colours = [next()?, next()?, next()?, next()?];
    let (mut stuff, mut kind, mut runs) = (next()?, next()?, next()?);
    let (mut turn, mut shift) = (next()?, next()?);
    let [triangles, corners, seats, lists, moments] = [
        counts.count()?,
        counts.count()?,
        counts.count()?,
        counts.count()?,
        counts.count()?,
    ];
    if moves.iter().map(|m| m.0 as usize).sum::<usize>() != moments {
        return Err(Error::Bad("its moments"));
    }

    // Triangles, and with each corner that is new what it is like.
    let mut all: Vec<[u32; 3]> = Vec::with_capacity(triangles.min(MOST / 12));
    let mut likes: Vec<Like> = Vec::with_capacity(corners.min(MOST / 32));
    let mut places: Vec<Place> = Vec::with_capacity(seats.min(MOST / 44));
    let mut last = [[u32::MAX; 3]; BACK];
    for n in 0..triangles {
        let mut t = [0u32; 3];
        for k in 0..3 {
            let back = corner.count()?;
            if back > 0 {
                let own = likes.len().checked_sub(back);
                t[k] = own.ok_or(Error::Bad("a triangle's corner"))? as u32;
                continue;
            }
            t[k] = likes.len() as u32;
            let near = match k {
                0 => likes.last(),
                _ => likes.get(t[k - 1] as usize),
            };
            let near = near.copied();
            let mut new = near.unwrap_or_default();
            let back = place.count()?;
            if back > 0 {
                let own = places.len().checked_sub(back);
                new.place = own.ok_or(Error::Bad("a corner's place"))? as u32;
            } else {
                new.place = places.len() as u32;
                let mut own = near.map(|n| places[n.place as usize]).unwrap_or_default();
                if k == 2 {
                    let [a, b] = [t[0], t[1]].map(|c| likes[c as usize].place);
                    own.at = beyond(&places, &last, n, [a, b])?;
                }
                for (v, off) in own.at.iter_mut().zip(&mut axes) {
                    *v += off.next()?;
                    if !(0..=65535).contains(v) {
                        return Err(Error::Bad("a place"));
                    }
                }
                own.bones[0] += bone.next()?;
                for i in 1..4 {
                    own.weights[i] += weight.next()?;
                    own.bones[i] += bone.next()?;
                }
                own.weights[0] = 255 - own.weights[1..].iter().sum::<i32>();
                if own.bones.iter().any(|b| !(0..bones as i32).contains(b)) {
                    return Err(Error::Bad("a corner's bone"));
                }
                places.push(own);
            }
            match kind.next()? {
                0 if near.is_some() => {}
                own => new.kind = own - 1,
            }
            // Whatever has a place in the picture.
            if new.kind & 1 != 0 {
                for v in &mut new.uv {
                    *v = v.wrapping_add(uvs.next()?);
                }
            } else {
                new.uv = [0; 2];
            }
            for (v, off) in new.colour.iter_mut().zip(&mut colours) {
                *v = v.wrapping_add(off.next()?);
            }
            for v in &mut new.stuff {
                *v = v.wrapping_add(stuff.next()?);
            }
            likes.push(new);
        }
        last[n % BACK] = t.map(|c| likes[c as usize].place);
        all.push(t);
    }
    if likes.len() != corners || places.len() != seats {
        return Err(Error::Bad("its corners"));
    }

    // Normals are guessed as the mean of the faces round a corner.
    let mut sums = vec![[0f64; 3]; corners];
    for t in &all {
        let [a, b, d] = t.map(|c| places[likes[c as usize].place as usize].at);
        let u: [f64; 3] = std::array::from_fn(|i| f64::from(b[i] - a[i]));
        let w: [f64; 3] = std::array::from_fn(|i| f64::from(d[i] - a[i]));
        let n = [
            u[1] * w[2] - u[2] * w[1],
            u[2] * w[0] - u[0] * w[2],
            u[0] * w[1] - u[1] * w[0],
        ];
        for &c in t {
            (0..3).for_each(|i| sums[c as usize][i] += n[i]);
        }
    }
    let mut body = Body {
        corners: Vec::with_capacity(corners * CORNER),
        ..Body::default()
    };
    for (like, sum) in likes.iter().zip(&sums) {
        let own = &places[like.place as usize];
        let out = &mut body.corners;
        let mut short = |v: u16| out.extend(v.to_le_bytes());
        own.at.iter().for_each(|&v| short(v as u16));
        short(u16::try_from(like.kind).map_err(|_| Error::Bad("a corner's kind"))?);
        for guess in octa(*sum) {
            let v = (guess + normal.next()? + 128).rem_euclid(256) - 128;
            short((v.clamp(-127, 127) * 258) as i16 as u16);
        }
        like.uv.iter().for_each(|&v| short(half(v as f32 * UV)));
        for v in own.bones.iter().chain(&own.weights).chain(&like.colour) {
            out.push(byte(*v)?);
        }
        for v in like.stuff {
            out.push(byte(v)?);
        }
        out.push(0);
    }

    // Lists of triangles, from runs of them.
    for _ in 0..lists {
        let first = body.indexes.len();
        let mut own: Vec<u32> = Vec::new();
        let mut end = 0i64;
        for _ in 0..runs.count()? {
            let from = end + i64::from(runs.next()?);
            end = from + runs.count()? as i64;
            let part = usize::try_from(from)
                .ok()
                .and_then(|from| all.get(from..end as usize));
            own.extend(part.ok_or(Error::Bad("a list"))?.as_flattened());
        }
        if first + own.len() > MOST {
            return Err(Error::Bad("its lists"));
        }
        let base = own.iter().copied().min().unwrap_or(0);
        for v in &own {
            let v = u16::try_from(v - base).map_err(|_| Error::Bad("a list is too wide"))?;
            body.indexes.push(v);
        }
        body.lists.push(List {
            base,
            first: first as u32,
            many: own.len() as u32,
        });
    }

    // Movements: each moment goes on as the two before it did.
    match coarse {
        None => body.moments.reserve((moments * bones * 12).min(MOST)),
        Some(_) => body.turns.reserve((moments * bones * 3).min(MOST)),
    }
    for &(many, own) in moves {
        let own = own as usize;
        let mut were = [vec![0i32; own * 7], vec![0i32; own * 7]];
        for n in 0..many {
            let [one, two] = &mut were;
            for (i, (w, v)) in one.iter().zip(two.iter_mut()).enumerate() {
                let off = if i % 7 < 4 { &mut turn } else { &mut shift }.next()?;
                let guess = match n {
                    0 => 0,
                    1 => *w,
                    _ => w.wrapping_mul(2).wrapping_sub(*v),
                };
                *v = guess.wrapping_add(off);
            }
            were.swap(0, 1);
            if let Some(coarse) = coarse {
                body.turns.extend(were[0].as_chunks::<7>().0.iter().flat_map(|b| few(b, coarse)));
                continue;
            }
            for b in were[0].as_chunks::<7>().0 {
                body.moments.extend(unturned(b));
            }
            body.moments.resize(body.moments.len() + (bones - own) * 12, 0.0);
        }
    }
    Ok(body)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plane_gives_back_numbers_of_either_sign() {
        let raw = [3, 0, 0, 0, 2, 0, 0, 0, 0, 1, 2, 0, 0, 1];
        let mut p = Plane::cut(&mut &raw[..]).unwrap();
        assert_eq!([0; 3].map(|_| p.next().unwrap()), [0, -1, 129]);
        assert!(p.next().is_err());
        assert!(Plane::cut(&mut &raw[..9]).is_err());
    }
    #[test]
    fn a_turn_of_nothing_changes_nothing() {
        let still = unturned(&[0, 0, 0, 8192, 0, 4096, 0]);
        assert_eq!(still, [1., 0., 0., 0., 0., 1., 0., 1., 0., 0., 1., 0.]);
    }
    /// As bodies_few.wgsl reads it.
    #[test]
    fn three_words_are_the_same_bone() {
        let read = |[a, b, c]: [u32; 3]| {
            let v = [a >> 2 & 4095, a >> 14 & 4095, b & 4095].map(|v| (v as f32 - 2047.0) / PART as f32);
            let w = (1.0 - v.iter().map(|v| v * v).sum::<f32>()).max(0.0).sqrt();
            let q = match a & 3 {
                0 => [w, v[0], v[1], v[2]],
                1 => [v[0], w, v[1], v[2]],
                2 => [v[0], v[1], w, v[2]],
                _ => [v[0], v[1], v[2], w],
            };
            let size = (a >> 26 | (b >> 12 & 15) << 6) as f32 / SIZE as f32;
            (q, size, [b >> 16, c & 0xffff, c >> 16].map(|v| f32::from(v as u16 as i16)))
        };
        let rows = |q: [f32; 4], size: f32| {
            let n: Vec<i32> = q.iter().map(|v| (v * size.sqrt() / TURN).round() as i32).chain([0; 3]).collect();
            unturned(&n)
        };
        for i in 0..400i32 {
            let at = |k: i32| ((i * 37 + k * 101) % 199 - 99) as f32 + 0.5;
            let (q, size) = ([at(0), at(1), at(2), at(3)], 0.25 + (i % 9) as f32 * 0.25);
            let long = q.iter().map(|v| v * v).sum::<f32>().sqrt();
            let n: Vec<i32> = q.iter().map(|v| (v / long * size.sqrt() / TURN).round() as i32).chain([-32768, 7 * i, 32767]).collect();
            let (is, was, shift) = read(few(&n, 1));
            assert!(rows(is, was).iter().zip(unturned(&n)).enumerate().all(|(k, (a, b))| k % 4 == 3 || (a - b).abs() < 0.006), "{n:?}");
            assert_eq!(shift, [-32768.0, (7 * i) as f32, 32767.0]);
        }
        // Whatever stands still does so to the last bit.
        assert_eq!(read(few(&[0, 0, 0, 8192, 4, -4, 9], 4)), ([0., 0., 0., 1.], 1.0, [1., -1., 2.]));
        assert_eq!(read(few(&[0; 7], 1)).1, 0.0);
    }
    #[test]
    fn halves() {
        assert_eq!([0.0, 1.0, -2.0, 0.5].map(half), [0, 0x3c00, 0xc000, 0x3800]);
        assert_eq!(half(1e9), 0x7bff);
    }
    #[test]
    fn nonsense_is_refused() {
        assert_eq!(unpack(&[], 4, &[], None), Err(Error::Short("bodies")));
        assert!(unpack(&[255; 400], 4, &[], None).is_err());
    }
}
