//! A body with bones that walks, runs, jumps and falls. It knows nothing of the card, the page or the
//! world: give it a `.wshero` file and how somebody moves, and it gives a matrix for each bone.
//!
//! `docs/hero-format.md` describes the file. [`Follow`] is the camera behind such a body.

mod crowd;
mod file;
mod follow;
mod hold;
mod learn;
mod play;
mod pose;
mod sit;
pub mod strict;
mod wave;

pub use crowd::{Library, MOMENTS, MOUNTS, Mix, Moment, Walker, seat_in};
pub use file::{Bone, Clip, Drive, Error, Hero, JOINTS, Joint, Level, MOST_BONES, Paint, VERTEX};
pub use follow::{Follow, LENS, Look, Shot};
pub use hold::{Climb, Grip, Holds};
pub use learn::Rest;
pub use play::{Begins, COMES, Motion, Player, Recipe, Ride, Steps, Take, Tilt};
pub use pose::{Matrix, Pose};
pub use sit::Saddle;
pub use wave::{WAVES, Wave};
