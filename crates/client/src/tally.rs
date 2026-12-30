//! What a visit has downloaded, by file and by reason, and the limit for it.
//!
//! Every piece should come once. Whatever fault makes them come again and again, nobody's mobile
//! data may pay for it. Past [`CAREFUL`] of the size of the files, what has come before is loaded
//! again only if somebody waits for it. At twice the size nothing is loaded any more until the
//! player says so, and that is good for one more time the size.

/// Of the size of all files that the visit needs, in hundredths.
const CAREFUL: u64 = 130;

/// Why bytes came.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Why {
    /// A file's front and its coarse look, or the whole file where it has no tables.
    Opening,
    Tables,
    Ahead,
    Wanted,
    /// The same, for pieces that had come before.
    AheadAgain,
    WantedAgain,
}
const WHYS: [&str; 6] = [
    "opening",
    "tables",
    "ahead",
    "wanted",
    "ahead again",
    "wanted again",
];

#[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
pub enum Limit {
    #[default]
    None,
    /// Nothing comes twice by itself.
    Careful,
    /// Nothing comes until the player says so.
    Stop,
}

struct File {
    name: String,
    size: u64,
    /// By reason: requests and bytes.
    came: [[u64; 2]; WHYS.len()],
}

pub struct Tally {
    files: Vec<File>,
    limit: Limit,
    /// Bytes at which nothing more is loaded.
    stop_at: u64,
    /// The files lie on the player's own disk, so reading them again costs nothing.
    is_free: bool,
}

impl Tally {
    /// `files`: name and size of all that the visit needs, the world file last.
    pub fn new(files: impl Iterator<Item = (String, u64)>) -> Tally {
        let came = Default::default();
        let file = |(name, size)| File { name, size, came };
        let mut tally = Tally {
            files: files.map(file).collect(),
            limit: Limit::None,
            stop_at: 0,
            is_free: false,
        };
        tally.stop_at = 2 * tally.needed();
        tally
    }
    /// The same for files on the player's own disk. It counts, and never stops anything.
    pub fn of_own_disk(files: impl Iterator<Item = (String, u64)>) -> Tally {
        Tally {
            stop_at: u64::MAX,
            is_free: true,
            ..Tally::new(files)
        }
    }

    /// The player wants it to go on.
    pub fn keep_going(&mut self) {
        if self.limit == Limit::Stop {
            self.limit = Limit::Careful;
            self.stop_at = self.came() + self.needed();
        }
    }

    /// Says whether that went past a limit that wasn't reached before.
    pub fn add(&mut self, file: usize, why: Why, requests: u64, bytes: u64) -> bool {
        let file = file.min(self.files.len() - 1);
        let sums = &mut self.files[file].came[why as usize];
        *sums = [sums[0] + requests, sums[1] + bytes];
        if self.is_free {
            return false;
        }
        let came = self.came();
        let limit = match came * 100 >= self.needed() * CAREFUL {
            true if came >= self.stop_at => Limit::Stop,
            true => Limit::Careful,
            false => Limit::None,
        };
        let further = limit > self.limit;
        if further {
            self.limit = limit;
        }
        further
    }

    /// The next request would go past the limit, so it ends here. Says whether that is new.
    pub fn stop(&mut self) -> bool {
        std::mem::replace(&mut self.limit, Limit::Stop) != Limit::Stop
    }

    /// Bytes that may still come.
    pub fn left(&self) -> u64 {
        self.stop_at.saturating_sub(self.came())
    }

    pub fn size(&self, file: usize) -> u64 {
        self.files[file].size
    }

    pub fn limit(&self) -> Limit {
        self.limit
    }
    pub fn needed(&self) -> u64 {
        self.files.iter().map(|f| f.size).sum()
    }
    pub fn came(&self) -> u64 {
        self.files.iter().flat_map(|f| f.came).map(|c| c[1]).sum()
    }

    /// The same of one file, with its tables.
    pub fn came_of(&self, file: usize) -> u64 {
        self.files[file].came.iter().map(|c| c[1]).sum()
    }

    /// Requests so far, for zones, tables and the world file.
    pub fn requests(&self) -> u64 {
        self.files.iter().flat_map(|f| f.came).map(|c| c[0]).sum()
    }

    /// For whoever has to find the fault: a line for each file.
    pub fn report(&self) -> String {
        let mb = |bytes: u64| format!("{:.1} MB", bytes as f64 / 1e6);
        let (came, needed) = (mb(self.came()), mb(self.needed()));
        let mut text = format!("this visit downloaded {came} for files of {needed}");
        for f in &self.files {
            text += &format!("\n{}, {}:", f.name, mb(f.size));
            for (why, [requests, bytes]) in WHYS.iter().zip(f.came) {
                if requests > 0 {
                    text += &format!(" {why} {requests} x {},", mb(bytes));
                }
            }
            text.pop();
        }
        text
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_own_disk_is_read_as_often_as_it_takes() {
        let mut t = Tally::of_own_disk([("a".to_string(), 1000)].into_iter());
        for _ in 0..100 {
            assert!(!t.add(0, Why::WantedAgain, 1, 1000));
        }
        assert_eq!((t.came(), t.limit()), (100_000, Limit::None));
        assert!(t.left() > 1 << 60);
    }

    #[test]
    fn a_visit_that_loads_too_much_is_stopped_in_two_steps() {
        let mut t = Tally::new([("a".into(), 600), ("b".into(), 400)].into_iter());
        assert!(!t.add(0, Why::Opening, 1, 500));
        assert!(!t.add(1, Why::Ahead, 3, 790));
        assert_eq!(t.limit(), Limit::None);
        assert!(t.add(1, Why::AheadAgain, 1, 10));
        assert_eq!(t.limit(), Limit::Careful);
        assert!(!t.add(0, Why::WantedAgain, 1, 699), "told once");
        assert!(t.add(0, Why::WantedAgain, 1, 1));
        assert_eq!(t.limit(), Limit::Stop);
        assert!(!t.add(0, Why::Wanted, 1, 500));
        t.keep_going();
        assert!(!t.add(0, Why::Wanted, 1, 999));
        assert_eq!(t.limit(), Limit::Careful);
        assert!(t.add(0, Why::Wanted, 1, 1), "one more time the size");
        assert_eq!(t.limit(), Limit::Stop);
        let text = t.report();
        assert!(
            text.contains("b, 0.0 MB: ahead 3 x 0.0 MB, ahead again 1 x 0.0 MB"),
            "{text}"
        );
    }
}
