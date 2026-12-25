//! Puts the pictures and shaders of a pack into a large file that was cooked from an earlier one, without cooking, to
//! see a picture's change on the screen. For trials only: the colours that the cook takes from pictures and shaders stay
//! those of before.
//!   cargo run --release -p cook --example graft -- <large.wshard> <zone.wspack> <out.wshard>
//! With the file's own pack it gives the file again, byte for byte, and says so.

use cook::texture::{Pictures, tiles};
use cook::wspack::Pack;
use format::types::{ShaderFunction, codec_id};
use format::write::{PackedSegment, ShardParts};
use format::{NONE, PAGE_SIZE, Shard, hash16};

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [large, pack, out] = &args[..] else {
        return Err("graft <large.wshard> <zone.wspack> <out.wshard>".into());
    };
    let read = |p: &str| std::fs::read(p).map_err(|e| format!("{p}: {e}"));
    let old = read(large)?;
    let mut room = vec![0u128; old.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..old.len()].copy_from_slice(&old);
    let shard = Shard::parse(&bytemuck::cast_slice::<u128, u8>(&room)[..old.len()]).map_err(|e| e.to_string())?;
    let bytes = read(pack)?;
    let pack = Pack::read(&bytes)?;
    let mut parts = ShardParts::of(&shard).map_err(|e| e.to_string())?;
    let before = parts.ground;

    (parts.textures, parts.texture_mips, parts.tile_segments) = (vec![], vec![], vec![]);
    tiles(&Pictures::new(&pack)?, &pack, &mut parts);
    // In the groups of before, since pages name those, even where a cook would pack them otherwise by now.
    let named = |f: &ShaderFunction| {
        let is = |s: &&cook::wspack::ShaderModule| f.name.iter().take_while(|b| **b != 0).eq(s.name.as_bytes());
        pack.json.shaders.iter().position(|s| is(&s)).ok_or("a shader of the file isn't in the pack")
    };
    let mut numbers = vec![NONE; pack.json.shaders.len()];
    parts.wgsl = String::new();
    for g in &mut parts.shader_groups {
        let start = parts.wgsl.len();
        (g.nodes, g.textures) = (0, 0);
        for i in g.first_function..g.first_function + g.function_count as u32 {
            let f = &mut parts.shader_functions[i as usize];
            let n = named(f)?;
            let s = &pack.json.shaders[n];
            (numbers[n], f.nodes, f.textures) = (i, s.nodes, s.textures as u16);
            parts.wgsl.push_str(&s.wgsl);
            parts.wgsl.push('\n');
            (g.nodes, g.textures) = (g.nodes + s.nodes, g.textures.max(s.textures as u16));
        }
        let text = &parts.wgsl[start..];
        (g.wgsl_offset, g.wgsl_len, g.hash) = (start as u32, text.len() as u32, hash16(text.as_bytes()));
    }
    if pack.json.materials.len() != parts.materials.len() {
        return Err("the pack has another number of materials".into());
    }
    for (i, (m, r)) in pack.json.materials.iter().zip(&mut parts.materials).enumerate() {
        if format::name_hash(&m.name) != r.name {
            return Err(format!("material {i} is {} in the pack, and another in the file", m.name));
        }
        r.textures = [NONE; 16];
        if let Some(s) = &m.standard {
            r.textures[0] = s.map.map_or(NONE, |t| t as u32);
            r.textures[1] = s.normal.map_or(NONE, |t| t as u32);
        }
        if let Some(s) = &m.surface {
            r.shader = numbers[s.shader];
            for (to, t) in r.textures.iter_mut().zip(&s.textures) {
                *to = *t as u32;
            }
        }
    }
    // The picture of the ground comes behind those of the pack, as the cook painted it.
    if let Some(mut ground) = before {
        let mut t = shard.textures[ground.texture as usize];
        let mips = &shard.texture_mips[t.first_mip as usize..][..t.mips as usize];
        let raw = shard.decode_all_tiles().map_err(|e| e.to_string())?;
        let mut next = parts.tile_segments.iter().map(|s| s.page_count as u32).sum::<u32>();
        (ground.texture, t.first_mip) = (parts.textures.len() as u32, parts.texture_mips.len() as u32);
        let mut moved = mips.to_vec();
        // The smallest mip's tiles come first.
        for m in moved.iter_mut().rev() {
            let n = m.tiles_x as usize * m.tiles_y as usize;
            let tiles = &raw[m.first_tile as usize * PAGE_SIZE..][..n * PAGE_SIZE];
            m.first_tile = next;
            next += n as u32;
            let stored = zstd::bulk::compress(tiles, 19).map_err(|e| e.to_string())?;
            parts.tile_segments.push(PackedSegment { stored, codec: codec_id::ZSTD, page_count: n as u16, tier: 0 });
        }
        parts.texture_mips.extend(moved);
        parts.textures.push(t);
        parts.ground = Some(ground);
    }
    let new = parts.write().map_err(|e| e.to_string())?;
    println!("{large}: {} bytes, {out}: {} bytes{}", old.len(), new.len(), if new == old { ", the same ones" } else { "" });
    std::fs::write(out, new).map_err(|e| format!("{out}: {e}"))
}
