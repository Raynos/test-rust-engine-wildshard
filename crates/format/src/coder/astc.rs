//! ASTC 4 x 4 blocks out of texels, quickly, for the worker that opens a picture.
//!
//! A block is one line through colour space with a step for each texel, or one line for some channels and a
//! scale of its own for another one: what a picture needs that keeps unrelated things in its channels, such
//! as the two slopes of a normal. Partitions, which ASTC has too, are left out.
//!
//! Only `+ - * /` and `sqrt`, so every machine makes the same blocks.

use super::BAD;
use crate::read::Result;

/// Four numbers that go through the same sum together. The page has one instruction for that; elsewhere the
/// compiler finds one. The results are the same to the last bit.
#[derive(Clone, Copy, Default)]
#[repr(align(16))]
pub(super) struct V(pub(super) [f32; 4]);
macro_rules! each {
    ($name:ident, $f:ident, $op:tt, $fast:ident) => {
        impl std::ops::$name for V {
            type Output = V;
            #[inline(always)]
            fn $f(self, o: V) -> V {
                #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
                return V::from(std::arch::wasm32::$fast(self.into(), o.into()));
                #[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
                V(std::array::from_fn(|i| self.0[i] $op o.0[i]))
            }
        }
    };
}
each!(Add, add, +, f32x4_add);
each!(Sub, sub, -, f32x4_sub);
each!(Mul, mul, *, f32x4_mul);
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
mod page {
    use super::V;
    use std::arch::wasm32::{f32x4, f32x4_extract_lane as lane, v128};
    impl From<V> for v128 {
        #[inline(always)]
        fn from(v: V) -> v128 {
            f32x4(v.0[0], v.0[1], v.0[2], v.0[3])
        }
    }
    impl From<v128> for V {
        #[inline(always)]
        fn from(v: v128) -> V {
            V([lane::<0>(v), lane::<1>(v), lane::<2>(v), lane::<3>(v)])
        }
    }
}
impl V {
    #[inline(always)]
    fn all(v: f32) -> V {
        V([v; 4])
    }
    #[inline(always)]
    pub(super) fn sum(self) -> f32 {
        (self.0[0] + self.0[1]) + (self.0[2] + self.0[3])
    }
}

/// A block's texels, channel by channel, each in rows of four.
pub type Texels = [[[f32; 4]; 4]; 4];
type Texel = [f32; 4];

/// How numbers from 0 up are written: plain bits, or some with a digit of 3 or of 5 above them.
#[derive(Clone, Copy)]
enum Digit {
    None,
    Three,
    Five,
}
struct Range {
    digit: Digit,
    bits: u32,
    /// What each number stands for: 0 to 255 for ends, 0 to 64 for steps.
    values: Vec<u8>,
    /// The number that is nearest to a value.
    near: [u8; 256],
}
struct Mode {
    head: u32,
    dual: bool,
    alpha: bool,
    steps: Range,
    step_bits: u32,
    /// The steps as parts of 1.
    parts: [f32; 16],
    ends: Range,
}
pub struct Maker {
    threes: [u8; 243],
    fives: [u8; 125],
    modes: [Mode; 5],
}

/// Eight bits for each way of writing five digits from 0 to 2.
fn threes() -> [u8; 243] {
    let mut out = [0; 243];
    for t in (0..=255u32).rev() {
        let bit = |v: u32, i: u32| v >> i & 1;
        let (c, t3, t4) = match (t >> 2 & 7, t >> 5 & 3) {
            (7, _) => ((t >> 5) << 2 | t & 3, 2, 2),
            (_, 3) => (t & 31, bit(t, 7), 2),
            (_, d) => (t & 31, d, bit(t, 7)),
        };
        let (t0, t1, t2) = if c & 3 == 3 {
            (bit(c, 3) << 1 | bit(c, 2) & (bit(c, 3) ^ 1), bit(c, 4), 2)
        } else if c >> 2 & 3 == 3 {
            (c & 3, 2, 2)
        } else {
            (
                bit(c, 1) << 1 | bit(c, 0) & (bit(c, 1) ^ 1),
                c >> 2 & 3,
                bit(c, 4),
            )
        };
        out[[t0, t1, t2, t3, t4]
            .iter()
            .rev()
            .fold(0, |n, t| n * 3 + *t as usize)] = t as u8;
    }
    out
}
/// Seven bits for each way of writing three digits from 0 to 4.
fn fives() -> [u8; 125] {
    let mut out = [0; 125];
    for q in (0..128u32).rev() {
        let bit = |i: u32| q >> i & 1;
        let (q0, q1, q2) = if q >> 1 & 3 == 3 && q >> 5 == 0 {
            (
                4,
                4,
                bit(0) << 2 | (bit(4) & (bit(0) ^ 1)) << 1 | bit(3) & (bit(0) ^ 1),
            )
        } else {
            let (c, q2) = match q >> 1 & 3 {
                3 => ((q >> 3 & 3) << 3 | (!(q >> 5) & 3) << 1 | bit(0), 4),
                _ => (q & 31, q >> 5),
            };
            if c & 7 == 5 {
                (c >> 3, 4, q2)
            } else {
                (c & 7, c >> 3, q2)
            }
        };
        if q0 < 5 && q1 < 5 && q2 < 5 {
            out[(q2 * 25 + q1 * 5 + q0) as usize] = q as u8;
        }
    }
    out
}

