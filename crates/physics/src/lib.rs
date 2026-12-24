//! Rapier queries over streamed solid pages.
mod body;
mod pool;
mod walk;
pub use body::{Body, Hit, ray};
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
pub use horse::{CAMEL, HORSE};
pub use rider::{BOARD, FASTEST, HOVERS, Mount, Rider, Riding};
pub use scene::Moved;
mod swim;
mod climb;
mod ladder;
pub use climb::{Climbing, How};
mod walker;
mod water;
pub use walker::{Counts, EYES, TALL, Walker, Wish};
mod wind;
pub use water::Water;
pub use wind::Winds;
