//! Where pages lie on the card if each takes only as many pieces of 2 KiB as it needs. A page never crosses a border
//! of 64 KiB, and never moves: what is drawn stays where it is until the card is done with it.
//!
//! With borders of 16 KiB, packed pages of 9 KiB left 3 pieces of 8 idle that nobody could take: a phone's store was never more than 82 %
//! full, and whatever was due beyond that came and went for ever. The card itself has only one border: where its second buffer begins.

pub const PIECE: u32 = 2;   // KiB
/// Pieces in 16 KiB, the most that a page takes.
pub const PIECES: u32 = 8;
/// Pieces in one of the blocks that no page leaves, and the rooms of 16 KiB in it.
pub const BLOCK: u32 = u32::BITS;
const ROOMS: u32 = BLOCK / PIECES;

/// How many free pieces lie side by side at most, up to what a page can take.
fn longest(free: u32) -> usize {
    let (mut left, mut run) = (free, 0);
    while left != 0 && run < PIECES as usize {
        left &= left >> 1;
        run += 1;
    }
    run
}

pub struct Pieces {
    /// By block: the pieces that are free.
    free: Vec<u32>,
    /// The blocks by the longest free run they have, and where each stands in its list.
    lists: [Vec<u32>; PIECES as usize + 1],
    place: Vec<u32>,
    /// So many pieces of the first block don't exist, so that a border of blocks falls on the one of the card's buffers.
    lacks: u32,
}

