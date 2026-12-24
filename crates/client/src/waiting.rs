//! A zone's own mounts stand about in it, saddled, for anyone. Whoever calls one beside such a one takes that: they are
//! in its saddle where it stands, and it is theirs from that moment, so there never are two. It stands there again
//! after they got off, once nobody looks there. The others still see it.

use glam::Vec3;

use crate::camera::WorldPos;

/// Metres from which one is taken.
pub const REACH: f32 = 15.0;
/// Further off than so many metres nobody sees it come back. Nearer than so many it may be beside the camera.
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

/// What becomes of the one that they called last.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Call {
    /// Its file is on its way, or the ground is.
    Comes,
    Rides,
    /// They got off, or it can't be had.
    Over,
}

impl Taken {
    /// Goes on for a frame. None: it stands there again.
    pub fn go(mut self, eye: WorldPos, looks: Vec3, call: Call) -> Option<Self> {
        let to = self.at.from(eye);
        let far = to.length();
        let seen = far < CLOSE || far < FAR && to.dot(looks) > SIDE * far;
        self.away = match call {
            Call::Rides => true,
            Call::Comes => self.away,
            Call::Over => self.away && seen,
        };
        (call != Call::Over || self.away).then_some(self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_goes_as_they_get_on_and_comes_back_while_nobody_looks() {
        let at = |z| WorldPos::new([0, 0], Vec3::new(0.0, 0.0, z));
        let there = Taken {
            place: 0,
            mover: 3,
            at: at(0.0),
            away: false,
        };
        let (to, off) = (Vec3::NEG_Z, Vec3::Z);
        // Its file is on its way, and it still stands there, whether they look or not.
        let t = there.go(at(10.0), to, Call::Comes).unwrap();
        assert!(!t.away);
        assert!(!t.go(at(10.0), off, Call::Comes).unwrap().away);
        // They are on it, and look at where it stood: there aren't two.
        let t = t.go(at(10.0), to, Call::Rides).unwrap();
        assert!(t.away);
        // They get off while they look there.
        let t = t.go(at(20.0), to, Call::Over).unwrap();
        assert!(t.away);
        assert_eq!(t.go(at(20.0), off, Call::Over), None);
        // It couldn't be had.
        assert_eq!(there.go(at(10.0), to, Call::Over), None);
    }
}
