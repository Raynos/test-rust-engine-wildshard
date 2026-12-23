//! Which kinds of zone are open, and which ones to open next: those that stand in the 5 x 5 cells round
//! the player, and those that will once the flight has gone one cell further. When nothing of these is
//! missing, the others follow, the nearest first: of them comes only the opening, their front, their
//! tables and their coarse look. Until a kind is open its far shape from the world file stands there.

use crate::order::{AROUND, cell_of};
use gpu::rows::CELL_METRES;

/// After an opening that failed, in seconds.
const PAUSE: f64 = 10.0;
/// Of kinds outside the 5 x 5 the nearest are opened until their openings have so many bytes together. The
/// second is for a visit that keeps nothing on disk.
pub const FAR_MOST: [u64; 2] = [300 << 20, 80 << 20];
/// What an opening is taken for before it's known. The heaviest of ours has 6.5 MB.
const GUESS: u64 = 6_500_000;
/// A kind's tables, which `bytes` leaves out: ours have 1.4 MB on average.
const TABLES: u64 = 1_500_000;
/// So many of those open at once.
const TOGETHER: usize = 2;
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
    /// By kind: it has been in the 5 x 5 on this visit, so all of it may come.
    near: Vec<bool>,
    /// By kind: it is, or was, in the 5 x 5 or one cell ahead of it. The line is kept free for these.
    soon: Vec<bool>,
    /// By kind: the cells it stands in.
    cells: Vec<Vec<[i32; 2]>>,
    /// The disk holds the whole world. Then what the picture wants comes from everywhere.
    fits: bool,
}

impl Openings {
    /// `places`: by kind, where it stands in metres. The kinds in `first` are being opened already.
    pub fn new(places: &[Vec<[f32; 3]>], first: &[u32]) -> Openings {
        let mut is = vec![Is::Shut(0.0); places.len()];
        let mut near = vec![false; places.len()];
        for &k in first {
            (is[k as usize], near[k as usize]) = (Is::Coming, true);
        }
        let cells = places.iter().map(|p| p.iter().map(cell_of).collect());
        Openings {
            is,
            soon: near.clone(),
            near,
            cells: cells.collect(),
            fits: false,
        }
    }

    pub fn all_fit(&mut self, fits: bool) {
        self.fits = fits;
    }

    /// Kinds of the 5 x 5 that are being opened.
    pub fn coming(&self) -> usize {
        let both = self.is.iter().zip(&self.near);
        both.filter(|(is, near)| **is == Is::Coming && **near)
            .count()
    }

    /// Kinds of the 5 x 5 or of what lies ahead are being opened.
    pub fn is_busy(&self) -> bool {
        let both = self.is.iter().zip(&self.soon);
        both.into_iter()
            .any(|(is, soon)| *is == Is::Coming && *soon)
    }

    /// May its detail come? In a large world only its coarse look does before it has been in the 5 x 5.
    pub fn is_near(&self, kind: usize) -> bool {
        self.near[kind] || self.fits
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
        if self.near.iter().all(|&n| n) {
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
            let may = matches!(self.is[kind], Is::Shut(from) if from <= now);
            if self.near[kind] && !may {
                continue;
            }
            // All that is needed here comes before what is needed next.
            let near = |i: usize| cells.iter().filter_map(|c| away(c, from[i])).min();
            let rank = near(0).map(|d| (0, d)).or_else(|| near(1).map(|d| (1, d)));
            self.near[kind] |= rank.is_some_and(|r| r.0 == 0);
            self.soon[kind] |= rank.is_some();
            found.extend(rank.filter(|_| may).map(|rank| (rank, kind as u32)));
        }
        found.sort_unstable();
        for (_, kind) in &found {
            self.is[*kind as usize] = Is::Coming;
        }
        found.into_iter().map(|(_, kind)| kind).collect()
    }

    /// The next kinds to open outside the 5 x 5, for a line that has nothing else to bring. `bytes` says how
    /// many a kind's front and coarse look have, once it is open. Those that nobody comes near stay open, but only the
    /// nearest count against `most`: of the others the disk lets go first.
    pub fn far(
        &mut self,
        eye: [f32; 3],
        now: f64,
        most: u64,
        bytes: impl Fn(usize) -> Option<u64>,
    ) -> Vec<u32> {
        let coming = self.is.iter().filter(|s| **s == Is::Coming).count();
        if coming >= TOGETHER || self.is_all() {
            return Vec::new();
        }
        let from = [eye[0], eye[2]].map(|m| m / CELL_METRES);
        let away = |c: &[i32; 2]| (c[0] as f32 - from[0]).hypot(c[1] as f32 - from[1]);
        let mut all: Vec<(f32, usize)> = (0..self.cells.len())
            .filter(|&k| !self.near[k])
            .filter_map(|k| Some((self.cells[k].iter().map(away).min_by(f32::total_cmp)?, k)))
            .collect();
        all.sort_unstable_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
        let (mut sum, mut found) = (0, Vec::new());
        for (_, k) in all {
            sum += bytes(k).map_or(GUESS, |b| b + TABLES);
            if sum > most || coming + found.len() >= TOGETHER {
                break;
            }
            if matches!(self.is[k], Is::Shut(from) if from <= now) {
                self.is[k] = Is::Coming;
                found.push(k as u32);
            }
        }
        found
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
        assert!(!o.is_busy() || o.coming() == 25);
        round(0, 0).iter().for_each(|&k| o.opened(k as usize));
        assert!(!o.is_busy());
        assert_eq!(look(&mut o, 0.0), row(-3));
        assert!(o.is_busy(), "the line is theirs");
        assert_eq!(o.coming(), 0, "but nobody waits for them");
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
        assert_eq!(o.coming(), 1);
    }

    #[test]
    fn those_further_out_follow_by_nearness_and_never_without_end() {
        let mut o = Openings::new(&all_new(), &round(0, 0));
        round(0, 0).iter().for_each(|&k| o.opened(k as usize));
        let eye = [40.0, 50.0, 0.0];
        let mut order = Vec::new();
        let opened = std::cell::RefCell::new(vec![None; 441]);
        loop {
            let next = o.far(eye, 0.0, 200 << 20, |k| opened.borrow()[k]);
            assert!(next.len() <= TOGETHER);
            if next.is_empty() {
                break;
            }
            for k in next {
                o.opened(k as usize);
                opened.borrow_mut()[k as usize] = Some(4 << 20);
                order.push(k);
            }
        }
        assert_eq!(order[0], kind(3, 0), "the nearest first");
        assert!(
            (35..=38).contains(&order.len()),
            "{} kinds of 4 MB and their tables",
            order.len()
        );
        assert_eq!(o.coming(), 0, "PLAY waits for none of them");
        assert!(!o.is_busy());
        let k = kind(3, 0) as usize;
        o.all_fit(true);
        assert!(o.is_near(k), "a small world looks as if all were near");
        o.all_fit(false);
        assert!(!o.is_near(k), "only its coarse look comes");
        // The flight goes there: what is open needn't open again, and now all of it may come.
        let ahead = o.look([900.0, 50.0, 0.0], [0.0; 2], 0.0);
        assert!(o.is_near(k) && !ahead.contains(&kind(3, 0)));
        ahead.iter().for_each(|&k| o.opened(k as usize));
        // The camera is put elsewhere. The nearest there are opened, though as many are open here.
        let far = o.far([-3000.0, 50.0, 3000.0], 0.0, 200 << 20, |k| {
            opened.borrow()[k]
        });
        assert_eq!(far.len(), TOGETHER);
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
