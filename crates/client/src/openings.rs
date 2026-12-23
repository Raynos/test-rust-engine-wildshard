//! Which kinds of zone are open, and which ones to open next: those that stand in the 5 x 5 cells round
//! the player, and those that will once the flight has gone one cell further. Until a kind is open its
//! far shape from the world file stands there.

use crate::order::{AROUND, cell_of};
use gpu::rows::CELL_METRES;

/// After an opening that failed, in seconds.
const PAUSE: f64 = 10.0;
/// Slower than this, in metres a second, nobody can say where the flight goes.
const FLIES: f32 = 5.0;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Is {
    /// It may be opened from then on, in seconds.
    Shut(f64),
    Coming,
    Open,
}

pub struct Openings {
    is: Vec<Is>,
    /// By kind: the cells it stands in.
    cells: Vec<Vec<[i32; 2]>>,
}

impl Openings {
    /// `places`: by kind, where it stands in metres. The kinds in `first` are being opened already.
    pub fn new(places: &[Vec<[f32; 3]>], first: &[u32]) -> Openings {
        let mut is = vec![Is::Shut(0.0); places.len()];
        first.iter().for_each(|&k| is[k as usize] = Is::Coming);
        let cells = places.iter().map(|p| p.iter().map(cell_of).collect());
        Openings {
            is,
            cells: cells.collect(),
        }
    }

    /// Kinds that are being opened.
    pub fn coming(&self) -> usize {
        self.is.iter().filter(|s| **s == Is::Coming).count()
    }

    pub fn is_coming(&self, kind: usize) -> bool {
        self.is[kind] == Is::Coming
    }

    /// Whatever stands somewhere is open.
    pub fn is_all(&self) -> bool {
        let mut all = self.is.iter().zip(&self.cells);
        all.all(|(is, cells)| *is == Is::Open || cells.is_empty())
    }

    pub fn opened(&mut self, kind: usize) {
        self.is[kind] = Is::Open;
    }

    pub fn failed(&mut self, kind: usize, now: f64) {
        self.is[kind] = Is::Shut(now + PAUSE);
    }

