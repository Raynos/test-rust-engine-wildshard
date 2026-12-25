//! Where tiles of numbers lie on the card. The streamer gives every tile a slot and doesn't know what is in it. One
//! that holds numbers, `texture_form::EXACT8`, gets a place in a small pool of its own instead, and its slot stays
//! empty for as long.

use gpu::rows::NONE;

const NO_PLACE: u16 = u16::MAX;

pub struct Numbers {
    /// By slot of the streamer: its place in the pool of numbers.
    places: Vec<u16>,
    free: Vec<u16>,
    /// Tiles that found no place. A smaller mip stands in for them, or grey if none is there.
    pub lost: u32,
}

impl Numbers {
    pub fn new(slots: u32, places: u32) -> Self {
        let free = (0..places as u16).rev().collect();
        Self { places: vec![NO_PLACE; slots as usize], free, lost: 0 }
    }
    /// Nothing is on the card any more.
    pub fn forget(&mut self) {
        *self = Self::new(self.places.len() as u32, (self.free.len() + self.used()) as u32);
    }
    fn used(&self) -> usize {
        self.places.iter().filter(|p| **p != NO_PLACE).count()
    }

    /// A tile comes into this slot. If it holds numbers: where they go, unless all places are taken.
    pub fn came(&mut self, slot: u16, numbers: bool) -> Option<u32> {
        // A tile that was given up half way never says that it left.
        self.left(slot);
        if !numbers {
            return None;
        }
        let Some(place) = self.free.pop() else {
            self.lost += 1;
            return None;
        };
        self.places[slot as usize] = place;
        Some(place as u32)
    }
    /// The tile in this slot isn't in the table any more, so the next frame may write over it.
    pub fn left(&mut self, slot: u16) {
        let place = std::mem::replace(&mut self.places[slot as usize], NO_PLACE);
        if place != NO_PLACE {
            self.free.push(place);
        }
    }
    /// What the table of tiles says of a tile of numbers in this slot.
    pub fn place(&self, slot: u16) -> u32 {
        match self.places[slot as usize] {
            NO_PLACE => NONE,
            p => p as u32,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
