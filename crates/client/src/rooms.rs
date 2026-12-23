//! Room on the card for what a placed zone needs only while its models show: the state of their
//! parts, and the poses of its movers. From high up that's many hundreds of zones, each with its
//! own number of parts, so every zone gets just what it needs.

use gpu::rows::{CellRow, InstanceRow};

/// Rows in one table on the card: the first, and how many.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Rows {
    pub first: u32,
    pub len: u32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Room {
    pub parts: Rows,
    /// The poses of its movers.
    pub poses: Rows,
}

/// In place of a zone's number.
const NOBODY: u32 = u32::MAX;

/// The rows of one table that nobody has: in order, and never touching each other.
pub(crate) struct Free(Vec<Rows>);

impl Free {
    pub(crate) fn new(all: Rows) -> Self {
        Self(if all.len > 0 { vec![all] } else { vec![] })
    }

    fn take(&mut self, len: u32) -> Option<Rows> {
        if len == 0 {
            return Some(Rows::default());
        }
        let at = self.0.iter().position(|f| f.len >= len)?;
        let f = &mut self.0[at];
        let rows = Rows {
            first: f.first,
            len,
        };
        (f.first, f.len) = (f.first + len, f.len - len);
        if f.len == 0 {
            self.0.remove(at);
        }
        Some(rows)
    }

    /// The same from the smallest stretch that will do, so that the large ones stay whole.
    pub(crate) fn take_tightest(&mut self, len: u32) -> Option<Rows> {
        if len == 0 {
            return Some(Rows::default());
        }
        let fits = self.0.iter().enumerate().filter(|f| f.1.len >= len);
        let (at, _) = fits.min_by_key(|f| f.1.len)?;
        let f = &mut self.0[at];
        let first = f.first;
        (f.first, f.len) = (f.first + len, f.len - len);
        if f.len == 0 {
            self.0.remove(at);
        }
        Some(Rows { first, len })
    }

    pub(crate) fn back(&mut self, rows: Rows) {
        if rows.len == 0 {
            return;
        }
        let free = &mut self.0;
        let at = free.partition_point(|f| f.first < rows.first);
        free.insert(at, rows);
        for i in [at + 1, at] {
            if i > 0 && i < free.len() && free[i - 1].first + free[i - 1].len == free[i].first {
                free[i - 1].len += free[i].len;
                free.remove(i);
            }
        }
    }
}

/// What a zone asks for. `away`: how many zones it is from the camera.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Want {
    pub place: u32,
    pub away: i32,
    pub parts: u32,
    pub poses: u32,
    /// What came late there still slides in. A larger room now would cut that short, so it waits.
    pub slides: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Took {
    pub place: u32,
    pub room: Room,
    /// It had asked before, and its models from this part on weren't shown until now.
    pub late_from: Option<u32>,
    /// It had a smaller one, and its movers stay where they are.
    pub grew: bool,
}

impl Want {
    /// Bytes that go to the card with a room for it. `grew`: see [`Took`].
    fn bytes(&self, grew: bool) -> u32 {
        let poses = if grew { 0 } else { self.poses };
        (size_of::<CellRow>() + poses as usize * size_of::<InstanceRow>()) as u32
    }
}

/// What [`Rooms::share`] did, for the card.
#[derive(Default)]
pub struct News {
    /// Places with a new room. All that belongs into it has to be written.
    pub took: Vec<Took>,
    /// Places whose room went or became smaller.
    pub less: Vec<u32>,
    /// Those of them that had to leave: their models go at once.
    pub gone: Vec<u32>,
    /// Places that asked and got nothing, or less than they asked for.
    pub without: Vec<u32>,
    /// How many bytes that is.
    pub bytes: u32,
    /// Somebody only has to wait a little, so asking again is worth it even if nothing changes.
    pub later: bool,
}

/// Seconds before a zone that had to leave may come back.
pub const AGAIN_S: f64 = 2.0;

