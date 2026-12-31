//! Somebody on a hoverboard, on the shapes of [`Touch`]: fast, a little above ground and water. Or on another
//! [`Mount`], such as the horse of `horse.rs`: the same body with other numbers.
//!
//! Like the walker it moves in steps of a fixed length, and nothing goes through a wall: every step is
//! swept. Nor does it outrun the shapes: all of the way that it needs to stop on must be here, else it brakes.

use crate::body::Body;
use crate::carry::{Carried, On, Ride};
use crate::pool::{Here, Near, Touch};
use crate::walker::{Counts, Drops, EYES, STEP, TALL, Wish, nearest};
use crate::wind::{Blown, Goes};
use glam::Vec3;
use rapier3d::control::{CharacterLength::Absolute, KinematicCharacterController};
use std::f32::consts::{PI, TAU};

/// Metres a second at most, on a road.
pub const FASTEST: f32 = 40.0;
/// The place of "road" in `format::solid::KINDS`.
const ROAD: u8 = 6;
/// Seconds in which a turn follows.
const STEERS: f32 = 0.09;
/// Further than this from the way ahead, a wish brakes first.
const BACK: f32 = 2.2;
/// Metres from the ground, or the water, to the board.
pub const HOVERS: f32 = 0.45;
/// Within so many more it still rides, and doesn't fall.
const HOLDS: f32 = 0.8;
/// Seconds that it looks ahead for ground, and at least and at most so many metres. And the step that it
/// glides over.
const AHEAD: f32 = 0.12;
const SEES: [f32; 2] = [0.7, 3.0];
const CLIMBS: f32 = 0.5;
/// Legs look so many metres on for the next tread of a flight, which goes up no steeper than this: 50 degrees.
const TREADS: f32 = 0.2;
const FLIGHTS: f32 = 1.19;
/// How it follows the height that it wants: per second, and the most down and up.
const SPRINGS: f32 = 11.0;
const LIFTS: [f32; 2] = [-9.0, 14.0];
const FOLLOWS: f32 = 0.05;
const GRAVITY: f32 = 22.0;
const FALL: f32 = 60.0;
/// Legs come down so many seconds before they touch. Until then a jump goes on, over a fence and not onto it.
const TOUCHES: f32 = 0.12;
/// Seconds after a jump in which nothing holds it down.
const LEAVES: f32 = 0.25;
/// Cosine of 50 degrees. Steeper is a wall.
pub(crate) const STANDS: f32 = 0.6428;
/// Going up so many metres on each halves its speed.
const HALVES: f32 = 0.55;
pub(crate) const RADIUS: f32 = 0.3;
pub(crate) const SKIN: f32 = 0.002;
const THIN: f32 = 0.03;
/// It is kept off walls softly.
const SOFT: f32 = 0.08;
const PUSHES: f32 = 1.5;
/// A wall this near behind a rider, in metres, that faces the one before the nose to within 32 degrees, leaves no room to push
/// them back.
const WEDGE: f32 = 0.05;
const FACING: f32 = 0.85;
/// Whoever steers into a wall goes along it, unless they face it this squarely (cosine of 10 degrees). It is still
/// beside them within so many metres more than the nose reaches.
const FACES: f32 = 0.985;
const BESIDE: f32 = 0.3;
/// Seconds partly in something, wedged in a gap, after which it goes back to where it rode freely.
const STUCK: f32 = 1.0;
/// Seconds of pushing in which it doesn't get so many metres on, after which it hops up and back the way
/// it came, at so many metres a second. If that many hops don't help it goes back to where it rode freely.
pub(crate) const STALLED: f32 = 1.5;
pub(crate) const STAYS: f32 = 0.5;
const HOPS_BACK: f32 = 5.0;
/// Seconds in the air at one place after which it hangs there. At the top of a jump it is less, 0.13.
const HANGS: f32 = 0.15;
pub(crate) const HOPS: u8 = 2;
/// Legs hop back only this part of a jump high.
const SHIES: f32 = 0.4;
/// Metres below the lowest solid thing where a fall ends.
const LOST: f32 = 5.0;

/// What one rides, in numbers.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Mount {
    /// By which pages know it, `State::rides`: 1 is the board. It stays the same for ever.
    pub number: u8,
    /// Metres a second at most: on a road, and anywhere else.
    pub fastest: f32,
    pub off_road: f32,
    /// Metres a second, each second: speeding up, letting go (at rest, and more for each metre a second),
    /// against the way it goes, back on slower ground, and for want of shapes ahead.
    pub speeds_up: f32,
    pub coasts: [f32; 2],
    pub brakes: f32,
    pub eases_off: f32,
    pub stops: f32,
    /// Radians a second it turns at most, slow and at full speed.
    pub turns: [f32; 2],
    /// Parts of a slip to the side that go each second.
    pub grips: f32,
    /// Metres from the ground to the rider's box: a board hovers so high, and legs reach down from there.
    pub hovers: f32,
    /// Metres a second upwards, and how often before it lands.
    pub jump: f32,
    pub jumps: u8,
    /// It reaches so far ahead of its rider.
    pub nose: f32,
    /// Legs. Those have four paces of their own, in metres a second, and nothing between them for long. Without:
    /// it glides at any speed.
    pub paces: Option<[f32; 4]>,
    /// It is a body of its own under whoever sits on it, and not a thing of theirs.
    pub has_body: bool,
    pub water: OnWater,
    /// What it touches things with. Without: the box of whoever rides.
    pub hull: Option<Hull>,
    /// It is as fast as the wind lets it.
    pub sails: Option<Sails>,
    /// It goes up and down as its rider looks, and needs no ground. It has a hull, too.
    pub flies: Option<Flies>,
}

