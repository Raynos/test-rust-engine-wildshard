//! Unpacks bodies and movements as `packages/sdk/src/life-pack.ts` packed them: each number was guessed from what is
//! known by then, and the file says only how far off that was. Whoever changes one changes both.

use super::MOST_BONES;
use crate::read::{Error, Result};
use std::ops::Range;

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
#[derive(Clone)]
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

/// What the guesses need of a corner beside its own bytes. There are up to half a million of them, in a memory that never
/// gets smaller again: each byte more here is half a megabyte of the page.
#[derive(Clone, Copy, Default)]
struct Like {
    place: u32,
    /// Finer than the corner has it.
    uv: [i32; 2],
}
/// Where a corner is, in steps.
fn place_of(corner: &[u8; CORNER]) -> [i32; 3] {
    std::array::from_fn(|i| i32::from(u16::from_le_bytes([corner[i * 2], corner[i * 2 + 1]])))
}
/// Its bytes with a place, bones and weights, and with the rest.
const AT: Range<usize> = 0..6;
const KIND: Range<usize> = 6..8;
const NORMAL: Range<usize> = 8..12;
const UVS: Range<usize> = 12..16;
const BONES: Range<usize> = 16..20;
const WEIGHTS: Range<usize> = 20..24;
const COLOUR: Range<usize> = 24..28;
const STUFF: Range<usize> = 28..31;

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
fn put(to: &mut [u8], v: &[i32; 4]) -> Result<()> {
    to.iter_mut().zip(v).try_for_each(|(to, &v)| byte(v).map(|v| *to = v))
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

/// A bone's seven numbers in four words, for computers: sixteen bits for each of a turn's four, and 21 for each way that it is
/// shifted. Nothing is lost up to 256 m. `tight_bone` in bodies_tight.wgsl reads it.
pub fn tight(n: &[i32]) -> [u32; 4] {
    let q: [u32; 4] = std::array::from_fn(|k| u32::from(n[k].clamp(-32768, 32767) as i16 as u16));
    let [x, y, z] = std::array::from_fn(|k| n[4 + k].clamp(-0x10_0000, 0xf_ffff) as u32 & 0x1f_ffff);
    [q[0] | q[1] << 16, q[2] | q[3] << 16, x | y << 21, y >> 11 | z << 10]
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
fn beyond(at: impl Fn(u32) -> [i32; 3], last: &[[u32; 3]; BACK], n: usize, edge: [u32; 2]) -> Result<[i32; 3]> {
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
        let (mut body, lie) = Self::still(raw, moves)?;
        Moves::new(raw, lie, moves, body.bones as usize, coarse)?.all(&mut body);
        Ok(body)
    }
    /// The same without the movements: they come one by one, from what is kept of `raw`.
    pub fn open(mut raw: Vec<u8>, moves: &[(u32, u32)], coarse: Option<u32>) -> Result<(Self, Moves<Vec<u8>>)> {
        let (body, lie) = Self::still(&raw, moves)?;
        let from = lie[0].from.min(lie[1].from);
        raw.drain(..from);
        raw.shrink_to_fit();
        let moves = Moves::new(raw, lie.map(|l| Lies { from: l.from - from, ..l }), moves, body.bones as usize, coarse)?;
        Ok((body, moves))
    }
    /// All but the movements, and where those lie.
    fn still(raw: &[u8], moves: &[(u32, u32)]) -> Result<(Self, [Lies; 2])> {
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
        let (body, lie) = unpack(planes, most as usize, moves)?;
        let lies = |p: Plane<'_>| Lies { from: p.bytes.as_ptr() as usize - raw.as_ptr() as usize, many: p.many, wide: p.wide, at: p.at };
        Ok((Self { low, bones: most, ..body }, lie.map(lies)))
    }
    /// One shape alone, of the file for phones: its places lie in the box of all others.
    pub fn shape(raw: &[u8], bones: u32) -> Result<Self> {
        Ok(unpack(raw, bones as usize, &[])?.0)
    }
}

fn unpack<'a>(mut raw: &'a [u8], bones: usize, moves: &[(u32, u32)]) -> Result<(Body, [Plane<'a>; 2])> {
    let from = &mut raw;
    let mut next = || Plane::cut(from);
    let (mut counts, mut corner, mut place) = (next()?, next()?, next()?);
    let mut axes = [next()?, next()?, next()?];
    let (mut bone, mut weight, mut uvs, mut normal) = (next()?, next()?, next()?, next()?);
    let mut colours = [next()?, next()?, next()?, next()?];
    let (mut stuff, mut kind, mut runs) = (next()?, next()?, next()?);
    let (turn, shift) = (next()?, next()?);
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

    // Triangles, and each corner that is new, but for its normal. Of each place the first corner that has it.
    let mut all: Vec<[u32; 3]> = Vec::with_capacity(triangles.min(MOST / 12));
    let mut out: Vec<[u8; CORNER]> = Vec::with_capacity(corners.min(MOST / CORNER));
    let mut likes: Vec<Like> = Vec::with_capacity(corners.min(MOST / CORNER));
    let mut places: Vec<u32> = Vec::with_capacity(seats.min(MOST / CORNER));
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
                0 => likes.len().checked_sub(1),
                _ => Some(t[k - 1] as usize),
            };
            let mut new = near.map(|c| likes[c]).unwrap_or_default();
            let mut own = near.map_or([0; CORNER], |c| out[c]);
            let back = place.count()?;
            if back > 0 {
                let there = places.len().checked_sub(back).ok_or(Error::Bad("a corner's place"))?;
                let first = &out[places[there] as usize];
                for part in [AT, BONES, WEIGHTS] {
                    own[part.clone()].copy_from_slice(&first[part]);
                }
                new.place = there as u32;
            } else {
                new.place = places.len() as u32;
                let mut at = place_of(&own);
                if k == 2 {
                    let [a, b] = [t[0], t[1]].map(|c| likes[c as usize].place);
                    at = beyond(|p| place_of(&out[places[p as usize] as usize]), &last, n, [a, b])?;
                }
                for ((v, off), to) in at.iter_mut().zip(&mut axes).zip(own[AT].as_chunks_mut::<2>().0) {
                    *v += off.next()?;
                    *to = u16::try_from(*v).map_err(|_| Error::Bad("a place"))?.to_le_bytes();
                }
                let [mut of, mut weighs] = [BONES, WEIGHTS].map(|part| -> [i32; 4] { std::array::from_fn(|i| i32::from(own[part.start + i])) });
                of[0] += bone.next()?;
                for i in 1..4 {
                    weighs[i] += weight.next()?;
                    of[i] += bone.next()?;
                }
                weighs[0] = 255 - weighs[1..].iter().sum::<i32>();
                if of.iter().any(|b| !(0..bones as i32).contains(b)) {
                    return Err(Error::Bad("a corner's bone"));
                }
                put(&mut own[BONES], &of)?;
                put(&mut own[WEIGHTS], &weighs)?;
                places.push(out.len() as u32);
            }
            match kind.next()? {
                0 if near.is_some() => {}
                is => {
                    let is = u16::try_from(is - 1).map_err(|_| Error::Bad("a corner's kind"))?;
                    own[KIND].copy_from_slice(&is.to_le_bytes());
                }
            }
            // Whatever has a place in the picture.
            if own[KIND.start] & 1 != 0 {
                for v in &mut new.uv {
                    *v = v.wrapping_add(uvs.next()?);
                }
            } else {
                new.uv = [0; 2];
            }
            for (v, to) in new.uv.iter().zip(own[UVS].as_chunks_mut::<2>().0) {
                *to = half(*v as f32 * UV).to_le_bytes();
            }
            for (v, off) in own[COLOUR].iter_mut().zip(&mut colours) {
                *v = byte(i32::from(*v).wrapping_add(off.next()?))?;
            }
            for v in &mut own[STUFF] {
                *v = byte(i32::from(*v).wrapping_add(stuff.next()?))?;
            }
            likes.push(new);
            out.push(own);
        }
        last[n % BACK] = t.map(|c| likes[c as usize].place);
        all.push(t);
    }
    if out.len() != corners || places.len() != seats {
        return Err(Error::Bad("its corners"));
    }
    drop((likes, places));

    // Normals are guessed as the mean of the faces round a corner.
    let mut sums = vec![[0f64; 3]; corners];
    for t in &all {
        let [a, b, d] = t.map(|c| place_of(&out[c as usize]));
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
    for (own, sum) in out.iter_mut().zip(&sums) {
        for (guess, to) in octa(*sum).into_iter().zip(own[NORMAL].as_chunks_mut::<2>().0) {
            let v = (guess + normal.next()? + 128).rem_euclid(256) - 128;
            *to = ((v.clamp(-127, 127) * 258) as i16).to_le_bytes();
        }
    }
    drop(sums);
    let mut body = Body { corners: out.into_flattened(), ..Body::default() };

    // Lists of triangles, from runs of them. Counted first: a list that grows is there twice while it does.
    let (mut ahead, mut many) = (runs.clone(), 0);
    for _ in 0..lists {
        for _ in 0..ahead.count()? {
            ahead.next()?;
            many = (many + ahead.count()? * 3).min(MOST);
        }
    }
    body.indexes.reserve_exact(many);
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
    drop(all);

    Ok((body, [turn, shift]))
}

