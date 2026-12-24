//! Clips of somebody else. A game has a hero who swims, and here everybody shall: their clips come once in a small
//! file, and each hero who lacks one gets it, refitted to their own bones by the joints that all share.

use crate::file::{Clip, Error, Hero, JOINTS, Joint, MOST_BONES, Track};
use crate::pose::Pose;
use glam::{Affine3A, Quat, Vec3};

/// The bone that a joint's own bone points to: an arm points to its elbow. Without one it is as upright as the
/// teacher's.
const POINTS: [(Joint, Joint); 8] = [
    (Joint::UpperArmLeft, Joint::ForearmLeft),
    (Joint::UpperArmRight, Joint::ForearmRight),
    (Joint::ForearmLeft, Joint::HandLeft),
    (Joint::ForearmRight, Joint::HandRight),
    (Joint::ThighLeft, Joint::ShinLeft),
    (Joint::ThighRight, Joint::ShinRight),
    (Joint::ShinLeft, Joint::FootLeft),
    (Joint::ShinRight, Joint::FootRight),
];
/// A hand goes on as its forearm does.
const HANDS: [(Joint, Joint); 2] = [
    (Joint::HandLeft, Joint::ForearmLeft),
    (Joint::HandRight, Joint::ForearmRight),
];
const LIMBS: [[Joint; 3]; 4] = [
    [Joint::UpperArmLeft, Joint::ForearmLeft, Joint::HandLeft],
    [Joint::UpperArmRight, Joint::ForearmRight, Joint::HandRight],
    [Joint::ThighLeft, Joint::ShinLeft, Joint::FootLeft],
    [Joint::ThighRight, Joint::ShinRight, Joint::FootRight],
];
/// In these, hands and feet hold on to something, so they go where the teacher's are, however long the arms are.
const HOLDS: [&str; 3] = ["ladder", "wall", "vault"];
/// No leg or arm is quite straight.
const STRAIGHT: f32 = 0.995;

/// How a bone is turned in the resting surface, and where it is.
pub type Rest = (Quat, Vec3);

fn split(a: &Affine3A) -> Rest {
    let (_, turn, at) = a.to_scale_rotation_translation();
    (turn, at)
}

impl Hero {
    /// Several heroes in one file, one after the other.
    pub fn read_all(mut file: &[u8]) -> Result<Vec<Hero>, Error> {
        let mut all = Vec::new();
        while !file.is_empty() {
            let long = file.get(8..12).ok_or(Error::NotAHero)?;
            let long = u32::from_le_bytes([long[0], long[1], long[2], long[3]]) as usize;
            let (one, rest) = file.split_at_checked(long.max(12)).ok_or(Error::CutShort)?;
            all.push(Hero::read(one)?);
            file = rest;
        }
        Ok(all)
    }

    pub fn rests(&self) -> [Rest; MOST_BONES] {
        let mut out = [(Quat::IDENTITY, Vec3::ZERO); MOST_BONES];
        for (r, b) in out.iter_mut().zip(&self.bones) {
            *r = split(&b.inverse.inverse());
        }
        out
    }

    /// Takes over the clips of `of` that it has none of the same name of. Returns how many. A `Player` made before
    /// doesn't know them until `Player::looks_again`.
    pub fn learn(&mut self, of: &Hero) -> usize {
        let (own, theirs) = (self.rests(), of.rests());
        let pair = |j: Joint| Some((self.joint(j)?, of.joint(j)?));
        let Some(hips) = pair(Joint::Hips) else {
            return 0;
        };
        // From this body's resting bones to the teacher's: one may rest with the arms out, another with them down.
        let mut lies = [Quat::IDENTITY; JOINTS];
        for (joint, next) in POINTS {
            if let (Some(a), Some(b)) = (pair(joint), pair(next)) {
                let way = |r: &[Rest], a: usize, b: usize| (r[b].1 - r[a].1).normalize_or(Vec3::Y);
                lies[joint as usize] =
                    Quat::from_rotation_arc(way(&own, a.0, b.0), way(&theirs, a.1, b.1));
            }
        }
        for (hand, arm) in HANDS {
            lies[hand as usize] = lies[arm as usize];
        }
        // By this body's bones: the teacher's bone, and what turns this one from where that one rests.
        let mut from = [None; MOST_BONES];
        for (k, joint) in self.joints.iter().enumerate() {
            if let (Some(a), Some(b)) = (joint.map(usize::from), of.joints[k].map(usize::from)) {
                from[a] = Some((b, theirs[b].0.inverse() * lies[k] * own[a].0));
            }
        }
        let limbs = LIMBS.map(|l| {
            let [a, b, c] = l.map(pair);
            Some([a?.0, b?.0, c?.0, c?.1])
        });

        let mut learnt = 0;
        for (i, clip) in of.clips.iter().enumerate() {
            if clip.added || self.clip(&clip.name).is_some() {
                continue;
            }
            let mut poses = Vec::with_capacity(clip.samples as usize);
            for sample in 0..clip.samples {
                let there = Pose::at(of, i, sample as f32).places(of).map(|a| split(&a));
                let mut pose = Pose::new(self);
                let mut turns = [Quat::IDENTITY; MOST_BONES];
                for (b, bone) in self.bones.iter().enumerate() {
                    let up = bone.parent.map_or(Quat::IDENTITY, |p| turns[p as usize]);
                    if let Some((t, on)) = from[b] {
                        pose.turns[b] = (up.inverse() * there[t].0 * on).normalize();
                    }
                    turns[b] = up * pose.turns[b];
                }
                // The hips are where the teacher's are: a small one floats as high in the water as a tall one.
                let at = there[hips.1].1;
                let above = self.bones[hips.0].parent.map(|p| p as usize);
                let above = above.map_or(Affine3A::IDENTITY, |p| pose.places(self)[p]);
                pose.steps[hips.0] = above.inverse().transform_point3(at);
                if HOLDS.contains(&clip.name.as_str()) {
                    for [a, b, c, to] in limbs.into_iter().flatten() {
                        pose.reach(self, [a, b, c], there[to].1);
                    }
                }
                poses.push(pose);
            }
            self.keep(clip, hips.0, &from.map(|f| f.is_some()), &poses);
            learnt += 1;
        }
        learnt
    }

