//! What flies: a hull that goes wherever its rider steers and looks, and touches things as a boat does (`boat.rs`).
//! No wind carries it, no stream lets it in, and it needs no ground.

use crate::body::Body;
use crate::mover::Pose;
use crate::pool::{Here, Near, Touch};
use crate::rider::{Flies, Hull, Mount, OnWater, Rider, STANDS, Spar, apart, way_of};
use crate::walker::{STEP, Wish};
use glam::{Quat, Vec3};
use std::f32::consts::TAU;

/// The windskiff, with its game's own numbers.
pub static SHIP: Mount = Mount {
    number: 7,
    // With the fans open, and without.
    fastest: 27.3,
    off_road: 21.0,
    speeds_up: 14.0,
    coasts: [2.0, 0.6],
    brakes: 18.0,
    eases_off: 8.0,
    stops: 30.0,
    turns: [1.7, 1.7],
    grips: 5.0,
    // Her deck, over the middle of her hull.
    hovers: 0.3,
    jump: 0.0,
    jumps: 0,
    nose: 3.0,
    paces: None,
    has_body: true,
    water: OnWater::Over,
    // With whoever stands on it, from the keel to the top of the head.
    hull: Some(Hull {
        long: 1.5,
        radius: 1.5,
        above: 0.6,
        spars: &[
            // Its fans, 5.5 m from side to side.
            Spar {
                across: 2.0,
                along: 0.0,
                radius: 0.75,
                above: 0.0,
                ahead: -0.69,
            },
            // Its sail, across and along.
            Spar {
                across: 2.7,
                along: 0.0,
                radius: 0.6,
                above: 3.6,
                ahead: -0.7,
            },
            Spar {
                across: 0.0,
                along: 1.4,
                radius: 0.6,
                above: 3.6,
                ahead: -0.4,
            },
        ],
    }),
    sails: None,
    // The game's own sea of clouds is below, and its sky ends above. Zones count their heights from the roads.
    flies: Some(Flies {
        lifts: 10.0,
        between: [-224.0, 230.0],
        bows: [0.022, 0.3],
        deck: true,
    }),
};

/// Radians that whoever looks at the horizon from behind looks down, and so many more or less that change nothing.
const LEVEL: f32 = 0.2;
const CALM: f32 = 0.14;
/// How steeply it goes for each radian beyond, and at most, as a part of its speed.
const STEEPER: f32 = 1.3;
const STEEPEST: f32 = 0.6;
/// Per second: how soon it rises as it is told. Metres before an end of the sky from which it does so less.
const FOLLOWS: f32 = 3.0;
const EASES: f32 = 10.0;
/// It stays so many metres over water.
const DRY: f32 = 1.2;
/// It comes at most so far to the side, and so many metres over the feet of whoever calls it.
const COMES: f32 = 8.0;
const HIGHER: [f32; 5] = [1.25, 2.0, 3.0, 4.5, 6.5];
/// Its sail reaches so far over its hull.
const SAIL: f32 = 2.2;
/// It catches whoever falls, and then sinks no faster than this.
const CATCHES: f32 = -14.0;
/// Whoever falls off later is taken back to ground that it passed so low over.
const LOW: f32 = 15.0;

/// Nobody at the helm: it stays level, comes to rest, and hovers there.
pub const ADRIFT: Wish = Wish {
    way: Vec3::ZERO,
    run: false,
    jump: false,
    holds: false,
    look: Vec3::new(0.0, -LEVEL, 0.98),
    up: 0.0,
};

/// Radians that it leans into the sharpest curve at full speed.
const LEANS: f32 = 0.6;
/// Radians that what one rides goes up and down with its bow or its head at most, if it isn't made to go steeper.
pub const CLIMBS: f32 = 0.45;

/// How something is turned that faces `face`, but for the way it looks. `leans`: radians to the side. `climbs`: up and
/// down at most.
pub fn tilt(face: Vec3, yaw: f32, nods: f32, leans: f32, climbs: f32) -> Quat {
    let face = face.normalize_or(Vec3::Y);
    let climb = (face.dot(way_of(yaw)) / face.y.max(0.3)).atan();
    Quat::from_rotation_x(climb.clamp(-climbs, climbs) - nods) * Quat::from_rotation_z(leans)
}

/// Where the deck of a ship is whose feet are at a place. All that is told of it is here, so everybody has it in the
/// same place.
pub fn ship_deck(feet: Vec3, velocity: Vec3, yaw: f32, bank: f32) -> Pose {
    let face = SHIP.flies.map_or(Vec3::Y, |f| f.face(velocity.y, yaw));
    let speed = (velocity.with_y(0.0).length() / SHIP.fastest).min(1.0);
    Pose {
        pos: feet,
        turn: Quat::from_rotation_y(yaw) * tilt(face, yaw, 0.0, bank * LEANS * speed, CLIMBS),
    }
}

impl Flies {
    /// Which way its deck faces when it goes up so many metres a second: its bow goes up with it.
    pub fn face(&self, climbs: f32, yaw: f32) -> Vec3 {
        let [each, most] = self.bows;
        let climb = (climbs * each).clamp(-most, most);
        Vec3::Y * climb.cos() - way_of(yaw) * climb.sin()
    }
}

