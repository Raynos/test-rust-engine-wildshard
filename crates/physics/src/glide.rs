//! Gliding: whoever presses jump in the air and holds it sinks slowly and flies where they look. A press that is
//! still a jump comes first, and the glide opens at the top of it. It ends with the key, and on the ground.

use crate::walker::{STEP, Wish};
use glam::{Quat, Vec3};

/// Metres a second ahead and down, and how much more of both for somebody who looks straight at the ground.
const AHEAD: f32 = 10.0;
const SINKS: f32 = 2.0;
const DIVES: [f32; 2] = [6.0, 4.0];
/// And down for somebody who dropped out of a sea and touches no key.
const DROPS: f32 = 9.0;
/// A look down begins to count here, as the sine of its angle, and counts fully so much further down.
const LOOKS_DOWN: [f32; 2] = [0.4, 0.4];
/// Radians a second that it turns at most.
const TURNS: f32 = 2.2;
/// Per second: how soon the speed ahead follows, and how soon a fall is caught.
const FOLLOWS: f32 = 1.6;
const CATCHES: f32 = 5.0;

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Glide {
    /// Jump was pressed in the air, and not let go since.
    asked: bool,
    open: bool,
    /// It opened by itself, without the key: below a sea that hangs in the air, a long way over the ground.
    alone: bool,
}

/// The part of a gap that closes in one step, at so much each second.
fn part(each: f32) -> f32 {
    1.0 - (-each * STEP).exp()
}

impl Glide {
    /// Jump was pressed.
    pub fn press(&mut self, on_ground: bool) {
        self.asked = !on_ground;
    }
    /// Something else carries it, for now.
    pub fn fold(&mut self) {
        self.open = false;
    }
    /// Opens it without the key, until the ground or water.
    pub fn opens_alone(&mut self) {
        self.alone = true;
    }
    pub fn is_open(&self) -> bool {
        self.open
    }

    /// The speed after a step in the air, if it glides.
    pub fn glide(&mut self, velocity: Vec3, wish: &Wish) -> Option<Vec3> {
        self.asked &= wish.holds;
        self.open = (self.asked || self.alone) && (self.open || velocity.y <= 0.0);
        if !self.open {
            return None;
        }
        let look = wish.look.normalize_or_zero();
        let level = velocity.with_y(0.0);
        // Where the keys say, else where the eyes look.
        let to = wish.way.with_y(0.0).try_normalize();
        let to = to.or_else(|| look.with_y(0.0).try_normalize());
        let now = level.try_normalize().or(to).unwrap_or(Vec3::Z);
        let to = to.unwrap_or(now);
        let off = now.cross(to).y.atan2(now.dot(to));
        let way = Quat::from_rotation_y(off.clamp(-TURNS * STEP, TURNS * STEP)) * now;

        let dives = ((-look.y - LOOKS_DOWN[0]) / LOOKS_DOWN[1]).clamp(0.0, 1.0);
        let fast = level.length();
        // Who dropped out of a sea and touches no key sinks straight down.
        let still = self.alone && !self.asked && wish.way.with_y(0.0) == Vec3::ZERO;
        let ahead = if still { 0.0 } else { AHEAD + DIVES[0] * dives };
        let fast = fast + (ahead - fast) * part(FOLLOWS);
        let sinks = if still { DROPS } else { SINKS + DIVES[1] * dives };
        let up = velocity.y + (-sinks - velocity.y) * part(CATCHES);
        Some((way * fast).with_y(up))
    }
}
