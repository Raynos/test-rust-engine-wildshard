//! Where somebody gets off what they ride: where all of them fits, on their own side of any wall, and from where they
//! can walk on. Where there is no such place they stay up.

use crate::body::Body;
use crate::pool::{Near, Touch};
use crate::rider::{OnWater, RADIUS, Rider, SKIN, STANDS, body, middle, way_of};
use crate::swim::FLOATS;
use crate::walker::{EYES, STEP, TALL, Walker, Wish};
use glam::Vec3;
use std::cell::Cell;
use std::f32::consts::TAU;

/// Metres from the saddle to who stands beside it, and before or behind it.
const BESIDE: f32 = 0.9;
const BEFORE: f32 = 1.3;
/// So far below the feet of who rides the ground is at most.
const DOWN: f32 = 1.5;
/// Where none of those will do: eight ways, so far, from as high as the saddle or so much higher, and further down.
const ROUND: [f32; 3] = [0.9, 0.6, 1.4];
const HIGHER: [f32; 2] = [0.0, 0.4];
const FURTHER: f32 = 2.0;
/// Whoever gets so many metres on, in so many seconds, can walk on. That is tried from so many places at most.
const GOES: f32 = 0.7;
const TRIES: f32 = 0.5;
const PLACES: u8 = 6;
/// Who gets off a boat steps to dry ground this near, and so high over the water at most.
const STEPS_OFF: f32 = 6.0;
const QUAY: f32 = 2.2;
/// Metres from her middle to who swims beside her.
const SWIMS: f32 = 1.7;
/// Metres along the deck of a ship from its helm.
const ON_DECK: [f32; 3] = [0.0, -0.8, 0.8];

impl Rider {
    /// Where the eyes are of somebody who gets off, and how fast they go then. None: there is no room, so they
    /// stay up.
    pub fn gets_off(&self, touch: &Touch, near: &[Near]) -> Option<(Vec3, Vec3)> {
        // Many crags are open behind and below. Who is under one stands in free air and can walk out, though the faces
        // round them say that they are inside. In the open is better, if there is such a place.
        let feet = [true, false].into_iter().find_map(|open| {
            let search = Search {
                touch,
                near,
                open,
                left: Cell::new(PLACES),
            };
            self.steps_down(&search)
        })?;
        let floats = self.mount().water == OnWater::Floats;
        let velocity = if floats { Vec3::ZERO } else { self.velocity() };
        Some((feet + Vec3::Y * EYES, velocity))
    }

    fn steps_down(&self, search: &Search) -> Option<Vec3> {
        let (on, here) = (self.mount(), self.feet());
        let ahead = way_of(self.yaw);
        let left = Vec3::new(ahead.z, 0.0, -ahead.x);
        if on.water == OnWater::Floats {
            return self.ashore(search, left);
        }
        if on.flies.is_some() {
            // It stays where it is, and they stand on its deck: see `aboard.rs`.
            let mut deck = ON_DECK.iter().map(|&by| here + ahead * by);
            return deck.find(|&feet| search.is_free(feet));
        }
        let beside = [
            left * BESIDE,
            -left * BESIDE,
            -ahead * BEFORE,
            ahead * BEFORE,
        ];
        // A board lies under the feet, and who is in the air goes on through it.
        let first = !on.has_body || !self.rides;
        let own = |first: bool| first.then_some(Vec3::ZERO);
        let mut ways = own(first).into_iter().chain(beside).chain(own(!first));
        let round = || {
            let turn = |i: u8| way_of(self.yaw + f32::from(i) * TAU / 8.0);
            let ways = || (0..8).map(turn);
            HIGHER.into_iter().find_map(|up| {
                ROUND.into_iter().find_map(|far| {
                    ways().find_map(|way| self.beside(search, way * far, up, FURTHER))
                })
            })
        };
        // On ground too steep to stand on they slide from the saddle, if that leads on.
        let slides = || (search.is_free(here) && search.leads_on(here, ahead)).then_some(here);
        ways.find_map(|by| self.beside(search, by, 0.0, DOWN))
            .or_else(round)
            .or_else(slides)
    }

