//! Which kinds of zone are open, and which ones to open next: those that stand in the 5 x 5 cells round
//! the player, the nearest first, and those that will once the flight has gone one cell further. When nothing of these is
//! missing, or at the start as soon as they are open, the others follow, the nearest first: of them comes only the opening, their front, their
//! tables and their coarse look. Until a kind is open its far shape from the world file stands there.
//!
//! At the start the zone that the player is in has the line for itself, until one can fly there.

use crate::hands::Split;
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
/// What an opening usually brings, tables and all.
const USUAL: f64 = 4e6;
/// When the line can't keep up, nobody looks further ahead than so many cells.
const FURTHEST: f32 = 6.0;
/// Whoever begins a flight needs the zones within so many metres. Those further off may be their far shapes.
pub const BESIDE: f32 = 150.0;
/// A zone that isn't open after so many seconds is named in the report.
const LONG: f64 = 10.0;
/// Slower than this, in metres a second, nobody can say where the flight goes.
const FLIES: f32 = 5.0;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Is {
    /// It may be opened from then on, in seconds.
    Shut(f64),
    Coming,
    Open,
}

/// What a zone that isn't open waits for.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum For {
    /// Its loader was told to open it, and hasn't said yet that it did.
    Opening,
    /// The first picture: until then only what it shows opens.
    Flight,
    /// A loader that is free.
    Loader,
}

/// From a place, in metres east and south, to the nearest edge of a cell.
fn metres(cell: &[i32; 2], from: [f32; 2]) -> f32 {
    let [x, z] = [0, 1].map(|k| {
        let off = (from[k] - cell[k] as f32 * CELL_METRES).abs();
        (off - CELL_METRES / 2.0).max(0.0)
    });
    x.hypot(z)
}

pub struct Openings {
    is: Vec<Is>,
    /// By kind: it has been in the 5 x 5 on this visit, so all of it may come.
    near: Vec<bool>,
    /// By kind: it is, or was, in the 5 x 5 or one cell ahead of it. The line is kept free for these.
    soon: Vec<bool>,
    /// By kind: it stands in the 5 x 5 and has to wait until a loader is free.
    waits: Vec<bool>,
    /// The same one cell ahead.
    waits_ahead: bool,
    /// Which loader has a kind. Each opens one after another.
    split: Split,
    /// Of the zones far off, so many open at once.
    together: usize,
    /// By kind: the cells it stands in.
    cells: Vec<Vec<[i32; 2]>>,
    /// The disk holds the whole world. Then what the picture wants comes from everywhere.
    fits: bool,
    /// Only kinds within so many metres are opened, until one can fly.
    within: Option<f32>,
    /// And these, however far they are: the first picture shows them large.
    shown: Vec<u32>,
    /// By kind: what it waits for, and since when, as far as `late` has seen it.
    waited: Vec<Option<(For, f64)>>,
}

impl Openings {
    /// `places`: by kind, where it stands in metres. The kinds in `first` are being opened already.
    pub fn new(places: &[Vec<[f32; 3]>], first: &[u32], split: Split) -> Openings {
        let mut is = vec![Is::Shut(0.0); places.len()];
        let mut near = vec![false; places.len()];
        for &k in first {
            (is[k as usize], near[k as usize]) = (Is::Coming, true);
        }
        let cells = places.iter().map(|p| p.iter().map(cell_of).collect());
        Openings {
            is,
            soon: near.clone(),
            waits: vec![false; places.len()],
            waited: vec![None; places.len()],
            waits_ahead: false,
            split,
            together: TOGETHER,
            near,
            cells: cells.collect(),
            fits: false,
            within: None,
            shown: Vec::new(),
        }
    }

    /// From now on a zone opens only when the one before it is open: its file's tables and what is made of them lie in memory
    /// twice meanwhile, about 32 MB in the largest zone.
    pub fn one_by_one(&mut self) {
        (self.split, self.together) = (Split::even(1), 1);
    }

    /// At the start nothing opens beside the first ones. Where the camera is, nobody has said yet.
    pub fn alone(&mut self) {
        self.within = Some(-1.0);
    }

