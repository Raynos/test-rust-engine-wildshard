//! Whatever lives in a zone, by its `.wslife` file: where it is at any time, how it moves, and what it says.
//!
//! Nobody sends anything about it. Each actor goes round and round through the same legs, so the world's clock alone
//! says where they are, and every page and app has them at the same place.

pub mod plan;
pub mod talk;

pub use plan::{Does, Moment, Now, Rounds, mix, short};
