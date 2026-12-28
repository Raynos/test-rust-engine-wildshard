//! Places of copies as whole numbers: `packing::PLACES`. Where a copy stands is told in steps of 1/1024 m, so it is at most
//! half a millimetre from where its maker put it, and each place as its way from the copy before. The copies of a run may
//! lie in any order, so they are put in one where neighbours follow each other.
//!
//! It opens to the same [`Batch`] as the older line form, and nothing behind it knows. Turns, sizes, ranks, light and tint
//! stay as they are, to the bit.

use crate::batch::{Batch, LINE_HEAD, MAX_PLACED, MAX_RUNS, PLACED};
use crate::read::{Error, Result};
use crate::types::{Instance, InstanceRun};
use crate::zone::{join_lanes, split_lanes};
use bytemuck::{cast_slice, cast_slice_mut};

/// The second byte of the line form. 0 is the older one.
pub const WHOLE: u8 = 1;
/// Steps in a metre: a place is a whole number of them, and an `f32` holds each one exactly.
pub const STEPS: f32 = 1024.0;
/// The farthest place from the zone's middle, in metres: three bytes hold the way between any two.
const FAR: f32 = 4096.0;
/// Bytes of a copy: its place, turn, size, rank, light and tint.
const ONE: usize = 9 + 6 + 6 + 2 + 2 + 4;
/// The most bytes that such a list opens to before it is read.
pub const MAX_RAW: usize = LINE_HEAD + MAX_RUNS * size_of::<InstanceRun>() + MAX_PLACED * ONE;

/// Copies near each other get numbers near each other: the bits of x, y and z in turns, in cells of a quarter metre.
fn cell(p: &Instance) -> u64 {
    let of = |v: f32| ((v + FAR) * 4.0).clamp(0.0, 32767.0) as u64;
    let [x, y, z] = p.pos.map(of);
    (0..15).fold(0, |a, k| a | (x >> k & 1) << (3 * k) | (z >> k & 1) << (3 * k + 1) | (y >> k & 1) << (3 * k + 2))
}

impl Batch {
    /// All places in whole steps and the copies of each run in the order that packs best: what [`Batch::write_whole`] writes.
    /// `None` if a copy stands farther out than such a list can say, or if runs share copies.
    pub fn whole(&self) -> Option<Batch> {
        let mut b = self.clone();
        if b.list.iter().any(|p| p.pos.iter().any(|v| v.abs() >= FAR)) {
            return None;
        }
        let mut ends = 0;
        let mut runs: Vec<_> = b.runs.iter().collect();
        runs.sort_by_key(|r| r.first);
        for r in runs {
            if (r.first as usize) < ends {
                return None;
            }
            ends = r.first as usize + r.count as usize;
            b.list.get_mut(r.first as usize..ends)?.sort_by_key(cell);
        }
        // Without a zero below nought, which would come back as nought.
        b.list.iter_mut().for_each(|p| p.pos = p.pos.map(|v| (v * STEPS).round() / STEPS + 0.0));
        Some(b)
    }

    /// Appends the line form of a list whose places are whole steps. An error for any other.
    pub fn write_whole(&self, out: &mut Vec<u8>) -> Result<()> {
        self.check()?;
        let n = |n: usize| (n as u16).to_le_bytes();
        let (r, l, m) = (n(self.runs.len()), n(self.list.len()), self.mover.to_le_bytes());
        out.extend([PLACED, WHOLE, r[0], r[1], l[0], l[1], 0, 0, m[0], m[1], m[2], m[3]]);
        split_lanes(cast_slice(&self.runs), size_of::<InstanceRun>(), out);
        for k in 0..3 {
            let mut ways = Vec::with_capacity(self.list.len());
            let mut before = 0;
            for p in &self.list {
                let v = p.pos[k] * STEPS;
                if v.fract() != 0.0 || v.abs() >= FAR * STEPS {
                    return Err(Error::Bad("a place that isn't a whole step"));
                }
                let d = v as i32 - before;
                ways.push(((d << 1) ^ (d >> 31)) as u32);
                before = v as i32;
            }
            (0..3).for_each(|b| out.extend(ways.iter().map(|w| (w >> (8 * b)) as u8)));
        }
        let mut short = |of: &dyn Fn(&Instance) -> u16| (0..2).for_each(|b| out.extend(self.list.iter().map(|p| (of(p) >> (8 * b)) as u8)));
        (0..3).for_each(|k| short(&|p| p.rot[k] as u16));
        (0..3).for_each(|k| short(&|p| p.scale[k]));
        short(&|p| p.rank);
        (0..2).for_each(|k| out.extend(self.list.iter().map(|p| p.light[k])));
        (0..4).for_each(|k| out.extend(self.list.iter().map(|p| p.tint[k])));
        Ok(())
    }

