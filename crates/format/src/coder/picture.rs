//! Texture tiles, with loss: 128 x 128 texels as cosines, and out of them the blocks for the card.
//!
//! A tile's channels are first turned onto axes on which they have little to do with each other, one of
//! 16 sets learnt from all zones. Each axis is cut into squares of 4, 8 or 16 texels, and each square into
//! cosines, rounded to whole steps. Most are 0. How large a number is follows well from those around it,
//! and that chooses the context it is written in.
//!
//! The writer knows exactly what readers will see, so it can choose the step by the error in the end.

use super::{BAD, Coder, Decoder, OF_PICTURES, Shares, Tables, first, unpack_shares};
use super::astc::{Maker, Texels};
use super::bc7;
use crate::read::Result;
use crate::zone::Blocks;
use std::sync::OnceLock;

/// Texels on a side.
pub const SIDE: usize = 128;
const AREA: usize = SIDE * SIDE;
/// Which context: how many numbers a square has, and its mean; then its numbers, of the first axis and of others.
const HEADS: usize = first(12);
const NUMBERS: usize = first(13);
/// How large a number should be, in so many levels.
pub const LEVELS: usize = 16;
/// Slow, middle and fast cosines.
const ZONES: usize = 3;
/// Numbers around one that say how large it will be.
pub const AROUND: usize = 8;
/// Weights of those for each size, first axis or not, and distance from the mean.
pub const RINGS: usize = 8;

/// The sides of squares, by `Picture::size`.
pub const SIZES: [usize; 3] = [4, 8, 16];

/// A tile as it is written.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Picture {
    pub size: u8,
    pub alpha: bool,
    /// Not 0: the fourth channel has edges, and as near as [`NEAR`] to 0 or 255 it is exactly that.
    pub edges: u8,
    /// The set of axes.
    pub axes: u8,
    /// One of 64 steps: see [`step`].
    pub step: u8,
    /// For each axis, square after square, each row by row: in whole steps.
    pub numbers: Vec<i16>,
}
impl Picture {
    pub fn channels(&self) -> usize {
        3 + self.alpha as usize
    }
}

/// How far apart the rounded numbers are: from 2 to 470, each about 9% more than the one before.
pub fn step(i: u8) -> f32 {
    const PART: [f32; 8] = [1.0, 1.09, 1.19, 1.3, 1.41, 1.54, 1.68, 1.83];
    PART[i as usize % 8] * (2u32 << (i / 8 % 8)) as f32
}

/// What was learnt from all zones, apart from the shares of tokens.
pub struct Learnt {
    /// 16 sets for three channels, then 16 for four. Each axis is a row.
    pub axes: [[[f32; 4]; 4]; 32],
    /// In 64ths: by size, first axis or another, ring, and place around.
    pub weights: [[[[u8; AROUND]; RINGS]; 2]; 3],
    /// How much nearer to 0 a number of 1, and a larger one, was on average, in 256ths of a step, by its level.
    pub nearer: [[u8; LEVELS]; 2],
}
/// The number in `packing` that stands for the guesses in here and for what was learnt. The file starts with it.
pub const VERSION: u8 = crate::zone::packing::PICTURE;
/// Then come [`Learnt`], and zstd of the shares of tokens for [`SETS`] sets.
pub const FILE: &[u8] = include_bytes!("picture.bin");
/// Start of the file's blake3. New ones need a new number once a file with these is online.
pub const HASH: &str = "b0129471e23fe36c031df754a1c28525";
pub const SETS: usize = 4;
pub const LEARNT_LEN: usize = 32 * 16 * 4 + 3 * 2 * RINGS * AROUND + 2 * LEVELS;