    /// The kinds to open now, the nearest first; from here on they count as coming. `way`: metres a
    /// second, east and south.
    pub fn look(&mut self, eye: [f32; 3], way: [f32; 2], now: f64) -> Vec<u32> {
        let may = |is: &Is| matches!(is, Is::Shut(from) if *from <= now);
        if !self.is.iter().any(may) {
            return Vec::new();
        }
        let speed = way[0].hypot(way[1]);
        let ahead = if speed > FLIES {
            CELL_METRES / speed
        } else {
            0.0
        };
        let next = [eye[0] + way[0] * ahead, eye[1], eye[2] + way[1] * ahead];
        let from = [eye, next].map(|at| cell_of(&at));
        let away = |cell: &[i32; 2], from: [i32; 2]| {
            let [x, z] = [0, 1].map(|k| (cell[k] - from[k]).abs());
            (x.max(z) <= AROUND).then_some(x * x + z * z)
        };
        let mut found = Vec::new();
        for (kind, cells) in self.cells.iter().enumerate() {
            if !may(&self.is[kind]) {
                continue;
            }
            // All that is needed here comes before what is needed next.
            let near = |i: usize| cells.iter().filter_map(|c| away(c, from[i])).min();
            let rank = near(0).map(|d| (0, d)).or_else(|| near(1).map(|d| (1, d)));
            found.extend(rank.map(|rank| (rank, kind as u32)));
        }
        found.sort_unstable();
        for (_, kind) in &found {
            self.is[*kind as usize] = Is::Coming;
        }
        found.into_iter().map(|(_, kind)| kind).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Every cell of 21 x 21 has a kind of its own, which counts from the north-western corner.
    fn all_new() -> Vec<Vec<[f32; 3]>> {
        let at = |n: i32| (n - 10) as f32 * CELL_METRES;
        (0..441)
            .map(|i| vec![[at(i % 21), 0.0, at(i / 21)]])
            .collect()
    }

    fn kind(x: i32, z: i32) -> u32 {
        ((z + 10) * 21 + x + 10) as u32
    }

    fn round(x: i32, z: i32) -> Vec<u32> {
        let cells = (0..25).map(|i| kind(x + i % 5 - 2, z + i / 5 - 2));
        cells.collect()
    }

    fn sorted(mut kinds: Vec<u32>) -> Vec<u32> {
        kinds.sort_unstable();
        kinds
    }

    #[test]
    fn who_stands_opens_the_five_by_five_and_no_more() {
        let mut o = Openings::new(&all_new(), &[]);
        let first = o.look([0.0, 50.0, 0.0], [0.0; 2], 0.0);
        assert_eq!(first[0], kind(0, 0), "the nearest first");
        assert_eq!(sorted(first), round(0, 0));
        assert_eq!(o.coming(), 25);
        assert_eq!(o.look([0.0, 50.0, 0.0], [0.0; 2], 1.0), [], "once");
        round(0, 0).iter().for_each(|&k| o.opened(k as usize));
        assert_eq!((o.coming(), o.is_all()), (0, false));
    }

    #[test]
    fn the_row_ahead_opens_a_cell_before_it_is_needed() {
        let mut o = Openings::new(&all_new(), &round(0, 0));
        // To the north, at 100 m a second.
        let row = |z: i32| (-2..=2).map(|x| kind(x, z)).collect::<Vec<_>>();
        let look = |o: &mut Openings, z: f32| sorted(o.look([0.0, 50.0, z], [0.0, -100.0], 0.0));
        assert_eq!(look(&mut o, 0.0), row(-3));
        assert_eq!(look(&mut o, -200.0), []);
        assert_eq!(look(&mut o, -300.0), row(-4), "from the middle between two");
        // A sharp turn to the west: what lies ahead there wasn't opened yet.
        let west = sorted(o.look([-10.0, 50.0, -300.0], [-100.0, 0.0], 0.0));
        assert_eq!(west, (-3..=1).map(|z| kind(-3, z)).collect::<Vec<_>>());
        // Slantwise it is a row and a column.
        let mut o = Openings::new(&all_new(), &round(0, 0));
        assert_eq!(o.look([0.0; 3], [80.0, 80.0], 0.0).len(), 9);
    }

    #[test]
    fn what_is_needed_here_comes_before_what_lies_ahead() {
        let mut o = Openings::new(&all_new(), &[]);
        let all = o.look([0.0, 50.0, 0.0], [300.0, 0.0], 0.0);
        assert_eq!(sorted(all[..25].to_vec()), round(0, 0));
        assert_eq!(all.len(), 30);
    }

    #[test]
    fn one_that_failed_is_tried_again_later() {
        let mut o = Openings::new(&all_new(), &round(0, 0));
        round(0, 0).iter().for_each(|&k| o.opened(k as usize));
        o.failed(kind(1, 1) as usize, 5.0);
        assert_eq!(o.look([0.0; 3], [0.0; 2], 6.0), []);
        assert_eq!(o.look([0.0; 3], [0.0; 2], 15.0), [kind(1, 1)]);
        assert!(o.is_coming(kind(1, 1) as usize));
    }

    /// As in the world of today: whatever comes near is open already.
    #[test]
    fn with_few_kinds_all_are_open_from_the_start() {
        let mut places = vec![Vec::new(); 11];
        for (i, p) in all_new().into_iter().enumerate() {
            places[i * 7 % 10].extend(p);
        }
        // The last kind stands nowhere, and nobody waits for it.
        let near: Vec<u32> = (0..10).collect();
        let mut o = Openings::new(&places, &near);
        near.iter().for_each(|&k| o.opened(k as usize));
        assert!(o.is_all());
        assert_eq!(o.look([900.0, 0.0, 900.0], [500.0, 0.0], 1e3), []);
    }
}
