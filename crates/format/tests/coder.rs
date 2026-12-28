//! Packs with tables: what goes in comes out, and nothing broken gets in or runs on.
//!
//! The checksum of a pack is left out here on purpose: a wrong writer would pass it.

mod groups;

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;

use format::coder::write::Written;
use format::zone::Blocks;
use format::coder::picture::{self, Opener, Picture, SIDE};
use format::coder::linked::Above;
use format::coder::panels::{Panel, Panels, Wall};
use format::coder::{LINKED_FILE, LINKED_HASH, LINKED_VERSION, Loss, PANELS_FILE, PANELS_HASH, PANELS_VERSION, TABLES_FILE, TABLES_HASH, Tables, VERSION, Ways, model, solid};
use format::group::{Cluster, Group, Kind, NO_CONE, NO_SOURCE, Point, Slot, parts};
use format::solid::{LAND, LEAF};
use groups::{Rng, any};

/// Counts what this thread holds, and the most it held.
struct Counting;
thread_local! {
    static HELD: Cell<[usize; 2]> = const { Cell::new([0; 2]) };
}
fn held(more: usize, less: usize) {
    let _ = HELD.try_with(|h| {
        let now = (h.get()[0] + more).saturating_sub(less);
        h.set([now, h.get()[1].max(now)]);
    });
}
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        held(l.size(), 0);
        unsafe { System.alloc(l) }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        held(0, l.size());
        unsafe { System.dealloc(p, l) }
    }
}
#[global_allocator]
static COUNTING: Counting = Counting;
/// The most memory that `f` takes on top of what is held before it.
fn most<T>(f: impl FnOnce() -> T) -> usize {
    let before = HELD.get()[0];
    HELD.set([before; 2]);
    drop(f());
    HELD.get()[1] - before
}