/// Where the bits that digits share are written: behind each number some of them, from which on and how many.
const THREES: [(u32, u32); 5] = [(0, 2), (2, 2), (4, 1), (5, 2), (7, 1)];
const FIVES: [(u32, u32); 5] = [(0, 3), (3, 2), (5, 2), (0, 0), (0, 0)];

impl Digit {
    fn length(self, bits: u32, n: u32) -> u32 {
        n * bits
            + match self {
                Digit::None => 0,
                Digit::Three => (8 * n).div_ceil(5),
                Digit::Five => (7 * n).div_ceil(3),
            }
    }
}
/// The colour that number `q` stands for, as the standard says it.
fn end_value(digit: Digit, bits: u32, q: u32) -> u8 {
    let (d, low, h) = (q >> bits, q & 1, (q & ((1 << bits) - 1)) >> 1);
    let (b, c) = match (digit, bits) {
        // Plain bits repeat until there are eight of them.
        (Digit::None, 8) => return q as u8,
        (Digit::None, n) => return ((q << (8 - n)) | (q << (8 - n) >> n) | (q << (8 - n) >> (2 * n))) as u8,
        (Digit::Three, 1) => (0, 204),
        (Digit::Three, 2) => (h * 0x116, 93),
        (Digit::Three, 3) => (h << 7 | h << 2 | h, 44),
        (Digit::Three, 4) => (h << 6 | h, 22),
        (Digit::Three, 5) => (h << 5 | h >> 2, 11),
        (Digit::Three, _) => (h << 4 | h >> 4, 5),
        (Digit::Five, 1) => (0, 113),
        (Digit::Five, 2) => (h * 0x10c, 54),
        (Digit::Five, 3) => (h << 7 | h << 1 | h >> 1, 26),
        (Digit::Five, 4) => (h << 6 | h >> 1, 13),
        (Digit::Five, _) => (h << 5 | h >> 3, 6),
    };
    let a = low * 0x1ff;
    let t = (d * c + b) ^ a;
    (a & 0x80 | t >> 2) as u8
}
fn range(digit: Digit, bits: u32, values: Vec<u8>) -> Range {
    let near = std::array::from_fn(|v| {
        (0..values.len())
            .min_by_key(|&q| values[q].abs_diff(v as u8))
            .unwrap_or(0) as u8
    });
    Range {
        digit,
        bits,
        values,
        near,
    }
}
fn mode(head: u32, dual: bool, alpha: bool, digit: Digit, bits: u32, steps: &[u8]) -> Mode {
    let step_bits = digit.length(bits, 16 << dual as u32);
    let room = 128 - 17 - step_bits - 2 * dual as u32;
    let count = if alpha { 8 } else { 6 };
    // The decoder takes the finest that fits.
    let mut found = (Digit::Three, 1);
    'finest: for bits in (1..=8).rev() {
        for (digit, bits) in [(Digit::None, bits), (Digit::Three, bits - 2), (Digit::Five, bits - 3)] {
            if (1..=8).contains(&bits) && digit.length(bits as u32, count) <= room {
                found = (digit, bits as u32);
                break 'finest;
            }
        }
    }
    let (d, b) = found;
    let top = (1 << b) * [1, 3, 5][d as usize];
    let ends = range(d, b, (0..top).map(|q| end_value(d, b, q)).collect());
    let parts = std::array::from_fn(|i| steps.get(i).map_or(0.0, |v| *v as f32 * (1.0 / 64.0)));
    Mode {
        head,
        dual,
        alpha,
        step_bits,
        parts,
        steps: range(digit, bits, steps.to_vec()),
        ends,
    }
}

