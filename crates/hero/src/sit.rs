//! How a hero sits on a mount. No clip says it: hips go on the saddle, feet to the stirrups and hands to the
//! reins, wherever the mount has them at this moment, by the joints that all heroes share. So any hero rides any mount.

use crate::file::{Hero, Joint, MOST_BONES};
use crate::pose::Pose;
use glam::{Affine3A, Mat3, Quat, Vec3};

/// The bones of a mount that say where its rider goes. They carry no skin.
pub(crate) const SEAT: &str = "seat";
const STIRRUPS: [&str; 2] = ["stirrup left", "stirrup right"];
const REINS: [&str; 2] = ["rein left", "rein right"];

/// Metres from the saddle to the joints of the thighs, for each metre of the rider.
const SITS: f32 = 0.055;
/// Radians that the rider leans ahead, slow and at full speed, and metres that they rise from the saddle then.
const LEANS: [f32; 2] = [0.06, 0.42];
const RISES: f32 = 0.05;
/// This part of what the saddle turns goes on into the hips. The back takes the rest.
const GOES_ON: f32 = 0.5;
/// The ball of the foot is on the stirrup, and the ankle so far behind, for each metre of the rider.
const ANKLE: f32 = 0.06;
/// Where the knees and the elbows point, on the left.
const KNEE: Vec3 = Vec3::new(0.62, 0.1, 1.0);
const ELBOW: Vec3 = Vec3::new(0.55, -1.0, -0.7);
/// The fist is so many metres before the wrist.
const FIST: f32 = 0.08;
/// From where they are held the reins go on to here, from the saddle. Short arms hold them nearer to it.
const KNOT: Vec3 = Vec3::new(0.0, 0.1, 0.14);
/// The bone of a mount that is steered by hand. What is held there is no rein: who doesn't reach it leans ahead, by so
/// many radians at most.
const HELM: &str = "helm";
const LEANS_TO: f32 = 0.55;
/// Legs too short for the stirrups go out over the mount's side, by so many metres if they had no length at all.
const SPREADS: f32 = 0.5;
/// Cloth that hangs behind lies so many radians back, over the mount's croup.
const LIES: f32 = 1.05;
/// No leg or arm is quite straight.
pub(crate) const STRAIGHT: f32 = 0.985;

/// Where a mount has its rider's places, from its own feet, with +Z ahead.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Saddle {
    pub seat: Affine3A,
    pub stirrups: [Vec3; 2],
    /// How the soles are turned on them, as the resting mount has them: a heel may be up.
    pub soles: [Quat; 2],
    pub reins: [Vec3; 2],
    /// Those are the handles of a helm.
    pub helm: bool,
    /// Which way it looks, in radians.
    pub yaw: f32,
    /// Part of its greatest speed.
    pub fast: f32,
}

impl Saddle {
    /// None: nobody can ride this body. `tilt` turns the whole mount.
    pub fn of(hero: &Hero, pose: &Pose, tilt: Quat, yaw: f32, fast: f32) -> Option<Self> {
        let places = pose.places(hero);
        let tilt = Affine3A::from_quat(tilt);
        let at = |name: &str| {
            let i = hero.bones.iter().position(|b| b.name == name)?;
            Some(tilt * places[i])
        };
        let point = |name: &str| at(name).map(|a| Vec3::from(a.translation));
        let rests = hero.rests();
        let sole = |name: &str| {
            let i = hero.bones.iter().position(|b| b.name == name);
            i.map_or(Quat::IDENTITY, |i| rests[i].0)
        };
        Some(Self {
            seat: at(SEAT)?,
            stirrups: [point(STIRRUPS[0])?, point(STIRRUPS[1])?],
            soles: STIRRUPS.map(sole),
            reins: [point(REINS[0])?, point(REINS[1])?],
            helm: hero.bones.iter().any(|b| b.name == HELM),
            yaw,
            fast,
        })
    }
}

