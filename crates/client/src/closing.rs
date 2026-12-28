//! Which zones' files a loader keeps in memory, so that a world of 1,000 kinds takes the memory of one of
//! ten. A zone that nobody has asked about for a while is closed; the next question opens it again, from
//! the disk. Nobody but its loader notices: the drawing worker and the fetcher keep what they know of it.
//!
//! This is only about memory. Which zones are opened, and when, is up to `openings`.

/// What all loaders together may keep open, on phones and on computers. Our ten zones have 25 MB and a whole city 8, and
/// in one view all of them are asked about.
pub const ROOM: [u32; 2] = [40_000_000, 60_000_000];
/// A zone that was asked about less than so many milliseconds ago is still needed. If it closed, it would open
/// again at once, and while a zone opens nobody answers questions about it. When many are needed at once, they may
/// take half as much room again. If even that isn't enough, they take turns, and each turn is as long as this.
const QUIET_MS: f64 = 2_000.0;
const TURN_MS: f64 = 500.0;
/// What a zone is taken for until it was open once. Ours have 0.2 to 4 MB, and a whole city 8.
const GUESS: u64 = 3_000_000;

struct Open {
    kind: u32,
    bytes: u64,
    /// When it was opened and when it was used last, in milliseconds.
    since: f64,
    used: f64,
}

/// What has to happen before a zone can open.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Next {
    /// Nothing: there is room, or nobody may go for it.
    Go,
    /// This one closes first.
    Close(u32),
    /// Too much is open, and none of it has had its turn yet.
    Wait,
}

#[derive(Default)]
pub struct Closing {
    /// For all loaders together.
    room: u64,
    /// How many loaders there are.
    loaders: u64,
    open: Vec<Open>,
    /// Bytes of the zone that opens just now.
    coming: u64,
    /// The kinds round the camera. They are never closed.
    near: Vec<u32>,
    /// By kind: how many bytes it had when it was open, or 0.
    sizes: Vec<u32>,
}

impl Closing {
    pub fn new(kinds: usize, loaders: usize, room: u64, near: Vec<u32>) -> Closing {
        Closing {
            room,
            loaders: loaders as u64,
            near,
            sizes: vec![0; kinds],
            ..Closing::default()
        }
    }

    /// The camera is in another zone, or the page has another size.
    pub fn look_from(&mut self, room: u64, near: Vec<u32>) {
        (self.room, self.near) = (room, near);
    }

    pub fn used(&mut self, kind: u32, now: f64) {
        if let Some(o) = self.open.iter_mut().find(|o| o.kind == kind) {
            o.used = now;
        }
    }

    /// Another loader had it open on this visit, and this one does its work now.
    pub fn takes_over(&mut self, kind: u32) {
        if let Some(size) = self.sizes.get_mut(kind as usize).filter(|s| **s == 0) {
            *size = GUESS as u32;
        }
    }

    /// Another loader has these now.
    pub fn gives_back(&mut self, is_its: impl Fn(u32) -> bool) {
        self.open.retain(|o| !is_its(o.kind));
    }

    /// It is, or was, open on this visit.
    pub fn was_open(&self, kind: u32) -> bool {
        self.sizes.get(kind as usize).is_some_and(|&s| s > 0)
    }

