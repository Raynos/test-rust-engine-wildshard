//! What swims under water with somebody on its back: it goes where they look, as a ship does in the air (`ship.rs`), and
//! never leaves the water. The numbers are those of the first room that had one.

use crate::pool::{Here, Near, Pages, Touch};
use crate::rider::{Flies, Hull, Mount, OnWater, Rider, Spar, apart, way_of};
use crate::walker::{STEP, Wish};
use glam::Vec3;
use std::f32::consts::TAU;

/// A manta.
pub static MANTA: Mount = Mount {
    number: 8,
    fastest: 24.0,
    off_road: 15.0,
    speeds_up: 16.0,
    coasts: [8.0, 0.0],
    brakes: 16.0,
    eases_off: 8.0,
    stops: 18.0,
    turns: [2.6, 2.6],
    grips: 5.0,
    // Her back, over her middle.
    hovers: 0.3,
    jump: 0.0,
    jumps: 0,
    nose: 1.9,
    paces: None,
    has_body: true,
    water: OnWater::Under,
    // With whoever sits on her. The tips of her wings bend.
    hull: Some(Hull {
        long: 1.0,
        radius: 0.75,
        above: 0.55,
        spars: &[Spar {
            across: 1.6,
            along: 0.0,
            radius: 0.3,
            above: 0.1,
            ahead: 0.1,
        }],
    }),
    sails: None,
    // Up and down she goes as far as there is water: see `Rider::depths`.
    flies: Some(Flies {
        lifts: 12.0,
        between: [f32::NEG_INFINITY, f32::INFINITY],
        bows: [0.055, 1.0],
        deck: false,
    }),
};

/// Metres that she keeps under the still top: half of the water's depth, between these. Her rider's head ends 1.6 m over
/// her middle, and the waves go up to 2 m lower than the still top, less so where it is shallow. And over the end of the
/// water below.
const TOP: [f32; 2] = [2.0, 3.4];
const BED: f32 = 1.5;
/// Water that is less deep than this is not for her.
const LEAST: f32 = 4.2;
/// Into the shallows she is steered no further than there: so many metres on it is shallow too, and she hardly goes on,
/// in metres a second. The ground there may be so far over the water; what is higher is no beach, and she slides along it.
const SHALLOW: [f32; 2] = [3.0, 5.0];
const STOPS: f32 = 3.0;
const BEACH: f32 = 3.0;
/// Ground that is so far over her, in metres under the top, is no beach for her rider: a sea can end in a hollow under
/// the land.
const DOWN: f32 = 8.0;
/// How far up the ground of a beach looks, at the least.
const STANDS: f32 = 0.5;
/// She comes so far to the side at most.
const COMES: f32 = 6.0;
/// Radians that she goes up or down at most for where her rider looks.
const STEEPEST: f32 = 1.2;
/// She lets her rider go through the lower end of water with nothing under it: from so many metres above that, so far
/// below it, and only where nothing is for so many metres. And metres a second downwards.
const NEAR_END: f32 = 4.0;
const BELOW_END: f32 = 2.2;
const OPEN: f32 = 8.0;
const SINKS: f32 = 4.0;
/// Metres before the top or the bed from which she rises or sinks less.
const EASES: f32 = 5.0;
/// Per second: how soon she rises as she is told.
const FOLLOWS: f32 = 5.0;

impl Pages {
    /// How high and low she may be at a place. None: there is no water, or too little of it.
    fn depths(&self, near: &[Near], at: Vec3) -> Option<[f32; 2]> {
        let [low, high] = self.waters.column(near, at)?;
        let deep = high - low;
        (deep > LEAST).then(|| [low + BED, high - (deep * 0.5).clamp(TOP[0], TOP[1])])
    }
}

impl Rider {
    /// Brings her under whoever is in the water, or close by if there is no room. None: she can't come here.
    pub(crate) fn beneath(
        on: &'static Mount,
        touch: &Touch,
        near: &[Near],
        (feet, velocity): (Vec3, Vec3),
        yaw: f32,
    ) -> Option<Rider> {
        let hull = on.hull?;
        touch.under_water(near, feet)?;
        let up = Vec3::Y * (hull.above - on.hovers);
        let fits = |by: Vec3| {
            let at = feet + by;
            let [low, high] = touch.depths(near, at)?;
            let at = at.with_y(at.y.clamp(low, high));
            let ball = crate::Body::ball(0.25);
            let head = feet + Vec3::Y;
            if touch.sweep(near, &ball, head, at + Vec3::Y - head).is_some() {
                return None;
            }
            let here = hull.gather(touch.here().without_ships(), near, at + up);
            let faces = [0.0, 0.8, -0.8, 1.6].map(|t| apart(0.0, yaw + t));
            let yaw = (faces.into_iter()).find(|&t| hull.is_free(here, near, (at + up, t)))?;
            let mut manta = Rider::on(on, at, velocity * 0.5, yaw);
            (manta.yaw, manta.looked) = (yaw, yaw);
            Some(manta)
        };
        (0..=(COMES / 1.5) as u32).find_map(|ring| {
            let ways = if ring == 0 { 1 } else { 8 };
            (0..ways).find_map(|i| {
                let aside = way_of(yaw + i as f32 * TAU / 8.0) * ring as f32 * 1.5;
                [0.2, 1.5, -1.0, 3.0]
                    .iter()
                    .find_map(|h| fits(aside + Vec3::Y * *h))
            })
        })
    }

