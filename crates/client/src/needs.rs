//! What a kind of zone takes of every table that has a budget. The numbers are those of "One seat for
//! each kind of zone" in `docs/architecture.md`; the streamer adds them up and says who sits.

use format::field::FieldRow;
use stream::seats::{FILE, MODELS, Needs, PLANTS, RUNGS, SHADERS, TABLES};

use crate::maps;
use crate::zone::{Facts, Job, SKY};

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
pub const SKIES: usize = 5;
/// On `PLANTS`.
pub const FIELDS: usize = 0;
pub const PLANT_SHAPES: usize = 1;
pub const PLANT_PAGES: usize = 2;
pub const MAP_BLOCKS: usize = 3;
/// On `MODELS`.
pub const MODEL_ROWS: usize = 0;
pub const PART_SHAPES: usize = 1;

/// Bytes of the engine's own text in a job's shader, at most. `KEPT` has only the zone's part, so its budget is less by this
/// for every job that may sit.
pub const ENGINE_TEXT: u32 = 64 << 10;
const JOBS: u32 = 80 + 24;

pub const BUDGETS: Needs = [
    [4_096, 0, 0, 0, 0, 0, 0, 0],
    [8_192, 8_192, 680, 131_072, (32 << 20) - JOBS * ENGINE_TEXT, 24, 0, 0],
    [128, 2_048, 128, 767, 0, 0, 0, 0],
    [65_536, 98_304, 0, 0, 0, 0, 0, 0],
    [80, 0, 0, 0, 0, 0, 0, 0],
];

pub fn of(f: &Facts) -> Needs {
    let n = |len: usize| len as u32;
    let mut needs = Needs::default();
    needs[FILE][SPACES] = n(f.spaces.len());
    let t = &mut needs[TABLES];
    t[MATERIALS] = n(f.materials.len());
    t[LAMPS] = n(f.lamps.len());
    t[LIVE] = n(f.live.len());
    // In fours, as textures are counted in rows of four words.
    t[TEX_WORDS] = n((f.textures.len() + f.mips.len()) * 4) + f.head.tiles.next_multiple_of(4);
    t[KEPT] = n(kept(f) + f.head.text as usize);
    t[SKIES] = n(f.jobs.iter().filter(|j| rung_of(j) == TABLES).count());
    let p = &mut needs[PLANTS];
    p[FIELDS] = n(f.fields.len());
    p[PLANT_SHAPES] = n(f.plant_shapes.len());
    p[PLANT_PAGES] = n(f.plant_pages.len() / PAGE_WORDS);
    p[MAP_BLOCKS] = f.fields.iter().map(blocks).sum();
    needs[MODELS][MODEL_ROWS] = n(f.models.len());
    needs[MODELS][PART_SHAPES] = n(f.parts.len());
    needs[SHADERS][0] = n(f.jobs.iter().filter(|j| rung_of(j) == SHADERS).count());
    needs
}

/// With which seat a kind's shader is asked for. A sky is what one sees most of, and coming to a zone nobody should
/// wait for it: so it goes with the tables, for the 5 x 5 cells around and further, not with the plants of the 3 x 3.
pub fn rung_of(job: &Job) -> usize {
    if job.kind == SKY { TABLES } else { SHADERS }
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

/// What the numbers count, in plain words.
pub const NAMES: [[&str; 8]; RUNGS] = [
    ["spaces", "", "", "", "", "", "", ""],
    [
        "materials",
        "lamps",
        "live values",
        "words about textures",
        "bytes of facts",
        "skies",
        "",
        "",
    ],
    [
        "fields of plants",
        "shapes of plants",
        "pages of plants",
        "blocks of field maps",
        "",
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
    fn a_sky_is_asked_for_long_before_its_zone_is_near() {
        let job = |kind| Job {
            kind,
            ..Default::default()
        };
        let f = Facts {
            jobs: vec![job(0), job(SKY), job(1)],
            ..Default::default()
        };
        let needs = of(&f);
        assert_eq!((needs[TABLES][SKIES], needs[SHADERS][0]), (1, 2));
        assert_eq!(needs[PLANTS], [0; 8], "plants only sit in the 3 x 3 cells");
        // All that have a seat for their tables can have their skies.
        assert_eq!(BUDGETS[TABLES][SKIES], SEATS[TABLES]);
    }

    #[test]
    fn all_that_a_heavy_zone_takes_has_a_name() {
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
        f.head.text = 500_000;
        let needs = of(&f);
        // The zone's own text counts, and nothing else that isn't in its tables.
        f.head.text = 0;
        assert_eq!(needs[TABLES][KEPT] - of(&f)[TABLES][KEPT], 500_000);
        assert_eq!(needs[PLANTS][MAP_BLOCKS], 256);
        for (rung, needs) in needs.iter().enumerate() {
            for (what, &need) in needs.iter().enumerate() {
                assert!(need == 0 || !NAMES[rung][what].is_empty(), "{rung} {what}");
            }
        }
    }
}