/// A way of writing a block, in any kind of blocks: two ends, and steps between them.
pub(super) trait Way {
    /// One channel has ends and steps of its own.
    fn dual(&self) -> bool;
    fn alpha(&self) -> bool;
    /// The steps as parts of 1, by the number that stands for each.
    fn parts(&self) -> &[f32; 16];
    /// The number of the step that is nearest to so many 64ths.
    fn step(&self, at: usize) -> u8;
    /// The nearest ends that a block can hold. `alone`: those of the channel that has its own.
    fn round(&self, ends: [V; 2], alone: bool) -> [[u8; 4]; 2];
    /// What such an end stands for.
    fn value(&self, end: u8) -> f32;
}
impl Way for Mode {
    #[inline(always)]
    fn dual(&self) -> bool {
        self.dual
    }
    #[inline(always)]
    fn alpha(&self) -> bool {
        self.alpha
    }
    #[inline(always)]
    fn parts(&self) -> &[f32; 16] {
        &self.parts
    }
    #[inline(always)]
    fn step(&self, at: usize) -> u8 {
        self.steps.near[at]
    }
    #[inline(always)]
    fn round(&self, ends: [V; 2], _: bool) -> [[u8; 4]; 2] {
        ends.map(|e| e.0.map(|v| self.ends.near[(v + 0.5) as u8 as usize]))
    }
    #[inline(always)]
    fn value(&self, end: u8) -> f32 {
        self.ends.values[end as usize] as f32
    }
}

/// What a way of writing makes of a block.
pub(super) struct Fit {
    pub error: f32,
    pub ends: [[u8; 4]; 2],
    pub picks: [[u8; 16]; 2],
}

pub(super) struct Block {
    /// By channel, then row.
    texels: [[V; 4]; 4],
    pub mean: Texel,
    /// How the channels vary together, summed over the texels.
    pub spread: [V; 4],
    /// Some texel isn't opaque, so the fourth channel counts.
    pub alpha: bool,
}

impl Default for Maker {
    fn default() -> Self {
        Self::new()
    }
}
impl Maker {
    pub fn new() -> Self {
        let twelve = [0, 64, 17, 47, 5, 59, 23, 41, 11, 53, 28, 36];
        Self {
            threes: threes(),
            fives: fives(),
            modes: [
                mode(0x251, false, false, Digit::Three, 2, &twelve),
                mode(
                    0x53,
                    false,
                    true,
                    Digit::None,
                    3,
                    &[0, 9, 18, 27, 37, 46, 55, 64],
                ),
                mode(0x442, true, false, Digit::None, 2, &[0, 21, 43, 64]),
                mode(0x442, true, true, Digit::None, 2, &[0, 21, 43, 64]),
                mode(0x451, true, true, Digit::Three, 0, &[0, 32, 64]),
            ],
        }
    }

    /// Texels are 0 to 255. Blocks whose texels are all opaque get steps that are finer.
    /// `edges`: a fourth channel of just 0 or 255 stays so, since that is where something ends.
    pub fn block(&self, texels: &Texels, edges: bool) -> [u8; 16] {
        let b = Block::new(texels);
        let alpha = b.alpha;
        if edges && alpha && b.spread[3].0[3] > 0.5 && b.ends_somewhere() {
            return self.edge(&b);
        }
        let own = |i: usize| b.spread[i].0[i];
        let square = b.spread.map(|r| r * r);
        let one = b.guess(&square, 4, 0.006);
        // Off by half a step a texel is good enough.
        let best = if one > 8.0 { b.apart(&square) } else { (0, f32::MAX) };
        // Where little changes, fine ends are worth more than a fourth step.
        let little = alpha && (0..4).map(own).sum::<f32>() < 1000.0;
        let dual = &self.modes[if alpha { 3 + little as usize } else { 2 }];
        let single = &self.modes[alpha as usize];
        // The guess is rough. Unless it is clear, both are tried.
        let (mut mode, mut alone, mut fit) = (single, 0, None);
        if best.1 > one * 0.5 {
            fit = Some(b.fit(single, 0, 9));
        }
        if best.1 < one * 1.3 && fit.as_ref().is_none_or(|f| f.error > 8.0) {
            let other = b.fit(dual, best.0, 9);
            if fit.as_ref().is_none_or(|f| other.error < f.error) {
                (fit, mode, alone) = (Some(other), dual, best.0);
            }
        }
        let fit = fit.unwrap_or_else(|| b.fit(single, 0, 9));
        self.write(mode, alone, fit)
    }

    fn write(&self, m: &Mode, alone: usize, mut fit: Fit) -> [u8; 16] {
        // The first end must have the smaller sum, or the decoder reads them another way.
        let sum = |q: [u8; 4]| {
            q[..3]
                .iter()
                .map(|q| m.ends.values[*q as usize] as u32)
                .sum::<u32>()
        };
        if sum(fit.ends[0]) > sum(fit.ends[1]) {
            fit.ends.swap(0, 1);
            for p in fit.picks.iter_mut().flatten() {
                *p = m.steps.near[64 - m.steps.values[*p as usize] as usize];
            }
        }
        let mut out = Bits::default();
        out.put(m.head as u64, 11);
        out.put(0, 2);
        out.put(if m.alpha { 12 } else { 8 }, 4);
        let ends: [u8; 8] = std::array::from_fn(|i| fit.ends[i % 2][i / 2]);
        self.numbers(&m.ends, &ends[..if m.alpha { 8 } else { 6 }], &mut out);
        let mut steps = Bits::default();
        if m.dual {
            let both: [u8; 32] = std::array::from_fn(|i| fit.picks[i % 2][i / 2]);
            self.numbers(&m.steps, &both, &mut steps);
            out.v |= (alone as u128) << (128 - m.step_bits - 2);
        } else {
            self.numbers(&m.steps, &fit.picks[0], &mut steps);
        }
        // Steps are read from the far end of the block, backwards.
        (out.v | steps.v.reverse_bits()).to_le_bytes()
    }