impl Learnt {
    pub fn parse(b: &[u8; LEARNT_LEN]) -> Self {
        let f = |i: usize| f32::from_le_bytes([b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]]);
        let w = 32 * 16 * 4;
        let n = w + 3 * 2 * RINGS * AROUND;
        Self {
            axes: std::array::from_fn(|s| {
                std::array::from_fn(|i| std::array::from_fn(|k| f(s * 16 + i * 4 + k)))
            }),
            weights: std::array::from_fn(|s| {
                std::array::from_fn(|c| {
                    std::array::from_fn(|r| {
                        std::array::from_fn(|i| b[w + ((s * 2 + c) * RINGS + r) * AROUND + i])
                    })
                })
            }),
            nearer: std::array::from_fn(|v| std::array::from_fn(|l| b[n + v * LEVELS + l])),
        }
    }
    pub fn write(&self) -> Vec<u8> {
        let mut out: Vec<u8> = self
            .axes
            .as_flattened()
            .as_flattened()
            .iter()
            .flat_map(|v| v.to_le_bytes())
            .collect();
        out.extend(self.weights.as_flattened().as_flattened().as_flattened());
        out.extend(self.nearer.as_flattened());
        out
    }
}

/// Everything about squares of one size.
pub struct Squares {
    pub side: usize,
    /// Where each number is in its square, slow ones first.
    pub scan: Vec<u8>,
    pub ring: Vec<u8>,
    zone: Vec<u8>,
    /// Places in the square before each one: left, above, both; two to the left, two above; the two diagonals.
    /// `side * side` where there is none.
    before: Vec<[u16; 7]>,
    cosines: Vec<f32>,
}
impl Squares {
    fn new(size: usize) -> Self {
        let n = SIZES[size];
        let mut scan: Vec<usize> = (0..n * n).collect();
        scan.sort_by_key(|k| {
            let (x, y) = (k % n, k / n);
            (x + y, if (x + y) % 2 == 0 { x } else { y })
        });
        let far = |k: usize| (k % n + k / n) * 8 / n;
        let before = |k: usize| {
            let (x, y) = ((k % n) as i32, (k / n) as i32);
            [
                (-1, 0),
                (0, -1),
                (-1, -1),
                (-2, 0),
                (0, -2),
                (1, -1),
                (-1, 1),
            ]
            .map(|(dx, dy)| {
                let (x, y) = (x + dx, y + dy);
                if x < 0 || y < 0 || x >= n as i32 || y >= n as i32 {
                    (n * n) as u16
                } else {
                    (y * n as i32 + x) as u16
                }
            })
        };
        Self {
            side: n,
            ring: (0..n * n)
                .map(|k| (far(k) as f32 * 0.6 + 0.4).min(7.0) as u8)
                .collect(),
            zone: (0..n * n)
                .map(|k| [0, 0, 1, 1, 1, 2, 2, 2][far(k).min(7)])
                .collect(),
            before: (0..n * n).map(before).collect(),
            scan: scan.into_iter().map(|k| k as u8).collect(),
            cosines: COSINES[..]
                .iter()
                .skip([0, 16, 80][size])
                .take(n * n)
                .copied()
                .collect(),
        }
    }
    pub fn of(size: u8) -> Option<&'static Self> {
        static ALL: OnceLock<[Squares; 3]> = OnceLock::new();
        ALL.get_or_init(|| [Self::new(0), Self::new(1), Self::new(2)])
            .get(size as usize)
    }
    /// Turns a square of texels into cosines.
    pub fn forward(&self, b: &mut [f32]) {
        let n = self.side;
        let mut half = [0f32; 256];
        for y in 0..n {
            for k in 0..n {
                half[y * n + k] = (0..n).map(|x| self.cosines[k * n + x] * b[y * n + x]).sum();
            }
        }
        for v in 0..n {
            for k in 0..n {
                b[v * n + k] = (0..n)
                    .map(|y| self.cosines[v * n + y] * half[y * n + k])
                    .sum();
            }
        }
    }
    /// And back. `most`: no number lies in a later row or column.
    #[inline(always)]
    fn back<const S: usize>(&self, b: &[f32], most: usize, to: &mut [f32], at: usize) {
        let cosines = &self.cosines.as_chunks::<S>().0[..S];
        let rows = &b.as_chunks::<S>().0[..S];
        let mut half = [[0f32; S]; S];
        for (row, cos) in rows.iter().zip(cosines).take(most + 1) {
            for (half, c) in half.iter_mut().zip(cos) {
                for k in 0..S {
                    half[k] += row[k] * c;
                }
            }
        }
        for (y, half) in half.iter().enumerate() {
            let mut line = [0f32; S];
            for (v, cos) in half.iter().zip(cosines).take(most + 1) {
                for k in 0..S {
                    line[k] += v * cos[k];
                }
            }
            to[at + y * SIDE..][..S].copy_from_slice(&line);
        }
    }
}

