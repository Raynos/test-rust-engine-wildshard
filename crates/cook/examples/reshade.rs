//! `reshade ZONE.wshard OLD.json NEW.json OUT.wshard`: a page's zone file with the text of some shaders put anew, and
//! everything else as it is stored. For shaders that draw the same picture as before in another way: no shape, no picture and
//! no baked look is made again, so all of those must still be right.
//!
//! Both lists come from `tools/shaders/text.mjs`: the shaders as they were when the file was cooked, and as they are now. The
//! file has to hold each old text to the letter, or nothing is written. A shader stays in its group, so no material changes.
use cook::shader::{FUNCTION_NODES, GROUP_BYTES, GROUP_NODES};
use format::read::write_bundle;
use format::types::{ShaderFunction, ShaderGroup};
use format::zone::ZoneFile;
use format::{hash16, tag};

type Error = Box<dyn std::error::Error>;

/// What the SDK knows of a shader.
#[derive(serde::Deserialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
struct Text {
    name: String,
    wgsl: String,
    nodes: u32,
    textures: u32,
    max_offset: f32,
    uses_extra: Vec<String>,
    animated: bool,
}
type Table = ([u8; 4], usize, Vec<u8>);

/// The tables of a bundle, in its own order.
fn tables(bytes: &[u8]) -> Option<Vec<Table>> {
    let word = |at: usize| Some(u32::from_le_bytes(*bytes.get(at..)?.first_chunk()?));
    let n = word(0)? as usize;
    let mut at = 4 + n * 12;
    (0..n)
        .map(|i| {
            let (stride, count) = (word(8 + i * 12)? as usize, word(12 + i * 12)? as usize);
            let body = bytes.get(at..at + stride * count)?.to_vec();
            at += body.len().next_multiple_of(4);
            Some((*bytes.get(4 + i * 12..)?.first_chunk()?, stride, body))
        })
        .collect()
}

/// The groups' texts and records with `new` in the place of `old`.
fn swap(
    groups: &mut [ShaderGroup],
    functions: &mut [ShaderFunction],
    wgsl: &mut String,
    old: &Text,
    new: &Text,
) -> Result<(), Error> {
    let name = &old.name;
    let same = Text {
        wgsl: old.wgsl.clone(),
        nodes: old.nodes,
        ..new.clone()
    };
    if same != *old {
        return Err(format!(
            "{name}: other pictures, extra numbers or movement, so its zone has to be cooked"
        )
        .into());
    }
    let own = |f: &&mut ShaderFunction| f.name.iter().take_while(|b| **b != 0).eq(name.as_bytes());
    let Some(f) = functions.iter_mut().find(own) else {
        println!("{name}: the zone doesn't use it, so nothing to do");
        return Ok(());
    };
    let g = f.group as usize;
    let (start, len) = (groups[g].wgsl_offset as usize, groups[g].wgsl_len as usize);
    let text = wgsl.get(start..start + len).ok_or("a group's text")?;
    if text.matches(&old.wgsl).count() != 1 || f.nodes != old.nodes {
        return Err(format!("{name}: the file wasn't cooked from the old text").into());
    }
    let text = text.replacen(&old.wgsl, &new.wgsl, 1);
    f.nodes = new.nodes;
    groups[g].nodes = groups[g].nodes - old.nodes + new.nodes;
    // The cook packs groups up to GROUP_NODES. A shader that stays in its group may take that a little past it.
    if new.nodes > FUNCTION_NODES
        || groups[g].nodes > GROUP_NODES * 21 / 20
        || text.len() > GROUP_BYTES
    {
        return Err(format!(
            "{name}: its group gets too big, {} nodes, {} bytes",
            groups[g].nodes,
            text.len()
        )
        .into());
    }
    let grown = text.len() as i64 - len as i64;
    (groups[g].wgsl_len, groups[g].hash) = (text.len() as u32, hash16(text.as_bytes()));
    for o in groups.iter_mut().filter(|o| o.wgsl_offset as usize > start) {
        o.wgsl_offset = (o.wgsl_offset as i64 + grown) as u32;
    }
    wgsl.replace_range(start..start + len, &text);
    println!(
        "{name}: {} -> {} nodes, {} -> {} bytes, group {g} has {} nodes",
        old.nodes,
        new.nodes,
        old.wgsl.len(),
        new.wgsl.len(),
        groups[g].nodes
    );
    Ok(())
}

fn main() -> Result<(), Error> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [zone, old, new, out] = &args[..] else {
        return Err("reshade ZONE.wshard OLD.json NEW.json OUT.wshard".into());
    };
    let bytes = std::fs::read(zone)?;
    let mut words = vec![0u64; bytes.len().div_ceil(8)];
    bytemuck::cast_slice_mut::<u64, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let mut parts = ZoneFile::read(&bytemuck::cast_slice(&words)[..bytes.len()])?.parts()?;
    let list = |path: &str| -> Result<Vec<Text>, Error> {
        Ok(serde_json::from_slice(&std::fs::read(path)?)?)
    };
    let (old, new) = (list(old)?, list(new)?);

    let mut all = tables(&parts.tables).ok_or("the zone's tables")?;
    let find = |t: [u8; 4]| {
        all.iter()
            .position(|a| a.0 == t)
            .ok_or("a zone without shaders of its own")
    };
    let (g, f, w) = (find(tag::SHDR)?, find(tag::SHFN)?, find(tag::WGSL)?);
    let mut groups: Vec<ShaderGroup> = bytemuck::pod_collect_to_vec(&all[g].2);
    let mut functions: Vec<ShaderFunction> = bytemuck::pod_collect_to_vec(&all[f].2);
    let mut wgsl = String::from_utf8(all[w].2.clone())?;
    let before = wgsl.len();
    if old.len() != new.len() {
        return Err("the two lists don't name the same shaders".into());
    }
    for (a, b) in old.iter().zip(&new).filter(|(a, b)| a != b) {
        swap(&mut groups, &mut functions, &mut wgsl, a, b)?;
    }
    all[g].2 = bytemuck::cast_slice(&groups).to_vec();
    all[f].2 = bytemuck::cast_slice(&functions).to_vec();
    // The text is part of what a zone keeps in main memory: `cook::needs`.
    parts.head.needs[5] = parts.head.needs[5] - before as u32 + wgsl.len() as u32;
    all[w].2 = wgsl.into_bytes();
    parts.tables = write_bundle(&all);
    let file = parts.write(&|b| zstd::bulk::compress(b, 19).expect("zstd into memory"))?;
    println!("{} -> {} bytes", bytes.len(), file.len());
    std::fs::write(out, file)?;
    Ok(())
}
