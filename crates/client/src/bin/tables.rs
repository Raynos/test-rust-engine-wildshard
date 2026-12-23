//! Writes `name.tables` beside each `name.wshard`, so that a page needn't work them out:
//! `tables <file.wshard> ...`. `tables check <file.wshard> ...` writes nothing, and fails if one is
//! missing or isn't what this program would write: a page would load that zone's whole file then.
//! Given the page's `client_bg.wasm` too, it also fails if that page takes tables of other code.
//! See `links.rs`.
//!
//! Then it opens each zone as a loader does, and fails if that takes too much memory. A loader's memory
//! never shrinks, so what is needed for a moment is gone from a phone until the page is closed.

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::RefCell;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::rc::Rc;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::time::Instant;

use client::links::{Links, WANTED};
use client::zone::{Body, Zone};
use format::Shard;

/// The most that one zone may take of a loader's memory while it opens, with the facts it sends off.
/// Measured on 2026-12-22 for the ten zones: up to MOST_NOW MB.
const MOST_OPENING: usize = 32_000_000;
/// What stays there until the page is closed, without the segments that `Zone` keeps for later: up to
/// 8.1 MB then.
const MOST_KEPT: usize = 10_000_000;

/// Counts the bytes in use.
struct Counting;

static NOW: AtomicUsize = AtomicUsize::new(0);
static MOST: AtomicUsize = AtomicUsize::new(0);

// SAFETY: every call goes straight to the system allocator with the same arguments.
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let now = NOW.fetch_add(layout.size(), Relaxed) + layout.size();
        MOST.fetch_max(now, Relaxed);
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, at: *mut u8, layout: Layout) {
        NOW.fetch_sub(layout.size(), Relaxed);
        unsafe { System.dealloc(at, layout) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

/// A file that stays on disk, as in the browser.
struct OnDisk(RefCell<File>, u64);

impl Body for OnDisk {
    fn size(&self) -> u64 {
        self.1
    }
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        let mut file = self.0.borrow_mut();
        file.seek(SeekFrom::Start(at)).map_err(|e| e.to_string())?;
        file.read_exact(out).map_err(|e| e.to_string())
    }
}

fn check_memory(name: &str) -> Result<(), String> {
    let path = Path::new(name);
    let file = File::open(path).map_err(|e| e.to_string())?;
    let size = file.metadata().map_err(|e| e.to_string())?.len();
    let body = Box::new(OnDisk(RefCell::new(file), size));
    let before = NOW.load(Relaxed);
    MOST.store(before, Relaxed);
    let tables = std::fs::read(path.with_extension("tables")).map_err(|e| e.to_string())?;
    let (zone, facts, codes) = Zone::open(body, Some(&tables), Rc::default())?;
    drop(tables);
    let mut sent = 0;
    facts.pack(&mut |bytes| sent += bytes.len());
    drop((facts, codes));
    let most = MOST.load(Relaxed) - before;
    let kept = NOW.load(Relaxed) - before;
    drop(zone);
    let mb = |n: usize| n as f64 / 1e6;
    println!(
        "{name}: takes {:.1} MB of a loader's memory to open, and keeps {:.1}; {:.1} MB of facts",
        mb(most),
        mb(kept),
        mb(sent)
    );
    if most > MOST_OPENING || kept > MOST_KEPT {
        return Err(format!(
            "too much of a loader's memory: {:.0} MB to open and {:.0} to keep are the most",
            mb(MOST_OPENING),
            mb(MOST_KEPT)
        ));
    }
    Ok(())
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
            false => write(name, only_check).and_then(|()| check_memory(name)),
        };
        if let Err(e) = result {
            eprintln!("{name}: {e}");
            failed = true;
        }
    }
    std::process::exit(failed as i32);
}
