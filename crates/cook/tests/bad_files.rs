//! Damaged files are an error or harmless, never a crash. Every hash is made right again after
//! the damage: a bug in the cook would be hashed too, so the checks behind the hashes have to
//! hold on their own.

use ::cook::wspack::{IDENTITY, Kind, PackBuilder};
use ::cook::{Layout, Options, cook, cook_world};
use format::world::World;
use format::zone::Blocks;
use format::{
    ChunkEntry, Header, NearPoint, PAGE_SIZE, Page, PageEntry, PageHeader, PageLimits, Segment, Shard,
    check_page, hash16, page_kind, tag,
};
use std::mem::size_of;
use std::panic::{AssertUnwindSafe, catch_unwind};

/// Land with a texture on it and a wood of small trees, so that a file has every kind of page.
fn zone() -> Vec<u8> {
    zone_by(&Options::default())
}
fn zone_by(options: &Options) -> Vec<u8> {
    let mut b = PackBuilder::new("bad", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let n = 40u32;
    let (mut pos, mut tris) = (Vec::new(), Vec::new());
    for z in 0..=n {
        for x in 0..=n {
            let at = |v: u32| (v as f32 / n as f32 - 0.5) * 500.0;
            pos.push([at(x), ((x * 7 + z * 3) % 5) as f32 * 0.8, at(z)]);
        }
    }
    for z in 0..n {
        for x in 0..n {
            let at = |x: u32, z: u32| z * (n + 1) + x;
            let (a, b, c, d) = (at(x, z), at(x + 1, z), at(x, z + 1), at(x + 1, z + 1));
            tris.extend([[a, c, d], [a, d, b]]);
        }
    }
    let land = b.mesh("land", &pos, &tris, &vec![[0.3, 0.5, 0.2, 1.0]; pos.len()]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let (mut pos, mut tris) = (Vec::new(), Vec::new());
    let sides = 24u32;
    for ring in 0..12u32 {
        for k in 0..sides {
            let a = k as f32 / sides as f32 * std::f32::consts::TAU;
            let r = 1.6 - ring as f32 * 0.12 + ((ring + k) % 2) as f32 * 0.2;
            pos.push([a.cos() * r, ring as f32 * 0.7, a.sin() * r]);
        }
    }
    for ring in 0..11 {
        for k in 0..sides {
            let at = |ring: u32, k: u32| ring * sides + k % sides;
            let (a, b, c, d) = (at(ring, k), at(ring, k + 1), at(ring + 1, k), at(ring + 1, k + 1));
            tris.extend([[a, c, d], [a, d, b]]);
        }
    }
    let tree = b.mesh("tree", &pos, &tris, &vec![[0.1, 0.4, 0.1, 1.0]; pos.len()]);
    let wood: Vec<[f32; 12]> = (0..150)
        .map(|i| {
            let mut to = IDENTITY;
            (to[3], to[7], to[11]) = ((i % 15) as f32 * 30.0 - 210.0, 2.0, (i / 15) as f32 * 40.0 - 180.0);
            to
        })
        .collect();
    b.place(tree, 0, Kind::Tree, &wood);
    cook(&b.finish(), options).expect("cooks").file
}

/// The same numbers every time.
struct Dice(u64);
impl Dice {
    fn roll(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: usize) -> usize {
        (self.roll() % n.max(1) as u64) as usize
    }
    /// Overwrites 1, 2 or 4 bytes somewhere in `bytes`, mostly with a number that is likely to
    /// be one too many. Says what it did.
    fn harm(&mut self, bytes: &mut [u8], from: usize) -> String {
        if bytes.is_empty() {
            return "nothing".into();
        }
        let wide = [1, 2, 4, 4][self.below(4)].min(bytes.len());
        let at = self.below(bytes.len() / wide) * wide;
        let mut was = [0; 4];
        was[..wide].copy_from_slice(&bytes[at..at + wide]);
        let was = u32::from_le_bytes(was);
        let odd = [0, 1, 0xff, 0xffff, u32::MAX, u32::MAX - 1, 0x7fff_ffff, 0x8000_0000, 0x7f80_0000, 0x7fc0_0000];
        let new = match self.below(5) {
            0 => was.wrapping_add(1),
            1 => was.wrapping_sub(1),
            2 => was ^ (1 << self.below(8 * wide)),
            3 => self.roll() as u32,
            _ => odd[self.below(odd.len())],
        };
        bytes[at..at + wide].copy_from_slice(&new.to_le_bytes()[..wide]);
        format!("{wide} bytes at {}: {was:#x} to {new:#x}; ", from + at)
    }
}

/// Makes the hashes right: of each chunk that is still inside the file, then of the root.
fn hash_again(file: &mut [u8]) {
    let head = size_of::<Header>();
    let len = u32::from_le_bytes([file[12], file[13], file[14], file[15]]) as usize;
    if len < head || len > file.len() || !(len - head).is_multiple_of(size_of::<ChunkEntry>()) {
        return;
    }
    for at in (head..len).step_by(size_of::<ChunkEntry>()) {
        let entry = at..at + size_of::<ChunkEntry>();
        let mut c: ChunkEntry = bytemuck::pod_read_unaligned(&file[entry.clone()]);
        let from = c.offset.get() as usize;
        if let Some(bytes) = from.checked_add(c.len as usize).and_then(|to| file.get(from..to)) {
            c.hash = hash16(bytes);
            file[entry].copy_from_slice(bytemuck::bytes_of(&c));
        }
    }
    let mut h = blake3::Hasher::new();
    h.update(&file[..head - 32]).update(&[0; 32]).update(&file[head..len]);
    file[head - 32..head].copy_from_slice(h.finalize().as_bytes());
}

fn limits(s: &Shard) -> PageLimits {
    PageLimits {
        groups: s.root.header.group_count,
        materials: s.materials.len() as u32,
        spaces: s.spaces.len() as u32,
        models: s.tables.models.len() as u32,
        movers: s.movers.len() as u32,
    }
}

/// Follows everything a page points to, as a shader would.
fn walk_page(bytes: &[u8], kind: u8) -> u64 {
    let mut sum = 0u64;
    if kind == page_kind::NEAR {
        sum += Page::parse_near(bytes).expect("checked").len() as u64;
    } else if kind == page_kind::INSTANCES {
        let (runs, list) = Page::parse_instances(bytes).expect("checked");
        for r in runs {
            sum += list[r.first as usize..][..r.count as usize].len() as u64;
        }
    } else {
        let p = Page::parse(bytes).expect("checked");
        for c in p.clusters {
            let points = &p.points[c.first_point as usize..][..c.point_count as usize];
            for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                for &v in &t[..3] {
                    sum += p.points[points[v as usize].target() as usize].target() as u64;
                }
            }
        }
    }
    sum
}

/// Reads a file to the end. `true` if nothing in it was refused.
fn read(file: &[u8]) -> bool {
    let Ok(s) = Shard::parse(file) else { return false };
    for g in s.tables.groups.iter() {
        for &o in s.tables.parents(g).iter().chain(s.tables.children(g)) {
            assert!(o < s.root.header.group_count, "an edge leads out of the table");
        }
    }
    for m in s.tables.models {
        s.tables.roots(m).iter().for_each(|&g| assert!(s.tables.groups.get(g).is_some()));
    }
    for t in s.far.triangles() {
        let points = s.far.points();
        format::world::unpack_far_triangle(*t).0.iter().for_each(|&v| {
            s.far.position(&points[v as usize]);
        });
    }
    let tiles = s.decode_all_tiles().is_ok();
    let Ok(pages) = s.decode_all_pages() else { return false };
    let l = limits(&s);
    let mut good = tiles;
    for (i, (bytes, entry)) in pages.chunks(PAGE_SIZE).zip(s.tables.pages.iter()).enumerate() {
        match check_page(bytes, i as u32, entry, &l) {
            Ok(()) => _ = std::hint::black_box(walk_page(bytes, entry.kind)),
            Err(_) => good = false,
        }
    }
    good
}

/// Runs `one` on many damaged copies. Both outcomes must happen, or it tested nothing.
fn many(what: &str, rounds: usize, mut one: impl FnMut(&mut Dice, &mut String) -> bool) {
    let mut dice = Dice(0x9e37_79b9_7f4a_7c15);
    let (mut good, mut refused) = (0, 0);
    for round in 0..rounds {
        let mut did = String::new();
        match catch_unwind(AssertUnwindSafe(|| one(&mut dice, &mut did))) {
            Ok(true) => good += 1,
            Ok(false) => refused += 1,
            Err(_) => panic!("{what}, round {round}: it crashed after {did}"),
        }
    }
    println!("{what}: {refused} of {rounds} refused, {good} harmless");
    assert!(good > 0 && refused > 0, "{what}: {good} harmless, {refused} refused");
}

#[test]
fn damaged_zones_never_crash() {
    let file = zone();
    assert!(read(&file), "the whole file is good");
    let s = Shard::parse(&file).expect("reads");
    let kinds: Vec<u8> = s.tables.pages.iter().map(|p| p.kind).collect();
    for k in [page_kind::GEOMETRY, page_kind::INSTANCES] {
        assert!(kinds.contains(&k), "no page of kind {k}");
    }
    let head = size_of::<Header>();
    let root = s.root.header.root_len as usize;
    let chunks: Vec<_> = s.root.chunks.iter().map(|c| (c.offset.get() as usize, c.len as usize)).collect();

    many("header and chunk table", 2_000, |dice, did| {
        let mut bad = file.clone();
        let part = if dice.below(2) == 0 { 0..head } else { head..root };
        *did += &dice.harm(&mut bad[part.clone()], part.start);
        hash_again(&mut bad);
        read(&bad)
    });
    many("records", 4_000, |dice, did| {
        let mut bad = file.clone();
        for _ in 0..1 + dice.below(3) {
            let (at, len) = chunks[dice.below(chunks.len())];
            *did += &dice.harm(&mut bad[at..at + len], at);
        }
        hash_again(&mut bad);
        read(&bad)
    });

    // Packed bytes, with the segment's own hash made right too.
    let table = s.root.find(tag::SEGS, 1).or(s.root.find(tag::SEGS, 0)).expect("segments");
    let (at, n) = (table.offset.get() as usize, table.count as usize);
    many("packed pages", 1_000, |dice, did| {
        let mut bad = file.clone();
        let entry = at + dice.below(n) * size_of::<Segment>();
        let entry = entry..entry + size_of::<Segment>();
        let mut seg: Segment = bytemuck::pod_read_unaligned(&bad[entry.clone()]);
        let from = seg.offset.get() as usize;
        *did += &dice.harm(&mut bad[from..from + seg.stored as usize], from);
        seg.hash = hash16(&bad[from..from + seg.stored as usize]);
        bad[entry].copy_from_slice(bytemuck::bytes_of(&seg));
        hash_again(&mut bad);
        read(&bad)
    });

    // Unpacked pages: what check_page lets through can be followed.
    let mut pages = s.decode_all_pages().expect("unpacks");
    let mut entries: Vec<_> = s.tables.pages.iter().copied().collect();
    // Only authors' shaders need NEAR pages, so one is made here.
    let count = 700;
    let (page, head) = (entries.len() as u32, size_of::<PageHeader>());
    let near = PageHeader {
        kind: page_kind::NEAR,
        version: 1,
        page,
        point_count: count,
        point_offset: head as u16,
        ..Default::default()
    };
    let points = vec![NearPoint { color: [0x3c00; 4], extra: [0x3800; 4] }; count as usize];
    pages.extend(bytemuck::bytes_of(&near));
    pages.extend(bytemuck::cast_slice(&points));
    pages.resize((entries.len() + 1) * PAGE_SIZE, 0);
    entries.push(PageEntry { kind: page_kind::NEAR, point_count: count, ..Default::default() });
    let l = limits(&s);
    many("page contents", 20_000, |dice, did| {
        // Often that last page, since it's the only one of its kind.
        let i = if dice.below(8) == 0 { entries.len() - 1 } else { dice.below(kinds.len()) };
        let mut page = vec![0u32; PAGE_SIZE / 4];
        let bytes: &mut [u8] = bytemuck::cast_slice_mut(&mut page);
        bytes.copy_from_slice(&pages[i * PAGE_SIZE..][..PAGE_SIZE]);
        for _ in 0..1 + dice.below(2) {
            // The header and the clusters' records are a small part and matter most.
            let part = if dice.below(2) == 0 { 256 } else { PAGE_SIZE };
            *did += &dice.harm(&mut bytes[..part], 0);
        }
        let entry = &entries[i];
        let good = check_page(bytes, i as u32, entry, &l).is_ok();
        if good {
            std::hint::black_box(walk_page(bytes, entry.kind));
        }
        good
    });

    for n in (0..file.len()).step_by(file.len() / 500) {
        assert!(Shard::parse(&file[..n]).is_err(), "cut off after {n} bytes");
    }
}

#[test]
fn damaged_worlds_never_crash() {
    let text = "{\"half\":2,\"seed\":7,\"shards\":[\"bad.wshard\"]}";
    let layout: Layout = serde_json::from_str(text).expect("layout");
    let file = cook_world(&layout, &[zone()]).expect("world").file;
    let len = World::parse(&file).expect("reads").header.root_len as usize;
    many("world", 4_000, |dice, did| {
        let mut bad = file.clone();
        let part = if dice.below(2) == 0 { 0..len } else { len..file.len() };
        *did += &dice.harm(&mut bad[part.clone()], part.start);
        // Each chunk's hash, then the root's.
        for at in (128..len).step_by(32) {
            let mut c: format::world::WorldChunk = bytemuck::pod_read_unaligned(&bad[at..at + 32]);
            let (from, n) = (c.offset as usize, c.count as usize * c.stride as usize);
            if let Some(bytes) = bad.get(from..from.saturating_add(n)) {
                c.hash = hash16(bytes);
                bad[at..at + 32].copy_from_slice(bytemuck::bytes_of(&c));
            }
        }
        let mut h = blake3::Hasher::new();
        h.update(&bad[..96]).update(&[0; 32]).update(&bad[128..len]);
        bad[96..128].copy_from_slice(h.finalize().as_bytes());
        let Ok(w) = World::parse(&bad) else { return false };
        for c in w.cells.iter().filter(|c| c.shard != format::NONE) {
            std::hint::black_box(&w.shards[c.shard as usize]);
        }
        for t in w.blocks.iter().flat_map(|b| b.triangles().iter().map(move |t| (b, t))) {
            format::world::unpack_triangle(*t.1).iter().for_each(|&v| {
                t.0.position(&t.0.points()[v as usize]);
            });
        }
        true
    });
}

#[test]
fn damaged_solid_shapes_never_crash() {
    use format::solid::{COPIES, SLOT, SHAPES, Solid, SolidPage};
    use glam::Vec3;
    use touch::{Ask, Body, Near, Touch};
    let file = zone();
    let s = Shard::parse(&file).expect("reads");
    let whole: Vec<u32> = s.solid.as_chunks::<4>().0.iter().map(|b| u32::from_le_bytes(*b)).collect();
    let data = s.solid_pages;
    let tables = Solid::parse(bytemuck::cast_slice(&whole), data.len() as u64).expect("solid");
    for k in [SHAPES, COPIES] {
        assert!(tables.pages.iter().any(|p| p.kind == k), "no solid page of kind {k}");
    }
    let near = [Near { zone: 0, at: Vec3::ZERO }];
    // Takes pages in as the client does, and moves about in what comes through.
    let mut touch = Touch::new();
    let mut zone = 0;
    let mut go = |words: &[u32], data: &[u8], page_harm: &mut dyn FnMut(&mut [u32; SLOT], usize) -> usize| {
        let bytes: &[u8] = bytemuck::cast_slice(words);
        let Ok(solid) = Solid::parse(bytes, data.len() as u64) else { return false };
        // Another zone each time, so that the last one's pages go.
        zone += 1;
        let near = [Near { zone, ..near[0] }];
        let mut good = true;
        let mut asks = [Ask::Tables { zone }; 8];
        for _ in 0..40 {
            let n = touch.plan(&near, Vec3::ZERO, Vec3::ZERO, &mut asks);
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => touch.put_tables(zone, bytes),
                    Ask::Page { zone, page } => {
                        let mut out = [0; SLOT];
                        let e: &SolidPage = &solid.pages[page as usize];
                        let stored = &data[e.offset as usize..][..e.stored as usize];
                        let mut ok = solid.unpack(page as usize, stored, &mut out).is_ok();
                        let len = page_harm(&mut out, page as usize);
                        if ok && len > 0 {
                            ok = solid.finish(page as usize, len, &mut out).is_ok();
                        }
                        good &= ok;
                        touch.put_page(zone, page, ok.then_some(&out[..]));
                    }
                }
            }
        }
        for i in 0..6 {
            let from = Vec3::new(i as f32 * 30.0 - 90.0, 20.0, 10.0);
            let m = touch.slide(&near, &Body::ball(0.5), from, Vec3::new(3.0, -40.0, 2.0));
            touch.slide(&near, &Body::capsule(0.3, 1.8), m.to, Vec3::new(40.0, -1.0, 9.0));
            std::hint::black_box(touch.inside(&near, m.to));
        }
        good
    };
    assert!(go(&whole, data, &mut |_, _| 0), "the whole one is good");
    many("solid tables", 600, |dice, did| {
        let mut bad = whole.clone();
        *did += &dice.harm(bytemuck::cast_slice_mut(&mut bad), 0);
        go(&bad, data, &mut |_, _| 0)
    });
    many("packed solid pages", 1_000, |dice, did| {
        let (mut bad, mut packed) = (whole.clone(), data.to_vec());
        *did += &dice.harm(&mut packed, 0);
        // Each page's own hash, made right again.
        let first = size_of::<format::solid::SolidHead>() / 4;
        for (i, p) in tables.pages.iter().enumerate() {
            let hash = format::solid::hash8(&packed[p.offset as usize..][..p.stored as usize]);
            bad[first + i * size_of::<SolidPage>() / 4 + 8..][..2].copy_from_slice(&hash);
        }
        go(&bad, &packed, &mut |_, _| 0)
    });
    many("solid pages", 2_000, |dice, did| {
        let pick = dice.below(tables.pages.len());
        go(&whole, data, &mut |page, i| {
            if i != pick {
                return 0;
            }
            // Without its boxes, which are made again.
            let len = 4 * SLOT - page.iter().rev().take_while(|w| **w == 0).count() * 4;
            let boxes = page[3] as usize * 12;
            let len = (32..=len).rev().step_by(4).find(|l| {
                let mut copy = *page;
                copy[l / 4..].fill(0);
                l + boxes <= 4 * SLOT && tables.finish(i, *l, &mut copy).is_ok()
            });
            let Some(len) = len else { return 0 };
            page[len / 4..].fill(0);
            let part = if dice.below(2) == 0 { 64 } else { len };
            *did += &dice.harm(&mut bytemuck::cast_slice_mut(page)[..part], 0);
            len
        })
    });
}

