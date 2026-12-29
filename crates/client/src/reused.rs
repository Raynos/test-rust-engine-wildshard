//! Room for a body's file that outlives the body: the next one's file goes there too.
//!
//! A WebAssembly memory never shrinks. While somebody stands still for 8 minutes, some 20 bodies come and go around them,
//! each with a file of 1 to 2 MB. In memory of their own they left holes that a larger one didn't fit into, and the
//! drawing worker's memory grew by 2.1 MB for such a file, and for nothing else.

use std::ops::{Deref, DerefMut};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

/// Every one of today's files fits: the largest has 1.98 MiB. A larger one takes new memory once.
const ROOM: usize = 2 << 20;

type Free = Mutex<Vec<Vec<u8>>>;

fn open(free: &Free) -> MutexGuard<'_, Vec<Vec<u8>>> {
    free.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Where rooms wait that nobody uses: as many as were ever in use at once. That is one, and a second if a mount comes meanwhile.
#[derive(Clone, Default)]
pub struct Reused(Arc<Free>);

impl Reused {
    /// An empty room for so many bytes. It comes back by itself when it is dropped.
    pub fn take(&self, bytes: usize) -> Room {
        let old = open(&self.0).pop().filter(|r| r.capacity() >= bytes);
        // One that is too small has gone by now, so the larger one may take its place.
        let room = old.unwrap_or_else(|| Vec::with_capacity(bytes.max(ROOM)));
        Room(room, self.0.clone())
    }
}

/// A room from a `Reused`.
pub struct Room(Vec<u8>, Arc<Free>);

impl Drop for Room {
    fn drop(&mut self) {
        let mut room = std::mem::take(&mut self.0);
        room.clear();
        open(&self.1).push(room);
    }
}
impl Deref for Room {
    type Target = Vec<u8>;
    fn deref(&self) -> &Vec<u8> {
        &self.0
    }
}
impl DerefMut for Room {
    fn deref_mut(&mut self) -> &mut Vec<u8> {
        &mut self.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The sizes of 54's bodies, the largest late.
    const CAME: [usize; 12] = [
        1_180_656, 1_527_696, 1_765_808, 2_012_528, 1_250_848, 1_646_800, 1_524_736, 1_385_440,
        2_078_848, 1_261_088, 1_765_808, 2_078_848,
    ];

    #[test]
    fn however_many_bodies_come_they_all_lie_in_the_same_memory() {
        let files = Reused::default();
        let places: Vec<_> = (CAME.iter().chain(&CAME))
            .map(|&bytes| {
                let mut room = files.take(bytes);
                assert!(room.is_empty(), "something of the one before is left");
                room.resize(bytes, 1);
                (room.as_ptr(), room.capacity())
            })
            .collect();
        assert!(places.iter().all(|p| *p == places[0]), "{places:?}");
        assert_eq!(open(&files.0).len(), 1);
    }

    #[test]
    fn two_at_once_have_two_and_both_are_used_again() {
        let files = Reused::default();
        let (body, mount) = (files.take(1), files.take(1));
        assert_ne!(body.as_ptr(), mount.as_ptr());
        drop((body, mount));
        drop((files.take(1), files.take(1)));
        assert_eq!(open(&files.0).len(), 2);
    }

    #[test]
    fn a_larger_one_takes_the_place_of_the_smaller() {
        let files = Reused::default();
        drop(files.take(1));
        assert!(files.take(ROOM + 1).capacity() > ROOM);
        assert_eq!(open(&files.0).len(), 1);
        assert!(files.take(1).capacity() > ROOM);
    }
}
