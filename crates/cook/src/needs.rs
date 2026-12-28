//! What a kind of zone takes of a seat in the page: `docs/architecture.md`, section 7. The streamer has
//! to know it before anything of the zone is loaded, so the file says it.

use crate::wspack::Result;
use format::field::{Fields, TILE};
use format::limits::LIMITS;
use format::types::group_flags;
use format::{NONE, Shard};
use rustc_hash::FxHashSet;

/// Samples of a field map that one block on the card adds: it shares its last row and column with the next.
const BLOCK: [u32; 2] = [127, 63];

/// Bytes of the page's own rows: `Facts` in crates/client.
const LOOK: usize = 12;
const JOB: usize = 12;
const LAMP: usize = 64;
const PART: usize = 32;
const FIELD_TILE: usize = 12;

pub fn blocks(w: u32, h: u32) -> u32 {
    w.saturating_sub(1).div_ceil(BLOCK[0]).max(1) * h.saturating_sub(1).div_ceil(BLOCK[1]).max(1)
}

pub fn needs(s: &Shard) -> Result<[u32; 14]> {
    let (materials, spaces) = (s.materials.len(), s.spaces.len());
    let odd = |e: format::Error| format!("fields: {e}");
    let fields = Fields::parse(s.fields, materials as u32, spaces as u32).map_err(odd)?;
    let field_tiles = |f: &format::field::FieldRow| -> usize {
        let side = |i: usize, n: u32| {
            let end = f.origin[i] + (n - 1) as f32 * f.step;
            ((end / TILE).ceil() as i32 - (f.origin[i] / TILE).floor() as i32).max(1) as usize
        };
        side(0, f.w) * side(1, f.h)
    };

    // One pipeline for each group of shaders and way of drawing, as crates/client makes them.
    let group = |shader: u32| s.shader_functions.get(shader as usize).map(|f| f.group);
    let own: FxHashSet<(u32, u32)> = s
        .materials
        .iter()
        .filter_map(|m| Some((group(m.shader)?, m.alpha as u32 | (m.double_sided as u32) << 2)))
        .collect();
    let sky = |space: &format::Space| group(s.materials.get(space.sky_material as usize)?.shader);
    let skies: FxHashSet<u32> = s.spaces.iter().filter_map(sky).collect();

    let real = stream::real::RealZone::read(s.bytes)?;
    let costs = stream::costs::Costs::of(s)?.to_words();
    let shaped = |g: &&format::Group| g.model != 0 && g.flags & group_flags::BATCH == 0;
    let parts = s.tables.groups.iter().filter(shaped).count();
    // The page draws pages: a part of a model is one of its group's pages.
    let part_shapes = s.tables.groups.iter().filter(|g| g.model != 0).map(|g| g.page_count as usize).sum::<usize>();
    let kept = spaces * size_of_val(&NONE)
        + materials * LOOK
        + (own.len() + skies.len()) * JOB
        + s.lights.len() * (LAMP + 4)
        + size_of_val(s.movers)
        + size_of_val(s.clip_keys)
        + parts * PART
        + size_of_val(fields.rows)
        + fields.rows.iter().map(field_tiles).sum::<usize>() * FIELD_TILE
        + real.field_blocks.len() * 8
        + size_of_val(&costs[..])
        + s.wgsl.len();
    Ok([
        materials,
        spaces,
        s.lights.len(),
        s.live.len(),
        4 * (s.textures.len() + s.texture_mips.len()) + s.root.header.tile_count as usize + 4,
        kept,
        fields.rows.len(),
        fields.shapes.len(),
        fields.page_count(),
        fields.rows.iter().map(|f| blocks(f.w, f.h) as usize).sum(),
        own.len(),
        skies.len(),
        s.tables.models.len(),
        part_shapes,
    ]
    .map(|n| n as u32))
}

/// What helps, in the order of `LIMITS`.
const CURES: [&str; 14] = [
    "let things share a material",
    "join rooms that have the same light",
    "join lamps that hang close together",
    "put several into one",
    "use fewer or smaller textures",
    "use fewer materials, movers and shaders, and coarser field maps",
    "let one field have several shapes, up to four",
    "let fields share their plants",
    "give plants fewer triangles",
    "make the maps coarser or smaller",
    "let materials share a shader that they give different numbers",
    "let rooms share a sky",
    "merge small ones",
    "use copies, or fewer triangles in them",
];

/// A line for each thing that a zone needs too much of. Only a warning: lighter zones can make up for it.
pub fn over(needs: &[u32; 14]) -> Vec<String> {
    let over = LIMITS.iter().zip(needs).zip(CURES).filter(|((l, n), _)| **n > l.share());
    over.map(|((l, n), cure)| format!("{n} {}, where a zone may have {}: {cure}", l.name, l.share())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn neighbouring_blocks_share_a_row() {
        assert_eq!([blocks(501, 501), blocks(251, 251), blocks(380, 380), blocks(379, 379)], [32, 8, 21, 18]);
        assert_eq!([blocks(1, 1), blocks(128, 64), blocks(129, 64), blocks(128, 65)], [1, 1, 2, 2]);
    }

    #[test]
    fn what_is_over_its_share_is_named() {
        let mut n = [0; 14];
        assert!(over(&n).is_empty());
        (n[9], n[0]) = (190, 834);
        assert!(over(&n).is_empty());
        (n[9], n[0]) = (191, 835);
        assert_eq!(over(&n).len(), 2);
        // One list says it, so nothing is warned of twice, or at two numbers.
        let models = |n| over(&std::array::from_fn(|i| if i == 12 { n } else { 0 }));
        assert!(models(3_000).is_empty());
        assert_eq!(models(7_300), ["7300 models, where a zone may have 6675: merge small ones"]);
    }
}
