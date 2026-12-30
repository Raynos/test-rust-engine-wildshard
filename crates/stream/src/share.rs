//! Who gets the page store when not all of it fits, with `Config::copies_stay`. First the coarsest whole form of everything in the
//! view: that is always asked for and loads first. Then finer steps, by dots on the screen: [`Room::near`] shortens what is kept whole
//! close by once detail has come down as far as it goes. What is out of the view gets what is left, [`Room::ring`], and goes first.

use crate::brain::{Brain, USED};

/// Over this share of the store something has to go, and under that more may come.
const FULL: [f32; 2] = [0.95, 0.86];
/// What is near is never kept whole over less than this share of its distance.
const NEAR_LEAST: f32 = 0.25;
/// It comes back by no more than this at once.
const NEAR_BACK: f32 = 1.5;
/// Seconds until a change can be told by what is asked for, and until what was too much is tried again.
const TELLS_S: f64 = 0.4;
const AGAIN_S: f64 = 15.0;
/// So long detail has to stand before what is out of the view gets anything: what it still wants for the view goes first.
const RESTS_S: f64 = 2.0;

#[derive(Clone, Copy, Debug)]
pub struct Room {
    /// Up to this share of its distance the last shape of a model stays loaded out of the view.
    pub ring: f32,
    /// This share of the distance up to which finer steps stay however little detail there is.
    pub near: f32,
    changed_at: f64,
    /// It brought too much the last time: not before then.
    again_at: f64,
}

impl Default for Room {
    fn default() -> Self {
        Self { ring: 0.0, near: 1.0, changed_at: 0.0, again_at: 0.0 }
    }
}

impl Room {
    /// `full`: how much of the store is asked for. `rested`: seconds since detail last changed. `idle`: nothing is on its way.
    /// `starves`: all distances are still shorter than they should be, or zones' own look is. Then nothing else gets more, and what lies out
    /// of the view gives back what it has: in December 2026 it filled the store to nine tenths while the city stood at an eighth for good.
    fn next(self, now: f64, full: f32, rested: f64, idle: bool, starves: bool) -> Room {
        if starves && self.ring > 0.0 {
            return Room { ring: 0.0, ..self };
        }
        if now - self.changed_at <= TELLS_S {
            return self;
        }
        let (mut room, may_again) = (self, now > self.again_at);
        if full > FULL[0] && self.ring > 0.0 {
            (room.ring, room.again_at) = (0.0, now + AGAIN_S);
        } else if full > FULL[0] && rested > TELLS_S {
            room.near = (self.near * (FULL[0] / full).clamp(0.6, 0.95)).max(NEAR_LEAST);
            room.again_at = now + AGAIN_S;
        } else if starves {
            return self;
        } else if full < FULL[1] && self.near < 1.0 && (may_again || full < FULL[1] * 0.8) {
            room.near = (self.near * (FULL[1] / full.max(0.1)).clamp(1.1, NEAR_BACK)).min(1.0);
        } else if full < FULL[1] && self.near >= 1.0 && self.ring < 1.0 && may_again && idle && rested > RESTS_S {
            room.ring = (self.ring + 0.125).min(1.0);
        }
        room
    }
}

impl Brain {
    pub(crate) fn share_room(&mut self) {
        if !self.cfg.copies_stay {
            return;
        }
        let was = self.room;
        self.room = if self.jump {
            // Coarse forms of all there is come first, and zones' own look right here. What else is near gets finer after that.
            let near = if self.cfg.begins_least { NEAR_LEAST } else { was.near };
            Room { near, changed_at: self.now, ..Room::default() }
        } else {
            // By what pages take as well: tight ones are full long before their number is.
            let full = self.stats.full[0];
            was.next(self.now, full, self.now - self.sizes.changed_at(), self.follow.waiting[0] == 0, self.starves())
        };
        if (self.room.ring, self.room.near) == (was.ring, was.near) {
            return;
        }
        self.room.changed_at = self.now;
        for id in 0..self.nodes.len() as u32 {
            if self.nodes[id as usize].is(USED) {
                self.look_later(id);
                self.cut_due.push(id);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A store that asks for `all` of itself, and for so much less with a shorter ring and less near by.
    fn settle(mut room: Room, all: impl Fn(&Room) -> f32, seconds: f64) -> Room {
        let from = room.changed_at;
        for i in 1..=(seconds * 10.0) as u32 {
            let now = from + f64::from(i) * 0.1;
            let next = room.next(now, all(&room), 9.0, true, false);
            let changed = (next.ring, next.near) != (room.ring, room.near);
            room = Room { changed_at: if changed { now } else { room.changed_at }, ..next };
        }
        room
    }

    #[test]
    fn what_is_out_of_the_view_goes_before_anything_near() {
        let full = Room { ring: 1.0, ..Room::default() };
        let next = full.next(1.0, 1.2, 9.0, true, false);
        assert_eq!((next.ring, next.near), (0.0, 1.0));
        let next = Room { changed_at: 1.0, ..next }.next(2.0, 1.2, 9.0, true, false);
        assert!(next.ring == 0.0 && next.near < 1.0);
        // As long as detail still comes down, that alone may be enough.
        assert_eq!(Room::default().next(1.0, 1.2, 0.1, true, false).near, 1.0);
        // While the view itself is short of something, what is out of it gives back all it has, and nothing near by gets finer.
        let short = Room { ring: 0.5, near: 0.5, ..Room::default() }.next(1.0, 0.5, 9.0, true, true);
        assert_eq!((short.ring, short.near), (0.0, 0.5));
        assert_eq!(short.next(2.0, 0.5, 9.0, true, true).near, 0.5);
        // And as long as it rises, it needs the room itself.
        assert_eq!(Room::default().next(1.0, 0.5, 0.1, true, false).ring, 0.0);
    }

    #[test]
    fn a_store_with_room_fills_up_and_one_too_small_comes_to_rest() {
        let all = settle(Room::default(), |r| 0.4 + 0.2 * r.ring, 20.0);
        assert_eq!((all.ring, all.near), (1.0, 1.0));
        let tight = |r: &Room| 0.5 + 0.8 * r.near + 0.4 * r.ring;
        let less = settle(Room::default(), tight, 10.0);
        assert!(less.ring == 0.0 && less.near >= NEAR_LEAST && tight(&less) <= FULL[0], "{less:?}");
    }
}
