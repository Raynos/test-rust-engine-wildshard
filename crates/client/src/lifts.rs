//! What stands at a lift's stop: when it comes, and when it goes on. Everybody reads the same there, since lifts go by
//! the world's clock alone.

use crate::camera::WorldPos;
use glam::Vec3;
use net::Name;
use touch::Stop;

/// It stands so many metres over the deck's middle.
const OVER: f32 = 1.9;
/// From so many seconds on it counts in steps of `STEPS`: each new text has to be painted.
const FINE: f32 = 10.0;
const STEPS: f32 = 5.0;

/// Whole seconds, never fewer than are left.
fn left(seconds: f32) -> u32 {
    let step = if seconds > FINE { STEPS } else { 1.0 };
    ((seconds / step).ceil() * step).max(1.0) as u32
}

/// `at` is where the deck's middle is while it rests.
pub fn sign(at: WorldPos, stop: &Stop) -> Option<(WorldPos, Name)> {
    let word = if stop.here { "Leaves" } else { "Lift" };
    let text = format!("{word} in {} s", left(stop.seconds));
    Some((at.moved(Vec3::Y * OVER), Name::of(&text)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reads(here: bool, seconds: f32) -> String {
        let at = WorldPos::new([3, 4], Vec3::ZERO);
        let stop = Stop {
            at: Vec3::ZERO,
            here,
            seconds,
        };
        sign(at, &stop).expect("a sign").1.as_str().to_owned()
    }

    #[test]
    fn a_sign_says_when_a_lift_comes_and_when_it_leaves() {
        assert_eq!(reads(false, 41.2), "Lift in 45 s");
        assert_eq!(reads(false, 134.9), "Lift in 135 s");
        assert_eq!(reads(false, 9.1), "Lift in 10 s");
        assert_eq!(reads(true, 3.4), "Leaves in 4 s");
        assert_eq!(reads(true, 0.0), "Leaves in 1 s");
    }
}