/// A zone file taken apart, its parts without zstd, so that something in them can be changed.
#[derive(Clone)]
struct Apart {
    head: format::zone::ZoneHead,
    parts: Vec<(format::zone::Part, Vec<u8>)>,
}
impl Apart {
    fn of(file: &[u8]) -> Self {
        let words = aligned(file);
        let bytes = &bytemuck::cast_slice::<u32, u8>(&words)[..file.len()];
        let front = format::zone::Front::parse(&bytes[..bytes.len().min(format::zone::FIRST_BLOCK)]).expect("front");
        let part = |p: &format::zone::Part| (*p, bytes[p.offset.get() as usize..][..p.stored as usize].to_vec());
        Self { head: *front.head, parts: front.parts.iter().map(part).collect() }
    }
    fn at(&self, tag: [u8; 4], step: u8) -> usize {
        self.parts.iter().position(|p| p.0.tag == tag && p.0.step == step).expect("a part")
    }
    /// Makes the checksums of a step's packs right.
    fn check_again(&mut self, step: u8) {
        use format::zone::{pack_check, part};
        let data = self.parts[self.at(part::DATA, step)].1.clone();
        let at = self.at(part::PACK, step);
        let (p, table) = &mut self.parts[at];
        let n = p.count as usize;
        let (checks, hows) = ((n * 2).next_multiple_of(4), (n * 2).next_multiple_of(4) + n * 4);
        let mut from = 0;
        for i in 0..n {
            let len = u16::from_le_bytes([table[i * 2], table[i * 2 + 1]]) as usize | (table[hows + i] as usize >> 4) << 16;
            let Some(pack) = data.get(from..from + len) else { return };
            table[checks + i * 4..][..4].copy_from_slice(&pack_check(p.first + i as u32, pack).to_le_bytes());
            from += len;
        }
    }
    fn file(&self) -> Vec<u8> {
        let mut parts = self.parts.clone();
        let mut at = self.head.root_len as u64;
        for (p, bytes) in &mut parts {
            p.offset = format::U64::new(at);
            p.stored = bytes.len() as u32;
            if p.tag != format::zone::part::DATA {
                p.hash = hash16(bytes);
            }
            at += bytes.len() as u64;
        }
        let table: Vec<u8> = parts.iter().flat_map(|p| bytemuck::bytes_of(&p.0).to_vec()).collect();
        let mut head = format::zone::ZoneHead { file_len: format::U64::new(at), root_hash: [0; 32], ..self.head };
        let mut h = blake3::Hasher::new();
        h.update(bytemuck::bytes_of(&head)).update(&table);
        head.root_hash = *h.finalize().as_bytes();
        let mut out = bytemuck::bytes_of(&head).to_vec();
        out.extend(table);
        parts.iter().for_each(|p| out.extend(&p.1));
        out
    }
}
fn aligned(bytes: &[u8]) -> Vec<u32> {
    let mut out = vec![0u32; bytes.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut out)[..bytes.len()].copy_from_slice(bytes);
    out
}

