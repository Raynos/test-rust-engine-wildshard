//! Which blocks of the maps of plant fields the card holds: those that the plants' reach will soon touch.

use std::ops::RangeInclusive;

use format::field::{FieldRow, TILE};
use gpu::rows::{FIELD_BLOCK, FIELD_BLOCK_WORDS, NONE};

use crate::maps::{self, CutMap};

/// Samples from the start of one block to the start of the next.
const STEP: [u32; 2] = [FIELD_BLOCK[0] - 1, FIELD_BLOCK[1] - 1];
const BLOCK_BYTES: u32 = FIELD_BLOCK_WORDS * 4;

/// Metres beyond the plants' reach within which blocks are loaded: eight tenths of a second at
/// 100 m/s.
const AHEAD: f32 = 80.0;
/// And so many more metres until one is given back, so that nobody loads it again and again by
/// walking up and down.
const KEEP: f32 = 24.0;

/// A block that is not on the card.
pub const AWAY: u32 = NONE;
/// One that is on its way there.
pub const COMES: u32 = NONE - 1;

/// Whether plants may be drawn from it.
pub fn is_here(block: u32) -> bool {
    block < COMES
}

/// How many bytes some blocks of a map are. `None` if it has no such block, or they aren't in order.
pub fn bytes_of(map: &CutMap, which: &[u32]) -> Option<u32> {
    let all = map.bytes() / BLOCK_BYTES;
    let good = which.is_sorted_by(|a, b| a < b) && which.last().is_none_or(|&n| n < all);
    good.then_some(which.len() as u32 * BLOCK_BYTES)
}

/// Hands them over, one after another. (`maps.rs` stays as it is, because `world.kinds` goes by its
/// fingerprint.)
pub fn pack_some(map: &CutMap, which: &[u32], out: &mut dyn FnMut(&[u8])) {
    let (mut n, mut left) = (0, which.iter().peekable());
    map.pack(&mut |block| {
        if left.next_if_eq(&&n).is_some() {
            out(block);
        }
        n += 1;
    });
}

/// Metres from a place in the zone, along the ground, to where the block's samples lie.
fn away(f: &FieldRow, n: u32, at: [f32; 2]) -> f32 {
    let cols = maps::grid([f.w, f.h])[0];
    let (block, ends) = ([n % cols, n / cols], [f.w, f.h]);
    let [x, z] = [0, 1].map(|i| {
        let first = block[i] * STEP[i];
        let last = (first + STEP[i]).min(ends[i] - 1);
        let [from, to] = [first, last].map(|s| f.origin[i] + s as f32 * f.step);
        (from - at[i]).max(at[i] - to).max(0.0)
    });
    x.hypot(z)
}

/// The blocks that hold what plants of one tile stand between, along x and along z.
fn of_tile(f: &FieldRow, tile: [i32; 2]) -> [RangeInclusive<u32>; 2] {
    let ends = [f.w, f.h];
    [0, 1].map(|i| {
        let at = |t: i32| {
            let sample = (t as f32 * TILE - f.origin[i]) / f.step;
            // The last sample starts no square of its own.
            (sample.max(0.0) as u32).min(ends[i].saturating_sub(2)) / STEP[i]
        };
        at(tile[i])..=at(tile[i] + 1)
    })
}

/// Whether the card has everything that a tile's plants stand on. `blocks` are the field's.
pub fn has_tile(f: &FieldRow, blocks: &[u32], tile: [i32; 2]) -> bool {
    let cols = maps::grid([f.w, f.h])[0];
    let [xs, zs] = of_tile(f, tile);
    zs.into_iter()
        .all(|z| (xs.clone()).all(|x| is_here(blocks[(z * cols + x) as usize])))
}