    /// What comes first, before `coming` opens or because too much is open. `others`: bytes that the other loaders
    /// have open. If nobody knows, each has its share of the room.
    pub fn next(
        &mut self,
        coming: Option<u32>,
        others: Option<u64>,
        now: f64,
        is_busy: impl Fn(u32) -> bool,
    ) -> Next {
        if let Some(kind) = coming {
            let known = self.sizes.get(kind as usize).filter(|&&s| s > 0);
            self.coming = known.map_or(GUESS, |&s| s as u64);
        }
        let own = self.bytes();
        let all = others.map_or(own * self.loaders, |o| o + own);
        if all <= self.room {
            return Next::Go;
        }
        let is_full = all > self.room / 2 * 3;
        let far = |o: &&Open| !self.near.contains(&o.kind);
        // Of those that are still asked about, whoever has been open longest has had its turn. What it hasn't
        // answered waits until it opens again.
        let rank = |o: &Open| match is_busy(o.kind) || now - o.used < QUIET_MS {
            false => Some((0, o.used)),
            true => (is_full && now - o.since >= TURN_MS).then_some((1, o.since)),
        };
        let may_go = self.open.iter().filter(far);
        let may_go = may_go.filter_map(|o| Some((rank(o)?, o.kind)));
        let first = may_go.min_by(|(a, _), (b, _)| a.0.cmp(&b.0).then(a.1.total_cmp(&b.1)));
        if let Some((_, kind)) = first {
            self.open.retain(|o| o.kind != kind);
            return Next::Close(kind);
        }
        let waits =
            |kind| is_full && !self.near.contains(&kind) && self.open.iter().any(|o| far(&o));
        match coming.is_some_and(waits) {
            true => {
                self.coming = 0;
                Next::Wait
            }
            false => Next::Go,
        }
    }

    /// It couldn't be opened.
    pub fn failed(&mut self) {
        self.coming = 0;
    }

    /// It is open now, and holds so many bytes.
    pub fn opened(&mut self, kind: u32, bytes: u64, now: f64) {
        self.coming = 0;
        self.open.push(Open {
            kind,
            bytes,
            since: now,
            used: now,
        });
        self.sizes[kind as usize] = bytes.clamp(1, u32::MAX as u64) as u32;
    }

    /// It holds so many bytes more than when it was opened.
    pub fn grown(&mut self, kind: u32, by: u64) {
        if let Some(o) = self.open.iter_mut().find(|o| o.kind == kind) {
            o.bytes += by;
            self.sizes[kind as usize] = o.bytes.clamp(1, u32::MAX as u64) as u32;
        }
    }

