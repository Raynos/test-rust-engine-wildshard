//! Writes `name.tables` beside each `name.wshard`, so that a page needn't work them out:
//! `tables <file.wshard> ...`. `tables check <file.wshard> ...` writes nothing, and fails if one is
//! missing or isn't what this program would write: a page would load that zone's whole file then.
//! Given the page's `client_bg.wasm` too, it also fails if that page takes tables of other code.
//! See `links.rs`.
//!
//! `name.shade` beside a zone says how much light its models lose in shade: see `dark_of`. It isn't put online.
//! `name.winds`, `name.water` and `name.carries` beside a zone go into the world's own, if a world file is given, and
//! `name.loose` goes into its winds: see `write_texts`. So do pictures of far trees, `name.trees`: see `write_trees`.
//!
//! It opens each zone as a loader does, and fails if that takes too much memory. A loader's memory
//! never shrinks, so what is needed for a moment is gone from a phone until the page is closed.

#[cfg(not(target_arch = "wasm32"))]
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::RefCell;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::time::Instant;

use client::brief::{self, Brief};
use client::fits;
use client::front::Start;
use client::layout;
use client::links::{Links, WANTED};
use client::pushed;
use client::zone::{Body, Zone, check_all};
use format::Shard;
use gpu::far_trees;
use format::field::Fields;
use gpu::rows::PoolSizes;

/// The most that one zone may take of a loader's memory while it opens, with the facts it sends off.
/// Measured on 2026-12-22 for the ten zones: up to MOST_NOW MB.
const MOST_OPENING: usize = 32_000_000;
/// What stays there until the page is closed, without the segments that `Zone` keeps for later: up to
/// 8.1 MB then.
const MOST_KEPT: usize = 10_000_000;

/// Counts the bytes in use.
#[cfg(not(target_arch = "wasm32"))]
struct Counting;

static NOW: AtomicUsize = AtomicUsize::new(0);
static MOST: AtomicUsize = AtomicUsize::new(0);

// SAFETY: every call goes straight to the system allocator with the same arguments.
#[cfg(not(target_arch = "wasm32"))]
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

// Built for the browser along with the page, which counts in a way of its own.
#[cfg(not(target_arch = "wasm32"))]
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
    let (zone, facts, codes) = Zone::open(body, Some(&tables))?;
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

