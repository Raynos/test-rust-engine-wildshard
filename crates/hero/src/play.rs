//! Chooses and mixes clips from how somebody moves. It plays on its own: nobody has to tell it that a
//! jump begins, so it works the same for the player and for others seen from afar.

use crate::file::{Drive, Hero, Joint, MOST_BONES};
use crate::pose::{Matrix, Pose};
use glam::{Quat, Vec3};
use std::f32::consts::{PI, TAU};

/// What a body does at this moment.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Motion {
    /// Metres a second.
    pub velocity: Vec3,
    pub on_ground: bool,
}

/// Seconds without ground before it counts as falling: small steps down don't.
const LEAVES: f32 = 0.08;
/// Faster upwards than this, it is a jump at once.
const JUMPS: f32 = 2.0;
/// So much faster upwards from one frame to the next is another jump.
const AGAIN: f32 = 1.0;
/// Seconds to slide into a jump or fall, and back onto the ground.
const INTO_AIR: f32 = 0.1;
const INTO_GROUND: f32 = 0.14;
/// Seconds in the air after which the knees give on landing, and the fall that bends them fully.
const LANDS: f32 = 0.18;
const HARD: f32 = 9.0;
/// Between these speeds standing turns into walking.
const STANDS: f32 = 0.15;
const WALKS: f32 = 1.3;
/// Feet keep moving at this speed at least, so that a slow start doesn't hang in mid-step.
const SLOWEST: f32 = 0.6;
/// Seconds in which the look of a gait follows the speed. The feet follow at once.
const GAIT: f32 = 0.08;
/// Seconds in which it turns to where it goes, and into a lean.
const TURN: f32 = 0.09;
const LEAN: f32 = 0.125;
/// Radians of lean for a turn of 1 radian a second at a run, at most this much.
const LEANS: f32 = 0.0216;
const MOST_LEAN: f32 = 0.24;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Air {
    No,
    /// With the speed that it began with.
    Up(f32),
    Down,
}

/// The clips it knows, by name. A hero without one does without that movement.
#[derive(Clone, Copy, Debug)]
struct Known {
    idle: Option<usize>,
    /// By speed, slowest first.
    strides: [usize; 4],
    many: usize,
    jump: Option<usize>,
    fall: Option<usize>,
    land: Option<usize>,
}

/// One body that is being played.
#[derive(Clone, Debug)]
pub struct Player {
    known: Known,
    out: Pose,
    /// What it looked like when the last change began, and how much of that is over.
    from: Pose,
    over: f32,
    takes: f32,
    air: Air,
    /// Seconds: without ground, in the fall's loop, since it landed, and of standing about.
    aloft: f32,
    falling: f32,
    landed: f32,
    knees: f32,
    idle: f32,
    /// Metres a second upwards, a moment ago.
    up: f32,
    gait: f32,
    /// In strides, from when the left foot came down.
    phase: f32,
    yaw: f32,
    lean: f32,
}