    pub fn bytes(&self) -> u64 {
        self.coming + self.open.iter().map(|o| o.bytes).sum::<u64>()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MB: u64 = 1_000_000;

    /// Opens a kind as a loader does, and returns who had to go for it.
    fn open(c: &mut Closing, kind: u32, bytes: u64, now: f64) -> Vec<u32> {
        let mut gone = Vec::new();
        while let Next::Close(kind) = c.next(Some(kind), Some(0), now, |_| false) {
            gone.push(kind);
        }
        c.opened(kind, bytes, now);
        gone
    }

    #[test]
    fn what_another_loader_had_open_counts_as_known() {
        let mut c = Closing::new(10, 4, 12 * MB, vec![]);
        open(&mut c, 1, 5 * MB, 0.0);
        c.takes_over(1);
        c.takes_over(2);
        c.takes_over(99); // no such kind
        assert!(c.was_open(1) && c.was_open(2) && !c.was_open(3));
        open(&mut c, 2, 2 * MB, 1.0);
        c.gives_back(|k| k == 2);
        assert_eq!(c.bytes(), 5 * MB);
        assert!(c.was_open(2), "it is still known");
    }

    #[test]
    fn who_was_unused_longest_goes_first() {
        let mut c = Closing::new(10, 4, 12 * MB, vec![]);
        assert_eq!(open(&mut c, 1, 5 * MB, 0.0), []);
        assert_eq!(open(&mut c, 2, 5 * MB, 1.0), []);
        c.used(1, 2.0);
        assert_eq!(open(&mut c, 3, 2 * MB, 5e3), [2], "it is taken for 3 MB");
        assert_eq!(open(&mut c, 2, 5 * MB, 6e3), [], "it has 5 MB, as we know");
        assert_eq!(c.bytes(), 12 * MB);
        assert_eq!(open(&mut c, 4, 5 * MB, 7e3), [1]);
        let gone = c.next(Some(5), Some(0), 9e3, |kind| kind == 3);
        assert_eq!(gone, Next::Close(2), "3 was asked something");
        assert!(c.was_open(2) && !c.was_open(5));
    }

    #[test]
    fn those_round_the_camera_stay() {
        let mut c = Closing::new(10, 4, 12 * MB, vec![0, 1, 2]);
        for kind in 0..3 {
            assert_eq!(open(&mut c, kind, 8 * MB, 0.0), []);
        }
        // Nobody may go, so waiting would bring nothing.
        assert_eq!(c.next(Some(3), Some(0), 9e3, |_| false), Next::Go);
        // The camera flies on. Whoever isn't near any more goes, for the next one or without it.
        c.look_from(12 * MB, vec![2]);
        let gone = c.next(None, Some(0), 9e3, |_| false);
        assert_eq!(gone, Next::Close(0));
        assert_eq!(open(&mut c, 3, 3 * MB, 9e3), [1]);
        assert_eq!(c.next(None, Some(0), 9e4, |_| false), Next::Go);
    }

    /// Four loaders in a phone's room, for 20 s. Each kind is asked about every few milliseconds. Returns how many
    /// bytes are open at the most, how often a kind opened that was open before, and how long a question had to
    /// wait at the most.
    fn run(kinds: usize, knows: bool) -> (u64, u32, f64) {
        /// Our ten zones, in tenths of a megabyte.
        const SIZES: [u64; 10] = [25, 37, 21, 2, 38, 31, 20, 16, 26, 34];
        const OPENS_MS: f64 = 80.0;
        let mut all = [0; 4].map(|_| Closing::new(kinds, 4, ROOM[0] as u64, vec![]));
        // By loader: the kind that opens, and when it will be open. By kind: since when somebody waits.
        let (mut opens, mut waits) = ([None::<(usize, f64)>; 4], vec![None; kinds]);
        let (mut most, mut again, mut longest) = (0, 0, 0.0f64);
        for i in 0..20_000 {
            let now = i as f64;
            let kind = i * 7 % kinds;
            let who = kind % 4;
            match all[who].open.iter().any(|o| o.kind == kind as u32) {
                true => all[who].used(kind as u32, now),
                false => _ = waits[kind].get_or_insert(now),
            }
            for who in 0..4 {
                let rest = (0..4).filter(|k| *k != who).map(|k| all[k].bytes()).sum();
                let c = &mut all[who];
                if let Some((kind, at)) = opens[who] {
                    if now < at {
                        continue;
                    }
                    c.opened(kind as u32, SIZES[kind % 10] * MB / 10, now);
                    longest = longest.max(now - waits[kind].take().unwrap());
                    opens[who] = None;
                }
                let its = (who..kinds).step_by(4).filter(|&k| waits[k].is_some());
                let Some(kind) = its.min_by(|&a, &b| waits[a].partial_cmp(&waits[b]).unwrap())
                else {
                    continue;
                };
                loop {
                    match c.next(Some(kind as u32), knows.then_some(rest), now, |_| false) {
                        Next::Close(_) => {}
                        Next::Wait => break,
                        Next::Go => {
                            again += c.was_open(kind as u32) as u32;
                            opens[who] = Some((kind, now + OPENS_MS));
                            break;
                        }
                    }
                }
            }
            most = most.max(all.iter().map(Closing::bytes).sum());
        }
        (most, again, longest)
    }

    /// With the new form of our zones one loader's share of a phone's room was too small for its three, so they
    /// went on closing and opening each other, and the picture never got sharp (2026-12-23).
    #[test]
    fn zones_that_are_all_needed_stay_open() {
        for knows in [true, false] {
            let (_, again, longest) = run(10, knows);
            assert!(again == 0 && longest < 500.0, "{again} {longest}");
        }
    }

    /// More kinds in one view than fit take turns, and no question waits so long that the streamer asks again.
    #[test]
    fn more_than_fit_take_turns() {
        let (most, again, longest) = run(25, true);
        let room = ROOM[0] as u64 / 2 * 3;
        assert!(most <= room + 5 * MB, "{most}");
        // 25 are only just too many, so many of them go in turn, and none waits long.
        assert!(again < 4 * 20 * 3 && longest < 1_000.0, "{again} {longest}");
        assert!(run(36, true).2 < 4_000.0, "nor when far more are needed");
        assert!(run(1_000, true).0 <= room + 20 * MB, "each is a guess once");
    }
}
