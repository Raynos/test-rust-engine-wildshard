//! BC7 blocks out of texels, for cards that can't read ASTC: those of desktop computers. The size is the same, 16 bytes
//! for 4 x 4 texels, and so are the lines that [`super::astc`] looks for.
//!
//! Two of BC7's eight modes are enough for what those hold. Mode 6 is one line through all four channels with 16
//! steps. Mode 5 has a scale of its own for one channel, and 4 steps on each.
//!
//! Only `+ - * /` and `sqrt`, so every machine makes the same blocks.

use super::astc::{Block, Fit, Reader, Texels, V, Way};
use crate::PAGE_SIZE;
use crate::read::Result;
use std::sync::OnceLock;

/// The number of the nearest step, for each 64th.
const fn near<const N: usize>(steps: [u8; N]) -> [u8; 65] {
    let (mut out, mut at) = ([0; 65], 0);
    while at < 65 {
        let mut i = 1;
        while i < N {
            if steps[i].abs_diff(at as u8) < steps[out[at] as usize].abs_diff(at as u8) {
                out[at] = i as u8;
            }
            i += 1;
        }
        at += 1;
    }
    out
}
const fn parts<const N: usize>(steps: [u8; N]) -> [f32; 16] {
    let (mut out, mut i) = ([0.0; 16], 0);
    while i < N {
        out[i] = steps[i] as f32 / 64.0;
        i += 1;
    }
    out
}

const SIXTEEN: [u8; 16] = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
const FOUR: [u8; 4] = [0, 21, 43, 64];
const PARTS: [[f32; 16]; 2] = [parts(SIXTEEN), parts(FOUR)];
const NEAR: [[u8; 65]; 2] = [near(SIXTEEN), near(FOUR)];

/// Mode 6. Each end has 7 bits a channel and one more, the lowest, for all of its channels.
struct One {
    alpha: bool,
}
impl Way for One {
    #[inline(always)]
    fn dual(&self) -> bool {
        false
    }
    #[inline(always)]
    fn alpha(&self) -> bool {
        self.alpha
    }
    #[inline(always)]
    fn parts(&self) -> &[f32; 16] {
        &PARTS[0]
    }
    #[inline(always)]
    fn step(&self, at: usize) -> u8 {
        NEAR[0][at]
    }
    #[inline(always)]
    fn round(&self, ends: [V; 2], _: bool) -> [[u8; 4]; 2] {
        ends.map(|e| {
            let with = |low: i32| e.0.map(|v| ((v - low as f32) * 0.5 + 0.5).clamp(0.0, 127.0) as i32 * 2 + low);
            let odd = with(1);
            // 255 is odd, and what is opaque stays so.
            if !self.alpha {
                return odd.map(|v| v as u8);
            }
            let even = with(0);
            let off = |q: [i32; 4]| {
                let d = V(q.map(|q| q as f32)) - e;
                (d * d).sum()
            };
            if off(even) < off(odd) { even } else { odd }.map(|v| v as u8)
        })
    }
    #[inline(always)]
    fn value(&self, end: u8) -> f32 {
        end as f32
    }
}

/// Mode 5: 8 bits for the ends of the channel that is alone, and 7 for the others.
struct Two {
    alpha: bool,
}
impl Way for Two {
    #[inline(always)]
    fn dual(&self) -> bool {
        true
    }
    #[inline(always)]
    fn alpha(&self) -> bool {
        self.alpha
    }
    #[inline(always)]
    fn parts(&self) -> &[f32; 16] {
        &PARTS[1]
    }
    #[inline(always)]
    fn step(&self, at: usize) -> u8 {
        NEAR[1][at]
    }
    #[inline(always)]
    fn round(&self, ends: [V; 2], alone: bool) -> [[u8; 4]; 2] {
        ends.map(|e| {
            e.0.map(|v| {
                if alone {
                    return (v + 0.5) as u8;
                }
                let q = (v * (127.0 / 255.0) + 0.5).clamp(0.0, 127.0) as u8;
                q << 1 | q >> 6
            })
        })
    }
    #[inline(always)]
    fn value(&self, end: u8) -> f32 {
        end as f32
    }
}

