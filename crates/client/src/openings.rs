//! Which zones' files a loader keeps open, so that a world of 1,000 kinds takes the memory of one of
//! ten. "A kind opens when it comes near" in `docs/architecture.md` says why and how many.
//!
//! This is only about memory. What is downloaded, and when, is up to `fetcher` and `order`.

/// What all loaders together may keep open, on phones and on computers.
pub const ROOM: [u32; 2] = [48_000_000, 96_000_000];
/// What a zone is taken for until it was open once. Ours have 0.7 to 8 MB.
const GUESS: u64 = 5_000_000;
/// A kind that opens this often within so many milliseconds goes back and forth.
const RESTLESS: (usize, f64) = (3, 30_000.0);

/// For the report.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Counts {
    /// Zones that are open now, and their bytes.
    pub open: u32,
    pub bytes: u64,
    /// Zones that were open before and opened again, and the milliseconds that took.
    pub again: u32,
    pub again_ms: f64,
    /// Times that a kind opened for the third time within 30 s.
    pub restless: u32,
    /// The most bytes by which zones close to the camera went over the room.
    pub most_over: u64,
}

struct Open {
    kind: u32,
    bytes: u64,
    /// The higher, the later it was used.
    used: u64,
}

pub struct Openings {
    room: u64,
    open: Vec<Open>,
    /// The kinds of the 3 x 3 zones round the camera. They are never dropped.
    near: Vec<u32>,
    uses: u64,
    /// By kind: how many bytes it had when it was open, or 0.
    sizes: Vec<u32>,
    /// Kinds that opened lately, and when.
    lately: Vec<(u32, f64)>,
    counts: Counts,
}

impl Openings {
    pub fn new(kinds: usize, room: u64) -> Openings {
        Openings {
            room,
            open: Vec::new(),
            near: Vec::new(),
            uses: 0,
            sizes: vec![0; kinds],
            lately: Vec::new(),
            counts: Counts::default(),
        }
    }

    /// The camera is in another zone, or the page has another size.
    pub fn look_from(&mut self, room: u64, near: Vec<u32>) {
        (self.room, self.near) = (room, near);
    }

    pub fn is_near(&self, kind: u32) -> bool {
        self.near.contains(&kind)
    }

    pub fn used(&mut self, kind: u32) {
        self.uses += 1;
        if let Some(o) = self.open.iter_mut().find(|o| o.kind == kind) {
            o.used = self.uses;
        }
    }

    /// The next one to close before `coming` opens. None: there is room, or nobody may go.
    pub fn to_close(&mut self, coming: u32, is_busy: impl Fn(u32) -> bool) -> Option<u32> {
        let size = match self.sizes.get(coming as usize) {
            Some(&bytes) if bytes > 0 => bytes as u64,
            _ => GUESS,
        };
        let over = (self.bytes() + size).saturating_sub(self.room);
        if over == 0 {
            return None;
        }
        let may_go = |o: &&Open| !self.near.contains(&o.kind) && !is_busy(o.kind);
        let Some(kind) = self
            .open
            .iter()
            .filter(may_go)
            .min_by_key(|o| o.used)
            .map(|o| o.kind)
        else {
            self.counts.most_over = self.counts.most_over.max(over);
            return None;
        };
        self.open.retain(|o| o.kind != kind);
        Some(kind)
    }

    /// It is open now, and holds so many bytes. `began` and `now` in milliseconds.
    pub fn opened(&mut self, kind: u32, bytes: u64, began: f64, now: f64) {
        self.uses += 1;
        self.open.push(Open {
            kind,
            bytes,
            used: self.uses,
        });
        let size = &mut self.sizes[kind as usize];
        if *size > 0 {
            self.counts.again += 1;
            self.counts.again_ms += now - began;
        }
        *size = bytes.clamp(1, u32::MAX as u64) as u32;
        let (times, span) = RESTLESS;
        self.lately.retain(|l| l.1 > now - span);
        self.lately.push((kind, now));
        if self.lately.iter().filter(|l| l.0 == kind).count() >= times {
            self.counts.restless += 1;
        }
    }

    fn bytes(&self) -> u64 {
        self.open.iter().map(|o| o.bytes).sum()
    }

    pub fn counts(&self) -> Counts {
        Counts {
            open: self.open.len() as u32,
            bytes: self.bytes(),
            ..self.counts
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MB: u64 = 1_000_000;

    /// Opens a kind as a loader does, and returns who had to go for it.
    fn open(o: &mut Openings, kind: u32, bytes: u64, now: f64) -> Vec<u32> {
        let gone = std::iter::from_fn(|| o.to_close(kind, |_| false)).collect();
        o.opened(kind, bytes, now - 50.0, now);
        gone
    }

    #[test]
    fn who_was_unused_longest_goes_first() {
        let mut o = Openings::new(10, 12 * MB);
        assert_eq!(open(&mut o, 1, 4 * MB, 0.0), []);
        assert_eq!(open(&mut o, 2, 4 * MB, 0.0), []);
        o.used(1);
        // It is taken for 5 MB, but has only 3.
        assert_eq!(open(&mut o, 3, 3 * MB, 0.0), [2]);
        // By now it is known that it has 4 MB, and that is just what is left with one less.
        assert_eq!(open(&mut o, 2, 4 * MB, 0.0), []);
        assert_eq!((o.counts().open, o.counts().bytes), (3, 11 * MB));
        assert_eq!(open(&mut o, 4, 8 * MB, 0.0), [1]);
        assert_eq!(
            o.to_close(5, |kind| kind == 3),
            Some(2),
            "3 was asked something"
        );
    }

    #[test]
    fn the_nine_round_the_camera_stay() {
        let mut o = Openings::new(10, 12 * MB);
        o.look_from(12 * MB, vec![0, 1, 2]);
        for kind in 0..3 {
            assert_eq!(open(&mut o, kind, 8 * MB, 0.0), []);
        }
        assert_eq!(o.counts().most_over, 9 * MB, "16 MB, and a guess of 5");
        // The camera flies on. Whoever isn't near any more goes for the next one.
        o.look_from(12 * MB, vec![2]);
        assert_eq!(open(&mut o, 3, 3 * MB, 0.0), [0, 1]);
        assert!(o.is_near(2) && !o.is_near(0));
    }

    #[test]
    fn going_back_and_forth_is_counted() {
        let mut o = Openings::new(1000, 6 * MB);
        for i in 0..4 {
            open(&mut o, i % 2, 4 * MB, i as f64 * 1_000.0);
        }
        let c = o.counts();
        assert_eq!((c.again, c.again_ms, c.restless), (2, 100.0, 0));
        open(&mut o, 0, 4 * MB, 29_000.0);
        assert_eq!(o.counts().restless, 1);
        open(&mut o, 1, 4 * MB, 60_000.0);
        assert_eq!((o.counts().again, o.counts().restless), (4, 1));
    }

    /// However many kinds there are, no more stay open.
    #[test]
    fn a_thousand_kinds_take_no_more_than_ten() {
        let most = |kinds: u32| {
            let mut o = Openings::new(kinds as usize, ROOM[0] as u64 / 4);
            let step = |i: u32| {
                open(
                    &mut o,
                    i * 7 % kinds,
                    3 * MB + (i as u64 % 3) * MB,
                    i as f64 * 1e3,
                );
                o.counts().bytes
            };
            (0..5_000).map(step).max()
        };
        assert_eq!(most(10), most(1_000));
        assert!(most(1_000) <= Some(ROOM[0] as u64 / 4 + 2 * MB));
    }
}
