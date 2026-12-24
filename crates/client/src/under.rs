//! A mount under somebody, whoever they are: it comes under them, goes as they do, and is gone a moment after they
//! got off.

use glam::{Quat, Vec3};
use hero::{Hero, Motion, Player, Ride, Saddle};

use crate::camera::WorldPos;
use crate::steeds::Steed;

/// Seconds in which it is there, or gone again.
const COMES: f32 = 0.35;
/// Radians that it goes up and down with the ground at most.
const CLIMBS: f32 = 0.45;
/// Radians that a boat goes up and down with the waves at most, and seconds in which it follows them.
const PITCHES: f32 = 0.16;
const NODS: f32 = 0.35;

#[derive(Clone, Debug, Default)]
pub struct Under {
    pub player: Option<Player>,
    /// How much of it is there, and how it is turned with the ground.
    pub shows: f32,
    pub tilt: Quat,
    /// Radians that the waves turn a boat's bow up.
    nods: f32,
    /// Where its sail stands, as in `Motion::trim`.
    pub sail: f32,
    /// Where it was last, for as long as it fades, and which way it looks.
    pub stands: Option<(WorldPos, f32)>,
}

impl Under {
    /// Goes on for `dt` seconds. `hero` is the mount's own body, if it is here. `rides`: how somebody rides it now, and
    /// where its hooves are. None: nobody holds it any more, and it fades where it was. Returns its saddle.
    pub fn go(
        &mut self,
        hero: Option<&Hero>,
        steed: &Steed,
        rides: Option<(Ride, WorldPos)>,
        motion: Motion,
        dt: f32,
    ) -> Option<Saddle> {
        let step = dt / COMES;
        let to = self.shows + if rides.is_some() { step } else { -step };
        self.shows = to.clamp(0.0, 1.0);
        let (Some(hero), true) = (hero, rides.is_some() || self.shows > 0.0) else {
            *self = Self {
                shows: self.shows,
                ..Self::default()
            };
            return None;
        };
        let (ride, ground) = rides?;
        let player = (self.player).get_or_insert_with(|| Player::new(hero, ride.yaw));
        player.go(hero, motion, dt);
        player.face(ride.yaw);
        // Uphill its head goes up. To the side its legs make up for the slope.
        let face = ride.face.normalize_or(Vec3::Y);
        let ahead = Vec3::new(ride.yaw.sin(), 0.0, ride.yaw.cos());
        let climb = (face.dot(ahead) / face.y.max(0.3)).atan();
        let ([leans, heels], [_, sail]) = (steed.leans, motion.trim);
        self.sail = sail;
        let lean = Quat::from_rotation_z((ride.bank * leans - sail * heels) * ride.speed);
        let to = Quat::from_rotation_x(climb.clamp(-CLIMBS, CLIMBS) - self.nods) * lean;
        self.tilt = self.tilt.slerp(to, 1.0 - (-dt / 0.1).exp());
        self.stands = Some((ground, ride.yaw));
        player.saddle(hero, self.tilt, ride.speed)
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
        self.player.is_none()
    }
}
