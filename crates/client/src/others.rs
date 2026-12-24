//! Everybody else in the world, as whoever knows of them says it: a plain list, new for each frame.

use glam::Vec3;
use hero::Ride;

use crate::camera::WorldPos;
use crate::params::Choice;

/// So many are drawn at the most.
pub const MOST: usize = 200;

/// What nobody can see from how fast somebody goes. None of it is on a board.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Moves {
    /// Stands, walks, jumps or falls.
    #[default]
    Plain,
    /// Is in the second jump in the air.
    Again,
    Glides,
    /// Pulls up over an edge. Then `yaw` is which way the wall is from them.
    Climbs,
}

/// Somebody else, at the time of this frame. Whoever isn't in the list is gone at once.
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
    pub moves: Moves,
    /// On a board. `face` may be straight up everywhere.
    pub ride: Option<Ride>,
    /// How much of them is there, 0 to 1: they fade when they come, when they go, and to be somewhere else at once.
    pub shows: f32,
}
