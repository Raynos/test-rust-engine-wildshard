//! Writes `name.tables` beside each `name.wshard`, so that a page needn't work them out:
//! `tables <file.wshard> ...`. `tables check <file.wshard> ...` writes nothing, and fails if one is
//! missing or isn't what this program would write: a page would load that zone's whole file then.
//! Given the page's `client_bg.wasm` too, it also fails if that page takes tables of other code.
//! See `links.rs`.
//! `tables unread <file.wshard>`: the texture tiles that nothing reads in low graphics, one number a line, for `cook unread`. In a
//! plainer file for phones they are only weight.
//!
//! `name.shade` beside a zone says how much light its models lose in shade: see `dark_of`. It isn't put online.
//! `name.traits`, `name.winds`, `name.water` and `name.carries` beside a zone go into the world's own, if a world file is given, and
//! `name.loose` goes into its winds: see `write_texts`. `strict` looks at each of them first. When a zone comes from
//! outside, give these files and its heroes by name: then they are looked at, and nothing is written.
//!
//! It ends with 0 if nothing is refused, with 1 and a line `file: why` for each that is, and with 2 if it was asked for something it
//! doesn't know or a file can't be read, which says nothing about the files.
//!
//! It opens each zone as a loader does, and fails if that takes too much memory. A loader's memory
//! never shrinks, so what is needed for a moment is gone from a phone until the page is closed.

#[cfg(not(target_arch = "wasm32"))]
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::RefCell;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::time::Instant;

use client::board;
use client::brief::{self, Brief};
use client::fits;
use client::front::{self, Start};
use client::layout;
use client::links::{Links, WANTED};
use client::needs::{ENGINE_TEXT, Shaders};
use client::numbers;
use client::pieces::{PACKS, Pieces};
use client::plants::Needs;
use client::pushed;
use client::reads::OwnSky;
use client::steeds;
use client::strict;
use client::traits::{Told, Traits};
use client::zone::{Body, Head, Zone, check_all};
use format::Shard;
use format::field::{FieldRow, Fields};
use format::solid::{SHAPES, Solid, SolidPage};
use gpu::rows::PoolSizes;
use ruzstd::encoding::CompressionLevel;

/// The most that one zone may take of a loader's memory while it opens, with the facts it sends off.
const MOST_OPENING: usize = 32_000_000;
/// What stays there for as long as the zone is open.
const MOST_KEPT: usize = 10_000_000;

/// So much a zone may take, to open and for good, if a plainer file of it lies beside it, with the usual limits: phones and low graphics
/// never get the other then, by `client::params::files_for`. One loader opens it, that of its kind, but what that took for a moment
/// stays with it. The exception goes once a front is read in parts.
const HEAVY: [usize; 2] = [64_000_000, 16_000_000];

/// Metres round a player in which a page keeps solid pages, as `AROUND` in `feet.rs`, and how many a zone may have there. The page has room
/// for 1,696 in all, a neighbour's too. With more it would load the same ones again and again.
const SOLID_ROUND: f32 = 150.0;
const MOST_SOLID: usize = 1_600;

/// The most solid pages that are wanted at once in a zone, and where: looked at every 25 m, and every 50 upwards.
fn most_solid(solid: &Solid) -> (usize, [f32; 3]) {
    let of = |p: &SolidPage| (p.kind != SHAPES).then_some((p.min, p.max));
    let boxes: Vec<_> = solid.pages.iter().enumerate().filter_map(|(i, p)| Some((i, p, of(p)?))).collect();
    let steps = |half: i32, step: usize| (-half..=half).step_by(step).map(|m| m as f32);
    let places = steps(275, 25).flat_map(|x| steps(300, 50).flat_map(move |y| steps(275, 25).map(move |z| [x, y, z])));
    let mut wanted = vec![0; solid.pages.len()];
    let mut most = (0, [0.0; 3]);
    for (n, at) in (1..).zip(places) {
        let mut count = 0;
        for (i, page, (min, max)) in &boxes {
            let far: f32 = (0..3).map(|k| (at[k] - at[k].clamp(min[k], max[k])).powi(2)).sum();
            if far > SOLID_ROUND * SOLID_ROUND {
                continue;
            }
            for page in std::iter::once(*i).chain(solid.needs(page).iter().map(|&p| p as usize)) {
                count += (wanted[page] != n) as usize;
                wanted[page] = n;
            }
        }
        if count > most.0 {
            most = (count, at);
        }
    }
    most
}