fn pack(g: &Group, base: Option<&Group>) -> Vec<u8> {
    Written::group(g, base, Loss::default()).unwrap().pack_group(Tables::ours()).unwrap()
}
/// Small groups, since a pack holds no more than 64 KB of plain bits.
fn small(rng: &mut Rng, kind: Kind) -> Group {
    loop {
        let g = any(rng, kind);
        if g.clusters.len() < 9 {
            return g;
        }
    }
}
/// A near part that belongs to `base`: values of some clusters.
fn near_of(rng: &mut Rng, base: &Group) -> Group {
    let mut g = Group { kind: Kind::Near, ..Default::default() };
    for c in &base.clusters {
        let parts = if rng.below(3) == 0 { 0 } else { rng.below(256) as u8 & !parts::AIM };
        let points = if parts == 0 { 0 } else { c.points };
        g.clusters.push(Cluster { first_point: g.points.len() as u32, points, parts, uv_unit: -9, ..Default::default() });
        g.points.extend((0..points).map(|_| {
            let mut p = Point::default();
            if parts & parts::NORMAL != 0 { p.normal = [rng.below(127) as i8 - 63, 5] }
            if parts & parts::LIGHT != 0 { p.light = [rng.below(32) as u8, 31] }
            if parts & parts::UV != 0 { p.uv = [rng.next() as i32, 7] }
            if parts & parts::COLOR != 0 { p.color = [rng.below(64) as u8; 4] }
            if parts & parts::LIT != 0 { p.lit = [rng.below(64) as u8; 4] }
            if parts & parts::AUTHOR != 0 { p.author = [rng.below(256) as u8; 4] }
            if parts & parts::EXTRA != 0 { p.extra = [rng.below(1024) as u16; 4] }
            p
        }));
        if parts & (parts::AUTHOR | parts::EXTRA) != 0 {
            g.ranges = [[-1.5, 2.5]; 8];
        }
    }
    // Some hold an extra value as 16-bit floats.
    if g.ranges[5] != [0.0; 2] && rng.below(3) == 0 {
        g.ranges[5] = format::group::halves(1, 300);
        for c in g.clusters.iter().filter(|c| c.parts & parts::EXTRA != 0) {
            let first = c.first_point as usize;
            g.points[first..first + c.points as usize].iter_mut().for_each(|p| p.extra[1] = rng.below(32468) as u16);
        }
    }
    g.check().unwrap();
    g
}
/// A strip of ground, as real groups are: neighbours, twins at the seams, pictures, aims.
fn ground(rng: &mut Rng) -> Group {
    let mut g = Group::default();
    let parts = parts::NORMAL | parts::LIGHT | parts::UV | parts::AIM | parts::COLOR;
    for k in 0..6 {
        let first = Cluster { first_point: g.points.len() as u32, first_corner: g.corners.len() as u32, ..Default::default() };
        let height = |x: i32, z: i32| (x * 7 + z * z) % 11 * 40;
        for z in 0..6 {
            for x in 0..7 {
                let at = x + k * 6;
                g.points.push(Point {
                    place: [at * 256, height(at, z), z * 256],
                    normal: [3, 4],
                    light: [31, 20],
                    uv: [at * 512, z * 512 + rng.below(2) as i32],
                    color: [20 + at as u8, 30, 9, 0],
                    aim: format::group::aim(0, k as u16, rng.below(40) as u16),
                    ..Default::default()
                });
            }
        }
        for z in 0..5u8 {
            for x in 0..6u8 {
                let a = z * 7 + x;
                g.corners.extend([a, a + 7, a + 8, a, a + 8, a + 1]);
            }
        }
        g.clusters.push(Cluster { points: 42, triangles: 60, parts, source: NO_SOURCE, unit: -8, uv_unit: -10, cone: [0, 0, NO_CONE], ..first });
    }
    g.slots = vec![format::group::Slot { group: 12, bank: 0 }];
    g.check().unwrap();
    g
}
fn page(rng: &mut Rng) -> solid::Triangles {
    let n = 1 + rng.below(30) as usize * LEAF;
    let (mut points, mut tris, mut kinds) = (vec![], vec![], vec![]);
    for i in 0..n {
        let fresh = |points: &mut Vec<[u16; 3]>, rng: &mut Rng| {
            points.push([0; 3].map(|_| rng.next() as u16 >> rng.below(12)));
            points.len() as u16 - 1
        };
        let mut corner = |rng: &mut Rng| if points.len() > 3 && rng.below(3) > 0 { rng.below(points.len() as u64) as u16 } else { fresh(&mut points, rng) };
        tris.push([corner(rng), corner(rng), corner(rng)]);
        kinds.push((i / 9) as u8);
    }
    // Every shape fills up its last leaf.
    tris.resize(n.next_multiple_of(LEAF), [0; 3]);
    kinds.resize(tris.len(), 0);
    solid::Triangles { kind: LAND, origin: [1.0, -2.5, 3.0], step: 0.01, points, tris, kinds }
}
fn leaves(p: &solid::Triangles) -> Vec<Vec<([[u16; 3]; 3], u8)>> {
    let one = |(t, kind): (&[u16; 3], &u8)| {
        let t = t.map(|v| p.points[v as usize]);
        ((0..3).map(|by| [t[by], t[(by + 1) % 3], t[(by + 2) % 3]]).min().unwrap(), *kind)
    };
    let list = p.tris.chunks(LEAF).zip(p.kinds.chunks(LEAF));
    list.map(|(t, k)| {
        let mut l: Vec<_> = t.iter().zip(k).filter(|t| !solid::empty(t.0)).map(one).collect();
        l.sort_unstable();
        l
    })
    .collect()
}

/// Whoever makes new tables has to come by here. A file that is online can only be read with the tables it
/// was written with, so they get a new number in `packing`, and with it a new `VERSION`.
#[test]
fn tables_belong_to_their_version() {
    assert_eq!(TABLES_FILE[..4], [VERSION, 0, 0, 0]);
    let hash = format::hash16(TABLES_FILE).map(|b| format!("{b:02x}")).concat();
    assert_eq!((VERSION, hash.as_str()), (3, TABLES_HASH), "new tables need a new number in `packing`");
}

#[test]
fn groups_and_near_parts_come_back_as_they_were() {
    let (mut rng, mut back) = (Rng(31), Group::default());
    for round in 0..300 {
        let g = if round % 3 == 0 { ground(&mut rng) } else { small(&mut rng, Kind::Base) };
        Tables::ours().read(&pack(&g, None), None, &mut back).unwrap();
        assert!(back == g, "round {round}: a group differs");
        let near = near_of(&mut rng, &g);
        Tables::ours().read(&pack(&near, Some(&g)), Some(&g), &mut back).unwrap();
        assert!(back == near, "round {round}: a near part differs");
    }
}