pub struct Rooms {
    /// By place.
    held: Vec<Option<Room>>,
    /// By place: when it had to leave for a nearer one.
    out_at: Vec<f64>,
    /// Goes up with every room that comes, goes or shrinks.
    pub moves: u32,
    /// The places that have one.
    list: Vec<u32>,
    parts: Free,
    poses: Free,
    parts_order: Order,
    poses_order: Order,
    /// Who has to go, and what was refused: kept for their memory.
    who: Vec<u32>,
    refused: Vec<[u32; 2]>,
    /// Who got nothing the last time.
    waited: Vec<u32>,
}

/// One table's rows, in order: `(rows, who has them, how far away)`. Kept while no room comes or goes,
/// as all who find no room in one picture ask the same.
#[derive(Default)]
struct Order {
    /// [`Rooms::moves`] when it was made.
    at: Option<u32>,
    all: Vec<(Rows, u32, i32)>,
    /// All the distances in it, each once.
    steps: Vec<i32>,
}

impl Rooms {
    pub fn new(places: usize, parts: Rows, poses: Rows) -> Self {
        Self {
            held: vec![None; places],
            out_at: vec![f64::NEG_INFINITY; places],
            moves: 0,
            list: Vec::with_capacity(places.min(1024)),
            parts: Free::new(parts),
            poses: Free::new(poses),
            parts_order: Order::default(),
            poses_order: Order::default(),
            who: vec![],
            refused: vec![],
            waited: vec![],
        }
    }

    pub fn of(&self, place: usize) -> Option<Room> {
        self.held[place]
    }

    pub fn used(&self) -> usize {
        self.list.len()
    }