/// Opens a zone file as the loader does, and makes every so many of its pages. What comes out has to pass the check
/// that every page of an old file has to pass.
fn read_today(file: &[u8], every: usize) -> bool {
    use format::zone::today::{PAGE_WORDS, Today};
    let mut read = |at: u64, out: &mut [u8]| {
        let bytes = file.get(at as usize..).and_then(|b| b.get(..out.len())).ok_or("past the end")?;
        out.copy_from_slice(bytes);
        Ok(())
    };
    let Ok((front, mut today)) = Today::open(&mut read, file.len() as u64) else { return false };
    let Ok(s) = Shard::parse_front(bytemuck::cast_slice(&front)) else { return false };
    let l = limits(&s);
    let mut good = true;
    let mut out = Box::new([0u32; PAGE_WORDS]);
    let mut list = Vec::new();
    for page in (0..today.pages().len()).step_by(every) {
        let entry = *today.pages().get(page as u32).unwrap();
        list.clear();
        good &= today.needs(page as u32, &mut list).is_ok();
        if today.page(page as u32, &mut read, &mut out).is_err() {
            good = false;
            continue;
        }
        let bytes: &[u8] = bytemuck::cast_slice(&out[..]);
        match check_page(bytes, page as u32, &entry, &l) {
            Ok(()) => _ = std::hint::black_box(walk_page(bytes, entry.kind)),
            Err(_) => good = false,
        }
    }
    let mut tile = vec![0; PAGE_SIZE];
    for t in (0..today.head.tiles).step_by(every) {
        good &= today.tile(t, &mut read, &mut tile).is_ok();
    }
    for p in (0..today.head.solid_pages).step_by(every) {
        good &= today.solid(p, &mut read).is_ok();
    }
    good
}

