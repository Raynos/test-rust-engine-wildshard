//! Room on the card for what a placed zone needs only while its models show: the state of their
//! parts, and the poses of its movers. From high up that's many hundreds of zones, each with its
//! own number of parts, so every zone gets just what it needs.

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

pub struct Rooms {
    /// By place.
    held: Vec<Option<Room>>,
    /// The places that have one.
    list: Vec<u32>,
    parts: Free,
    poses: Free,
}

impl Rooms {
    pub fn new(places: usize, parts: Rows, poses: Rows) -> Self {
        Self {
            held: vec![None; places],
            list: Vec::with_capacity(places.min(1024)),
            parts: Free::new(parts),
            poses: Free::new(poses),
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
        Some(room)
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
        rest > 0
    }

    pub fn leave(&mut self, place: usize) {
        if let Some(room) = self.held[place].take() {
            self.list.retain(|&i| i as usize != place);
            self.parts.back(room.parts);
            self.poses.back(room.poses);
        }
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
}