/// What the reader finds on its way is what a walk over the group finds, so a near part comes out alike.
#[test]
fn near_parts_open_with_what_their_base_left() {
    let (mut rng, t) = (Rng(7), Tables::ours());
    let (mut base, mut back, mut other) = (Group::default(), Group::default(), None);
    for round in 0..200 {
        let g = if round % 3 == 0 { ground(&mut rng) } else { small(&mut rng, Kind::Base) };
        let near = near_of(&mut rng, &g);
        let ways = t.read_base(&pack(&g, None), &mut base).unwrap();
        assert!(base == g && ways == Ways::of(&g).unwrap());
        assert_eq!(ways.bytes(), g.points.len() * 8);
        let bytes = pack(&near, Some(&g));
        t.read_near(&bytes, &base, &ways, &mut back).unwrap();
        assert!(back == near);
        // Those of another group are refused or give nonsense, but never crash.
        if let Some(o) = other.replace(ways) {
            _ = t.read_near(&bytes, &base, &o, &mut back);
        }
    }
}

#[test]
fn a_lossy_writer_stays_within_its_loss() {
    let mut rng = Rng(8);
    let loss = Loss { color: 1, author: 2, normal: 1 };
    for round in 0..300 {
        let g = if round % 2 == 0 { ground(&mut rng) } else { small(&mut rng, Kind::Base) };
        let near = near_of(&mut rng, &g);
        let base = model::as_read(&g, None, loss).unwrap();
        let near_read = model::as_read(&near, Some(&base), loss).unwrap();
        for (s, r, of) in [(&g, &base, None), (&near, &near_read, Some(&base))] {
            let bytes = Written::group(s, of, loss).unwrap().pack_group(Tables::ours()).unwrap();
            let mut back = Group::default();
            Tables::ours().read(&bytes, of, &mut back).unwrap();
            assert!(back == *r, "round {round}: `as_read` promises something else");
            assert!(back.clusters == s.clusters && back.corners == s.corners && back.ranges == s.ranges);
            for (a, b) in s.points.iter().zip(&back.points) {
                let four = |a: [u8; 4], b: [u8; 4], by: u8| (0..4).all(|k| a[k].abs_diff(b[k]) <= by);
                assert!(four(a.color, b.color, 1) && four(a.lit, b.lit, 1) && four(a.author, b.author, 2));
                assert!((0..2).all(|k| a.normal[k].abs_diff(b.normal[k]) <= 1));
                let rest = |p: &Point| Point { color: [0; 4], lit: [0; 4], author: [0; 4], normal: [0; 2], ..*p };
                assert_eq!(rest(a), rest(b));
            }
        }
    }
}

#[test]
fn solid_pages_keep_their_leaves() {
    let mut rng = Rng(4);
    for _ in 0..300 {
        let p = page(&mut rng);
        let bytes = Written::solid(&p).unwrap().pack_solid(Tables::ours()).unwrap();
        let back = solid::unpack(Tables::ours(), &bytes).unwrap();
        assert!(leaves(&back) == leaves(&p));
        assert_eq!((back.kind, back.origin, back.step), (p.kind, p.origin, p.step));
    }
}

/// Reads bytes as each kind of pack. What it lets through must be good to draw.
fn read_all(bytes: &[u8], base: &Group, to: &mut Group, run: &mut Vec<u32>) -> [bool; 3] {
    let one = Tables::ours().read(bytes, None, to).is_ok();
    if one {
        assert!(to.check().is_ok());
        run.clear();
        let _ = to.write_card(1, run);
    }
    let two = Tables::ours().read(bytes, Some(base), to).is_ok();
    if two {
        assert!(to.check().is_ok() && to.clusters.len() == base.clusters.len());
        run.clear();
        let _ = to.write_card(1, run);
    }
    // No buffer grows past what a group may hold.
    assert!(to.points.capacity() <= 2 * 252 * 64 && to.corners.capacity() <= 2 * 252 * 96 * 3);
    [one, two, solid::unpack(Tables::ours(), bytes).is_ok()]
}