/// The level for a sum of weights and sizes: finer for small ones.
#[inline(always)]
fn level(sum: u32) -> usize {
    // 64 is one whole step. Two levels to each doubling, from an eighth of a step on.
    let v = sum + 4;
    let e = 31 - v.leading_zeros();
    ((e * 2 + (v >> (e - 1) & 1)) as usize - 4).min(LEVELS - 1)
}

/// Where the numbers come from: a tile that is known, or one that is still being rounded. A reader has none.
pub trait Source {
    const KNOWN: bool = true;
    fn head(&self) -> u32;
    /// The mean of square `at`, counted through all axes.
    fn mean(&mut self, at: usize, guess: i32) -> i32;
    /// The other numbers of a square, and where in the scan the last one is that isn't 0. `large` is that of
    /// [`Near::level`]; what is written there for this square is put in order again afterwards.
    fn square(&mut self, at: usize, near: &Near, large: &mut [u8]) -> (&[i16], usize);
}
impl Source for &Picture {
    fn head(&self) -> u32 {
        self.size as u32
            | (self.alpha as u32) << 2
            | (self.edges as u32 & 3) << 13
            | (self.axes as u32) << 3
            | (self.step as u32) << 7
    }
    fn mean(&mut self, at: usize, _: i32) -> i32 {
        self.numbers[at * SIZES[self.size as usize].pow(2)] as i32
    }
    fn square(&mut self, at: usize, near: &Near, _: &mut [u8]) -> (&[i16], usize) {
        let n = near.squares.side * near.squares.side;
        let list = &self.numbers[at * n..][..n];
        let last = near
            .squares
            .scan
            .iter()
            .rposition(|k| *k > 0 && list[*k as usize] != 0);
        (list, last.unwrap_or(0))
    }
}
/// A reader's.
struct Unknown;
impl Source for Unknown {
    const KNOWN: bool = false;
    fn head(&self) -> u32 {
        0
    }
    fn mean(&mut self, _: usize, _: i32) -> i32 {
        0
    }
    fn square(&mut self, _: usize, _: &Near, _: &mut [u8]) -> (&[i16], usize) {
        (&[], 0)
    }
}

/// What is known around a square.
pub struct Near<'a> {
    pub squares: &'static Squares,
    weights: &'a [[u8; AROUND]; RINGS],
    /// Where this square is in the list of sizes, and those to the left, above, and on the axis before.
    here: usize,
    left: usize,
    above: usize,
    last: usize,
    /// The contexts for how many numbers it has, for their sizes, and for the size of the last one.
    pub count: usize,
    sizes: usize,
}
impl Near<'_> {
    pub fn place(&self, k: usize) -> usize {
        self.here + k
    }
    /// The sizes around number `k`, each weight's own.
    #[inline(always)]
    pub fn around(&self, large: &[u8], k: usize) -> [u32; AROUND] {
        let b = &self.squares.before[k];
        let v = |i: usize| large[i] as u32;
        let h = |i: usize| v(self.here + b[i] as usize);
        [
            h(0),
            h(1),
            h(2),
            h(3) + h(4),
            h(5) + h(6),
            v(self.left + k),
            v(self.above + k),
            v(self.last + k),
        ]
    }
    #[inline(always)]
    pub fn level(&self, large: &[u8], k: usize) -> usize {
        let w = &self.weights[self.squares.ring[k] as usize & (RINGS - 1)];
        let v = self.around(large, k);
        level((0..AROUND).map(|i| v[i] * w[i] as u32).sum())
    }
    /// The context for the size of number `k`; of the last one, less 1.
    #[inline(always)]
    pub fn context(&self, k: usize, level: usize, last: bool) -> usize {
        let zone = self.squares.zone[k] as usize;
        self.sizes
            + if last {
                ZONES * LEVELS + zone
            } else {
                zone * LEVELS + level
            }
    }
}

