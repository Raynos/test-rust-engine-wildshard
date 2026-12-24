//! What floats: a hull that lies in still water, goes where the water goes, and stops where it ends. The rider's
//! own numbers and turns are those of `rider.rs`. What waves do to it only the picture knows.

use crate::body::Body;
use crate::pool::{Here, Near, Pages, Touch};
use crate::rider::{
    HOPS, Hull, Mount, OnWater, RADIUS, Rider, SKIN, STALLED, STANDS, Sails, Spar, apart, body,
    middle, toward, way_of,
};
use crate::swim::FLOATS;
use crate::walker::{EYES, STEP, TALL, Wish};
use glam::Vec3;
use rapier3d::control::{CharacterLength::Absolute, KinematicCharacterController};
use std::f32::consts::TAU;

/// The Sandpiper of Driftwood.
pub static BOAT: Mount = Mount {
    // With all sails, and without.
    fastest: 16.2,
    off_road: 13.0,
    speeds_up: 5.5,
    coasts: [0.6, 0.25],
    brakes: 3.0,
    eases_off: 3.0,
    stops: 7.0,
    turns: [0.6, 1.25],
    grips: 3.2,
    // Her deck.
    hovers: 0.45,
    jump: 0.0,
    jumps: 0,
    nose: 2.8,
    paces: None,
    has_body: true,
    water: OnWater::Floats,
    hull: Some(Hull {
        long: 1.7,
        radius: 0.9,
        above: 0.55,
        spars: &[],
    }),
    // The way that the wind's streaks go on Driftwood's water (`zones/driftwood/shaders/water.ts`).
    sails: Some(Sails {
        blows: [0.8, 0.6],
        left: 0.55,
    }),
    flies: None,
};

/// Metres below the water at which it is asked for.
const UNDER: f32 = 0.2;
/// Metres a second at which it comes to a shore.
const LANDS: f32 = 2.0;
/// Water that is so much higher or lower than where it came to, in metres, is not for it: a fall, a whirlpool.
const STEPS: f32 = 0.5;
/// Metres that a hull is put aside in one step at most, by turning against something.
const ASIDE: f32 = 0.04;
/// The same for one with wings, whose tips go round faster.
const ASIDE_WIDE: f32 = 0.12;
const WEDGED: f32 = 0.004;
/// Metres a second back the way it came, once it has been stuck for a while.
const POLES_OFF: f32 = 3.0;
/// And in the air, where it soon is as fast again.
const BACKS_OFF: f32 = 6.0;
/// A boat comes to water that is so deep, so far away at most, and so far above or below, in metres. Nothing
/// is over it for so many.
const DEEP: f32 = 1.2;
const COMES: f32 = 40.0;
const LEVELS: f32 = 12.0;
const MAST: f32 = 5.0;
/// One gets off to dry ground this near, and so high over the water at most.
const STEPS_OFF: f32 = 6.0;
const QUAY: f32 = 2.2;
/// Metres from her middle to who swims beside her.
const BESIDE: f32 = 1.7;
/// How fast a sail goes over to the other side, in parts of a second.
const GOES_OVER: f32 = 2.4;