/// What water is to it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum OnWater {
    /// Like ground.
    Over,
    /// It goes so many metres deep into it and no deeper.
    Wades(f32),
    /// It goes nowhere else.
    Floats,
    /// It swims under it, and goes nowhere else: see `manta.rs`.
    Under,
}

/// A capsule that lies along the way it faces.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hull {
    /// Metres from its middle to that of either round end, how thick it is, and how high its middle is over the
    /// water or the ground.
    pub long: f32,
    pub radius: f32,
    pub above: f32,
    /// What else of it is solid.
    pub spars: &'static [Spar],
}

/// A capsule that lies level, across a hull or along it: a wing, or a mast laid down.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spar {
    /// Metres from its middle to that of either round end, to the side and along the way the hull faces.
    pub across: f32,
    pub along: f32,
    pub radius: f32,
    /// Its middle: so high over the same as the hull's, and so far before that.
    pub above: f32,
    pub ahead: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sails {
    /// The way that the wind goes, along X and Z, 1 long, where a zone doesn't say.
    pub blows: [f32; 2],
    /// The part of the greatest speed that is left dead against it.
    pub left: f32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Flies {
    /// Metres a second that it goes straight up or down for a key.
    pub lifts: f32,
    /// Its rider goes no lower and no higher than this.
    pub between: [f32; 2],
    /// Its bow goes up by so many radians for each metre a second that it rises, and by so many at most.
    pub bows: [f32; 2],
    /// It hovers where its rider leaves it, and others stand on its deck.
    pub deck: bool,
}

impl Mount {
    /// It only comes where there is water or room enough for it: see `Rider::called`.
    pub fn needs_room(&self) -> bool {
        self.water == OnWater::Floats || self.flies.is_some()
    }
    /// It hovers where they leave it, and others stand on its deck.
    pub fn has_deck(&self) -> bool {
        self.flies.is_some_and(|f| f.deck)
    }
    fn wades(&self) -> Option<f32> {
        match self.water {
            OnWater::Wades(deep) => Some(deep),
            _ => None,
        }
    }
}

pub static BOARD: Mount = Mount {
    number: 1,
    fastest: FASTEST,
    off_road: 20.0,
    speeds_up: 13.0,
    coasts: [4.5, 0.25],
    brakes: 24.0,
    eases_off: 12.0,
    stops: 32.0,
    turns: [4.4, 1.5],
    hovers: HOVERS,
    jump: 8.8,
    jumps: 2,
    nose: 0.6,
    grips: 7.0,
    paces: None,
    has_body: false,
    water: OnWater::Over,
    hull: None,
    sails: None,
    flies: None,
};

/// How somebody stands on it: what a body with bones needs to know.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Riding {
    /// Radians: 0 is +Z, a quarter turn is +X.
    pub yaw: f32,
    /// Into a curve to the left, -1, or right, 1.
    pub bank: f32,
    /// Part of the greatest speed.
    pub speed: f32,
    /// How far the knees give after a landing, 0 to 1.
    pub low: f32,
    /// What it hovers over faces this way.
    pub face: Vec3,
    /// Where its sail stands: 1 is out to the left, -1 to the right.
    pub sail: f32,
    /// How hard it turns, to the left, -1, or right, 1, at any speed.
    pub helm: f32,
}

impl Riding {
    /// On level ground, and at rest.
    pub fn still(yaw: f32) -> Self {
        Self {
            yaw,
            bank: 0.0,
            speed: 0.0,
            low: 0.0,
            face: Vec3::Y,
            sail: 0.0,
            helm: 0.0,
        }
    }
}

/// All places are the middle of the board, in metres from the same point as `Near::at`.
#[derive(Clone, Copy, Debug)]
pub struct Rider {
    on: &'static Mount,
    pub(crate) at: Vec3,
    pub(crate) before: Vec3,
    pub(crate) velocity: Vec3,
    pub(crate) yaw: f32,
    pub(crate) turns: f32,
    /// The way the ground below faces, slowly.
    pub(crate) face: Vec3,
    /// What is below is a road.
    road: bool,
    pub(crate) rides: bool,
    /// Seconds since the last jump, and jumps since it rode.
    leapt: f32,
    jumps: u8,
    low: f32,
    /// Two places where it rode freely over level ground, 2 m apart, the later one first.
    pub(crate) trail: [Option<Vec3>; 2],
    /// The last such place from which there is a way on.
    pub(crate) home: Option<Vec3>,
    blown: Blown,
    carried: Carried,
    /// The way that the wall faces which it is steered into.
    wall: Option<Vec3>,
    /// For so many seconds it has been partly in something.
    stuck: f32,
    /// For so many seconds it was pushed and stayed here.
    pub(crate) stalled: f32,
    pub(crate) hops: u8,
    anchor: Vec3,
    pub(crate) began: Vec3,
    /// Where it looked before the last step.
    pub(crate) looked: f32,
    /// Seconds left over for the next step.
    rest: f32,
    /// For so many seconds it has fallen without getting away from here.
    wedged: f32,
    hangs: Vec3,
    pub(crate) sail: f32,
    /// The way that the wind goes in it where it is.
    pub(crate) wind: [f32; 2],
    /// Which way a boat faced at the two places of `trail`.
    pub(crate) faced: [f32; 2],
    /// See `keep_in`.
    pub(crate) ends: [Vec3; 2],
    drops: Drops,
    pub counts: Counts,
}