/// The two ends of 8 bits, of 7 that count, whose first step of mode 5 is just this number. There are such for all 256.
const FLAT: [[u8; 2]; 256] = {
    let (mut out, mut v) = ([[0; 2]; 256], 0);
    while v < 256 {
        let mut i = 0;
        while i < 25 {
            // Two to each side of where it lies itself.
            let (a, b) = (v / 2 + i / 5, v / 2 + i % 5);
            if a >= 2 && b >= 2 && a < 130 && b < 130 {
                let (a, b) = ((a - 2) << 1 | (a - 2) >> 6, (b - 2) << 1 | (b - 2) >> 6);
                if (a * 43 + b * 21 + 32) >> 6 == v {
                    out[v] = [a as u8, b as u8];
                }
            }
            i += 1;
        }
        v += 1;
    }
    out
};
/// One colour for all, to the last bit.
fn flat(color: V) -> [u8; 16] {
    let color = color.0.map(|v| (v + 0.5) as u8);
    let mut ends = [0, 1].map(|i| color.map(|v| FLAT[v as usize][i]));
    ends.iter_mut().for_each(|e| e[3] = color[3]);
    write_two(Fit { error: 0.0, ends, picks: [[1; 16]; 2] }, true, 3)
}

#[derive(Default)]
struct Bits {
    v: u128,
    n: u32,
}
impl Bits {
    #[inline(always)]
    fn put(&mut self, v: u8, n: u32) {
        self.v |= (v as u128) << self.n;
        self.n += n;
    }
    /// The first texel's step has one bit less: it has to be in the lower half.
    #[inline(always)]
    fn steps(&mut self, picks: &[u8; 16], bits: u32) {
        let all = picks.iter().rev().fold(0u64, |all, p| all << bits | *p as u64);
        let (first, rest) = (all & ((1 << (bits - 1)) - 1), all >> bits);
        self.v |= ((first | rest << (bits - 1)) as u128) << self.n;
        self.n += 16 * bits - 1;
    }
}

/// Turns one of a block's lines round if its first texel is in the upper half.
#[inline(always)]
fn turn(fit: &mut Fit, plane: usize, most: u8, has: impl Fn(usize) -> bool) {
    if fit.picks[plane][0] <= most / 2 {
        return;
    }
    let [a, b] = &mut fit.ends;
    for k in (0..4).filter(|k| has(*k)) {
        std::mem::swap(&mut a[k], &mut b[k]);
    }
    fit.picks[plane].iter_mut().for_each(|p| *p = most - *p);
}

fn write_one(mut fit: Fit, alpha: bool) -> [u8; 16] {
    if !alpha {
        (fit.ends[0][3], fit.ends[1][3]) = (255, 255);
    }
    turn(&mut fit, 0, 15, |_| true);
    let [a, b] = fit.ends;
    let mut out = Bits::default();
    out.put(1 << 6, 7);
    for (a, b) in a.into_iter().zip(b) {
        out.put(a >> 1, 7);
        out.put(b >> 1, 7);
    }
    out.put(a[3] & 1, 1);
    out.put(b[3] & 1, 1);
    out.steps(&fit.picks[0], 4);
    out.v.to_le_bytes()
}

/// `alone`: the channel with steps of its own. It is written in the place of the fourth.
fn write_two(mut fit: Fit, alpha: bool, alone: usize) -> [u8; 16] {
    if !alpha {
        (fit.ends[0][3], fit.ends[1][3]) = (255, 255);
    }
    turn(&mut fit, 0, 3, |k| k != alone);
    turn(&mut fit, 1, 3, |k| k == alone);
    fit.ends.iter_mut().for_each(|e| e.swap(alone, 3));
    let [a, b] = fit.ends;
    let mut out = Bits::default();
    out.put(1 << 5, 6);
    out.put((alone as u8 + 1) & 3, 2);
    for k in 0..3 {
        out.put(a[k] >> 1, 7);
        out.put(b[k] >> 1, 7);
    }
    out.put(a[3], 8);
    out.put(b[3], 8);
    out.steps(&fit.picks[0], 2);
    out.steps(&fit.picks[1], 2);
    out.v.to_le_bytes()
}

