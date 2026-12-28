//! Rapier queries over streamed solid pages.
#[cfg(test)]
extern crate self as physics;
#[cfg(test)]
#[path = "../tests/made/mod.rs"]
mod made;
mod aboard;
mod boat;
mod body;
mod carry;
pub mod mover;
mod pool;
mod walk;
pub use boat::BOAT;
pub use body::{Body, Hit, ray};
pub use carry::{Carries, On, Ride, Stop};
pub use pool::{Ask, Near, Pages, ROUND, Stats, TABLES, Touch, ZONES};
#[cfg(not(target_arch = "wasm32"))]
mod crowd;
#[cfg(not(target_arch = "wasm32"))]
pub use crowd::{Crowd, One};
mod dispatch;
mod free;
mod glide;
mod horse;
mod index;
mod off;
mod open;
mod rails;
mod rider;
mod scene;
mod ship;
pub use aboard::ship_shape;
pub use horse::{BOAR, CAMEL, ELK, HORSE};
pub use off::GetsOff;
pub use rider::{BOARD, FASTEST, Flies, HOVERS, Hull, Mount, OnWater, Rider, Riding, Sails, Spar};
pub use scene::Moved;
pub use ship::{ADRIFT, CLIMBS, SHIP, ship_deck, tilt};
mod climb;
mod ladder;
mod manta;
pub use manta::MANTA;
pub use climb::{Climbing, How};
mod swim;
mod walker;
mod water;
pub use walker::{Counts, EYES, TALL, Walker, Wish};
mod tumble;
mod wind;
pub use tumble::{Lie, Loose, Pusher, Shown, Strewn, Told, Tumble};
pub use water::Water;
pub use wind::{AtHome, Door, SKY, Winds};
