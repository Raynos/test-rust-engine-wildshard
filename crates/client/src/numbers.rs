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
}