    fn numbers(&self, r: &Range, list: &[u8], out: &mut Bits) {
        let low = (1u64 << r.bits) - 1;
        // Digits come in groups that share some bits. What is left of a short last group isn't written.
        let (many, base, places): (usize, usize, [(u32, u32); 5]) = match r.digit {
            Digit::None => {
                for part in list.chunks(4) {
                    let all = part
                        .iter()
                        .rev()
                        .fold(0, |all, v| all << r.bits | *v as u64);
                    out.put(all, part.len() as u32 * r.bits);
                }
                return;
            }
            Digit::Three => (5, 3, THREES),
            Digit::Five => (3, 5, FIVES),
        };
        for part in list.chunks(many) {
            let n = part
                .iter()
                .rev()
                .fold(0, |n, v| n * base + (v >> r.bits) as usize);
            let shared = if many == 5 {
                self.threes[n]
            } else {
                self.fives[n]
            } as u64;
            let (mut all, mut long) = (0, 0);
            for (v, (from, count)) in part.iter().zip(places) {
                all |= (*v as u64 & low) << long;
                all |= (shared >> from & ((1 << count) - 1)) << (long + r.bits);
                long += r.bits + count;
            }
            out.put(all, long);
        }
    }
}

#[derive(Default)]
struct Bits {
    v: u128,
    n: u32,
}
impl Bits {
    #[inline(always)]
    fn put(&mut self, v: u64, n: u32) {
        self.v |= (v as u128) << self.n;
        self.n += n;
    }
}

impl Maker {
    /// A block with an edge in it: one line, or opacity by itself, whichever keeps the edge and is nearer.
    fn edge(&self, b: &Block) -> [u8; 16] {
        let (single, dual) = (&self.modes[1], &self.modes[3]);
        let (one, two) = (b.fit(single, 0, 0), b.fit(dual, 3, 1));
        if b.edge_off(single, &one, 0) <= 2.0 && one.error <= two.error {
            self.write(single, 0, one)
        } else {
            self.write(dual, 3, two)
        }
    }
}

