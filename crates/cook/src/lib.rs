//! Turns a scene pack (`.wspack`) into a shard (`.wshard`), and shards into a world.

pub mod across;
pub mod astc;
pub mod back;
pub mod book;
pub mod browsers;
pub mod bvh;
/// Unfinished, and nothing calls it: here for its own tests alone.
#[cfg(test)]
#[allow(dead_code)]
mod chart;
pub mod clock;
pub mod cluster;
pub mod compare;
pub mod cook;
pub mod dag;
pub mod evaluate;
pub mod feet;
pub mod fields;
pub mod floor;
pub mod foliage;
pub mod panels;
pub mod gaps;
pub mod grain;
pub mod ground;
pub mod holes;
pub mod levels;
pub mod fewer;
pub mod life;
pub mod life_pack;
pub mod lite;
pub mod voice;
pub mod light;
pub mod lit;
pub mod look;
pub mod marks;
pub mod mesh;
pub mod near;
pub mod needs;
pub mod numbers;
pub mod pages;
pub mod pieces;
pub mod picture;
pub mod prove;
pub mod records;
pub mod renew;
pub mod ridges;
pub mod repack;
pub mod report;
pub mod rim;
pub mod round;
pub mod rounds;
pub mod scene;
pub mod shader;
pub mod sheen;
pub mod sheet;
pub mod simplify;
pub mod size;
pub mod solid;
pub mod stand_ins;
pub mod store;
pub mod tables;
pub mod texture;
pub mod thin;
pub mod world;
pub mod wspack;

pub use format::zone::half;

pub use cook::{Cooked, cook, cooked_by, places, streamable};
pub use dag::Options;
pub use pieces::pieces;
pub use repack::{repack, repack_alone};
pub use world::{Layout, cook_world};

/// All cores, or as many as `COOK_THREADS` says. The bytes are the same either way.
pub fn set_threads() {
    let asked = std::env::var("COOK_THREADS").ok().and_then(|v| v.parse().ok());
    if let Some(n) = asked {
        // Fails only if a pool was already made, which is fine.
        let _ = rayon::ThreadPoolBuilder::new().num_threads(n).build_global();
    }
}
