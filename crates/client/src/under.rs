//! A mount under somebody, whoever they are: it comes under them, goes as they do, and is gone a moment after they
//! got off.

use std::f32::consts::{PI, TAU};

use glam::{Affine3A, Quat, Vec3};
use hero::{Hero, Library, Motion, Player, Ride, Saddle, Steps, Walker};

use touch::Mount;

use crate::camera::WorldPos;
use crate::floats::floats;
use crate::steeds::Steed;

/// Seconds in which it is there, or gone again.
const COMES: f32 = 0.35;
/// Radians that it goes up and down with the ground at most.
const CLIMBS: f32 = 0.45;
/// Radians that a boat goes up and down with the waves at most, and seconds in which it follows them.
const PITCHES: f32 = 0.16;
const NODS: f32 = 0.35;

/// Seconds in which the helm of somebody else's follows how fast they turn.
const STEERS: f32 = 0.25;

/// What it takes to be one of many.
#[derive(Clone, Copy)]
pub struct Moments<'a> {
    pub library: &'a Library,
    /// Where the seat is in each.
    pub seats: &'a [Affine3A],
}

/// How it is to be seen.
#[derive(Clone, Copy)]
pub struct Seen<'a> {
    /// As one's own is.
    pub near: bool,
    /// Also as one of many.
    pub far: Option<Moments<'a>>,
}

#[derive(Clone, Debug, Default)]
pub struct Under {
    /// As one's own body is drawn. None: it is too far off for that, or not here yet.
    pub player: Option<Player>,
    /// As one of many. The two are in the middle of the same step.
    pub walker: Option<Walker>,
    /// How much of it is there, and how it is turned with the ground.
    pub shows: f32,
    pub tilt: Quat,
    /// Radians that the waves turn a boat's bow up.
    nods: f32,
    /// Where its helm and its sail stand, as in `Motion::trim`.
    helm: f32,
    pub sail: f32,
    /// Metres that it is over the still water, with the waves.
    floats: f32,
    lifts: f32,
    /// Where it was last, for as long as it fades, and which way it looks.
    pub stands: Option<(WorldPos, f32)>,
}

impl Under {
    /// Goes on for `dt` seconds. `hero` is the mount's own body, if it is here. `rides`: how somebody rides it now,
    /// and where its hooves are. None: nobody holds it any more, and it fades where it was. Returns its saddle.
    pub fn go(
        &mut self,
        hero: Option<&Hero>,
        steed: &Steed,
        Seen { near, far }: Seen,
        rides: Option<(Ride, WorldPos)>,
        motion: Motion,
        dt: f32,
    ) -> Option<Saddle> {
        let step = dt / COMES;
        let to = self.shows + if rides.is_some() { step } else { -step };
        self.shows = to.clamp(0.0, 1.0);
        let hero = hero.filter(|_| near || far.is_some());
        let (Some(hero), true) = (hero, rides.is_some() || self.shows > 0.0) else {
            *self = Self {
                shows: self.shows,
                ..Self::default()
            };
            return None;
        };
        let (ride, ground) = rides?;
        if let Some(far) = far {
            let steps = || match &self.player {
                Some(player) => player.steps().clone(),
                None => Steps::new(hero, ride.yaw),
            };
            let walker = (self.walker).get_or_insert_with(|| Walker::new(steps()));
            let recipe = walker.go(hero, far.library, motion, dt);
            walker.steps.face(ride.yaw);
            if near {
                let steps = || walker.steps.clone();
                let player = (self.player).get_or_insert_with(|| Player::at(hero, steps()));
                player.show(hero, &recipe);
                player.face(ride.yaw);
            } else {
                self.player = None;
            }
        } else {
            let player = (self.player).get_or_insert_with(|| Player::new(hero, ride.yaw));
            player.go(hero, motion, dt);
            player.face(ride.yaw);
            self.walker = None;
        }
        // Uphill its head goes up. To the side its legs make up for the slope.
        let face = ride.face.normalize_or(Vec3::Y);
        let ahead = Vec3::new(ride.yaw.sin(), 0.0, ride.yaw.cos());
        let climb = (face.dot(ahead) / face.y.max(0.3)).atan();
        let ([leans, heels], [helm, sail]) = (steed.leans, motion.trim);
        (self.helm, self.sail) = (helm, sail);
        let lean = Quat::from_rotation_z((ride.bank * leans - sail * heels) * ride.speed);
        let to = Quat::from_rotation_x(climb.clamp(-CLIMBS, CLIMBS) - self.nods) * lean;
        self.tilt = self.tilt.slerp(to, 1.0 - (-dt / 0.1).exp());
        self.stands = Some((ground, ride.yaw));
        match (&self.player, &self.walker) {
            (Some(player), _) => player.saddle(hero, self.tilt, ride.speed),
            (_, Some(walker)) => walker.saddle(far?.seats, self.tilt, ride.yaw, ride.speed),
            _ => None,
        }
    }

