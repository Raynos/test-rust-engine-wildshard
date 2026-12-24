//! What flies: a hull that goes wherever its rider steers and looks, and touches things as a boat does (`boat.rs`).
//! No wind carries it, and it needs no ground.

use crate::body::Body;
use crate::pool::{Here, Near, Touch};
use crate::rider::{Flies, Hull, Mount, OnWater, Rider, STANDS, apart, way_of};
use crate::walker::{STEP, Wish};
use glam::Vec3;
use std::f32::consts::TAU;

/// The windskiff of Sky Reach, with its game's own numbers.
pub static SHIP: Mount = Mount {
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
    }),
    sails: None,
    // The game's own sea of clouds is below, and its sky ends above. Zones count their heights from the roads.
    flies: Some(Flies {
        lifts: 10.0,
        between: [-224.0, 230.0],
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
/// Its bow goes up by so many radians for each metre a second, and by so many at most.
const PITCHES: [f32; 2] = [0.022, 0.3];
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
/// Whoever gets off keeps this part of the speed, and goes up so many metres a second.
const KEEPS: f32 = 0.5;
const VAULTS: f32 = 4.5;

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
            let free = |t: &f32| touch.out_of(near, &hull.body(*t), at + up) == Vec3::ZERO;
            let faces = faces.into_iter().find(free)?;
            let velocity = velocity.with_y(velocity.y.clamp(CATCHES, 0.0));
            let mut ship = Rider::on(on, at, velocity, faces);
            ship.yaw = faces;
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

    /// The speed of somebody who jumps off what flies.
    pub(crate) fn vault(&self) -> Vec3 {
        self.velocity.with_y(0.0) * KEEPS + Vec3::Y * VAULTS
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
        self.steer(wish.way, wish.run, short, f32::INFINITY);

        let looks = wish.look.normalize_or_zero().y.asin() + LEVEL;
        let looks = (looks - looks.clamp(-CALM, CALM)) * STEEPER;
        let held = (wish.up + f32::from(u8::from(wish.holds))).clamp(-1.0, 1.0);
        let speed = self.velocity.with_y(0.0).length();
        let lift = speed * looks.clamp(-STEEPEST, STEEPEST) + flies.lifts * held;
        let [low, high] = flies.between;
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
        self.velocity.y += (lift - self.velocity.y) * (1.0 - (-FOLLOWS * STEP).exp());

        let was = (start + up, yaw);
        match hull.free(touch, near, was, (start + up, self.yaw), false) {
            Some(by) => self.at += by,
            None => (self.yaw, self.turns) = (yaw, 0.0),
        }
        let body = hull.body(self.yaw);
        let to = touch
            .slide_by(near, &body, self.at + up, self.velocity * STEP, &mut |_| {})
            .to;
        if let Some(by) = hull.free(touch, near, was, (to, self.yaw), false) {
            self.at = to + by - up;
        }
        let got = (self.at - start) / STEP;
        if got.length() < 0.98 * self.velocity.length() {
            self.velocity = got;
        }
        // What comes next only turns it as it is shown.
        let [each, most] = PITCHES;
        let climb = (self.velocity.y * each).clamp(-most, most);
        self.face = Vec3::Y * climb.cos() - way_of(self.yaw) * climb.sin();

        self.rides = true;
        if self.keep_on(wish.way != Vec3::ZERO) && !touch.air.is_lost(near, self.at) {
            let ball = Body::ball(0.25);
            let below = touch.sweep(near, &ball, self.at, Vec3::NEG_Y * LOW);
            if let Some(h) = below.filter(|h| h.normal.y > STANDS) {
                self.home = Some(self.at.with_y(h.point.y + 0.05));
            }
        }
    }
}
