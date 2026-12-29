//! Changes words in the shaders of a large file and nothing else, without the pack and without cooking:
//!   cargo run --release -p cook --example retext -- <large.wshard> <out.wshard> [<old words> <new words>]...
//! Each old text must stand in the file exactly once, or with ALL=1 at least once. Without any it gives the file again, byte for byte, and says so.

use format::write::ShardParts;
use format::{Shard, hash16};

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [large, out, words @ ..] = &args[..] else {
        return Err("retext <large.wshard> <out.wshard> [<old> <new>]...".into());
    };
    let (pairs, []) = words.as_chunks::<2>() else {
        return Err("an old text without a new one".into());
    };
    let old = std::fs::read(large).map_err(|e| format!("{large}: {e}"))?;
    let mut room = vec![0u128; old.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..old.len()].copy_from_slice(&old);
    let shard = Shard::parse(&bytemuck::cast_slice::<u128, u8>(&room)[..old.len()])
        .map_err(|e| e.to_string())?;
    let mut parts = ShardParts::of(&shard).map_err(|e| e.to_string())?;
    let before = std::mem::take(&mut parts.wgsl);
    for [was, _] in pairs {
        match before.matches(was.as_str()).count() {
            1 => {}
            n if n > 1 && std::env::var_os("ALL").is_some() => println!("{n} times: {was}"),
            n => return Err(format!("{n} times in the file, not once: {was}")),
        }
    }
    for g in &mut parts.shader_groups {
        let mut text = before[g.wgsl_offset as usize..][..g.wgsl_len as usize].to_string();
        for [was, is] in pairs {
            text = text.replace(was.as_str(), is);
        }
        (g.wgsl_offset, g.wgsl_len) = (parts.wgsl.len() as u32, text.len() as u32);
        g.hash = hash16(text.as_bytes());
        parts.wgsl.push_str(&text);
    }
    // The mark that the page reads from the file and not from the text.
    for f in &mut parts.shader_functions {
        let name = String::from_utf8_lossy(&f.name).trim_end_matches('\0').to_string();
        let ends = f.flags & 1 != 0 && format::far::ends_of(&parts.wgsl, &name);
        f.flags = f.flags & !32 | (ends as u16) << 5;
    }
    let new = parts.write().map_err(|e| e.to_string())?;
    println!(
        "{large}: {} bytes, {out}: {} bytes{}",
        old.len(),
        new.len(),
        if new == old { ", the same ones" } else { "" }
    );
    std::fs::write(out, new).map_err(|e| format!("{out}: {e}"))
}