/// Goes through a tile's numbers. Gives back the tile, and the level of each number.
pub fn picture<C: Coder, S: Source>(
    c: &mut C,
    mut s: S,
    learnt: &Learnt,
) -> Result<(Picture, Vec<u8>)> {
    let head = c.bits(s.head(), 15);
    let mut o = Picture {
        size: (head & 3) as u8,
        alpha: head & 4 != 0,
        edges: (head >> 13 & 3) as u8,
        axes: (head >> 3 & 15) as u8,
        step: (head >> 7 & 63) as u8,
        numbers: vec![],
    };
    let q = Squares::of(o.size).ok_or(BAD)?;
    let (n, m) = (q.side * q.side, SIDE / q.side);
    let axes = o.channels();
    o.numbers = vec![0; axes * AREA];
    // How large each number is, with a square of zeros at the end, and a zero after each square.
    let long = n + 1;
    let squares = m * m;
    let mut large = vec![0u8; (axes * squares + 1) * long];
    let nothing = axes * squares;
    let mut counts = vec![0u16; axes * squares + 1];
    let mut levels = vec![0u8; axes * AREA];
    for i in 0..squares {
        let (x, y) = (i % m, i / m);
        for axis in 0..axes {
            let at = axis * squares + i;
            let left = if x > 0 { at - 1 } else { nothing };
            let above = if y > 0 { at - m } else { nothing };
            let last = if axis > 0 { at - squares } else { nothing };
            let first_axis = (axis > 0) as usize;
            // The mean, from those of the squares before.
            let mean = |at: usize| o.numbers[at * n] as i32;
            let (guess, rough) = match (x > 0, y > 0) {
                (true, true) => {
                    let (l, a, d) = (mean(at - 1), mean(at - m), mean(at - m - 1));
                    let g = (3 * (l + a) - 2 * d + 2) >> 2;
                    (
                        g.clamp(l.min(a).min(d), l.max(a).max(d)),
                        (l - d).unsigned_abs().max((a - d).unsigned_abs()),
                    )
                }
                (true, false) => (mean(at - 1), 12),
                (false, true) => (mean(at - m), 12),
                _ => (0, 100),
            };
            let rough = (32 - rough.leading_zeros()).min(7) as usize;
            let value = if S::KNOWN {
                s.mean(at, guess) - guess
            } else {
                0
            };
            let off = c.signed(HEADS + first_axis * 8 + rough, value);
            o.numbers[at * n] = guess.wrapping_add(off).clamp(-32767, 32767) as i16;
            // How many of the others there are.
            let near = counts[left] as u32 + counts[above] as u32;
            let near = if axis > 0 {
                (near + 2 * counts[last] as u32) / 4
            } else {
                near / 2
            };
            let near = (32 - (near * 128 / n as u32).leading_zeros()).min(7) as usize;
            let near = Near {
                squares: q,
                weights: &learnt.weights[o.size as usize][first_axis],
                here: at * long,
                left: left * long,
                above: above * long,
                last: last * long,
                count: HEADS + 16 + (o.size as usize * 2 + first_axis) * 8 + near,
                sizes: NUMBERS + first_axis * (ZONES * LEVELS + ZONES),
            };
            let (list, count) = s.square(at, &near, &mut large);
            if S::KNOWN {
                large[at * long..][..n].fill(0);
            }
            let count = c.number(near.count, count as u32) as usize;
            if count >= n {
                return Err(BAD);
            }
            counts[at] = count as u16;
            for (j, k) in q.scan[..count + 1].iter().enumerate().skip(1) {
                let k = *k as usize;
                let l = near.level(&large, k);
                let value = if S::KNOWN { list[k] as i32 } else { 0 };
                // The last one isn't 0, which its context says.
                let one = (j == count) as u32;
                let size = c
                    .number(
                        near.context(k, l, j == count),
                        value.unsigned_abs().wrapping_sub(one),
                    )
                    .wrapping_add(one);
                if size == 0 {
                    continue;
                }
                let size = size.min(32767);
                let minus = c.bits((value < 0) as u32, 1) != 0;
                o.numbers[at * n + k] = if minus { -(size as i32) } else { size as i32 } as i16;
                large[at * long + k] = size.min(255) as u8;
                levels[at * n + k] = l as u8;
            }
        }
    }
    Ok((o, levels))
}

