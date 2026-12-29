//! Where tiles of numbers lie on the card. The streamer gives every tile a slot and doesn't know what is in it. One
//! that holds numbers, `texture_form::EXACT8`, gets a place in a small pool of its own instead, and its slot stays
//! empty for as long.

use crate::zone::Whole;
use gpu::rows::{NONE, NUMBERS_STEP};

const NO_PLACE: u16 = u16::MAX;

pub struct Numbers {
    /// By slot of the streamer: its place in the pool of numbers.
    places: Vec<u16>,
    free: Vec<u16>,
    /// So many places there are, and so many there may be.
    room: u32,
    most: u32,
    /// Tiles that found no place. `ws_sure` in shade.wgsl says so, and for `ws_tex` a smaller mip stands in: a wrong number.
    /// Every test takes one for an error.
    pub lost: u32,
}

impl Numbers {
    pub fn new(slots: u32, most: u32) -> Self {
        Self { places: vec![NO_PLACE; slots as usize], free: Vec::new(), room: 0, most, lost: 0 }
    }
    /// How many places the pool on the card has to have now.
    pub fn room(&self) -> u32 {
        self.room
    }
    /// Nothing is on the card any more.
    pub fn forget(&mut self) {
        *self = Self::new(self.places.len() as u32, self.most);
    }

    /// A tile comes into this slot. If it holds numbers: where they go. There is always more room, up to the most.
    pub fn came(&mut self, slot: u32, numbers: bool) -> Option<u32> {
        // A tile that was given up half way never says that it left.
        self.left(slot);
        if !numbers {
            return None;
        }
        if self.free.is_empty() && self.room < self.most {
            let old = self.room;
            self.room = (old + NUMBERS_STEP).min(self.most);
            self.free.extend((old as u16..self.room as u16).rev());
        }
        let Some(place) = self.free.pop() else {
            self.lost += 1;
            return None;
        };
        self.places[slot as usize] = place;
        Some(place as u32)
    }
    /// The tile in this slot isn't in the table any more, so the next frame may write over it.
    pub fn left(&mut self, slot: u32) {
        let place = std::mem::replace(&mut self.places[slot as usize], NO_PLACE);
        if place != NO_PLACE {
            self.free.push(place);
        }
    }
    /// What the table of tiles says of a tile of numbers in this slot.
    pub fn place(&self, slot: u32) -> u32 {
        match self.places[slot as usize] {
            NO_PLACE => NONE,
            p => p as u32,
        }
    }
}

/// The pictures that are always whole on the card, `texture_form::WHOLE8`: which of their tiles are there. Each zone that is
/// near may have one, and neighbours don't share.
#[derive(Default)]
pub struct Wholes {
    all: Vec<One>,
}
struct One {
    kind: u32,
    /// Where it lies among its kind's tiles.
    lies: Whole,
    here: Vec<bool>,
}

impl Wholes {
    /// A tile of a kind's picture comes. True if the picture has to be made first.
    pub fn came(&mut self, kind: u32, lies: Whole, tile: u32) -> bool {
        let at = self.all.iter().position(|o| o.kind == kind);
        let one = match at {
            Some(i) => &mut self.all[i],
            None => {
                self.all.push(One { kind, lies, here: vec![false; lies.count() as usize] });
                self.all.last_mut().expect("just pushed")
            }
        };
        one.here[(tile - lies.first) as usize] = true;
        at.is_none()
    }
    /// The streamer gave up a tile, one that was there or one of a block that only began to come. True if that was the
    /// last, so the picture can go.
    pub fn left(&mut self, kind: u32, tile: u32) -> bool {
        let Some(i) = self.all.iter().position(|o| o.kind == kind && o.lies.place(tile).is_some()) else { return false };
        let one = &mut self.all[i];
        one.here[(tile - one.lies.first) as usize] = false;
        let is_last = !one.here.contains(&true);
        if is_last {
            self.all.remove(i);
        }
        is_last
    }
    /// Is all of this kind's picture there?
    pub fn is_whole(&self, kind: u32) -> bool {
        self.all.iter().any(|o| o.kind == kind && !o.here.contains(&false))
    }
}

