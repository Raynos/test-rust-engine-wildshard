//! A body with bones that walks, runs, jumps and falls. It knows nothing of the card, the page or the
//! world: give it a `.wshero` file and how somebody moves, and it gives a matrix for each bone.
//!
//! `docs/hero-format.md` describes the file.

mod file;
mod play;
mod pose;

pub use file::{Bone, Clip, Drive, Error, Hero, JOINTS, Joint, Level, MOST_BONES, Paint, VERTEX};
pub use play::{Motion, Player};
pub use pose::{Matrix, Pose};
