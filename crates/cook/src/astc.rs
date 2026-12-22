//! An ASTC encoder for 4 x 4 blocks of plain 8-bit colour. Every block is one line through
//! colour space: opaque blocks get 8-bit ends and 12 steps along it, blocks with opacity
//! get ends in 192 levels and 8 steps. That is a small part of what ASTC can do, but it is
//! simple, always the same, and close to the best for painted game textures.

use glam::Vec4;
use std::sync::OnceLock;

type Block = [[u8; 4]; 16];

/// Eight bits for each way of writing five numbers from 0 to 2.
fn trit_table() -> &'static [u8; 243] {
    static TABLE: OnceLock<[u8; 243]> = OnceLock::new();
    TABLE.get_or_init(|| {
        let mut out = [0; 243];
        for t in (0..=255u8).rev() {
            let bit = |v: u8, i: u8| v >> i & 1;
            let (c, t3, t4);
            if t >> 2 & 7 == 7 {
                c = (t >> 5) << 2 | t & 3;
                (t3, t4) = (2, 2);
            } else {
                c = t & 31;
                (t3, t4) = if t >> 5 & 3 == 3 { (bit(t, 7), 2) } else { (t >> 5 & 3, bit(t, 7)) };
            }
            let (t0, t1, t2) = if c & 3 == 3 {
                (bit(c, 3) << 1 | bit(c, 2) & !bit(c, 3) & 1, bit(c, 4), 2)
            } else if c >> 2 & 3 == 3 {
                (c & 3, 2, 2)
            } else {
                (bit(c, 1) << 1 | bit(c, 0) & !bit(c, 1) & 1, c >> 2 & 3, bit(c, 4))
            };
            let n = [t0, t1, t2, t3, t4].iter().rev().fold(0usize, |n, &t| n * 3 + t as usize);
            out[n] = t;
        }
        out
    })
}

#[derive(Default)]
struct Bits {
    v: u128,
    n: u32,
}
impl Bits {
    fn put(&mut self, value: u32, count: u32) {
        self.v |= (value as u128 & ((1 << count) - 1)) << self.n;
        self.n += count;
    }
    /// Numbers made of a trit and `bits` plain bits, five at a time.
    fn put_trits(&mut self, list: &[u32], bits: u32) {
        for five in list.chunks(5) {
            let at = |i: usize| five.get(i).copied().unwrap_or(0);
            let n = (0..5).rev().fold(0, |n, i| n * 3 + (at(i) >> bits) as usize);
            let t = trit_table()[n] as u32;
            // What is left of a short last group is simply not written.
            for (i, (from, count)) in [(0, 2), (2, 2), (4, 1), (5, 2), (7, 1)].into_iter().enumerate()
            {
                if i < five.len() {
                    self.put(at(i), bits);
                    self.put(t >> from, count);
                }
            }
        }
    }
}

/// A trit-and-bits number as the decoder sees it.
fn blend_trit(d: u32, a: u32, b: u32, c: u32, low: u32, keep: u32) -> u32 {
    let t = (d * c + b) ^ a;
    (a & keep) | (t >> low)
}

/// The 12 steps along the line, 0 to 64, and the number that stands for each.
fn steps12() -> [(u32, u32); 12] {
    std::array::from_fn(|i| {
        let q = i as u32;
        let (d, bits) = (q >> 2, q & 3);
        let (a, b) = (bits & 1, bits >> 1);
        let v = blend_trit(d, a * 0x7f, b * 0b100_0101, 23, 2, 0x20);
        (v + (v > 32) as u32, q)
    })
}
fn steps8() -> [(u32, u32); 8] {
    std::array::from_fn(|i| {
        let v = i as u32 * 9;
        (v + (v > 32) as u32, i as u32)
    })
}
/// The value each of 192 levels stands for.
fn level192(q: u32) -> u32 {
    let (d, m) = (q >> 6, q & 63);
    let (a, high) = (m & 1, m >> 1);
    blend_trit(d, a * 0x1ff, high << 4 | high >> 4, 5, 2, 0x80)
}
fn levels192() -> &'static [u8; 256] {
    static TABLE: OnceLock<[u8; 256]> = OnceLock::new();
    TABLE.get_or_init(|| {
        std::array::from_fn(|v| {
            (0..192).min_by_key(|&q| level192(q).abs_diff(v as u32)).unwrap_or(0) as u8
        })
    })
}

struct Fit {
    ends: [[u8; 4]; 2],
    /// Which step each texel takes.
    picks: [u8; 16],
    error: f32,
}

/// Rounds the ends as the file will hold them, then finds the best step for each texel.
fn try_ends(texels: &[Vec4; 16], ends: [Vec4; 2], alpha: bool, steps: &[(u32, u32)]) -> Fit {
    let stored = ends.map(|e| {
        let e = e.clamp(Vec4::ZERO, Vec4::splat(255.0)).round().to_array().map(|v| v as u8);
        if alpha { e.map(|v| level192(levels192()[v as usize] as u32) as u8) } else { e }
    });
    let [a, b] = stored.map(|e| Vec4::from_array(e.map(f32::from)));
    let line: Vec<Vec4> = steps.iter().map(|s| a + (b - a) * (s.0 as f32 / 64.0)).collect();
    let mut fit = Fit { ends: stored, picks: [0; 16], error: 0.0 };
    for (t, pick) in texels.iter().zip(&mut fit.picks) {
        let mut best = f32::MAX;
        for (i, p) in line.iter().enumerate() {
            let d = (*p - *t).length_squared();
            if d < best {
                (best, *pick) = (d, i as u8);
            }
        }
        fit.error += best;
    }
    fit
}