#[test]
fn every_cut_is_refused() {
    let mut rng = Rng(12);
    let (mut to, mut run) = (Group::default(), vec![]);
    for round in 0..12 {
        let g = if round % 2 == 0 { ground(&mut rng) } else { small(&mut rng, Kind::Base) };
        let near = near_of(&mut rng, &g);
        let solid = Written::solid(&page(&mut rng)).unwrap().pack_solid(Tables::ours()).unwrap();
        for bytes in [pack(&g, None), pack(&near, Some(&g)), solid] {
            for len in 0..bytes.len() {
                assert_eq!(read_all(&bytes[..len], &g, &mut to, &mut run), [false; 3], "cut to {len} of {}", bytes.len());
            }
            let longer = [&bytes[..], &[0]].concat();
            assert_eq!(read_all(&longer, &g, &mut to, &mut run), [false; 3], "a byte too many");
        }
    }
}

/// Every byte of a pack of each kind, changed in three ways, and read into empty hands: a wrong length in it
/// must not ask for more memory than the largest group needs.
#[test]
fn every_changed_byte_is_harmless() {
    let mut rng = Rng(77);
    // 252 clusters of 64 points and 96 triangles, twice over for lists that grow.
    let limit = 2 * (252 * (64 * size_of::<Point>() + 96 * 3 + size_of::<Cluster>())) + (1 << 16);
    let (mut to, mut run) = (Group::default(), vec![]);
    let mut tried = [0; 3];
    Tables::ours();
    for round in 0..6 {
        let g = if round % 2 == 0 { ground(&mut rng) } else { small(&mut rng, Kind::Base) };
        let near = near_of(&mut rng, &g);
        let solid = Written::solid(&page(&mut rng)).unwrap().pack_solid(Tables::ours()).unwrap();
        for (kind, bytes) in [pack(&g, None), pack(&near, Some(&g)), solid].into_iter().enumerate() {
            let mut bad = bytes.clone();
            for at in 0..bytes.len() {
                for by in [1 << rng.below(8), 0xff, 1 + rng.below(255) as u8] {
                    bad[at] = bytes[at] ^ by;
                    read_all(&bad, &g, &mut to, &mut run);
                    let took = most(|| match kind {
                        0 => Tables::ours().read(&bad, None, &mut Group::default()).is_ok(),
                        1 => Tables::ours().read(&bad, Some(&g), &mut Group::default()).is_ok(),
                        _ => solid::unpack(Tables::ours(), &bad).is_ok(),
                    });
                    assert!(took < limit, "byte {at} of kind {kind}: {took} bytes of memory");
                    tried[kind] += 1;
                }
                bad[at] = bytes[at];
            }
        }
    }
    println!("{tried:?} changed packs, at most {limit} bytes each");
    assert!(tried.iter().all(|n| *n > 3000), "{tried:?}");
}

/// Behind the checksum a damaged pack is an error, or a group that is good to draw. A changed plain bit is a
/// changed number, which nothing here can know. Elsewhere the two states end wrong, unless the change turned
/// a token into one with just the same share: 3% of the time with the noise in these groups.
#[test]
fn changed_bits_and_noise_never_crash() {
    let mut rng = Rng(99);
    let (mut to, mut run) = (Group::default(), vec![]);
    let (mut refused, mut taken, mut by_chance) = (0, 0, 0);
    for round in 0..40 {
        let g = if round % 2 == 0 { ground(&mut rng) } else { small(&mut rng, Kind::Base) };
        let near = near_of(&mut rng, &g);
        let solid = Written::solid(&page(&mut rng)).unwrap().pack_solid(Tables::ours()).unwrap();
        for (kind, bytes) in [pack(&g, None), pack(&near, Some(&g)), solid].into_iter().enumerate() {
            let side = if kind == 2 { 2 } else { 5 };
            let plain = u16::from_le_bytes([bytes[side], bytes[side + 1]]) as usize;
            let plain = side + 2..side + 2 + plain;
            for _ in 0..150 {
                let bit = rng.below(bytes.len() as u64 * 8) as usize;
                let mut bad = bytes.clone();
                bad[bit / 8] ^= 1 << (bit % 8);
                if !read_all(&bad, &g, &mut to, &mut run)[kind] {
                    refused += 1;
                    continue;
                }
                taken += 1;
                by_chance += !(plain.contains(&(bit / 8)) || bit / 8 < side) as u32;
            }
            for _ in 0..150 {
                let mut bad = bytes.clone();
                for _ in 0..1 + rng.below(6) {
                    let at = if rng.below(2) == 0 { rng.below(12.min(bad.len() as u64)) } else { rng.below(bad.len() as u64) };
                    bad[at as usize] = rng.next() as u8;
                }
                read_all(&bad, &g, &mut to, &mut run);
            }
        }
        for _ in 0..300 {
            // Often with a short stretch of plain bits, so that reading gets past the head.
            let mut noise: Vec<u8> = (0..rng.below(4000)).map(|_| rng.next() as u8).collect();
            if noise.len() > 8 {
                noise[6] = 0;
                noise[0] = if rng.below(2) == 0 { solid::MARK } else { noise[0] };
            }
            assert_eq!(read_all(&noise, &g, &mut to, &mut run), [false; 3]);
        }
    }
    assert!(refused > 5000 && taken > 50 && by_chance < 1000, "{refused} refused, {taken} taken, {by_chance}");
}