    pub fn all(&self) -> impl Iterator<Item = (usize, Room)> + '_ {
        let rooms = self.list.iter().map(|&i| i as usize);
        rooms.filter_map(|i| Some((i, self.held[i]?)))
    }

    /// A new room in place of the one it had, if any. `None` if it doesn't fit: then it keeps
    /// what it had.
    pub fn take(&mut self, place: usize, parts: u32, poses: u32) -> Option<Room> {
        let had = self.held[place];
        let parts = self.parts.take(parts)?;
        let poses = match had {
            Some(room) => room.poses,
            None => match self.poses.take(poses) {
                Some(poses) => poses,
                None => {
                    self.parts.back(parts);
                    return None;
                }
            },
        };
        match had {
            Some(room) => self.parts.back(room.parts),
            None => self.list.push(place as u32),
        }
        let room = Room { parts, poses };
        self.held[place] = Some(room);
        self.moves += 1;
        Some(room)
    }

    pub fn nearest_first(wants: &mut [Want]) {
        wants.sort_unstable_by_key(|w| (w.away, w.place));
    }

    /// The camera is somewhere else now: whoever had to leave may come back at once.
    pub fn forgive(&mut self) {
        self.out_at.fill(f64::NEG_INFINITY);
    }

    /// Hands out rooms, the nearest zone first. One that finds none free gets that of zones farther
    /// away, but only if that is enough: nobody has to leave for nothing. Each zone that leaves makes
    /// room for a nearer one, so while nobody moves this comes to an end.
    ///
    /// `wants` come from [`Rooms::nearest_first`]. `limit`: how many bytes may go to the card now,
    /// though one room always may. `away` and `keep`: how far a place is, and how many parts it still
    /// needs. `news` is that of the last time: it says who is late.
    pub fn share(
        &mut self,
        wants: &[Want],
        now: f64,
        limit: u32,
        away: impl Fn(usize) -> i32,
        keep: impl Fn(usize) -> u32,
        news: &mut News,
    ) {
        news.took.clear();
        news.less.clear();
        std::mem::swap(&mut self.waited, &mut news.without);
        news.without.clear();
        news.gone.clear();
        news.later = false;
        let (mut given, mut tidy) = (0, false);
        // What a nearer zone didn't get, no farther one gets either.
        self.refused.clear();
        // The camera may have moved since.
        (self.parts_order.at, self.poses_order.at) = (None, None);
        for w in wants.iter() {
            let place = w.place as usize;
            let new = self.held[place].is_none();
            let bytes = w.bytes(!new);
            let soon = w.slides
                || new && now - self.out_at[place] < AGAIN_S
                || given > 0 && given + bytes > limit;
            if soon
                || new
                    && self
                        .refused
                        .iter()
                        .any(|r| w.parts >= r[0] && w.poses >= r[1])
            {
                news.later |= soon;
                news.without.push(w.place);
                continue;
            }
            let had = self.held[place].map_or(0, |room| room.parts.len);
            let mut room = self.take(place, w.parts, w.poses);
            if room.is_none() && !std::mem::replace(&mut tidy, true) {
                for n in 0..self.list.len() {
                    let i = self.list[n];
                    if self.shrink(i as usize, keep(i as usize)) {
                        news.less.push(i);
                    }
                }
                room = self.take(place, w.parts, w.poses);
            }
            if room.is_none() && self.make_way(w, &away, now, news) {
                room = self.take(place, w.parts, w.poses);
            }
            match room {
                Some(room) => {
                    given += bytes;
                    let late = self.waited.contains(&w.place);
                    news.took.push(Took {
                        place: w.place,
                        room,
                        late_from: late.then_some(had),
                        grew: !new,
                    });
                }
                None => {
                    self.refused.push([w.parts, w.poses]);
                    news.without.push(w.place);
                }
            }
        }
        news.bytes = given;
    }

    /// Sends zones away that are farther than this one: the farthest, and of those as few rows as will
    /// do. False, and nobody has to go, if that isn't enough. Two zones that are about equally far leave
    /// each other alone, or a camera on a border would have them take turns.
    fn make_way(
        &mut self,
        w: &Want,
        away: impl Fn(usize) -> i32,
        now: f64,
        news: &mut News,
    ) -> bool {
        let poses = if self.held[w.place as usize].is_some() {
            0
        } else {
            w.poses
        };
        self.who.clear();
        for (order, free, of, len) in [
            (
                &mut self.parts_order,
                &self.parts,
                (|r| r.parts) as fn(&Room) -> Rows,
                w.parts,
            ),
            (&mut self.poses_order, &self.poses, |r| r.poses, poses),
        ] {
            if len == 0 {
                continue;
            }
            if order.at != Some(self.moves) {
                order.at = Some(self.moves);
                let held = self
                    .list
                    .iter()
                    .filter_map(|&i| Some((of(self.held[i as usize].as_ref()?), i)));
                order.sort(held, free, &away);
            }
            // Its own room is only taken down to stand elsewhere, so that costs nothing.
            let Some(range) = order.stretch(len, w.away + 2, w.place) else {
                return false;
            };
            let who = order.all[range].iter().map(|r| r.1);
            self.who.extend(who.filter(|&i| i != NOBODY));
        }
        for n in 0..self.who.len() {
            let i = self.who[n];
            if self.held[i as usize].is_some() {
                self.leave(i as usize);
                if i != w.place {
                    self.out_at[i as usize] = now;
                    news.less.push(i);
                    news.gone.push(i);
                }
            }
        }
        true
    }

    /// Keeps only the first `parts` of its parts. True if that freed any.
    pub fn shrink(&mut self, place: usize, parts: u32) -> bool {
        let Some(room) = &mut self.held[place] else {
            return false;
        };
        let rest = room.parts.len.saturating_sub(parts);
        room.parts.len -= rest;
        let first = room.parts.first + room.parts.len;
        self.parts.back(Rows { first, len: rest });
        self.moves += (rest > 0) as u32;
        rest > 0
    }

    pub fn leave(&mut self, place: usize) {
        if let Some(room) = self.held[place].take() {
            self.moves += 1;
            self.list.retain(|&i| i as usize != place);
            self.parts.back(room.parts);
            self.poses.back(room.poses);
        }
    }
}

impl Order {
    fn sort(
        &mut self,
        held: impl Iterator<Item = (Rows, u32)>,
        free: &Free,
        away: impl Fn(usize) -> i32,
    ) {
        self.all.clear();
        self.all.extend(
            held.filter(|r| r.0.len > 0)
                .map(|(rows, i)| (rows, i, away(i as usize))),
        );
        self.steps.clear();
        self.steps.extend(self.all.iter().map(|r| r.2));
        self.steps.sort_unstable();
        self.steps.dedup();
        self.all
            .extend(free.0.iter().map(|&f| (f, NOBODY, i32::MAX)));
        self.all.sort_unstable_by_key(|r| r.0.first);
    }