pub fn encode(block: &Block) -> [u8; 16] {
    let alpha = block.iter().any(|t| t[3] != 255);
    let texels: [Vec4; 16] = std::array::from_fn(|i| Vec4::from_array(block[i].map(f32::from)));
    let (s12, s8) = (steps12(), steps8());
    let steps: &[(u32, u32)] = if alpha { &s8 } else { &s12 };

    // The line that fits best goes through the mean, along the way colours vary most.
    let mean = texels.iter().sum::<Vec4>() / 16.0;
    let mut dir = texels
        .iter()
        .map(|t| *t - mean)
        .max_by(|a, b| a.length_squared().total_cmp(&b.length_squared()))
        .unwrap_or(Vec4::ZERO);
    for _ in 0..8 {
        let next: Vec4 = texels.iter().map(|t| (*t - mean) * (*t - mean).dot(dir)).sum();
        dir = next.normalize_or_zero();
    }
    let (mut low, mut high) = (0f32, 0f32);
    for t in &texels {
        let d = (*t - mean).dot(dir);
        (low, high) = (low.min(d), high.max(d));
    }
    let mut fit = try_ends(&texels, [mean + dir * low, mean + dir * high], alpha, steps);
    // Given the steps, the best ends follow from least squares. Given those, steps again.
    for _ in 0..3 {
        let (mut aa, mut ab, mut bb) = (0.0, 0.0, 0.0);
        let (mut ta, mut tb) = (Vec4::ZERO, Vec4::ZERO);
        for (t, &p) in texels.iter().zip(&fit.picks) {
            let b = steps[p as usize].0 as f32 / 64.0;
            let a = 1.0 - b;
            aa += a * a;
            ab += a * b;
            bb += b * b;
            ta += *t * a;
            tb += *t * b;
        }
        let det = aa * bb - ab * ab;
        if det.abs() < 1e-4 {
            break;
        }
        let ends = [(ta * bb - tb * ab) / det, (tb * aa - ta * ab) / det];
        let next = try_ends(&texels, ends, alpha, steps);
        if next.error >= fit.error {
            break;
        }
        fit = next;
    }

    // The first end must have the smaller sum, or the decoder reads them another way.
    let sum = |e: [u8; 4]| e[..3].iter().map(|&v| v as u32).sum::<u32>();
    let mut picks = fit.picks.map(|p| steps[p as usize]);
    if sum(fit.ends[0]) > sum(fit.ends[1]) {
        fit.ends.swap(0, 1);
        for p in &mut picks {
            let turned = 64 - p.0;
            *p = *steps.iter().find(|s| s.0 == turned).unwrap_or(p);
        }
    }
    let [a, b] = fit.ends;
    let mut out = Bits::default();
    // Block size 4 x 4 with 8 or 12 steps; one set of ends; RGB or RGBA.
    out.put(if alpha { 0x53 } else { 0x251 }, 11);
    out.put(0, 2);
    out.put(if alpha { 12 } else { 8 }, 4);
    let mut weights = Bits::default();
    let numbers = picks.map(|p| p.1);
    if alpha {
        let list: Vec<u32> =
            (0..4).flat_map(|k| [a[k], b[k]]).map(|v| levels192()[v as usize] as u32).collect();
        out.put_trits(&list, 6);
        for n in numbers {
            weights.put(n, 3);
        }
    } else {
        for k in 0..3 {
            out.put(a[k] as u32, 8);
            out.put(b[k] as u32, 8);
        }
        weights.put_trits(&numbers, 2);
    }
    // Steps are read from the far end of the block, backwards.
    (out.v | weights.v.reverse_bits()).to_le_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::prove::Rng;

    fn decode(b: &[u8; 16]) -> Block {
        let mut out = [[0; 4]; 16];
        let ok = astc_decode::astc_decode_block(b, astc_decode::Footprint::new(4, 4), |x, y, c| {
            out[(y * 4 + x) as usize] = c;
        });
        assert!(ok, "the decoder refused a block");
        out
    }
    fn worst(a: &Block, b: &Block) -> u8 {
        a.iter().flatten().zip(b.iter().flatten()).map(|(a, b)| a.abs_diff(*b)).max().unwrap_or(0)
    }

    /// Blocks that lie on a line must come back almost exactly. This goes wrong at once if
    /// a single bit is in the wrong place.
    #[test]
    fn an_independent_decoder_agrees() {
        let mut rng = Rng(8);
        for i in 0..4000 {
            let alpha = i % 2 == 1;
            let mut end = || std::array::from_fn::<f32, 4, _>(|_| rng.range(0.0, 255.0));
            let (mut a, mut b) = (Vec4::from_array(end()), Vec4::from_array(end()));
            if !alpha {
                (a.w, b.w) = (255.0, 255.0);
            }
            let block: Block = std::array::from_fn(|_| {
                a.lerp(b, rng.unit()).round().to_array().map(|v| v as u8)
            });
            let off = worst(&block, &decode(&encode(&block)));
            // Half a step of 8 or 12 along a line up to 255 long, and rounding.
            assert!(off <= if alpha { 22 } else { 15 }, "block {i}: off by {off}");
        }
    }

    #[test]
    fn plain_blocks_are_exact() {
        for v in 0..=255u8 {
            let c = [v, 255 - v, v / 2, 255];
            assert!(worst(&[c; 16], &decode(&encode(&[c; 16]))) == 0, "{c:?}");
        }
    }
}
