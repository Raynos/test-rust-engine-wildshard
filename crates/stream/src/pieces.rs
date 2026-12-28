//! Where pages lie on the card if each takes only as many pieces of 2 KiB as it needs. A page never crosses a border
//! of 16 KiB, and never moves: what is drawn stays where it is until the card is done with it.

pub const PIECE: u32 = 2;   // KiB
/// Pieces in 16 KiB.
pub const PIECES: u32 = 8;

/// By the free pieces of a room of 16 KiB, a bit each: how many lie side by side at most.
const LONGEST: [u8; 256] = {
    let mut out = [0; 256];
    let mut m = 0;
    while m < 256 {
        let (mut k, mut run) = (0, 0);
        while k < 8 {
            run = if m >> k & 1 == 1 { run + 1 } else { 0 };
            if run > out[m] {
                out[m] = run;
            }
            k += 1;
        }
        m += 1;
    }
    out
};

pub struct Pieces {
    /// By room: the pieces that are free.
    free: Vec<u8>,
    /// The rooms by the longest free run they have, and where each stands in its list.
    lists: [Vec<u32>; 9],
    place: Vec<u32>,
}

impl Pieces {
    /// The first `taken` rooms are full for good.
    pub fn new(rooms: u32, taken: u32) -> Self {
        let mut out = Self { free: vec![0; rooms as usize], lists: std::array::from_fn(|_| Vec::with_capacity(rooms as usize)), place: vec![0; rooms as usize] };
        for r in (0..rooms).rev() {
            out.free[r as usize] = if r < taken { 0 } else { 0xff };
            out.list(r);
        }
        out
    }
    fn list(&mut self, room: u32) {
        let to = &mut self.lists[usize::from(LONGEST[usize::from(self.free[room as usize])])];
        self.place[room as usize] = to.len() as u32;
        to.push(room);
    }
    fn unlist(&mut self, room: u32) {
        let from = &mut self.lists[usize::from(LONGEST[usize::from(self.free[room as usize])])];
        let at = self.place[room as usize];
        from.swap_remove(at as usize);
        if let Some(&moved) = from.get(at as usize) {
            self.place[moved as usize] = at;
        }
    }
    /// `n` pieces side by side, from the room whose longest run is the shortest that will do. None if there is no such run,
    /// however much is free in all.
    pub fn take(&mut self, n: u32) -> Option<u32> {
        let room = *self.lists[n as usize..].iter().find_map(|l| l.last())?;
        let free = u32::from(self.free[room as usize]);
        // In it, too, the shortest run that will do.
        let (mut best, mut k) = ((9, 0), 0);
        while k < PIECES {
            let run = (!(free >> k)).trailing_zeros();
            if run >= n && run < best.0 {
                best = (run, k);
            }
            k += run + 1;
        }
        self.unlist(room);
        self.free[room as usize] &= !(((1u32 << n) - 1) << best.1) as u8;
        self.list(room);
        Some(room * PIECES + best.1)
    }
    pub fn give(&mut self, at: u32, n: u32) {
        let room = at / PIECES;
        let bits = (((1u32 << n) - 1) << (at % PIECES)) as u8;
        debug_assert_eq!(self.free[room as usize] & bits, 0, "given twice");
        self.unlist(room);
        self.free[room as usize] |= bits;
        self.list(room);
    }
    /// How many rooms have a longest free run of so many pieces.
    pub fn runs(&self) -> [usize; 9] {
        std::array::from_fn(|n| self.lists[n].len())
    }
    pub fn free_pieces(&self) -> u32 {
        self.free.iter().map(|f| f.count_ones()).sum()
    }
    pub fn is_free(&self, at: u32) -> bool {
        self.free[(at / PIECES) as usize] >> (at % PIECES) & 1 == 1
    }
    pub fn bytes(&self) -> usize {
        self.free.len() * (1 + 4 + 9 * 4)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Whatever comes and goes, no piece belongs to two pages, none crosses a border, and all come back.
    #[test]
    fn no_piece_has_two_owners() {
        let mut p = Pieces::new(300, 7);
        let (mut own, mut have, mut most, mut x) = (vec![false; 300 * 8], Vec::<(u32, u32)>::new(), 0, 9u32);
        let mut next = |n: u32| {
            x = x.wrapping_mul(0x915f_77f5) ^ (x >> 13) ^ 0x51;
            (x >> 8) % n
        };
        for turn in 0..60_000 {
            if next(100) < if turn / 5000 % 2 == 0 { 60 } else { 45 } {
                let n = 1 + next(8);
                let Some(at) = p.take(n) else { continue };
                assert!(at >= 7 * 8 && at / 8 == (at + n - 1) / 8);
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
        assert_eq!(p.runs(), [7, 0, 0, 0, 0, 0, 0, 0, 293]);
    }
    #[test]
    fn the_shortest_run_that_will_do() {
        let mut p = Pieces::new(2, 0);
        let (a, b) = (p.take(3).unwrap(), p.take(5).unwrap());
        assert_eq!((a / 8, b / 8), (0, 0), "they share a room");
        p.give(a, 3);
        assert_eq!(p.take(2), Some(a), "not from the empty room");
        assert_eq!(p.take(8), Some(8));
        assert_eq!(p.take(2), None, "one piece is free, not two");
    }
}