/// As [`super::astc::Maker::block`]: texels are 0 to 255, and with `edges` a fourth channel of just 0 or 255 stays so.
pub fn block(texels: &Texels, edges: bool) -> [u8; 16] {
    let b = Block::new(texels);
    let alpha = b.alpha;
    if (0..4).map(|k| b.spread[k].0[k]).sum::<f32>() < 1.0 {
        return flat(V(b.mean));
    }
    let (one, two) = (One { alpha }, Two { alpha });
    if edges && alpha && b.spread[3].0[3] > 0.5 && b.ends_somewhere() {
        let (line, apart) = (b.fit(&one, 0, 0), b.fit(&two, 3, 1));
        return if b.edge_off(&one, &line, 0) <= 2.0 && line.error <= apart.error {
            write_one(line, alpha)
        } else {
            write_two(apart, alpha, 3)
        };
    }
    let line = b.fit(&one, 0, 9);
    // Off by half a step a texel is good enough.
    if line.error <= 8.0 {
        return write_one(line, alpha);
    }
    let (alone, least) = b.apart(&b.spread.map(|r| r * r));
    if least < line.error {
        let apart = b.fit(&two, alone, 9);
        if apart.error < line.error {
            return write_two(apart, alpha, alone);
        }
    }
    write_one(line, alpha)
}