    /// How the helm and the sail of somebody else's boat stand, which nobody tells: that follows from how it turns
    /// and from the wind.
    pub fn trim(&self, on: &Mount, yaw: f32, dt: f32) -> [f32; 2] {
        let Some(sails) = on.sails else {
            return [0.0; 2];
        };
        let Some((_, was)) = self.stands else {
            // It didn't start to sail just now, only to be seen.
            return [0.0, sails.over(0.0, yaw, 1.0)];
        };
        let turned = (yaw - was + PI).rem_euclid(TAU) - PI;
        let most = on.turns[0].max(on.turns[1]);
        let to = (turned / dt.max(1e-3) / most).clamp(-1.0, 1.0);
        let helm = self.helm + (to - self.helm) * (1.0 - (-dt / STEERS).exp());
        [helm, sails.over(self.sail, yaw, dt)]
    }

    /// Where somebody else's boat stands with the waves. `at`: on the still water; `water`: how high the drawn one
    /// is there, in metres of the cell, if the card has said so.
    pub fn on_waves(&mut self, at: WorldPos, water: Option<f32>, dt: f32) -> WorldPos {
        let was = self.floats;
        self.floats = floats(was, water.map(|high| high - at.pos.y), dt);
        self.lifts = (self.floats - was) / dt.max(1e-3);
        at.moved(Vec3::Y * self.floats)
    }
    /// And its bow, once it is there.
    pub fn nod(&mut self, velocity: Vec3, dt: f32) {
        if let Some((at, _)) = self.stands {
            self.goes_with_waves(at, self.lifts, velocity, dt);
        }
    }

    /// Up and down with the water as it is drawn, which goes up by `climbs` metres a second under it: the bow
    /// goes up a wave first.
    pub fn goes_with_waves(&mut self, at: WorldPos, climbs: f32, velocity: Vec3, dt: f32) {
        if let Some((stands, _)) = &mut self.stands {
            *stands = at;
        }
        let to = (climbs / (velocity.length() + 3.0)).atan();
        self.nods += (to.clamp(-PITCHES, PITCHES) - self.nods) * (1.0 - (-dt / NODS).exp());
    }

    /// Nobody sees anything of it.
    pub fn is_gone(&self) -> bool {
        self.player.is_none() && self.walker.is_none()
    }
    /// How much of whoever sits on it is over it, and not over the ground.
    pub fn carries(&self) -> f32 {
        if self.is_gone() { 0.0 } else { self.shows }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use touch::{BOAT, HORSE};

    const DT: f32 = 1.0 / 60.0;

    fn there(yaw: f32) -> Under {
        Under {
            stands: Some((WorldPos::new([0, 0], Vec3::ZERO), yaw)),
            ..Under::default()
        }
    }

    #[test]
    fn a_boat_that_comes_into_sight_has_its_sail_out_already() {
        // The wind blows to +X and +Z.
        for (yaw, side) in [(0.0, 1.0), (PI, -1.0)] {
            assert_eq!(Under::default().trim(&BOAT, yaw, DT), [0.0, side]);
        }
        // And in one that is there it goes over slowly.
        let mut boat = there(0.0);
        boat.sail = -1.0;
        let [_, sail] = boat.trim(&BOAT, 0.0, DT);
        assert!((-1.0..-0.9).contains(&sail), "{sail}");
        assert_eq!(there(0.0).trim(&HORSE, 1.0, DT), [0.0; 2]);
    }

    #[test]
    fn the_helm_goes_over_at_any_speed_and_past_the_half_turn() {
        for (from, way) in [(0.0, 1.0), (PI - 0.1, 1.0), (0.1 - PI, -1.0)] {
            let (mut boat, mut yaw) = (there(from), from);
            for _ in 0..90 {
                yaw += way * BOAT.turns[1] * DT;
                yaw = (yaw + PI).rem_euclid(TAU) - PI;
                [boat.helm, boat.sail] = boat.trim(&BOAT, yaw, DT);
                boat.stands = boat.stands.map(|(at, _)| (at, yaw));
            }
            assert!((boat.helm - way).abs() < 0.02, "{}", boat.helm);
        }
    }

    #[test]
    fn it_goes_up_and_down_with_the_waves() {
        let still = WorldPos::new([0, 0], Vec3::new(0.0, 2.0, 0.0));
        let mut boat = there(0.0);
        let (mut high, mut low, mut bow) = (0.0f32, 0.0f32, 0.0f32);
        for i in 0..600 {
            let wave = 0.6 * (i as f32 * DT * TAU / 5.0).sin();
            let at = boat.on_waves(still, Some(2.0 + wave), DT);
            boat.nod(Vec3::ZERO, DT);
            (high, low) = (high.max(at.pos.y), low.min(at.pos.y - 2.0));
            bow = bow.max(boat.nods.abs());
        }
        assert!(high > 2.5 && low < -0.5, "{high} {low}");
        assert!((0.05..=PITCHES).contains(&bow), "{bow}");
        // Nobody says any more how high the water is.
        for _ in 0..120 {
            boat.on_waves(still, None, DT);
        }
        assert!(boat.floats.abs() < 0.01);
    }
}