    /// The camera is known, so what lies right beside it may open too, and `shown`: what is large in the picture.
    pub fn begins(&mut self, shown: &[u32]) {
        self.within = self.within.map(|_| BESIDE);
        self.shown.clear();
        self.shown.extend(shown);
    }

    /// One can fly, or nobody waits for that any longer: the others open too.
    pub fn go_on(&mut self) {
        self.within = None;
    }

    /// Do the others still wait until one can fly?
    pub fn holds(&self) -> bool {
        self.within.is_some()
    }

    /// Its fields of plants may wait until one can fly. Never those of a zone right beside the camera.
    pub fn opens_bare(&self, kind: usize, eye: [f32; 3]) -> bool {
        let is_beside = |c: &[i32; 2]| metres(c, [eye[0], eye[2]]) <= BESIDE;
        self.holds() && !self.cells[kind].iter().any(is_beside)
    }

    /// How many kinds are larger in the first picture, if that waits for this one.
    fn shows(&self, kind: usize) -> Option<usize> {
        let is_it = |&k: &u32| k as usize == kind;
        self.shown.iter().position(is_it).filter(|_| self.holds())
    }

    pub fn all_fit(&mut self, fits: bool) {
        self.fits = fits;
    }

    /// Kinds of the 5 x 5 that are being opened, or will be.
    pub fn coming(&self) -> usize {
        let all = self.is.iter().zip(&self.near).zip(&self.waits);
        all.filter(|((is, near), waits)| **is == Is::Coming && **near || **waits)
            .count()
    }

    /// Of these, the ones right beside the camera or large in the first picture: a flight may have to wait for them.
    pub fn coming_beside(&self, eye: [f32; 3]) -> usize {
        let is_beside = |c: &[i32; 2]| metres(c, [eye[0], eye[2]]) <= BESIDE;
        let comes = |&k: &usize| self.is[k] == Is::Coming || self.waits[k];
        let all = (0..self.is.len()).filter(comes);
        let is_shown = |k: usize| self.holds() && self.shown.contains(&(k as u32));
        all.filter(|&k| is_shown(k) || self.cells[k].iter().any(is_beside))
            .count()
    }

    /// The kinds that have waited for the same thing for long, and for how many seconds. To be asked every few seconds.
    pub fn late(&mut self, now: f64) -> Vec<(u32, For, f64)> {
        let mut late = Vec::new();
        for kind in 0..self.is.len() {
            let what = match self.is[kind] {
                Is::Coming => Some(For::Opening),
                _ if !self.waits[kind] => None,
                _ if self.holds() => Some(For::Flight),
                _ => Some(For::Loader),
            };
            let before = self.waited[kind].filter(|b| Some(b.0) == what);
            self.waited[kind] = before.or(what.map(|what| (what, now)));
            if let Some((what, since)) = self.waited[kind].filter(|w| now - w.1 >= LONG) {
                late.push((kind as u32, what, now - since));
            }
        }
        late
    }