/// A tile that the file holds as ASTC blocks, for a card that reads BC7.
pub fn from_astc(tile: &[u8], to: &mut Vec<u8>) -> Result<()> {
    static READER: OnceLock<Reader> = OnceLock::new();
    let reader = READER.get_or_init(Reader::new);
    to.clear();
    to.reserve(PAGE_SIZE);
    for b in tile.as_chunks::<16>().0 {
        // The cook doesn't hold on to edges in these either: it takes what is nearest.
        to.extend(block(&reader.texels(b)?, false));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::astc::{Careful, Maker};
    use super::*;

    fn dice(mut seed: u32) -> impl FnMut(u32) -> u32 {
        move |n| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 8) % n
        }
    }
    /// A decoder that isn't ours says what a block holds, by channel and row.
    fn held(block: &[u8; 16]) -> Texels {
        let mut out = [0; 16];
        texture2ddecoder::decode_bc7_block(block, &mut out);
        let of = |v: u32, k: usize| v.to_le_bytes()[[2, 1, 0, 3][k]] as f32;
        std::array::from_fn(|k| std::array::from_fn(|y| std::array::from_fn(|x| of(out[y * 4 + x], k))))
    }
    fn held_by_astc(block: &[u8; 16]) -> Texels {
        let mut out: Texels = [[[0.0; 4]; 4]; 4];
        let ok = astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
            (0..4).for_each(|k| out[k][y as usize][x as usize] = c[k] as f32);
        });
        assert!(ok, "the decoder refused a block");
        out
    }
    fn off(a: &Texels, b: &Texels) -> f32 {
        let pairs = a.as_flattened().as_flattened().iter().zip(b.as_flattened().as_flattened());
        pairs.map(|(a, b)| (a - b) * (a - b)).sum()
    }

    /// From faint to strong, from one thing in all channels to four that have nothing to do with each other, and with
    /// opacity or without. In the sum they are no further off than ASTC's, and none is much worse.
    #[test]
    fn blocks_are_as_near_as_those_of_astc() {
        let (m, mut next) = (Maker::new(), dice(3));
        let (mut ours, mut theirs, mut modes) = (0.0, 0.0, [0; 2]);
        for i in 0..20_000 {
            let mut texels: Texels = [[[0.0; 4]; 4]; 4];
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
            let made = block(&texels, false);
            modes[(made[0].trailing_zeros() == 5) as usize] += 1;
            let is = held(&made);
            if i % 2 == 0 {
                assert!(is[3] == [[255.0; 4]; 4], "{i}: what is opaque isn't any more");
            }
            let (a, b) = (off(&is, &texels), off(&held_by_astc(&m.block(&texels, false)), &texels));
            assert!(a.sqrt() <= b.sqrt() * 1.75 + 8.0, "{i}: {a} after {b}, {texels:?}");
            (ours, theirs) = (ours + a, theirs + b);
        }
        assert!(ours < theirs, "{ours} after {theirs}");
        assert!(modes.iter().all(|n| *n > 1000), "{modes:?}");
    }

    /// Mode 6 alone would be off by one or two for every other number.
    #[test]
    fn one_colour_stays_as_it_is() {
        for v in 0..=255u8 {
            let color = [v, v.wrapping_add(77), 255 - v, v ^ 0x5a].map(|v| v as f32);
            for edges in [false, true] {
                let texels: Texels = color.map(|v| [[v; 4]; 4]);
                assert_eq!(held(&block(&texels, edges)), texels, "{v}");
            }
        }
    }

    /// Where something ends, it ends.
    #[test]
    fn edges_stay_edges() {
        let mut next = dice(5);
        for i in 0..20_000 {
            let mut texels: Texels = [[[0.0; 4]; 4]; 4];
            let wide = [1, 30, 256][i % 3];
            for t in 0..16 {
                for channel in &mut texels[..3] {
                    channel[t / 4][t % 4] = next(wide) as f32;
                }
                texels[3][t / 4][t % 4] = [0, 255, next(256), 0][next(3 + (i % 2) as u32) as usize] as f32;
            }
            let is = held(&block(&texels, true));
            for (is, v) in is[3].as_flattened().iter().zip(texels[3].as_flattened()) {
                assert!(*v != 0.0 && *v != 255.0 || (is - v).abs() <= 4.0, "{i}: {is} was {v}, {texels:?}");
            }
        }
    }

    /// Every kind of block that a cook writes is read as a decoder that isn't ours reads it.
    #[test]
    fn astc_is_read_as_it_is() {
        let (careful, reader, mut next) = (Careful::new(), Reader::new(), dice(7));
        let mut seen = std::collections::BTreeSet::new();
        for i in 0..20_000 {
            let (wide, own) = ([12, 60, 256][i % 3], next(5));
            let mut texels: Texels = [[[0.0; 4]; 4]; 4];
            for t in 0..16 {
                let all = next(wide);
                for (k, c) in texels.iter_mut().enumerate().take(3 + i % 2) {
                    c[t / 4][t % 4] = if own == 4 || own == k as u32 { next(wide) } else { all } as f32;
                }
            }
            if i % 2 == 0 {
                texels[3] = [[255.0; 4]; 4];
            }
            let (block, _) = careful.block(&texels, [1.0; 4]);
            seen.insert(u16::from_le_bytes([block[0], block[1]]) & 0x7ff);
            let (is, was) = (reader.texels(&block).expect("a block of ours"), held_by_astc(&block));
            for (a, b) in is.as_flattened().as_flattened().iter().zip(was.as_flattened().as_flattened()) {
                assert!((a - b).abs() <= 1.0, "{i}: {is:?} is not {was:?}");
            }
        }
        assert!(seen.len() >= 8, "{seen:x?}");
        // One colour for all.
        let flat = [0xfc, 0xfd, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 0x80, 255, 255];
        let is = reader.texels(&flat).unwrap();
        assert!((is[0][0][0], is[1][3][3], is[3][2][1]) == (255.0, 0.0, 255.0) && (is[2][0][0] - 127.5).abs() < 0.1);
        assert!(reader.texels(&[0; 16]).is_err() && reader.texels(&[0xff; 16]).is_err());
        let mut tile = vec![];
        from_astc(&flat.repeat(1024), &mut tile).unwrap();
        assert!(tile.len() == PAGE_SIZE && held(tile.first_chunk().unwrap())[0] == [[255.0; 4]; 4]);
    }
}