impl Block {
    #[inline(always)]
    pub fn new(texels: &Texels) -> Self {
        let texels = texels.map(|c| c.map(V));
        let total = texels.map(|c| ((c[0] + c[1]) + (c[2] + c[3])).sum());
        let alpha = total[3] < 16.0 * 254.9;
        let n = if alpha { 4 } else { 3 };
        let mean = total.map(|v| v * (1.0 / 16.0));
        let off: [[V; 4]; 4] = std::array::from_fn(|k| texels[k].map(|v| v - V::all(mean[k])));
        let mut spread = [V::default(); 4];
        for i in 0..n {
            for j in i..n {
                let (a, b) = (&off[i], &off[j]);
                let sum = ((a[0] * b[0] + a[1] * b[1]) + (a[2] * b[2] + a[3] * b[3])).sum();
                spread[i].0[j] = sum;
                spread[j].0[i] = sum;
            }
        }
        Block {
            texels,
            mean,
            spread,
            alpha,
        }
    }
    /// What one line leaves off, about; or with `c` under 4 one for all channels but that, with steps of its own for it.
    /// `square`: the squares of `spread`. `coarse`: what the steps are off by themselves.
    #[inline(always)]
    fn guess(&self, square: &[V; 4], c: usize, coarse: f32) -> f32 {
        let n = if self.alpha { 4 } else { 3 };
        let own = |i: usize| self.spread[i].0[i];
        let (mut total, mut big) = (0f32, 0f32);
        for i in (0..n).filter(|i| *i != c) {
            let row = square[i].sum() - if c < 4 { square[i].0[c] } else { 0.0 };
            total += own(i);
            big = big.max(row / own(i).max(1e-3));
        }
        (total - big).max(0.0) + (if c < 4 { own(c) } else { 0.0 } + big) * coarse
    }
    /// The channel that had best get 4 steps of its own, and what is left off then, about.
    #[inline(always)]
    pub fn apart(&self, square: &[V; 4]) -> (usize, f32) {
        let mut best = (0, f32::MAX);
        for c in 0..if self.alpha { 4 } else { 3 } {
            let g = self.guess(square, c, 0.045);
            if g < best.1 {
                best = (c, g);
            }
        }
        best
    }
    fn opacity(&self) -> impl Iterator<Item = f32> + '_ {
        self.texels[3].iter().flat_map(|v| v.0)
    }
    pub fn ends_somewhere(&self) -> bool {
        self.opacity().any(|v| v == 0.0 || v == 255.0)
    }
    /// How far a fourth channel of 0 or 255 is off, at most. `plane`: the one that it is in.
    pub fn edge_off(&self, m: &impl Way, fit: &Fit, plane: usize) -> f32 {
        let [a, b] = [0, 1].map(|i| m.value(fit.ends[i][3]));
        let off = |(v, pick): (f32, &u8)| {
            let is = a + (b - a) * m.parts()[*pick as usize & 15];
            if v == 0.0 || v == 255.0 { (is - v).abs() } else { 0.0 }
        };
        self.opacity().zip(&fit.picks[plane]).map(off).fold(0.0, f32::max)
    }

    /// The best ends and steps for a mode. In a dual one, channel `alone` has steps of its own. The plane
    /// `exact` keeps its outermost texels where they are.
    #[inline(always)]
    pub fn fit(&self, m: &impl Way, alone: usize, exact: usize) -> Fit {
        let n = if m.alpha() { 4 } else { 3 };
        let mut out = Fit {
            error: 0.0,
            ends: [[0; 4]; 2],
            picks: [[0; 16]; 2],
        };
        for (plane, picks) in out.picks.iter_mut().enumerate().take(1 + m.dual() as usize) {
            let has = |k: usize| k < n && (!m.dual() || (k == alone) == (plane == 1));
            let on: Texel = std::array::from_fn(|k| if has(k) { 1.0 } else { 0.0 });
            let (error, ends, best) = self.line(m, has, on, [plane == 1, plane == exact]);
            out.error += error;
            *picks = best;
            for k in (0..4).filter(|k| has(*k)) {
                (out.ends[0][k], out.ends[1][k]) = (ends[0][k], ends[1][k]);
            }
        }
        out
    }

    /// The best line through the channels that `has` names.
    #[inline(always)]
    fn line(
        &self,
        m: &impl Way,
        has: impl Fn(usize) -> bool + Copy,
        on: Texel,
        [alone, exact]: [bool; 2],
    ) -> (f32, [[u8; 4]; 2], [u8; 16]) {
        let mut big = 4;
        for k in (0..4).filter(|k| has(*k)) {
            if big == 4 || self.spread[k].0[k] > self.spread[big].0[big] {
                big = k;
            }
        }
        // The way colours vary most.
        let mut way = self.spread[big & 3] * V(on);
        for _ in 0..4 {
            let [a, b, c, d] = way.0.map(V::all);
            let s = &self.spread;
            let next = ((s[0] * a + s[1] * b) + (s[2] * c + s[3] * d)) * V(on);
            let most = next.0.iter().fold(0f32, |m, v| m.max(v.abs()));
            if most < 1e-6 {
                break;
            }
            way = next * V::all(1.0 / most);
        }
        let long = (way * way).sum();
        if long > 0.0 {
            way = way * V::all(1.0 / long.sqrt());
        }
        let mut along = [V::default(); 4];
        for k in (0..4).filter(|k| has(*k)) {
            for (to, p) in along.iter_mut().zip(&self.texels[k]) {
                *to = *to + (*p - V::all(self.mean[k])) * V::all(way.0[k]);
            }
        }
        let (mut low, mut high) = (0f32, 0f32);
        for v in along.iter().flat_map(|v| v.0) {
            low = if v < low { v } else { low };
            high = if v > high { v } else { high };
        }
        let mean = V(self.mean);
        let ends = [mean + way * V::all(low), mean + way * V::all(high)];
        let first = self.steps(m, has, ends, alone);
        if exact {
            return first;
        }
        // Given the steps, the best ends follow from least squares. Given those, steps again.
        let b: [V; 4] = std::array::from_fn(|r| {
            V(std::array::from_fn(|i| {
                m.parts()[first.2[r * 4 + i] as usize & 15]
            }))
        });
        let sum = ((b[0] + b[1]) + (b[2] + b[3])).sum();
        let bb = ((b[0] * b[0] + b[1] * b[1]) + (b[2] * b[2] + b[3] * b[3])).sum();
        let (ab, aa) = (sum - bb, 16.0 - 2.0 * sum + bb);
        let det = aa * bb - ab * ab;
        if det < 1e-3 {
            return first;
        }
        let det = 1.0 / det;
        let mut ends = [V::default(); 2];
        for k in (0..4).filter(|k| has(*k)) {
            let p = &self.texels[k];
            let tb = ((p[0] * b[0] + p[1] * b[1]) + (p[2] * b[2] + p[3] * b[3])).sum();
            let ta = self.mean[k] * 16.0 - tb;
            ends[0].0[k] = (ta * bb - tb * ab) * det;
            ends[1].0[k] = (tb * aa - ta * ab) * det;
        }
        let second = self.steps(m, has, ends, alone);
        if second.0 < first.0 { second } else { first }
    }

    /// Rounds the ends as the block will hold them, then takes the nearest step for each texel.
    #[inline(always)]
    fn steps(
        &self,
        m: &impl Way,
        has: impl Fn(usize) -> bool,
        ends: [V; 2],
        alone: bool,
    ) -> (f32, [[u8; 4]; 2], [u8; 16]) {
        let q = m.round(ends, alone);
        let [a, b] = q.map(|q| q.map(|q| m.value(q)));
        let mut along = [V::default(); 4];
        let mut square = V::default();
        let mut long = 0f32;
        for k in (0..4).filter(|k| has(*k)) {
            let (from, d) = (V::all(a[k]), b[k] - a[k]);
            long += d * d;
            for (to, p) in along.iter_mut().zip(&self.texels[k]) {
                let off = *p - from;
                *to = *to + off * V::all(d);
                square = square + off * off;
            }
        }
        let by = V::all(64.0 / long.max(1e-3));
        let mut picks = [0u8; 16];
        let mut gain = V::default();
        for (along, picks) in along.iter().zip(picks.as_chunks_mut::<4>().0) {
            let x = *along * by + V::all(0.5);
            *picks = x.0.map(|x| m.step((x as i32).clamp(0, 64) as usize));
            let w = V(picks.map(|p| m.parts()[p as usize & 15]));
            gain = gain + w * ((*along + *along) - w * V::all(long));
        }
        (square.sum() - gain.sum(), q, picks)
    }
}

