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

/// The one picture that is always whole on the card, `texture_form::WHOLE8`: which of its tiles are there. One zone at a
/// time has one, the first that comes near.
#[derive(Default)]
pub struct WholeOne {
    /// The kind of zone it belongs to, and where it lies among its tiles.
    of: Option<(u32, Whole)>,
    here: Vec<bool>,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lands {
    /// The picture has to be made first.
    New,
    More,
    /// Another zone's picture is there.
    Taken,
}

impl WholeOne {
    /// A tile of a kind's picture comes. `tabled`: does a kind have its tables on the card?
    pub fn came(&mut self, kind: u32, w: Whole, tile: u32, tabled: impl Fn(u32) -> bool) -> Lands {
        let is_new = match self.of {
            Some((k, _)) if k != kind && tabled(k) => return Lands::Taken,
            Some((k, _)) => k != kind,
            None => true,
        };
        if is_new {
            self.of = Some((kind, w));
            self.here = vec![false; w.count() as usize];
        }
        self.here[(tile - w.first) as usize] = true;
        if is_new { Lands::New } else { Lands::More }
    }
    /// The streamer gave up a tile. True if that was the last, so the picture can go.
    pub fn left(&mut self, kind: u32, tile: u32) -> bool {
        let Some((_, w)) = self.of.filter(|o| o.0 == kind && o.1.place(tile).is_some()) else { return false };
        self.here[(tile - w.first) as usize] = false;
        let is_last = !self.here.contains(&true);
        if is_last {
            self.of = None;
        }
        is_last
    }
    /// Is all of this kind's picture there?
    pub fn is_whole(&self, kind: u32) -> bool {
        self.of.is_some_and(|o| o.0 == kind) && !self.here.contains(&false)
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
        let mut one = WholeOne::default();
        for (i, tile) in [42, 40, 41, 43].into_iter().enumerate() {
            assert!(!one.is_whole(7));
            assert_eq!(one.came(7, w, tile, |_| true), if i == 0 { Lands::New } else { Lands::More });
        }
        assert!(one.is_whole(7) && !one.is_whole(8));
        assert!(!one.left(7, 41) && !one.is_whole(7), "one is missing");
        assert_eq!(one.came(8, w, 40, |_| true), Lands::Taken, "no two at a time");
        assert_eq!(one.came(7, w, 41, |_| true), Lands::More);
        assert!(one.is_whole(7));
        assert!(!one.left(7, 90), "another picture's tile");
        assert_eq!([40, 41, 42, 43].map(|t| one.left(7, t)), [false, false, false, true]);
        assert_eq!(one.came(8, w, 40, |_| true), Lands::New);
        assert_eq!(one.came(7, w, 40, |_| false), Lands::New, "what a zone without tables left behind");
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
        assert!((0..256).all(|s| n.came(s, true) == Some(s as u32)) && n.room() == 256);
        n.left(7);
        assert_eq!((n.came(900, true), n.room()), (Some(7), 256), "a free place comes first");
        assert_eq!((n.came(901, true), n.room()), (Some(256), 512));
        assert!((0..256).filter(|s| *s != 7).all(|s| n.place(s) == s as u32), "nobody moves");
        assert_eq!((1_000..1_343).filter(|s| n.came(*s, true).is_some()).count(), 343);
        assert_eq!((n.room(), n.lost, n.came(1_400, true), n.lost), (600, 0, None, 1));
    }
}
