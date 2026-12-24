//! Rapier queries over streamed solid pages.
mod boat;
mod body;
mod carry;
pub mod mover;
mod pool;
mod walk;
pub use boat::BOAT;
pub use body::{Body, Hit, ray};
pub use carry::{Carries, On, Ride};
pub use pool::{Ask, Near, Pages, Stats, TABLES, Touch, ZONES};
#[cfg(not(target_arch = "wasm32"))]
mod crowd;
#[cfg(not(target_arch = "wasm32"))]
pub use crowd::{Crowd, One};
mod dispatch;
mod glide;
mod horse;
mod index;
mod rider;
mod scene;
mod ship;
pub use horse::{BOAR, CAMEL, HORSE};
pub use rider::{BOARD, FASTEST, Flies, HOVERS, Hull, Mount, OnWater, Rider, Riding, Sails};
pub use scene::Moved;
pub use ship::SHIP;
mod climb;
pub use climb::Climbing;
mod swim;
mod walker;
mod water;
pub use walker::{Counts, EYES, TALL, Walker, Wish};
mod tumble;
mod wind;
pub use tumble::{Loose, Pusher, Shown, Tumble};
pub use water::Water;
pub use wind::Winds;
