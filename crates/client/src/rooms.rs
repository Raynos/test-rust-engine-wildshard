//! Room on the card for what a placed zone needs only while its models show: the state of their
//! parts, and the poses of its movers. From high up that's many hundreds of zones, each with its
//! own number of parts, so every zone gets just what it needs.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Room {
    /// Its first row among the parts.
    pub parts: u32,
    /// Its number among the rooms, for its movers.
    pub number: u32,
    len: u32,
}

pub struct Rooms {
    /// By place.
    held: Vec<Option<Room>>,
    /// First row and length, in order, never touching each other.
    free: Vec<[u32; 2]>,
    numbers: Vec<u32>,
    used: usize,
}

impl Rooms {
    pub fn new(places: usize, parts: u32, numbers: u32) -> Self {
        Self {
            held: vec![None; places],
            free: vec![[0, parts]],
            numbers: (0..numbers).rev().collect(),
            used: 0,
        }
    }

    pub fn of(&self, place: usize) -> Option<Room> {
        self.held[place]
    }

    pub fn used(&self) -> usize {
        self.used
    }

    pub fn all(&self) -> impl Iterator<Item = (usize, Room)> + '_ {
        let rooms = self.held.iter().enumerate();
        rooms.filter_map(|(i, r)| Some((i, (*r)?)))
    }

    /// `None` if it doesn't fit.
    pub fn take(&mut self, place: usize, parts: u32) -> Option<Room> {
        debug_assert!(self.held[place].is_none());
        let at = self.free.iter().position(|f| f[1] >= parts)?;
        let number = self.numbers.pop()?;
        let f = &mut self.free[at];
        let room = Room {
            parts: f[0],
            number,
            len: parts,
        };
        *f = [f[0] + parts, f[1] - parts];
        if f[1] == 0 {
            self.free.remove(at);
        }
        self.held[place] = Some(room);
        self.used += 1;
        Some(room)
    }

    pub fn leave(&mut self, place: usize) {
        let Some(room) = self.held[place].take() else {
            return;
        };
        self.used -= 1;
        self.numbers.push(room.number);
        if room.len == 0 {
            return;
        }
        let at = self.free.partition_point(|f| f[0] < room.parts);
        self.free.insert(at, [room.parts, room.len]);
        for i in [at + 1, at] {
            if i > 0
                && i < self.free.len()
                && self.free[i - 1].iter().sum::<u32>() == self.free[i][0]
            {
                self.free[i - 1][1] += self.free[i][1];
                self.free.remove(i);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rooms_never_overlap_and_all_space_comes_back() {
        let mut rooms = Rooms::new(64, 1000, 40);
        let mut seed = 7u32;
        for _ in 0..20_000 {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            let place = (seed >> 8) as usize % 64;
            if rooms.of(place).is_some() {
                rooms.leave(place);
            } else {
                rooms.take(place, [0, 3, 33, 160][(seed >> 20) as usize % 4]);
            }
            let mut rows: Vec<_> = rooms.all().map(|(_, r)| (r.parts, r.len)).collect();
            rows.extend(rooms.free.iter().map(|f| (f[0], f[1])));
            rows.retain(|r| r.1 > 0);
            rows.sort_unstable();
            let mut next = 0;
            for (at, len) in rows {
                assert_eq!(at, next, "a gap or an overlap");
                next = at + len;
            }
            assert_eq!(next, 1000);
            let mut numbers: Vec<_> = rooms.all().map(|(_, r)| r.number).collect();
            numbers.sort_unstable();
            numbers.dedup();
            assert_eq!(numbers.len(), rooms.used());
        }
        (0..64).for_each(|p| rooms.leave(p));
        assert_eq!((rooms.free.as_slice(), rooms.used()), (&[[0, 1000]][..], 0));
    }

    #[test]
    fn what_does_not_fit_takes_nothing() {
        let mut rooms = Rooms::new(3, 100, 2);
        assert!(rooms.take(0, 80).is_some());
        assert!(rooms.take(1, 30).is_none());
        assert_eq!(rooms.take(1, 20).unwrap().parts, 80);
        // Out of numbers, though nothing is needed.
        assert!(rooms.take(2, 0).is_none());
    }
}
