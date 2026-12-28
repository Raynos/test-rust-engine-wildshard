//! What the seats of one rung hold: for each seat its rows in every table. A table has a fixed
//! number of rows, and nobody gets any but through a seat. See "One seat for each kind of zone" in
//! `docs/architecture.md`. The streamer says who sits; this only finds the rows.

use crate::rooms::{Free, Rows};

/// A table has so many rows for each two that may be asked for. Kinds take stretches of very
/// different lengths, and with no more rows than the budget the free ones soon lie in pieces too
/// small for the next. Measured with the heaviest zones allowed: 15% found no stretch in a table
/// just as large as its budget, none in 100,000 in this one.
pub const ROWS_FOR_TWO: u32 = 3;

/// `N` tables, shared by a fixed number of seats.
pub struct Held<const N: usize> {
    free: [Free; N],
    seats: Box<[Option<Sitter<N>>]>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Sitter<const N: usize> {
    turn: u32,
    rows: [Rows; N],
}

/// Why somebody can't sit down.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum No {
    /// There is no such seat, or somebody has it.
    Taken,
    /// This table has no such stretch of rows free.
    Full(usize),
}

impl<const N: usize> Held<N> {
    /// `tables` are all rows of each: more than their budgets, see [`ROWS_FOR_TWO`].
    pub fn new(seats: usize, tables: [Rows; N]) -> Self {
        Self {
            free: tables.map(Free::new),
            seats: vec![None; seats].into(),
        }
    }

    /// Rows for a kind in every table, or in none of them.
    pub fn sit(&mut self, seat: u32, turn: u32, needs: [u32; N]) -> Result<[Rows; N], No> {
        let Some(None) = self.seats.get(seat as usize) else {
            return Err(No::Taken);
        };
        let mut rows = [Rows::default(); N];
        for (i, &need) in needs.iter().enumerate() {
            match self.free[i].take_tightest(need) {
                Some(r) => rows[i] = r,
                None => {
                    self.back(&rows[..i]);
                    return Err(No::Full(i));
                }
            }
        }
        self.seats[seat as usize] = Some(Sitter { turn, rows });
        Ok(rows)
    }

    /// The rows of whoever sat down there in that turn. Nothing if somebody else has it by now, so
    /// what comes too late finds no place to be written to.
    pub fn rows(&self, seat: u32, turn: u32) -> Option<&[Rows; N]> {
        let sitter = self.seats.get(seat as usize)?.as_ref()?;
        (sitter.turn == turn).then_some(&sitter.rows)
    }

    /// Gives all of its rows back. False if it was somebody else's turn.
    pub fn leave(&mut self, seat: u32, turn: u32) -> bool {
        let Some(place) = self.seats.get_mut(seat as usize) else {
            return false;
        };
        let Some(sitter) = place.take_if(|s| s.turn == turn) else {
            return false;
        };
        self.back(&sitter.rows);
        true
    }

    /// After a lost card: every seat is empty.
    pub fn clear(&mut self) {
        for i in 0..self.seats.len() {
            if let Some(s) = self.seats[i].take() {
                self.back(&s.rows);
            }
        }
    }

    pub fn taken(&self) -> usize {
        self.seats.iter().flatten().count()
    }

    fn back(&mut self, rows: &[Rows]) {
        for (free, &r) in self.free.iter_mut().zip(rows) {
            free.back(r);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn all(len: u32) -> Rows {
        Rows { first: 0, len }
    }

    #[test]
    fn it_is_all_the_tables_or_none() {
        let mut h = Held::new(3, [all(10), all(5)]);
        let a = h.sit(0, 1, [4, 4]).unwrap();
        assert_eq!((a[0].len, a[1].len), (4, 4));
        assert_eq!(h.sit(1, 2, [4, 4]), Err(No::Full(1)));
        // What it had got of the first table is free again.
        assert_eq!(h.sit(1, 3, [6, 1]).unwrap()[0], Rows { first: 4, len: 6 });
        assert_eq!(h.sit(0, 4, [0, 0]), Err(No::Taken));
        assert_eq!(h.sit(9, 4, [0, 0]), Err(No::Taken));
    }

    #[test]
    fn whoever_comes_late_finds_no_rows() {
        let mut h = Held::new(1, [all(10)]);
        h.sit(0, 1, [10]).unwrap();
        assert!(h.leave(0, 1));
        h.sit(0, 2, [3]).unwrap();
        assert_eq!(h.rows(0, 1), None);
        assert!(!h.leave(0, 1), "that would throw out the next one");
        assert!(h.rows(0, 2).is_some());
        h.clear();
        assert_eq!((h.taken(), h.sit(0, 3, [10]).is_ok()), (0, true));
    }

    /// The ten real zones, counted on 22 December: materials, lamps, texture words, models.
    const REAL: [[u32; 4]; 9] = [
        [25, 0, 1482, 3523],
        [84, 0, 9148, 1115],
        [27, 13, 26, 14],
        [37, 0, 1374, 39],
        [45, 0, 2050, 87],
        [50, 27, 6060, 88],
        [116, 12, 1643, 13],
        [136, 550, 730, 196],
        [37, 0, 1189, 37],
    ];
    const BUDGETS: [u32; 4] = [8192, 8192, 131_072, 65_536];

    /// Kinds come and go for as long as an evening's flight. The streamer seats 22 of 24 at the
    /// most, and only what adds up to eleven twelfths of each table. Then nobody may be sent away
    /// because the free rows lie in too many small pieces.
    fn evening(zones: &[[u32; 4]], room: [u32; 4]) -> (u32, u32) {
        let mut h = Held::new(24, room.map(|r| all(r / 2 * ROWS_FOR_TWO)));
        let (mut seed, mut turn) = (7u32, 0);
        let mut sits: Vec<(u32, u32, [u32; 4])> = Vec::new();
        let (mut asked, mut sent_away) = (0, 0);
        for _ in 0..100_000 {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            let needs = zones[(seed >> 8) as usize % zones.len()];
            let over = |sits: &[(u32, u32, [u32; 4])]| {
                (0..4).any(|t| {
                    let sum: u32 = sits.iter().map(|s| s.2[t]).sum();
                    (sum + needs[t]) as u64 * 12 > room[t] as u64 * 11
                })
            };
            while sits.len() >= 22 || over(&sits) {
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let (seat, turn, _) = sits.swap_remove((seed >> 8) as usize % sits.len());
                assert!(h.leave(seat, turn));
            }
            turn += 1;
            let seat = (0..24u32).find(|s| sits.iter().all(|x| x.0 != *s)).unwrap();
            asked += 1;
            match h.sit(seat, turn, needs) {
                Ok(_) => sits.push((seat, turn, needs)),
                Err(No::Full(_)) => sent_away += 1,
                Err(No::Taken) => panic!("the seat was free"),
            }
            assert_eq!(h.taken(), sits.len());
        }
        (asked, sent_away)
    }

    #[test]
    fn the_free_rows_never_fall_apart() {
        let (asked, away) = evening(&REAL, BUDGETS);
        assert_eq!(away, 0, "of {asked}");
    }

    #[test]
    fn nor_with_zones_as_heavy_as_the_cook_allows() {
        // A ninth of every table, and much less.
        let ninth = BUDGETS.map(|r| r / 9);
        let zones = [ninth, ninth.map(|r| r / 2), ninth.map(|r| r / 7), [40; 4]];
        let (asked, away) = evening(&zones, BUDGETS);
        assert_eq!(away, 0, "of {asked}");
    }
}
