//! Where somebody gets off what they ride: where all of them fits, on their own side of any wall, and from where they
//! can walk on. Where there is no such place they stay up.

use crate::body::Body;
use crate::pool::{Near, Touch};
use crate::rider::{OnWater, RADIUS, Rider, SKIN, STANDS, body, middle, way_of};
use crate::swim::FLOATS;
use crate::walker::{EYES, STEP, TALL, Walker, Wish};
use glam::Vec3;
use std::f32::consts::TAU;
use std::task::Poll;

/// Metres from the saddle to who stands beside it, and before or behind it.
const BESIDE: f32 = 0.9;
const BEFORE: f32 = 1.3;
/// So far below the feet of who rides the ground is at most.
const DOWN: f32 = 1.5;
/// Whoever gets so many metres on, in so many seconds, can walk on.
const GOES: f32 = 0.7;
const TRIES: f32 = 0.5;
/// Ways round a boat, and rings of them, so many metres apart, from the second on.
const WAYS: u16 = 16;
const RING: f32 = 0.75;
/// Who gets off a boat steps to dry ground this near, and so high over the water at most.
const STEPS_OFF: f32 = 6.0;
const QUAY: f32 = 2.2;
/// Metres from her middle to who swims beside her.
const SWIMS: f32 = 1.7;
/// Under water somebody may also get off lower than they sat, and further away: so many metres down, and round her.
const LOWER: [f32; 4] = [-1.0, 0.0, -1.8, 1.0];
const ROUND: [f32; 3] = [0.0, 1.5, 3.0];
/// Metres along the deck of a ship from its helm.
const ON_DECK: [f32; 3] = [0.0, -0.8, 0.8];

/// Somebody who rides looks for a place to get off, a little at a time: what is hard to find takes far longer than a
/// picture. All places are seen from where the search began.
#[derive(Clone, Copy, Debug)]
pub struct GetsOff {
    from: Rider,
    /// The place that comes next.
    next: u16,
    trial: Option<Trial>,
}

/// Whether somebody can walk on from a place, first of all the way that they got off.
#[derive(Clone, Copy, Debug)]
struct Trial {
    /// Where they get off, and where they stand then.
    place: Vec3,
    stands: Vec3,
    first: f32,
    /// The way that is tried now, who goes there, and their steps.
    way: u8,
    walker: Walker,
    steps: u8,
}

enum Spot {
    Bad,
    Good(Vec3),
    /// Good if they can walk on from there: where they get off and where they stand, and the first way to try.
    Tries(Vec3, Vec3, Vec3),
    /// There are no more.
    End,
}

impl Rider {
    /// Where the eyes are of somebody who gets off, and how fast they go then. None: there is no room, so they
    /// stay up. All at once: see `GetsOff`.
    pub fn gets_off(&self, touch: &Touch, near: &[Near]) -> Option<(Vec3, Vec3)> {
        let mut search = GetsOff::of(self);
        loop {
            if let Poll::Ready(found) = search.go(touch, near) {
                return found;
            }
        }
    }
}

impl GetsOff {
    pub fn of(rider: &Rider) -> Self {
        Self {
            from: *rider,
            next: 0,
            trial: None,
        }
    }
    /// The feet of who rides, where the search began.
    pub fn from(&self) -> Vec3 {
        self.from.feet()
    }

    /// One place more, or one step on from one. Ready: as `Rider::gets_off`.
    pub fn go(&mut self, touch: &Touch, near: &[Near]) -> Poll<Option<(Vec3, Vec3)>> {
        let good = if self.trial.is_some() {
            self.walks_on(touch, near)
        } else {
            let spot = match self.from.mount() {
                on if on.water == OnWater::Floats => self.ashore(touch, near),
                on if on.has_deck() => self.on_deck(touch, near),
                _ => self.on_land(touch, near),
            };
            self.next += 1;
            match spot {
                Spot::Good(feet) => Some(feet),
                Spot::Tries(place, stands, first) => {
                    self.trial = Some(Trial {
                        place,
                        stands,
                        first: first.x.atan2(first.z),
                        way: 0,
                        walker: Walker::new(stands + Vec3::Y * EYES, Vec3::ZERO),
                        steps: 0,
                    });
                    None
                }
                Spot::Bad => None,
                Spot::End => return Poll::Ready(None),
            }
        };
        let Some(feet) = good else {
            return Poll::Pending;
        };
        let floats = self.from.mount().water == OnWater::Floats;
        let velocity = if floats {
            Vec3::ZERO
        } else {
            self.from.velocity()
        };
        Poll::Ready(Some((feet + Vec3::Y * EYES, velocity)))
    }

    /// All of somebody has room there.
    fn is_free(&self, touch: &Touch, near: &[Near], feet: Vec3) -> bool {
        touch.out_of(near, &body(), middle(feet)) == Vec3::ZERO && !touch.inside(near, middle(feet))
    }

    /// The place, once somebody has got on from there.
    fn walks_on(&mut self, touch: &Touch, near: &[Near]) -> Option<Vec3> {
        let mut t = self.trial.take()?;
        let k = [0.0, 1.0, -1.0, 2.0, -2.0, 3.0][usize::from(t.way)];
        let wish = Wish {
            way: way_of(t.first + k * TAU / 6.0),
            ..Default::default()
        };
        t.walker.go(touch, near, wish, STEP);
        t.steps += 1;
        let goes = (t.walker.feet() - t.stands).with_y(0.0).length() > GOES;
        if goes && self.is_free(touch, near, t.walker.feet()) {
            return Some(t.place);
        }
        if goes || f32::from(t.steps) >= (TRIES / STEP).floor() {
            if t.way == 5 {
                return None;
            }
            (t.way, t.steps) = (t.way + 1, 0);
            t.walker = Walker::new(t.stands + Vec3::Y * EYES, Vec3::ZERO);
        }
        self.trial = Some(t);
        None
    }