impl Rider {
    /// Brings what flies under whoever calls it, or close by if there is no room. None: there is none there either.
    pub(crate) fn aloft(
        on: &'static Mount,
        touch: &Touch,
        near: &[Near],
        (feet, velocity): (Vec3, Vec3),
        yaw: f32,
    ) -> Option<Rider> {
        let hull = on.hull?;
        let up = Vec3::Y * (hull.above - on.hovers);
        let ball = Body::ball(0.25);
        let head = feet + Vec3::Y * 1.2;
        let blocked = |from: Vec3, way: Vec3| touch.sweep(near, &ball, from, way).is_some();
        let fits = |by: Vec3| {
            let at = feet + by;
            // No wall between, and no roof over its sail.
            if blocked(head, by) || blocked(at + up, Vec3::Y * (hull.radius + SAIL)) {
                return None;
            }
            let faces = [0.0, 1.6, 0.8, -0.8].map(|t| apart(0.0, yaw + t));
            let here = hull.gather(touch.here().without_ships(), near, at + up);
            let free = |t: &f32| hull.is_free(here, near, (at + up, *t));
            let faces = faces.into_iter().find(free)?;
            let velocity = velocity.with_y(velocity.y.clamp(CATCHES, 0.0));
            let mut ship = Rider::on(on, at, velocity, faces);
            (ship.yaw, ship.looked) = (faces, faces);
            Some(ship)
        };
        (0..=(COMES / 2.0) as u32).find_map(|ring| {
            let ways = if ring == 0 { 1 } else { 8 };
            (0..ways).find_map(|i| {
                let aside = way_of(yaw + i as f32 * TAU / 8.0) * ring as f32 * 2.0;
                HIGHER.iter().find_map(|h| fits(aside + Vec3::Y * *h))
            })
        })
    }

    /// One step in the air.
    pub(crate) fn fly(
        &mut self,
        touch: Here,
        near: &[Near],
        wish: Wish,
        (hull, flies): (Hull, Flies),
        water: Option<f32>,
        short: bool,
    ) {
        let up = Vec3::Y * (hull.above - self.mount().hovers);
        let (start, yaw) = (self.at, self.yaw);
        // It is as fast uphill.
        self.face = Vec3::Y;
        let dives = (self.mount().water == OnWater::Under).then(|| self.dives(touch, near, &wish));
        let way = dives.map_or(wish.way, |(w, _)| w.way);
        self.steer(way, wish.run, short, f32::INFINITY);

        let looks = wish.look.normalize_or_zero().y.asin() + LEVEL;
        let looks = (looks - looks.clamp(-CALM, CALM)) * STEEPER;
        let held = (wish.up + f32::from(u8::from(wish.holds))).clamp(-1.0, 1.0);
        let speed = self.velocity.with_y(0.0).length();
        let lift = speed * looks.clamp(-STEEPEST, STEEPEST) + flies.lifts * held;
        let [low, high] = touch.air.heights(near, start).unwrap_or(flies.between);
        let left = if lift > 0.0 {
            high - start.y
        } else {
            start.y - low
        };
        let mut lift = lift * (left / EASES).clamp(0.0, 1.0);
        let keel = start.y - self.mount().hovers;
        if water.is_some_and(|w| (w - 3.0..w + DRY).contains(&keel)) {
            lift = lift.max(2.0);
        }
        let lift = if short { 0.0 } else { lift };
        self.velocity.y = match dives {
            Some((_, lift)) => self.follows(if short { 0.0 } else { lift }),
            None => self.velocity.y + (lift - self.velocity.y) * (1.0 - (-FOLLOWS * STEP).exp()),
        };

        let was = (start + up, yaw);
        let round = hull.gather(touch, near, start + up);
        match hull.free(round, near, was, (start + up, self.yaw), false) {
            Some(by) => self.at += by,
            None => (self.yaw, self.turns) = (yaw, 0.0),
        }
        // What stops one part of it stops all.
        let from = self.at + up;
        let mut goes = self.velocity * STEP;
        let [least, most] = self.ends;
        let ends = |p: Vec3| p.clamp(least.with_y(p.y), most.with_y(p.y));
        goes = ends(self.at + goes) - self.at;
        if dives.is_some() {
            goes = self.stays_in(touch, near, goes);
        }
        // The rivers of air are for those without a ship.
        for (body, by) in hull.bodies(self.yaw) {
            goes = touch.air.bars(near, &body, from + by, goes);
        }
        for (body, by) in hull.bodies(self.yaw) {
            let from = from + by;
            goes = round.slide_by(near, &body, from, goes, &mut |_| {}).to - from;
        }
        let to = from + goes;
        if let Some(by) = hull.free(round, near, was, (to, self.yaw), false) {
            self.at = to + by - up;
        }
        let got = (self.at - start) / STEP;
        if got.length() < 0.98 * self.velocity.length() {
            self.velocity = got;
        }
        // What comes next only turns it as it is shown.
        self.face = flies.face(self.velocity.y, self.yaw);

        self.rides = true;
        // From the sea nobody is taken back to its bed.
        if self.keep_on(wish.way != Vec3::ZERO) && dives.is_none() && !touch.air.is_lost(near, self.at) {
            let ball = Body::ball(0.25);
            let below = touch.sweep(near, &ball, self.at, Vec3::NEG_Y * LOW);
            if let Some(h) = below.filter(|h| h.normal.y > STANDS) {
                self.home = Some(self.at.with_y(h.point.y + 0.05));
            }
        }
    }
}