impl Hull {
    pub(crate) fn body(&self, yaw: f32) -> Body {
        Body {
            radius: self.radius,
            half: way_of(yaw) * self.long,
        }
    }
    /// All that is solid of it, and where that is from the hull's middle.
    pub(crate) fn bodies(&self, yaw: f32) -> impl Iterator<Item = (Body, Vec3)> {
        let (ahead, left) = (way_of(yaw), Vec3::new(yaw.cos(), 0.0, -yaw.sin()));
        let spar = move |s: &Spar| {
            let body = Body {
                radius: s.radius,
                half: left * s.across + ahead * s.along,
            };
            (body, ahead * s.ahead + Vec3::Y * (s.above - self.above))
        };
        [(self.body(yaw), Vec3::ZERO)]
            .into_iter()
            .chain(self.spars.iter().map(spar))
    }
    /// How far it reaches from its middle to any side, and how high.
    pub(crate) fn reaches(&self) -> [f32; 2] {
        let hull = [self.long + self.radius, TALL];
        self.spars.iter().fold(hull, |[round, high], s| {
            let far = Vec3::new(s.across, 0.0, s.along + s.ahead.abs()).length();
            [round.max(far + s.radius), high.max(s.above + s.radius)]
        })
    }
    /// Holds what is solid round it ready for all its bodies, and for the way that it goes in a step.
    pub(crate) fn gather<'a>(&self, touch: Here<'a>, near: &[Near], middle: Vec3) -> Here<'a> {
        let [round, high] = self.reaches();
        let wide = Vec3::new(round, high + self.radius, round) + Vec3::splat(0.6);
        touch.gather(near, middle, wide)
    }
    /// Metres that it is deep in something, below 0, with its middle there.
    fn deepest(&self, touch: Here, near: &[Near], (at, yaw): (Vec3, f32)) -> f32 {
        self.bodies(yaw)
            .map(|(body, by)| touch.deepest(near, &body, at + by).0)
            .fold(0.0, f32::min)
    }
    /// Nothing is in it.
    pub(crate) fn is_free(&self, touch: Here, near: &[Near], (at, yaw): (Vec3, f32)) -> bool {
        self.bodies(yaw)
            .all(|(body, by)| touch.out_of(near, &body, at + by) == Vec3::ZERO)
    }
    /// The way out of everything for a hull whose middle is at the first of `now` and that faces the second. Where
    /// there is no short one it may still be wherever it isn't deeper in than at `was`. `level`: only to the side.
    pub(crate) fn free(
        &self,
        touch: Here,
        near: &[Near],
        was: (Vec3, f32),
        now: (Vec3, f32),
        level: bool,
    ) -> Option<Vec3> {
        self.out(touch, near, now, level).or_else(|| {
            let deep = |at| self.deepest(touch, near, at);
            (deep(now) >= deep(was)).then_some(Vec3::ZERO)
        })
    }
    fn out(&self, touch: Here, near: &[Near], (at, yaw): (Vec3, f32), level: bool) -> Option<Vec3> {
        let mut by = Vec3::ZERO;
        let most = if self.spars.is_empty() {
            ASIDE
        } else {
            ASIDE_WIDE
        };
        for _ in 0..4 {
            let out = self.bodies(yaw).fold(Vec3::ZERO, |out, (body, off)| {
                out + touch.out_of(near, &body, at + by + out + off)
            });
            if out.length_squared() < 1e-6 {
                // Between two walls what one pushes the other pushes back.
                let deepest = self.deepest(touch, near, (at + by, yaw));
                return (deepest > -WEDGED).then_some(by);
            }
            by += if level {
                // As far to the side as it takes to come up out of a slope.
                let aside = out.with_y(0.0);
                aside * (out.length_squared() / aside.length_squared().max(1e-9))
            } else {
                out
            };
            if by.length() > most {
                return None;
            }
        }
        None
    }
}

impl Sails {
    /// The part of its speed that is left on the way that `yaw` faces.
    pub(crate) fn part(&self, yaw: f32) -> f32 {
        let along = way_of(yaw).dot(self.wind());
        let t = ((along + 1.0) / 1.2).clamp(0.0, 1.0);
        self.left + (1.0 - self.left) * t * t * (3.0 - 2.0 * t)
    }
    fn wind(&self) -> Vec3 {
        Vec3::new(self.blows[0], 0.0, self.blows[1])
    }
    /// Where the sail stands `dt` seconds later: 1 is out to the left, -1 to the right.
    pub fn over(&self, now: f32, yaw: f32, dt: f32) -> f32 {
        let left = Vec3::new(yaw.cos(), 0.0, -yaw.sin()).dot(self.wind());
        // Straight before the wind, or into it, it stays where it is.
        let to = if left.abs() < 0.12 && now != 0.0 {
            now
        } else {
            left
        };
        toward(now, to.signum(), GOES_OVER * dt)
    }
}

impl Pages {
    /// The height of the still water at a place, whether that is over it or under it.
    pub fn water_level(&self, near: &[Near], at: Vec3) -> Option<f32> {
        self.waters
            .level(near, at)
            .filter(|h| (h - at.y).abs() < LEVELS)
    }
}

impl Rider {
    /// Brings what `needs_room` to whoever calls it: their feet and speed, and `yaw`. None: it can't come.
    pub fn called(
        on: &'static Mount,
        touch: &Touch,
        near: &[Near],
        (feet, velocity): (Vec3, Vec3),
        yaw: f32,
    ) -> Option<Rider> {
        if on.flies.is_some() {
            Rider::aloft(on, touch, near, (feet, velocity), yaw)
        } else {
            Rider::afloat(on, touch, near, feet, yaw)
        }
    }

