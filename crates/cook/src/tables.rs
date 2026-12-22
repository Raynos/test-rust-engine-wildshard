//! Whether a zone takes more than its share of the page's tables. Those are as large as they
//! are (`PoolSizes` of crates/gpu), and a zone that finds one full isn't shown.

use crate::wspack::Result;
use format::Shard;

/// What one zone may take where ten kinds of zones are loaded at once, some of them often.
const MODELS: usize = 1_600;
const MOVERS: usize = 60;
const PARTS: usize = 9_000;
/// Of the models that can be seen from 2 km. Hundreds of zones hold these at a time.
const FAR_PARTS: usize = 1_000;
const TEXTURE_WORDS: usize = 6_500;
const FIELD_WORDS: usize = 1_200_000;
/// The error, in metres, of what is seen from about 2 km. The page's own (`STEPS`).
const FAR: f32 = 1.8;

/// What a zone takes of each table, its share, and what helps. Counted as crates/client does.
fn taken(s: &Shard) -> Result<[(&'static str, usize, usize, &'static str); 6]> {
    let count = s.tables.models.len();
    let mut far = vec![0f32; count];
    let mut parts = vec![0usize; count];
    for g in s.tables.groups.iter().filter(|g| g.model != 0) {
        let m = g.model as usize;
        parts[m] += g.page_count as usize;
        if g.error < format::NEVER {
            far[m] = far[m].max(g.error);
        }
    }
    let seen = parts.iter().zip(&far).filter(|p| *p.1 >= FAR).map(|p| p.0).sum();
    let tiles = s.root.header.tile_count as usize;
    let odd = |e: format::Error| format!("fields: {e}");
    let fields = format::field::Fields::parse(s.fields, s.materials.len() as u32, s.spaces.len() as u32).map_err(odd)?;
    let samples: usize = fields.rows.iter().map(|r| r.samples()).sum();
    Ok([
        ("models", count, MODELS, "merge small ones"),
        ("movers", s.movers.len(), MOVERS, "let things that move alike share one"),
        ("pages of its models", parts.iter().sum(), PARTS, "use copies, or fewer triangles in them"),
        ("pages of models that are seen from 2 km", seen, FAR_PARTS, "make what is placed once part of the land"),
        ("words in the table of textures", (s.textures.len() + s.texture_mips.len() + 1) * 4 + tiles, TEXTURE_WORDS, "use fewer or smaller textures"),
        ("words in the maps of its fields", samples * 2, FIELD_WORDS, "make the maps coarser or smaller"),
    ])
}

/// A line for each table that a zone takes more of than its share. Only a warning: lighter
/// zones can make up for it.
pub fn over_share(file: &[u8]) -> Result<Vec<String>> {
    let s = Shard::parse(file).map_err(|e| e.to_string())?;
    let over = taken(&s)?.into_iter().filter(|t| t.1 > t.2);
    Ok(over.map(|(what, n, share, cure)| format!("{n} {what}, where a zone's share is {share}: {cure}")).collect())
}
