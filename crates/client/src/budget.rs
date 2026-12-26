//! How much of one picture's time loading may take on the drawing worker. What finds no time waits for the
//! next picture, in its order.
//!
//! In a browser there is no such limit: that worker unpacks what comes, and what isn't taken at once only
//! piles up.

use std::cell::Cell;

/// Milliseconds of one picture for all of loading.
pub const MS: f64 = if cfg!(all(feature = "native", not(target_arch = "wasm32"))) {
    1.5
} else {
    f64::INFINITY
};
/// The share of it after which no more answers are taken. The rest is for tables of zones.
pub const ANSWERS: f64 = 0.4;
/// The share that copies to the card may take. The streamer says which, and those can't wait: what it shows
/// from this picture on has to be there.
const COPIES: f64 = 0.5;
/// Copies that always go: more than any group has.
const LEAST: u32 = 32;
/// About how long one takes until that has been seen, in milliseconds.
const FIRST_GUESS: f64 = 0.004;
/// Less time than this is none: only sums that were rounded leave it.
const NOTHING: f64 = 1e-9;

/// A piece of loading that is being done. When it goes, a program that is no page writes down how long that took,
/// under this name.
#[must_use]
pub struct Piece {
    #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
    began: (&'static str, std::time::Instant),
}
#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
pub fn piece(name: &'static str) -> Piece {
    let began = (name, std::time::Instant::now());
    Piece { began }
}
#[cfg(not(all(feature = "native", not(target_arch = "wasm32"))))]
pub fn piece(_: &'static str) -> Piece {
    Piece {}
}
impl Drop for Piece {
    fn drop(&mut self) {
        #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
        crate::native::piece_took(self.began.0, self.began.1.elapsed().as_secs_f64() * 1000.0);
    }
}

pub struct Budget {
    most: f64,
    used: Cell<f64>,
    since: Cell<Option<f64>>,
    a_copy: Cell<f64>,
}

impl Budget {
    pub fn new(most: f64) -> Budget {
        Budget {
            most,
            used: Cell::new(0.0),
            since: Cell::new(None),
            a_copy: Cell::new(FIRST_GUESS),
        }
    }
    pub fn is_endless(&self) -> bool {
        self.most == f64::INFINITY
    }

    /// A new picture. Returns what loading took of the last one.
    pub fn begin(&self) -> f64 {
        self.used.take()
    }
    /// From now on it is loading that takes time.
    pub fn starts(&self, now: f64) {
        self.since.set(Some(now));
    }
    /// Until now.
    pub fn stops(&self, now: f64) {
        let took = self.since.take().map_or(0.0, |since| now - since);
        self.used.set(self.used.get() + took);
    }
    fn left(&self, share: f64, now: f64) -> f64 {
        let runs = self.since.get().map_or(0.0, |since| now - since);
        self.most * share - self.used.get() - runs
    }

    /// Whether another piece may go after `done` of its kind, up to this share of the whole. The first one
    /// always may, or a picture that takes long would stop loading for good.
    pub fn goes_on(&self, done: u32, share: f64, clock: impl Fn() -> f64) -> bool {
        done == 0 || self.is_endless() || self.left(share, clock()) > NOTHING
    }

    /// So many copies went to the card in so many milliseconds.
    pub fn copied(&self, count: u32, ms: f64) {
        // Of a few alone the clock says little.
        if count >= 8 {
            let was = self.a_copy.get();
            self.a_copy.set(was + (ms / f64::from(count) - was) * 0.1);
        }
    }
    /// How many the streamer may ask for in one picture.
    pub fn most_copies(&self) -> u32 {
        self.fit(self.most * COPIES).max(LEAST)
    }
    /// How many still have time in this one. At least one.
    pub fn copies_left(&self, now: f64) -> u32 {
        self.fit(self.left(1.0, now)).max(1)
    }
    /// Too large a number of them is only a large number.
    fn fit(&self, ms: f64) -> u32 {
        (ms / self.a_copy.get().max(1e-5)) as u32
    }
}

#[cfg(test)]
mod tests {
    use std::collections::VecDeque;

    use super::*;

    /// A clock that goes on only when something is done.
    struct Clock(Cell<f64>);
    impl Clock {
        fn now(&self) -> f64 {
            self.0.get()
        }
        fn takes(&self, ms: f64) {
            self.0.set(self.now() + ms);
        }
    }

    fn picture(b: &Budget, clock: &Clock, all: &mut VecDeque<(u32, f64)>, share: f64) -> Vec<u32> {
        let mut done = Vec::new();
        while b.goes_on(done.len() as u32, share, || clock.now()) {
            let Some((name, ms)) = all.pop_front() else {
                break;
            };
            clock.takes(ms);
            done.push(name);
        }
        done
    }

    #[test]
    fn pieces_go_in_order_and_the_rest_waits() {
        let (b, clock) = (Budget::new(1.5), Clock(Cell::new(100.0)));
        let mut all: VecDeque<_> = (0..20).map(|n| (n, 0.2)).collect();
        // One of them takes three pictures' time by itself. It goes, and nothing after it.
        all[9].1 = 5.0;
        let (mut seen, mut most) = (Vec::new(), 0.0f64);
        for _ in 0..20 {
            b.begin();
            b.starts(clock.now());
            let from = clock.now();
            let now = picture(&b, &clock, &mut all, 1.0);
            b.stops(clock.now());
            if !now.contains(&9) {
                most = most.max(clock.now() - from);
            }
            assert!(now.last() == Some(&9) || !now.contains(&9));
            seen.extend(now);
            clock.takes(6.0); // the rest of the picture isn't loading
        }
        assert_eq!(seen, (0..20).collect::<Vec<_>>());
        assert!(most < 1.5 + 0.2, "at most one piece over: {most}");
    }

    /// Whoever comes later in a picture has only what is left, and at least one piece.
    #[test]
    fn all_kinds_of_work_share_one_budget() {
        let (b, clock) = (Budget::new(1.5), Clock(Cell::new(0.0)));
        let mut answers: VecDeque<_> = (0..100).map(|n| (n, 0.1)).collect();
        let mut tables = answers.clone();
        b.starts(clock.now());
        assert_eq!(picture(&b, &clock, &mut answers, ANSWERS).len(), 6);
        clock.takes(0.35); // copies
        b.stops(clock.now());
        clock.takes(3.0); // something else
        b.starts(clock.now());
        let done = picture(&b, &clock, &mut tables, 1.0).len();
        assert!((5..=6).contains(&done), "{done}");
        assert_eq!(picture(&b, &clock, &mut tables, 1.0).len(), 1);
        b.stops(clock.now());
        assert!((1.5..1.8).contains(&b.begin()));
        assert_eq!(b.begin(), 0.0);
    }

    #[test]
    fn slow_copies_make_fewer() {
        let b = Budget::new(1.5);
        assert!((150..200).contains(&b.most_copies()));
        for _ in 0..100 {
            b.copied(100, 1.0);
        }
        assert!((74..=76).contains(&b.most_copies()));
        b.copied(2, 50.0); // the thread was put aside for a moment
        assert!((74..=76).contains(&b.most_copies()));
        for _ in 0..100 {
            b.copied(100, 100.0);
        }
        assert_eq!(b.most_copies(), LEAST);
        assert_eq!(b.copies_left(0.0), 1);
        let endless = Budget::new(f64::INFINITY);
        assert_eq!(endless.most_copies(), u32::MAX);
        assert_eq!(endless.copies_left(1e9), u32::MAX);
        assert!(endless.goes_on(1 << 20, 0.0, || unreachable!()));
    }
}
