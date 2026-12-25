//! Where the pieces of one zone's file lie on the player's disk, as one worker knows it: `kept` reads by it.

use std::collections::HashMap;

use crate::desk::Memory;

/// By piece: its place on disk.
pub struct Places {
    zone: u32,
    at: HashMap<u32, u64>,
}

impl Places {
    pub fn new(zone: u32) -> Places {
        Places {
            zone,
            at: HashMap::new(),
        }
    }

    pub fn get(&self, piece: u32) -> Option<u64> {
        self.at.get(&piece).copied()
    }

    /// On disk or in this worker's memory.
    pub fn has(&self, piece: u32, memory: &Memory) -> bool {
        self.at.contains_key(&piece) || memory.get((self.zone, piece)).is_some()
    }

    /// The keeper says where a piece lies. None: nowhere any more. It tells everybody when something moves, also
    /// who can't read there: they have what they need in memory, and a place would only make them call a good
    /// piece damaged.
    pub fn told(&mut self, piece: u32, at: Option<u64>, can_read: bool) {
        match at.filter(|_| can_read) {
            Some(at) => self.at.insert(piece, at),
            None => self.at.remove(&piece),
        };
    }

    /// A piece is wrong. Returns where it should have been on disk.
    pub fn forget(&mut self, piece: u32, memory: &mut Memory) -> Option<u64> {
        memory.remove((self.zone, piece));
        self.at.remove(&piece)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Without a disk the keeper's store is in the memory of another worker. When it tidies up there, whoever
    /// believed the new places called all that had moved damaged, and it came over the line again and again.
    #[test]
    fn who_cannot_read_the_disk_believes_no_place() {
        let (mut places, mut memory) = (Places::new(0), Memory::default());
        places.told(3, Some(27_578_015), false);
        assert!(!places.has(3, &memory), "it can't be read there");
        assert_eq!(places.forget(3, &mut memory), None);
        memory.put((0, 3), vec![1; 8]);
        places.told(3, Some(27_578_015), false);
        assert!(
            places.has(3, &memory) && places.forget(3, &mut memory).is_none(),
            "what is in memory is good"
        );
        assert!(!places.has(3, &memory), "it was wrong, so it is gone");
        // Who can read there believes it, until the piece lies nowhere any more.
        places.told(3, Some(27_578_015), true);
        assert!(places.has(3, &memory) && places.get(3) == Some(27_578_015));
        places.told(3, None, true);
        assert!(!places.has(3, &memory));
    }
}
