//! What a zone asks of the engine's tables, in the units that `check_room` of the client counts.

use crate::{Fallible, read};
use format::field::Fields;
use format::{Shard, tag};

pub const NAMES: [&str; 16] = [
    "MB", "spaces", "materials", "shaders", "code KB", "models", "lamps", "movers", "live", "textures", "mips",
    "tiles", "fields", "map words", "plant pages", "groups",
];

pub fn of(file: &[u8]) -> Fallible<[usize; 16]> {
    let s = Shard::parse(file).map_err(|e| format!("{e:?}"))?;
    let f = Fields::parse(s.fields, s.materials.len() as u32, s.spaces.len() as u32).map_err(|e| format!("{e:?}"))?;
    Ok([
        file.len() / 1_000_000,
        s.spaces.len(),
        s.materials.len(),
        s.shader_groups.len(),
        s.wgsl.len() / 1000,
        s.tables.models.len(),
        s.lights.len(),
        s.movers.len(),
        s.live.len(),
        s.textures.len(),
        s.texture_mips.len(),
        s.tile_segments.iter().map(|t| t.page_count as usize).sum(),
        f.rows.len(),
        f.rows.iter().map(|r| r.samples() * 2).sum(),
        f.page_count(),
        s.tables.groups.len(),
    ])
}

pub fn count(files: &[String]) -> Fallible<()> {
    println!("{}\t{}\tcolliders", "zone", NAMES.join("\t"));
    for name in files {
        let file = read(name)?;
        let row = of(&file).map_err(|e| format!("{name}: {e}"))?;
        let colliders = Shard::parse(&file).map_err(|e| format!("{e:?}"))?.root.count(tag::COLL, 0);
        let short = std::path::Path::new(name).file_stem().and_then(|s| s.to_str()).unwrap_or(name);
        println!("{short}\t{}\t{colliders}", row.map(|n| n.to_string()).join("\t"));
    }
    Ok(())
}