    /// Poses as a clip of its own, with the tracks of the bones that are `moved`.
    fn keep(&mut self, like: &Clip, hips: usize, moved: &[bool; MOST_BONES], poses: &[Pose]) {
        let start = self.tracks.len();
        for bone in (0..self.bones.len()).filter(|&b| moved[b]) {
            let first = self.turns.len() as u32;
            let mut last = Quat::IDENTITY;
            for pose in poses {
                // Neighbours stay on the same side, as in a file.
                let q = pose.turns[bone];
                last = if q.dot(last) < 0.0 { -q } else { q };
                let short = |v: f32| (v * 32767.0).round() as i16;
                self.turns.push(last.to_array().map(short));
            }
            self.tracks.push(Track {
                bone: bone as u8,
                turns: true,
                still: false,
                first,
            });
        }
        let first = self.steps.len() as u32;
        self.steps.extend(poses.iter().map(|p| p.steps[hips]));
        self.tracks.push(Track {
            bone: hips as u8,
            turns: false,
            still: false,
            first,
        });
        self.clips.push(Clip {
            tracks: start..self.tracks.len(),
            ..like.clone()
        });
    }
}

impl Pose {
    /// Puts the end of an arm or a leg to a place, as near as it gets. The elbow or knee stays on its side, and
    /// the hand or foot turned as it is.
    fn reach(&mut self, hero: &Hero, [a, b, c]: [usize; 3], to: Vec3) {
        let places = self.places(hero);
        let [pa, pb, pc] = [a, b, c].map(|i| Vec3::from(places[i].translation));
        let (upper, lower) = (pa.distance(pb), pb.distance(pc));
        let way = to - pa;
        let far = (way.length()).clamp((upper - lower).abs() + 0.02, (upper + lower) * STRAIGHT);
        let way = way.normalize_or(Vec3::NEG_Y);
        let along = (upper * upper + far * far - lower * lower) / (2.0 * far);
        let aside = (upper * upper - along * along).max(0.0).sqrt();
        let out = (pb - pa).reject_from_normalized(way);
        let out = out.normalize_or(way.any_orthonormal_vector());
        let (middle, end) = (pa + way * along + out * aside, pa + way * far);
        let turn = |i: usize| split(&places[i]).0;
        let bend = |was: Vec3, now: Vec3| {
            Quat::from_rotation_arc(was.normalize_or(Vec3::Y), now.normalize_or(Vec3::Y))
        };
        let first = bend(pb - pa, middle - pa) * turn(a);
        let second = bend(pc - pb, end - middle) * turn(b);
        // Between two joints there may be another bone, such as one that twists. It keeps its own turn.
        let up = |i: usize| hero.bones[i].parent.map(|p| p as usize);
        let above = up(a).map_or(Quat::IDENTITY, turn);
        self.turns[a] = (above.inverse() * first).normalize();
        let above = split(&up(b).map_or(Affine3A::IDENTITY, |p| self.places(hero)[p])).0;
        self.turns[b] = (above.inverse() * second).normalize();
        let above = split(&up(c).map_or(Affine3A::IDENTITY, |p| self.places(hero)[p])).0;
        self.turns[c] = (above.inverse() * turn(c)).normalize();
    }
}
