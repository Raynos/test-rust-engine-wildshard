//! Ladders and walls that somebody climbs hand over hand. A zone marks them in `name.winds`, see
//! [`crate::Winds::read`], as nobody can tell from solid shapes what has rungs.
//!
//! Towards it is up, away from it is down, and on a wall sideways goes along it. A jump pushes off.
//! Each step is felt out like a walk, so what stands in the way stops a climb too.

use crate::body::Body;
use crate::pool::{Here, Near};
use glam::Vec3;

/// Metres from the middle of the body to the rungs: as close as it gets, where it begins, and as far
/// out as it goes round something.
const OUT: [f32; 3] = [0.31, 0.38, 1.3];
/// Round what stands in the way it feels for room so many metres further out and, on a ladder, aside. A way
/// round counts if it leads on for `LOOKS` metres from there.
const ROUND: [f32; 9] = [0.0, 0.01, 0.04, 0.1, 0.2, 0.35, 0.5, 0.7, 0.95];
const DODGES: [f32; 5] = [0.0, 0.25, -0.25, 0.5, -0.5];
const LOOKS: f32 = 0.25;
/// They take hold this near to it, and this far beside it.
const REACH: f32 = 0.8;
const BESIDE: f32 = 0.2;
/// Cosine of how far aside of it they may walk: 45 degrees. And seconds of it, on the ground.
const TOWARDS: f32 = 0.7;
const WANTS: f32 = 0.12;
/// Metres below the top at which nobody takes hold from below any more: they walk over it.
const NEAR_TOP: f32 = 0.5;
/// Nobody takes hold who falls faster.
const FALLS: f32 = 9.0;
/// Metres a second: up, down, and along a wall.
const LADDER: [f32; 3] = [3.2, 4.4, 0.0];
const WALL: [f32; 3] = [2.5, 3.2, 2.2];
/// Metres a second at which it comes to its place, on top of its climb.
const COMES: f32 = 3.0;
/// Somebody pushes at least so much of the way, or they hold still.
const PUSHES: f32 = 0.25;

/// A ladder, or a wall that can be climbed: flat, and maybe leaning.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Face {
    foot: Vec3,
    head: Vec3,
    /// Level, from the wall to whoever climbs it.
    out: Vec3,
    /// Half as wide as somebody can climb it.
    half: f32,
    wall: bool,
}

impl Face {
    /// `x y z  x y z  nx nz  half`: the middle of its foot and its head, the way out of it, and half its width.
    pub fn read(n: &[f32], wall: bool) -> Option<Face> {
        let [a, b, c, d, e, f, nx, nz, half] = *n else {
            return None;
        };
        let out = Vec3::new(nx, 0.0, nz).try_normalize()?;
        (e > b + 0.5 && half > 0.0).then_some(Face {
            foot: Vec3::new(a, b, c),
            head: Vec3::new(d, e, f),
            out,
            half,
            wall,
        })
    }
    fn at(&self, y: f32) -> Vec3 {
        let part = (y - self.foot.y) / (self.head.y - self.foot.y);
        self.foot.lerp(self.head, part.clamp(0.0, 1.0)).with_y(y)
    }
    fn side(&self) -> Vec3 {
        Vec3::new(self.out.z, 0.0, -self.out.x)
    }
    /// How far out of it a place is, and how far beside its middle.
    fn off(&self, p: Vec3) -> [f32; 2] {
        let by = p - self.at(p.y);
        [by.dot(self.out), by.dot(self.side())]
    }
}

/// Somebody who might take hold.
pub(crate) struct Comes {
    pub feet: Vec3,
    pub velocity: Vec3,
    pub way: Vec3,
    pub ground: bool,
    /// They walked over an edge and didn't jump.
    pub steps_off: bool,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Held {
    face: Face,
    out: f32,
    aside: f32,
    /// How far beside that it is, to get round something.
    dodge: f32,
    /// Metres a second, up and along the wall.
    pub speed: [f32; 2],
    /// The height at which they last looked for the top.
    looked: f32,
}

pub(crate) enum Goes {
    On(Vec3),
    /// Near its head and still on the way up: they may get over it.
    Over(Vec3),
    /// Down on the ground.
    Off,
}

impl Held {
    /// What somebody takes hold of. `wants` counts the seconds for which they have walked against it.
    pub fn take(
        touch: Here,
        near: &[Near],
        body: &Body,
        who: &Comes,
        wants: &mut f32,
        dt: f32,
    ) -> Option<Held> {
        let mut close = None;
        for n in near {
            let p = who.feet - n.at;
            if p.with_y(0.0).abs().max_element() > format::GROUND_CELL * 0.6 {
                continue;
            }
            for face in touch.air.faces(n.zone) {
                if p.y < face.foot.y - 1.0 || p.y > face.head.y + 0.4 {
                    continue;
                }
                let [out, aside] = face.off(p);
                if aside.abs() > face.half + BESIDE || !(-0.2..1.2).contains(&out) {
                    continue;
                }
                let into = -who.way.dot(face.out);
                let front = into > TOWARDS && out < REACH && p.y < face.head.y - NEAR_TOP;
                // Over the edge at its head, to climb down.
                let behind = who.steps_off
                    && !who.ground
                    && into < -PUSHES
                    && out > 0.0
                    && p.y > face.head.y - 1.6;
                if front && who.velocity.y > -FALLS || behind {
                    close = Some((*face, n.at, out, aside, behind));
                }
            }
        }
        let Some((mut face, at, out, aside, behind)) = close else {
            *wants = 0.0;
            return None;
        };
        *wants += dt;
        if who.ground && !behind && *wants < WANTS {
            return None;
        }
        *wants = 0.0;
        (face.foot, face.head) = (face.foot + at, face.head + at);
        // Not through something that stands between.
        let to = -face.out * (out - OUT[0]).clamp(0.0, 0.3);
        let middle = Vec3::Y * (body.half.y + body.radius);
        let blocked = touch.sweep(near, body, who.feet + middle, to);
        if blocked.is_some_and(|h| h.part * to.length() < out - REACH) {
            return None;
        }
        Some(Held {
            face,
            out: out.clamp(OUT[1], OUT[2]),
            aside: aside.clamp(-face.half, face.half),
            dodge: 0.0,
            speed: [0.0; 2],
            looked: f32::MIN,
        })
    }

