//! Writes `name.tables` beside each `name.wshard`, so that a page needn't work them out:
//! `tables <file.wshard> ...`. `tables check <file.wshard> ...` writes nothing, and fails if one is
//! missing or isn't what this program would write: a page would load that zone's whole file then.
//! Given the page's `client_bg.wasm` too, it also fails if that page takes tables of other code.
//! See `links.rs`.

use std::path::Path;
use std::time::Instant;

use client::links::{Links, WANTED};
use format::Shard;

fn write(name: &str, only_check: bool) -> Result<(), String> {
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
    let began = Instant::now();
    let out = Links::of(&shard)?.to_bytes(&root);
    if old == out {
        println!("{}: still right", to.display());
        return Ok(());
    }
    if only_check {
        return Err("its tables are missing, or of another file or program: make them anew".into());
    }
    if Links::from_bytes(&old, &root, groups).is_some() {
        return Err("the tables came out different, but not their version: see build.rs".into());
    }
    // Under another name first, so that nobody ever reads half a file.
    let half = path.with_extension("tables.half");
    std::fs::write(&half, &out).map_err(|e| e.to_string())?;
    std::fs::rename(&half, &to).map_err(|e| e.to_string())?;
    let (kb, s) = (out.len() / 1024, began.elapsed().as_secs_f32());
    println!("{}: {kb} KB in {s:.1} s", to.display());
    Ok(())
}

/// Two checkouts that share a build folder can give a page and a `tables` of different code.
fn check_page(name: &str) -> Result<(), String> {
    let page = std::fs::read(name).map_err(|e| e.to_string())?;
    let mut parts = page.windows(WANTED.len());
    let fits = parts.any(|p| p == WANTED.as_bytes());
    let why = "this page takes tables of other code: build both from the same files";
    fits.then(|| println!("{name}: takes these tables"))
        .ok_or(why.into())
}

fn main() {
    let mut names: Vec<String> = std::env::args().skip(1).collect();
    let only_check = names.first().is_some_and(|n| n == "check");
    if only_check {
        names.remove(0);
    }
    if names.is_empty() {
        eprintln!("tables <file.wshard> ...");
        eprintln!("tables check [client_bg.wasm] <file.wshard> ...");
        std::process::exit(2);
    }
    let mut failed = false;
    for name in &names {
        let result = match only_check && name.ends_with(".wasm") {
            true => check_page(name),
            false => write(name, only_check),
        };
        if let Err(e) = result {
            eprintln!("{name}: {e}");
            failed = true;
        }
    }
    std::process::exit(failed as i32);
}
