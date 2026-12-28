//! `rows <zone file as players get it> …`: what the tables grow with that a player's device holds of a zone: groups, pages, links between groups,
//! models, and the rows by which a group names picture tiles (up to 16 tiles in a row of one sharpness, as `stream::TexRef`).
use format::group::Group;
use format::types::group_flags;
use format::zone::{Unpacker, ZoneFile, part};
use rayon::prelude::*;
use std::collections::HashSet;

fn main() {
    println!("{:>7} {:>7} {:>8} {:>7} {:>10} {:>8}  file", "groups", "pages", "links", "models", "tile rows", "MB");
    for path in std::env::args().skip(1) {
        let bytes = std::fs::read(&path).expect("reads the zone");
        let mut room = vec![0u128; bytes.len().div_ceil(16)];
        bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..bytes.len()].copy_from_slice(&bytes);
        let z = ZoneFile::read(&bytemuck::cast_slice(&room)[..bytes.len()]).expect("a zone file");
        let n = z.groups.records.len() as u32;
        let links: usize = (0..n).map(|g| z.groups.parents(g).len()).sum();
        let pages = z.front.find(part::PAGE, 0).map_or(0, |p| p.count);
        let models: HashSet<_> = z.groups.records.iter().map(|r| r.model).collect();
        let things = z.things().expect("tables");
        let each: Vec<Vec<(u16, usize)>> = (0..n).into_par_iter().map(|g| {
            if z.groups.records[g as usize].flags & group_flags::BATCH != 0 {
                return vec![];
            }
            let mut to = Group::default();
            z.read_group(g, None, &mut Unpacker::default(), &mut to).expect("a group");
            let mut of = vec![];
            for w in &to.textures {
                let mut blocks = HashSet::new();
                let t = &things.textures[w.texture as usize];
                for layer in 0..t.layers as u32 {
                    for mip in w.mip as u32..t.mips as u32 {
                        let m = &things.texture_mips[(t.first_mip + layer * t.mips as u32 + mip) as usize];
                        blocks.extend((0..m.tiles_x as u32 * m.tiles_y as u32).step_by(16).map(|i| m.first_tile + i));
                    }
                }
                of.push((w.texture, blocks.len()));
            }
            of
        }).collect();
        let mut by = vec![(0, 0); things.textures.len()];
        each.iter().flatten().for_each(|(t, n)| by[*t as usize] = (by[*t as usize].0 + 1, by[*t as usize].1 + n));
        let rows: usize = by.iter().map(|b| b.1).sum();
        println!("{n:>7} {pages:>7} {links:>8} {:>7} {rows:>10} {:>8.2}  {}", models.len(), bytes.len() as f64 / 1e6, path.rsplit('/').next().unwrap_or(&path));
        for (i, (groups, rows)) in by.iter().enumerate().filter(|b| b.1.1 * 100 > b.1.0.max(1) && b.1.1 > 100_000) {
            let t = &things.textures[i];
            println!("        texture {i}, {} x {}, {} layers, form {}: {rows} rows of {groups} groups", t.width, t.height, t.layers, t.form);
        }
    }
}
