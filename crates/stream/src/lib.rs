//! Decides, every frame, which pages, texture tiles, shaders and movers are resident and
//! drawn. No browser code. After [`Brain::new`] nothing here allocates.
//!
//! The one rule everything rests on: a group of pages is **on** or off, and it may be on
//! only while every coarser group it replaces part of is on and fully slid to its own
//! shape. Each step of the work keeps that true by itself, so the work can stop at any
//! point, at any frame, and the picture still covers everything exactly once.

mod blocks;
pub mod brain;
pub mod check;
pub mod costs;
pub mod follow;
pub mod layout;
mod load;
pub mod meta;
pub mod nearest;
pub mod pool;
pub mod pos;
pub mod real;
pub mod seats;
pub mod shaders;
pub mod sim;
mod steer;
pub mod view;
pub mod wheel;
mod winners;

pub use brain::{
    Brain, Config, DrawEntry, FrameInput, NEAR_POWER, NearChange, Sabotage, Softness, Stall, Stats,
    TileChange, WHOLE_WITHIN,
};
pub use costs::Costs;
pub use meta::{ChildRef, NEAR, Record, TexRef, WorldSource, ZoneInfo};
pub use pos::WorldPos;
pub use seats::{Needs, RUNGS, Seat};