    /// What stands behind the head of such a list.
    pub(crate) fn read_whole(&mut self, rest: &[u8], runs: usize, list: usize) -> Result<()> {
        const SHORT: Error = Error::Short("placements");
        let (a, mut b) = rest.split_at_checked(runs * size_of::<InstanceRun>()).ok_or(SHORT)?;
        if b.len() != list * ONE {
            return Err(SHORT);
        }
        self.runs.clear();
        self.runs.resize(runs, InstanceRun::default());
        join_lanes(a, size_of::<InstanceRun>(), cast_slice_mut(&mut self.runs));
        self.list.clear();
        self.list.resize(list, Instance::default());
        let mut take = |lanes: usize| {
            let (one, more) = b.split_at(lanes * list);
            b = more;
            one
        };
        for k in 0..3 {
            let l = take(3);
            let mut at = 0i32;
            for (i, p) in self.list.iter_mut().enumerate() {
                let w = u32::from_le_bytes([l[i], l[list + i], l[2 * list + i], 0]);
                // Three bytes at most each time, and 8,192 times: no sum leaves an i32's range by more than it wraps.
                at = at.wrapping_add((w >> 1) as i32 ^ -((w & 1) as i32));
                if at.unsigned_abs() >= (FAR * STEPS) as u32 {
                    return Err(Error::Bad("a place outside every zone"));
                }
                p.pos[k] = at as f32 / STEPS;
            }
        }
        for k in 0..7 {
            let l = take(2);
            for (i, p) in self.list.iter_mut().enumerate() {
                let v = u16::from_le_bytes([l[i], l[list + i]]);
                match k {
                    0..3 => p.rot[k] = v as i16,
                    3..6 => p.scale[k - 3] = v,
                    _ => p.rank = v,
                }
            }
        }
        for k in 0..6 {
            for (p, v) in self.list.iter_mut().zip(take(1)) {
                if k < 2 { p.light[k] = *v } else { p.tint[k - 2] = *v }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn many(n: usize) -> Batch {
        let mut dice = 7u32;
        let mut next = move || {
            dice = dice.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (dice >> 8) as f32 / (1 << 24) as f32
        };
        let list = (0..n)
            .map(|i| Instance {
                pos: [next() * 540.0 - 270.0, next() * 300.0 - 20.0, next() * 540.0 - 270.0],
                rot: [(next() * 60_000.0 - 30_000.0) as i16, -7, i as i16],
                rank: (next() * 65_535.0) as u16,
                scale: [15_360, (next() * 20_000.0) as u16, 31_743],
                light: [i as u8, 200],
                tint: [1, 2, i as u8, 255],
            })
            .collect();
        let cut = (n / 3) as u16;
        let run = |first, count, model| InstanceRun { model, first, count, thin_from: 40.0, gone_at: 90.0, ..Default::default() };
        Batch { mover: -1, runs: vec![run(0, cut, 5), run(cut, n as u16 - cut, 9)], list }
    }

    #[test]
    fn every_copy_comes_back_within_half_a_millimetre() {
        for n in [0, 1, 2, 700, MAX_PLACED] {
            let was = many(n);
            let whole = was.whole().unwrap();
            let mut line = vec![];
            whole.write_whole(&mut line).unwrap();
            assert!(line.len() <= MAX_RAW);
            let mut got = Batch::default();
            got.read_line(&line).unwrap();
            assert_eq!(got, whole);
            // Whoever stood in a run stands in it still, with all that is his.
            let rest = |p: &Instance| (p.rank, p.rot, p.scale, p.light, p.tint);
            for r in &was.runs {
                let of = |b: &Batch| {
                    let mut l = b.list[r.first as usize..][..r.count as usize].to_vec();
                    l.sort_by_key(rest);
                    l
                };
                for (a, b) in of(&was).iter().zip(&of(&got)) {
                    assert_eq!(rest(a), rest(b));
                    assert!((0..3).all(|k| (a.pos[k] - b.pos[k]).abs() <= 0.5 / STEPS + 2e-5), "{a:?} {b:?}");
                }
            }
        }
    }

    #[test]
    fn a_list_that_is_cut_or_made_up_is_refused() {
        let mut line = vec![];
        many(50).whole().unwrap().write_whole(&mut line).unwrap();
        let mut b = Batch::default();
        (0..line.len()).for_each(|n| assert!(b.read_line(&line[..n]).is_err(), "{n}"));
        let at = LINE_HEAD + 2 * size_of::<InstanceRun>();
        for i in 0..line.len() {
            let mut bad = line.clone();
            bad[i] = !bad[i];
            // Never a fault, and never a place outside.
            if b.read_line(&bad).is_ok() {
                assert!(b.list.iter().all(|p| p.pos.iter().all(|v| v.abs() < FAR)));
            }
        }
        line[at + 2 * 50] = 0xff;
        assert!(b.read_line(&line).is_err(), "far outside");
    }

    #[test]
    fn what_it_cannot_say_stays_in_the_older_form() {
        assert!(many(9).write_whole(&mut vec![]).is_err(), "places between two steps");
        let mut b = many(9);
        b.list[3].pos[0] = 5000.0;
        assert!(b.whole().is_none());
        let mut b = many(9);
        b.runs[1].first = 1;
        assert!(b.whole().is_none(), "two runs with the same copies");
    }
}
