//! Writes `name.tables` beside each `name.wshard`, so that a page needn't work them out:
//! `tables <file.wshard> ...`. `tables check <file.wshard> ...` writes nothing, and fails if one is
//! missing or isn't what this program would write: a page would load that zone's whole file then.
//! Given the page's `client_bg.wasm` too, it also fails if that page takes tables of other code.
//! See `links.rs`.
//!
//! For a `name.wsworld` it writes or checks `name.kinds`, what a page has to know of all kinds of zone
//! before it opens one: see `brief.rs`. The zones and their tables have to lie beside it, so name it last.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::rc::Rc;
use std::time::Instant;

use client::brief::{self, Brief};
use client::layout;
use client::links::{Links, WANTED};
use client::zone::{Body, Zone};
use format::Shard;

/// A zone's file that stays on the disk.
struct OnDisk(File, u64);

impl Body for OnDisk {
    fn size(&self) -> u64 {
        self.1
    }
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        let mut file = &self.0;
        file.seek(SeekFrom::Start(at)).map_err(|e| e.to_string())?;
        file.read_exact(out).map_err(|e| e.to_string())
    }
}

fn brief_of(path: &Path, hash: [u8; 32]) -> Result<Brief, String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let size = file.metadata().map_err(|e| e.to_string())?.len();
    let tables = std::fs::read(path.with_extension("tables")).ok();
    let zone = Zone::open(
        Box::new(OnDisk(file, size)),
        tables.as_deref(),
        Rc::default(),
    );
    let (zone, facts, codes) = zone?;
    if zone.hash() != hash {
        return Err("the world was made with another version of it".into());
    }
    Ok(Brief::of(hash, &facts, codes.iter().map(String::len).sum()))
}

/// Writes or checks `name.kinds` for a world.
fn write_kinds(name: &str, only_check: bool) -> Result<(), String> {
    let path = Path::new(name);
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    let (files, _) = layout::from_world(&file)?;
    let mut all = Vec::new();
    for f in &files {
        let hash = f.hash.ok_or("a zone without a hash")?;
        let zone = path.with_file_name(format!("{}.wshard", f.name));
        all.push(brief_of(&zone, hash).map_err(|e| format!("{}: {e}", zone.display()))?);
    }
    let (out, to) = (brief::to_bytes(&all), path.with_extension("kinds"));
    if std::fs::read(&to).is_ok_and(|old| old == out) {
        println!("{}: still right", to.display());
        return Ok(());
    }
    if only_check {
        return Err(
            "its list of kinds is missing, or of other files or another program: make it anew"
                .into(),
        );
    }
    put(&to, &out)?;
    println!("{}: {} kinds, {} bytes", to.display(), all.len(), out.len());
    Ok(())
}

/// Under another name first, so that nobody ever reads half a file.
fn put(to: &Path, bytes: &[u8]) -> Result<(), String> {
    let half = to.with_added_extension("half");
    std::fs::write(&half, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&half, to).map_err(|e| e.to_string())
}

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
    put(&to, &out)?;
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
        eprintln!("tables <file.wshard> ... [file.wsworld]");
        eprintln!("tables check [client_bg.wasm] <file.wshard> ... [file.wsworld]");
        std::process::exit(2);
    }
    let mut failed = false;
    for name in &names {
        let result = if only_check && name.ends_with(".wasm") {
            check_page(name)
        } else if name.ends_with(".wsworld") {
            write_kinds(name, only_check)
        } else {
            write(name, only_check)
        };
        if let Err(e) = result {
            eprintln!("{name}: {e}");
            failed = true;
        }
    }
    std::process::exit(failed as i32);
}