/// Steps by the number that stands for them, and the first bits of a block with that many. The first four go with two
/// scales as well.
const ALL_STEPS: [(u32, Digit, u32, &[u8]); 8] = [
    (0x51, Digit::Three, 0, &[0, 32, 64]),
    (0x42, Digit::None, 2, &[0, 21, 43, 64]),
    (0x52, Digit::Five, 0, &[0, 16, 32, 48, 64]),
    (0x43, Digit::Three, 1, &[0, 64, 12, 52, 25, 39]),
    (0x53, Digit::None, 3, &[0, 9, 18, 27, 37, 46, 55, 64]),
    (0x241, Digit::Five, 1, &[0, 64, 7, 57, 14, 50, 21, 43, 28, 36]),
    (0x251, Digit::Three, 2, &[0, 64, 17, 47, 5, 59, 23, 41, 11, 53, 28, 36]),
    (0x242, Digit::None, 4, &[0, 4, 8, 12, 17, 21, 25, 29, 35, 39, 43, 47, 52, 56, 60, 64]),
];
/// Every way that a block of one part can be written.
fn all_modes() -> Vec<Mode> {
    let mut all = vec![];
    for alpha in [false, true] {
        for (i, (head, digit, bits, steps)) in ALL_STEPS.into_iter().enumerate() {
            all.push(mode(head, false, alpha, digit, bits, steps));
            // Two scales leave no room for the ends with more steps.
            if i < 4 {
                all.push(mode(head | 0x400, true, alpha, digit, bits, steps));
            }
        }
    }
    all
}

/// Reads the blocks that the cook writes, for cards that need another kind.
pub(super) struct Reader {
    modes: Vec<Mode>,
    /// Five digits of 3, or three of 5, out of the bits that stand for them.
    threes: [u8; 256],
    fives: [u8; 128],
}
impl Reader {
    pub fn new() -> Self {
        let mut out = Self { modes: all_modes(), threes: [0; 256], fives: [0; 128] };
        threes().iter().enumerate().for_each(|(n, t)| out.threes[*t as usize] = n as u8);
        fives().iter().enumerate().for_each(|(n, t)| out.fives[*t as usize] = n as u8);
        out
    }
    /// The next `to.len()` numbers of `from`, each as the value that it stands for.
    #[inline(always)]
    fn numbers(&self, r: &Range, mut from: u128, to: &mut [f32]) {
        let mut take = |n: u32| {
            let v = from as usize & ((1 << n) - 1);
            from >>= n;
            v
        };
        let (many, base, places): (usize, usize, [(u32, u32); 5]) = match r.digit {
            Digit::None => (1, 1, [(0, 0); 5]),
            Digit::Three => (5, 3, THREES),
            Digit::Five => (3, 5, FIVES),
        };
        for part in to.chunks_mut(many) {
            let (mut low, mut shared) = ([0; 5], 0);
            // What a short last group lacks counts as 0.
            for (low, (at, count)) in low.iter_mut().zip(places).take(part.len()) {
                *low = take(r.bits);
                shared |= take(count) << at;
            }
            let mut digits = match many {
                5 => self.threes[shared],
                3 => self.fives[shared],
                _ => 0,
            } as usize;
            for (to, low) in part.iter_mut().zip(low) {
                *to = r.values[(digits % base) << r.bits | low] as f32;
                digits /= base;
            }
        }
    }
    /// What a block holds. Refuses what no cook writes.
    pub fn texels(&self, block: &[u8; 16]) -> Result<Texels> {
        let v = u128::from_le_bytes(*block);
        // One colour for all, with 16 bits a channel.
        if v & 0x1ff == 0x1fc {
            return Ok(std::array::from_fn(|k| [[(v >> (64 + 16 * k)) as u16 as f32 * (255.0 / 65535.0); 4]; 4]));
        }
        let (head, alpha) = (v as u32 & 0x7ff, v as u32 >> 13 & 15 == 12);
        let found = self.modes.iter().find(|m| m.head == head && m.alpha == alpha);
        let m = found.filter(|_| alpha || v as u32 >> 11 & 63 == 8 << 2).ok_or(BAD)?;
        let (mut ends, mut steps) = ([0f32; 8], [0f32; 32]);
        (ends[6], ends[7]) = (255.0, 255.0);
        self.numbers(&m.ends, v >> 17, &mut ends[..if m.alpha { 8 } else { 6 }]);
        let planes = 1 + m.dual as usize;
        self.numbers(&m.steps, v.reverse_bits(), &mut steps[..16 * planes]);
        let alone = if m.dual { (v >> (128 - m.step_bits - 2)) as usize & 3 } else { 4 };
        Ok(std::array::from_fn(|k| {
            let (a, by) = (ends[k * 2], (ends[k * 2 + 1] - ends[k * 2]) * (1.0 / 64.0));
            let plane = (k == alone) as usize;
            std::array::from_fn(|y| std::array::from_fn(|x| a + by * steps[(y * 4 + x) * planes + plane]))
        }))
    }
}