/// What a tile's numbers stand for: 4 channels one after the other, 0 to 255 or a little beyond.
pub fn texels(p: &Picture, levels: &[u8], learnt: &Learnt) -> Vec<[f32; AREA]> {
    let mut out = vec![[128f32; AREA]; 4];
    if !p.alpha {
        out[3] = [255.0; AREA];
    }
    let Some(q) = Squares::of(p.size) else {
        return out;
    };
    let (n, m) = (q.side * q.side, SIDE / q.side);
    let step = step(p.step);
    let axes = &learnt.axes[p.alpha as usize * 16 + p.axes as usize % 16];
    let mut plane = vec![0f32; AREA];
    for axis in 0..p.channels() {
        let list = &p.numbers[axis * AREA..][..AREA];
        let levels = &levels[axis * AREA..][..AREA];
        for i in 0..m * m {
            let mut square = [0f32; 256];
            let mut most = 0;
            for (k, (v, l)) in list[i * n..][..n]
                .iter()
                .zip(&levels[i * n..][..n])
                .enumerate()
            {
                if *v != 0 {
                    let nearer =
                        learnt.nearer[(v.unsigned_abs() > 1) as usize][*l as usize & (LEVELS - 1)];
                    let nearer = if k == 0 {
                        0.0
                    } else {
                        nearer as f32 * (1.0 / 256.0)
                    };
                    square[k] = (*v as f32 - if *v < 0 { -nearer } else { nearer }) * step;
                    most = most.max(k % q.side).max(k / q.side);
                }
            }
            let at = i / m * q.side * SIDE + i % m * q.side;
            match q.side {
                4 => q.back::<4>(&square, most, &mut plane, at),
                8 => q.back::<8>(&square, most, &mut plane, at),
                _ => q.back::<16>(&square, most, &mut plane, at),
            }
        }
        for (to, by) in out.iter_mut().zip(axes[axis]).take(p.channels()) {
            for (to, v) in to.iter_mut().zip(&plane) {
                *to += v * by;
            }
        }
    }
    out
}

/// As far as this from 0 or 255 an edge is meant, by `Picture::edges`. Cosines ripple beside one.
pub const NEAR: [f32; 4] = [0.0, 12.0, 28.0, 52.0];

/// The blocks for the card, 16 bytes for 4 x 4 texels.
/// `make` makes each: [`Maker::block`] or [`bc7::block`].
pub fn blocks(texels: &[[f32; AREA]], edges: u8, make: impl Fn(&Texels, bool) -> [u8; 16], to: &mut Vec<u8>) {
    to.clear();
    to.reserve(AREA);
    let four = SIDE / 4;
    for b in 0..four * four {
        let at = b / four * 4 * SIDE + b % four * 4;
        let mut block = [[[0f32; 4]; 4]; 4];
        for (to, from) in block.iter_mut().zip(texels) {
            for (y, to) in to.iter_mut().enumerate() {
                *to = from[at + y * SIDE..]
                    .first_chunk()
                    .map_or([0.0; 4], |row| row.map(|v| v.clamp(0.0, 255.0)));
            }
        }
        let near = NEAR[edges as usize & 3];
        if edges > 0 {
            for v in block[3].as_flattened_mut() {
                *v = if *v < near {
                    0.0
                } else if *v > 255.0 - near {
                    255.0
                } else {
                    *v
                };
            }
        }
        to.extend(make(&block, edges > 0));
    }
}

