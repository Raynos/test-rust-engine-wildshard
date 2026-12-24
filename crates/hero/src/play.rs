//! Chooses and mixes clips from how somebody moves. It plays on its own: nobody has to tell it that a
//! jump begins, so it works the same for the player and for others seen from afar.

use crate::file::{Drive, Hero, Joint, MOST_BONES};
use crate::hold::{self, Climb, Holds};
use crate::pose::{Matrix, Pose};
use crate::sit::{Saddle, sit};
use glam::{Quat, Vec2, Vec3};
use std::f32::consts::{PI, TAU};

/// What a body does at this moment.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Motion {
    /// Metres a second.
    pub velocity: Vec3,
    pub on_ground: bool,
    /// A rise is the second jump in the air.
    pub again: bool,
    /// Sinks slowly and flies ahead.
    pub glides: bool,
    /// On top of the water, or under it, true.
    pub swims: Option<bool>,
    /// On a board. Then `on_ground` says that it hovers over something.
    pub ride: Option<Ride>,
    /// On a mount with a saddle. Whatever else they do, they sit.
    pub sits: Option<Saddle>,
    /// Climbs. Not on a board or a mount.
    pub climb: Option<Climb>,
}

/// How somebody stands on a board.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ride {
    /// Which way the board looks.
    pub yaw: f32,
    /// Into a curve to the left, -1, or right, 1.
    pub bank: f32,
    /// Part of the greatest speed.
    pub speed: f32,
    /// How deep in the knees, 0 to 1.
    pub low: f32,
    /// The ground below faces this way.
    pub face: Vec3,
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
/// Seconds to take hold of something and to let go of it.
const HOLDS_ON: f32 = 0.12;
const LETS_GO: f32 = 0.16;
/// Seconds to spread out for a glide and to fold up again, and how much more it leans there.
const SPREADS: f32 = 0.22;
const BANKS_GLIDING: f32 = 6.0;
/// Seconds into the water and out of it, and up and down in it.
const WETS: f32 = 0.3;
/// Between these speeds treading water turns into swimming, and the arms are never slower than this part.
const STROKES: [f32; 2] = [0.3, 1.6];
const SLOW_STROKE: f32 = 0.5;
/// A swimmer turns round here, in metres above the feet, and lies so steep at most, in radians.
const MIDDLE: f32 = 1.0;
const STEEP: f32 = 1.2;
/// Who has no clip for it walks through the water, bent forward so far.
const BENDS: f32 = 1.1;

/// Seconds to step on a board and off again, and in which everything on it follows.
const MOUNTS: f32 = 0.3;
/// Seconds to swing into a saddle.
const SWINGS: f32 = 0.45;
const RIDES: f32 = 0.07;
/// Where the board comes from: behind the feet.
const COMES: Vec3 = Vec3::new(0.0, -0.2, -1.5);
/// Radians it leans in the sharpest curve, and at most with the ground. The chest stays more upright.
const BANKS: f32 = 0.42;
const TILTS: f32 = 0.5;
const UPRIGHT: f32 = 0.55;
/// Radians that the nose rises for each metre a second upwards in the air, and how the knees are there.
const NOSE_UP: f32 = 0.025;
const IN_AIR: f32 = 0.55;
/// Radians a second of the small wheel at rest, and more at full speed.
const WHEEL: [f32; 2] = [1.5, 26.0];

#[derive(Clone, Copy, Debug, PartialEq)]
enum Air {
    No,
    /// With the speed that it began with, and whether it is the second jump.
    Up(f32, bool),
    Down,
    Glide,
    /// Whether it is under water.
    Swim(bool),
}

/// The clips it knows, by name. A hero without one does without that movement.
#[derive(Clone, Copy, Debug)]
struct Known {
    idle: Option<usize>,
    /// By speed, slowest first.
    strides: [usize; 4],
    many: usize,
    jump: Option<usize>,
    again: Option<usize>,
    fall: Option<usize>,
    glide: Option<usize>,
    /// On top of the water and under it, each still and on its way.
    swim: [[Option<usize>; 2]; 2],
    land: Option<usize>,
    /// On a board, and what goes on top of it: a curve to the left and right, speed, and bent knees.
    ride: Option<usize>,
    on_ride: [Option<usize>; 4],
    /// Bones: the board and its wheel.
    board: Option<usize>,
    wheel: Option<usize>,
}