fn brief_of(path: &Path, hash: [u8; 32]) -> Result<Brief, String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let size = file.metadata().map_err(|e| e.to_string())?.len();
    let tables = std::fs::read(path.with_extension("tables")).ok();
    let body = Box::new(OnDisk(RefCell::new(file), size));
    let zone = Zone::open(body, tables.as_deref());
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
    let (files, layout) = layout::from_world(&file)?;
    let mut all = Vec::new();
    for f in &files {
        let hash = f.hash.ok_or("a zone without a hash")?;
        let zone = path.with_file_name(format!("{}.wshard", f.name));
        all.push(brief_of(&zone, hash).map_err(|e| format!("{}: {e}", zone.display()))?);
    }
    // The page would say so only when somebody opens it, or leave out what has no room.
    let crowded = fits::crowded(&layout, &all.iter().map(|b| b.needs).collect::<Vec<_>>());
    if !crowded.is_empty() {
        return Err(format!(
            "neighbours need more than there is room for: {}",
            crowded.join("; ")
        ));
    }
    let briefs: Vec<&Brief> = all.iter().collect();
    for sizes in [PoolSizes::LAPTOP, PoolSizes::SMALL] {
        fits::rows(&layout, &briefs, &sizes)?;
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

/// What a zone's text of that kind has wrong.
type Fault = fn(&str) -> Option<String>;
/// Texts that a world has in one file, those of all its zones.
const TEXTS: [(&str, Fault); 3] = [
    ("winds", |t| touch::Winds::read(t).err()),
    ("water", |t| touch::Water::read(t).err()),
    ("carries", |t| touch::Carries::read(t).err()),
];

/// Writes or checks `name.winds`, `name.water` or `name.carries` for a world: those of all its zones that have any, each with its
/// name before it. The winds have the loose things too.
fn write_texts(name: &str, (what, fault): (&str, Fault), only_check: bool) -> Result<(), String> {
    let path = Path::new(name);
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    let to = path.with_extension(what);
    let mut out = String::new();
    for f in layout::from_world(&file)?.0 {
        let from = |end: &str| path.with_file_name(format!("{}.{end}", f.name));
        let said = |end: &str, e: String| format!("{}: {e}", from(end).display());
        let own = std::fs::read_to_string(from(what)).ok();
        let loose = std::fs::read_to_string(from("loose")).ok();
        let loose = loose.filter(|_| what == "winds");
        if own.is_none() && loose.is_none() {
            continue;
        }
        let own = own.unwrap_or_else(|| "winds 1\n".into());
        if let Some(e) = fault(&own) {
            return Err(said(what, e));
        }
        out += &format!("zone {}\n{own}", f.name);
        if let Some(text) = loose {
            let body = std::fs::read(from("wshard")).map_err(|e| said("wshard", e.to_string()))?;
            let mut start = Start::read(&body)?;
            let found = pushed::look_up(&text, &mut start, &body);
            out += &found.map_err(|e| said("loose", e))?;
        }
    }
    touch::Loose::read_all(&out)?;
    let old = std::fs::read_to_string(&to).unwrap_or_default();
    if old == out {
        return Ok(());
    }
    if only_check {
        return Err(format!(
            "its {what} are missing or older than those of its zones: make them anew"
        ));
    }
    put(&to, out.as_bytes())?;
    println!("{}: {} bytes", to.display(), out.len());
    Ok(())
}

/// `Links::dark` from `name.shade`. Its first line is the zone file's `hash16`, since models get other numbers with
/// every cook. Then a hexadecimal number in each line, for each model and then for each field: see
/// `ModelRow::dark`. Without that file finished light is as bright in shade as in the sun.
fn dark_of(path: &Path, file: &[u8], shard: &Shard) -> Result<Vec<u32>, String> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Ok(Vec::new());
    };
    let number = |l: &str| u32::from_str_radix(l, 16).map_err(|e| format!("{l}: {e}"));
    let mut lines = text.lines();
    let of: String = format::hash16(file)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    if lines.next() != Some(of.as_str()) {
        return Err(format!(
            "{} is of another file: make it anew",
            path.display()
        ));
    }
    let all = lines.map(number).collect::<Result<Vec<_>, _>>()?;
    let (materials, spaces) = (shard.materials.len() as u32, shard.spaces.len() as u32);
    let fields = Fields::parse(shard.fields, materials, spaces).map_err(|e| e.to_string())?;
    let wanted = shard.tables.models.len() + fields.rows.len();
    if all.len() != wanted {
        let (is, of) = (all.len(), path.display());
        return Err(format!("{of} has {is} numbers for {wanted}"));
    }
    Ok(all)
}

/// Under another name first, so that nobody ever reads half a file.
fn put(to: &Path, bytes: &[u8]) -> Result<(), String> {
    let half = to.with_added_extension("half");
    std::fs::write(&half, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&half, to).map_err(|e| e.to_string())
}

/// Zones whose trees hide a coarser crown inside the full one, by the names of their files.
const HIDES: [&str; 1] = ["pine-hollow"];

/// Their file has to say up to where: see `format::batch::SHOWN`. Without it every picture comes out right and costs about a third
/// more leaves, so nobody would notice that a new cook lost it.
fn says_what_it_hides(zone: &str, file: &[u8]) -> Result<(), String> {
    if !HIDES.iter().any(|n| zone == *n || zone.ends_with(&format!("-{n}"))) {
        return Ok(());
    }
    let mut words = vec![0u128; file.len().div_ceil(16)];
    let bytes = &mut bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..file.len()];
    bytes.copy_from_slice(file);
    let z = format::zone::ZoneFile::read(bytes).map_err(|e| e.to_string())?;
    match format::batch::hiding(&z).map_err(|e| e.to_string())? {
        0 => Err("no copy says up to where its shader hides it, so crowns nobody sees cost as much as the others: \
                  `cook shown OLD NEW pine_bough=3` writes it in, see docs/format.md"
            .into()),
        n => {
            println!("{zone}: {n} copies aren't drawn where their shader hides them");
            Ok(())
        }
    }
}

