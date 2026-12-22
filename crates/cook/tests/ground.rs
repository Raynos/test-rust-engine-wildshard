//! How much each point is ground, on a whole cooked file.

use ::cook::wspack::{IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook as cook_pack};
use format::point::Point;
use format::{BAKED, NONE, Page, Shard};
use glam::Vec3;
use std::collections::HashMap;

const HALF: f32 = 281.25;

/// A cell of rolling land with fields in stripes, 60 huts, and a wide deck above it all.
fn pack() -> Vec<u8> {
    let mut b = PackBuilder::new("ground", [-HALF, -20.0, -HALF, HALF, 40.0, HALF]);
    let n = 128u32;
    let height = |x: f32, z: f32| {
        let edge = ((HALF - x.abs().max(z.abs())) / 30.0).clamp(0.0, 1.0);
        edge * 5.0 * ((x * 0.03).sin() + (z * 0.041).cos())
    };
    let (mut pos, mut col, mut tris) = (vec![], vec![], vec![]);
    for z in 0..=n {
        for x in 0..=n {
            let [px, pz] = [x, z].map(|v| (v as f32 / n as f32 * 2.0 - 1.0) * HALF);
            pos.push([px, height(px, pz), pz]);
            let stripe = x / 8 % 2 == 0;
            col.push(if stripe { [0.5, 0.4, 0.1, 1.0] } else { [0.1, 0.35, 0.05, 1.0] });
            if x < n && z < n {
                let a = z * (n + 1) + x;
                tris.extend([[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]);
            }
        }
    }
    let land = b.mesh("land", &pos, &tris, &col);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let (mut pos, mut tris) = (vec![], vec![]);
    for k in 0..60 {
        let at = |a: f32| (a * k as f32).fract() * 400.0 - 200.0;
        let (x, z) = (at(0.618_034), at(0.754_878));
        let (w, y) = (3.0 + (k % 4) as f32, height(x, z));
        let first = pos.len() as u32;
        let spots = [[-w, -w], [w, -w], [w, w], [-w, w]];
        for up in [y - 3.0, y + 5.0] {
            pos.extend(spots.map(|s| [x + s[0], up, z + s[1]]));
        }
        for i in 0..4 {
            let (p, q) = (first + i, first + (i + 1) % 4);
            tris.extend([[p, p + 4, q + 4], [p, q + 4, q]]);
        }
        tris.extend([[first + 4, first + 7, first + 6], [first + 4, first + 6, first + 5]]);
    }
    // Where the deck is nobody knows which floor is the ground, and beside it that fades.
    let deck = [[60.0, 14.0, 60.0], [60.0, 14.0, 130.0], [130.0, 14.0, 130.0], [130.0, 14.0, 60.0]];
    let deck = b.mesh("deck", &deck, &[[0, 1, 2], [0, 2, 3]], &[[0.4, 0.4, 0.4, 1.0]; 4]);
    b.place(deck, 0, Kind::Static, &[IDENTITY]);
    let huts = b.mesh("huts", &pos, &tris, &vec![[0.6, 0.1, 0.1, 1.0]; pos.len()]);
    b.place(huts, 0, Kind::Static, &[IDENTITY]);
    b.finish()
}

/// Where a point is and how much it is ground, as the renderer reads it.
fn read(c: &format::Cluster, p: &Point) -> ([u32; 3], f32) {
    let step = |log2: i8| 2f32.powi(-(log2 as i32));
    let at = Vec3::from(c.origin) + Vec3::from(p.pos().map(|v| v as f32)) * step(c.grid_log2);
    (at.to_array().map(f32::to_bits), c.uv_offset[0] + p.uv()[0] as f32 * step(c.uv_log2[0]))
}

#[test]
fn every_change_of_detail_ends_on_the_ground_of_the_coarser_shape() {
    let file = cook_pack(&pack(), &Options::default()).expect("cook").file;
    let s = Shard::parse(&file).expect("shard");
    let ground = s.ground.expect("a picture of the ground");
    assert!(ground.share > 0.9, "only {} is ground", ground.share);

    let bytes = s.decode_all_pages().expect("pages");
    let pages: Vec<Page> = bytes
        .as_chunks::<{ format::PAGE_SIZE }>()
        .0
        .iter()
        .zip(s.tables.pages.iter())
        .filter(|(_, e)| e.kind == format::page_kind::GEOMETRY)
        .map(|(p, _)| Page::parse(p).expect("page"))
        .collect();
    // What the points of the shape that takes over from each group weigh, by place.
    let mut coarser: HashMap<(u32, [u32; 3]), Vec<f32>> = HashMap::new();
    let mut seen = [0usize; 3];
    for p in &pages {
        for c in p.clusters.iter().filter(|c| c.material == BAKED) {
            for q in &p.points[c.first_point as usize..][..c.point_count as usize] {
                let (at, w) = read(c, q);
                assert!((0.0..=1.0).contains(&w), "a point is {w} ground");
                seen[if w == 0.0 { 0 } else if w == 1.0 { 2 } else { 1 }] += 1;
                if c.source != NONE {
                    coarser.entry((c.source, at)).or_default().push(w);
                }
            }
        }
    }
    assert!(seen.iter().all(|n| *n > 20), "none, some and all ground: {seen:?} points");
    let (mut corners, mut wrong) = (0, 0);
    for p in &pages {
        for c in p.clusters.iter().filter(|c| c.material == BAKED) {
            let points = &p.points[c.first_point as usize..][..c.point_count as usize];
            for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                let ends = [t[0], t[1], t[2]]
                    .map(|v| read(c, &p.points[points[v as usize].target() as usize]));
                // A triangle that shrinks to nothing has no corners in the coarser shape.
                let q = ends.map(|e| Vec3::from(e.0.map(f32::from_bits)));
                if (q[1] - q[0]).cross(q[2] - q[0]).length() < 1e-4 {
                    continue;
                }
                for (at, w) in ends {
                    let Some(list) = coarser.get(&(c.group, at)) else { continue };
                    corners += 1;
                    wrong += list.iter().all(|v| (v - w).abs() > 1.5 / 4096.0) as usize;
                }
            }
        }
    }
    assert!(corners > 1000, "only {corners} corners were compared");
    assert_eq!(wrong, 0, "of {corners} corners");

    // The far record holds it as a share of 65535.
    let far = s.far;
    let count = far.header.point_count as usize;
    let whole = far.points[..count].iter().filter(|p| p.uv()[0] == 65535).count();
    assert!(whole * 2 > count, "{whole} of {count} points of the far record are all ground");
}
