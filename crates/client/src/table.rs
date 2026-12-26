//! Rows of numbers that one side writes and the other reads: the last so many, in memory that never grows.

/// Where the numbers stand: memory that the page shares with its workers, or plain memory in a test.
pub trait Cells {
    fn count(&self) -> usize;
    fn put(&self, at: usize, v: f64);
    /// All of `out`, from `at` on.
    fn read(&self, at: usize, out: &mut [f64]);
}

/// Memory becomes real in pieces of 4 kB or more: so many numbers.
pub const PIECE: usize = 512;

/// Row `n` stands where row `n - kept` stood.
#[derive(Clone)]
pub struct Table<C, const N: usize>(pub C);

impl<C: Cells, const N: usize> Table<C, N> {
    /// How many rows there is room for.
    pub fn kept(&self) -> usize {
        self.0.count() / N
    }

    /// Writes into all of the memory once. Until then it is only promised, and would become real row by row while
    /// one plays, which looks like a leak.
    pub fn touch(&self) {
        for at in (0..self.0.count()).step_by(PIECE) {
            self.0.put(at, 0.0);
        }
    }

    pub fn put(&self, row: usize, values: &[f64; N]) {
        let at = row % self.kept() * N;
        for (i, v) in values.iter().enumerate() {
            self.0.put(at + i, *v);
        }
    }

    pub fn set(&self, row: usize, column: usize, v: f64) {
        self.0.put(row % self.kept() * N + column, v);
    }

    /// Reads the rows `from..to` into `out`, or those of them that are still there after `written` rows in all, and
    /// says which is the first.
    pub fn read(&self, from: usize, to: usize, written: usize, out: &mut Vec<[f64; N]>) -> usize {
        let kept = self.kept();
        // A little less than all, as the worker may be writing the oldest row now.
        let from = from.max(written.saturating_sub(kept - 64));
        out.clear();
        out.resize(to.saturating_sub(from), [0.0; N]);
        let mut done = 0;
        while done < out.len() {
            let row = (from + done) % kept;
            let run = (kept - row).min(out.len() - done);
            let part = out[done..done + run].as_flattened_mut();
            self.0.read(row * N, part);
            done += run;
        }
        from
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    struct Plain(RefCell<Vec<f64>>);

    impl Cells for Plain {
        fn count(&self) -> usize {
            self.0.borrow().len()
        }
        fn put(&self, at: usize, v: f64) {
            self.0.borrow_mut()[at] = v;
        }
        fn read(&self, at: usize, out: &mut [f64]) {
            out.copy_from_slice(&self.0.borrow()[at..at + out.len()]);
        }
    }

    #[test]
    fn the_last_rows_come_back_in_order() {
        let t = Table::<_, 2>(Plain(RefCell::new(vec![0.0; 200])));
        let mut out = Vec::new();
        assert_eq!(
            (t.kept(), t.read(0, 0, 0, &mut out), out.len()),
            (100, 0, 0)
        );
        for n in 0..250 {
            t.put(n, &[n as f64, 0.0]);
            t.set(n, 1, -(n as f64));
        }
        // Others stand there by now.
        assert_eq!((t.read(100, 200, 250, &mut out), out.len()), (214, 0));
        assert_eq!(t.read(0, 250, 250, &mut out), 214);
        let right: Vec<_> = (214..250).map(|n| [n as f64, -(n as f64)]).collect();
        assert_eq!(out, right);
        assert_eq!((t.read(240, 245, 250, &mut out), out.len()), (240, 5));
        // Over the end of the memory and on at its beginning.
        for n in 250..320 {
            t.put(n, &[n as f64, 0.0]);
        }
        t.read(290, 310, 320, &mut out);
        assert!(out.iter().map(|r| r[0]).eq((290..310).map(f64::from)));
    }
}