impl Pieces {
    /// The first `taken` rooms are full for good. No page crosses the beginning of room `border`: the card has another buffer from there on.
    pub fn new(rooms: u32, taken: u32, border: u32) -> Self {
        let lacks = (ROOMS - border % ROOMS) % ROOMS;
        let blocks = (rooms + lacks).div_ceil(ROOMS);
        let mut out = Self { free: vec![0; blocks as usize], lists: std::array::from_fn(|_| Vec::with_capacity(blocks as usize)), place: vec![0; blocks as usize], lacks: lacks * PIECES };
        for room in lacks + taken..lacks + rooms {
            out.free[(room / ROOMS) as usize] |= 0xff << (room % ROOMS * PIECES);
        }
        (0..blocks).rev().for_each(|b| out.list(b));
        out
    }
    fn list(&mut self, block: u32) {
        let to = &mut self.lists[longest(self.free[block as usize])];
        self.place[block as usize] = to.len() as u32;
        to.push(block);
    }
    fn unlist(&mut self, block: u32) {
        let from = &mut self.lists[longest(self.free[block as usize])];
        let at = self.place[block as usize];
        from.swap_remove(at as usize);
        if let Some(&moved) = from.get(at as usize) {
            self.place[moved as usize] = at;
        }
    }
    /// `n` pieces side by side, from the block whose longest run is the shortest that will do. None if there is no such run,
    /// however much is free in all.
    pub fn take(&mut self, n: u32) -> Option<u32> {
        let block = *self.lists[n as usize..].iter().find_map(|l| l.last())?;
        let free = self.free[block as usize];
        // In it, too, the shortest run that will do.
        let (mut best, mut k) = ((BLOCK + 1, 0), 0);
        while k < BLOCK {
            let run = (!(free >> k)).trailing_zeros();
            if run >= n && run < best.0 {
                best = (run, k);
            }
            k += run + 1;
        }
        self.unlist(block);
        self.free[block as usize] &= !(((1u32 << n) - 1) << best.1);
        self.list(block);
        Some(block * BLOCK + best.1 - self.lacks)
    }
    pub fn give(&mut self, at: u32, n: u32) {
        let (block, at) = (self.block_of(at), (at + self.lacks) % BLOCK);
        let bits = ((1u32 << n) - 1) << at;
        debug_assert_eq!(self.free[block as usize] & bits, 0, "given twice");
        self.unlist(block);
        self.free[block as usize] |= bits;
        self.list(block);
    }
    pub fn block_of(&self, piece: u32) -> u32 {
        (piece + self.lacks) / BLOCK
    }
    /// How many blocks have a longest free run of so many pieces, the last of so many or more.
    pub fn runs(&self) -> [usize; 9] {
        std::array::from_fn(|n| self.lists[n].len())
    }
    pub fn free_pieces(&self) -> u32 {
        self.free.iter().map(|f| f.count_ones()).sum()
    }
    pub fn is_free(&self, at: u32) -> bool {
        self.free[self.block_of(at) as usize] >> ((at + self.lacks) % BLOCK) & 1 == 1
    }
    pub fn bytes(&self) -> usize {
        self.free.len() * (4 + 4 + 9 * 4)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Whatever comes and goes, no piece belongs to two pages, none crosses a border, and all come back.
    #[test]
    fn no_piece_has_two_owners() {
        (0..5).for_each(owners);
    }
    fn owners(border: u32) {
        let mut p = Pieces::new(300, 7, border);
        let (mut own, mut have, mut most, mut x) = (vec![false; 300 * 8], Vec::<(u32, u32)>::new(), 0, 9u32);
        let mut next = |n: u32| {
            x = x.wrapping_mul(0x915f_77f5) ^ (x >> 13) ^ 0x51;
            (x >> 8) % n
        };
        for turn in 0..60_000 {
            if next(100) < if turn / 5000 % 2 == 0 { 60 } else { 45 } {
                let n = 1 + next(8);
                let Some(at) = p.take(n) else { continue };
                assert!(at >= 7 * 8 && p.block_of(at) == p.block_of(at + n - 1));
                assert!(at >= border * 8 || at + n <= border * 8, "over the border of the buffers");
                (at..at + n).for_each(|k| assert!(!std::mem::replace(&mut own[k as usize], true)));
                have.push((at, n));
                most = most.max(have.len());
            } else if !have.is_empty() {
                let (at, n) = have.swap_remove(next(have.len() as u32) as usize);
                (at..at + n).for_each(|k| own[k as usize] = false);
                p.give(at, n);
            }
        }
        assert!(most > 400, "it was never full: {most}");
        have.drain(..).for_each(|(at, n)| p.give(at, n));
        assert_eq!((p.free_pieces(), p.runs()[1..8].iter().sum::<usize>()), (293 * 8, 0), "whole rooms again");
    }
    #[test]
    fn the_shortest_run_that_will_do() {
        let mut p = Pieces::new(2, 0, 0);
        let (a, b) = (p.take(3).unwrap(), p.take(5).unwrap());
        assert_eq!((a / 8, b / 8), (0, 0), "they share a room");
        p.give(a, 3);
        assert_eq!(p.take(2), Some(a), "not from the empty room");
        assert_eq!(p.take(8), Some(8));
        assert_eq!(p.take(2), None, "one piece is free, not two");
    }
    /// Packed pages take 9 KiB in the mean. Kept within 16 KiB each, a fifth of the store stayed idle.
    #[test]
    fn packed_pages_fill_the_store() {
        let (mut p, mut have, mut x, mut waits) = (Pieces::new(4096, 0, 0), Vec::<(u32, u32)>::new(), 9u32, 0);
        let (mut next, mut full) = (|n: u32| { x = x.wrapping_mul(0x915f_77f5) ^ (x >> 13) ^ 0x51; (x >> 8) % n }, 0);
        for turn in 0..200_000 {
            // 6 to 14 KiB, most of them 8 and 10. Up to 93 % of the store, and then one goes for each that comes.
            let n = [3, 4, 4, 5, 5, 5, 6, 7][next(8) as usize];
            if full + n <= 4096 * 8 / 100 * 93 {
                let Some(at) = p.take(n) else { waits += u32::from(turn > 50_000); continue };
                (full, _) = (full + n, have.push((at, n)));
            } else {
                let (at, n) = have.swap_remove(next(have.len() as u32) as usize);
                p.give(at, n);
                full -= n;
            }
        }
        println!("{waits} waits, {full} of {} pieces", 4096 * 8);
        assert!(full > 4096 * 8 / 100 * 92 && waits < 200, "{waits} waits, {full} of {} pieces", 4096 * 8);
    }
}
