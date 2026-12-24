//! What a kind of zone takes of every table that has a budget. The numbers are those of "One seat for
//! each kind of zone" in `docs/architecture.md`; the streamer adds them up and says who sits.

use format::field::FieldRow;
use stream::seats::{FILE, MODELS, Needs, PLANTS, RUNGS, SHADERS, TABLES, most_of};

use crate::maps;
use crate::zone::{Facts, SKY};

const PAGE_WORDS: usize = gpu::rows::PAGE_BYTES as usize / 4;

/// Kinds that may sit on each rung. On the last two the budgets say how many really do.
pub const SEATS: [u32; RUNGS] = [640, 24, 16, 96, 24];

/// On `FILE`.
pub const SPACES: usize = 0;
/// On `TABLES`.
pub const MATERIALS: usize = 0;
pub const LAMPS: usize = 1;
pub const LIVE: usize = 2;
pub const TEX_WORDS: usize = 3;
pub const KEPT: usize = 4;
/// On `PLANTS`.
pub const FIELDS: usize = 0;
pub const PLANT_SHAPES: usize = 1;
pub const PLANT_PAGES: usize = 2;
pub const MAP_BLOCKS: usize = 3;
pub const SKIES: usize = 4;
/// On `MODELS`.
pub const MODEL_ROWS: usize = 0;
pub const PART_SHAPES: usize = 1;

pub const BUDGETS: Needs = [
    [4_096, 0, 0, 0, 0, 0, 0, 0],
    [8_192, 8_192, 680, 131_072, 32 << 20, 0, 0, 0],
    [128, 2_048, 128, 767, 12, 0, 0, 0],
    [65_536, 98_304, 0, 0, 0, 0, 0, 0],
    [80, 0, 0, 0, 0, 0, 0, 0],
];

/// `code`: bytes of the zone's own shaders.
pub fn of(f: &Facts, code: usize) -> Needs {
    let n = |len: usize| len as u32;
    let mut needs = Needs::default();
    needs[FILE][SPACES] = n(f.spaces.len());
    let t = &mut needs[TABLES];
    t[MATERIALS] = n(f.materials.len());
    t[LAMPS] = n(f.lamps.len());
    t[LIVE] = n(f.live.len());
    // In fours, as textures are counted in rows of four words.
    t[TEX_WORDS] = n((f.textures.len() + f.mips.len()) * 4) + f.head.tiles.next_multiple_of(4);
    t[KEPT] = n(kept(f) + code);
    let p = &mut needs[PLANTS];
    p[FIELDS] = n(f.fields.len());
    p[PLANT_SHAPES] = n(f.plant_shapes.len());
    p[PLANT_PAGES] = n(f.plant_pages.len() / PAGE_WORDS);
    p[MAP_BLOCKS] = f.fields.iter().map(blocks).sum();
    p[SKIES] = n(f.jobs.iter().filter(|j| j.kind == SKY).count());
    needs[MODELS][MODEL_ROWS] = n(f.models.len());
    needs[MODELS][PART_SHAPES] = n(f.parts.len());
    needs[SHADERS][0] = n(f.jobs.iter().filter(|j| j.kind != SKY).count());
    needs
}

fn blocks(f: &FieldRow) -> u32 {
    maps::blocks([f.w, f.h])
}

/// Bytes that stay in main memory while a kind sits: what a frame looks at, and what goes to the card
/// again when a zone gets room for its models.
fn kept(f: &Facts) -> usize {
    size_of_val(&f.head)
        + size_of_val(&f.spaces[..])
        + size_of_val(&f.grades[..])
        + size_of_val(&f.skies[..])
        + size_of_val(&f.looks[..])
        + size_of_val(&f.jobs[..])
        + size_of_val(&f.lamps[..])
        + size_of_val(&f.lamp_movers[..])
        + size_of_val(&f.movers[..])
        + size_of_val(&f.mounts[..])
        + size_of_val(&f.keys[..])
        + size_of_val(&f.parts[..])
        + size_of_val(&f.fields[..])
        + size_of_val(&f.field_tiles[..])
        + size_of_val(&f.field_blocks[..])
        + size_of_val(&f.costs[..])
        + size_of_val(&f.stands[..])
}

/// Which budgets all kinds of a world together would break. Where they don't, everybody sits wherever one is, and
/// nothing is ever missing, however much one of them takes.
pub fn tight(all: &[Needs]) -> [[bool; 8]; RUNGS] {
    std::array::from_fn(|rung| {
        std::array::from_fn(|k| {
            let sum: u64 = all.iter().map(|needs| u64::from(needs[rung][k])).sum();
            let budget = BUDGETS[rung][k];
            budget > 0 && sum > u64::from(most_of(budget))
        })
    })
}

/// Which budget a zone takes too much of, in plain words: over a ninth, so that 3 x 3 zones always sit,
/// or over a quarter where four at a corner are enough. Only of those that are `tight`.
pub fn too_much(needs: &Needs, tight: &[[bool; 8]; RUNGS]) -> Vec<String> {
    let mut out = Vec::new();
    for (rung, (needs, budgets)) in needs.iter().zip(&BUDGETS).enumerate() {
        let part = if matches!(rung, PLANTS | SHADERS) {
            4
        } else {
            9
        };
        for (what, (&need, &budget)) in needs.iter().zip(budgets).enumerate() {
            if tight[rung][what] && need > budget / part {
                out.push(format!(
                    "{need} {}, and a zone may have {}",
                    NAMES[rung][what],
                    budget / part
                ));
            }
        }
    }
    out
}

const NAMES: [[&str; 8]; RUNGS] = [
    ["spaces", "", "", "", "", "", "", ""],
    [
        "materials",
        "lamps",
        "live values",
        "words about textures",
        "bytes of facts",
        "",
        "",
        "",
    ],
    [
        "fields of plants",
        "shapes of plants",
        "pages of plants",
        "blocks of field maps",
        "skies",
        "",
        "",
        "",
    ],
    ["models", "parts of models", "", "", "", "", "", ""],
    ["shaders", "", "", "", "", "", "", ""],
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_zone_as_heavy_as_nalati_is_named_for_its_maps_only_where_there_is_no_room() {
        let map = FieldRow {
            w: 501,
            h: 501,
            ..Default::default()
        };
        let mut f = Facts {
            fields: vec![map; 8],
            ..Default::default()
        };
        f.materials.resize(136, bytemuck::Zeroable::zeroed());
        f.lamps.resize(550, bytemuck::Zeroable::zeroed());
        let needs = of(&f, 500_000);
        assert_eq!(needs[PLANTS][MAP_BLOCKS], 256);
        // 704 blocks can be taken: two of them fit, wherever they stand, and three don't.
        assert!(too_much(&needs, &tight(&[needs; 2])).is_empty());
        let tight = tight(&[needs; 3]);
        assert_eq!(
            too_much(&needs, &tight),
            ["256 blocks of field maps, and a zone may have 191"]
        );
        f.fields.truncate(5);
        assert!(too_much(&of(&f, 500_000), &tight).is_empty());
    }
}