/// What to do about the blocks of a kind's fields, which stand in `blocks` one field after another.
/// `eyes` are the places of the camera in each zone of the kind near it. The first list says which to
/// give back, the second which to load, the nearest first.
pub fn moves(fields: &[FieldRow], blocks: &[u32], eyes: &[[f32; 2]]) -> [Vec<u32>; 2] {
    let (mut gone, mut wanted) = (Vec::new(), Vec::new());
    let mut first = 0;
    for f in fields {
        let count = maps::blocks([f.w, f.h]);
        for n in 0..count {
            let from = eyes.iter().map(|&at| away(f, n, at));
            let beyond = from.fold(f32::INFINITY, f32::min) - f.reach;
            let block = blocks[(first + n) as usize];
            if is_here(block) && beyond > AHEAD + KEEP {
                gone.push(first + n);
            } else if block == AWAY && beyond <= AHEAD {
                wanted.push((beyond, first + n));
            }
        }
        first += count;
    }
    wanted.sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
    [gone, wanted.into_iter().map(|w| w.1).collect()]
}

/// Whether the card may hold each block, one field after another, with the camera at this place in the zone.
pub fn held(fields: &[FieldRow], eye: [f32; 2]) -> impl Iterator<Item = bool> {
    let blocks = fields.iter().flat_map(|f| (0..maps::blocks([f.w, f.h])).map(move |n| (f, n)));
    blocks.map(move |(f, n)| away(f, n, eye) - f.reach <= AHEAD + KEEP)
}

/// The ones to load now, in order, when only so many fit. `wanted` has the nearest first.
pub fn that_fit(mut wanted: Vec<u32>, room: usize) -> Vec<u32> {
    wanted.truncate(room);
    wanted.sort_unstable();
    wanted
}