struct Floor {
    high: f32,
    face: Vec3,
    kind: u8,
    on: Option<On>,
}

pub(crate) fn body() -> Body {
    crate::walker::body()
}
pub(crate) fn middle(at: Vec3) -> Vec3 {
    at + Vec3::Y * (TALL * 0.5)
}
/// The part of a gap that closes in a step, if most of it closes in `takes` seconds.
fn part(takes: f32) -> f32 {
    1.0 - (-STEP / takes).exp()
}
/// The short way round.
pub(crate) fn apart(from: f32, to: f32) -> f32 {
    (to - from + PI).rem_euclid(TAU) - PI
}
pub(crate) fn toward(v: f32, to: f32, by: f32) -> f32 {
    v + (to - v).clamp(-by, by)
}
pub(crate) fn way_of(yaw: f32) -> Vec3 {
    Vec3::new(yaw.sin(), 0.0, yaw.cos())
}

impl Rider {
    /// Steps on the board where a walker's feet are, who looks along `yaw`.
    pub fn new(feet: Vec3, velocity: Vec3, yaw: f32) -> Self {
        Self::on(&BOARD, feet, velocity, yaw)
    }
    pub fn on(on: &'static Mount, feet: Vec3, velocity: Vec3, yaw: f32) -> Self {
        let level = velocity.with_y(0.0);
        let yaw = if level.length() > 1.0 {
            level.x.atan2(level.z)
        } else {
            yaw
        };
        Self {
            on,
            at: feet,
            before: feet,
            velocity: velocity.clamp_length_max(on.fastest),
            yaw,
            turns: 0.0,
            face: Vec3::Y,
            road: false,
            rides: false,
            leapt: 1.0,
            jumps: 0,
            low: 0.6,
            trail: [None; 2],
            home: None,
            blown: Blown::default(),
            carried: Carried::default(),
            wall: None,
            stuck: 0.0,
            stalled: 0.0,
            hops: 0,
            anchor: feet,
            began: feet,
            looked: yaw,
            rest: 0.0,
            wedged: 0.0,
            hangs: feet,
            sail: 0.0,
            wind: on.sails.map_or([0.0; 2], |s| s.blows),
            faced: [0.0; 2],
            ends: [Vec3::NEG_INFINITY, Vec3::INFINITY],
            drops: Drops::default(),
            counts: Counts::default(),
        }
    }

    /// Where a fall is taken back to: see `Walker::home`.
    pub fn home(&self) -> Option<Vec3> {
        self.home
    }
    pub fn with_home(self, home: Option<Vec3>) -> Self {
        Self { home, ..self }
    }
    /// The air carries it.
    pub fn is_carried(&self) -> bool {
        self.blown.is_carried()
    }