/// A turn that brings one way with its side to another way with its side.
pub(crate) fn frame(way: Vec3, side: Vec3) -> Quat {
    let way = way.normalize_or(Vec3::NEG_Y);
    let side = side
        .reject_from_normalized(way)
        .normalize_or(way.any_orthonormal_vector());
    Quat::from_mat3(&Mat3::from_cols(way.cross(side), way, side))
}

/// A body while its hands and feet are put somewhere: on a mount, or wherever else they hold on.
pub(crate) struct Sitter<'a> {
    hero: &'a Hero,
    pose: &'a mut Pose,
    places: [Affine3A; MOST_BONES],
    /// Where each bone is in the resting surface, and how it is turned there.
    pub(crate) rest: [(Quat, Vec3); MOST_BONES],
}

impl<'a> Sitter<'a> {
    pub(crate) fn new(hero: &'a Hero, pose: &'a mut Pose) -> Self {
        let places = pose.places(hero);
        Self {
            hero,
            pose,
            places,
            rest: hero.rests(),
        }
    }
    pub(crate) fn turn(&self, bone: usize) -> Quat {
        self.places[bone].to_scale_rotation_translation().1
    }
    pub(crate) fn place(&self, bone: usize) -> Vec3 {
        self.places[bone].translation.into()
    }
    /// Puts a bone and all that hangs on it.
    pub(crate) fn put(&mut self, bone: usize, turn: Quat, at: Option<Vec3>) {
        let parent = self.hero.bones[bone].parent.map(|p| p as usize);
        let above = parent.map_or(Affine3A::IDENTITY, |p| self.places[p]);
        let up = parent.map_or(Quat::IDENTITY, |p| self.turn(p));
        self.pose.turns[bone] = (up.inverse() * turn).normalize();
        if let Some(at) = at {
            self.pose.steps[bone] = above.inverse().transform_point3(at);
        }
        self.places = self.pose.places(self.hero);
    }

    /// Metres that an arm or a leg reaches.
    pub(crate) fn long(&self, [a, b, c]: [usize; 3]) -> f32 {
        let at = |i: usize| self.rest[i].1;
        (at(a).distance(at(b)) + at(b).distance(at(c))) * STRAIGHT
    }

    /// An arm or a leg: `three` are its joints, the end goes to `to`, the middle points to `pole`. `side` is
    /// where the middle points in the resting body.
    pub(crate) fn reach(&mut self, three: [usize; 3], to: Vec3, pole: Vec3, side: Vec3) {
        let [a, b, c] = three;
        let [ra, rb, rc] = three.map(|i| self.rest[i].1);
        let (upper, lower) = (ra.distance(rb), rb.distance(rc));
        let from = self.place(a);
        let way = to - from;
        let far = way
            .length()
            .clamp((upper - lower).abs() + 0.02, (upper + lower) * STRAIGHT);
        let way = way.normalize_or(Vec3::NEG_Y);
        let along = (upper * upper + far * far - lower * lower) / (2.0 * far);
        let aside = (upper * upper - along * along).max(0.0).sqrt();
        let out = pole
            .reject_from_normalized(way)
            .normalize_or(way.any_orthonormal_vector());
        let middle = from + way * along + out * aside;
        let end = from + way * far;
        let bend = |i: usize, was: Vec3, now: Vec3| {
            frame(now, out) * frame(was, side).inverse() * self.rest[i].0
        };
        let (first, second) = (
            bend(a, rb - ra, middle - from),
            bend(b, rc - rb, end - middle),
        );
        self.put(a, first, None);
        self.put(b, second, None);
        // The end stays straight before it. A foot is turned after this.
        let last = second * self.rest[b].0.inverse() * self.rest[c].0;
        self.put(c, last, None);
    }
}