/// Every way that a block of one part can be written, for the cook, which has the time to try them all. The
/// page's reader doesn't use it.
pub struct Careful {
    maker: Maker,
    more: Vec<Mode>,
}
impl Default for Careful {
    fn default() -> Self {
        Self::new()
    }
}
impl Careful {
    pub fn new() -> Self {
        Self { maker: Maker::new(), more: all_modes() }
    }

    /// The nearest block there is, and the square of what each channel is off by, summed over the texels.
    /// `weigh`: what a channel's error counts.
    pub fn block(&self, texels: &Texels, weigh: Texel) -> ([u8; 16], Texel) {
        let b = Block::new(texels);
        let n = if b.alpha { 4 } else { 3 };
        let mut best: Option<(f32, &Mode, usize, Fit, Texel)> = None;
        for m in self.more.iter().filter(|m| m.alpha == b.alpha) {
            for alone in 0..if m.dual { n } else { 1 } {
                let fit = b.fit(m, alone, 9);
                let off = b.off(m, &fit, alone);
                let error = (0..n).map(|k| off[k] * weigh[k]).sum();
                if best.as_ref().is_none_or(|b| error < b.0) {
                    best = Some((error, m, alone, fit, off));
                }
            }
        }
        let (_, m, alone, fit, off) = best.expect("some mode fits");
        (self.maker.write(m, alone, fit), off)
    }
}
impl Block {
    /// What each channel is off by: squares, summed over the texels.
    fn off(&self, m: &Mode, fit: &Fit, alone: usize) -> Texel {
        std::array::from_fn(|k| {
            if k == 3 && !m.alpha {
                return 0.0;
            }
            let [a, b] = [0, 1].map(|i| m.ends.values[fit.ends[i][k] as usize] as f32);
            let picks = &fit.picks[(m.dual && k == alone) as usize];
            let is = picks.iter().map(|p| a + (b - a) * m.parts[*p as usize & 15]);
            let off = self.texels[k].iter().flat_map(|v| v.0).zip(is);
            off.map(|(v, is)| (v - is) * (v - is)).sum()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Where something ends, it ends: opacity of 0 and of 255 comes out as that.
    #[test]
    fn edges_stay_edges() {
        let m = Maker::new();
        let mut seed = 5u32;
        let mut next = |n: u32| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 8) % n
        };
        for i in 0..20_000 {
            let mut texels: Texels = [[[0.0; 4]; 4]; 4];
            let wide = [1, 30, 256][i % 3];
            for t in 0..16 {
                for channel in &mut texels[..3] {
                    channel[t / 4][t % 4] = next(wide) as f32;
                }
                texels[3][t / 4][t % 4] = [0, 255, next(256), 0][next(3 + (i % 2) as u32) as usize] as f32;
            }
            let block = m.block(&texels, true);
            let mut worst = 0f32;
            astc_decode::astc_decode_block(&block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                let v = texels[3][y as usize][x as usize];
                if v == 0.0 || v == 255.0 {
                    worst = worst.max((c[3] as f32 - v).abs());
                }
            });
            assert!(worst <= 4.0, "{i}: off by {worst}, {texels:?}");
        }
    }