/// A tile with small numbers near the start of each square, and now and then a large one.
fn tile(rng: &mut Rng, size: u8) -> Picture {
    let alpha = rng.below(2) == 0;
    let mut p = Picture { size, alpha, edges: if alpha { rng.below(4) as u8 } else { 0 }, axes: rng.below(16) as u8, step: rng.below(48) as u8, numbers: vec![] };
    p.numbers = vec![0; p.channels() * SIDE * SIDE];
    let square = picture::SIZES[size as usize].pow(2);
    for list in p.numbers.chunks_mut(square) {
        list[0] = rng.below(40) as i16 - 20;
        for _ in 0..rng.below(6) {
            list[rng.below(square as u64) as usize] = rng.below(9) as i16 - 4;
        }
        if rng.below(200) == 0 {
            list[rng.below(square as u64) as usize] = rng.below(60_000) as i32 as i16;
        }
    }
    p.numbers.iter_mut().for_each(|v| *v = (*v).max(-32767));
    p
}

#[test]
fn tiles_come_back_as_they_were() {
    assert_eq!(format::hash16(picture::FILE).map(|b| format!("{b:02x}")).concat(), picture::HASH, "a new file needs its hash, and a new number once files are online");
    let (mut rng, o, mut out) = (Rng(5), Opener::ours(), vec![]);
    for round in 0..24 {
        let p = tile(&mut rng, round % 3);
        let (w, same, levels) = Written::picture(&p, o.learnt()).unwrap();
        assert!(same == p);
        let bytes = w.pack_picture(Tables::ours()).unwrap();
        assert!(o.read(Tables::ours(), &bytes).unwrap() == (p, levels));
        o.open(Tables::ours(), &bytes, Blocks::Astc, &mut out).unwrap();
        assert_eq!(out.len(), 16384);
    }
}

/// A tile has no lengths in it that could ask for memory, so what is left is to end, and to say no.
#[test]
fn damaged_tiles_are_harmless() {
    let (mut rng, o, t, mut out) = (Rng(6), Opener::ours(), Tables::ours(), vec![]);
    for round in 0..6 {
        let p = tile(&mut rng, round % 3);
        let bytes = Written::picture(&p, o.learnt()).unwrap().0.pack_picture(t).unwrap();
        for _ in 0..200 {
            let cut = rng.below(bytes.len() as u64) as usize;
            assert!(o.read(t, &bytes[..cut]).is_err(), "cut to {cut} of {}", bytes.len());
        }
        assert!(o.read(t, &[&bytes[..], &[0]].concat()).is_err(), "a byte too many");
        for _ in 0..400 {
            let mut bad = bytes.clone();
            for _ in 0..1 + rng.below(3) {
                let at = if rng.below(3) == 0 { rng.below(24) } else { rng.below(bad.len() as u64) };
                bad[at as usize] = rng.next() as u8;
            }
            let took = most(|| o.open(t, &bad, Blocks::Astc, &mut out).is_ok());
            assert!(took < 1 << 21, "{took} bytes of memory");
        }
    }
}