    fn on_deck(&self, touch: &Touch, near: &[Near]) -> Spot {
        // It stays where it is, and they stand on its deck: see `aboard.rs`.
        let Some(by) = ON_DECK.get(usize::from(self.next)) else {
            return Spot::End;
        };
        let feet = self.from() + way_of(self.from.yaw) * *by;
        match self.is_free(touch, near, feet) {
            true => Spot::Good(feet),
            false => Spot::Bad,
        }
    }

    fn on_land(&self, touch: &Touch, near: &[Near]) -> Spot {
        let r = &self.from;
        let ahead = way_of(r.yaw);
        let left = Vec3::new(ahead.z, 0.0, -ahead.x);
        let mut usual = [
            left * BESIDE,
            -left * BESIDE,
            -ahead * BEFORE,
            ahead * BEFORE,
            Vec3::ZERO,
        ];
        // A board lies under the feet, and who is in the air goes on through it.
        if !r.mount().has_body || !r.rides {
            usual.rotate_right(1);
        }
        match usual.get(usize::from(self.next)) {
            Some(by) => self.beside(touch, near, *by),
            None if r.mount().water == OnWater::Under => {
                self.swimming(touch, near, usize::from(self.next) - usual.len())
            }
            None => Spot::End,
        }
    }

    /// Where nobody has room beside the saddle, as under a ledge, they slip off to where they can swim.
    fn swimming(&self, touch: &Touch, near: &[Near], i: usize) -> Spot {
        let Some(round) = ROUND.get(i / (LOWER.len() * 8)) else {
            return Spot::End;
        };
        // From behind her, where she came from, round to before her.
        let turn = [4.0, 3.0, 5.0, 2.0, 6.0, 1.0, 7.0, 0.0][i / LOWER.len() % 8] * TAU / 8.0;
        let by = way_of(self.from.yaw + turn) * *round + Vec3::Y * LOWER[i % LOWER.len()];
        let (here, feet) = (self.from() + Vec3::Y * RADIUS, self.from() + by);
        let goes = touch.sweep(near, &Body::ball(RADIUS * 0.6), here, middle(feet) - here);
        let wet = touch.under_water(near, feet).is_some();
        match goes.is_none() && wet && self.is_free(touch, near, feet) {
            true => Spot::Good(feet),
            false => Spot::Bad,
        }
    }

    /// Their feet, if they can get off so far from the saddle.
    fn beside(&self, touch: &Touch, near: &[Near], by: Vec3) -> Spot {
        let here = self.from();
        // Not quite as wide as they are: what they brush against in the saddle bars nothing.
        let slim = Body::capsule(RADIUS * 0.6, TALL - RADIUS);
        let barred = by != Vec3::ZERO && touch.sweep(near, &slim, middle(here), by).is_some();
        let feet = here + by;
        if barred || !self.is_free(touch, near, feet) {
            return Spot::Bad;
        }
        let Some(ground) = touch.sweep(near, &body(), middle(feet), Vec3::NEG_Y * DOWN) else {
            // They fall or swim, as what they ride did.
            return match by == Vec3::ZERO {
                true => Spot::Good(feet),
                false => Spot::Bad,
            };
        };
        // Whoever rides on something that moves doesn't step off that.
        let stays = self.from.rides_on().is_none_or(|on| ground.on == Some(on));
        if !stays || ground.normal.y <= STANDS {
            return Spot::Bad;
        }
        let stands = feet - Vec3::Y * (ground.part * DOWN - SKIN * 4.0).max(0.0);
        let has_body = self.from.mount().has_body;
        Spot::Tries(if has_body { stands } else { feet }, stands, by)
    }

    /// Off what floats: on dry ground near it, or else in the water beside it.
    fn ashore(&self, touch: &Touch, near: &[Near]) -> Spot {
        let deck = self.from();
        let high = deck.y - self.from.mount().hovers;
        let ball = Body::ball(RADIUS * 0.8);
        let head = deck + Vec3::Y * (TALL - RADIUS);
        let free = |feet: Vec3| {
            let to = feet + Vec3::Y * (TALL - RADIUS);
            let bars = touch.sweep(near, &Body::ball(RADIUS * 0.6), head, to - head);
            bars.is_none() && self.is_free(touch, near, feet)
        };
        let (ring, way) = (self.next / WAYS + 2, self.next % WAYS);
        let rings = (STEPS_OFF / RING) as u16;
        if ring <= rings {
            let by = way_of(f32::from(way) * TAU / f32::from(WAYS)) * f32::from(ring) * RING;
            let from = (deck + by).with_y(high + QUAY + ball.radius);
            let hit = touch.sweep(near, &ball, from, Vec3::NEG_Y * (QUAY + 0.3));
            let dry = hit.filter(|h| h.part > 0.0 && h.normal.y > STANDS);
            let feet = dry.map(|h| from.with_y(h.point.y + SKIN * 4.0));
            return match feet.filter(|&feet| free(feet)) {
                Some(feet) => Spot::Tries(feet, feet, by),
                None => Spot::Bad,
            };
        }
        let ahead = way_of(self.from.yaw);
        let left = Vec3::new(ahead.z, 0.0, -ahead.x);
        let side = match self.next - (rings - 1) * WAYS {
            0 => left,
            1 => -left,
            _ => return Spot::End,
        };
        let feet = (deck + side * SWIMS).with_y(high - FLOATS);
        match free(feet) {
            true => Spot::Good(feet),
            false => Spot::Bad,
        }
    }
}
