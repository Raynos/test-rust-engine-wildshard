//! ASTC 4 x 4 blocks out of texels, quickly, for the worker that opens a picture.
//!
//! A block is one line through colour space with a step for each texel, or one line for some channels and a
//! scale of its own for another one: what a picture needs that keeps unrelated things in its channels, such
//! as the two slopes of a normal. Partitions, which ASTC has too, are left out.
//!
//! Only `+ - * /` and `sqrt`, so every machine makes the same blocks.

/// Four numbers that go through the same sum together. The page has one instruction for that; elsewhere the
/// compiler finds one. The results are the same to the last bit.
#[derive(Clone, Copy, Default)]
#[repr(align(16))]
struct V([f32; 4]);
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
    fn sum(self) -> f32 {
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
        (Digit::None, 7) => return (q << 1 | q >> 6) as u8,
        (Digit::None, _) => return q as u8,
        (Digit::Three, 4) => (h << 6 | h, 22),
        (Digit::Three, _) => (h << 4 | h >> 4, 5),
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
    // The decoder takes the finest that fits. These are the ones that come up, and the test looks.
    let all = [
        (Digit::None, 8),
        (Digit::Three, 6),
        (Digit::Five, 5),
        (Digit::None, 7),
        (Digit::Three, 4),
    ];
    let (d, b) = all
        .into_iter()
        .find(|r| r.0.length(r.1, count) <= room)
        .unwrap_or((Digit::Three, 4));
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

/// What a way of writing makes of a block.
struct Fit {
    error: f32,
    ends: [[u8; 4]; 2],
    picks: [[u8; 16]; 2],
}

struct Block {
    /// By channel, then row.
    texels: [[V; 4]; 4],
    mean: Texel,
    /// How the channels vary together, summed over the texels.
    spread: [V; 4],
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
        let b = Block {
            texels,
            mean,
            spread,
        };
        if edges && alpha && b.spread[3].0[3] > 0.5 && b.ends_somewhere() {
            return self.edge(&b);
        }
        // What one line leaves off, about; and one for all channels but `c`, with steps of its own for that one.
        let own = |i: usize| b.spread[i].0[i];
        let square = b.spread.map(|r| r * r);
        let guess = |c: usize, coarse: f32| {
            let (mut total, mut big) = (0f32, 0f32);
            for i in (0..n).filter(|i| *i != c) {
                let row = square[i].sum() - if c < 4 { square[i].0[c] } else { 0.0 };
                total += own(i);
                big = big.max(row / own(i).max(1e-3));
            }
            (total - big).max(0.0) + (if c < 4 { own(c) } else { 0.0 } + big) * coarse
        };
        let one = guess(4, 0.006);
        let mut best = (0, f32::MAX);
        // Off by half a step a texel is good enough.
        if one > 8.0 {
            for c in 0..n {
                let g = guess(c, 0.045);
                if g < best.1 {
                    best = (c, g);
                }
            }
        }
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
            Digit::Three => (5, 3, [(0, 2), (2, 2), (4, 1), (5, 2), (7, 1)]),
            Digit::Five => (3, 5, [(0, 3), (3, 2), (5, 2), (0, 0), (0, 0)]),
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
    fn opacity(&self) -> impl Iterator<Item = f32> + '_ {
        self.texels[3].iter().flat_map(|v| v.0)
    }
    fn ends_somewhere(&self) -> bool {
        self.opacity().any(|v| v == 0.0 || v == 255.0)
    }
    /// How far a fourth channel of 0 or 255 is off, at most. `plane`: the one that it is in.
    fn edge_off(&self, m: &Mode, fit: &Fit, plane: usize) -> f32 {
        let [a, b] = [0, 1].map(|i| m.ends.values[fit.ends[i][3] as usize] as f32);
        let off = |(v, pick): (f32, &u8)| {
            let is = a + (b - a) * m.parts[*pick as usize & 15];
            if v == 0.0 || v == 255.0 { (is - v).abs() } else { 0.0 }
        };
        self.opacity().zip(&fit.picks[plane]).map(off).fold(0.0, f32::max)
    }

    /// The best ends and steps for a mode. In a dual one, channel `alone` has steps of its own. The plane
    /// `exact` keeps its outermost texels where they are.
    #[inline(always)]
    fn fit(&self, m: &Mode, alone: usize, exact: usize) -> Fit {
        let n = if m.alpha { 4 } else { 3 };
        let mut out = Fit {
            error: 0.0,
            ends: [[0; 4]; 2],
            picks: [[0; 16]; 2],
        };
        for (plane, picks) in out.picks.iter_mut().enumerate().take(1 + m.dual as usize) {
            let has = |k: usize| k < n && (!m.dual || (k == alone) == (plane == 1));
            let on: Texel = std::array::from_fn(|k| if has(k) { 1.0 } else { 0.0 });
            let (error, ends, best) = self.line(m, has, on, plane == exact);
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
        m: &Mode,
        has: impl Fn(usize) -> bool + Copy,
        on: Texel,
        exact: bool,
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
        let first = self.steps(
            m,
            has,
            [mean + way * V::all(low), mean + way * V::all(high)],
        );
        if exact {
            return first;
        }
        // Given the steps, the best ends follow from least squares. Given those, steps again.
        let b: [V; 4] = std::array::from_fn(|r| {
            V(std::array::from_fn(|i| {
                m.parts[first.2[r * 4 + i] as usize & 15]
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
        let second = self.steps(m, has, ends);
        if second.0 < first.0 { second } else { first }
    }

    /// Rounds the ends as the block will hold them, then takes the nearest step for each texel.
    #[inline(always)]
    fn steps(
        &self,
        m: &Mode,
        has: impl Fn(usize) -> bool,
        ends: [V; 2],
    ) -> (f32, [[u8; 4]; 2], [u8; 16]) {
        let q = ends.map(|e| e.0.map(|v| m.ends.near[(v + 0.5) as u8 as usize]));
        let [a, b] = q.map(|q| q.map(|q| m.ends.values[q as usize] as f32));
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
            *picks = x.0.map(|x| m.steps.near[(x as i32).clamp(0, 64) as usize]);
            let w = V(picks.map(|p| m.parts[p as usize & 15]));
            gain = gain + w * ((*along + *along) - w * V::all(long));
        }
        (square.sum() - gain.sum(), q, picks)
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
}