/// The ground's own coarser form: every second point of it both ways, cut along other lines, and what lies elsewhere.
fn coarser(fine: &Group) -> Group {
    let mut g = Group::default();
    let first = fine.clusters[0];
    for k in 0..3 {
        let mut c = Cluster { unit: -7, uv_unit: -9, first_point: g.points.len() as u32, first_corner: g.corners.len() as u32, ..first };
        for z in 0..3 {
            for x in 0..7 {
                let x = x * 2 + k * 12;
                let p = fine.points[(x / 6).min(5) as usize * 42 + (z * 2 * 7 + x - (x / 6).min(5) * 6) as usize];
                g.points.push(Point { place: p.place.map(|v| v >> 1), uv: p.uv.map(|v| v >> 1), aim: format::group::NO_AIM, ..p });
            }
        }
        for z in 0..2u8 {
            for x in 0..6u8 {
                let a = z * 7 + x;
                g.corners.extend([a, a + 7, a + 8, a, a + 8, a + 1]);
            }
        }
        (c.points, c.triangles) = (21, 24);
        g.clusters.push(c);
    }
    g.check().unwrap();
    g
}
fn linked(g: &Group, base: Option<&Group>, above: Option<&[Above]>) -> Vec<u8> {
    Written::linked(g, base, above).unwrap().pack_linked(Tables::linked()).unwrap()
}

#[test]
fn linked_tables_belong_to_their_version() {
    assert_eq!(LINKED_FILE[..4], [LINKED_VERSION, 0, 0, 0]);
    let hash = format::hash16(LINKED_FILE).map(|b| format!("{b:02x}")).concat();
    assert_eq!((LINKED_VERSION, hash.as_str()), (5, LINKED_HASH), "new tables need new numbers in `packing`");
}

#[test]
fn groups_come_back_with_and_without_the_coarser_ones_in_view() {
    let (mut rng, t) = (Rng(41), Tables::linked());
    let (mut back, mut near_back, mut sums) = (Group::default(), Group::default(), [0; 2]);
    for round in 0..300 {
        let real = round % 3 == 0;
        let g = if real { ground(&mut rng) } else { small(&mut rng, Kind::Base) };
        let near = near_of(&mut rng, &g);
        // Any groups will do as the coarser ones; a true one makes the pack smaller.
        let up: Vec<Group> = g.slots.iter().map(|_| if real { coarser(&g) } else { small(&mut rng, Kind::Base) }).collect();
        let above: Vec<Above> = g.slots.iter().zip(&up).map(|(s, group)| Above { number: s.group, group }).collect();
        for list in [None, Some(&above[..])] {
            let bytes = linked(&g, None, list);
            let ways = t.read_linked(&bytes, list, &mut back).unwrap();
            assert!(back == g && ways == Ways::of_linked(&g).unwrap(), "round {round}: a group differs");
            sums[list.is_some() as usize] += if real { bytes.len() } else { 0 };
            t.read_near_linked(&linked(&near, Some(&g), None), &back, &ways, &mut near_back).unwrap();
            assert!(near_back == near, "round {round}: a near part differs");
            // One coder's ways are nothing to the other.
            assert!(Tables::ours().read_near(&pack(&near, Some(&g)), &g, &ways, &mut near_back).is_err());
        }
        if !above.is_empty() {
            let bytes = linked(&g, None, Some(&above));
            assert!(t.read_linked(&bytes, Some(&[]), &mut back).is_err(), "a coarser group is missing");
            // With another group in its place it is refused or gives nonsense, but never crashes.
            let wrong = small(&mut rng, Kind::Base);
            let wrong: Vec<Above> = above.iter().map(|a| Above { group: &wrong, ..*a }).collect();
            if t.read_linked(&bytes, Some(&wrong), &mut back).is_ok() {
                back.check().unwrap();
            }
        }
    }
    assert!(sums[1] < sums[0], "the coarser form in view saves nothing: {sums:?}");
}