impl Known {
    fn of(hero: &Hero) -> Self {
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
        Known {
            idle: one("idle", Drive::Time, false),
            strides,
            many,
            jump: one("jump", Drive::Rise, false),
            again: one("second jump", Drive::Rise, false),
            fall: one("fall", Drive::Fall, false),
            glide: one("glide", Drive::Time, false),
            swim: [["tread", "swim"], ["hover", "dive"]]
                .map(|names| names.map(|name| one(name, Drive::Time, false))),
            land: one("land", Drive::Time, true),
            ride: one("ride", Drive::Time, false),
            on_ride: ["ride left", "ride right", "ride fast", "ride low"]
                .map(|name| one(name, Drive::Time, true)),
            board: hero.bones.iter().position(|b| b.name == "board"),
            wheel: hero.bones.iter().position(|b| b.name == "board wheel"),
        }
    }
}

/// One body that is being played.
#[derive(Clone, Debug)]
pub struct Player {
    known: Known,
    out: Pose,
    /// What it looked like when the last change began, and how much of that is over.
    from: Pose,
    /// Where it slides to, by turns on the same side from frame to frame: q and -q are the same turn, but the ways
    /// there aren't.
    to: Pose,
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
    /// How it rides, a little later. None on foot.
    ride: Option<Ride>,
    sits: bool,
    /// Hands and feet are on what it climbs.
    holds: bool,
    /// Along a wall: rounds of the hands, and the way they go, to their left and up.
    along: (f32, Vec2),
    /// Radians: how far it still has to turn after stepping on, and how far the wheel is round.
    aside: f32,
    wheel: f32,
    /// In water: seconds of strokes, metres a second, and radians that it lies upwards.
    strokes: f32,
    swims: f32,
    climbs: f32,
}