    /// Whose rooms have to go so that `len` rows in one piece are free? Nobody nearer than `least`, but
    /// `own` always may.
    fn stretch(&self, len: u32, least: i32, own: u32) -> Option<std::ops::Range<usize>> {
        // The stretch with the fewest rows in use, if all from so far on may go.
        let from_on = |least: i32| {
            let cost = |r: &(Rows, u32, i32)| {
                if r.1 == NOBODY || r.1 == own {
                    0
                } else {
                    r.0.len
                }
            };
            let (mut from, mut rows, mut lost) = (0, 0, 0);
            let mut best: Option<(u32, std::ops::Range<usize>)> = None;
            for (to, r) in self.all.iter().enumerate() {
                if r.2 < least && r.1 != own {
                    (from, rows, lost) = (to + 1, 0, 0);
                    continue;
                }
                (rows, lost) = (rows + r.0.len, lost + cost(r));
                while rows - self.all[from].0.len >= len {
                    (rows, lost) = (rows - self.all[from].0.len, lost - cost(&self.all[from]));
                    from += 1;
                }
                if rows >= len && best.as_ref().is_none_or(|b| lost < b.0) {
                    best = Some((lost, from..to + 1));
                }
            }
            best
        };
        // The farther they all are, the better: found by halves, as more may go the nearer it is.
        let mut best = from_on(least)?;
        let mut steps = &self.steps[self.steps.partition_point(|&a| a <= least)..];
        while !steps.is_empty() {
            let half = steps.len() / 2;
            match from_on(steps[half]) {
                Some(b) => (best, steps) = (b, &steps[half + 1..]),
                None => steps = &steps[..half],
            }
        }
        Some(best.1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(first: u32, len: u32) -> Rows {
        Rows { first, len }
    }

    /// All of a table's rows are held or free, each by one.
    fn whole(free: &Free, held: impl Iterator<Item = Rows>, all: Rows) {
        let mut each: Vec<_> = held.chain(free.0.iter().copied()).collect();
        each.retain(|r| r.len > 0);
        each.sort_unstable_by_key(|r| r.first);
        let end = each.iter().fold(all.first, |next, r| {
            assert_eq!(r.first, next, "a gap or an overlap");
            next + r.len
        });
        assert_eq!(end, all.first + all.len);
    }

    #[test]
    fn rooms_never_overlap_and_all_space_comes_back() {
        let (parts, poses) = (rows(0, 1000), rows(50, 90));
        let mut rooms = Rooms::new(64, parts, poses);
        let mut seed = 7u32;
        for _ in 0..20_000 {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            let place = (seed >> 8) as usize % 64;
            let what = seed >> 28;
            if rooms.of(place).is_some() && what < 6 {
                rooms.leave(place);
            } else if rooms.of(place).is_some() && what < 10 {
                rooms.shrink(place, 20);
            } else {
                let kind = (seed >> 20) as usize % 4;
                rooms.take(place, [0, 3, 33, 160][kind], [0, 7, 0, 2][kind]);
            }
            whole(&rooms.parts, rooms.all().map(|r| r.1.parts), parts);
            whole(&rooms.poses, rooms.all().map(|r| r.1.poses), poses);
            assert_eq!(rooms.used(), rooms.all().count());
        }
        (0..64).for_each(|p| rooms.leave(p));
        assert_eq!((&rooms.parts.0[..], rooms.used()), (&[parts][..], 0));
        assert_eq!(rooms.poses.0, [poses]);
    }

    #[test]
    fn what_does_not_fit_takes_nothing() {
        let mut rooms = Rooms::new(4, rows(0, 100), rows(10, 5));
        assert!(rooms.take(0, 80, 0).is_some());
        assert!(rooms.take(1, 30, 0).is_none());
        // Its movers don't fit, so its parts stay free.
        assert!(rooms.take(1, 20, 6).is_none());
        let room = rooms.take(1, 20, 5).unwrap();
        assert_eq!((room.parts, room.poses), (rows(80, 20), rows(10, 5)));
        // Too little left to grow, so it keeps what it had.
        assert!(rooms.take(1, 21, 5).is_none());
        assert_eq!(rooms.of(1), Some(room));
        assert!(rooms.shrink(0, 50));
        let grown = rooms.take(1, 30, 5).unwrap();
        assert_eq!((grown.parts, grown.poses), (rows(50, 30), room.poses));
        // A zone that needs nothing always gets it.
        assert!(rooms.take(2, 0, 0).is_some());
    }

    /// Zones in a line, the camera at `eye`, and each wants `len(place)` parts and 2 poses.
    struct Line {
        rooms: Rooms,
        news: News,
        now: f64,
        eye: i32,
        /// When each place last lost its room.
        lost: Vec<f64>,
        parts: Rows,
    }

    impl Line {
        const ZONES: usize = 60;

        fn new(parts: u32) -> Self {
            let parts = rows(8, parts);
            Self {
                rooms: Rooms::new(Self::ZONES, parts, rows(0, 100)),
                news: News::default(),
                now: 10.0,
                eye: 0,
                lost: vec![f64::NEG_INFINITY; Self::ZONES],
                parts,
            }
        }

        fn len(place: usize) -> u32 {
            [700, 40, 1300, 260, 90][place % 5]
        }

        /// One picture. The parts written, and the rooms that went or shrank.
        fn frame(&mut self, limit: u32) -> (u32, usize) {
            self.now += 1.0 / 120.0;
            let eye = self.eye;
            let away = |i: usize| (i as i32 - eye).abs();
            let short = |&i: &usize| self.rooms.of(i).is_none_or(|r| r.parts.len < Self::len(i));
            let mut wants: Vec<Want> = (0..Self::ZONES)
                .rev()
                .filter(short)
                .map(|i| Want {
                    place: i as u32,
                    away: away(i),
                    parts: Self::len(i),
                    poses: 2,
                    slides: false,
                })
                .collect();
            Rooms::nearest_first(&mut wants);
            self.rooms
                .share(&wants, self.now, limit, away, Self::len, &mut self.news);
            for t in &self.news.took {
                let i = t.place as usize;
                assert!(self.now - self.lost[i] >= AGAIN_S, "{i} is back too soon");
            }
            for &i in &self.news.less {
                self.lost[i as usize] = self.now;
            }
            whole(
                &self.rooms.parts,
                self.rooms.all().map(|r| r.1.parts),
                self.parts,
            );
            (
                self.news.took.iter().map(|t| t.room.parts.len).sum(),
                self.news.less.len(),
            )
        }
    }

    #[test]
    fn at_rest_nothing_is_written_though_not_all_fit() {
        for room in [1_000, 3_000, 9_000, 20_000] {
            let mut line = Line::new(room);
            line.eye = 30;
            (0..600).for_each(|_| _ = line.frame(u32::MAX));
            assert!(
                !line.news.without.is_empty(),
                "{room}: all fit, so this tests nothing"
            );
            for _ in 0..600 {
                assert_eq!(line.frame(u32::MAX), (0, 0), "{room}");
            }
        }
    }

    #[test]
    fn on_the_way_rooms_change_hands_once_and_the_nearest_have_theirs() {
        let mut line = Line::new(9_000);
        (0..600).for_each(|_| _ = line.frame(u32::MAX));
        let mut written = 0;
        for step in 0..12_000 {
            // A zone a second, and to and fro over each border.
            // There and back: from one end to the other would be a jump, and those `forgive`.
            let on = step / 120 % 114;
            line.eye = on.min(114 - on) + (step / 7) % 2;
            let (parts, _) = line.frame(500);
            let rooms = line.news.took.len();
            assert!(rooms <= 2, "{rooms} rooms in one picture");
            written += parts;
            let own = line.rooms.of(line.eye as usize);
            assert!(
                step < 240 || own.is_some(),
                "the camera's own zone has none"
            );
        }
        // Nearly two laps past all zones, and little more than each one's rows once a lap.
        let once: u32 = (0..Line::ZONES).map(Line::len).sum();
        assert!(written < 3 * once, "{written} parts for {once} on the way");
    }

    #[test]
    fn nobody_has_to_leave_for_nothing() {
        let mut rooms = Rooms::new(4, rows(0, 100), rows(0, 0));
        let mut news = News::default();
        let mut ask = |rooms: &mut Rooms, place, away, parts| {
            let wants = [Want {
                place,
                away,
                parts,
                poses: 0,
                slides: false,
            }];
            let far = |i: usize| [1, 5, 9, 3][i];
            rooms.share(&wants, 0.0, u32::MAX, far, |_| u32::MAX, &mut news);
            (
                news.took.len(),
                std::mem::take(&mut news.less),
                news.without.len(),
            )
        };
        assert_eq!(ask(&mut rooms, 0, 1, 40), (1, vec![], 0));
        assert_eq!(ask(&mut rooms, 1, 5, 30), (1, vec![], 0));
        assert_eq!(ask(&mut rooms, 2, 9, 30), (1, vec![], 0));
        // The two farther ones have 60 together, and that isn't enough.
        assert_eq!(ask(&mut rooms, 3, 3, 61), (0, vec![], 1));
        // For 30 one of them is enough, and that's the farther one.
        assert_eq!(ask(&mut rooms, 3, 3, 30), (1, vec![2], 0));
        // One that grows may stand where it stood.
        assert_eq!(ask(&mut rooms, 0, 1, 70), (1, vec![1], 0));
    }

    #[test]
    fn who_had_to_wait_is_late_and_nobody_else() {
        let mut rooms = Rooms::new(3, rows(0, 100), rows(0, 0));
        let mut news = News::default();
        let mut ask = |rooms: &mut Rooms, wants: &[(u32, u32)]| {
            let want = |&(place, parts)| Want {
                place,
                away: 1,
                parts,
                poses: 0,
                slides: false,
            };
            let wants: Vec<_> = wants.iter().map(want).collect();
            rooms.share(&wants, 9.0, u32::MAX, |_| 1, |_| u32::MAX, &mut news);
            let took = news.took.iter().map(|t| (t.place, t.late_from));
            took.collect::<Vec<_>>()
        };
        assert_eq!(ask(&mut rooms, &[(0, 60), (1, 50)]), [(0, None)]);
        // The first grows, but not yet, and the second still waits.
        assert_eq!(ask(&mut rooms, &[(0, 110), (1, 50)]), []);
        rooms.leave(0);
        assert_eq!(
            ask(&mut rooms, &[(1, 50), (2, 10)]),
            [(1, Some(0)), (2, None)]
        );
        assert_eq!(ask(&mut rooms, &[(1, 95)]), []);
        rooms.leave(2);
        // What it had shown all the time doesn't come in again.
        assert_eq!(ask(&mut rooms, &[(1, 95)]), [(1, Some(50))]);
    }

    #[test]
    fn nothing_grows_while_it_still_slides_in() {
        let mut rooms = Rooms::new(1, rows(0, 100), rows(0, 10));
        let mut news = News::default();
        let mut ask = |parts, slides| {
            let want = Want {
                place: 0,
                away: 0,
                parts,
                poses: 3,
                slides,
            };
            rooms.share(&[want], 9.0, u32::MAX, |_| 0, |_| u32::MAX, &mut news);
            let took = news
                .took
                .first()
                .map(|t| (t.late_from, t.grew, t.room.parts.len));
            (took, news.later, news.bytes)
        };
        let (first, later, whole) = ask(10, false);
        assert_eq!((first, later), (Some((None, false, 10)), false));
        assert_eq!(ask(20, true), (None, true, 0));
        // What it had to wait with comes in late, and its movers needn't be written again.
        let (grown, later, less) = ask(20, false);
        assert_eq!((grown, later), (Some((Some(10), true, 20)), false));
        assert!(less < whole);
    }
}