    /// Their feet, if they can get off so far from the saddle, and so much higher, and stand at most so far below.
    fn beside(&self, search: &Search, by: Vec3, up: f32, down: f32) -> Option<Vec3> {
        let (touch, near) = (search.touch, search.near);
        let (here, up) = (self.feet(), Vec3::Y * up);
        // Not quite as wide as they are: what they brush against in the saddle bars nothing.
        let slim = Body::capsule(RADIUS * 0.6, TALL - RADIUS);
        let bars = |from: Vec3, way: Vec3| {
            way != Vec3::ZERO && touch.sweep(near, &slim, middle(from), way).is_some()
        };
        let feet = here + up + by;
        if bars(here, up) || bars(here + up, by) || !search.is_free(feet) {
            return None;
        }
        let Some(ground) = touch.sweep(near, &body(), middle(feet), Vec3::NEG_Y * down) else {
            // They fall or swim, as what they ride did.
            return (by == Vec3::ZERO).then_some(feet);
        };
        // Whoever rides on something that moves doesn't step off that.
        let stays = self.rides_on().is_none_or(|on| ground.on == Some(on));
        let stands = feet - Vec3::Y * (ground.part * down - SKIN * 4.0).max(0.0);
        let fits = stays && ground.normal.y > STANDS && search.leads_on(stands, by);
        fits.then_some(if self.mount().has_body { stands } else { feet })
    }

    /// Off what floats: on dry ground near it, or else in the water beside it.
    fn ashore(&self, search: &Search, left: Vec3) -> Option<Vec3> {
        let (touch, near) = (search.touch, search.near);
        let deck = self.feet();
        let high = deck.y - self.mount().hovers;
        let ball = Body::ball(RADIUS * 0.8);
        let head = deck + Vec3::Y * (TALL - RADIUS);
        let free = |feet: Vec3| {
            let to = feet + Vec3::Y * (TALL - RADIUS);
            let bars = touch.sweep(near, &Body::ball(RADIUS * 0.6), head, to - head);
            bars.is_none() && search.is_free(feet)
        };
        let land = |by: Vec3| {
            let from = (deck + by).with_y(high + QUAY + ball.radius);
            let hit = touch.sweep(near, &ball, from, Vec3::NEG_Y * (QUAY + 0.3))?;
            let feet = from.with_y(hit.point.y + SKIN * 4.0);
            let fits = hit.part > 0.0 && hit.normal.y > STANDS && free(feet);
            (fits && search.leads_on(feet, by)).then_some(feet)
        };
        let ways = |far: f32| (0..16).map(move |i| way_of(i as f32 * TAU / 16.0) * far);
        let dry =
            (2..=(STEPS_OFF / 0.75) as u32).find_map(|k| ways(k as f32 * 0.75).find_map(land));
        dry.or_else(|| {
            let sides = [left, -left].map(|side| (deck + side * SWIMS).with_y(high - FLOATS));
            sides.into_iter().find(|&feet| free(feet))
        })
    }
}

struct Search<'a> {
    touch: &'a Touch,
    near: &'a [Near],
    /// Not where the faces round them say that they are inside of something.
    open: bool,
    /// Places left from which walking on is tried.
    left: Cell<u8>,
}

impl Search<'_> {
    /// All of somebody has room there.
    fn is_free(&self, feet: Vec3) -> bool {
        self.touch.out_of(self.near, &body(), middle(feet)) == Vec3::ZERO
            && !(self.open && self.touch.inside(self.near, middle(feet)))
    }

    /// They can walk on from there, first of all the way that they got off.
    fn leads_on(&self, feet: Vec3, first: Vec3) -> bool {
        let Some(left) = self.left.get().checked_sub(1) else {
            return false;
        };
        self.left.set(left);
        let first = first.x.atan2(first.z);
        [0.0, 1.0, -1.0, 2.0, -2.0, 3.0].iter().any(|k| {
            let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
            let wish = Wish {
                way: way_of(first + k * TAU / 6.0),
                ..Default::default()
            };
            (0..(TRIES / STEP) as u32).any(|_| {
                w.go(self.touch, self.near, wish, STEP);
                (w.feet() - feet).with_y(0.0).length() > GOES
            }) && self.is_free(w.feet())
        })
    }
}