/// Movements, still packed. Unpacked they are tens of megabytes, and nobody but the card wants them: so they come out one
/// moment at a time.
#[derive(Debug)]
pub struct Moves<B> {
    raw: B,
    /// Where turns and shifts lie in there, and how far they are read.
    planes: [Lies; 2],
    moves: Vec<(u32, u32)>,
    bones: usize,
    coarse: Option<u32>,
    /// The next moment: of which movement, and which one there.
    next: (usize, u32),
    /// The two before it.
    were: [Vec<i32>; 2],
}
#[derive(Clone, Copy, Debug)]
struct Lies {
    from: usize,
    many: usize,
    wide: usize,
    at: usize,
}
impl Moves<Vec<u8>> {
    /// For the way to another worker, before the first moment has come out: the bytes, and where the planes lie in them.
    pub fn parted(&self) -> (&[u8], [u32; 8]) {
        let [a, b] = self.planes.map(|l| [l.from, l.many, l.wide, l.at].map(|n| n as u32));
        (&self.raw, [a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]])
    }
    /// What `parted` gave, put together there. `moves` as `Life::moments` has them.
    pub fn joined(raw: Vec<u8>, planes: [u32; 8], moves: &[(u32, u32)], bones: u32) -> Result<Self> {
        let lies = |k: usize| {
            let [from, many, wide, at] = std::array::from_fn(|i| planes[k * 4 + i] as usize);
            let end = many.checked_mul(wide).and_then(|n| n.checked_add(from));
            let fits = at <= many && end.is_some_and(|end| end <= raw.len());
            fits.then_some(Lies { from, many, wide, at }).ok_or(Error::Bad("where movements lie"))
        };
        let planes = [lies(0)?, lies(1)?];
        Self::new(raw, planes, moves, bones as usize, None)
    }
}
impl<B: AsRef<[u8]>> Moves<B> {
    /// `planes` with where in `raw` each begins.
    fn new(raw: B, planes: [Lies; 2], moves: &[(u32, u32)], bones: usize, coarse: Option<u32>) -> Result<Self> {
        let all = moves.iter().try_fold(0usize, |n, &(many, own)| n.checked_add((many as usize).checked_mul(own as usize)?));
        let has = |k: usize, each: usize| all.and_then(|n| n.checked_mul(each)).is_some_and(|n| n <= planes[k].many);
        // Nothing can go wrong after this.
        if !has(0, 4) || !has(1, 3) {
            return Err(Error::Bad("a plane ends early"));
        }
        Ok(Self { raw, planes, moves: moves.to_vec(), bones, coarse, next: (0, 0), were: [Vec::new(), Vec::new()] })
    }
    /// How many words come out in all.
    pub fn words(&self) -> usize {
        let of = |&(many, own): &(u32, u32)| match self.coarse {
            Some(_) => many as usize * own as usize * 3,
            None => many as usize * self.bones * 12,
        };
        self.moves.iter().map(of).sum()
    }
    /// The same with four words for each bone: what `tight_moment` hands over.
    pub fn tight_words(&self) -> usize {
        self.moves.iter().map(|&(many, _)| many as usize * self.bones * 4).sum()
    }
    /// Hands over the words of the next moment. False: there was none.
    pub fn moment(&mut self, mut put: impl FnMut(u32)) -> bool {
        let Some(own) = self.unpack() else { return false };
        for b in self.were[0].as_chunks::<7>().0 {
            match self.coarse {
                Some(coarse) => few(b, coarse).into_iter().for_each(&mut put),
                None => unturned(b).into_iter().for_each(|v| put(v.to_bits())),
            }
        }
        if self.coarse.is_none() {
            (own * 12..self.bones * 12).for_each(|_| put(0));
        }
        true
    }
    /// The same as a computer's card gets it: see [`tight`].
    pub fn tight_moment(&mut self, mut put: impl FnMut(u32)) -> bool {
        let Some(own) = self.unpack() else { return false };
        self.were[0].as_chunks::<7>().0.iter().flat_map(|b| tight(b)).for_each(&mut put);
        (own * 4..self.bones * 4).for_each(|_| put(0));
        true
    }
    /// The next moment comes into the first of `were`: each goes on as the two before it did. How many bones it has.
    fn unpack(&mut self) -> Option<usize> {
        let (many, own) = loop {
            match self.moves.get(self.next.0) {
                None => return None,
                Some(&(many, own)) if self.next.1 < many => break (many, own as usize),
                Some(_) => self.next = (self.next.0 + 1, 0),
            }
        };
        debug_assert!(self.next.1 < many);
        let n = self.next.1;
        self.next.1 += 1;
        if n == 0 {
            for w in &mut self.were {
                w.clear();
                w.resize(own * 7, 0);
            }
        }
        let raw = self.raw.as_ref();
        let [mut turn, mut shift] = self.planes.map(|l| Plane { bytes: &raw[l.from..][..l.many * l.wide], many: l.many, wide: l.wide, at: l.at });
        let [one, two] = &mut self.were;
        for (i, (w, v)) in one.iter().zip(two.iter_mut()).enumerate() {
            let off = if i % 7 < 4 { &mut turn } else { &mut shift }.next().unwrap_or(0);
            let guess = match n {
                0 => 0,
                1 => *w,
                _ => w.wrapping_mul(2).wrapping_sub(*v),
            };
            *v = guess.wrapping_add(off);
        }
        (self.planes[0].at, self.planes[1].at) = (turn.at, shift.at);
        self.were.swap(0, 1);
        Some(own)
    }
    /// All of them at once, for the tools.
    fn all(mut self, body: &mut Body) {
        match self.coarse {
            Some(_) => {
                body.turns.reserve_exact(self.words());
                while self.moment(|w| body.turns.push(w)) {}
            }
            None => {
                body.moments.reserve_exact(self.words());
                while self.moment(|w| body.moments.push(f32::from_bits(w))) {}
            }
        }
    }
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
    /// As bodies_tight.wgsl reads it.
    #[test]
    fn four_words_are_the_same_bone_to_the_last_bit() {
        let all = [0, 1, -1, 8192, -8193, 32767, -32768];
        let far = [0, 1, -1, 4096, -70_000, 0xf_ffff, -0x10_0000];
        for i in 0..all.len() {
            let n: [i32; 7] = std::array::from_fn(|k| if k < 4 { all[(i + k) % 7] } else { far[(i * 3 + k) % 7] });
            let [a, b, c, d] = tight(&n);
            let q = [a << 16, a, b << 16, b].map(|v| v as i32 >> 16);
            let s = [(c << 11) as i32 >> 11, ((c >> 21 | d << 11) << 11) as i32 >> 11, (d << 1) as i32 >> 11];
            assert_eq!([&q[..], &s[..]].concat(), n);
        }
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
        assert_eq!(unpack(&[], 4, &[]).err(), Some(Error::Short("bodies")));
        assert!(unpack(&[255; 400], 4, &[]).is_err());
    }
}
