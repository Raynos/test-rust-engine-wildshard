//! What a visit has downloaded, by file and by reason, and the limit for it.
//!
//! Every piece should come once. Whatever fault makes them come again and again, nobody's mobile
//! data may pay for it. Past [`CAREFUL`] of the size of the files, what has come before is loaded
//! again only if somebody waits for it. At twice the size nothing is loaded any more until the
//! player says so, and that is good for one more time the size.
//!
//! In a world that the disk can't hold, the size of all files says nothing: a long flight brings more than that without
//! any fault, and with a thousand kinds a fault could bring 80 GB. There the size grows on the way ([`Tally::comes`]):
//! by each zone that comes near, also when it comes near again. Whoever stands still is given nothing more.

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
    /// Bytes of what has come near so far, where that counts.
    near: Option<u64>,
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
            near: None,
        };
        tally.stop_at = 2 * tally.needed();
        tally
    }

    /// For a world that the disk can't hold. The first `zones` files are zones; what else there is counts from the start.
    pub fn by_way(&mut self, zones: usize) {
        let others = self.files.iter().skip(zones).map(|f| f.size).sum();
        (self.near, self.stop_at) = (Some(others), 2 * others);
    }

    /// A zone has come near, for the first time or again after it was left.
    pub fn comes(&mut self, zone: usize) {
        if let Some(near) = &mut self.near {
            *near += self.files[zone].size;
            self.stop_at += 2 * self.files[zone].size;
            if self.limit == Limit::Careful && !self.is_much() {
                self.limit = Limit::None;
            }
        }
    }

    fn is_much(&self) -> bool {
        self.came() * 100 >= self.needed() * CAREFUL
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
        let limit = match self.is_much() {
            true if self.came() >= self.stop_at => Limit::Stop,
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
        let all = || self.files.iter().map(|f| f.size).sum();
        self.near.unwrap_or_else(all)
    }
    pub fn came(&self) -> u64 {
        self.files.iter().flat_map(|f| f.came).map(|c| c[1]).sum()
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

    #[test]
    fn in_a_large_world_the_way_says_how_much_may_come() {
        let sizes = [("a".into(), 600), ("b".into(), 400), ("world".into(), 100)];
        let mut t = Tally::new(sizes.into_iter());
        t.by_way(2);
        t.comes(0);
        assert_eq!((t.needed(), t.left()), (700, 1400));
        assert!(t.add(0, Why::Ahead, 1, 910));
        assert_eq!(t.limit(), Limit::Careful);
        t.comes(1);
        assert_eq!(
            (t.limit(), t.left()),
            (Limit::None, 1290),
            "the way went on"
        );
        t.comes(0);
        assert_eq!(
            t.needed(),
            1700,
            "one that comes back may bring as much again"
        );
        assert!(t.add(0, Why::AheadAgain, 9, 2490), "a fault ends here");
        assert_eq!(t.limit(), Limit::Stop);
        t.comes(1);
        assert_eq!(t.limit(), Limit::Stop, "only the player ends that");
        t.keep_going();
        assert_eq!((t.limit(), t.left()), (Limit::Careful, 2100));
    }
}