pub(crate) fn smooth(a: f32, b: f32, v: f32) -> f32 {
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
        let known = Known::of(hero);
        let out = Pose::new(hero);
        Self {
            known,
            out,
            from: out,
            to: out,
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
            ride: None,
            sits: false,
            holds: false,
            along: (0.0, Vec2::Y),
            aside: 0.0,
            wheel: 0.0,
            strokes: 0.0,
            swims: 0.0,
            climbs: 0.0,
        }
    }

    /// Its hero has learnt more clips since.
    pub fn looks_again(&mut self, hero: &Hero) {
        self.known = Known::of(hero);
    }

    /// Another body that goes on in the middle of the step, the jump or the curve that this one is in. Both must
    /// know the same clips, or it looks as if it slid into its own.
    pub fn becomes(&self, own: &Hero, next: &Hero) -> Self {
        let now = Self::new(next, self.yaw);
        Self {
            known: now.known,
            out: self.out.on(own, next),
            from: self.from.on(own, next),
            to: self.to.on(own, next),
            ..self.clone()
        }
    }

    /// Goes on for `dt` seconds.
    pub fn go(&mut self, hero: &Hero, motion: Motion, dt: f32) {
        let dt = dt.clamp(0.0, 0.25);
        let (up, level) = (motion.velocity.y, motion.velocity.with_y(0.0));
        let speed = level.length();
        if let Some(saddle) = motion.sits {
            if !self.sits {
                self.slide(SWINGS);
                (self.sits, self.ride) = (true, None);
            }
            (self.yaw, self.idle) = (saddle.yaw, self.idle + dt);
            let mut pose = self.standing(hero);
            sit(hero, &mut pose, &saddle);
            return self.show(hero, pose, dt);
        }
        if let Some(ride) = motion.ride {
            self.sits = false;
            let pose = self.ride(hero, ride, motion, dt);
            return self.show(hero, pose, dt);
        }
        if self.ride.take().is_some() | std::mem::take(&mut self.sits) {
            (self.air, self.aloft, self.up) = (Air::No, 0.0, up);
            (self.gait, self.lean) = (0.0, 0.0);
            self.slide(MOUNTS);
        }
        if let Some(climb) = motion.climb {
            let pose = self.climb(hero, climb, dt);
            return self.show(hero, pose, dt);
        }
        if std::mem::take(&mut self.holds) {
            (self.air, self.aloft, self.up) = (Air::No, 0.0, up);
            (self.gait, self.lean) = (speed, 0.0);
            self.slide(LETS_GO);
        }
        self.turn(level, speed, dt);
        self.change(motion, up, dt);

        self.gait += (speed - self.gait) * closes(dt, GAIT);
        self.idle += dt;
        self.landed = (self.landed + dt).min(1e6);
        let mut pose = match self.air {
            Air::No => self.ground(hero, speed, dt),
            Air::Up(began, again) => self.rise(hero, up, began, again),
            Air::Down => self.fall(hero, up, dt),
            Air::Glide => self.glide(hero),
            Air::Swim(under) => self.swim(hero, under, motion.velocity, dt),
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
        self.show(hero, pose, dt);
    }

    /// From what it looks like now, something else begins.
    fn slide(&mut self, takes: f32) {
        (self.from, self.to, self.over, self.takes) = (self.out, self.out, 0.0, takes);
    }

    /// Whatever it was doing slides into what it does now, so nothing ever jumps.
    fn show(&mut self, hero: &Hero, mut pose: Pose, dt: f32) {
        self.over = (self.over + dt / self.takes).min(1.0);
        if self.over < 1.0 {
            let bones = hero.bones.len();
            // An arm that swings while it goes to the other side would jump from one way round to the other.
            for (q, last) in pose.turns[..bones].iter_mut().zip(&self.to.turns) {
                if q.dot(*last) < 0.0 {
                    *q = -*q;
                }
            }
            self.to = pose;
            pose = self.from.slid(&pose, smooth(0.0, 1.0, self.over), bones);
        }
        self.out = pose;
    }

    /// Sideways on the board. Both lean together.
    fn ride(&mut self, hero: &Hero, to: Ride, motion: Motion, dt: f32) -> Pose {
        let mut to = to;
        if !motion.on_ground {
            to.low = to.low.max(IN_AIR);
        }
        let mut now = self.ride.unwrap_or_else(|| {
            self.slide(MOUNTS);
            if let Some(b) = self.known.board {
                self.from.steps[b] = COMES;
            }
            self.aside = apart(to.yaw, self.yaw);
            Ride { bank: 0.0, ..to }
        });
        let part = closes(dt, RIDES);
        now.bank += (to.bank - now.bank) * part;
        now.speed += (to.speed - now.speed) * part;
        now.low += (to.low - now.low) * part;
        let face = to.face.try_normalize().unwrap_or(Vec3::Y);
        now.face = (now.face + (face - now.face) * part).normalize_or(Vec3::Y);
        self.ride = Some(now);
        self.aside *= 1.0 - closes(dt, MOUNTS * 0.4);
        self.yaw = apart(0.0, to.yaw + self.aside);
        self.idle += dt;
        self.wheel = (self.wheel + (WHEEL[0] + WHEEL[1] * now.speed) * dt) % TAU;

        let Some(ride) = self.known.ride else {
            return self.standing(hero);
        };
        let clip = &hero.clips[ride];
        let sample = (self.idle / clip.seconds).fract() * clip.samples as f32;
        let mut pose = Pose::at(hero, ride, sample);
        let how = [-now.bank, now.bank, now.speed, now.low];
        for (clip, part) in self.known.on_ride.iter().zip(how) {
            if let Some(clip) = clip.filter(|_| part > 0.001) {
                pose.add(hero, clip, 0.0, part.min(1.0));
            }
        }
        // With the ground, or in the air along the way it flies.
        let level = Quat::from_rotation_y(-self.yaw) * now.face;
        let mut ground = Quat::from_rotation_arc(Vec3::Y, level);
        if !motion.on_ground {
            ground *= Quat::from_rotation_x((-motion.velocity.y * NOSE_UP).clamp(-0.3, 0.3));
        }
        let (axis, angle) = ground.to_axis_angle();
        let ground = Quat::from_axis_angle(axis, angle.min(TILTS));
        let tilt = ground * Quat::from_rotation_z(now.bank * BANKS);
        for (i, _) in hero
            .bones
            .iter()
            .enumerate()
            .filter(|b| b.1.parent.is_none())
        {
            pose.turns[i] = tilt * pose.turns[i];
            pose.steps[i] = tilt * pose.steps[i];
        }
        if let (Some(hips), Some(spine)) = (hero.joint(Joint::Hips), hero.joint(Joint::Spine)) {
            let back = Quat::from_axis_angle(axis, -angle.min(TILTS) * UPRIGHT);
            let hips = pose.turns[hips];
            pose.turns[spine] = hips.inverse() * back * hips * pose.turns[spine];
        }
        if let Some(wheel) = self.known.wheel {
            pose.turns[wheel] *= Quat::from_rotation_z(self.wheel);
        }
        pose
    }

    /// Face to what they climb, with hands and feet on it.
    fn climb(&mut self, hero: &Hero, to: Climb, dt: f32) -> Pose {
        if !std::mem::replace(&mut self.holds, true) {
            self.slide(HOLDS_ON);
            self.along = (0.0, Vec2::Y);
        }
        self.idle += dt;
        self.yaw = apart(0.0, self.yaw + apart(self.yaw, to.yaw) * closes(dt, TURN));
        let mut pose = self.standing(hero);
        match to.holds {
            Holds::Edge(up) => hold::pull_up(hero, &mut pose, to.ahead, up),
            Holds::Rungs(above) => {
                hold::climb(
                    hero,
                    &mut pose,
                    to.ahead,
                    above / hold::round(Vec2::Y),
                    Vec2::Y,
                    1.0,
                );
            }
            Holds::Wall(speed) => {
                let (gone, way) = &mut self.along;
                let fast = speed.length();
                if fast > 0.05 {
                    // Back the way they came the hands go backwards. Else they turn to the new way.
                    let new = speed / fast
                        * if speed.dot(*way) < -0.2 * fast {
                            -1.0
                        } else {
                            1.0
                        };
                    *way = way.lerp(new, closes(dt, 0.12)).normalize_or(Vec2::Y);
                }
                *gone = (*gone + speed.dot(*way) * dt / hold::round(*way)).rem_euclid(64.0);
                hold::climb(hero, &mut pose, to.ahead, *gone, *way, 1.4);
            }
        }
        pose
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
        let next = if let Some(under) = motion.swims {
            self.aloft = 0.0;
            Air::Swim(under)
        } else if motion.on_ground {
            if self.air != Air::No && self.aloft > LANDS {
                self.landed = 0.0;
                self.knees = (-self.up / HARD).clamp(0.3, 1.0);
            }
            self.aloft = 0.0;
            Air::No
        } else {
            self.aloft += dt;
            match self.air {
                _ if motion.glides && self.known.glide.is_some() => Air::Glide,
                _ if up > JUMPS && (pushed || !matches!(self.air, Air::Up(..))) => {
                    Air::Up(up, motion.again)
                }
                Air::Up(..) if up > 0.0 => self.air,
                Air::No if self.aloft < LEAVES => Air::No,
                _ => Air::Down,
            }
        };
        self.up = up;
        if next == self.air && !(pushed && matches!(next, Air::Up(..))) {
            return;
        }
        self.slide(match (self.air, next) {
            (Air::Swim(_), _) | (_, Air::Swim(_)) => WETS,
            (_, Air::No) => INTO_GROUND,
            (Air::Glide, _) | (_, Air::Glide) => SPREADS,
            _ => INTO_AIR,
        });
        if next == Air::Down {
            self.falling = 0.0;
        }
        if matches!(next, Air::Swim(_)) && !matches!(self.air, Air::Swim(_)) {
            (self.strokes, self.swims, self.climbs) = (0.0, 0.0, 0.0);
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

    fn rise(&self, hero: &Hero, up: f32, began: f32, again: bool) -> Pose {
        let second = self.known.again.filter(|_| again);
        let Some(jump) = second.or(self.known.jump) else {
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

    fn glide(&self, hero: &Hero) -> Pose {
        let Some(glide) = self.known.glide else {
            return self.standing(hero);
        };
        let clip = &hero.clips[glide];
        let sample = (self.idle / clip.seconds).fract() * clip.samples as f32;
        let mut pose = Pose::at(hero, glide, sample);
        // It lies on the air, so it leans round the way it goes and not round its own back.
        let tilt = Quat::from_rotation_z(self.lean * BANKS_GLIDING);
        for (i, _) in (hero.bones.iter().enumerate()).filter(|b| b.1.parent.is_none()) {
            pose.turns[i] = tilt * pose.turns[i];
            pose.steps[i] = tilt * pose.steps[i];
        }
        pose
    }

    fn swim(&mut self, hero: &Hero, under: bool, velocity: Vec3, dt: f32) -> Pose {
        let level = velocity.with_y(0.0).length();
        let (speed, up) = if under {
            (velocity.length(), velocity.y.atan2(level.max(0.5)))
        } else {
            (level, 0.0)
        };
        self.swims += (speed - self.swims) * closes(dt, 0.2);
        let moving = smooth(STROKES[0], STROKES[1], self.swims);
        self.climbs += (up.clamp(-STEEP, STEEP) * moving - self.climbs) * closes(dt, 0.15);
        let [still, goes] = self.known.swim[under as usize];
        // From above, the clip of whoever swims on top does for a diver too.
        let goes = goes.or(self.known.swim[0][1]);
        let mut bends = 0.0;
        let mut pose = if let Some(clip) = goes {
            let c = &hero.clips[clip];
            self.strokes += dt * (self.swims / c.speed.max(0.1)).max(SLOW_STROKE);
            let sample = (self.strokes / c.seconds).fract() * c.samples as f32;
            Pose::at(hero, clip, sample)
        } else {
            bends = BENDS * moving;
            self.ground(hero, level * 0.5, dt)
        };
        let mut rests = match still {
            Some(clip) => {
                let c = &hero.clips[clip];
                let sample = (self.idle / c.seconds).fract() * c.samples as f32;
                Pose::at(hero, clip, sample)
            }
            None if under => pose,
            None => self.standing(hero),
        };
        if moving < 1.0 {
            rests.mix(&pose, moving, hero.bones.len());
            pose = rests;
        }
        let tilt = Quat::from_rotation_z(self.lean) * Quat::from_rotation_x(bends - self.climbs);
        let middle = Vec3::Y * MIDDLE;
        for (i, _) in (hero.bones.iter().enumerate()).filter(|b| b.1.parent.is_none()) {
            pose.turns[i] = tilt * pose.turns[i];
            pose.steps[i] = tilt * (pose.steps[i] - middle) + middle;
        }
        pose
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

    /// It faces this way whatever it does. Call it after `go`: a mount turns without going anywhere.
    pub fn face(&mut self, yaw: f32) {
        self.yaw = yaw;
    }
    /// It sits on a mount.
    pub fn sits(&self) -> bool {
        self.sits
    }
    /// Where this body has the places of a rider, if it is a mount. `tilt` as in `matrices_on`.
    pub fn saddle(&self, hero: &Hero, tilt: Quat, fast: f32) -> Option<Saddle> {
        Saddle::of(hero, &self.out, tilt, self.yaw, fast)
    }

    /// Radians it faces: 0 is +Z, and a quarter turn is +X.
    pub fn yaw(&self) -> f32 {
        self.yaw
    }
    /// It is on a board, which is to be drawn.
    pub fn rides(&self) -> bool {
        self.ride.is_some()
    }
    pub fn pose(&self) -> &Pose {
        &self.out
    }
    /// The matrices that move the surface, from the resting body to one that stands at its feet and faces +Z.
    pub fn matrices(&self, hero: &Hero, out: &mut [Matrix; MOST_BONES]) {
        self.out.matrices(hero, out);
    }
    /// The same, with all of the body turned by `tilt` about its feet.
    pub fn matrices_on(&self, hero: &Hero, tilt: Quat, out: &mut [Matrix; MOST_BONES]) {
        self.matrices(hero, out);
        for m in out.iter_mut() {
            let column = |c: usize| tilt * Vec3::new(m[0][c], m[1][c], m[2][c]);
            let all = [0, 1, 2, 3].map(column);
            *m = std::array::from_fn(|r| all.map(|c| c[r]));
        }
    }
}