    pub fn mount(&self) -> &'static Mount {
        self.on
    }
    /// The ground under it, or where that would be while it is in the air: a horse is shown there.
    pub fn ground(&self) -> Vec3 {
        self.feet() - Vec3::Y * self.on.hovers
    }
    /// See `Walker::rides_along` and `Walker::moved_by_it`.
    pub fn rides_along(&self) -> bool {
        self.carried.is_on()
    }
    pub fn rides_on(&self) -> Option<On> {
        self.carried.on()
    }
    /// It belongs to the place that `feet` and `eyes` give.
    pub fn ride(&self) -> Ride {
        Ride {
            carried: self.carried,
            rest: self.rest,
            last: [self.before, self.at].map(|p| p - self.feet()),
        }
    }
    /// The same, for somebody who already rode along in another way. Their speed counts from the carrier too.
    pub fn with_ride(self, ride: Ride) -> Self {
        let [before, at] = ride.last.map(|p| self.at + p);
        Self {
            carried: ride.carried,
            rest: ride.rest,
            before,
            at,
            ..self
        }
    }
    pub fn moved_by_it(&self) -> [f32; 2] {
        [self.carried.turned, self.carried.lifted]
    }

    /// The board as it is shown.
    pub fn feet(&self) -> Vec3 {
        self.before.lerp(self.at, self.rest / STEP)
    }
    pub fn eyes(&self) -> Vec3 {
        self.feet() + Vec3::Y * EYES
    }
    pub fn velocity(&self) -> Vec3 {
        self.velocity
    }
    /// It hovers over something, and doesn't fall.
    pub fn rides(&self) -> bool {
        self.rides
    }
    pub fn riding(&self) -> Riding {
        let speed = self.velocity.with_y(0.0).length();
        // Wide wings are where their middle is, and no step ahead of it.
        let late = if self.on.flies.is_some() {
            1.0 - self.rest / STEP
        } else {
            0.0
        };
        Riding {
            yaw: self.yaw - apart(self.looked, self.yaw) * late,
            bank: (-self.turns / 2.2 * (speed / 8.0).min(1.0)).clamp(-1.0, 1.0),
            speed: (speed / self.on.fastest).min(1.0),
            low: self.low,
            face: self.face,
            sail: self.sail,
            helm: (-self.turns / self.on.turns[0].max(self.on.turns[1])).clamp(-1.0, 1.0),
        }
    }

    /// Stops it where the world ends: beyond `low` and `high`, seen from above.
    pub fn keep_in(&mut self, low: Vec3, high: Vec3) {
        if self.on.flies.is_some() {
            // Its next steps mind them: put aside after a step, a wing would be in the rock beside it.
            self.ends = [low, high];
            return;
        }
        let into = |p: Vec3| p.clamp(low.with_y(p.y), high.with_y(p.y));
        let by = into(self.at) - self.at;
        (self.at, self.before) = (into(self.at), into(self.before));
        for i in [0, 2] {
            if by[i] * self.velocity[i] < 0.0 {
                self.velocity[i] = 0.0;
            }
        }
    }

    /// Counts its places from another point, `by` away from the old one.
    pub fn shift(&mut self, by: Vec3) {
        self.at -= by;
        self.before -= by;
        self.began -= by;
        self.ends = self.ends.map(|p| p - by);
        self.hangs -= by;
        self.anchor -= by;
        self.trail = self.trail.map(|t| t.map(|p| p - by));
        self.home = self.home.map(|p| p - by);
        self.blown.shift(by);
        self.carried.shift(by);
    }

    /// What `Touch::has` wants to know: a place, the way that it needs to stop on, and how far round it.
    pub fn needs(&self) -> [Vec3; 3] {
        let level = self.velocity.with_y(0.0);
        let falls = -self.velocity.y.min(0.0) * 0.1;
        let [round, high] = self.on.hull.map_or([RADIUS, TALL], |h| h.reaches());
        let round = 1.0 + round;
        let wide = Vec3::new(round, high - TALL * 0.5 + 1.5 + falls, round);
        let goes = if self.on.flies.is_some() {
            self.velocity
        } else {
            level
        };
        let way = goes * (goes.length() / (2.0 * self.on.stops) + 0.05);
        [middle(self.at), way, wide]
    }

    /// Goes on for `dt` seconds. `water` is the height of the water that it is over, or in.
    pub fn go(&mut self, touch: &Touch, near: &[Near], wish: Wish, water: Option<f32>, dt: f32) {
        self.rest = (self.rest + dt.max(0.0)).min(STEP * 12.0);
        (self.carried.turned, self.carried.lifted) = (0.0, 0.0);
        if wish.jump && self.on.flies.is_none() && (self.rides || self.jumps < self.on.jumps) {
            // Riding off an edge uses up the first jump. A ramp adds to it.
            (self.jumps, self.velocity.y) = if self.rides {
                (1, self.on.jump + self.velocity.y.clamp(0.0, 4.0))
            } else {
                (self.jumps.max(1) + 1, self.on.jump)
            };
            (self.leapt, self.rides) = (0.0, false);
        }
        while self.rest >= STEP {
            self.rest -= STEP;
            self.step(touch.here().at_rest(self.rest), near, wish, water);
        }
    }

    fn step(&mut self, touch: Here, near: &[Near], wish: Wish, water: Option<f32>) {
        (self.before, self.looked) = (self.at, self.yaw);
        // Its own deck mustn't push it, and those of others don't.
        let touch = if self.on.flies.is_some() {
            touch.without_ships()
        } else {
            touch
        };
        if let Some(sails) = self.on.sails {
            self.wind = touch.air.blows(near, self.at).unwrap_or(sails.blows);
        }
        self.carried.wants = wish.way;
        self.carried.leads = (self.velocity * STEP + wish.way * 0.1).with_y(0.0);
        if let Some(by) =
            (self.carried).along(touch, near, &body(), middle(Vec3::ZERO), &mut self.at)
        {
            self.velocity = by.turn(self.velocity);
            self.yaw = apart(0.0, self.yaw + by.yaw());
            (self.anchor, self.hangs) = (by.of(self.anchor), by.of(self.hangs));
        }
        let steers = wish.way != Vec3::ZERO;
        let mut wish = wish;
        if !wish.jump && self.rides {
            wish.way = self.carried.keeps_out(wish.way);
            self.velocity = self.carried.keeps_out(self.velocity);
        }
        let touch = self.carried.seen(touch);
        let [at, way, wide] = self.needs();
        if !touch.has(near, at, Vec3::ZERO, wide) {
            // Not a step into what isn't here.
            self.counts.held += 1;
            self.velocity = Vec3::ZERO;
            return;
        }
        if let (OnWater::Floats, Some(hull)) = (self.on.water, self.on.hull) {
            let short = way != Vec3::ZERO && !touch.has(near, at, way, wide);
            return self.float(touch, near, wish, hull, short);
        }
        if let Some(both) = self.on.hull.zip(self.on.flies) {
            let short = way != Vec3::ZERO && !touch.has(near, at, way, wide);
            return self.fly(touch, near, wish, both, water, short);
        }
        let (wish, run) = (wish.way, wish.run);
        // It floats rather than drowns, but it doesn't go there.
        let water = water.map(|w| w - self.on.wades().unwrap_or(0.0));
        self.comes_up(touch, near, water);
        let deep = self.on.wades().is_some() && self.is_deep_ahead(touch, near, water);
        let short = deep || way != Vec3::ZERO && !touch.has(near, at, way, wide);
        let floor = self.floor(touch, near, water);
        let goes = if self.rides { Goes::Rides } else { Goes::Soars };
        if (self.blown).blow(&touch.air, near, self.at, &mut self.velocity, wish, goes) {
            self.go_with_the_air();
            if (self.blown).is_through(touch, near, &body(), middle(self.at)) {
                self.at += self.velocity * STEP;
                return;
            }
        } else {
            let along = self.along_the_wall(touch, near, wish);
            self.steer(along, run, short, f32::INFINITY);
            self.rise(touch, near, floor.as_ref(), steers);
            self.keep_off(touch, near);
        }
        if let Some(least) = self.least(water).filter(|l| self.at.y >= *l) {
            // However hard it comes down, water holds legs where they wade, as the ground does.
            self.velocity.y = self.velocity.y.max((least - self.at.y) / STEP);
        }
        self.glide(touch, near);
        self.carried.under = floor.as_ref().and_then(|f| f.on);
        let floats = !self.blown.is_carried();
        (self.carried).after(touch, near, self.at, self.rides, floats, &mut self.velocity);
        // At deep water it waits, and isn't stuck.
        self.after(touch, near, floor, wish != Vec3::ZERO && !deep);
    }

    /// The higher of ground and water below.
    fn floor(&self, touch: Here, near: &[Near], water: Option<f32>) -> Option<Floor> {
        let ball = Body::ball(RADIUS * 0.8);
        let down = Vec3::Y * -(TALL * 0.5 + self.on.hovers + HOLDS + 2.0 - ball.radius);
        let solid = touch.sweep(near, &ball, middle(self.at), down);
        // Beside a lift stands the edge of its landing, and at the bottom the ground lies as high as its floor. Whoever
        // is carried hovers over the lift as long as that is under the middle of the board.
        let on = self.carried.on();
        let own = on
            .filter(|_| solid.is_some_and(|h| h.on != on))
            .and_then(|_| {
                let under = |t: Here| t.sweep(near, &Body::ball(THIN), middle(self.at), down);
                let own = under(touch.movers()).filter(|h| h.on == on)?;
                let first = under(touch)?;
                (own.point.y > first.point.y - 0.03).then_some(own)
            });
        let solid = own.or(solid);
        let solid = solid.map(|h| Floor {
            high: h.point.y,
            face: h.normal,
            kind: h.kind,
            on: h.on,
        });
        let reach = self.at.y - self.on.hovers - HOLDS - 2.0..self.at.y + 4.0;
        let wet = water.filter(|w| reach.contains(w)).map(|high| Floor {
            high,
            face: Vec3::Y,
            kind: 0,
            on: None,
        });
        match (solid, wet) {
            (Some(s), Some(w)) => Some(if s.high > w.high { s } else { w }),
            (s, w) => s.or(w),
        }
    }

    /// The lowest that legs carry it in this water. `water`: the lowest ground at which it still stands.
    fn least(&self, water: Option<f32>) -> Option<f32> {
        self.on.wades()?;
        water.map(|w| w + self.on.hovers)
    }

    /// Whoever gets on in deeper water is up at once where legs stand in it, as far as there is room.
    fn comes_up(&mut self, touch: Here, near: &[Near], water: Option<f32>) {
        let by = self.least(water).map_or(0.0, |l| l - self.at.y);
        // Further below it `floor` doesn't see the water either.
        if self.at != self.began || by <= 0.0 || by >= 4.0 + self.on.hovers {
            return;
        }
        let up = Vec3::Y * by;
        let hit = touch.sweep(near, &body(), middle(self.at), up);
        self.at += up * hit.map_or(1.0, |h| (h.part - SKIN / by).max(0.0));
        self.before = self.at;
    }

    /// The way ahead leads into water that is too deep. `water`: the lowest ground at which it still stands.
    fn is_deep_ahead(&self, touch: Here, near: &[Near], water: Option<f32>) -> bool {
        let Some(least) = water.filter(|w| *w > self.at.y - self.on.hovers - 1.0) else {
            return false;
        };
        let speed = self.velocity.with_y(0.0).length();
        let far = self.on.nose + speed * speed / (2.0 * self.on.stops);
        let ball = Body::ball(RADIUS * 0.8);
        let from = middle(self.at);
        let down = Vec3::Y * -(from.y - least).max(0.1);
        let deep = |from| touch.sweep(near, &ball, from, down).is_none();
        // Who is in it already may go anywhere, or they would never get out.
        deep(from + way_of(self.yaw) * far) && !deep(from)
    }

    /// `most`: metres a second that it may go here.
    pub(crate) fn steer(&mut self, wish: Vec3, run: bool, short: bool, most: f32) {
        let level = self.velocity.with_y(0.0);
        let speed = level.length();
        let wish = wish.with_y(0.0).clamp_length_max(1.0);
        let push = wish.length();
        let off = if push > 0.01 {
            apart(self.yaw, wish.x.atan2(wish.z))
        } else {
            0.0
        };
        // Afloat it can't wait for that, and goes round.
        let back = off.abs() > BACK && speed > 3.0 && self.on.water != OnWater::Floats;
        let fast = (speed / self.on.fastest).min(1.0);
        let [slow, quick] = self.on.turns;
        let turns = slow + (quick - slow) * fast.sqrt();
        let to = if back {
            0.0
        } else {
            (off * 7.0).clamp(-turns, turns)
        };
        self.turns += (to - self.turns) * part(STEERS);
        self.yaw = apart(0.0, self.yaw + self.turns * STEP);

        // Along a wall that it is steered into, it goes the wall's way while the nose is still turning there.
        let (ahead, off) = match self.wall {
            Some(_) if push > 0.01 && !back => (wish / push, 0.0),
            _ => (way_of(self.yaw), off),
        };
        let mut along = level.dot(ahead);
        let slip = (level - ahead * along) * (-self.on.grips * STEP).exp();
        let top = if self.road || run && (self.on.sails.is_some() || self.on.flies.is_some()) {
            self.on.fastest
        } else {
            self.on.off_road
        };
        let top = self.on.sails.map_or(top, |s| top * s.part(self.yaw, self.wind));
        // Uphill it gets slower. Downhill it doesn't get faster.
        let climb = (-self.face.dot(ahead) / self.face.y.max(0.2)).max(0.0) / HALVES;
        let top = top / (1.0 + climb * climb);
        let goal = if back {
            0.0
        } else if let Some([walk, trot, canter, gallop]) = self.on.paces {
            let pace = match push {
                _ if run && push > 0.01 => gallop,
                p if p > 0.75 => canter,
                p if p > 0.4 => trot,
                p if p > 0.01 => walk,
                _ => 0.0,
            };
            top.min(pace) * off.cos().max(0.35)
        } else {
            top * push * off.cos().max(0.35)
        };
        let by = if short || along > goal.max(most) {
            self.on.stops
        } else if along < goal {
            self.on.speeds_up
        } else if back {
            self.on.brakes
        } else if push > 0.01 {
            self.on.eases_off
        } else if self.blown.just_let_go() {
            // With hands off it comes to rest where the air put it, and doesn't glide on over the edge.
            self.on.brakes
        } else {
            self.on.coasts[0] + self.on.coasts[1] * along.abs()
        };
        let goal = if short { 0.0 } else { goal.min(most) };
        along = toward(along, goal, by * STEP);
        let level = (ahead * along + slip).clamp_length_max(self.on.fastest);
        self.velocity = level.with_y(self.velocity.y);
    }

    /// Up and down: over the ground on a spring, else it falls.
    fn rise(&mut self, touch: Here, near: &[Near], floor: Option<&Floor>, steers: bool) {
        self.leapt += STEP;
        self.rides = false;
        let v = self.velocity.y;
        let falls = (v - GRAVITY * STEP).max(-FALL);
        let Some(floor) = floor.filter(|_| self.leapt > LEAVES) else {
            self.velocity.y = falls;
            return;
        };
        let level = self.velocity.with_y(0.0);
        let speed = level.length();
        // A board on something that carries it, left alone. The push that keeps its nose off a wall leads backwards and
        // isn't a way that it goes: it would look behind it for steps, and climb what stands there.
        let nose = way_of(self.yaw);
        let alone = !steers && self.on.paces.is_none() && floor.on.is_some();
        let pushed = alone && speed <= PUSHES && level.dot(nose) < 0.0;
        let goes = speed > 0.5 && !pushed;
        let ahead = if goes { level / speed } else { nose };
        // It is up before a step is there.
        let far = (speed * AHEAD).clamp(SEES[0], SEES[1]);
        let slope = (-self.face.dot(ahead) / self.face.y.max(STANDS)).clamp(-1.2, 1.2);
        let ball = Body::ball(RADIUS * 0.8);
        let up = CLIMBS + (slope * far).max(0.0);
        let from = self.at + ahead * far + Vec3::Y * (up + ball.radius);
        let down = Vec3::Y * -(up + self.on.hovers + 1.5 + (slope * far).abs());
        let next = touch.sweep(near, &ball, from, down);
        // Whoever stands on a lift goes down with it, though the landing stays before them.
        let next = next.filter(|h| goes || floor.on.is_none() || h.on == floor.on);
        // At rest a step is as high as it stands over the floor, not over where the board hovers: else it goes up on the
        // lowest bar of a railing, and from there on the next. Up to the rider's head, for a roof is no railing.
        let next = next.filter(|_| {
            let head = floor.high + self.on.hovers + TALL - ball.radius;
            let tall = |from| touch.sweep(near, &ball, from, Vec3::Y * -(TALL - CLIMBS - 2.0 * ball.radius));
            goes || !alone || tall((self.at + ahead * far).with_y(head)).is_none_or(|h| h.on != floor.on)
        });
        // Nor does whoever is only pushed go up on what is higher than a step, counted from the floor: the low side of a cage.
        let next = next.filter(|h| !pushed || h.point.y - floor.high < CLIMBS + (slope * far).max(0.0));
        let next = next.filter(|h| h.normal.y > STANDS).map(|h| h.point.y);
        // Over water the ground ahead only counts if it comes out of it.
        let next = next.filter(|n| floor.face != Vec3::Y || *n > floor.high || floor.kind != 0);
        let next = next.unwrap_or(floor.high);
        // What stands out of the slope that it is on.
        let bump = (next - floor.high - slope * far).max(0.0);
        let over = self.at.y - floor.high - bump - self.on.hovers;
        let legs = self.on.paces.is_some();
        if over > HOLDS || legs && self.jumps > 0 && over > -v * TOUCHES {
            self.velocity.y = falls;
            return;
        }
        // A board hops over a step. Legs only go up it.
        let over = if legs { over + bump } else { over };
        let follow = ((next - floor.high) / far).clamp(-1.0, 1.2) * speed;
        let least = LIFTS[0].min(follow);
        let to = (follow - over * SPRINGS).clamp(least, LIFTS[1].max(follow + 2.0));
        // Down it is hardly faster than things fall: over a crest it takes off.
        self.velocity.y = (v + (to - v) * part(FOLLOWS)).max(v - 1.4 * GRAVITY * STEP);
        self.rides = true;
        self.jumps = 0;
        self.road = floor.kind == ROAD;
        if v < -4.0 && over < 0.3 {
            // Hard onto it: the knees give.
            self.low = self.low.max((-v / 14.0).min(1.0));
        }
        let face = self.face + (floor.face - self.face) * part(0.12);
        self.face = face.normalize();
    }

    /// Carried by a stream, it turns the way that goes.
    fn go_with_the_air(&mut self) {
        let level = self.velocity.with_y(0.0);
        let to = if level.length() > 2.0 {
            (apart(self.yaw, level.x.atan2(level.z)) * 3.2)
                .clamp(-self.on.turns[0], self.on.turns[0])
        } else {
            0.0
        };
        self.turns += (to - self.turns) * part(STEERS);
        self.yaw = apart(0.0, self.yaw + self.turns * STEP);
        (self.leapt, self.jumps) = (LEAVES, 1);
        (self.rides, self.wedged, self.stalled) = (false, 0.0, 0.0);
    }

    /// A wish without what of it points into the wall beside it. Else the nose would stay turned into the wall, and
    /// the way along that would count as a slip to the side, which is braked.
    fn along_the_wall(&mut self, touch: Here, near: &[Near], wish: Vec3) -> Vec3 {
        let Some(faced) = self.wall.take() else {
            return wish;
        };
        let from = middle(self.at) + Vec3::Y * 0.1;
        let way = -faced * (self.on.nose + BESIDE);
        let hit = touch.sweep(near, &body(), from, way);
        let steep = hit.filter(|h| h.normal.y.abs() <= STANDS);
        let Some(faces) = steep.and_then(|h| h.normal.with_y(0.0).try_normalize()) else {
            return wish;
        };
        let into = -wish.with_y(0.0).dot(faces);
        if into <= 0.0 || into > FACES * wish.with_y(0.0).length() {
            return wish;
        }
        self.wall = Some(faces);
        wish + faces * into
    }

    /// How steeply steps go up under the nose, as far as `long`. None: there are none, or something among them is higher
    /// than what legs go up.
    fn flight(&self, touch: Here, near: &[Near], ahead: Vec3, long: f32) -> Option<f32> {
        let ball = Body::ball(THIN);
        let from = self.at.y - self.on.hovers;
        let (mut high, mut edge) = (from, false);
        for i in 1..=(long / TREADS).ceil() as u32 {
            let over = (self.at + ahead * (i as f32 * TREADS).min(long)).with_y(high + CLIMBS + THIN);
            let next = touch.sweep(near, &ball, over, Vec3::Y * -2.0 * CLIMBS)?;
            // It may meet the edge of a tread, but a slope that is too steep is one everywhere.
            let stands = next.normal.y > STANDS;
            if !stands && edge {
                return None;
            }
            edge = !stands;
            if stands {
                high = next.point.y;
            }
        }
        Some((high - from) / long).filter(|up| (0.1..=FLIGHTS).contains(up))
    }

    /// The nose stays out of walls, softly.
    fn keep_off(&mut self, touch: Here, near: &[Near]) {
        let ahead = way_of(self.yaw);
        let along = self.velocity.dot(ahead).max(0.0);
        let long = self.on.nose + along * 0.15;
        let rise = if along > 0.5 {
            (self.velocity.y / along).clamp(-0.5, 1.2)
        } else {
            0.0
        };
        let from = middle(self.at) + Vec3::Y * 0.1;
        let meets = |rise: f32| touch.sweep(near, &body(), from, (ahead + Vec3::Y * rise) * long);
        let Some(mut h) = meets(rise) else {
            return;
        };
        if self.on.paces.is_some() && self.rides && h.normal.y.abs() <= STANDS {
            // A long nose meets a flight of steps before the body goes up. That is no wall: the nose goes up with the steps.
            if let Some(up) = self.flight(touch, near, ahead, long).filter(|up| *up > rise) {
                let Some(other) = meets(up) else {
                    self.wall = self.wall.filter(|w| w.dot(-ahead) < 0.5);
                    return;
                };
                h = other;
            }
        }
        let Some(n) = h.normal.with_y(0.0).try_normalize() else {
            return;
        };
        let meets = -ahead.dot(n);
        if h.normal.y.abs() > STANDS || meets < 0.1 {
            return;
        }
        self.wall = Some(n);
        let left = (h.part * long - self.on.nose) * meets;
        // What a deck carries its rider past doesn't push the nose back out, or it would push them over the edge.
        let passes = self.rides && self.carried.is_on() && h.on != self.carried.on();
        // With another wall of a lift right behind them there is no way out: pushed against that one they would creep along it.
        let wedged = left < 0.0
            && self.carried.is_on()
            && (touch.sweep(near, &body(), middle(self.at), n * WEDGE))
                .is_some_and(|back| back.normal.dot(n) < -FACING);
        let pushes = if passes || wedged { 0.0 } else { PUSHES };
        let most = (left / SOFT).max(-pushes);
        let into = -self.velocity.dot(n);
        if into > most {
            self.velocity += n * (into - most);
        }
    }

    fn glide(&mut self, touch: Here, near: &[Near]) {
        let start = self.at;
        let way = self.velocity * STEP;
        let kcc = KinematicCharacterController {
            offset: Absolute(SKIN),
            max_slope_climb_angle: STANDS.acos(),
            min_slope_slide_angle: STANDS.acos(),
            autostep: None,
            snap_to_ground: None,
            normal_nudge_factor: 0.00002,
            ..Default::default()
        };
        let centre = middle(start);
        let moved = touch.control(near, &body(), centre, way, &kcc, &mut |_| {});
        self.at = start + (moved.to - centre);
        // A correction mustn't push it through something thin.
        let out = touch.out_of(near, &body(), middle(self.at));
        let deep = |v: Vec3| v.length_squared() > 0.01 * 0.01;
        self.stuck = (self.stuck - STEP).max(0.0);
        if deep(out) && touch.out_of(near, &body(), centre) == Vec3::ZERO {
            self.at = start;
        } else {
            self.at += out;
            if deep(out) && deep(touch.out_of(near, &body(), middle(self.at))) {
                (self.at, self.stuck) = (start, self.stuck + 2.0 * STEP);
            }
        }
        // A slanted slab counts as seen from behind if the body's middle is under its plane. Then the head or
        // the feet would still go into it.
        let by = self.at - start;
        let through = [RADIUS, TALL * 0.5, TALL - RADIUS]
            .iter()
            .find_map(|&high| {
                let from = start + Vec3::Y * high;
                touch.sweep(near, &Body::ball(THIN), from, by)
            });
        if let Some(h) = through.filter(|_| by != Vec3::ZERO) {
            (self.at, self.stuck) = (start, self.stuck + 2.0 * STEP);
            self.velocity -= h.normal * self.velocity.dot(h.normal).min(0.0);
        } else if moved.touched.is_some() || out != Vec3::ZERO {
            let (had, got) = (self.velocity, (self.at - start) / STEP);
            let level = got.with_y(0.0);
            if level.length() < 0.98 * had.with_y(0.0).length() {
                self.velocity = level.clamp_length_max(self.on.fastest);
            }
            self.velocity.y = if had.y > 0.0 {
                had.y.min(got.y.max(0.0))
            } else {
                had.y.max(got.y.min(0.0))
            };
        }
    }

    fn after(&mut self, touch: Here, near: &[Near], floor: Option<Floor>, pushed: bool) {
        self.low *= 1.0 - part(0.22);
        // Before this place becomes the one to be put back to.
        // Wedged in a gap it rides nowhere, and on ground that nobody gets away from that is no better than standing there.
        let hangs = !self.rides
            && !self.blown.is_carried()
            && self.wedged > HANGS
            && touch.air.is_lost(near, self.at);
        let astray = (self.rides || hangs)
            && !self.carried.is_on()
            && self.blown.is_astray(&touch.air, near, self.at, self.home);
        if self.rides {
            self.wedged = 0.0;
            let far = |p: Vec3| p.distance(self.at) > 2.0;
            if self.stuck == 0.0
                && !self.carried.is_on()
                && floor.is_some_and(|f| f.face.y > 0.8)
                && self.trail[0].is_none_or(far)
            {
                self.trail = [Some(self.at), self.trail[0]];
                if !self.blown.is_no_home(&touch.air, near, self.at) {
                    self.home = Some(self.at);
                }
            }
        } else {
            self.face = (self.face + (Vec3::Y - self.face) * part(0.5)).normalize();
            self.wedged += STEP;
            if self.at.distance(self.hangs) > 0.05 {
                (self.wedged, self.hangs) = (0.0, self.at);
            } else if self.wedged > 0.25 {
                // It hangs between things, and may jump out.
                (self.jumps, self.velocity) = (0, Vec3::ZERO);
            }
        }
        let lowest = touch.lowest(near).is_some_and(|low| self.at.y < low - LOST);
        let back = self.home.or(self.trail[0]);
        let falls = !self.rides && !self.blown.is_carried() && !self.carried.is_on();
        if lowest
            || touch.air.is_deep(near, self.at)
            || astray && self.home.is_some()
            || self.drops.is_lost(touch, near, [falls, false], self.at, back.is_some())
        {
            self.counts.rescued += 1;
            return self.put_back(back.or_else(|| nearest(touch, near, self.at, self.began)));
        }
        self.push_on(pushed);
        if self.stuck > STUCK || self.stalled > STALLED && self.hops >= HOPS {
            if self.carried.is_on() {
                // The places it came from are far behind by now. It rides along as it is, and one may get off it.
                (self.stuck, self.stalled, self.hops) = (0.0, 0.0, 0);
                return;
            }
            let came = self.trail[1].or(self.trail[0]);
            if self.home.is_some() && touch.air.is_lost(near, came.unwrap_or(self.began)) {
                // A few steps back they would still be on ground that nobody gets away from, and its clock would begin anew
                // each time.
                self.counts.rescued += 1;
                return self.put_back(self.home);
            }
            self.counts.freed += 1;
            self.put_back(came);
        } else if self.stalled > STALLED {
            // Up, and back the way that it came.
            (self.stalled, self.hops) = (0.0, self.hops + 1);
            let back = self.back();
            let up = self.on.jump * if self.on.paces.is_some() { SHIES } else { 1.0 };
            self.velocity = back * HOPS_BACK + Vec3::Y * up;
            (self.leapt, self.rides, self.jumps) = (0.0, false, 1);
        }
    }

    /// Counts for how long it has been pushed and stayed here.
    pub(crate) fn push_on(&mut self, pushed: bool) {
        self.stalled += STEP;
        if self.at.distance(self.anchor) > STAYS {
            (self.stalled, self.anchor, self.hops) = (0.0, self.at, 0);
        } else if !pushed {
            self.stalled = 0.0;
        }
    }
    /// The way that it came.
    pub(crate) fn back(&self) -> Vec3 {
        let mut came = self
            .trail
            .iter()
            .flatten()
            .map(|p| (*p - self.at).with_y(0.0));
        let back = came.find(|b| b.length() > STAYS);
        back.map_or(-way_of(self.yaw), |b| b.normalize())
    }

    fn put_back(&mut self, to: Option<Vec3>) {
        *self = Self {
            counts: self.counts,
            trail: [to, None],
            began: self.began,
            home: self.home,
            ..Self::on(self.on, to.unwrap_or(self.began), Vec3::ZERO, self.yaw)
        };
    }
}
