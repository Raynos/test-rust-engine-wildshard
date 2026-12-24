//! A hand goes up and waves. No clip says it, so any hero can, on foot and in a saddle.

use crate::file::{Hero, Joint};
use crate::pose::{Pose, toward};
use crate::sit::{Sitter, frame};
use glam::{Quat, Vec3};

/// Seconds from the press to where the hand goes down again, and to raise it.
pub const WAVES: f32 = 2.4;
pub(crate) const RAISES: f32 = 0.3;
/// So often to and fro in a second.
const TIMES: f32 = 1.7;
/// Where the right upper arm points, and radians that the forearm stands outwards, in the middle and to either side.
const UPPER: Vec3 = Vec3::new(-0.93, 0.25, 0.3);
const OUTWARDS: f32 = 0.25;
const SWINGS: f32 = 0.42;

/// A raised hand.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Wave {
    /// How much of the way it is up, 0 to 1.
    pub up: f32,
    /// To the left, -1, or to the right, 1.
    pub swing: f32,
}

/// Where the hand is, so many seconds after the wave began.
pub(crate) fn swing(seconds: f32) -> f32 {
    (seconds * TIMES * std::f32::consts::TAU).sin()
}

/// Raises the right hand of whoever stands or sits in `pose`.
pub(crate) fn wave(hero: &Hero, pose: &mut Pose, w: Wave) {
    let joints = [Joint::UpperArmRight, Joint::ForearmRight, Joint::HandRight];
    let [Some(a), Some(b), Some(c)] = joints.map(|j| hero.joint(j)) else {
        return;
    };
    let was = [a, b, c].map(|i| pose.turns[i]);
    let mut s = Sitter::new(hero, pose);
    let [ra, rb, rc] = [a, b, c].map(|i| s.rest[i].1);
    let upper = UPPER.normalize();
    let fore = Quat::from_rotation_z(OUTWARDS + SWINGS * w.swing) * Vec3::Y;
    let to = s.place(a) + upper * ra.distance(rb) + fore * rb.distance(rc);
    let (elbow, behind) = (upper - fore, Vec3::NEG_Z);
    s.reach([a, b, c], to, elbow, behind);
    // The resting hand hangs from a slanting arm. Now it stands on the arm, by the bones of its fingers.
    let fingers = hero.bones.iter().enumerate();
    let (sum, many) = fingers
        .filter(|(_, bone)| bone.parent == Some(c as u16))
        .fold((Vec3::ZERO, 0.0), |(sum, n), (i, _)| {
            (sum + s.rest[i].1, n + 1.0)
        });
    if many > 0.0 {
        let way = sum / many - rc;
        let turn = frame(fore, elbow) * frame(way, behind).inverse() * s.rest[c].0;
        s.put(c, turn, None);
    }
    for (i, was) in [a, b, c].into_iter().zip(was) {
        pose.turns[i] = toward(was, pose.turns[i], w.up);
    }
}