/// Every cut, every byte changed in three ways, and noise: an error, or a group that is good to draw, and never more
/// memory than the largest group and what is known of the coarser ones need.
#[test]
fn broken_linked_packs_are_harmless() {
    let (mut rng, t) = (Rng(78), Tables::linked());
    let limit = 3 * (252 * (64 * size_of::<Point>() + 96 * 3 + size_of::<Cluster>())) + (1 << 18);
    let (mut tried, mut refused) = (0, 0);
    for round in 0..6 {
        let g = if round % 2 == 0 { ground(&mut rng) } else { small(&mut rng, Kind::Base) };
        let near = near_of(&mut rng, &g);
        let up = if round % 2 == 0 { coarser(&g) } else { small(&mut rng, Kind::Base) };
        let above: Vec<Above> = g.slots.iter().map(|s| Above { number: s.group, group: &up }).collect();
        let ways = Ways::of_linked(&g).unwrap();
        for kind in 0..3 {
            let bytes = match kind {
                0 => linked(&g, None, None),
                1 => linked(&g, None, Some(&above)),
                _ => linked(&near, Some(&g), None),
            };
            let read = |bytes: &[u8]| {
                let mut to = Group::default();
                let good = match kind {
                    0 => t.read_linked(bytes, None, &mut to).is_ok(),
                    1 => t.read_linked(bytes, Some(&above), &mut to).is_ok(),
                    _ => t.read_near_linked(bytes, &g, &ways, &mut to).is_ok(),
                };
                if good {
                    to.check().unwrap();
                }
                good
            };
            for len in 0..bytes.len() {
                assert!(!read(&bytes[..len]), "cut to {len} of {}", bytes.len());
            }
            assert!(!read(&[&bytes[..], &[0]].concat()), "a byte too many");
            let mut bad = bytes.clone();
            for at in 0..bytes.len() {
                for by in [1 << rng.below(8), 0xff, 1 + rng.below(255) as u8] {
                    bad[at] = bytes[at] ^ by;
                    let mut good = false;
                    let took = most(|| good = read(&bad));
                    assert!(took < limit, "byte {at} of kind {kind}: {took} bytes of memory");
                    (tried, refused) = (tried + 1, refused + !good as usize);
                }
                bad[at] = bytes[at];
            }
            for _ in 0..300 {
                let noise: Vec<u8> = (0..rng.below(3000)).map(|_| rng.next() as u8).collect();
                read(&noise);
            }
        }
    }
    println!("{tried} changed packs, {refused} refused");
    assert!(tried > 9000 && refused > tried / 2);
}

#[test]
fn a_crowd_in_one_place_takes_no_time() {
    let t = Tables::linked();
    let cluster = |i: u32| Cluster { first_point: i * 64, first_corner: i * 3, triangles: 1, points: 64, parts: parts::LIT, source: NO_SOURCE, cone: [0, 0, NO_CONE], ..Default::default() };
    let many = |n: u32| Group { clusters: (0..n).map(cluster).collect(), corners: [0, 1, 2].repeat(n as usize), points: vec![Point::default(); n as usize * 64], ..Default::default() };
    let (up, mut g) = (many(252), many(252));
    g.slots = (0..4).map(|bank| Slot { group: 7, bank }).collect();
    let above = [Above { number: 7, group: &up }];
    let bytes = linked(&g, None, Some(&above));
    let (start, mut back) = (std::time::Instant::now(), Group::default());
    t.read_linked(&bytes, Some(&above), &mut back).unwrap();
    assert!(back == g);
    assert!(start.elapsed().as_secs_f32() < 0.5, "{:?}", start.elapsed());
}

