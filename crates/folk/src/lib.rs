//! The people who live in a zone: what a `.wsfolk` file holds, and where everybody is at any time.
//!
//! Nobody sends anything about them. Each goes round and round through the same stops, so the world's clock alone says
//! where they are, and every page and app has them at the same place.

mod file;
mod pack;
mod round;

pub use file::{CORNER, Error, Figure, Folk, LEVELS, LOOK, Line, List, Move, Person, Stop};
pub use pack::Body;
pub use round::{Moment, Now, Rounds, mix};