/// Whether all that is solid round a player fits into the page's memory, wherever they stand.
fn check_solid(name: &str, bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() {
        return Ok(());
    }
    let (most, [x, y, z]) = most_solid(&Solid::trusted(bytes).map_err(|e| e.to_string())?);
    println!("{name}: at most {most} solid pages round a player");
    if most > MOST_SOLID {
        return Err(format!("too many solid shapes: {most} pages within {SOLID_ROUND} m of {x}, {y}, {z}, and {MOST_SOLID} are the most"));
    }
    Ok(())
}

/// The plainer file of the zone in this file.
fn plainer(path: &Path) -> PathBuf {
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or_default();
    path.with_file_name(format!("lean_{name}"))
}

/// The most that the zone in this file may take to open, and what may stay. A plainer file only counts if it opens, and if it is of the
/// same zone: `head_of` for both.
fn limits(path: &Path, head_of: impl Fn(&Path) -> Option<Head>) -> [usize; 2] {
    let is_same = |a: Head, b: Head| {
        let [a, b] = [a, b].map(|h| [h.ground, h.spawn[0], h.spawn[1], h.spawn[2]]);
        a.iter().zip(b).all(|(a, b)| (a - b).abs() < 1.0)
    };
    let its_own = plainer(path).exists().then(|| Some(is_same(head_of(&plainer(path))?, head_of(path)?))).flatten();
    if its_own == Some(true) { HEAVY } else { [MOST_OPENING, MOST_KEPT] }
}

/// What a page knows of the zone in this file once it is open, or nothing if it doesn't open.
fn head_of(path: &Path) -> Option<Head> {
    let file = File::open(path).ok()?;
    let size = file.metadata().ok()?.len();
    let tables = std::fs::read(path.with_extension("tables")).ok();
    let (_, facts, _) = Zone::open(Box::new(OnDisk(RefCell::new(file), size)), tables.as_deref()).ok()?;
    Some(facts.head)
}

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

/// Bytes that an answer brings at once, more or less.
const COMES: usize = 64 << 10;

/// The front of a zone's file as it comes to a loader, without the coarse look: see `Front` in `loader.rs`.
fn front_comes(file: &[u8]) -> Result<Vec<u8>, String> {
    let odd = |e: format::Error| e.to_string();
    let (first, rest) = match front::way(file).map_err(odd)? {
        Some(way) => (way.hole.start, way.hole.end..way.end),
        None => (0, 0..front::front_len(file).map_err(odd)?.ok_or("the file is too short")?),
    };
    let mut bytes = file[..first].to_vec();
    for part in file[rest].chunks(COMES) {
        bytes.extend_from_slice(part);
    }
    Ok(bytes)
}

/// What a zone takes of a loader's memory: the most while it opens, and what stays. It goes step by step as
/// `open_front` in `loader.rs` does on a first visit, with every copy that stands beside another there.
/// Tells how many of the zone's tiles hold numbers.
fn check_memory(name: &str, taken: &mut Vec<[usize; 2]>) -> Result<u32, String> {
    let path = Path::new(name);
    let file = File::open(path).map_err(|e| e.to_string())?;
    let size = file.metadata().map_err(|e| e.to_string())?.len();
    let whole = std::fs::read(path).map_err(|e| e.to_string())?;
    let tables = std::fs::read(path.with_extension("tables")).map_err(|e| e.to_string())?;
    // As a server sends them, only that it packs them better.
    let tables = ruzstd::encoding::compress_to_vec(&tables[..], CompressionLevel::Fastest);
    let body = Box::new(OnDisk(RefCell::new(file), size));

    let before = NOW.load(Relaxed);
    MOST.store(before, Relaxed);
    let bytes = front_comes(&whole)?;
    let start = Start::of_cut(&bytes)?;
    let pieces = Pieces::cut(&start, PACKS)?;
    drop(bytes);
    let came = tables.clone();
    let links = Links::for_start(&came[..], &start)?;
    drop(came);
    let (zone, facts, codes) = Zone::from_start(start, body, links)?;
    let mut sent = 0;
    facts.pack(&mut |bytes| sent += bytes.len());
    let numbers = (0..facts.head.tiles).filter(|&t| facts.holds_numbers(t)).count() as u32;
    drop((facts, codes));
    let most = MOST.load(Relaxed) - before;
    let kept = NOW.load(Relaxed) - before;
    let known = zone.bytes() as usize + size_of_val(&pieces.list[..]);
    let solid = zone.solid(0)?;
    let kit = zone.kit_words().len() * 4;
    drop((zone, pieces));
    taken.push([most, kept]);

    println!(
        "{name}: takes {:.1} MB of a loader's memory to open, and keeps {:.1}; {:.1} MB of facts",
        mb(most),
        mb(kept),
        mb(sent)
    );
    // A loader closes zones by that number.
    if known > kept || known < kept / 10 * 9 {
        return Err(format!("`Zone::bytes` says {:.1} MB", mb(known)));
    }
    println!("{name}: {:.2} MB of lists go to the loaders that help", mb(kit));
    board::takes(kit)?;
    check_solid(name, &solid)?;
    let [opening, keeps] = limits(path, head_of);
    if most > opening || kept > keeps {
        let mut why = format!(
            "too much of a loader's memory: {:.0} MB to open and {:.0} to keep are the most",
            mb(opening),
            mb(keeps)
        );
        if opening < HEAVY[0] && most <= HEAVY[0] && kept <= HEAVY[1] {
            let plainer = plainer(path);
            why += &format!(". With a plainer file for phones beside it, {}, it may take that: docs/low.md", plainer.display());
        }
        return Err(why);
    }
    Ok(numbers)
}