#[test]
fn damaged_zone_files_make_no_bad_page() {
    use ::cook::renew::{Form, renew_as};
    use format::zone::{TILES, part};
    let old = zone_by(&Options { rounded: true, ..Default::default() });
    let (whole, _) = renew_as(&old, Form::default(), None).expect("new form");
    assert!(read_today(&whole, 1), "the whole file is good");
    for n in (0..whole.len()).step_by(whole.len() / 300) {
        assert!(!read_today(&whole[..n], 7), "cut off after {n} bytes");
    }
    // With checksums, no changed byte gets through. A page that doesn't need the changed pack is good.
    let mut dice = Dice(77);
    for _ in 0..300 {
        let mut bad = whole.clone();
        let at = dice.below(bad.len());
        bad[at] ^= 1 << dice.below(8);
        assert!(!read_today(&bad, 1), "byte {at} was changed and nobody noticed");
    }

    // Without zstd, and with every checksum made right again after the damage.
    let (new, _) = renew_as(&old, Form { plain: true, ..Default::default() }, None).expect("new form");
    let apart = Apart::of(&new);
    assert!(apart.file() == new, "taken apart and put together");
    assert!(read_today(&new, 1), "the plain file is good");
    let tables: Vec<usize> = (0..apart.parts.len()).filter(|&i| apart.parts[i].0.tag != part::DATA).collect();
    for tag in [part::PAGE, part::GRUP, part::PACK, part::LOOK, part::TABL] {
        let of: Vec<usize> = tables.iter().copied().filter(|&i| apart.parts[i].0.tag == tag).collect();
        many(std::str::from_utf8(&tag).expect("a tag"), 600, |dice, did| {
            let mut bad = apart.clone();
            for _ in 0..1 + dice.below(2) {
                let i = of[dice.below(of.len())];
                *did += &format!("part {i}, {}", dice.harm(&mut bad.parts[i].1, 0));
            }
            read_today(&bad.file(), 5)
        });
    }
    let steps: Vec<u8> = apart.parts.iter().filter(|p| p.0.tag == part::DATA && p.0.step < TILES).map(|p| p.0.step).collect();
    many("packs of groups", 1_200, |dice, did| {
        let mut bad = apart.clone();
        let step = steps[dice.below(steps.len())];
        let i = bad.at(part::DATA, step);
        *did += &format!("step {step}, {}", dice.harm(&mut bad.parts[i].1, 0));
        bad.check_again(step);
        read_today(&bad.file(), 3)
    });
}

