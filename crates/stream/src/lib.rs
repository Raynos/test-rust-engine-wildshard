//! Decides, every frame, which pages, texture tiles, shaders and movers are resident and
//! drawn. No browser code. After [`Brain::new`] nothing here allocates.
//!
//! The one rule everything rests on: a group of pages is **on** or off, and it may be on
//! only while every coarser group it replaces part of is on and fully slid to its own
//! shape. Each step of the work keeps that true by itself, so the work can stop at any
//! point, at any frame, and the picture still covers everything exactly once.

mod arrive;
pub mod brain;
mod blocks;
pub mod check;
pub mod layout;
pub mod costs;
pub mod follow;
pub mod fulls;
mod gaps;
mod share;
mod hangs;
mod carries;
mod here;
mod left;
mod load;
pub mod nearest;
pub mod pieces;
pub mod meta;
pub mod pool;
pub mod pos;
pub mod real;
pub mod runs;
pub mod seats;
mod winners;
pub mod shaders;
pub mod mist;
pub mod sim;
pub mod skyline;
mod steer;
pub mod view;
pub mod wheel;

pub use arrive::Rested;
pub use brain::{Brain, Config, DrawEntry, FrameInput, Sabotage, Stall, Stats, TileChange, NearChange, NEAR_LACKS, Softness, NEAR_POWER, WHOLE_WITHIN};
pub use costs::Costs;
pub use gaps::Fill;
pub use left::Left;
pub use load::STREET_M;
pub use meta::{ChildRef, NEAR, Record, TexRef, WorldSource, ZoneInfo};
pub use pos::WorldPos;
pub use seats::{Needs, RUNGS, Seat};
pub use winners::SHOWED;
