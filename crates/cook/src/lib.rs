//! Turns a scene pack (`.wspack`) into a shard (`.wshard`), and shards into a world.

pub mod bvh;
pub mod cluster;
pub mod cook;
pub mod dag;
pub mod half;
pub mod light;
pub mod look;
pub mod mesh;
pub mod pages;
pub mod prove;
pub mod records;
pub mod report;
pub mod scene;
pub mod shader;
pub mod simplify;
pub mod texture;
pub mod wspack;

pub use cook::{Cooked, cook};
pub use dag::Options;

/// The Mac is shared: use at most this many threads.
pub const THREADS: usize = 8;

pub fn limit_threads() {
    // Fails only if a pool was already made, which is fine.
    let _ = rayon::ThreadPoolBuilder::new().num_threads(THREADS).build_global();
}
