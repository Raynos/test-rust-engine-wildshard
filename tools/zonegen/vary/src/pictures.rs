//! Other pictures, without unpacking them: the cook writes two kinds of 4 x 4 block, both
//! with the two end colours in known bits. Moving the ends moves every texel between them.

use crate::Rng;
use std::sync::OnceLock;

/// The cook's opaque blocks: 12 steps between two 8-bit colours.
const OPAQUE: u128 = 0x251 | 8 << 13;
/// Its blocks with opacity: 8 steps between two colours in 192 levels.
const ALPHA: u128 = 0x53 | 12 << 13;

/// How a picture's values move: a gain, and a bend that is a curve of its own.
#[derive(Clone, Copy, Debug)]
pub struct Curve {
    pub gain: [f64; 3],
    bend: [(f64, f64, f64); 3],
}
impl Curve {
    pub fn new(r: &mut Rng, gain: [f64; 3], most: f64) -> Self {
        let mut one =
            || (r.range(0.6 * most, most), r.range(0.04, 0.11), r.range(0.0, std::f64::consts::TAU));
        Self { gain, bend: [one(), one(), one()] }
    }
    fn at(&self, k: usize, v: u8) -> i32 {
        let (depth, speed, phase) = self.bend[k];
        let x = v as f64 * self.gain[k];
        (x + depth * (x * speed + phase).sin()).round().clamp(0.0, 255.0) as i32
    }
    /// The first end must keep the smaller sum, or the block means something else.
    fn ends(&self, a: [u8; 3], b: [u8; 3], back: impl Fn(u8) -> u8) -> ([u8; 3], [u8; 3]) {
        let sum = |e: [u8; 3]| e.iter().map(|&v| v as u32).sum::<u32>();
        let move_all = |e: [u8; 3]| [0, 1, 2].map(|k| back(self.at(k, e[k]) as u8));
        let (na, nb) = (move_all(a), move_all(b));
        if sum(na) <= sum(nb) {
            return (na, nb);
        }
        // Rare: both ends move as the first one did, by the same amount.
        let same = [0, 1, 2].map(|k| {
            let d = na[k] as i32 - a[k] as i32;
            d.clamp(-(a[k].min(b[k]) as i32), 255 - a[k].max(b[k]) as i32)
        });
        let add = |e: [u8; 3]| [0, 1, 2].map(|k| back((e[k] as i32 + same[k]) as u8));
        let (na, nb) = (add(a), add(b));
        if sum(na) <= sum(nb) { (na, nb) } else { (nb, nb) }
    }
}

/// Changes every block of a tile. Returns how many blocks were of neither kind.
pub fn vary_tile(tile: &mut [u8], c: &Curve) -> usize {
    let mut other = 0;
    for b in tile.as_chunks_mut::<16>().0 {
        let v = u128::from_le_bytes(*b);
        let new = match v & 0x1_ffff {
            OPAQUE => opaque(v, c),
            ALPHA => alpha(v, c),
            _ => {
                other += (v != 0) as usize;
                v
            }
        };
        *b = new.to_le_bytes();
    }
    other
}

fn opaque(v: u128, c: &Curve) -> u128 {
    let get = |i: usize| (v >> (17 + i * 8)) as u8;
    let (a, b) = c.ends([get(0), get(2), get(4)], [get(1), get(3), get(5)], |v| v);
    let mut out = v & !(((1u128 << 48) - 1) << 17);
    for k in 0..3 {
        out |= (a[k] as u128) << (17 + k * 16) | (b[k] as u128) << (25 + k * 16);
    }
    out
}

fn alpha(v: u128, c: &Curve) -> u128 {
    let mut e = [0u32; 8];
    let end = trits(v, &mut e, None).0;
    let value = |q: u32| level192(q) as u8;
    let near = |v: u8| level192(levels192()[v as usize] as u32) as u8;
    let (a, b) =
        c.ends([value(e[0]), value(e[2]), value(e[4])], [value(e[1]), value(e[3]), value(e[5])], near);
    for k in 0..3 {
        e[k * 2] = levels192()[a[k] as usize] as u32;
        e[k * 2 + 1] = levels192()[b[k] as usize] as u32;
    }
    let written = trits(v, &mut [0; 8], Some(&e)).1;
    (v & !(((1u128 << (end - 17)) - 1) << 17)) | written
}

/// Reads eight numbers of a trit and six bits from bit 17 on, or writes them.
fn trits(v: u128, read: &mut [u32; 8], write: Option<&[u32; 8]>) -> (u32, u128) {
    let (mut at, mut out) = (17, 0u128);
    for (n, five) in read.chunks_mut(5).enumerate() {
        let start = n * 5;
        let packed = write.map(|w| {
            let trit = |i: usize| w.get(start + i).map_or(0, |v| v >> 6) as usize;
            trit_table()[(0..5).rev().fold(0, |n, i| n * 3 + trit(i))] as u32
        });
        let mut t = 0u32;
        for (i, (from, count)) in [(0, 2), (2, 2), (4, 1), (5, 2), (7, 1)].into_iter().enumerate() {
            if i >= five.len() {
                break;
            }
            if let (Some(w), Some(p)) = (write, packed) {
                out |= ((w[start + i] & 63) as u128) << at;
                out |= ((p >> from & ((1 << count) - 1)) as u128) << (at + 6);
            }
            five[i] = (v >> at) as u32 & 63;
            t |= ((v >> (at + 6)) as u32 & ((1 << count) - 1)) << from;
            at += 6 + count;
        }
        let digits = trit_table().iter().position(|&x| x as u32 == t);
        // A short group's missing bits are zero, which another byte may stand for as well.
        let n = digits.unwrap_or_else(|| unpack(t));
        for (i, x) in five.iter_mut().enumerate() {
            *x |= ((n / 3usize.pow(i as u32)) % 3) as u32 * 64;
        }
    }
    (at, out)
}

fn unpack(t: u32) -> usize {
    let t = t as u8;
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
    [t0, t1, t2, t3, t4].iter().rev().fold(0usize, |n, &t| n * 3 + t as usize)
}
/// Eight bits for each way of writing five numbers from 0 to 2, as in crates/cook/src/astc.rs.
fn trit_table() -> &'static [u8; 243] {
    static TABLE: OnceLock<[u8; 243]> = OnceLock::new();
    TABLE.get_or_init(|| {
        let mut out = [0; 243];
        for t in (0..=255u8).rev() {
            out[unpack(t as u32)] = t;
        }
        out
    })
}
fn level192(q: u32) -> u32 {
    let (d, m) = (q >> 6, q & 63);
    let (a, high) = (m & 1, m >> 1);
    let a = a * 0x1ff;
    let t = (d * 5 + (high << 4 | high >> 4)) ^ a;
    (a & 0x80) | (t >> 2)
}
fn levels192() -> &'static [u8; 256] {
    static TABLE: OnceLock<[u8; 256]> = OnceLock::new();
    TABLE.get_or_init(|| {
        std::array::from_fn(|v| (0..192).min_by_key(|&q| level192(q).abs_diff(v as u32)).unwrap_or(0) as u8)
    })
}