fn mb(bytes: usize) -> f64 {
    bytes as f64 / 1e6
}

/// Phones may have one loader for all zones. The most is there when the one that takes most opens last.
fn say_all(zones: &[[usize; 2]]) {
    let kept: usize = zones.iter().map(|z| z[1]).sum();
    let more = zones.iter().map(|[most, kept]| most - kept).max();
    println!(
        "all {} in one loader: at most {:.1} MB, and it keeps {:.1}",
        zones.len(),
        mb(kept + more.unwrap_or(0)),
        mb(kept)
    );
}

/// And how many of its tiles hold numbers, and its fields of plants.
fn brief_of(path: &Path, hash: [u8; 32]) -> Result<(Brief, u32, Vec<FieldRow>), String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let size = file.metadata().map_err(|e| e.to_string())?.len();
    let tables = std::fs::read(path.with_extension("tables")).ok();
    let body = Box::new(OnDisk(RefCell::new(file), size));
    let zone = Zone::open(body, tables.as_deref());
    let (zone, facts, codes) = zone?;
    if zone.hash() != hash {
        return Err("the world was made with another version of it".into());
    }
    let all: usize = codes.iter().map(String::len).sum();
    let engine = all.saturating_sub(facts.head.text as usize);
    if engine > codes.len() * ENGINE_TEXT as usize {
        let each = engine / codes.len();
        return Err(format!("the engine's own text in a shader is {each} bytes long: raise needs::ENGINE_TEXT"));
    }
    let numbers = (0..facts.head.tiles).filter(|&t| facts.holds_numbers(t)).count() as u32;
    Ok((Brief::of(hash, &facts), numbers, facts.fields))
}

/// The tiles of a zone that no shader of low graphics reads, with what its `.traits` say of them. All of its sky counts as read.
fn unread(path: &Path) -> Result<Vec<usize>, String> {
    let file = File::open(path).map_err(|e| e.to_string())?;
    let size = file.metadata().map_err(|e| e.to_string())?.len();
    let tables = std::fs::read(path.with_extension("tables")).map_err(|e| format!("its tables: {e}"))?;
    let (_, mut facts, _) = Zone::open(Box::new(OnDisk(RefCell::new(file), size)), Some(&tables[..]))?;
    let said = path.with_extension("traits");
    let traits = Traits::read(&std::fs::read_to_string(&said).map_err(|e| format!("{}: {e}", said.display()))?)?;
    facts.stand_on(&traits.underfoot);
    facts.afar_in_low = traits.afar_in_low;
    let own = if traits.ground_in_low { Shaders::GroundAndWater } else { Shaders::Water };
    let read = own.tiles_read(&facts, OwnSky::All);
    Ok((0..read.len()).filter(|&t| read[t] == 0).collect())
}

/// Says how many blocks of the plants' maps are held at once at the fullest place. A computer has to have room for them all.
/// Phones take the nearest first, so far plants come late there.
fn maps_fit(names: &[&str], layout: &layout::Layout, fields: &[Vec<FieldRow>]) -> Result<(), String> {
    let most = fits::maps(layout, &fields.iter().map(Vec::as_slice).collect::<Vec<_>>());
    let of = most.of.iter().map(|&(k, n)| format!("{} {n}", names[k as usize])).collect::<Vec<_>>().join(", ");
    let place = format!("{} blocks of the plants' maps in zone {:?} at {:?} ({of})", most.blocks, most.cell, most.at);
    let [large, small] = [PoolSizes::LAPTOP, PoolSizes::SMALL].map(|s| s.map_blocks());
    if most.blocks > large {
        return Err(format!("{place}, and {large} fit: raise PoolSizes::field_words"));
    }
    let alone = names.iter().zip(&most.alone).map(|(name, n)| format!("{name} {n}")).collect::<Vec<_>>().join(", ");
    println!("at most {place}. {large} fit on computers, {small} on phones. Each zone alone: {alone}");
    Ok(())
}

