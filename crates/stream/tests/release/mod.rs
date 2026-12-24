//! The zone files of a release, in either form, as shards that a test can look into.
//! NO_JUMPS_WORLD=/path/world.wsworld names the world; its zone files lie beside it.
//! NO_JUMPS_ZONES=glowfen,village takes only those, where not all ten fit on the disk or into the time.

use format::types::codec_id;
use format::write::{PackedSegment, ShardParts, segment_runs};
use format::zone::today::Today;
use format::{PAGE_SIZE, Shard, world::World};
use std::path::PathBuf;

/// Bytes of a shard, on a boundary that its records need.
pub struct File {
    words: Vec<u128>,
    len: usize,
    /// What the world must know the file as.
    root_hash: [u8; 32],
}

impl File {
    fn of(bytes: &[u8]) -> Self {
        let mut words = vec![0; bytes.len().div_ceil(16)];
        bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(bytes);
        Self { words, len: bytes.len(), root_hash: [0; 32] }
    }
    pub fn bytes(&self) -> &[u8] {
        &bytemuck::cast_slice(&self.words)[..self.len]
    }
    pub fn shard(&self) -> Shard<'_> {
        Shard::parse(self.bytes()).unwrap()
    }
}

/// The shard that a zone file stands for: its pages as the game's own reader makes them, stored as they are.
/// The texture tiles are left empty, since nothing here looks at them.
fn unpacked(zone: &[u8]) -> File {
    let open = || Today::open(&mut reader(zone), zone.len() as u64).unwrap();
    let (front, today) = open();
    let shard = Shard::parse_front(bytemuck::cast_slice(&front)).unwrap();
    let pages: Vec<_> = shard.tables.pages.iter().copied().collect();
    let runs = segment_runs(&pages);
    let make = |runs: &[std::ops::Range<usize>]| {
        let mut today = open().1;
        let mut page = Box::new([0u32; PAGE_SIZE / 4]);
        let each = runs.iter().map(|run| {
            let mut stored = Vec::with_capacity(run.len() * PAGE_SIZE);
            for p in run.clone() {
                let made = today.page(p as u32, &mut reader(zone), &mut page);
                made.unwrap_or_else(|e| panic!("page {p}: {e}"));
                stored.extend_from_slice(bytemuck::cast_slice(&page[..]));
            }
            PackedSegment { stored, codec: codec_id::RAW, page_count: run.len() as u16, tier: pages[run.start].tier }
        });
        each.collect::<Vec<_>>()
    };
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get().min(4));
    let segments = std::thread::scope(|s| {
        let parts = runs.chunks(runs.len().div_ceil(threads).max(1));
        let parts: Vec<_> = parts.map(|part| s.spawn(|| make(part))).collect();
        parts.into_iter().flat_map(|p| p.join().unwrap()).collect()
    });
    let mut parts = ShardParts::of_tables(&shard).unwrap();
    parts.segments = segments;
    let tiles: Vec<u32> = (0..today.head.tiles).collect();
    let empty = |t: &[u32]| {
        PackedSegment { stored: vec![0; t.len() * PAGE_SIZE], codec: codec_id::RAW, page_count: t.len() as u16, tier: 0 }
    };
    parts.tile_segments = tiles.chunks(4).map(empty).collect();
    let solid = (0..today.pieces().len() as u32).map_while(|p| today.solid_piece(p));
    for p in solid {
        let e = today.pieces()[p as usize].entry;
        parts.solid_pages.extend_from_slice(&zone[e.offset as usize..][..e.len as usize]);
    }
    File { root_hash: today.head.root_hash, ..File::of(&parts.write().unwrap()) }
}

fn reader(file: &[u8]) -> impl FnMut(u64, &mut [u8]) -> Result<(), String> + '_ {
    |at, out| {
        let from = file.get(at as usize..).and_then(|b| b.get(..out.len()));
        out.copy_from_slice(from.ok_or("the file ends too early")?);
        Ok(())
    }
}

/// The world's file, and the numbers and names of the zones in it that a test is to take.
pub fn world() -> (PathBuf, Vec<u8>, Vec<(usize, String)>) {
    let path = std::env::var_os("NO_JUMPS_WORLD").expect("set NO_JUMPS_WORLD to world.wsworld");
    let path = PathBuf::from(path);
    let file = std::fs::read(&path).unwrap();
    let w = World::parse(&file).unwrap();
    assert_eq!(w.shards.len(), 10);
    let name = |n: &[u8]| std::str::from_utf8(n).unwrap().trim_end_matches('\0').to_owned();
    let mut zones: Vec<_> = w.shards.iter().map(|z| name(&z.name)).enumerate().collect();
    if let Ok(only) = std::env::var("NO_JUMPS_ZONES") {
        let only: Vec<_> = only.split(',').collect();
        for o in &only {
            assert!(zones.iter().any(|(_, z)| z == o), "no zone is called {o}");
        }
        zones.retain(|(_, z)| only.contains(&z.as_str()));
        println!("ONLY {} of the ten zones: {only:?}", zones.len());
    }
    (path, file, zones)
}

/// Reads the zone `name` beside the world at `path` and checks that it is the one the world knows.
pub fn zone(path: &std::path::Path, name: &str, root_hash: &[u8; 32]) -> File {
    let raw = File::of(&std::fs::read(path.with_file_name(format!("{name}.wshard"))).unwrap());
    let old = Shard::parse(raw.bytes()).ok().map(|s| s.root.header.root_hash);
    let file = match old {
        Some(root_hash) => File { root_hash, ..raw },
        None => unpacked(raw.bytes()),
    };
    assert_eq!(&file.root_hash, root_hash, "{name} is another file than the world's");
    file
}