/// What a worker needs to open tiles.
pub struct Opener {
    learnt: Learnt,
    shares: Vec<Shares>,
    maker: Maker,
}
impl Opener {
    pub fn parse(file: &[u8]) -> Result<Self> {
        let (version, rest) = file.split_first_chunk::<4>().ok_or(BAD)?;
        let (learnt, shares) = rest.split_first_chunk::<LEARNT_LEN>().ok_or(BAD)?;
        if *version != [VERSION, 0, 0, 0] {
            return Err(BAD);
        }
        let shares = unpack_shares(shares, SETS * (first(OF_PICTURES.end) - first(OF_PICTURES.start)))?;
        Ok(Self {
            learnt: Learnt::parse(learnt),
            shares,
            maker: Maker::new(),
        })
    }
    pub fn shares(&self) -> &[Shares] {
        &self.shares
    }
    pub fn ours() -> &'static Self {
        static OURS: OnceLock<Opener> = OnceLock::new();
        OURS.get_or_init(|| Self::parse(FILE).expect("tested"))
    }
    pub fn learnt(&self) -> &Learnt {
        &self.learnt
    }
    pub fn maker(&self) -> &Maker {
        &self.maker
    }
    /// The numbers in a pack, and the level of each.
    pub fn read(&self, t: &Tables, pack: &[u8]) -> Result<(Picture, Vec<u8>)> {
        let mut d = Decoder::new(t, pack, OF_PICTURES)?;
        let all = picture(&mut d, Unknown, &self.learnt)?;
        d.end()?;
        Ok(all)
    }
    /// Reads a pack: a tile's 16,384 bytes.
    pub fn open(&self, t: &Tables, pack: &[u8], kind: Blocks, to: &mut Vec<u8>) -> Result<()> {
        let (p, levels) = self.read(t, pack)?;
        let texels = texels(&p, &levels, &self.learnt);
        match kind {
            Blocks::Astc => blocks(&texels, p.edges, |t, edges| self.maker.block(t, edges), to),
            Blocks::Bc7 => blocks(&texels, p.edges, bc7::block, to),
        }
        Ok(())
    }
}