    /// Where her rider goes on, eyes and speed, if they want down where the water ends below and there is air under it: a
    /// world under the sea. She stays behind.
    pub fn lets_through(&self, touch: &Touch, near: &[Near], wish: &Wish) -> Option<(Vec3, Vec3)> {
        if self.mount().water != OnWater::Under {
            return None;
        }
        let ahead = wish.look.with_y(0.0).normalize_or_zero();
        let along = wish.way.with_y(0.0).dot(ahead).clamp(0.0, 1.0);
        let wants = wish.up < -0.3 || crate::swim::pitch(wish.look) * along < -0.3;
        let [low, _] = touch.waters.column(near, self.at)?;
        if !wants || self.at.y > low + NEAR_END {
            return None;
        }
        let (ball, way) = (crate::Body::ball(0.5), Vec3::NEG_Y * (self.at.y - low + OPEN));
        if touch.sweep(near, &ball, self.at, way).is_some() {
            return None;
        }
        let level = self.velocity.with_y(0.0) * 0.5;
        let feet = self.at.with_y(low - BELOW_END);
        Some((feet + Vec3::Y * crate::walker::EYES, level - Vec3::Y * SINKS))
    }

    /// Her rider steers her on into water that is too shallow for her: there they go on alone, swimming or on foot.
    pub fn is_beached(&self, touch: &Touch, near: &[Near], wish: &Wish) -> bool {
        let way = wish.way.with_y(0.0).normalize_or_zero();
        let steers = way != Vec3::ZERO && self.velocity.dot(way) < STOPS;
        if self.mount().water != OnWater::Under || !steers {
            return false;
        }
        let Some([_, top]) = touch.waters.column(near, self.at) else {
            return false;
        };
        SHALLOW.iter().all(|far| {
            let there = self.at + way * *far;
            let column = touch.waters.column(near, there);
            if column.is_some_and(|[low, high]| high - low <= LEAST) {
                return true;
            }
            // A sea's own bed may be the ground in it, higher than the water itself is known to end.
            let (from, down) = (there.with_y(top + BEACH), Vec3::NEG_Y * (BEACH + LEAST));
            self.at.y > top - DOWN
                && !touch.inside(near, from)
                && (touch.sweep(near, &crate::Body::ball(0.3), from, down))
                    .is_some_and(|hit| hit.normal.y > STANDS)
        })
    }

    /// The way of a step under water, and how fast she goes up in it: `look` as in `Wish`. `goes`: metres a second.
    pub(crate) fn dives(&self, touch: Here, near: &[Near], wish: &Wish) -> (Wish, f32) {
        let ahead = wish.look.with_y(0.0).normalize_or_zero();
        let along = wish.way.with_y(0.0).dot(ahead).clamp(0.0, 1.0);
        let pitch = (crate::swim::pitch(wish.look) * along).clamp(-STEEPEST, STEEPEST);
        let wish = Wish {
            way: wish.way * pitch.cos(),
            ..*wish
        };
        let speed = self.velocity.with_y(0.0).length();
        let held = (wish.up + f32::from(u8::from(wish.holds))).clamp(-1.0, 1.0);
        let lifts = self.mount().flies.map_or(0.0, |f| f.lifts);
        let lift = (speed * pitch.tan() + lifts * held).clamp(-self.mount().fastest, self.mount().fastest);
        let Some([low, high]) = touch.depths(near, self.at) else {
            return (wish, 0.0);
        };
        let left = if lift > 0.0 {
            high - self.at.y
        } else {
            self.at.y - low
        };
        // Out of her depth she comes back into it.
        let back = (self.at.y.clamp(low, high) - self.at.y) * 2.0;
        (wish, lift * (left / EASES).clamp(0.0, 1.0) + back)
    }
    /// How fast she goes up a step later, who should go `lift` metres a second.
    pub(crate) fn follows(&self, lift: f32) -> f32 {
        let v = self.velocity.y;
        v + (lift - v) * (1.0 - (-FOLLOWS * STEP).exp())
    }

    /// As far of a way as there is water: along its end she slides, as along a wall.
    pub(crate) fn stays_in(&self, touch: Here, near: &[Near], goes: Vec3) -> Vec3 {
        // Where she is in none already, she may go anywhere to find some.
        if touch.depths(near, self.at).is_none() {
            return goes;
        }
        let ways = [goes, goes.with_x(0.0), goes.with_z(0.0), Vec3::Y * goes.y];
        let into = |way: Vec3| {
            let y = self.at.y;
            let [low, high] = touch.depths(near, self.at + way)?;
            // Who is out of these ends already isn't put back at once.
            let to = (y + way.y).clamp(low.min(y), high.max(y));
            Some(way.with_y(to - y))
        };
        ways.into_iter().find_map(into).unwrap_or(Vec3::ZERO)
    }
}
