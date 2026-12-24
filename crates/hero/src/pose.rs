//! How a body stands at one moment, and the mixing of several such moments.

use crate::file::{Clip, Hero, MOST_BONES, Track};
use glam::{Affine3A, Quat, Vec3, Vec4};

/// Three rows of four, as a shader reads them: a corner's new place is `row.xyz * place + row.w`.
pub type Matrix = [[f32; 4]; 3];

/// Each bone's turn and place from its parent. It has a fixed size, so nothing is allocated.
#[derive(Clone, Copy, Debug)]
pub struct Pose {
    pub turns: [Quat; MOST_BONES],
    pub steps: [Vec3; MOST_BONES],
}

const TO_ONE: f32 = 1.0 / 32767.0;
fn turn(q: [i16; 4]) -> Vec4 {
    Vec4::new(q[0] as f32, q[1] as f32, q[2] as f32, q[3] as f32) * TO_ONE
}

/// Between which two samples a clip is, and how far.
#[derive(Clone, Copy)]
struct Between {
    a: usize,
    b: usize,
    part: f32,
}
impl Between {
    fn new(clip: &Clip, sample: f32) -> Self {
        let (last, sample) = (clip.samples as usize - 1, sample.max(0.0));
        let a = (sample as usize).min(last);
        let b = if a < last {
            a + 1
        } else {
            clip.from.map_or(last, |f| f as usize)
        };
        Self {
            a,
            b,
            part: (sample - a as f32).clamp(0.0, 1.0),
        }
    }
    fn turn(self, hero: &Hero, t: &Track) -> Quat {
        let first = t.first as usize;
        if t.still {
            return Quat::from_vec4(turn(hero.turns[first]).normalize());
        }
        let (a, b) = (
            turn(hero.turns[first + self.a]),
            turn(hero.turns[first + self.b]),
        );
        // Only where a loop closes may the two lie on opposite sides.
        let b = if a.dot(b) < 0.0 { -b } else { b };
        Quat::from_vec4(a.lerp(b, self.part).normalize())
    }
    fn step(self, hero: &Hero, t: &Track) -> Vec3 {
        let first = t.first as usize;
        if t.still {
            return hero.steps[first];
        }
        hero.steps[first + self.a].lerp(hero.steps[first + self.b], self.part)
    }
}

/// A straight way from one turn to another, on the shorter side. Good enough for turns that are near.
pub(crate) fn toward(a: Quat, b: Quat, part: f32) -> Quat {
    let b = if a.dot(b) < 0.0 { -b } else { b };
    let mixed = Vec4::from(a).lerp(Vec4::from(b), part);
    Quat::from_vec4(mixed.try_normalize().unwrap_or(Vec4::from(b)))
}

impl Pose {
    /// At rest.
    pub fn new(hero: &Hero) -> Self {
        let mut p = Self {
            turns: [Quat::IDENTITY; MOST_BONES],
            steps: [Vec3::ZERO; MOST_BONES],
        };
        for (i, b) in hero.bones.iter().enumerate() {
            (p.turns[i], p.steps[i]) = (b.turn, b.step);
        }
        p
    }

    /// The same pose on another body, bone by bone of the same name: turned as here, and as far from where it rests.
    pub fn on(&self, own: &Hero, next: &Hero) -> Self {
        let mut p = Self::new(next);
        for (i, b) in next.bones.iter().enumerate() {
            if let Some(k) = own.bones.iter().position(|o| o.name == b.name) {
                let was = &own.bones[k];
                p.turns[i] = self.turns[k];
                p.steps[i] = b.step + self.steps[k] - was.step;
            }
        }
        p
    }

    /// Just standing there.
    pub fn idle(hero: &Hero) -> Self {
        let idle = hero.clip("idle").filter(|&c| !hero.clips[c].added);
        idle.map_or_else(|| Self::new(hero), |c| Self::at(hero, c, 0.0))
    }

    /// As a clip has it, at a sample that may lie between two.
    pub fn at(hero: &Hero, clip: usize, sample: f32) -> Self {
        let mut p = Self::new(hero);
        let (clip, between) = (&hero.clips[clip], Between::new(&hero.clips[clip], sample));
        for t in &hero.tracks[clip.tracks.clone()] {
            let bone = t.bone as usize;
            if t.turns {
                p.turns[bone] = between.turn(hero, t);
            } else {
                p.steps[bone] = between.step(hero, t);
            }
        }
        p
    }

    /// A part of the way to another pose, by just these turns and not their other sides.
    pub(crate) fn slid(&self, to: &Pose, part: f32, bones: usize) -> Self {
        let mut p = *self;
        for i in 0..bones {
            let mixed = Vec4::from(self.turns[i]).lerp(Vec4::from(to.turns[i]), part);
            let far = Vec4::from(to.turns[i]);
            p.turns[i] = Quat::from_vec4(mixed.try_normalize().unwrap_or(far));
            p.steps[i] = self.steps[i].lerp(to.steps[i], part);
        }
        p
    }

    /// Part of the way to another pose: 0 stays, 1 is there.
    pub fn mix(&mut self, to: &Pose, part: f32, bones: usize) {
        for i in 0..bones {
            self.turns[i] = toward(self.turns[i], to.turns[i], part);
            self.steps[i] = self.steps[i].lerp(to.steps[i], part);
        }
    }

    /// Puts an added clip on top, as strongly as `part`.
    pub fn add(&mut self, hero: &Hero, clip: usize, sample: f32, part: f32) {
        let (clip, between) = (&hero.clips[clip], Between::new(&hero.clips[clip], sample));
        for t in &hero.tracks[clip.tracks.clone()] {
            let bone = t.bone as usize;
            if t.turns {
                self.turns[bone] *= toward(Quat::IDENTITY, between.turn(hero, t), part);
            } else {
                self.steps[bone] += between.step(hero, t) * part;
            }
        }
    }

    /// Where each bone is, from the feet: for what is held in a hand, or stands on a foot.
    pub fn places(&self, hero: &Hero) -> [Affine3A; MOST_BONES] {
        let mut out = [Affine3A::IDENTITY; MOST_BONES];
        for (i, b) in hero.bones.iter().enumerate() {
            let own =
                Affine3A::from_scale_rotation_translation(b.scale, self.turns[i], self.steps[i]);
            out[i] = b.parent.map_or(own, |p| out[p as usize] * own);
        }
        out
    }

    /// The matrices that move the surface, one for each bone, into the front of `out`.
    pub fn matrices(&self, hero: &Hero, out: &mut [Matrix; MOST_BONES]) {
        let places = self.places(hero);
        for ((o, place), b) in out.iter_mut().zip(&places).zip(&hero.bones) {
            let m = *place * b.inverse;
            let (c, t) = (m.matrix3, m.translation);
            *o = std::array::from_fn(|r| [c.x_axis[r], c.y_axis[r], c.z_axis[r], t[r]]);
        }
    }
}