    pub fn shift(&mut self, by: Vec3) {
        self.face.foot -= by;
        self.face.head -= by;
        self.looked -= by.y;
    }
    pub fn towards(&self) -> Vec3 {
        -self.face.out
    }
    /// Metres from the middle of the body to the rungs.
    pub fn away(&self) -> f32 {
        self.out
    }
    pub fn is_wall(&self) -> bool {
        self.face.wall
    }
    /// How much of it is below them, 0 to 1.
    pub fn part(&self, feet: Vec3) -> f32 {
        let long = self.face.head.y - self.face.foot.y;
        ((feet.y - self.face.foot.y) / long).clamp(0.0, 1.0)
    }
    /// Metres from its foot to its head.
    pub fn high(&self) -> f32 {
        self.face.head.y - self.face.foot.y
    }

    pub fn go(
        &mut self,
        touch: Here,
        near: &[Near],
        body: &Body,
        feet: Vec3,
        way: Vec3,
        dt: f32,
    ) -> Goes {
        let speeds = if self.face.wall { WALL } else { LADDER };
        let much = |n: f32| if n.abs() < PUSHES { 0.0 } else { n };
        let up = much(-way.dot(self.face.out));
        let along = much(way.dot(self.face.side()));
        let rise = up * if up > 0.0 { speeds[0] } else { speeds[1] };
        let middle = Vec3::Y * (body.half.y + body.radius);
        // Down on something: they stand.
        if rise < 0.0 {
            let below = touch.sweep(near, body, feet + middle, Vec3::Y * -0.06);
            if feet.y <= self.face.foot.y + 0.02 || below.is_some_and(|h| h.normal.y > 0.7) {
                return Goes::Off;
            }
        }
        let y = (feet.y + rise * dt).clamp(
            self.face.foot.y.min(feet.y),
            (self.face.head.y - 0.02).max(feet.y),
        );
        let aside = (self.aside + along * speeds[2] * dt).clamp(-self.face.half, self.face.half);
        let most = (COMES + rise.abs() + (along * speeds[2]).abs()) * dt;
        // As close as it goes, and out round whatever juts out of it.
        let nearer = (self.out - 0.6 * dt).max(OUT[0]);
        let free = |from: Vec3, leg: Vec3| {
            touch.sweep(near, body, from + middle, leg).is_none()
                && touch.sweep(near, body, from + middle + leg, -leg).is_none()
        };
        let on = Vec3::Y * LOOKS * rise.signum() * f32::from(rise != 0.0);
        let mut to = feet;
        'found: for dodge in DODGES {
            if dodge != 0.0 && self.face.wall {
                break;
            }
            for more in ROUND {
                let out = nearer + more;
                if out > OUT[2] {
                    break;
                }
                let place = self.face.side() * (aside + dodge) + self.face.out * out;
                let goal = self.face.at(y) + place;
                let level = goal.with_y(feet.y) - feet;
                // As long as nothing is in the way it comes nearer and goes on at once.
                let straight = more <= 0.04 && dodge == 0.0 && self.dodge == 0.0;
                let there = level.length() < 0.06;
                let leg = if straight || there {
                    goal - feet
                } else {
                    level
                };
                let leg = leg.clamp_length_max(most);
                if free(feet, leg) && (straight || free(feet, level) && free(feet + level, on)) {
                    to = feet + leg;
                    (self.out, self.aside, self.dodge) = (out, aside, dodge);
                    break 'found;
                }
            }
        }
        let by = to - feet;
        self.speed = [by.y / dt, by.dot(self.face.side()) / dt];
        if rise > 0.0 && to.y > self.face.head.y - 1.5 && (to.y - self.looked).abs() > 0.08 {
            self.looked = to.y;
            return Goes::Over(to);
        }
        Goes::On(to)
    }

    /// What somebody gets who jumps off, in metres a second.
    pub fn jumps(&self) -> Vec3 {
        self.face.out * 4.0 + Vec3::Y * 5.5
    }
}