/// Do any two of these zones find places for all their tiles of numbers at once, as neighbours do? If not, one of them
/// gets a coarser mip of a table: edges and tracks of its roads go soft, and only the page's report says why.
pub fn fit(zones: &[(String, u32)], places: u32) -> Result<String, String> {
    let mut most: Vec<_> = zones.iter().filter(|z| z.1 > 0).collect();
    most.sort_by_key(|z| std::cmp::Reverse(z.1));
    most.truncate(2);
    let sum: u32 = most.iter().map(|z| z.1).sum();
    let who: Vec<String> = most.iter().map(|z| format!("{} has {}", z.0, z.1)).collect();
    let said = format!("tiles of numbers: two neighbours have {sum} at most, for {places} places; {}", who.join(", "));
    if sum > places { Err(format!("{said}. Raise `PoolSizes::numbers`, or make a table smaller")) } else { Ok(said) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picture_is_whole_once_all_its_tiles_came_and_goes_with_the_last() {
        let w = Whole { at: 3, tiles: [2, 2], first: 40 };
        assert_eq!([39, 40, 43, 44].map(|t| w.place(t)), [None, Some([0, 0]), Some([1, 1]), None]);
        let mut all = Wholes::default();
        for (i, tile) in [42, 40, 41, 43].into_iter().enumerate() {
            assert!(!all.is_whole(7));
            assert_eq!(all.came(7, w, tile), i == 0);
        }
        assert!(all.is_whole(7) && !all.is_whole(8));
        assert!(!all.left(7, 41) && !all.is_whole(7), "one is missing");
        assert!(!all.came(7, w, 41) && all.is_whole(7));
        assert!(!all.left(7, 90), "another picture's tile");
        assert_eq!([40, 41, 42, 43].map(|t| all.left(7, t)), [false, false, false, true]);
        assert!(!all.left(7, 43) && all.came(7, w, 40), "it is made anew");
    }

    #[test]
    fn two_neighbours_have_one_each() {
        // Their tiles have the same numbers, and come mixed, as they do when one flies in between the two.
        let (a, b) = (Whole { at: 0, tiles: [2, 1], first: 40 }, Whole { at: 5, tiles: [3, 1], first: 40 });
        let mut all = Wholes::default();
        assert_eq!([all.came(7, a, 40), all.came(8, b, 40), all.came(8, b, 41)], [true, true, false]);
        assert_eq!([all.came(7, a, 41), all.is_whole(7), all.is_whole(8)], [false, true, false]);
        assert!(!all.came(8, b, 42) && all.is_whole(7) && all.is_whole(8), "both at once");
        assert_eq!([all.left(7, 40), all.left(7, 41)], [false, true]);
        assert!(!all.is_whole(7) && all.is_whole(8), "the other one stays");
    }

    #[test]
    fn two_neighbours_fit_or_it_says_who_does_not() {
        let zones = |n: &[u32]| -> Vec<_> { n.iter().map(|&n| (format!("zone {n}"), n)).collect() };
        let places = gpu::rows::PoolSizes::LAPTOP.numbers;
        assert!(fit(&[], places).is_ok() && fit(&zones(&[0, places, 0]), places).is_ok());
        // Three at once needn't fit: the two greatest count, wherever they stand in the list.
        assert!(fit(&zones(&[187, 40, places - 187, 40]), places).is_ok());
        let e = fit(&zones(&[187, 40, places - 186]), places).unwrap_err();
        assert!(e.contains("zone 187 has 187") && !e.contains("zone 40"), "{e}");
    }

    #[test]
    fn a_place_has_one_tile_and_comes_back() {
        let mut n = Numbers::new(1_000, 8);
        let places: Vec<u32> = (0..8).map(|s| n.came(s * 3, true).unwrap()).collect();
        let mut sorted = places.clone();
        sorted.sort_unstable();
        assert_eq!(sorted, (0..8).collect::<Vec<_>>());
        assert!((0..8).all(|s| n.place(s * 3) == places[s as usize]));
        // Full: the tile isn't there, and nobody else's place is given away.
        assert_eq!((n.came(500, true), n.place(500), n.lost), (None, NONE, 1));
        assert!((0..8).all(|s| n.place(s * 3) == places[s as usize]));
        n.left(3);
        assert_eq!((n.place(3), n.came(500, true)), (NONE, Some(places[1])));
        // Gone twice is gone once.
        n.left(3);
        assert_eq!(n.came(501, true), None);
        // A colour in a slot of numbers that nobody said good-bye to.
        assert_eq!((n.came(500, false), n.place(500)), (None, NONE));
        assert_eq!(n.came(502, true), Some(places[1]));
        n.forget();
        assert!((0..8).all(|s| n.came(s, true).is_some()) && n.came(9, true).is_none());
    }

    #[test]
    fn there_is_only_room_for_what_comes() {
        let mut n = Numbers::new(2_000, 600);
        assert_eq!((n.came(1, false), n.room()), (None, 0), "a world of colours takes nothing");
        assert!((0..256).all(|s| n.came(s, true) == Some(s)) && n.room() == 256);
        n.left(7);
        assert_eq!((n.came(900, true), n.room()), (Some(7), 256), "a free place comes first");
        assert_eq!((n.came(901, true), n.room()), (Some(256), 512));
        assert!((0..256).filter(|s| *s != 7).all(|s| n.place(s) == s), "nobody moves");
        assert_eq!((1_000..1_343).filter(|s| n.came(*s, true).is_some()).count(), 343);
        assert_eq!((n.room(), n.lost, n.came(1_400, true), n.lost), (600, 0, None, 1));
    }
}