/// A worker that never opened the zones makes their pages from orders and kits that came as words: the same bytes, also
/// when it makes pages of two zones in turn.
#[test]
fn any_worker_makes_the_same_page() {
    use ::cook::renew::{Form, renew_as};
    use format::zone::today::{Kit, Maker, Order, PAGE_WORDS, Today};
    fn part_of(file: &[u8]) -> impl FnMut(u64, &mut [u8]) -> Result<(), String> + '_ {
        |at, out| {
            out.copy_from_slice(file.get(at as usize..).and_then(|b| b.get(..out.len())).ok_or("past the end")?);
            Ok(())
        }
    }
    let files = [true, false].map(|rounded| {
        let old = zone_by(&Options { rounded, ..Default::default() });
        renew_as(&old, Form::default(), None).expect("new form").0
    });
    let mut zones: Vec<Today> =
        files.iter().map(|f| Today::open(&mut part_of(f), f.len() as u64).expect("opens").1).collect();
    let kits: Vec<Kit> = zones
        .iter()
        .map(|z| {
            let words = z.kit().to_words();
            for n in 0..words.len() {
                assert!(Kit::from_words(&words[..n]).is_none(), "a kit cut off after {n} words");
            }
            Kit::from_words(&words).expect("a kit")
        })
        .collect();
    assert!(zones.iter().zip(&kits).all(|(z, k)| z.kit() == k));

    // So little room that groups have to go and come again.
    let mut other = Maker::default();
    other.room = 100_000;
    let (mut here, mut there) = (Box::new([0; PAGE_WORDS]), Box::new([0; PAGE_WORDS]));
    let most = zones.iter().map(|z| z.pages().len()).max().expect("two zones") as u32;
    let mut made = 0;
    for page in 0..most {
        for (i, zone) in zones.iter_mut().enumerate().filter(|(_, z)| (page as usize) < z.pages().len()) {
            let mut words = vec![];
            zone.order(page).expect("an order").put(&mut words);
            for n in 0..words.len() {
                assert!(Order::take(&mut &words[..n]).is_none(), "an order cut off after {n} words");
            }
            words.push(7);
            let mut rest = &words[..];
            let order = Order::take(&mut rest).expect("an order");
            assert!(rest == [7] && order.page() == page, "it takes its own words and no more");
            zone.page(page, &mut part_of(&files[i]), &mut here).expect("a page");
            other.page(i as u32, &kits[i], &order, &mut part_of(&files[i]), &mut there).expect("a page");
            assert!(here == there, "page {page} of zone {i}");
            made += 1;
        }
    }
    assert!(made > 20, "{made} pages say little");
    let (mut here, mut there) = (vec![0; PAGE_SIZE], vec![0; PAGE_SIZE]);
    for (zone, file) in zones.iter_mut().zip(&files) {
        for t in 0..zone.head.tiles {
            zone.tile(t, &mut part_of(file), &mut here).expect("a tile");
            let pack = zone.tile_pack(t).expect("a tile");
            other.tile(&pack, Blocks::Astc, &mut part_of(file), &mut there).expect("a tile");
            assert!(here == there, "tile {t}");
            other.tile(&pack, Blocks::Bc7, &mut part_of(file), &mut there).expect("a tile for BC7");
            assert!(here != there, "tile {t} is the same for both kinds of card");
        }
    }
}
