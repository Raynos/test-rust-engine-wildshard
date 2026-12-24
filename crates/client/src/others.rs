//! Everybody else in the world, as whoever knows of them says it: a plain list, new for each frame.

use glam::Vec3;
use hero::Ride;

use crate::camera::WorldPos;
use crate::params::Choice;

/// So many are drawn at the most.
pub const MOST: usize = 200;

/// Somebody else, at the time of this frame. Whoever isn't in the list is gone at once: they have faded before.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Other {
    /// The same for as long as they are there. Nobody else gets it within a minute.
    pub id: u32,
    /// Whom they want to be; who that is in this place is found out here, as for oneself. Never `Nobody`: they
    /// are left out.
    pub choice: Choice,
    /// The soles of the feet, also on a board.
    pub at: WorldPos,
    /// Metres a second, y up. Steps, jumps and falls follow from it, and from `on_ground`.
    pub velocity: Vec3,
    /// Where the body looks: 0 is +Z, and a quarter turn is +X.
    pub yaw: f32,
    /// On a board: it hovers over something.
    pub on_ground: bool,
    /// On a board. `face` may be straight up everywhere.
    pub ride: Option<Ride>,
    /// 0 to 1: how much of them is to be seen. They come and go in a moment, and fade out and in again when they
    /// are suddenly somewhere else.
    pub shows: f32,
}