/// The part of some blocks that is each field's, counted from the field's first. They come in order.
pub fn by_field(fields: &[FieldRow], which: &[u32]) -> Vec<Vec<u32>> {
    let mut first = 0;
    let part = fields.iter().map(|f| {
        let all = first..first + maps::blocks([f.w, f.h]);
        first = all.end;
        let own = which.iter().filter(|n| all.contains(n));
        own.map(|n| n - all.start).collect()
    });
    part.collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn field(size: [u32; 2], step: f32, reach: f32) -> FieldRow {
        let [w, h] = size;
        FieldRow {
            origin: [-250.0, -250.0],
            step,
            reach,
            w,
            h,
            ..Default::default()
        }
    }

    #[test]
    fn a_tile_knows_every_block_its_plants_read() {
        for f in [
            field([501, 501], 1.0, 100.0),
            field([251, 251], 2.0, 100.0),
            field([300, 129], 0.7, 100.0),
        ] {
            let cols = maps::grid([f.w, f.h])[0];
            for z in -34..34 {
                for x in -34..34 {
                    let [xs, zs] = of_tile(&f, [x, z]);
                    for i in 0..64 {
                        // As `wgsl/grow.wgsl` finds the block of a plant.
                        let flat = [
                            x as f32 + (i % 8) as f32 / 7.01,
                            z as f32 + (i / 8) as f32 / 7.01,
                        ];
                        let on = [0, 1].map(|k| (flat[k] * TILE - f.origin[k]) / f.step);
                        if on[0] < 0.0 || on[1] < 0.0 {
                            continue;
                        }
                        if on[0] >= (f.w - 1) as f32 || on[1] >= (f.h - 1) as f32 {
                            continue;
                        }
                        let block = [0, 1].map(|k| on[k] as u32 / STEP[k]);
                        assert!(xs.contains(&block[0]) && zs.contains(&block[1]));
                        assert!(block[1] * cols + block[0] < maps::blocks([f.w, f.h]));
                    }
                }
            }
        }
    }

    /// A flight straight over a zone at 100 m/s, with an answer that takes half a second: no plant that
    /// could stand there is ever missing, and few blocks are held.
    #[test]
    fn a_fast_flight_never_finds_a_block_missing() {
        let fields = [field([501, 501], 1.0, 160.0), field([251, 251], 2.0, 60.0)];
        let all: u32 = fields.iter().map(|f| maps::blocks([f.w, f.h])).sum();
        let mut blocks = vec![AWAY; all as usize];
        let mut coming: Vec<(u32, u32)> = Vec::new();
        let mut most = 0;
        for frame in 0..900u32 {
            // It starts where nothing of the zone is in reach yet.
            let eye = [-600.0 + frame as f32 * 100.0 / 60.0, 31.0];
            coming.retain(|&(at, n)| {
                if at <= frame {
                    blocks[n as usize] = n;
                }
                at > frame
            });
            let [gone, wanted] = moves(&fields, &blocks, &[eye]);
            for n in gone {
                blocks[n as usize] = AWAY;
            }
            for n in wanted {
                blocks[n as usize] = COMES;
                coming.push((frame + 30, n));
            }
            most = most.max(blocks.iter().filter(|b| **b != AWAY).count());
            let mut first = 0;
            for f in &fields {
                let count = maps::blocks([f.w, f.h]);
                for n in 0..count {
                    let there = is_here(blocks[(first + n) as usize]);
                    assert!(there || away(f, n, eye) > f.reach, "frame {frame}: {n}");
                }
                first += count;
            }
        }
        assert!(most < all as usize && blocks.iter().all(|b| *b == AWAY));
    }

    #[test]
    fn walking_up_and_down_loads_nothing_twice() {
        let f = [field([501, 501], 1.0, 100.0)];
        let mut blocks = vec![AWAY; maps::blocks([501, 501]) as usize];
        let mut loaded = 0;
        for step in 0..400 {
            let eye = [if step % 2 == 0 { 0.0 } else { 20.0 }, 0.0];
            let [gone, wanted] = moves(&f, &blocks, &[eye]);
            assert!(gone.is_empty());
            loaded += wanted.len();
            wanted.iter().for_each(|&n| blocks[n as usize] = n);
        }
        assert_eq!(loaded, blocks.iter().filter(|b| is_here(**b)).count());
    }

    /// A kind that opens where the room is short gets the ground nearest to the camera, and the rest as soon as
    /// others have given some back.
    #[test]
    fn with_little_room_the_nearest_blocks_come_first() {
        let f = [field([501, 501], 1.0, 100.0)];
        let eye = [10.0, 20.0];
        let mut blocks = vec![AWAY; maps::blocks([501, 501]) as usize];
        let all = moves(&f, &blocks, &[eye])[1].len();
        assert!(all > 6);
        let mut held = 0;
        for room in [5, 0, all] {
            let [_, wanted] = moves(&f, &blocks, &[eye]);
            let which = that_fit(wanted, room);
            assert!(which.is_sorted());
            assert_eq!(which.len(), room.min(all - held));
            which.iter().for_each(|&n| blocks[n as usize] = n);
            held += which.len();
            let far = |here: bool| {
                let some =
                    (0..blocks.len() as u32).filter(|&n| is_here(blocks[n as usize]) == here);
                some.map(|n| away(&f[0], n, eye)).collect::<Vec<_>>()
            };
            let most = far(true).into_iter().fold(0.0, f32::max);
            assert!(far(false).into_iter().all(|m| m >= most), "{held} held");
        }
        assert_eq!(held, all);
    }

    #[test]
    fn a_message_holds_just_the_blocks_asked_for() {
        let sample = |i: u32| format::field::Sample {
            height: i as u16,
            ..Default::default()
        };
        let map = CutMap::new([130, 65], (0..130 * 65).map(sample).collect());
        let (mut all, mut two) = (Vec::new(), Vec::new());
        map.pack(&mut |b| all.push(b.to_vec()));
        pack_some(&map, &[1, 3], &mut |b| two.push(b.to_vec()));
        let bytes = two.iter().map(Vec::len).sum::<usize>();
        assert_eq!(bytes_of(&map, &[1, 3]), Some(bytes as u32));
        assert!(two == [all[1].clone(), all[3].clone()]);
        assert!(bytes_of(&map, &[4]).is_none() && bytes_of(&map, &[3, 1]).is_none());
    }

    #[test]
    fn each_field_gets_its_own_numbers() {
        let f = [field([501, 501], 1.0, 9.0), field([251, 251], 2.0, 9.0)];
        assert_eq!(by_field(&f, &[0, 31, 32, 39]), [vec![0, 31], vec![0, 7]]);
    }
}