    /// Where the eyes are of somebody who gets off, and how fast they go then.
    pub fn gets_off(&self, touch: &Touch, near: &[Near]) -> (Vec3, Vec3) {
        if self.mount().flies.is_some() {
            // It stays where it is, and they stand on its deck: see `aboard.rs`.
            (self.eyes(), self.velocity())
        } else if self.mount().water == OnWater::Floats {
            (self.off_board(touch, near), Vec3::ZERO)
        } else {
            (self.eyes(), self.velocity())
        }
    }

    /// Brings what floats to the nearest water that is deep and wide enough for it, its bow away from whoever
    /// called it. `feet` and `yaw` are theirs. None: there is no such water near.
    pub fn afloat(
        on: &'static Mount,
        touch: &Touch,
        near: &[Near],
        feet: Vec3,
        yaw: f32,
    ) -> Option<Rider> {
        let hull = on.hull?;
        let fits = |far: f32, round: f32| {
            let at = feet + way_of(yaw + round) * far;
            let high = touch.water_level(near, at)?;
            let middle = at.with_y(high + hull.above);
            let wide = Vec3::splat(hull.long + hull.radius + 1.0);
            if !touch.has(near, middle, Vec3::ZERO, wide) {
                return None;
            }
            // From above the mast down: what starts inside of the ground meets nothing.
            let from = middle + Vec3::Y * MAST;
            let down = Vec3::NEG_Y * (MAST + hull.above + DEEP);
            if touch.sweep(near, &Body::ball(0.2), from, down).is_some() {
                return None;
            }
            let away = if far < 3.0 { yaw } else { yaw + round };
            let bow = [0.0, 0.8, -0.8, 1.6]
                .into_iter()
                .map(|t| away + t)
                .find(|&t| {
                    let ahead = at + way_of(t) * on.nose;
                    touch.water_level(near, ahead).is_some()
                        && touch.out_of(near, &hull.body(t), middle) == Vec3::ZERO
                })?;
            let at = at.with_y(high + on.hovers);
            let mut boat = Rider::on(on, at, Vec3::ZERO, apart(0.0, bow));
            boat.sail = on.sails.map_or(0.0, |s| s.over(0.0, boat.yaw, 1.0));
            Some(boat)
        };
        (0..=(COMES / 2.0) as u32).find_map(|ring| {
            let ways = if ring == 0 { 1 } else { 16 };
            // Ahead first, then further and further round to both sides.
            (0..ways).find_map(|i: u32| {
                let round = i.div_ceil(2) as f32 * if i.is_multiple_of(2) { 1.0 } else { -1.0 };
                fits(ring as f32 * 2.0, round * TAU / 16.0)
            })
        })
    }

    /// Where the eyes are of somebody who gets off what floats: on dry ground beside it, or else in the water.
    pub fn off_board(&self, touch: &Touch, near: &[Near]) -> Vec3 {
        let deck = self.feet();
        let high = deck.y - self.mount().hovers;
        let ball = Body::ball(RADIUS * 0.8);
        let head = deck + Vec3::Y * (TALL - RADIUS);
        let free = |feet: Vec3| {
            let to = feet + Vec3::Y * (TALL - RADIUS);
            touch.out_of(near, &body(), middle(feet)) == Vec3::ZERO
                && touch
                    .sweep(near, &Body::ball(RADIUS * 0.6), head, to - head)
                    .is_none()
        };
        let ways = |far: f32| (0..16).map(move |i| way_of(i as f32 * TAU / 16.0) * far);
        let land = |by: Vec3| {
            let from = (deck + by).with_y(high + QUAY + ball.radius);
            let hit = touch.sweep(near, &ball, from, Vec3::NEG_Y * (QUAY + 0.3))?;
            let feet = from.with_y(hit.point.y + SKIN * 4.0);
            (hit.part > 0.0 && hit.normal.y > STANDS && free(feet)).then_some(feet)
        };
        let dry =
            (2..=(STEPS_OFF / 0.75) as u32).find_map(|k| ways(k as f32 * 0.75).find_map(land));
        let feet = dry.or_else(|| {
            let sides = [1.0, -1.0].map(|s| self.left() * s * BESIDE);
            let beside = |by: Vec3| (deck + by).with_y(high - FLOATS);
            sides.into_iter().map(beside).find(|&f| free(f))
        });
        feet.unwrap_or(deck) + Vec3::Y * EYES
    }