/// Puts whoever stands in `pose` on the mount.
pub fn sit(hero: &Hero, pose: &mut Pose, on: &Saddle) {
    let joint = |j: Joint| hero.joint(j);
    let (Some(hips), Some(left), Some(right)) = (
        joint(Joint::Hips),
        joint(Joint::ThighLeft),
        joint(Joint::ThighRight),
    ) else {
        return;
    };
    let mut s = Sitter::new(hero, pose);

    // The hips on the saddle, and the back over them.
    let (_, seat, at) = on.seat.to_scale_rotation_translation();
    let lean = LEANS[0] + (LEANS[1] - LEANS[0]) * on.fast * on.fast;
    // Whom the saddle itself bends far ahead bends no further with speed.
    let ahead = seat * Vec3::Y;
    let bent = (ahead.z.atan2(ahead.y) - LEANS[1]).clamp(0.0, LEANS[1]);
    let lean = (lean - bent).max(0.0);
    let back = Quat::IDENTITY.slerp(seat, GOES_ON);
    let stood = s.turn(hips);
    let turn = back * Quat::from_rotation_x(lean * 0.7) * stood;
    let legs = (s.place(left) + s.place(right)) * 0.5 - s.place(hips);
    let high = SITS * hero.tall + RISES * on.fast;
    let place = at + seat * Vec3::Y * high - turn * stood.inverse() * legs;
    let cloth = loose(hero, &s.places, s.place(hips));
    let head = joint(Joint::Head).map(|h| (h, s.turn(h)));
    s.put(hips, turn, Some(place));
    if let Some(spine) = joint(Joint::Spine) {
        let turn = Quat::from_rotation_x(lean * 0.3) * s.turn(spine);
        s.put(spine, turn, None);
        if on.helm {
            lean_to(&mut s, spine, on);
        }
    }
    if let Some((head, stood)) = head {
        // They look ahead, not at the mane.
        let turn = Quat::from_rotation_x(lean * 0.2) * stood;
        s.put(head, turn, None);
    }

    let sides = [
        (1.0, Joint::ThighLeft, Joint::ShinLeft, Joint::FootLeft),
        (-1.0, Joint::ThighRight, Joint::ShinRight, Joint::FootRight),
    ];
    let mut thighs = [Quat::IDENTITY; 2];
    for (i, (side, a, b, c)) in sides.into_iter().enumerate() {
        let (Some(a), Some(b), Some(c)) = (joint(a), joint(b), joint(c)) else {
            continue;
        };
        let mirror = Vec3::new(side, 1.0, 1.0);
        let ankle = Vec3::new(0.0, s.rest[c].1.y, -ANKLE * hero.tall);
        let to = on.stirrups[i] + ankle;
        let short = 1.0 - (s.long([a, b, c]) / to.distance(s.place(a))).min(1.0);
        let to = to + Vec3::X * side * short * SPREADS;
        s.reach([a, b, c], to, KNEE * mirror, Vec3::Z);
        // The sole stays level, the toes a little out and up.
        let foot = Quat::from_rotation_y(side * 0.22) * Quat::from_rotation_x(-0.12);
        s.put(c, on.soles[i] * foot * s.rest[c].0, None);
        thighs[i] = s.turn(a) * s.rest[a].0.inverse();
    }
    let arms = [
        (
            1.0,
            Joint::UpperArmLeft,
            Joint::ForearmLeft,
            Joint::HandLeft,
        ),
        (
            -1.0,
            Joint::UpperArmRight,
            Joint::ForearmRight,
            Joint::HandRight,
        ),
    ];
    for (i, (side, a, b, c)) in arms.into_iter().enumerate() {
        let (Some(a), Some(b), Some(c)) = (joint(a), joint(b), joint(c)) else {
            continue;
        };
        let mirror = Vec3::new(side, 1.0, 1.0);
        let (rein, from) = (on.reins[i], s.place(a));
        let (knot, reaches) = (on.seat.transform_point3(KNOT), s.long([a, b, c]) + FIST);
        // The farthest place on the rein that the arm gets to.
        let mut part = [0.0, 1.0];
        if rein.distance(from) > reaches {
            for _ in 0..8 {
                let half = (part[0] + part[1]) * 0.5;
                let far = rein.lerp(knot, half).distance(from) > reaches;
                part[!far as usize] = half;
            }
        } else {
            part[1] = 0.0;
        }
        let hold = rein.lerp(knot, part[1]);
        let wrist = hold - (hold - from).normalize_or(Vec3::Z) * FIST;
        s.reach([a, b, c], wrist, ELBOW * mirror, Vec3::NEG_Z);
    }

    // What hangs down would hang through the mount: behind it lies back, and at the sides it goes with the thighs.
    let hang = s.turn(hips) * stood.inverse();
    let (hips_at, side_of) = (s.place(hips), |x: f32| (x < 0.0) as usize);
    for (bone, from, stood) in cloth.into_iter().flatten() {
        let behind = (-from.z - 0.03).max(0.0) / (from.x.abs() + from.z.abs() + 0.02);
        let behind = (behind * 1.6).min(1.0);
        let lies = thighs[side_of(from.x)].slerp(
            back * Quat::from_rotation_x(LIES),
            if from.z < -0.03 {
                0.35 + 0.65 * behind
            } else {
                0.0
            },
        );
        let lies = if from.x.abs() < 0.03 && from.z >= -0.03 {
            hang
        } else {
            lies
        };
        let top = from.with_y(from.y.max(0.0));
        let at = hips_at + hang * top + lies * (from - top);
        s.put(bone, lies * stood, Some(at));
    }
}

