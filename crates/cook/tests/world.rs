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