fn smooth(a: f32, b: f32, v: f32) -> f32 {
    let t = ((v - a) / (b - a)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
/// How much of a gap closes in `dt`, if most of it closes in `seconds`. The same at any rate.
fn closes(dt: f32, seconds: f32) -> f32 {
    1.0 - (-dt / seconds).exp()
}
/// The short way round.
fn apart(from: f32, to: f32) -> f32 {
    (to - from + PI).rem_euclid(TAU) - PI
}

impl Player {
    /// Standing, and facing `yaw`: 0 is +Z, and a quarter turn is +X.
    pub fn new(hero: &Hero, yaw: f32) -> Self {
        let one = |name: &str, drive: Drive, added: bool| {
            let fits = |&i: &usize| hero.clips[i].drive == drive && hero.clips[i].added == added;
            hero.clip(name).filter(fits)
        };
        let (mut strides, mut many) = ([0; 4], 0);
        for (i, c) in hero.clips.iter().enumerate() {
            if c.drive == Drive::Stride && many < strides.len() {
                strides[many] = i;
                many += 1;
            }
        }
        strides[..many]
            .sort_unstable_by(|&a, &b| hero.clips[a].speed.total_cmp(&hero.clips[b].speed));
        let known = Known {
            idle: one("idle", Drive::Time, false),
            strides,
            many,
            jump: one("jump", Drive::Rise, false),
            fall: one("fall", Drive::Fall, false),
            land: one("land", Drive::Time, true),
        };
        let out = Pose::new(hero);
        Self {
            known,
            out,
            from: out,
            over: 1.0,
            takes: INTO_GROUND,
            air: Air::No,
            aloft: 0.0,
            falling: 0.0,
            landed: f32::MAX,
            knees: 0.0,
            idle: 0.0,
            up: 0.0,
            gait: 0.0,
            phase: 0.0,
            yaw,
            lean: 0.0,
        }
    }

    /// Goes on for `dt` seconds.
    pub fn go(&mut self, hero: &Hero, motion: Motion, dt: f32) {
        let dt = dt.clamp(0.0, 0.25);
        let (up, level) = (motion.velocity.y, motion.velocity.with_y(0.0));
        let speed = level.length();
        self.turn(level, speed, dt);
        self.change(motion, up, dt);

        self.gait += (speed - self.gait) * closes(dt, GAIT);
        self.idle += dt;
        self.landed = (self.landed + dt).min(1e6);
        let mut pose = match self.air {
            Air::No => self.ground(hero, speed, dt),
            Air::Up(began) => self.rise(hero, up, began),
            Air::Down => self.fall(hero, up, dt),
        };
        if self.air == Air::No {
            self.lean(hero, &mut pose);
            if let Some(land) = self.known.land {
                let clip = &hero.clips[land];
                if self.landed < clip.seconds {
                    let sample = self.landed / clip.seconds * (clip.samples - 1) as f32;
                    pose.add(hero, land, sample, self.knees);
                }
            }
        }
        // Whatever it was doing slides into what it does now, so nothing ever jumps.
        self.over = (self.over + dt / self.takes).min(1.0);
        if self.over < 1.0 {
            let mut mixed = self.from;
            mixed.mix(&pose, smooth(0.0, 1.0, self.over), hero.bones.len());
            pose = mixed;
        }
        self.out = pose;
    }

    fn turn(&mut self, level: Vec3, speed: f32, dt: f32) {
        let before = self.yaw;
        if speed > STANDS {
            let to = apart(self.yaw, level.x.atan2(level.z));
            self.yaw = apart(0.0, self.yaw + to * closes(dt, TURN));
        }
        let rate = if dt > 0.0 {
            apart(before, self.yaw) / dt
        } else {
            0.0
        };
        // Into the turn: a turn to the left (+X) leans left, which is a turn round +Z the other way.
        let to = (-rate * LEANS * (speed / 5.0).min(1.0)).clamp(-MOST_LEAN, MOST_LEAN);
        self.lean += (to - self.lean) * closes(dt, LEAN);
    }

    fn change(&mut self, motion: Motion, up: f32, dt: f32) {
        // Faster upwards than a moment ago: another push, on the ground or in the air.
        let pushed = up > self.up + AGAIN;
        let next = if motion.on_ground {
            if self.air != Air::No && self.aloft > LANDS {
                self.landed = 0.0;
                self.knees = (-self.up / HARD).clamp(0.3, 1.0);
            }
            self.aloft = 0.0;
            Air::No
        } else {
            self.aloft += dt;
            match self.air {
                _ if up > JUMPS && (pushed || !matches!(self.air, Air::Up(_))) => Air::Up(up),
                Air::Up(_) if up > 0.0 => self.air,
                Air::No if self.aloft < LEAVES => Air::No,
                _ => Air::Down,
            }
        };
        self.up = up;
        if next == self.air && !(pushed && matches!(next, Air::Up(_))) {
            return;
        }
        self.from = self.out;
        self.over = 0.0;
        self.takes = if next == Air::No {
            INTO_GROUND
        } else {
            INTO_AIR
        };
        if next == Air::Down {
            self.falling = 0.0;
        }
        self.air = next;
    }

    fn standing(&self, hero: &Hero) -> Pose {
        let Some(idle) = self.known.idle else {
            return Pose::new(hero);
        };
        let clip = &hero.clips[idle];
        let sample = (self.idle / clip.seconds).fract() * clip.samples as f32;
        Pose::at(hero, idle, sample)
    }

    fn ground(&mut self, hero: &Hero, speed: f32, dt: f32) -> Pose {
        let list = &self.known.strides[..self.known.many];
        let moving = smooth(STANDS, WALKS, self.gait);
        let (Some(&first), Some(&last)) = (list.first(), list.last()) else {
            return self.standing(hero);
        };
        let at = list.iter().position(|&c| hero.clips[c].speed >= self.gait);
        let (slow, fast) = match at {
            Some(0) => (first, first),
            Some(i) => (list[i - 1], list[i]),
            None => (last, last),
        };
        let (a, b) = (&hero.clips[slow], &hero.clips[fast]);
        let part = if slow == fast {
            0.0
        } else {
            (self.gait - a.speed) / (b.speed - a.speed)
        };
        let stride = a.stride + (b.stride - a.stride) * part;
        // Each clip has its own number of strides. This many hold a whole number of each.
        self.phase = (self.phase + speed.max(SLOWEST) * dt / stride) % 64.0;
        if moving <= 0.0 {
            // The next step begins with a foot that comes down.
            self.phase = 0.0;
            return self.standing(hero);
        }
        let one = |clip: usize| {
            let c = &hero.clips[clip];
            Pose::at(
                hero,
                clip,
                (self.phase / c.strides).fract() * c.samples as f32,
            )
        };
        let mut pose = one(slow);
        if slow != fast {
            pose.mix(&one(fast), part, hero.bones.len());
        }
        if moving < 1.0 {
            let mut still = self.standing(hero);
            still.mix(&pose, moving, hero.bones.len());
            pose = still;
        }
        pose
    }

    fn rise(&self, hero: &Hero, up: f32, began: f32) -> Pose {
        let Some(jump) = self.known.jump else {
            return self.standing(hero);
        };
        let gone = 1.0 - (up / began).clamp(0.0, 1.0);
        Pose::at(hero, jump, gone * (hero.clips[jump].samples - 1) as f32)
    }

    fn fall(&mut self, hero: &Hero, up: f32, dt: f32) -> Pose {
        let Some(fall) = self.known.fall else {
            return self.standing(hero);
        };
        let clip = &hero.clips[fall];
        let (from, all) = (clip.from.unwrap_or(0) as f32, clip.samples as f32);
        let sinks = -up / clip.speed;
        // Once in the loop it stays there, even if something slows it.
        if sinks < 1.0 && self.falling == 0.0 {
            return Pose::at(hero, fall, sinks.max(0.0) * from);
        }
        self.falling += dt;
        let loops = (self.falling * all / clip.seconds) % (all - from);
        Pose::at(hero, fall, from + loops)
    }

    fn lean(&self, hero: &Hero, pose: &mut Pose) {
        let parts = [
            (Joint::Hips, 0.6),
            (Joint::Spine, 0.25),
            (Joint::Chest, 0.15),
            // The eyes stay level.
            (Joint::Head, -0.6),
        ];
        for (joint, part) in parts {
            if let Some(b) = hero.joint(joint) {
                pose.turns[b] *= Quat::from_rotation_z(self.lean * part);
            }
        }
    }

    /// Radians it faces: 0 is +Z, and a quarter turn is +X.
    pub fn yaw(&self) -> f32 {
        self.yaw
    }
    pub fn pose(&self) -> &Pose {
        &self.out
    }
    /// The matrices that move the surface, from the resting body to one that stands at its feet and faces +Z.
    pub fn matrices(&self, hero: &Hero, out: &mut [Matrix; MOST_BONES]) {
        self.out.matrices(hero, out);
    }
}
