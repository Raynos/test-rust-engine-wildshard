//! Turns a scene pack (`.wspack`) into a shard (`.wshard`), and shards into a world.

pub mod across;
pub mod astc;
pub mod back;
pub mod browsers;
pub mod bvh;
pub mod cards;
/// TRIAL: whether a rule is switched off, or a trial one on.
pub fn off(rule: &str) -> bool { static L: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new(); L.get_or_init(|| std::env::var("COOK_OFF").unwrap_or_default().split(',').map(String::from).collect()).iter().any(|r| r == rule) }
/// Unfinished, and nothing calls it: here for its own tests alone.
#[cfg(test)]
#[allow(dead_code)]
mod chart;
pub mod cluster;
pub mod compare;
pub mod cook;
pub mod dag;
pub mod evaluate;
pub mod fields;
pub mod gaps;
pub mod ground;
pub mod heads;
pub mod hull;
pub mod levels;
pub mod light;
pub mod lit;
pub mod look;
pub mod marks;
pub mod mesh;
pub mod needs;
pub mod outline;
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
pub mod thick;
pub mod size;
pub mod solid;
pub mod stand_ins;
pub mod tables;
pub mod texture;
pub mod thin;
pub mod world;
pub mod wspack;

pub use format::zone::half;

pub use cook::{Cooked, cook, cooked_by, streamable};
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
