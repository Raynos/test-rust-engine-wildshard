//! World files made from small cooked zones.

use ::cook::wspack::{IDENTITY, Kind, PackBuilder};
use ::cook::{Layout, Options, cook, cook_world};
use format::world::{FarBlock, WORLD_BUDGET, World, unpack_triangle};

/// A square of land `wide` metres across with a tower on it.
fn zone(name: &str, wide: f32, color: [f32; 4]) -> Vec<u8> {
    let mut b = PackBuilder::new(name, [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let n = 24u32;
    let (mut pos, mut tris) = (Vec::new(), Vec::new());
    for z in 0..=n {
        for x in 0..=n {
            let at = |v: u32| (v as f32 / n as f32 - 0.5) * wide;
            let hill = ((x * 7 + z * 3) % 5) as f32 * 0.8;
            let tower = if (10..13).contains(&x) && (10..13).contains(&z) { 50.0 } else { 0.0 };
            pos.push([at(x), hill + tower, at(z)]);
        }
    }
    for z in 0..n {
        for x in 0..n {
            let at = |x: u32, z: u32| z * (n + 1) + x;
            let (a, b, c, d) = (at(x, z), at(x + 1, z), at(x, z + 1), at(x + 1, z + 1));
            tris.extend([[a, c, d], [a, d, b]]);
        }
    }
    let m = b.mesh("land", &pos, &tris, &vec![color; pos.len()]);
    b.place(m, 0, Kind::Static, &[IDENTITY]);
    cook(&b.finish(), &Options::default()).expect(name).file
}

fn layout(half: i32, shards: usize, more: &str) -> Layout {
    let names: Vec<String> = (0..shards).map(|i| format!("\"zone{i}.wshard\"")).collect();
    let text = format!("{{\"half\":{half},\"seed\":7,\"shards\":[{}]{more}}}", names.join(","));
    serde_json::from_str(&text).expect("layout")
}

/// Square metres of land, seen from above.
fn area(b: &FarBlock) -> f32 {
    let one = |t: &u32| {
        let p = unpack_triangle(*t).map(|v| b.position(&b.points()[v as usize]));
        let side = |k: usize| (p[k][0] - p[0][0], p[k][2] - p[0][2]);
        let (u, v) = (side(1), side(2));
        (u.1 * v.0 - u.0 * v.1) / 2.0
    };
    b.triangles().iter().map(one).sum()
}

#[test]
fn whole_world_fits_and_reads_back() {
    let files: Vec<Vec<u8>> = (0..9)
        .map(|i| zone(&format!("zone{i}"), 500.0, [i as f32 / 9.0, 0.4, 0.2, 1.0]))
        .collect();
    let l = layout(40, 9, ",\"fixed\":[[0,0,3]]");
    let made = cook_world(&l, &files).expect("world");
    println!("{}", made.report);
    let w = World::parse(&made.file).expect("reads back");
    assert_eq!((w.cells.len(), w.blocks.len(), w.super_blocks.len()), (6561, 729, 81));
    assert!(w.header.resident_bytes as usize <= WORLD_BUDGET);
    assert_eq!(w.cells[40 * 81 + 40].shard, 3);
    // No zone is lost in the coarse pictures: there is as much land as before.
    // The largest blocks are one sheet, roads and all.
    for (list, cells, wide) in [(w.blocks, 9.0, 500.0), (w.super_blocks, 81.0, 562.5)] {
        let share = area(&list[list.len() / 2]) / (cells * wide * wide);
        println!("blocks of {cells} cells keep {:.1}% of the land", share * 100.0);
        assert!((share - 1.0).abs() < 0.01);
    }
    assert!(cook_world(&l, &files).expect("world").file == made.file, "other bytes");
}

#[test]
fn bad_worlds_are_refused() {
    let small = zone("zone0", 500.0, [0.5; 4]);
    let wide = zone("zone1", 640.0, [0.5; 4]);
    let refuse = |l: &Layout, files: &[Vec<u8>]| match cook_world(l, files) {
        Ok(_) => panic!("made a world it should refuse"),
        Err(e) => e,
    };
    let e = refuse(&layout(50, 1, ""), std::slice::from_ref(&small));
    assert!(e.contains("over the 41943040 byte pool"), "{e}");
    let missing = layout(0, 2, ",\"cells\":[{\"shard\":5}]");
    let both = [small, wide];
    assert!(refuse(&missing, &both).contains("isn't there"));
    let e = refuse(&layout(1, 2, ",\"shuffled\":1,\"fixed\":[[0,0,1]]"), &both);
    assert!(e.contains("overlap by"), "{e}");
    // Cut short or changed anywhere, it is an error and never a crash.
    let one = cook_world(&layout(1, 1, ""), &both[..1]).expect("world").file;
    for n in (0..one.len()).step_by(97) {
        assert!(World::parse(&one[..n]).is_err());
        let mut bad = one.clone();
        bad[n] ^= 4;
        let _ = World::parse(&bad);
    }
}

/// With zones in the new form the world comes in a front and one piece for each kind.
#[test]
fn a_world_of_new_zones_comes_in_pieces() {
    use format::worldfile::WorldFront;
    let old = [zone("a", 500.0, [0.5; 4]), zone("b", 500.0, [0.1, 0.6, 0.2, 1.0])];
    let new = old.each_ref().map(|f| ::cook::renew::renew(f).expect("new form").0);
    let l = layout(1, 2, ",\"new_form\":true");
    let file = cook_world(&l, &new).expect("world").file;
    assert!(file == cook_world(&l, &new).expect("again").file, "other bytes");
    let was = cook_world(&layout(1, 2, ""), &old).expect("the old form").file;
    let was = format::world::World::parse(&was).expect("old world");

    let front = WorldFront::read(&file[..WorldFront::read(&file).expect("front").head.front_len as usize]).expect("front alone");
    assert_eq!((front.cells.as_slice(), front.blocks.len()), (was.cells, was.blocks.len()));
    let mut u = format::zone::Unpacker::default();
    for k in 0..2 {
        let zone = format::zone::ZoneFile::read(&new[k]).expect("zone");
        assert_eq!(front.kinds[k].root_hash, zone.front.head.root_hash);
        assert_eq!(front.kinds[k].needs, zone.front.head.needs);
        // The coarsest group, as the streamer finds it in the old file.
        let real = stream::real::RealZone::read(&old[k]).expect("old zone").info;
        let top = front.kinds[k].top;
        assert_eq!((top[3], f32::from_bits(top[5]), top[6] >> 24), (real.top.group, real.top.error, 1));
        assert_eq!(front.kinds[k].shader_groups, real.shader_groups as u32);
        let e = front.entries().unwrap().get(front.kinds[k].piece as usize).expect("piece");
        let stored = &file[e.offset as usize..][..e.len as usize];
        let piece = front.piece(k, stored, &mut u).expect("piece");
        // All but the far record, which is made anew.
        assert!(zone.look.far == was.far[k] && piece.look.far != zone.look.far);
        assert!(format::zone::Look { far: zone.look.far, ..piece.look } == *zone.look);
        assert!(front.piece(1 - k, stored, &mut u).is_err(), "another kind's piece");
    }
    // Any changed bit in the front is noticed, and none makes the reader panic.
    for i in 0..400usize {
        let mut bad = file.clone();
        let at = i * 7919 % front.head.front_len as usize;
        bad[at] ^= 1 << (i % 8);
        assert!(WorldFront::read(&bad).is_err(), "byte {at}");
    }
    assert!(cook_world(&l, &[old[0].clone(), new[1].clone()]).is_err(), "old and new together");
}

/// A page that makes today's pages from packs takes zones of either form, side by side.
#[test]
fn old_and_new_zones_share_a_world() {
    let old = [zone("a", 500.0, [0.5; 4]), zone("b", 500.0, [0.1, 0.6, 0.2, 1.0])];
    let new = old.each_ref().map(|f| ::cook::renew::renew(f).expect("new form").0);
    let l = layout(1, 2, "");
    let was = cook_world(&l, &old).expect("old zones").file;
    let was = World::parse(&was).expect("old zones");
    for is_new in [[true, false], [false, true], [true, true]] {
        let files: Vec<_> = (0..2).map(|k| if is_new[k] { new[k].clone() } else { old[k].clone() }).collect();
        let file = cook_world(&l, &files).expect("world").file;
        assert!(file == cook_world(&l, &files).expect("again").file, "other bytes");
        let w = World::parse(&file).expect("today's world file");
        // From afar the world looks the same, whatever its zones are packed in.
        assert_eq!((w.cells, w.far, w.far_morphs), (was.cells, was.far, was.far_morphs));
        assert_eq!((w.blocks, w.super_blocks), (was.blocks, was.super_blocks));
        for k in 0..2 {
            // Each entry leads to the very file that lies beside the world.
            let root = match is_new[k] {
                true => format::zone::ZoneFile::read(&files[k]).expect("zone").front.head.root_hash,
                false => format::Shard::parse(&files[k]).expect("shard").root.header.root_hash,
            };
            assert_eq!((w.shards[k].root_hash, w.shards[k].file_len.get()), (root, files[k].len() as u64));
            assert_eq!((w.shards[k].name, w.shards[k].bounds_max), (was.shards[k].name, was.shards[k].bounds_max));
        }
    }
}

/// What stands in for a zone is one closed skin that meets its neighbours where the old one did, and no higher than the zone.
#[test]
fn a_far_record_is_a_calm_hill() {
    use format::{world::unpack_far_triangle, worldfile::WorldFront};
    use std::collections::{BTreeMap, BTreeSet};
    let zones = [562.5, 500.0].map(|wide| ::cook::renew::renew(&zone("a", wide, [0.2, 0.5, 0.1, 1.0])).expect("new form").0);
    let made = cook_world(&layout(4, 2, ",\"new_form\":true"), &zones).expect("world");
    println!("{}", made.report);
    let front = WorldFront::read(&made.file[..WorldFront::read(&made.file).expect("front").head.front_len as usize]).expect("front alone");
    let mut u = format::zone::Unpacker::default();
    for (k, reach) in [281.25f32, 250.0].into_iter().enumerate() {
        let old = format::zone::ZoneFile::read(&zones[k]).expect("zone").look.far;
        let e = front.entries().unwrap().get(front.kinds[k].piece as usize).expect("piece");
        let far = front.piece(k, &made.file[e.offset as usize..][..e.len as usize], &mut u).expect("piece").look.far;
        assert!(far != old && far.header.triangle_count <= old.header.triangle_count);
        let border = |f: &format::world::FarRecord| -> BTreeSet<[u32; 3]> {
            let used: BTreeSet<u32> = f.triangles().iter().flat_map(|&t| unpack_far_triangle(t).0).collect();
            let all = used.into_iter().map(|v| f.points()[v as usize]);
            all.filter(|p| f.position(p).into_iter().step_by(2).any(|v| (v.abs() - reach).abs() < 0.05)).map(|p| p.pos()).collect()
        };
        assert!(border(&far).len() >= 4 && border(&far).is_subset(&border(&old)), "zone {k} meets its neighbours elsewhere");
        // The land under it is whole: every edge has two triangles, but for those along the border.
        let mut edges: BTreeMap<[u32; 2], u32> = BTreeMap::new();
        let mut seen = 0.0;
        for &t in far.triangles() {
            let v = unpack_far_triangle(t).0;
            let p = v.map(|v| far.position(&far.points()[v as usize]));
            seen += ((p[2][0] - p[0][0]) * (p[1][2] - p[0][2]) - (p[1][0] - p[0][0]) * (p[2][2] - p[0][2])) / 2.0;
            for (a, b) in [(0, 1), (1, 2), (2, 0)] {
                *edges.entry([v[a].min(v[b]), v[a].max(v[b])]).or_default() += 1;
            }
        }
        for (e, n) in &edges {
            let [a, b] = e.map(|v| far.position(&far.points()[v as usize]));
            let rim = [0, 2].into_iter().any(|k| (a[k].abs() - reach).abs() < 0.05 && a[k] == b[k]);
            assert_eq!(*n, if rim { 1 } else { 2 }, "zone {k}: a hole or a loose triangle at {a:?} {b:?}");
        }
        assert!((seen / (4.0 * reach * reach) - 1.0).abs() < 0.001, "zone {k}: {seen} square metres");
        let high = far.points().iter().map(|p| far.position(p)[1]).fold(f32::MIN, f32::max);
        assert!((40.0..=53.3).contains(&high), "zone {k}: its tower is {high} m high");
        let s = far.header.sphere;
        for p in far.points() {
            let q = far.position(p);
            assert!((0..3).map(|k| (q[k] - s[k]).powi(2)).sum::<f32>().sqrt() <= s[3] + 0.01, "a point outside its ball");
        }
    }
    // No zone is lost in the coarser pictures either.

    let share = area(&front.super_blocks[0]) / (81.0 * 562.5 * 562.5);
    println!("the 9 x 9 block keeps {:.1}% of the land", share * 100.0);
    assert!((share - 1.0).abs() < 0.01);
}
