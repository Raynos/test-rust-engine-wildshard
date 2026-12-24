//! How a hero holds on. No clip says it: the hands go on the edge that they pull up over, or hands and feet on the
//! rungs, wherever those are at this moment, by the joints that all heroes share.

use crate::file::{Hero, Joint};
use crate::play::smooth;
use crate::pose::Pose;
use crate::sit::{Sitter, frame};
use glam::{Quat, Vec2, Vec3};
use std::f32::consts::PI;

/// How somebody climbs, and what they hold.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Climb {
    /// Which way the wall is from them.
    pub yaw: f32,
    /// Metres from the middle of the body to the edge, the rungs or the wall. Less than 0 is behind them.
    pub ahead: f32,
    pub holds: Holds,
}
impl Climb {
    /// All that is known of somebody else.
    pub fn reaches(yaw: f32) -> Self {
        Self {
            yaw,
            ahead: 0.0,
            holds: Holds::Reach,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Holds {
    /// Up, at nobody knows what.
    Reach,
    /// An edge so many metres above the feet.
    Edge(f32),
    /// Rungs, so many metres above the lowest.
    Rungs(f32),
    /// A wall, at so many metres a second to their left and up.
    Wall(Vec2),
}

/// The same in a frame.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Grip {
    Edge {
        ahead: f32,
        up: f32,
    },
    /// So many rounds of the hands, `way` to their left and up, with hands and feet so wide apart.
    Climbs {
        ahead: f32,
        gone: f32,
        way: Vec2,
        wide: f32,
    },
}

pub(crate) fn hold(hero: &Hero, pose: &mut Pose, grip: &Grip) {
    match *grip {
        Grip::Edge { ahead, up } => pull_up(hero, pose, ahead, up),
        Grip::Climbs {
            ahead,
            gone,
            way,
            wide,
        } => climb(hero, pose, ahead, gone, way, wide),
    }
}

/// Metres that somebody gets up until each hand and each foot has moved once: two rungs. Sideways it is this part
/// less, or their feet would cross.
const ROUND: f32 = 0.6;
const ASIDE: f32 = 0.4;
/// This part of it a hand or a foot holds still. In the rest it comes after, so many metres off the wall.
const STILL: f32 = 0.62;
const OFF: f32 = 0.07;
/// The fist is so many metres before the wrist, and the ball of the foot before the ankle.
const FIST: f32 = 0.08;
const BALL: f32 = 0.11;
/// Where the elbows and the knees point, on the left.
const ELBOW: Vec3 = Vec3::new(0.75, -1.0, -0.35);
const KNEE: Vec3 = Vec3::new(0.45, 0.15, 1.0);
/// The same on rungs.
const ELBOW_DOWN: Vec3 = Vec3::new(0.4, -1.0, -0.1);
const KNEE_OUT: Vec3 = Vec3::new(0.62, 0.2, 0.9);

const ARMS: [[Joint; 3]; 2] = [
    [Joint::UpperArmLeft, Joint::ForearmLeft, Joint::HandLeft],
    [Joint::UpperArmRight, Joint::ForearmRight, Joint::HandRight],
];
const LEGS: [[Joint; 3]; 2] = [
    [Joint::ThighLeft, Joint::ShinLeft, Joint::FootLeft],
    [Joint::ThighRight, Joint::ShinRight, Joint::FootRight],
];
const SIDES: [f32; 2] = [1.0, -1.0];

fn bones(hero: &Hero, of: [Joint; 3]) -> Option<[usize; 3]> {
    let [a, b, c] = of.map(|j| hero.joint(j));
    Some([a?, b?, c?])
}

/// Where a hand or a foot is from the middle of its holds, in metres along the way, and off the wall. `gone` counts
/// rounds.
fn hand_over_hand(gone: f32, round: f32) -> [f32; 2] {
    let at = gone.rem_euclid(1.0);
    let half = STILL * round * 0.5;
    if at < STILL {
        return [half - at * round, 0.0];
    }
    let part = (at - STILL) / (1.0 - STILL);
    [
        half * (2.0 * smooth(0.0, 1.0, part) - 1.0),
        OFF * (part * PI).sin(),
    ]
}

/// Puts the hands on an edge and a foot after them. `pose` is how they stand when it is done.
pub(crate) fn pull_up(hero: &Hero, pose: &mut Pose, ahead: f32, up: f32) {
    let stands = *pose;
    let high = up / hero.tall;
    let mut s = Sitter::new(hero, pose);
    // Over the edge with the chest first.
    let lean = 0.42 * smooth(0.0, 0.3, high) * (1.0 - smooth(0.55, 0.95, high));
    if let (Some(spine), Some(head)) = (hero.joint(Joint::Spine), hero.joint(Joint::Head)) {
        let looks = s.turn(head);
        let turn = Quat::from_rotation_x(lean) * s.turn(spine);
        s.put(spine, turn, None);
        let up = Quat::from_rotation_x(-0.35 * smooth(0.8, 1.2, high));
        s.put(head, up * looks, None);
    }
    for (side, leg) in SIDES.into_iter().zip(LEGS) {
        let Some(leg) = bones(hero, leg) else {
            continue;
        };
        let ankle = s.rest[leg[2]].1.y;
        let hangs = Vec3::new(side * 0.1, ankle + 0.1, (ahead - 0.24).clamp(-0.08, 0.06));
        // The left foot comes up in front of the wall, and only over the edge it goes on.
        let comes = if side > 0.0 {
            1.0 - smooth(0.3, 0.72, high)
        } else {
            0.0
        };
        let on = Vec3::new(side * 0.12, up + ankle, (ahead + 0.14).max(0.0));
        let mut to = hangs.lerp(on, comes);
        to.z = hangs.z + (on.z - hangs.z) * smooth(0.8, 1.0, comes);
        // The other one comes last, and never through the edge.
        to.y = to.y.max(if ahead < 0.24 { up + ankle } else { 0.0 });
        s.reach(leg, to, KNEE * Vec3::new(side, 1.0, 1.0), Vec3::Z);
        let toes = 0.55 * (1.0 - comes) * smooth(0.1, 0.4, high);
        let foot = Quat::from_rotation_x(toes) * s.rest[leg[2]].0;
        s.put(leg[2], foot, None);
    }
    for (side, arm) in SIDES.into_iter().zip(ARMS) {
        let Some(arm) = bones(hero, arm) else {
            continue;
        };
        let to = Vec3::new(side * 0.13 * hero.tall, up + 0.035, ahead - 0.01);
        let mirror = Vec3::new(side, 1.0, 1.0);
        s.reach(arm, to, ELBOW * mirror, Vec3::NEG_Z);
        // Flat on the edge, the fingers ahead.
        let was = s.rest[arm[2]].1 - s.rest[arm[1]].1;
        let flat = frame(Vec3::new(-0.25 * side, 0.0, 1.0), Vec3::X * side)
            * frame(was, Vec3::NEG_Z).inverse()
            * s.rest[arm[2]].0;
        s.put(arm[2], flat, None);
    }
    // The hands let go where the arms would have to grow, and at the end they stand.
    let (arms, all) = (smooth(0.4, 0.56, high), smooth(0.0, 0.1, high));
    let held = *pose;
    for i in ARMS.iter().flatten().filter_map(|&j| hero.joint(j)) {
        pose.turns[i] = stands.turns[i].slerp(held.turns[i], arms);
    }
    pose.mix(&stands, 1.0 - all, hero.bones.len());
}

/// Hands and feet on a ladder or a wall, `gone` rounds along `way` (to their left and up).
pub(crate) fn climb(hero: &Hero, pose: &mut Pose, ahead: f32, gone: f32, way: Vec2, wide: f32) {
    let mut s = Sitter::new(hero, pose);
    let along = Vec3::new(way.x, way.y, 0.0);
    let round = round(way);
    for (i, (side, leg)) in SIDES.into_iter().zip(LEGS).enumerate() {
        let Some(leg) = bones(hero, leg) else {
            continue;
        };
        // Each foot goes with the hand of the other side.
        let [by, off] = hand_over_hand(gone + 0.5 * (1 - i) as f32, round);
        let middle = Vec3::new(side * 0.12 * wide, 0.2 * hero.tall, ahead - BALL - off);
        let mirror = Vec3::new(side, 1.0, 1.0);
        s.reach(leg, middle + along * by, KNEE_OUT * mirror, Vec3::Z);
        let foot = Quat::from_rotation_y(side * 0.3) * s.rest[leg[2]].0;
        s.put(leg[2], foot, None);
    }
    for (i, (side, arm)) in SIDES.into_iter().zip(ARMS).enumerate() {
        let Some(arm) = bones(hero, arm) else {
            continue;
        };
        let [by, off] = hand_over_hand(gone + 0.5 * i as f32, round);
        // Short arms hold lower.
        let shoulder = s.place(arm[0]);
        let high = shoulder.y + 0.5 * s.long(arm);
        let hold = Vec3::new(side * 0.2 * wide, high, ahead - off) + along * by;
        let wrist = hold - (hold - shoulder).normalize_or(Vec3::Z) * FIST;
        s.reach(
            arm,
            wrist,
            ELBOW_DOWN * Vec3::new(side, 1.0, 1.0),
            Vec3::NEG_Z,
        );
    }
}

/// Metres of a round of the hands, that way.
pub(crate) fn round(way: Vec2) -> f32 {
    ROUND * (1.0 - ASIDE * way.x.abs())
}
