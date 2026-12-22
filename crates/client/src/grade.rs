//! Which spaces' tables of final colours are on the graphics card.

/// Tables of final colours, and the few places for them on the card.
#[derive(Clone, Debug, Default)]
pub struct Grades {
    /// For each table, the place it is in, counted from 1, or 0.
    place_of: Vec<u8>,
    /// For each place, the table in it.
    holds: Vec<Option<u32>>,
}

/// Put `table` into `place`, counted from 1. `out` was there before.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Swap {
    pub table: u32,
    pub place: u32,
    pub out: Option<u32>,
}

impl Grades {
    pub fn new(tables: usize, places: usize) -> Grades {
        Grades {
            place_of: vec![0; tables],
            holds: vec![None; places],
        }
    }

    /// The place of a table, or 0 for the engine's own curve.
    pub fn place(&self, table: u32) -> u32 {
        self.place_of[table as usize] as u32
    }

    /// The next step towards having the nearest tables loaded, or nothing if they are.
    /// `far` says how far away each table's zone is, in any measure.
    pub fn next(&mut self, far: &[u32]) -> Option<Swap> {
        let missing = (0..far.len()).filter(|&t| self.place_of[t] == 0);
        let table = missing.min_by_key(|&t| far[t])?;
        // An empty place counts as the furthest of all.
        let far_in = |i: usize| self.holds[i].map_or(u32::MAX, |t| far[t as usize]);
        let i = (0..self.holds.len()).max_by_key(|&i| far_in(i))?;
        if far_in(i) <= far[table] {
            return None;
        }
        let out = self.holds[i].replace(table as u32);
        if let Some(out) = out {
            self.place_of[out as usize] = 0;
        }
        self.place_of[table] = i as u8 + 1;
        Some(Swap {
            table: table as u32,
            place: i as u32 + 1,
            out,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settle(g: &mut Grades, far: &[u32]) -> usize {
        let mut swaps = 0;
        while g.next(far).is_some() {
            swaps += 1;
            assert!(swaps < 100, "it goes round and round");
        }
        swaps
    }

    #[test]
    fn the_nearest_tables_are_loaded() {
        let mut g = Grades::new(4, 2);
        assert_eq!(settle(&mut g, &[5, 1, 9, 3]), 2);
        let loaded = |g: &Grades| [0, 1, 2, 3].map(|t| g.place(t) != 0);
        assert_eq!(loaded(&g), [false, true, false, true]);
        // The camera has moved: only what changed is loaded again.
        assert_eq!(settle(&mut g, &[5, 1, 0, 3]), 1);
        assert_eq!(loaded(&g), [false, true, true, false]);
        assert_ne!(g.place(1), g.place(2));
    }

    #[test]
    fn equals_stay_where_they_are() {
        let mut g = Grades::new(3, 1);
        assert_eq!(settle(&mut g, &[2, 2, 2]), 1);
        assert_eq!(settle(&mut g, &[2, 2, 2]), 0);
        assert_eq!(settle(&mut Grades::new(0, 16), &[]), 0);
    }
}
