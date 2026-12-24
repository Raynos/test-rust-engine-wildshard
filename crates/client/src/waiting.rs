//! A zone's own mounts stand about in it, saddled, for anyone. Whoever calls one beside such a one takes that: it goes
//! once nobody looks there, or there would be two, and stands there again after they got off. The others still see it.

use glam::Vec3;

use crate::camera::WorldPos;

/// Metres from which one is taken.
pub const REACH: f32 = 15.0;
/// Further off than so many metres nobody sees it go. Nearer than so many it may be beside the camera.
const FAR: f32 = 250.0;
const CLOSE: f32 = 6.0;
/// Cosine of the angle to the way one looks, 72 degrees. The widest picture's corners are within it.
const SIDE: f32 = 0.3;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Taken {
    /// The place of its zone, and its number among that one's movers.
    pub place: usize,
    pub mover: usize,
    pub at: WorldPos,
    pub away: bool,
}

impl Taken {
    /// Goes on for a frame. `rides`: they still want to ride. None: it stands there again.
    pub fn go(mut self, eye: WorldPos, looks: Vec3, rides: bool) -> Option<Self> {
        let to = self.at.from(eye);
        let far = to.length();
        let seen = far < CLOSE || far < FAR && to.dot(looks) > SIDE * far;
        if !seen {
            self.away = rides;
        }
        (rides || self.away).then_some(self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_goes_and_comes_back_while_nobody_looks() {
        let at = |z| WorldPos::new([0, 0], Vec3::new(0.0, 0.0, z));
        let there = Taken {
            place: 0,
            mover: 3,
            at: at(0.0),
            away: false,
        };
        let (to, off) = (Vec3::NEG_Z, Vec3::Z);
        // They look at it, and it stays.
        let t = there.go(at(10.0), to, true).unwrap();
        assert!(!t.away);
        let t = t.go(at(10.0), off, true).unwrap();
        assert!(t.away);
        // They look back, and get off while they do.
        let t = t.go(at(20.0), to, true).unwrap();
        assert!(t.away);
        let t = t.go(at(20.0), to, false).unwrap();
        assert!(t.away);
        assert_eq!(t.go(at(20.0), off, false), None);
        // Got off before it went.
        assert_eq!(there.go(at(10.0), to, false), None);
        assert!(there.go(at(300.0), to, true).unwrap().away);
    }
}