fn write(name: &str, only_check: bool) -> Result<(), String> {
    let path = Path::new(name);
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    // Both kinds of files: see `front.rs`.
    let mut start = Start::read(&file)?;
    check_all(&file)?;
    says_what_it_hides(&path.file_stem().unwrap_or_default().to_string_lossy(), &file)?;
    let to = path.with_extension("tables");
    let old = std::fs::read(&to).unwrap_or_default();
    let began = Instant::now();
    let mut links = Links::of(&mut start, &file)?;
    links.dark = dark_of(&path.with_extension("shade"), &file, &start.shard()?)?;
    let out = links.to_bytes(&start.hash);
    if old == out {
        println!("{}: still right", to.display());
        return Ok(());
    }
    if only_check {
        return Err("its tables are missing, or of another file or program: make them anew".into());
    }
    if Links::for_start(&old, &start).is_ok() {
        return Err("the tables came out different, but not their version: see build.rs".into());
    }
    put(&to, &out)?;
    let (kb, s) = (out.len() / 1024, began.elapsed().as_secs_f32());
    println!("{}: {kb} KB in {s:.1} s", to.display());
    Ok(())
}

/// Writes or checks `name.trees` for a world: the pictures of far trees of all its zones that have any. Each zone's have to be
/// of the very file that lies beside them, for a page refuses others and then draws all of that zone's trees whole.
fn write_trees(name: &str, only_check: bool) -> Result<(), String> {
    let path = Path::new(name);
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    let to = path.with_extension("trees");
    let mut out = Vec::new();
    for f in layout::from_world(&file)?.0 {
        let from = |end: &str| path.with_file_name(format!("{}.{end}", f.name));
        let Ok(own) = std::fs::read(from("trees")) else { continue };
        let said = |e: String| format!("{}: {e}. `cook trees {n}.wshard {n}.trees` makes them", from("trees").display(), n = f.name);
        let set = far_trees::File::read(own.clone()).map_err(said)?;
        let zone = std::fs::read(from("wshard")).map_err(|e| said(e.to_string()))?;
        let (_, facts, _) = Zone::open(Box::new(zone), std::fs::read(from("tables")).ok().as_deref())?;
        match &set.zones[..] {
            [z] if z.name == f.name => set.marks(z, &facts.models, &facts.parts).map_err(said)?,
            _ => return Err(said("not this zone's alone".into())),
        };
        out.extend(own);
    }
    let old = std::fs::read(&to).unwrap_or_default();
    if old == out {
        return Ok(());
    }
    if only_check {
        return Err("its pictures of far trees are missing or older than those of its zones: make them anew".into());
    }
    if out.is_empty() {
        println!("{}: no zone has pictures of its trees any more", to.display());
        return std::fs::remove_file(&to).map_err(|e| e.to_string());
    }
    // All kinds of a world lie in the same few pictures on the card.
    far_trees::File::read(out.clone())?;
    put(&to, &out)?;
    println!("{}: {} bytes", to.display(), out.len());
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
            let kinds = write_kinds(name, only_check);
            if kinds.is_err() && !only_check {
                // An older one would pass for this world's. Without one nobody packs it.
                std::fs::remove_file(Path::new(name).with_extension("kinds")).ok();
            }
            kinds.and_then(|()| {
                TEXTS
                    .iter()
                    .try_for_each(|t| write_texts(name, *t, only_check))
            })
            .and_then(|()| write_trees(name, only_check))
        } else {
            write(name, only_check).and_then(|()| check_memory(name))
        };
        if let Err(e) = result {
            eprintln!("{name}: {e}");
            failed = true;
        }
    }
    std::process::exit(failed as i32);
}
