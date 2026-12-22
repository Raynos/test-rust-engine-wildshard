//! Writes `name.tables` beside each `name.wshard`, so that a page needn't work them out:
//! `tables <file.wshard> ...`. See `links.rs`.

use std::path::Path;
use std::time::Instant;

use client::links::Links;
use format::Shard;

fn write(name: &str) -> Result<(), String> {
    let path = Path::new(name);
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    // Records inside must start on a 4-byte boundary.
    let mut words = vec![0u32; file.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(&file);
    let bytes = &bytemuck::cast_slice::<u32, u8>(&words)[..file.len()];
    let shard = Shard::parse(bytes).map_err(|e| e.to_string())?;
    let (root, groups) = (
        shard.root.header.root_hash,
        shard.tables.groups.len() as u32,
    );
    let to = path.with_extension("tables");
    let old = std::fs::read(&to).unwrap_or_default();
    if Links::from_bytes(&old, &root, groups).is_some() {
        println!("{}: still fits", to.display());
        return Ok(());
    }
    let began = Instant::now();
    let out = Links::of(&file, &shard)?.to_bytes(&root);
    // Under another name first, so that nobody ever reads half a file.
    let half = path.with_extension("tables.half");
    std::fs::write(&half, &out).map_err(|e| e.to_string())?;
    std::fs::rename(&half, &to).map_err(|e| e.to_string())?;
    let (kb, s) = (out.len() / 1024, began.elapsed().as_secs_f32());
    println!("{}: {kb} KB in {s:.1} s", to.display());
    Ok(())
}

fn main() {
    let names: Vec<String> = std::env::args().skip(1).collect();
    if names.is_empty() {
        eprintln!("tables <file.wshard> ...");
        std::process::exit(2);
    }
    let mut failed = false;
    for name in &names {
        if let Err(e) = write(name) {
            eprintln!("{name}: {e}");
            failed = true;
        }
    }
    std::process::exit(failed as i32);
}