    /// Kinds of the 5 x 5 or of what lies ahead are being opened, or will be.
    pub fn is_busy(&self) -> bool {
        let mut both = self.is.iter().zip(&self.soon);
        self.waits_ahead
            || self.waits.contains(&true)
            || both.any(|(is, soon)| *is == Is::Coming && *soon)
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

    /// Its loader was told to open it, and didn't say since that it can't.
    pub fn is_told(&self, kind: usize) -> bool {
        !matches!(self.is[kind], Is::Shut(_))
    }

    pub fn opened(&mut self, kind: usize) {
        self.is[kind] = Is::Open;
    }

    pub fn failed(&mut self, kind: usize, now: f64) {
        self.is[kind] = Is::Shut(now + PAUSE);
    }

    /// The kinds to open now, the most needed first; from here on they count as coming. Each loader gets one, and
    /// a slow line fewer at once: whoever has to wait may be passed by the time it's their turn, and then
    /// others need the line more. `way`: metres a second, east and south. `rate`: bytes a second that the
    /// line brings, or 0 if nobody knows.
    pub fn look(&mut self, eye: [f32; 3], way: [f32; 2], now: f64, rate: f64) -> Vec<u32> {
        self.waits.fill(false);
        self.waits_ahead = false;
        if self.is_all() && self.near.iter().all(|&n| n) {
            return Vec::new();
        }
        let speed = way[0].hypot(way[1]);
        let flies = speed > FLIES;
        let slow = flies && rate > 0.0;
        let most = match slow {
            true => (1 + (rate / USUAL) as usize).min(self.split.loaders()),
            false => self.split.loaders(),
        };
        let away = |cell: &[i32; 2], from: [i32; 2]| {
            let [x, z] = [0, 1].map(|k| (cell[k] - from[k]).abs());
            (x.max(z) <= AROUND).then_some((x * x + z * z) as f32)
        };
        let may = |kind: usize| matches!(self.is[kind], Is::Shut(from) if from <= now);
        // Where the flight is after so many cells.
        let to = way.map(|m| if flies { m / speed } else { 0.0 });
        let after = |cells: f32| {
            let [x, z] = to.map(|m| m * cells * CELL_METRES);
            cell_of(&[eye[0] + x, eye[1], eye[2] + z])
        };
        let here = after(0.0);
        let lacks = |(kind, cells): (usize, &Vec<[i32; 2]>)| {
            may(kind) && cells.iter().any(|c| away(c, here).is_some())
        };
        // How many cells the flight goes on until those are open that are asked for now.
        let gone = match slow {
            true => (most as f64 * USUAL / rate) as f32 * speed / CELL_METRES,
            false => 0.0,
        };
        // The line can't keep up. Then those go first that the flight comes to, or close by, and that can be
        // open by then. Whoever is passed anyway has to wait.
        let is_late = slow && (gone > 1.0 || self.cells.iter().enumerate().any(lacks));
        let lead = gone + 0.5;
        let reach = if is_late {
            (lead + 2.0).min(FURTHEST)
        } else {
            1.0
        };
        let on_the_way = (0..=reach.ceil() as u32).map(|i| after((i as f32).min(reach)));
        let from: Vec<[i32; 2]> = on_the_way.collect();
        let lateness = |c: &[i32; 2]| {
            let [x, z] = [(c[0], eye[0]), (c[1], eye[2])].map(|(c, e)| c as f32 - e / CELL_METRES);
            let (along, aside) = (x * to[0] + z * to[1], (x * to[1] - z * to[0]).abs());
            let wait = along - lead;
            2.0 * aside + if wait < 0.0 { -2.0 * wait } else { wait }
        };
        let mut found = Vec::new();
        for (kind, cells) in self.cells.iter().enumerate() {
            let may = may(kind);
            if self.near[kind] && !may {
                continue;
            }
            let near = |from: &[i32; 2]| {
                cells
                    .iter()
                    .filter_map(|c| away(c, *from))
                    .min_by(f32::total_cmp)
            };
            let here = near(&from[0]);
            let later = || from[1..].iter().filter_map(near).min_by(f32::total_cmp);
            // All that is needed here comes before what is needed next, unless the line can't keep up.
            let rank = here.map(|d| (0, d)).or_else(|| later().map(|d| (1, d)));
            // What the first picture shows large opens however far off it is.
            let Some(rank) = rank.or_else(|| self.shows(kind).map(|_| (2, 0.0))) else {
                continue;
            };
            self.near[kind] |= here.is_some();
            self.soon[kind] = true;
            if !may {
                continue;
            }
            let rank = match is_late {
                true => (0, cells.iter().map(lateness).fold(f32::INFINITY, f32::min)),
                false => rank,
            };
            self.waits[kind] = here.is_some();
            found.push((rank, kind));
        }
        found.sort_unstable_by(|(a, i), (b, k)| {
            let far = a.1.total_cmp(&b.1);
            a.0.cmp(&b.0).then(far).then(i.cmp(k))
        });
        // The largest of these goes first: a loader has only one at a time.
        found.sort_by_key(|&(_, kind)| self.shows(kind).unwrap_or(usize::MAX));
        let mut busy = vec![false; self.split.loaders()];
        for (kind, _) in self
            .is
            .iter()
            .enumerate()
            .filter(|(_, is)| **is == Is::Coming)
        {
            busy[self.split.of(kind)] = true;
        }
        let mut free = most.saturating_sub(busy.iter().filter(|b| **b).count());
        let from = [eye[0], eye[2]];
        let beside = |kind: usize| {
            self.within.is_none_or(|most| {
                let mut cells = self.cells[kind].iter();
                self.shown.contains(&(kind as u32)) || cells.any(|c| metres(c, from) <= most)
            })
        };
        let mut open = Vec::new();
        for (kind, may) in found
            .into_iter()
            .map(|(_, k)| (k, beside(k)))
            .collect::<Vec<_>>()
        {
            if may && free > 0 && !std::mem::replace(&mut busy[self.split.of(kind)], true) {
                free -= 1;
                (self.is[kind], self.waits[kind]) = (Is::Coming, false);
                open.push(kind as u32);
            } else {
                self.waits_ahead |= !self.waits[kind];
            }
        }
        open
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
        if coming >= self.together || self.is_all() {
            return Vec::new();
        }
        let mut found = Vec::new();
        for k in self.furthest(eye, most, bytes) {
            if coming + found.len() >= self.together {
                break;
            }
            if matches!(self.is[k], Is::Shut(from) if from <= now) {
                self.is[k] = Is::Coming;
                found.push(k as u32);
            }
        }
        found
    }

    /// Of these, how many aren't open yet. One whose opening failed doesn't count until it is tried again: nobody may have
    /// to wait for a zone that isn't there.
    pub fn coming_far(&self, eye: [f32; 3], now: f64, most: u64, bytes: impl Fn(usize) -> Option<u64>) -> usize {
        let comes = |&k: &usize| match self.is[k] {
            Is::Coming => true,
            Is::Shut(from) => from <= now,
            Is::Open => false,
        };
        self.furthest(eye, most, bytes).into_iter().filter(comes).count()
    }

    /// How many are open.
    pub fn open(&self) -> usize {
        self.is.iter().filter(|s| **s == Is::Open).count()
    }

    /// The kinds outside the 5 x 5 that are to be open, the nearest first.
    fn furthest(&self, eye: [f32; 3], most: u64, bytes: impl Fn(usize) -> Option<u64>) -> Vec<usize> {
        let from = [eye[0], eye[2]].map(|m| m / CELL_METRES);
        let away = |c: &[i32; 2]| (c[0] as f32 - from[0]).hypot(c[1] as f32 - from[1]);
        let mut all: Vec<(f32, usize)> = (0..self.cells.len())
            .filter(|&k| !self.near[k] || matches!(self.is[k], Is::Shut(_)))
            .filter_map(|k| Some((self.cells[k].iter().map(away).min_by(f32::total_cmp)?, k)))
            .collect();
        all.sort_unstable_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
        let mut sum = 0;
        let fits = |k: &usize| {
            sum += bytes(*k).map_or(GUESS, |b| b + TABLES);
            sum <= most
        };
        all.into_iter().map(|(_, k)| k).take_while(fits).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// So many loaders that every kind has one of its own.
    const EACH: usize = 441;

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
        let mut o = Openings::new(&all_new(), &[], Split::even(EACH));
        let first = o.look([0.0, 50.0, 0.0], [0.0; 2], 0.0, 0.0);
        assert_eq!(first[0], kind(0, 0), "the nearest first");
        assert_eq!(sorted(first), round(0, 0));
        assert_eq!(o.coming(), 25);
        assert_eq!(o.look([0.0, 50.0, 0.0], [0.0; 2], 1.0, 0.0), [], "once");
        round(0, 0).iter().for_each(|&k| o.opened(k as usize));
        assert_eq!((o.coming(), o.is_all()), (0, false));
    }

    #[test]
    fn the_row_ahead_opens_a_cell_before_it_is_needed() {
        let mut o = Openings::new(&all_new(), &round(0, 0), Split::even(EACH));
        // To the north, at 100 m a second.
        let row = |z: i32| (-2..=2).map(|x| kind(x, z)).collect::<Vec<_>>();
        let look =
            |o: &mut Openings, z: f32| sorted(o.look([0.0, 50.0, z], [0.0, -100.0], 0.0, 0.0));
        assert!(!o.is_busy() || o.coming() == 25);
        round(0, 0).iter().for_each(|&k| o.opened(k as usize));
        assert!(!o.is_busy());
        assert_eq!(look(&mut o, 0.0), row(-3));
        assert!(o.is_busy(), "the line is theirs");
        assert_eq!(o.coming(), 0, "but nobody waits for them");
        assert_eq!(look(&mut o, -200.0), []);
        assert_eq!(look(&mut o, -300.0), row(-4), "from the middle between two");
        // A sharp turn to the west: what lies ahead there wasn't opened yet.
        let west = sorted(o.look([-10.0, 50.0, -300.0], [-100.0, 0.0], 0.0, 0.0));
        assert_eq!(west, (-3..=1).map(|z| kind(-3, z)).collect::<Vec<_>>());
        // Slantwise it is a row and a column.
        let mut o = Openings::new(&all_new(), &round(0, 0), Split::even(EACH));
        assert_eq!(o.look([0.0; 3], [80.0, 80.0], 0.0, 0.0).len(), 9);
    }

    #[test]
    fn what_is_needed_here_comes_before_what_lies_ahead() {
        let mut o = Openings::new(&all_new(), &[], Split::even(EACH));
        let all = o.look([0.0, 50.0, 0.0], [300.0, 0.0], 0.0, 0.0);
        assert_eq!(sorted(all[..25].to_vec()), round(0, 0));
        assert_eq!(all.len(), 30);
    }

    #[test]
    fn each_loader_gets_one_and_who_waits_counts() {
        let mut o = Openings::new(&all_new(), &[], Split::even(4));
        let mut left = 25;
        let mut opening = o.look([0.0; 3], [0.0; 2], 0.0, 1e6);
        assert_eq!(opening[0], kind(0, 0), "the nearest first");
        while let Some(k) = opening.pop() {
            let mut loaders: Vec<u32> = opening.iter().map(|k| k % 4).collect();
            loaders.push(k % 4);
            loaders.sort_unstable();
            loaders.dedup();
            assert_eq!(loaders.len(), opening.len() + 1, "one each");
            assert_eq!(
                (o.coming(), o.is_busy()),
                (left, true),
                "PLAY waits for all"
            );
            o.opened(k as usize);
            left -= 1;
            opening.extend(o.look([0.0; 3], [0.0; 2], 0.0, 1e6));
        }
        assert_eq!((left, o.coming(), o.is_busy()), (0, 0, false));
    }

    #[test]
    fn what_the_first_picture_shows_large_opens_however_far_it_is() {
        let mut o = Openings::new(&all_new(), &[kind(0, 0)], Split::even(EACH));
        let eye = [0.0, 50.0, 0.0];
        o.alone();
        o.opened(kind(0, 0) as usize);
        o.begins(&[kind(2, -1), kind(1, 0)]);
        assert_eq!(
            sorted(o.look(eye, [0.0; 2], 0.0, 0.0)),
            sorted(vec![kind(2, -1), kind(1, 0)])
        );
        assert_eq!(o.coming_beside(eye), 2, "a flight waits for both");
        o.opened(kind(2, -1) as usize);
        o.opened(kind(1, 0) as usize);
        assert_eq!(o.coming_beside(eye), 0);
        o.go_on();
        assert_eq!(o.look(eye, [0.0; 2], 1.0, 0.0).len(), 22);
    }

    #[test]
    fn the_largest_in_the_first_picture_opens_first() {
        let here = [0.0, 2.0, 0.0];
        // With one loader each has to wait for the one before.
        let mut o = Openings::new(&all_new(), &[kind(0, 0)], Split::even(1));
        o.alone();
        o.opened(kind(0, 0) as usize);
        let shown = [kind(2, 1), kind(0, 1)];
        o.begins(&shown);
        for next in shown {
            assert_eq!(o.look(here, [0.0; 2], 0.0, 0.0), [next]);
            o.opened(next as usize);
        }
        assert_eq!(o.look(here, [0.0; 2], 0.0, 0.0), [], "the others wait");
        o.go_on();
        assert_eq!(o.look(here, [0.0; 2], 0.0, 0.0).len(), 1);
    }

    #[test]
    fn at_the_start_the_others_wait_until_one_can_fly() {
        let here = [0.0, 2.0, 0.0];
        let mut o = Openings::new(&all_new(), &[kind(0, 0)], Split::even(EACH));
        o.alone();
        assert_eq!(o.look(here, [0.0; 2], 0.0, 0.0), []);
        assert_eq!((o.coming(), o.is_busy()), (25, true), "PLAY waits for them");
        o.opened(kind(0, 0) as usize);
        o.begins(&[]);
        assert_eq!(o.look(here, [0.0; 2], 0.0, 0.0), []);
        assert_eq!((o.coming(), o.holds()), (24, true));
        // Near an edge the next zone belongs to it.
        let edge = [CELL_METRES * 0.5 - 20.0, 2.0, 0.0];
        assert_eq!(o.look(edge, [0.0; 2], 0.0, 0.0), [kind(1, 0)]);
        let bare = |o: &Openings, k: u32| o.opens_bare(k as usize, here);
        assert!(!bare(&o, kind(0, 0)), "one stands among its plants");
        assert!(bare(&o, kind(1, 0)));
        o.go_on();
        assert!(!bare(&o, kind(1, 0)));
        assert_eq!(o.look(here, [0.0; 2], 0.0, 0.0).len(), 23);
        assert!(!o.holds());
    }

    /// Ten zones round the player and one loader, as on a phone. Returns after how many answers of the loader all are open.
    fn opens_ten(o: &mut Openings) -> usize {
        for step in 0..100 {
            let next = o.look([0.0, 2.0, 0.0], [0.0; 2], 40.0 + step as f64, 0.0);
            assert!(next.len() < 2, "one after another");
            match next.first() {
                Some(&kind) => o.opened(kind as usize),
                None => return step,
            }
        }
        panic!("{} never opened", o.coming());
    }

    #[test]
    fn one_loader_opens_ten_zones_in_ten_steps_and_who_waits_is_named() {
        let at = |i: i32| {
            let [x, z] = [i % 4 - 1, i / 4 - 1].map(|c| c as f32 * CELL_METRES);
            vec![[x, 0.0, z]]
        };
        let mut o = Openings::new(&(0..10).map(at).collect::<Vec<_>>(), &[5], Split::even(1));
        o.alone();
        assert_eq!(o.late(0.0), []);
        assert_eq!(o.late(12.0), [(5, For::Opening, 12.0)]);
        o.opened(5);
        o.begins(&[]);
        // Until one can fly nothing else opens, however often the loader is free.
        for now in 13..30 {
            assert_eq!(o.look([0.0, 2.0, 0.0], [0.0; 2], now as f64, 0.0), []);
            let late = o.late(now as f64);
            assert_eq!(late.len(), if now < 23 { 0 } else { 9 }, "{now}: {late:?}");
            assert!(late.iter().all(|l| l.1 == For::Flight && l.0 != 5));
        }
        assert_eq!(o.coming(), 9);
        o.go_on();
        assert_eq!(opens_ten(&mut o), 9);
        // So the first `rest` is told.
        assert_eq!((o.coming(), o.is_all()), (0, true));
        assert_eq!(o.late(200.0), []);
    }

    #[test]
    fn a_first_zone_that_is_missing_holds_no_flight_up() {
        let here = [0.0, 2.0, 0.0];
        let mut o = Openings::new(&all_new(), &[kind(0, 0)], Split::even(EACH));
        o.alone();
        assert_eq!(o.coming_beside(here), 1);
        o.failed(kind(0, 0) as usize, 0.0);
        o.go_on();
        assert_eq!(o.look(here, [0.0; 2], 1.0, 0.0).len(), 24);
        assert_eq!((o.coming(), o.coming_beside(here)), (24, 0));
        let edge = [CELL_METRES * 0.5 - 20.0, 2.0, 0.0];
        assert_eq!(o.coming_beside(edge), 1);
    }

    /// Over 60 cells of nothing but new kinds: how many of those right below were open when the flight came.
    fn open_below(metres_a_second: f32, bytes_a_second: f64) -> usize {
        let places: Vec<_> = (0..60 * 5)
            .map(|i| {
                vec![[
                    (i % 5 - 2) as f32 * CELL_METRES,
                    0.0,
                    -(i / 5) as f32 * CELL_METRES,
                ]]
            })
            .collect();
        let first: Vec<u32> = (0..15).collect();
        let mut o = Openings::new(&places, &first, Split::even(4));
        first.iter().for_each(|&k| o.opened(k as usize));
        let (mut coming, mut open): (Vec<(u32, f64)>, _) = (Vec::new(), first.clone());
        let (mut below, mut last) = (0, 0);
        for tick in 1.. {
            let now = tick as f64 * 0.1;
            let z = metres_a_second * now as f32;
            let cell = (z / CELL_METRES).round() as u32;
            if cell >= 58 {
                break;
            }
            if cell != last {
                last = cell;
                below += open.contains(&(cell * 5 + 2)) as usize;
            }
            // All that is on the line gets the same share of it.
            let share = bytes_a_second * 0.1 / coming.len().max(1) as f64;
            coming.iter_mut().for_each(|c| c.1 -= share);
            for (k, _) in coming.extract_if(.., |c| c.1 <= 0.0) {
                o.opened(k as usize);
                open.push(k);
            }
            let next = o.look(
                [0.0, 60.0, -z],
                [0.0, -metres_a_second],
                now,
                bytes_a_second,
            );
            coming.extend(next.into_iter().map(|k| (k, USUAL)));
        }
        below
    }

    #[test]
    fn a_line_that_cant_keep_up_brings_those_that_the_flight_will_come_to() {
        // At 100 m a second and 50 Mbit/s everything is there in time.
        assert_eq!(open_below(100.0, 6.25e6), 57);
        // Five new kinds a cell take 142 Mbit/s at 500 m a second. The one in the middle takes 28.
        let below = [6.25e6, 3.125e6, 1.25e6].map(|rate| open_below(500.0, rate));
        assert!(below[0] >= 50, "50 Mbit/s: {below:?} of 57");
        assert!(below[1] >= 30, "25 Mbit/s: {below:?} of 57");
        assert!(below[2] >= 12, "10 Mbit/s: {below:?} of 57");
    }

    #[test]
    fn who_was_passed_waits_until_the_line_is_idle() {
        let mut o = Openings::new(&all_new(), &[], Split::even(4));
        assert_eq!(o.look([0.0; 3], [0.0; 2], 0.0, 1e6).len(), 4);
        // Nine cells further on nobody asks for those of the start any more.
        let north = [0.0, 0.0, -9.0 * CELL_METRES];
        let next = o.look(north, [0.0; 2], 1.0, 1e6);
        assert!(next.is_empty(), "all four are at work");
        round(0, 0).iter().for_each(|&k| {
            if o.is[k as usize] == Is::Coming {
                o.opened(k as usize);
            }
        });
        let mut there = 0;
        loop {
            let next = o.look(north, [0.0; 2], 1.0, 1e6);
            if next.is_empty() {
                break;
            }
            for k in next {
                assert!(!round(0, 0).contains(&k));
                o.opened(k as usize);
                there += 1;
            }
        }
        assert_eq!(
            (there, o.is_busy()),
            (20, false),
            "a row lies outside of the world"
        );
        let far = o.far([0.0; 3], 1.0, 300 << 20, |_| None);
        assert!(round(0, 0).contains(&far[0]), "but now they do come");
    }

    #[test]
    fn one_that_failed_is_tried_again_later() {
        let mut o = Openings::new(&all_new(), &round(0, 0), Split::even(EACH));
        round(0, 0).iter().for_each(|&k| o.opened(k as usize));
        o.failed(kind(1, 1) as usize, 5.0);
        assert_eq!(o.look([0.0; 3], [0.0; 2], 6.0, 0.0), []);
        let far = |now| o.coming_far([0.0; 3], now, 10 << 20, |_| None);
        assert_eq!([6.0, 15.0].map(far), [0, 1], "nobody waits for it before it is tried again");
        assert_eq!(o.look([0.0; 3], [0.0; 2], 15.0, 0.0), [kind(1, 1)]);
        assert_eq!(o.coming(), 1);
    }

    #[test]
    fn those_further_out_follow_by_nearness_and_never_without_end() {
        let mut o = Openings::new(&all_new(), &round(0, 0), Split::even(EACH));
        round(0, 0).iter().for_each(|&k| o.opened(k as usize));
        let eye = [40.0, 50.0, 0.0];
        let mut order = Vec::new();
        let opened = std::cell::RefCell::new(vec![None; 441]);
        loop {
            let next = o.far(eye, 0.0, 200 << 20, |k| opened.borrow()[k]);
            assert!(next.len() <= TOGETHER);
            let left = o.coming_far(eye, 0.0, 200 << 20, |k| opened.borrow()[k]);
            assert_eq!(left == 0, next.is_empty(), "whoever waits for all of them is let in with the last one");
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
        let ahead = o.look([900.0, 50.0, 0.0], [0.0; 2], 0.0, 0.0);
        assert!(o.is_near(k) && !ahead.contains(&kind(3, 0)));
        ahead.iter().for_each(|&k| o.opened(k as usize));
        // The camera is put elsewhere. The nearest there are opened, though as many are open here.
        let far = o.far([-3000.0, 50.0, 3000.0], 0.0, 200 << 20, |k| {
            opened.borrow()[k]
        });
        assert_eq!(far.len(), TOGETHER);
    }

    /// Whoever has to keep its memory small opens one at a time, near and far, and still opens them all.
    #[test]
    fn one_by_one_no_second_zone_opens_beside_another_and_none_is_left_out() {
        let mut o = Openings::new(&all_new(), &[], Split::even(4));
        o.one_by_one();
        let first = o.look([0.0, 50.0, 0.0], [0.0; 2], 0.0, 0.0);
        assert_eq!(first.len(), 1);
        assert!(o.look([0.0, 50.0, 0.0], [0.0; 2], 0.0, 0.0).is_empty(), "the first one is still coming");
        assert!(o.far([0.0, 50.0, 0.0], 0.0, 200 << 20, |_| None).is_empty());
        o.opened(first[0] as usize);
        let mut near = 1;
        loop {
            let next = o.look([0.0, 50.0, 0.0], [0.0; 2], 0.0, 0.0);
            assert!(next.len() <= 1);
            let Some(&k) = next.first() else { break };
            o.opened(k as usize);
            near += 1;
        }
        let mut same = Openings::new(&all_new(), &[], Split::even(4));
        let mut as_before = 0;
        loop {
            let next = same.look([0.0, 50.0, 0.0], [0.0; 2], 0.0, 0.0);
            next.iter().for_each(|&k| same.opened(k as usize));
            as_before += next.len();
            if next.is_empty() {
                break;
            }
        }
        assert_eq!(near, as_before);
        assert_eq!(o.far([0.0, 50.0, 0.0], 0.0, 200 << 20, |_| None).len(), 1);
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
        let mut o = Openings::new(&places, &near, Split::even(EACH));
        near.iter().for_each(|&k| o.opened(k as usize));
        assert!(o.is_all());
        assert_eq!(o.look([900.0, 0.0, 900.0], [500.0, 0.0], 1e3, 0.0), []);
    }
}
