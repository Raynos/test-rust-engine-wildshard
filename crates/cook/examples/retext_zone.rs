//! Changes the texts of named shaders in a finished zone file and nothing else, without the pack and without cooking:
//!   cargo run --release -p cook --example retext_zone -- <zone.wshard> <out.wshard> [<name> <old.wgsl> <new.wgsl> <nodes>]...
//! A shader's old text, as its pack has it, must stand once in each group that holds the shader. `nodes` is the size of the
//! new one, from its pack. Without any shader it gives the file again, byte for byte, and says so.
//! `retext` does the same for a large file, before it is renewed.

use format::hash16;
use format::types::{ShaderFunction, ShaderGroup};
use format::zone::ZoneFile;

/// Tables one behind another: how many, then a name, the size of a record and a count for each, then the records.
fn split(b: &[u8]) -> Vec<([u8; 4], usize, Vec<u8>)> {
    let word = |i: usize| u32::from_le_bytes(b[i * 4..][..4].try_into().unwrap()) as usize;
    let mut at = 4 + 12 * word(0);
    let one = |i: usize| {
        let (stride, n) = (word(2 + 3 * i), word(3 + 3 * i));
        let list = b[at..at + stride * n].to_vec();
        at += list.len().next_multiple_of(4);
        (b[4 + 12 * i..][..4].try_into().unwrap(), stride, list)
    };
    (0..word(0)).map(one).collect()
}
fn join(tables: &[([u8; 4], usize, Vec<u8>)]) -> Vec<u8> {
    let mut out = (tables.len() as u32).to_le_bytes().to_vec();
    for (tag, stride, list) in tables {
        out.extend(tag);
        out.extend((*stride as u32).to_le_bytes());
        out.extend(((list.len() / stride) as u32).to_le_bytes());
    }
    for (.., list) in tables {
        out.extend(list);
        out.resize(out.len().next_multiple_of(4), 0);
    }
    out
}

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [zone, out, list @ ..] = &args[..] else {
        return Err("retext_zone <zone.wshard> <out.wshard> [<name> <old.wgsl> <new.wgsl> <nodes>]...".into());
    };
    let (list, []) = list.as_chunks::<4>() else {
        return Err("a shader without its two texts and its size".into());
    };
    let read = |p: &String| std::fs::read_to_string(p).map_err(|e| format!("{p}: {e}"));
    let old = std::fs::read(zone).map_err(|e| format!("{zone}: {e}"))?;
    let mut room = vec![0u128; old.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..old.len()].copy_from_slice(&old);
    let file = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&room)[..old.len()]);
    let mut parts = file.and_then(|f| f.parts()).map_err(|e| e.to_string())?;

    let mut tables = split(&parts.tables);
    if join(&tables) != parts.tables {
        return Err("tables that this tool can't write again".into());
    }
    let place = |tag: &[u8; 4]| tables.iter().position(|t| t.0 == *tag).ok_or("a table is missing");
    let (heads, functions, texts) = (place(b"SHDR")?, place(b"SHFN")?, place(b"WGSL")?);
    let mut groups: Vec<ShaderGroup> = bytemuck::pod_collect_to_vec(&tables[heads].2);
    let mut rows: Vec<ShaderFunction> = bytemuck::pod_collect_to_vec(&tables[functions].2);
    let before = String::from_utf8(std::mem::take(&mut tables[texts].2)).map_err(|e| e.to_string())?;

    let mut texts_of: Vec<String> =
        groups.iter().map(|g| before[g.wgsl_offset as usize..][..g.wgsl_len as usize].to_string()).collect();
    for [name, was, is, nodes] in list {
        let (was, is) = (read(was)?, read(is)?);
        let nodes: u32 = nodes.parse().map_err(|e| format!("{nodes}: {e}"))?;
        let mut found = 0;
        for r in rows.iter_mut().filter(|r| r.name.split(|c| *c == 0).next() == Some(name.as_bytes())) {
            let (g, text) = (&mut groups[r.group as usize], &mut texts_of[r.group as usize]);
            match text.matches(&was).count() {
                1 => *text = text.replace(&was, &is),
                n => return Err(format!("{name}: its old text stands {n} times in group {}, not once", r.group)),
            }
            g.nodes = g.nodes - r.nodes + nodes;
            r.nodes = nodes;
            found += 1;
        }
        println!("{name}: a new text in {found} groups");
        if found == 0 {
            return Err(format!("no shader {name} in {zone}"));
        }
    }
    let mut after = String::new();
    for (g, text) in groups.iter_mut().zip(&texts_of) {
        (g.wgsl_offset, g.wgsl_len) = (after.len() as u32, text.len() as u32);
        g.hash = hash16(text.as_bytes());
        after.push_str(text);
    }
    tables[heads].2 = bytemuck::cast_slice(&groups).to_vec();
    tables[functions].2 = bytemuck::cast_slice(&rows).to_vec();
    tables[texts].2 = after.into_bytes();
    parts.tables = join(&tables);
    let zip = |b: &[u8]| zstd::bulk::compress(b, 19).expect("zstd into memory");
    let new = parts.write(&zip).map_err(|e| e.to_string())?;
    let same = if new == old { ", the same ones" } else { "" };
    println!("{zone}: {} bytes, {out}: {} bytes{same}", old.len(), new.len());
    std::fs::write(out, new).map_err(|e| format!("{out}: {e}"))
}