/// Bends the back ahead, as little as it takes until both hands get to the helm.
fn lean_to(s: &mut Sitter, spine: usize, on: &Saddle) {
    let arms = [
        [Joint::UpperArmLeft, Joint::ForearmLeft, Joint::HandLeft],
        [Joint::UpperArmRight, Joint::ForearmRight, Joint::HandRight],
    ];
    let reaches = |s: &Sitter| {
        arms.into_iter().zip(on.reins).all(|(arm, rein)| {
            let [Some(a), Some(b), Some(c)] = arm.map(|j| s.hero.joint(j)) else {
                return true;
            };
            rein.distance(s.place(a)) <= s.long([a, b, c]) + FIST
        })
    };
    if reaches(s) {
        return;
    }
    let stood = s.turn(spine);
    let mut lean = [0.0, LEANS_TO];
    for _ in 0..8 {
        let half = (lean[0] + lean[1]) * 0.5;
        s.put(spine, Quat::from_rotation_x(half) * stood, None);
        lean[usize::from(reaches(s))] = half;
    }
    s.put(spine, Quat::from_rotation_x(lean[1]) * stood, None);
}

/// Cloth that begins below the waist and hangs on the hips or higher: the bone, where it is from the hips, and its turn.
fn loose(
    hero: &Hero,
    places: &[Affine3A; MOST_BONES],
    hips: Vec3,
) -> [Option<(usize, Vec3, Quat)>; MOST_BONES] {
    let own = |i: usize| hero.joints.contains(&Some(i as u16));
    let trunk = [Joint::Hips, Joint::Spine, Joint::Chest].map(|j| hero.joint(j));
    std::array::from_fn(|i| {
        let parent = hero.bones.get(i)?.parent? as usize;
        let (_, turn, at) = places[i].to_scale_rotation_translation();
        let from = at - hips;
        // A joint that isn't the trunk's own, such as a second spine, is a body's and no cloth.
        let holds = (i + 1..hero.bones.len()).any(|k| {
            let mut up = hero.bones[k].parent;
            while let Some(p) = up {
                if p as usize == i {
                    return own(k);
                }
                up = hero.bones[p as usize].parent;
            }
            false
        });
        let hangs = trunk.contains(&Some(parent)) && !own(i) && !holds && from.y < 0.08;
        hangs.then_some((i, from, turn))
    })
}