/// Writes or checks `name.kinds` for a world.
fn write_kinds(name: &str, only_check: bool) -> Result<(), String> {
    let path = Path::new(name);
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    let (files, layout) = layout::from_world(&file)?;
    let (mut all, mut numbers, mut fields) = (Vec::new(), Vec::new(), Vec::new());
    for f in &files {
        let hash = f.hash.ok_or("a zone without a hash")?;
        let zone = path.with_file_name(format!("{}.wshard", f.name));
        let (brief, tiles, own) = brief_of(&zone, hash).map_err(|e| format!("{}: {e}", zone.display()))?;
        all.push(brief);
        numbers.push(tiles);
        fields.push(own);
    }
    let needs: Vec<_> = all.iter().map(|b| b.needs).collect();
    let names: Vec<&str> = files.iter().map(|f| f.name.as_str()).collect();
    let corners = fits::corners(&layout, &needs, &names);
    corners.warnings.iter().for_each(|w| println!("WARNING: {w}"));
    if let Some(said) = corners.refused {
        return Err(said);
    }
    let whole: Vec<u32> = all.iter().map(|b| b.whole).collect();
    let has = names.iter().zip(&whole).filter(|(_, n)| **n > 0);
    has.for_each(|(name, &n)| println!("{name}: {n} tiles of a picture that lies whole on the card, {:.1} MB", fits::whole_mb(n)));
    fits::wholes(&layout, &whole, &names).iter().for_each(|w| println!("WARNING: {w}"));
    // The page would say so only when somebody opens it, or leave out what has no room.
    // A phone leaves out the models of the farthest, which is no reason to refuse the world for all.
    let [large, phone] = [PoolSizes::LAPTOP, PoolSizes::IPHONE].map(|s| fits::crowded(&layout, &needs, &client::needs::budgets(None, &s)));
    phone.iter().filter(|w| !large.contains(w)).for_each(|w| println!("WARNING: on phones {w}"));
    let crowded = large;
    if !crowded.is_empty() {
        return Err(format!(
            "neighbours need more than there is room for: {}",
            crowded.join("; ")
        ));
    }
    maps_fit(&files.iter().map(|f| f.name.as_str()).collect::<Vec<_>>(), &layout, &fields)?;
    let briefs: Vec<&Brief> = all.iter().collect();
    fits::rows_of_all(&layout, &briefs)?.iter().for_each(|w| println!("WARNING: {w}"));
    let crowds = [fits::nearly_all_parts(&layout, &briefs), fits::numbers_at_corners(&layout, &numbers, &names, PoolSizes::LAPTOP.numbers)];
    crowds.iter().flatten().for_each(|w| println!("WARNING: {w}"));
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

/// Texts that a world has in one file, those of all its zones. `strict` says what may be in them.
const TEXTS: [&str; 5] = ["traits", "winds", "water", "carries", "map"];

/// The head of `world.traits`: where people meet, and whom one can be, each with a place that stays. It is written by hand
/// in `world.head` beside the world file. Heroes of zones that aren't in there come last, by their names, so that
/// the order of the zones changes nothing. The same for the mounts that zones bring.
fn head(world: &Path, zones: &[&str], grid: &str) -> Result<String, String> {
    let from = world.with_extension("head");
    let said = std::fs::read_to_string(&from).unwrap_or_else(|_| {
        println!("no {}: nobody meets anywhere, and the heroes are in the order of their names", from.display());
        "world 1\nhero spirit\n".into()
    });
    let odd = |e: String| format!("{}: {e}", from.display());
    let told = Told::read(&said).map_err(odd)?;
    let mut all = told.heroes;
    if all.first().is_none_or(|h| h != "spirit") {
        return Err(odd("its first hero has to be the spirit".into()));
    }
    if let Some(twice) = all.iter().enumerate().find(|(i, h)| all[..*i].contains(h)) {
        return Err(odd(format!("{} is in it twice", twice.1)));
    }
    if let Some(home) = told.home.as_ref().filter(|h| !zones.contains(&&h[..])) {
        return Err(odd(format!("people meet in {home}, and the world has no such zone")));
    }
    // What lives in the zones, and what they ride: a name, the zone, and whether it is a mount.
    let mut lives: Vec<(String, &str, bool)> = Vec::new();
    let mut heroes: Vec<(String, String)> = Vec::new();
    let mut called: Vec<(String, &str)> = Vec::new();
    for zone in zones {
        let text = |end: &str| std::fs::read_to_string(world.with_file_name(format!("{zone}.{end}"))).ok();
        // What is wrong with them is said where all of them is read.
        let own = text("traits").and_then(|t| Traits::read(&t).ok()).unwrap_or_default();
        // One hero may live in several zones, if all of them call that hero the same: then it is one body and one file.
        let hero = own.hero.map(|h| (h.name.clone(), false, Some(h.text)));
        for (name, rides, text) in hero.into_iter().chain(own.mounts.into_iter().map(|m| (m.name, true, None))) {
            if text.is_some() && heroes.iter().any(|h| h.0 == name && Some(&h.1) == text.as_ref()) {
                continue;
            }
            if let Some((_, other, _)) = lives.iter().find(|l| l.0 == name) {
                return Err(format!("{zone} and {other} both bring {name}.wshero: give one of them another name"));
            }
            heroes.extend(text.map(|t| (name.clone(), t)));
            lives.push((name, zone, rides));
        }
        let winds = text("winds").and_then(|t| touch::Winds::read(&t).ok());
        called.extend(winds.iter().flat_map(|w| w.mounts()).map(|m| (m.name.clone(), *zone)));
    }
    let mut mounts = told.mounts;
    if let Some(twice) = mounts.iter().enumerate().find(|(i, m)| mounts[..*i].contains(m) || all.contains(m)) {
        return Err(odd(format!("{} is in it twice", twice.1)));
    }
    if let Some(known) = mounts.iter().find(|m| steeds::is_known(m)) {
        return Err(odd(format!("every page has a {known} already: take the line out")));
    }
    let brings = |name: &str| lives.iter().any(|l| l.2 && l.0 == name);
    if let Some((name, zone)) = called.iter().find(|c| !steeds::is_known(&c.0) && !brings(&c.0)) {
        return Err(format!("{zone} calls for a {name}, and no zone brings one: its zone.mount() has to say what it is like"));
    }
    for (all, what, most) in [(&mut all, false, net::heroes::MOST_HEROES), (&mut mounts, true, net::heroes::MOST_MOUNTS)] {
        let mut new: Vec<String> = lives.iter().filter(|l| l.2 == what && !all.contains(&l.0)).map(|l| l.0.clone()).collect();
        new.sort();
        if !new.is_empty() {
            println!("not in {}, so they come last: {}", from.display(), new.join(" "));
        }
        all.extend(new);
        if all.len() > most {
            return Err(odd(format!("{} {}, and {most} are the most", all.len(), if what { "mounts" } else { "heroes" })));
        }
    }
    let home = told.home.map_or(String::new(), |h| format!("home {h}\n"));
    // What only the page's scripts read, as how long the music of the roads is.
    let rest = |l: &&str| !["world", "home", "hero", "mount", "grid", "zone"].contains(&l.split(' ').next().unwrap_or_default());
    let rest: String = said.lines().skip(1).filter(rest).filter(|l| !l.trim().is_empty()).map(|l| format!("{l}\n")).collect();
    let lines = |what: &str, all: &[String]| all.iter().map(|h| format!("{what} {h}\n")).collect::<String>();
    Ok(format!("world 1\n{home}{rest}{}{}grid {grid}\n", lines("hero", &all), lines("mount", &mounts)))
}

/// `net::heroes::grid`: the same number for the same zones in the same cells, whatever is in the zones.
fn grid(zones: &[&str], places: &[layout::Place]) -> String {
    let line = |p: &layout::Place| format!("{} {} {}\n", p.cell[0], p.cell[1], zones[p.kind as usize]);
    let mut all: Vec<String> = places.iter().map(line).collect();
    all.sort();
    format::hash16(all.concat().as_bytes())[..4].iter().map(|b| format!("{b:02x}")).collect()
}

/// The engine begins in the middle of the world, and the menu in the zone that `home` names. So that one has to stand there.
fn begins_at_home(head: &str, middle: Option<&str>) -> Result<(), String> {
    match (Told::read(head)?.home, middle) {
        (Some(home), Some(middle)) if home != middle => {
            Err(format!("people meet in {home}, and in the middle of the world, where one begins, stands {middle}: say that one in world.head, or lay the world out again"))
        }
        (Some(home), None) => Err(format!("people meet in {home}, and no zone stands in the middle of the world, where one begins")),
        _ => Ok(()),
    }
}

/// Writes or checks `name.traits`, `name.winds`, `name.water`, `name.carries` or `name.map` for a world: those of all its zones that have any, each with its
/// name before it. The winds have the loose things too.
fn write_texts(name: &str, what: &str, only_check: bool) -> Result<(), String> {
    let path = Path::new(name);
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    let to = path.with_extension(what);
    let mut out = String::new();
    let mut silent = Vec::new();
    let (zones, places) = layout::from_world(&file)?;
    if what == "traits" {
        let names: Vec<&str> = zones.iter().map(|f| &f.name[..]).collect();
        out = head(path, &names, &grid(&names, &places.places))?;
        let middle = places.places.iter().find(|p| p.cell == [0, 0]);
        begins_at_home(&out, middle.map(|p| &zones[p.kind as usize].name[..]))?;
    }
    for f in zones {
        let from = |end: &str| path.with_file_name(format!("{}.{end}", f.name));
        let said = |end: &str, e: String| format!("{}: {e}", from(end).display());
        let own = std::fs::read_to_string(from(what)).ok();
        let loose = std::fs::read_to_string(from("loose")).ok();
        let loose = loose.filter(|_| what == "winds");
        if own.is_none() && loose.is_none() {
            silent.push(f.name);
            continue;
        }
        let own = own.unwrap_or_else(|| "winds 1\n".into());
        if let Some(e) = strict::fault(what, &own) {
            return Err(said(what, e));
        }
        out += &format!("zone {}\n{own}", f.name);
        if let Some(text) = loose {
            if let Some(e) = strict::fault("loose", &text) {
                return Err(said("loose", e));
            }
            let body = std::fs::read(from("wshard")).map_err(|e| said("wshard", e.to_string()))?;
            let mut start = Start::read(&body)?;
            let found = pushed::look_up(&text, &mut start, &body);
            out += &found.map_err(|e| said("loose", e))?;
        }
    }
    if what == "winds" {
        touch::Loose::read_all(&out)?;
    }
    // The page asks for this one at the start, whatever is in it, and `wshard` writes one for every zone.
    let is_needed = what == "traits";
    if is_needed && !silent.is_empty() {
        println!("no .traits, so without light of their own: {}. `wshard traits` writes them", silent.join(" "));
    }
    let old = std::fs::read_to_string(&to).ok();
    if old.as_ref() == Some(&out) || old.is_none() && out.is_empty() && !is_needed {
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

/// A zone whose trees hide a coarser crown inside the full one says so, `zone.mustHave('hides')`. Its file has to say up to where: see `format::batch::SHOWN`. Without it every picture comes out right and costs about a third
/// more leaves, so nobody would notice that a new cook lost it.
fn says_what_it_hides(zone: &str, must: &[String], file: &[u8]) -> Result<(), String> {
    if !must.iter().any(|m| m == "hides") {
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

/// `name.traits` beside a zone's file, if it is there.
fn traits_of(path: &Path) -> Result<Traits, String> {
    match std::fs::read_to_string(path.with_extension("traits")) {
        Ok(text) => Traits::read(&text).map_err(|e| format!("its .traits: {e}")),
        Err(_) => Ok(Traits::default()),
    }
}

/// What `name.traits` says of fields goes by their seeds. If the zone's file has no such field, the two were made of different
/// sources, and a meadow would thin out too near without a word.
fn says_of_its_own_fields(said: &[(u32, Needs)], shard: &Shard) -> Result<(), String> {
    let (materials, spaces) = (shard.materials.len() as u32, shard.spaces.len() as u32);
    let fields = Fields::parse(shard.fields, materials, spaces).map_err(|e| e.to_string())?;
    match said.iter().find(|s| !fields.rows.iter().any(|f| f.seed == s.0)) {
        Some((seed, _)) => Err(format!("its .traits are of another build: it has no field with the seed {seed}")),
        None => Ok(()),
    }
}

fn write(name: &str, only_check: bool) -> Result<(), String> {
    let path = Path::new(name);
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    // Both kinds of files: see `front.rs`.
    let mut start = Start::read(&file)?;
    check_all(&file)?;
    let own = traits_of(path)?;
    says_what_it_hides(&path.display().to_string(), &own.must, &file)?;
    let to = path.with_extension("tables");
    let old = std::fs::read(&to).unwrap_or_default();
    let began = Instant::now();
    says_of_its_own_fields(&own.fields, &start.shard()?)?;
    let mut links = Links::of(&mut start, &file)?;
    links.dark = dark_of(&path.with_extension("shade"), &file, &start.shard()?)?;
    if own.must.iter().any(|m| m == "shade") && !links.dark.iter().any(|d| *d != 0) {
        return Err("nothing in it loses light in shade, and its zone.ts says that something must: make its .shade file first".into());
    }
    let out = links.to_bytes(&start.hash);
    if old == out {
        println!("{}: still right", to.display());
        return Ok(());
    }
    if only_check {
        return Err("its tables are missing, or of another file or program: make them anew".into());
    }
    if Links::for_start(&old[..], &start).is_ok() {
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

/// What a file beside a zone's is, if it is one of the small ones.
fn small(name: &str) -> Option<&str> {
    let (_, what) = name.rsplit_once('.')?;
    (what == "loose" || what == "wshero" || TEXTS.contains(&what)).then_some(what)
}

/// A file that comes with a zone, before anything of it goes into a world.
fn check_small(path: &Path, what: &str) -> Result<(), String> {
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    let fault = if what == "wshero" {
        hero::strict::fault(&bytes)
    } else {
        String::from_utf8(bytes).map_or(Some("it isn't text".into()), |text| strict::fault(what, &text))
    };
    fault.map_or(Ok(()), Err)
}

/// Whether there is anything to be done with a file of this name.
fn is_known(name: &str, only_check: bool) -> bool {
    small(name).is_some() || name.ends_with(".wshard") || name.ends_with(".wsworld") || only_check && name.ends_with(".wasm")
}

/// Every hero and mount beside a world. Names all that are wrong.
fn check_heroes(world: &str) -> Result<(), String> {
    let folder = Path::new(world).parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    let mut faults = Vec::new();
    for file in std::fs::read_dir(folder).map_err(|e| e.to_string())? {
        let path = file.map_err(|e| e.to_string())?.path();
        if path.extension().is_some_and(|e| e == "wshero") {
            faults.extend(check_small(&path, "wshero").err().map(|e| format!("{}: {e}", path.display())));
        }
    }
    faults.sort();
    if faults.is_empty() { Ok(()) } else { Err(faults.join("\n")) }
}

fn main() {
    let mut names: Vec<String> = std::env::args().skip(1).collect();
    let only_check = names.first().is_some_and(|n| n == "check");
    if only_check {
        names.remove(0);
    }
    if names.len() == 2 && names[0] == "unread" {
        match unread(Path::new(&names[1])) {
            Ok(list) => list.iter().for_each(|t| println!("{t}")),
            Err(e) => {
                eprintln!("{}: {e}", names[1]);
                std::process::exit(1);
            }
        }
        return;
    }
    if names.is_empty() {
        eprintln!("tables <file.wshard> ... [file.wsworld]");
        eprintln!("tables check [client_bg.wasm] <file.wshard> ... [file.wsworld]");
        eprintln!("tables <file.traits, .winds, .water, .loose, .carries, .map or .wshero> ...");
        std::process::exit(2);
    }
    for name in &names {
        if !is_known(name, only_check) {
            eprintln!("{name}: nobody knows what to do with such a file");
            std::process::exit(2);
        }
        if let Err(e) = File::open(name) {
            eprintln!("{name}: {e}");
            std::process::exit(2);
        }
    }
    let mut failed = false;
    let (mut taken, mut tiles) = (Vec::new(), Vec::new());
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
            .and_then(|()| check_heroes(name))
        } else if let Some(what) = small(name) {
            check_small(Path::new(name), what)
        } else {
            let numbers = write(name, only_check).and_then(|()| check_memory(name, &mut taken));
            numbers.map(|n| tiles.push((name.clone(), n)))
        };
        if let Err(e) = result {
            eprintln!("{name}: {e}");
            failed = true;
        }
    }
    if taken.len() > 1 {
        say_all(&taken);
    }
    // A phone's pool is smaller, and draws fewer of the fine tiles.
    if !tiles.is_empty() {
        match numbers::fit(&tiles, PoolSizes::LAPTOP.numbers) {
            Ok(said) => println!("{said}"),
            Err(e) => {
                eprintln!("{e}");
                failed = true;
            }
        }
    }
    std::process::exit(failed as i32);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_head_has_a_number_for_every_mount_that_a_zone_brings() {
        let folder = std::env::temp_dir().join(format!("wshard-mounts-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let put = |name: &str, text: &str| std::fs::write(folder.join(name), text).unwrap();
        let head = || head(&folder.join("world.wsworld"), &["mill", "shore"], "1f");
        put("world.head", "world 1\nhome mill\nhero spirit\nmount zebra\n");
        put("mill.traits", "traits 1\nhero miller Miller\nmount dragon like ship\n");
        put("mill.winds", "winds 1\nmount dragon 0 0 0 1\nmount horse 1 0 0 0\n");
        put("shore.traits", "traits 1\nmount zebra like horse\n");
        assert_eq!(head().unwrap(), "world 1\nhome mill\nhero spirit\nhero miller\nmount zebra\nmount dragon\ngrid 1f\n");
        put("shore.winds", "winds 1\nmount unicorn 1 0 0 0\n");
        assert!(head().unwrap_err().contains("shore calls for a unicorn, and no zone brings one"));
        put("shore.winds", "winds 1\n");
        put("shore.traits", "traits 1\nmount dragon like boat\n");
        assert!(head().unwrap_err().contains("both bring dragon.wshero"));
        put("shore.traits", "traits 1\nmount miller like boat\n");
        assert!(head().unwrap_err().contains("both bring miller.wshero"));
        // One hero may live in several zones, and then the head has them once. Called something else they aren't the same.
        put("shore.traits", "traits 1\nhero miller Miller\nmount zebra like horse\n");
        assert_eq!(head().unwrap(), "world 1\nhome mill\nhero spirit\nhero miller\nmount zebra\nmount dragon\ngrid 1f\n");
        put("shore.traits", "traits 1\nhero miller Baker\n");
        assert!(head().unwrap_err().contains("both bring miller.wshero"));
        put("world.head", "world 1\nhome mill\nhero spirit\nmount horse\n");
        assert!(head().is_err());
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_zone_with_more_solid_pages_than_fit_round_a_player_is_refused() {
        use bytemuck::Zeroable;
        use format::solid::{SolidHead, VERSION};
        // Boxes of one metre in one place, and as many again 400 m off: nobody has both round them.
        let of = |there: u32, off: u32| {
            let box_at = |x: f32| SolidPage { min: [x, 0.0, 0.0], max: [x + 1.0, 1.0, 1.0], ..Zeroable::zeroed() };
            let pages: Vec<SolidPage> = (0..there + off).map(|i| box_at(if i < there { -200.0 } else { 200.0 })).collect();
            let head = SolidHead { version: VERSION, pages: pages.len() as u32, ..Zeroable::zeroed() };
            [bytemuck::bytes_of(&head), bytemuck::cast_slice(&pages)].concat()
        };
        let most = MOST_SOLID as u32;
        assert_eq!(check_solid("mill", &[]), Ok(()), "none at all");
        assert_eq!(check_solid("mill", &of(most, most)), Ok(()));
        assert!(check_solid("mill", &of(1, most + 1)).unwrap_err().contains("too many solid shapes: 1601 pages"));
    }

    #[test]
    fn one_begins_where_people_meet() {
        let of = |head: &str, middle| begins_at_home(head, middle);
        assert_eq!(of("world 1\nhome mill\nhero spirit\n", Some("mill")), Ok(()));
        assert_eq!(of("world 1\nhero spirit\n", Some("mill")), Ok(()), "nobody meets anywhere");
        assert!(of("world 1\nhome mill\nhero spirit\n", Some("shore")).unwrap_err().contains("stands shore"));
        assert!(of("world 1\nhome mill\nhero spirit\n", None).is_err());
    }

    #[test]
    fn it_knows_what_it_is_given() {
        for name in ["mill.traits", "mill.winds", "mill.water", "mill.loose", "mill.carries", "mill.map", "a/miller.wshero", "lean_mill.wshard", "world.wsworld"] {
            assert!(is_known(name, false) && is_known(name, true), "{name}");
        }
        for name in ["mill", "mill.wslife", "mill.map.txt", "mill.traits/", ""] {
            assert!(!is_known(name, false), "{name}");
        }
        assert!(is_known("client_bg.wasm", true) && !is_known("client_bg.wasm", false));
    }

    #[test]
    fn a_zone_may_take_more_only_beside_its_plainer_file() {
        let folder = std::env::temp_dir().join(format!("tables-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        // A stand-in for the zone files: the first letter is where the zone begins, and no letter is no zone.
        let head = |path: &Path| {
            let first = f32::from(*std::fs::read(path).ok()?.first()?);
            Some(Head { spawn: [first, 0.0, 0.0], ..Default::default() })
        };
        let of = |name: &str| limits(&folder.join(name), head);
        for name in ["town.wshard", "town-quarter.wshard", "old-town.wshard"] {
            std::fs::write(folder.join(name), "town").unwrap();
        }
        let usual = [MOST_OPENING, MOST_KEPT];
        assert_eq!([of("town.wshard"), of("lean_town.wshard"), of("town-quarter.wshard")], [usual; 3]);
        let plainer = folder.join("lean_town.wshard");
        std::fs::write(&plainer, "").unwrap();
        assert_eq!(of("town.wshard"), usual, "an empty file is none");
        std::fs::write(&plainer, "mill").unwrap();
        assert_eq!(of("town.wshard"), usual, "the plainer file of another zone");
        std::fs::write(&plainer, "town, but plainer").unwrap();
        assert_eq!(of("town.wshard"), [64_000_000, 16_000_000]);
        assert_eq!([of("lean_town.wshard"), of("town-quarter.wshard"), of("old-town.wshard")], [usual; 3]);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
