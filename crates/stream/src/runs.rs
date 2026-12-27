//! Texture blocks that lie one behind another, as one entry.

use crate::meta::TexRef;
use crate::pool::Chunks;
use bytemuck::{Pod, Zeroable};

/// A picture lies in blocks of so many tiles, one behind another, and only the last may be shorter. So this says
/// them all. The blocks of a large zone were 7 MB one by one.
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
#[repr(C)]
pub struct Run {
    /// The first of its blocks.
    first: TexRef,
    /// The tiles of all of them together.
    all: u32,
}

impl Run {
    fn step(&self) -> u32 {
        self.first.count()
    }

    /// The number of its blocks.
    pub fn len(&self) -> usize {
        self.all.div_ceil(self.step().max(1)).max(1) as usize
    }

    pub fn is_empty(&self) -> bool {
        false
    }

    #[inline]
    fn block(&self, i: u32) -> TexRef {
        let before = i * self.step();
        let tiles = self.first.tiles & 0xffff_0000 | self.step().min(self.all - before);
        TexRef { block: self.first.block.wrapping_add(before), tiles, ..self.first }
    }

    pub fn blocks(&self) -> impl Iterator<Item = TexRef> + use<> {
        let run = *self;
        (0..run.len() as u32).map(move |i| run.block(i))
    }
}

/// Adds a block to the runs from `from` on.
pub fn add(runs: &mut Vec<Run>, from: usize, t: &TexRef) {
    if let Some(r) = runs[from..].last_mut() {
        let (step, f) = (r.step(), &r.first);
        let is_next = f.block.checked_add(r.all) == Some(t.block);
        let is_alike = f.reach.to_bits() == t.reach.to_bits() && f.tiles >> 16 == t.tiles >> 16;
        if is_next && is_alike && step > 0 && r.all.is_multiple_of(step) && (1..=step).contains(&t.count()) {
            r.all += t.count();
            return;
        }
    }
    runs.push(Run { first: *t, all: t.count() });
}

/// Where someone stands who goes through a stored list block by block.
pub struct Walk {
    at: u32,
    runs: usize,
    run: Run,
    next: u32,
    left: u32,
}

impl Walk {
    pub fn from(list: u32) -> Walk {
        Walk { at: list, runs: 0, run: Run::default(), next: 0, left: 0 }
    }
}

impl Chunks<Run> {
    /// The next block of the list. The caller knows how many there are.
    #[inline]
    pub fn next_block(&self, w: &mut Walk) -> TexRef {
        if w.left == 0 {
            w.run = self.step(&mut w.at, w.runs);
            w.runs += 1;
            (w.next, w.left) = (0, w.run.len() as u32);
        }
        let t = w.run.block(w.next);
        w.next += 1;
        w.left -= 1;
        t
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runs_say_the_same_blocks() {
        let near = 1 << 31;
        let lists: [&[[u32; 3]]; 7] = [
            &[],
            &[[100, 7, 16], [116, 7, 16], [132, 7, 9]],
            // After a shorter one, with another reach or another upper half, or elsewhere a new one begins.
            &[[100, 7, 9], [109, 7, 16], [125, 8, 16], [141, 8, 3 << 16 | 16], [200, 8, 3 << 16 | 16]],
            &[[near | 4, 0, 1 << 16 | 1], [near | 5, 0, 1 << 16 | 1], [near | 7, 0, 1 << 16 | 1]],
            &[[5, 1, 0], [5, 1, 0], [5, 1, 4], [9, 1, 4], [13, 1, 1], [14, 1, 1]],
            &[[u32::MAX - 1, 1, 1], [u32::MAX, 1, 1], [0, 1, 1]],
            // More runs than a chunk holds.
            &[[0, 1, 2], [9, 1, 2], [20, 1, 2], [22, 1, 2], [30, 1, 2], [40, 1, 2], [42, 1, 1], [50, 1, 2]],
        ];
        let mut all = Vec::new();
        let mut pool = Chunks::new(16);
        for list in lists {
            let from = all.len();
            let list: Vec<TexRef> = list
                .iter()
                .map(|&[block, reach, tiles]| TexRef { block, reach: f32::from_bits(reach), tiles })
                .collect();
            list.iter().for_each(|t| add(&mut all, from, t));
            let back: Vec<_> = all[from..].iter().flat_map(Run::blocks).collect();
            assert_eq!(back, list);
            assert_eq!(all[from..].iter().map(Run::len).sum::<usize>(), list.len());
            let mut walk = Walk::from(pool.store(&all[from..]).unwrap());
            assert!(list.iter().all(|t| pool.next_block(&mut walk) == *t));
        }
        assert_eq!(all.len(), 1 + 5 + 2 + 4 + 2 + 6);
    }
}