    /// One step on the water.
    pub(crate) fn float(
        &mut self,
        touch: Here,
        near: &[Near],
        wish: Wish,
        hull: Hull,
        short: bool,
    ) {
        let Mount {
            hovers,
            nose,
            stops,
            ..
        } = *self.mount();
        let (up, calls) = (Vec3::Y * (hull.above - hovers), self.began.y);
        let water = |at: Vec3| touch.water_level(near, at - Vec3::Y * (hovers + UNDER));
        let level = |at: Vec3| water(at).filter(|h| (h + hovers - calls).abs() < STEPS);
        let Some(high) = level(self.at) else {
            // The water under it is gone, so it waits.
            self.velocity = Vec3::ZERO;
            return;
        };
        self.at.y = high + hovers;
        let (start, yaw) = (self.at, self.yaw);
        let speed = self.velocity.with_y(0.0).length();
        let far = nose + speed * speed / (2.0 * stops);
        let ahead = way_of(yaw);
        let open = level(self.at + ahead * far).is_some()
            && level(self.at + ahead * (nose + far) * 0.5).is_some();
        self.steer(
            wish.way,
            wish.run,
            short,
            if open { f32::INFINITY } else { LANDS },
        );
        self.velocity.y = 0.0;
        let out = |at: Vec3, now: f32| hull.free(touch, near, (start + up, yaw), (at, now), true);
        match out(self.at + up, self.yaw) {
            Some(by) => self.at += by,
            None => (self.yaw, self.turns) = (yaw, 0.0),
        }

        let body = hull.body(self.yaw);
        let from = self.at + up;
        // Every slope is a wall to it.
        let kcc = KinematicCharacterController {
            offset: Absolute(SKIN),
            max_slope_climb_angle: 0.0,
            min_slope_slide_angle: 0.0,
            autostep: None,
            snap_to_ground: None,
            normal_nudge_factor: 0.00002,
            ..Default::default()
        };
        let way = self.velocity * STEP;
        let goes = |way: Vec3| {
            let here = touch;
            let moved = here.control(near, &body, from, way, &kcc, &mut |_| {});
            let to = moved.to.with_y(from.y);
            let to = to + out(to, self.yaw)? - up;
            level(to).is_some().then_some(to)
        };
        // Along the end of the water it slides, as along a wall. That runs from north to south or from west to east.
        let to = goes(way).or_else(|| goes(way.with_x(0.0)).or_else(|| goes(way.with_z(0.0))));
        self.at = to.unwrap_or(self.at);
        let got = ((self.at - start) / STEP).with_y(0.0);
        if got.length() < 0.98 * self.velocity.length() {
            self.velocity = got;
        }
        self.settle(high, wish.way != Vec3::ZERO);
    }

    fn settle(&mut self, high: f32, pushed: bool) {
        self.at.y = high + self.mount().hovers;
        self.rides = true;
        if let Some(sails) = self.mount().sails {
            self.sail = sails.over(self.sail, self.yaw, STEP);
        }
        self.keep_on(pushed);
    }

    /// Notes where it was free, and frees it where it gets nowhere. True: it noted this place.
    pub(crate) fn keep_on(&mut self, pushed: bool) -> bool {
        let far = self.trail[0].is_none_or(|p| p.distance(self.at) > 2.0);
        if far {
            self.trail = [Some(self.at), self.trail[0]];
            self.faced = [self.yaw, self.faced[0]];
        }
        self.push_on(pushed);
        if self.stalled <= STALLED {
            return far;
        }
        self.stalled = 0.0;
        if self.hops < HOPS {
            // Aground: off again, back the way that it came.
            let off = if self.mount().flies.is_some() {
                BACKS_OFF
            } else {
                POLES_OFF
            };
            (self.velocity, self.hops) = (self.back() * off, self.hops + 1);
        } else if let Some((free, faced)) =
            (self.trail[1].zip(Some(self.faced[1]))).or(self.trail[0].zip(Some(self.faced[0])))
        {
            // Wedged in: it goes back to where it sailed freely.
            (self.at, self.velocity, self.hops) = (free, Vec3::ZERO, 0);
            (self.yaw, self.turns) = (faced, 0.0);
            // It is there at once, and not on the way between.
            (self.before, self.looked) = (free, faced);
            self.counts.freed += 1;
        }
        false
    }

    fn left(&self) -> Vec3 {
        Vec3::new(self.yaw.cos(), 0.0, -self.yaw.sin())
    }
}