/// Squares of 4, 8 and 16: each cosine is a row. Written out, since machines don't agree on the last bit of `cos`.
#[rustfmt::skip]
const COSINES: [f32; 336] = [
    0.50000, 0.50000, 0.50000, 0.50000, 0.6532815, 0.27059805, -0.27059805, -0.6532815, 0.50000, -0.50000,
    -0.50000, 0.50000, 0.27059805, -0.6532815, 0.6532815, -0.27059805, 0.35355338, 0.35355338, 0.35355338,
    0.35355338, 0.35355338, 0.35355338, 0.35355338, 0.35355338, 0.49039263, 0.4157348, 0.27778512,
    0.09754516, -0.09754516, -0.27778512, -0.4157348, -0.49039263, 0.46193975, 0.19134171, -0.19134171,
    -0.46193975, -0.46193975, -0.19134171, 0.19134171, 0.46193975, 0.4157348, -0.09754516, -0.49039263,
    -0.27778512, 0.27778512, 0.49039263, 0.09754516, -0.4157348, 0.35355338, -0.35355338, -0.35355338,
    0.35355338, 0.35355338, -0.35355338, -0.35355338, 0.35355338, 0.27778512, -0.49039263, 0.09754516,
    0.4157348, -0.4157348, -0.09754516, 0.49039263, -0.27778512, 0.19134171, -0.46193975, 0.46193975,
    -0.19134171, -0.19134171, 0.46193975, -0.46193975, 0.19134171, 0.09754516, -0.27778512, 0.4157348,
    -0.49039263, 0.49039263, -0.4157348, 0.27778512, -0.09754516, 0.25000, 0.25000, 0.25000, 0.25000,
    0.25000, 0.25000, 0.25000, 0.25000, 0.25000, 0.25000, 0.25000, 0.25000, 0.25000, 0.25000, 0.25000,
    0.25000, 0.35185093, 0.3383295, 0.31180626, 0.27330047, 0.22429189, 0.16666391, 0.10263113,
    0.034654293, -0.034654293, -0.10263113, -0.16666391, -0.22429189, -0.27330047, -0.31180626, -0.3383295,
    -0.35185093, 0.34675997, 0.2939689, 0.19642374, 0.068974845, -0.068974845, -0.19642374, -0.2939689,
    -0.34675997, -0.34675997, -0.2939689, -0.19642374, -0.068974845, 0.068974845, 0.19642374, 0.2939689,
    0.34675997, 0.3383295, 0.22429189, 0.034654293, -0.16666391, -0.31180626, -0.35185093, -0.27330047,
    -0.10263113, 0.10263113, 0.27330047, 0.35185093, 0.31180626, 0.16666391, -0.034654293, -0.22429189,
    -0.3383295, 0.32664075, 0.13529903, -0.13529903, -0.32664075, -0.32664075, -0.13529903, 0.13529903,
    0.32664075, 0.32664075, 0.13529903, -0.13529903, -0.32664075, -0.32664075, -0.13529903, 0.13529903,
    0.32664075, 0.31180626, 0.034654293, -0.27330047, -0.3383295, -0.10263113, 0.22429189, 0.35185093,
    0.16666391, -0.16666391, -0.35185093, -0.22429189, 0.10263113, 0.3383295, 0.27330047, -0.034654293,
    -0.31180626, 0.2939689, -0.068974845, -0.34675997, -0.19642374, 0.19642374, 0.34675997, 0.068974845,
    -0.2939689, -0.2939689, 0.068974845, 0.34675997, 0.19642374, -0.19642374, -0.34675997, -0.068974845,
    0.2939689, 0.27330047, -0.16666391, -0.3383295, 0.034654293, 0.35185093, 0.10263113, -0.31180626,
    -0.22429189, 0.22429189, 0.31180626, -0.10263113, -0.35185093, -0.034654293, 0.3383295, 0.16666391,
    -0.27330047, 0.25000, -0.25000, -0.25000, 0.25000, 0.25000, -0.25000, -0.25000, 0.25000, 0.25000,
    -0.25000, -0.25000, 0.25000, 0.25000, -0.25000, -0.25000, 0.25000, 0.22429189, -0.31180626,
    -0.10263113, 0.35185093, -0.034654293, -0.3383295, 0.16666391, 0.27330047, -0.27330047, -0.16666391,
    0.3383295, 0.034654293, -0.35185093, 0.10263113, 0.31180626, -0.22429189, 0.19642374, -0.34675997,
    0.068974845, 0.2939689, -0.2939689, -0.068974845, 0.34675997, -0.19642374, -0.19642374, 0.34675997,
    -0.068974845, -0.2939689, 0.2939689, 0.068974845, -0.34675997, 0.19642374, 0.16666391, -0.35185093,
    0.22429189, 0.10263113, -0.3383295, 0.27330047, 0.034654293, -0.31180626, 0.31180626, -0.034654293,
    -0.27330047, 0.3383295, -0.10263113, -0.22429189, 0.35185093, -0.16666391, 0.13529903, -0.32664075,
    0.32664075, -0.13529903, -0.13529903, 0.32664075, -0.32664075, 0.13529903, 0.13529903, -0.32664075,
    0.32664075, -0.13529903, -0.13529903, 0.32664075, -0.32664075, 0.13529903, 0.10263113, -0.27330047,
    0.35185093, -0.31180626, 0.16666391, 0.034654293, -0.22429189, 0.3383295, -0.3383295, 0.22429189,
    -0.034654293, -0.16666391, 0.31180626, -0.35185093, 0.27330047, -0.10263113, 0.068974845, -0.19642374,
    0.2939689, -0.34675997, 0.34675997, -0.2939689, 0.19642374, -0.068974845, -0.068974845, 0.19642374,
    -0.2939689, 0.34675997, -0.34675997, 0.2939689, -0.19642374, 0.068974845, 0.034654293, -0.10263113,
    0.16666391, -0.22429189, 0.27330047, -0.31180626, 0.3383295, -0.35185093, 0.35185093, -0.3383295,
    0.31180626, -0.27330047, 0.22429189, -0.16666391, 0.10263113, -0.034654293,
];
