//! keepform IN.wshard OUT.wshard SHADER[,SHADER]|MODEL:GROUP:ERROR[,...] NEW : a finished zone file in which these groups keep their own form up to NEW metres of error (8.0), so that the coarser, painted one never comes.
//! For things that end by themselves (`gone`). Each group must be of that model and have that error (to 0.001), its coarser form must be painted, and its own not.
//! Reads the new file again with the format's own checks and compares everything: only `error` of these groups may differ, or it writes nothing. OUT must not exist: these folders are full of hard links.
//! THAT READER IS NOT ENOUGH: `ZoneFile::read` (crates/format/src/zone.rs) let 8.0 through on Cratefall, and the file didn't load. Whether the page can hang these pieces under coarser ones is only
//! checked by crates/stream/src/real.rs (`link`). So run `tables ./ZONE.wshard` of the release's programs over OUT before anything else; it has to write ZONE.tables. Cratefall: 2, 3, 4, 6, 7 and 7.5 pass, 8 fails.
//! With the names of shaders it finds the groups itself, since their numbers change with every cook: those whose own form wears one of these shaders and whose coarser form is painted, in models of their own.
//! For Cratefall after every cook, once the small file is packed for the last time and before its side files: keepform cratefall.wshard OUT litter,decal 6
//! It's a program of one file: compile it against this repository's `format`, with bytemuck and zstd. It can go when the cook itself no longer paints what ends.
//! With `none` for the list it writes the file as it is, for the test.
use format::group::Group;
use format::types::{Material, ShaderFunction, group_flags};
use format::zone::{Unpacker, ZoneFile, ZoneParts};
fn aligned(f: &[u8]) -> Vec<u128> { let mut r = vec![0u128; f.len().div_ceil(16)]; bytemuck::cast_slice_mut::<u128, u8>(&mut r)[..f.len()].copy_from_slice(f); r }
fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [src, out, list, new] = &args[..] else { return Err("IN OUT MODEL:GROUP:ERROR,... NEW".into()) };
    if std::path::Path::new(out).exists() { return Err(format!("{out} is there already")); }
    let new: f32 = new.parse().map_err(|_| "NEW isn't a number")?;
    let file = std::fs::read(src).map_err(|e| e.to_string())?;
    let text = |e: format::Error| e.to_string();
    let zip = |b: &[u8]| -> Vec<u8> { zstd::bulk::compress(b, 19).expect("zstd into memory") };
    let room = aligned(&file);
    let zone = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&room)[..file.len()]).map_err(text)?;
    let before = zone.parts().map_err(text)?;
    let again = before.write(&zip).map_err(text)?;
    println!("written as it is: {} bytes, {}", again.len(), if again == file { "byte for byte the file" } else { "not the same bytes as the file" });
    // How many materials there are: a cluster with a higher number is painted.
    let word = |at: usize| u32::from_le_bytes(before.tables[at..at + 4].try_into().unwrap());
    let materials = (0..word(0) as usize).find(|i| &before.tables[4 + 12 * i..8 + 12 * i] == b"MATL").map(|i| (word(8 + 12 * i) * word(12 + 12 * i)) as usize / size_of::<Material>()).ok_or("no MATL")?;
    let (mut u, mut g) = (Unpacker::default(), Group::default());
    let mut painted = |i: usize| -> Result<(usize, usize), String> { zone.read_group(i as u32, None, &mut u, &mut g).map_err(text)?; Ok((g.clusters.iter().filter(|c| c.material as usize >= materials).count(), g.clusters.len())) };
    let mut parts = before.clone();
    let list = if list == "none" || list.contains(':') { list.clone() } else {
        let (mut at, mut found) = (4 + 12 * word(0) as usize, vec![]);
        let (mut mats, mut funs) = (vec![], vec![]);
        for i in 0..word(0) as usize {
            let len = (word(8 + 12 * i) * word(12 + 12 * i)) as usize;
            let b = &before.tables[at..at + len];
            if &before.tables[4 + 12 * i..8 + 12 * i] == b"MATL" { mats = b.chunks_exact(size_of::<Material>()).map(bytemuck::pod_read_unaligned::<Material>).collect(); }
            if &before.tables[4 + 12 * i..8 + 12 * i] == b"SHFN" { funs = b.chunks_exact(size_of::<ShaderFunction>()).map(bytemuck::pod_read_unaligned::<ShaderFunction>).collect(); }
            at = (at + len).next_multiple_of(4);
        }
        let wears = |m: u16| mats.get(m as usize).and_then(|m| funs.get(m.shader as usize)).is_some_and(|f| list.split(',').any(|w| w == String::from_utf8_lossy(&f.name).trim_end_matches('\0')));
        let (mut u, mut g) = (Unpacker::default(), Group::default());
        for (i, q) in before.groups.iter().enumerate().filter(|(_, q)| q.record.model > 0 && q.record.flags & group_flags::BATCH == 0) {
            zone.read_group(i as u32, None, &mut u, &mut g).map_err(text)?;
            if q.parents.is_empty() || !g.clusters.iter().any(|c| wears(c.material)) { continue; }
            let mut above = true;
            for &p in &q.parents { let (a, b) = painted(p as usize)?; above &= a == b; }
            if above { found.push(format!("{}:{i}:{}", q.record.model, q.record.error)); }
        }
        println!("{} groups found by their shader", found.len());
        if found.is_empty() { return Err("nothing to keep".into()); }
        found.join(",")
    };
    let mut picked = vec![];
    for w in list.split(',').filter(|w| *w != "none") {
        let f: Vec<&str> = w.split(':').collect();
        let (m, i, e): (u16, usize, f32) = (f[0].parse().map_err(|_| w)?, f[1].parse().map_err(|_| w)?, f[2].parse().map_err(|_| w)?);
        let r = parts.groups.get(i).ok_or("no such group")?.record;
        if r.model != m || (r.error - e).abs() > 0.001 || picked.contains(&i) { return Err(format!("{w}: group {i} is of model {} with error {}, or named twice", r.model, r.error)); }
        if painted(i)?.0 != 0 { return Err(format!("{w}: its own form is painted")); }
        let above = parts.groups[i].parents.clone();
        if above.is_empty() { return Err(format!("{w}: nothing coarser")); }
        for p in above { let (a, b) = painted(p as usize)?; let q = parts.groups[p as usize].record; if a != b || q.model != m || q.error <= new { return Err(format!("{w}: group {p} above it isn't wholly painted, not of its model, or ends at {}", q.error)); } }
        println!("model {m} group {i} step {}: error {} -> {new}, {} triangles, {} KB", r.step, r.error, r.triangles, r.kb);
        parts.groups[i].record.error = new;
        picked.push(i);
    }
    let made = parts.write(&zip).map_err(text)?;
    let r2 = aligned(&made);
    let z2 = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&r2)[..made.len()]).map_err(text)?;
    let mut back: ZoneParts = z2.parts().map_err(text)?;
    if back.groups.len() != before.groups.len() { return Err("other groups".into()); }
    for &i in &picked { if back.groups[i].record.error != new { return Err(format!("group {i} came back otherwise")); } back.groups[i].record.error = before.groups[i].record.error; }
    // Everything else, table by table, then the whole file once more.
    for (name, same) in [("tables", back.tables == before.tables), ("more", back.more == before.more), ("fields", back.fields == before.fields), ("pages", back.pages == before.pages), ("tiles", back.tiles == before.tiles), ("solids", back.solids == before.solids),
        ("groups", back.groups.iter().zip(&before.groups).all(|(a, b)| bytemuck::bytes_of(&a.record) == bytemuck::bytes_of(&b.record) && a.parents == b.parents && a.base == b.base && a.near == b.near))] { println!("{name}: {}", if same { "the same" } else { "DIFFERENT" }); if !same { return Err(format!("{name} changed")); } }
    if back.write(&zip).map_err(text)? != again { return Err("something else changed".into()); }
    std::fs::write(out, &made).map_err(|e| e.to_string())?;
    println!("{} groups changed, nothing else; {} -> {} bytes", picked.len(), file.len(), made.len());
    Ok(())
}