/// Rectangles like those of a front: sides of boxes, panes, and a few that slant.
fn some_panels(rng: &mut Rng, many: usize) -> Panels {
    let mut p = Panels { material: 7, space: 1, flags: 3, unit: -10, uv_unit: -12, light: [20, 9], ranges: [[0.0, 1.0]; 8], laws: [40, 40, 100], ..Default::default() };
    (4..8).for_each(|k| p.ranges[k] = format::group::halves(0, 0));
    p.textures.push(format::group::Worn { texture: 3, mip: 2 });
    let mut at = [0; 3];
    for i in 0..many {
        if i == 0 || rng.below(20) == 0 {
            p.walls.push(Wall { at: std::array::from_fn(|_| rng.below(1 << 20) as i32 - (1 << 19)), turn: [[16_384, 0], [0, -16_384], [11_585, 11_585]][rng.below(3) as usize] });
        }
        at = at.map(|v| (v + rng.below(200) as i32 - 100).clamp(-9000, 9000));
        let (a, b) = (1 + rng.below(400) as i32, 1 + rng.below(400) as i32);
        let k = rng.below(3) as usize;
        let mut q = Panel { wall: p.walls.len() as u16 - 1, ..Default::default() };
        for (c, [u, v]) in [[0, 0], [a, 0], [a, b], [0, b]].into_iter().enumerate() {
            q.at[c] = at;
            q.at[c][(k + 1) % 3] += u;
            q.at[c][(k + 2) % 3] += v;
            if rng.0.is_multiple_of(7) {
                q.at[c][k] += u / 3;
            }
        }
        if rng.below(2) == 0 {
            q.at = [q.at[0], q.at[3], q.at[2], q.at[1]];
        }
        q.paint = [[40, 50, 60], [200, 10, 0], [255; 3]][rng.below(3) as usize];
        q.tones = std::array::from_fn(|_| [90, 255][rng.below(2) as usize]);
        q.says = [rng.below(2048) as i32 - 1024, rng.below(4096) as i32 - 2048, rng.below(300) as i32];
        q.outs = std::array::from_fn(|c| format::coder::panels::law(q.at[c][2], 100) - 2048);
        q.baked = [q.paint[0] / 5, q.look() as u8 * 9, 7, 2];
        p.list.push(q);
    }
    p
}

#[test]
fn the_tables_of_panels_are_the_ones_of_their_packing() {
    let hash: String = format::hash16(PANELS_FILE).iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!((PANELS_VERSION, hash.as_str()), (8, PANELS_HASH), "new tables need a new number in `packing`");
}

#[test]
fn panels_come_back_as_they_were() {
    let (mut rng, t) = (Rng(23), Tables::panels());
    for many in [1, 2, 15, 16, 17, 150, 1280] {
        let p = some_panels(&mut rng, many);
        let pack = Written::panels(&p).unwrap().pack_panels(t).unwrap();
        assert_eq!(t.panels_of(&pack).unwrap(), p, "{many}");
        let mut g = Group::default();
        t.read_panels(&pack, &mut g).unwrap();
        g.check().unwrap();
        assert_eq!(g.triangles(), many * 2);
        // Each corner where the wall's own sum puts it, and the shader's numbers as they were.
        for (q, points) in p.list.iter().zip(g.points.chunks(4)) {
            for (c, v) in points.iter().enumerate() {
                let w = p.walls[q.wall as usize];
                let (x, y, z) = (q.at[c][0] as f64 / 256.0, q.at[c][1] as f64 / 256.0, q.at[c][2] as f64 / 256.0);
                let [cos, sin] = w.turn.map(|v| v as f64 / 16_384.0);
                let at = [w.at[0] as f64 / 4096.0 + x * cos + z * sin, w.at[1] as f64 / 4096.0 + y, w.at[2] as f64 / 4096.0 - x * sin + z * cos];
                assert!((0..3).all(|k| (v.place[k] as f64 / 1024.0 - at[k]).abs() <= 0.00049));
                let extra = [q.says[0], q.says[1], q.says[2], q.outs[c]];
                assert!((0..4).all(|k| format::group::extra(v.extra[k], g.ranges[4 + k]) == extra[k] as f32));
            }
        }
    }
}

#[test]
fn broken_packs_of_panels_are_harmless() {
    let (mut rng, t) = (Rng(5), Tables::panels());
    let good = Written::panels(&some_panels(&mut rng, 200)).unwrap().pack_panels(t).unwrap();
    let mut g = Group::default();
    for n in 0..good.len() {
        assert!(t.read_panels(&good[..n], &mut g).is_err(), "{n} bytes of {}", good.len());
    }
    for _ in 0..20_000 {
        let mut bad = good.clone();
        for _ in 0..1 + rng.below(3) {
            let i = rng.below(bad.len() as u64) as usize;
            bad[i] ^= 1 << rng.below(8);
        }
        // Whatever it opens to is a group that the page can take.
        if t.read_panels(&bad, &mut g).is_ok() {
            g.check().unwrap();
        }
    }
}