    /// What blocks hold is what the maker thinks they do, in every mode: a decoder that isn't ours says so.
    #[test]
    fn blocks_hold_what_they_should() {
        let m = Maker::new();
        let mut seed = 1u32;
        let mut next = |n: u32| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 8) % n
        };
        let mut seen = [0; 5];
        for i in 0..20_000 {
            // Every third block is a faint one.
            let wide = if i % 3 == 0 { 24 } else { 256 };
            let (a, d): ([f32; 4], [f32; 4]) = (
                std::array::from_fn(|_| next(wide) as f32),
                std::array::from_fn(|_| next(wide) as f32),
            );
            let own = next(5) as usize;
            let mut texels: Texels = [[[0.0; 4]; 4]; 4];
            for t in 0..16 {
                let (x, y) = (next(256) as f32 / 255.0, next(256) as f32 / 255.0);
                for k in 0..4 {
                    texels[k][t / 4][t % 4] =
                        (a[k] + (d[k] - a[k]) * if k == own { y } else { x }).round();
                }
                if i % 2 == 0 {
                    texels[3][t / 4][t % 4] = 255.0;
                }
            }
            let block = m.block(&texels, false);
            let head = u32::from_le_bytes([block[0], block[1], block[2], block[3]]);
            let mode = m
                .modes
                .iter()
                .position(|m| m.head == head & 0x7ff && m.alpha == (head >> 13 & 15 == 12));
            seen[mode.expect("one of the modes")] += 1;
            let mut worst = 0f32;
            astc_decode::astc_decode_block(&block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                for k in 0..4 {
                    worst = worst.max((c[k] as f32 - texels[k][y as usize][x as usize]).abs());
                }
            });
            // Two scales hold any of these to within half a coarse step.
            assert!(worst < 70.0, "{i}: off by {worst}, {texels:?}");
        }
        assert!(seen.iter().all(|n| *n > 100), "{seen:?}");
    }

    /// The careful maker knows what its blocks hold, in every way it has of writing them, and none of the page's
    /// own is nearer to the source.
    #[test]
    fn careful_blocks_hold_what_they_should() {
        let (m, careful) = (Maker::new(), Careful::new());
        let mut seed = 3u32;
        let mut next = |n: u32| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 8) % n
        };
        let held = |block: &[u8; 16], texels: &Texels| {
            let mut off = [0f32; 4];
            let ok = astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                for k in 0..4 {
                    off[k] += (c[k] as f32 - texels[k][y as usize][x as usize]).powi(2);
                }
            });
            assert!(ok, "the decoder refused a block");
            off
        };
        let mut seen = std::collections::BTreeSet::new();
        for i in 0..20_000 {
            let mut texels: Texels = [[[0.0; 4]; 4]; 4];
            // From faint to strong, and from one thing in all channels to four that have nothing to do with each other.
            let (wide, own) = ([12, 60, 256][i % 3], next(5));
            for t in 0..16 {
                let all = next(wide);
                for (k, c) in texels.iter_mut().enumerate() {
                    c[t / 4][t % 4] = if own == 4 || own == k as u32 { next(wide) } else { all } as f32;
                }
                if i % 2 == 0 {
                    texels[3][t / 4][t % 4] = 255.0;
                }
            }
            let (block, off) = careful.block(&texels, [1.0; 4]);
            seen.insert(u16::from_le_bytes([block[0], block[1]]) & 0x7ff);
            let is = held(&block, &texels);
            for k in 0..4 {
                // The decoder rounds to whole numbers.
                assert!((is[k].sqrt() - off[k].sqrt()).abs() < 4.1, "{i}: {is:?} is not {off:?}, {texels:?}");
            }
            let plain = held(&m.block(&texels, false), &texels);
            // Of two that are about as good, the decoder's rounding may favour the other: by half in each of 64 numbers.
            let (is, plain) = (is.iter().sum::<f32>(), plain.iter().sum::<f32>());
            assert!(is.sqrt() <= plain.sqrt() * 1.01 + 4.0, "{i}: {is:?} after {plain:?}");
        }
        assert!(seen.len() >= 8, "{seen:x?}");
    }

    /// Three channels that go together and one that goes its own way: each keeps its own line.
    #[test]
    fn a_channel_that_differs_keeps_its_own_line() {
        let careful = Careful::new();
        for own in 0..4 {
            let of = |k: usize, x: usize, y: usize| if k == own { [40.0, 200.0][(x + y) % 2] } else { 60.0 + 30.0 * x as f32 };
            let texels: Texels = std::array::from_fn(|k| std::array::from_fn(|y| std::array::from_fn(|x| of(k, x, y))));
            let (_, off) = careful.block(&texels, [1.0; 4]);
            assert!(off.iter().all(|v| *v < 16.0 * 9.0), "channel {own}: {off:?}");
        }
    }
}
