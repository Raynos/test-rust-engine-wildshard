//! The `.wshard` and `.wsworld` files: types, reader, checks and writer.
//! The byte layout is written down in `docs/format.md`.
//!
//! No browser code. Nothing here panics on bad input, and nothing allocates except the
//! writer and the functions whose docs say so.

#[cfg(not(target_endian = "little"))]
compile_error!("the shard format is little-endian only");

pub mod batch;
pub mod check;
pub mod codec;
pub mod coder;
pub mod far;
pub mod field;
pub mod group;
pub mod leaves;
pub mod life;
pub mod voice;
pub mod limits;
pub mod lod;
pub mod places;
pub mod point;
pub mod read;
pub mod solid;
pub mod tight;
pub mod types;
pub mod world;
pub mod write;
pub mod worldfile;
pub mod zone;

pub use check::{PageLimits, check_page};
pub use point::Point;
pub use read::{Error, Page, Root, Shard, Tables};
pub use types::*;

/// Bytes in a decoded page, and in a texture tile.
pub const PAGE_SIZE: usize = 16_384;
/// "No page", "no group" and so on.
pub const NONE: u32 = u32::MAX;
/// Material number of clusters that use the engine's shared baked look.
pub const BAKED: u16 = u16::MAX;
pub const MAX_CLUSTER_POINTS: usize = 64;
pub const MAX_CLUSTER_TRIANGLES: usize = 96;
/// Most pages in one segment.
pub const SEGMENT_PAGES: usize = 16;
/// Groups at this tier and above are in table part 0, the part far cells need.
pub const FAR_TIER: u8 = 5;
/// Error of a group that nothing coarser replaces.
pub const NEVER: f32 = f32::MAX;

pub fn hash16(bytes: &[u8]) -> [u8; 16] {
    let mut out = [0; 16];
    out.copy_from_slice(&blake3::hash(bytes).as_bytes()[..16]);
    out
}

/// The short name hash used for debug names in records.
pub fn name_hash(name: &str) -> u32 {
    let h = blake3::hash(name.as_bytes());
    let b = h.as_bytes();
    u32::from_le_bytes([b[0], b[1], b[2], b[3]])
}
