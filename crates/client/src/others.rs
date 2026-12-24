//! Everybody else in the world, as whoever knows of them says it: a plain list, new for each frame.

use glam::Vec3;
use hero::Ride;
use net::{Name, Stance};

use crate::camera::WorldPos;
use crate::params::Choice;
use crate::steeds::Steed;

/// So many are drawn at the most.
pub const MOST: usize = 200;

/// Somebody else, at the time of this frame. Whoever isn't in the list is gone at once.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Other {
    /// The same for as long as they are there. Nobody else gets it within a minute.
    pub id: u32,
    /// Whom they want to be; who that is in this place is found out here, as for oneself. Never `Nobody`: they
    /// are left out.
    pub choice: Choice,
    /// The soles of the feet, also on a board; on a steed, the ground below its hooves. What carries them is
    /// counted in: they are where this page has that lift.
    pub at: WorldPos,
    /// Metres a second, y up, by themselves: on a lift, by what it is without the lift's own. Steps, jumps and falls follow from it, and from `on_ground`.
    pub velocity: Vec3,
    /// Where the body looks: 0 is +Z, and a quarter turn is +X. Whoever climbs looks at the wall.
    pub yaw: f32,
    /// On a board: it hovers over something.
    pub on_ground: bool,
    /// What the body does, as far as that isn't in the rest. How steeply a diver lies follows from `velocity`.
    pub stance: Stance,
    /// Seconds since they began to wave, while they do.
    pub waves: Option<f32>,
    /// What is over their head.
    pub name: Option<Name>,
    /// Whom they sit on. Then `ride` tells how that goes, and there is no board.
    pub steed: Option<&'static Steed>,
    /// On a board, or on `steed`. `face` may be straight up everywhere.
    pub ride: Option<Ride>,
    /// Nobody is there but `steed`: a ship that somebody has left.
    pub empty: bool,
    /// How much of them is there, 0 to 1: they fade when they come, when they go, and to be somewhere else at once.
    pub shows: f32,
}
