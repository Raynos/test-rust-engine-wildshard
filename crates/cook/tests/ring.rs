//! `ring`: a road that runs all the way round open air stays a ring in the zone's last shape. Without the option a cook
//! writes the same bytes, and with it nothing but the last step changes.

use ::cook::wspack::{IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook, levels};
use format::Shard;

const HALF: f32 = 281.25;
const INNER: f32 = 273.5;

/// A flat road round the cell, cut into short pieces, and in the open air within it many small islands, each of which
/// wants points of its own in the last shape.
fn zone(ring: bool) -> Vec<u8> {
    let mut b = PackBuilder::new("ring", [-HALF, -60.0, -HALF, HALF, 160.0, HALF]);
    let n = 75;
    let at = |i: usize| -HALF + 2.0 * HALF * i as f32 / n as f32;
    let (mut points, mut faces) = (vec![], vec![]);
    let lines: Vec<f32> = (0..=n).map(at).filter(|v| v.abs() > INNER || v.abs() < INNER - 0.5).chain([-INNER, INNER]).collect();
    let mut lines = lines;
    lines.sort_by(f32::total_cmp);
    for i in 0..lines.len() - 1 {
        for k in 0..lines.len() - 1 {
            let (x, z) = ([lines[i], lines[i + 1]], [lines[k], lines[k + 1]]);
            if [x, z].iter().all(|v| v[0] >= -INNER && v[1] <= INNER) {
                continue;
            }
            let from = points.len() as u32;
            points.extend([[x[0], 0.0, z[0]], [x[0], 0.0, z[1]], [x[1], 0.0, z[1]], [x[1], 0.0, z[0]]]);
            faces.extend([[from, from + 1, from + 2], [from, from + 2, from + 3]]);
        }
    }
    let road = b.mesh("road", &points, &faces, &[]);
    b.place(road, 0, Kind::Static, &[IDENTITY]);
    let (mut points, mut faces) = (vec![], vec![]);
    for i in 0..100u32 {
        let (x, z) = ((i % 10) as f32 * 48.0 - 216.0, (i / 10) as f32 * 48.0 - 216.0);
        let y = ((i * 37) % 100) as f32 * 1.8 - 40.0;
        let from = points.len() as u32;
        points.extend([[x - 14.0, y, z - 14.0], [x + 14.0, y, z - 14.0], [x + 14.0, y, z + 14.0], [x - 14.0, y, z + 14.0], [x, y + 9.0, z], [x, y - 22.0, z]]);
        for k in 0..4 {
            faces.extend([[from + 4, from + (k + 1) % 4, from + k], [from + 5, from + k, from + (k + 1) % 4]]);
        }
    }
    let islands = b.mesh("islands", &points, &faces, &[]);
    b.place(islands, 0, Kind::Static, &[IDENTITY]);
    cook(&b.finish(), &Options { ring, ..Default::default() }).unwrap().file
}

/// Such a road as nobody lays it out: other places on its inner edge than on its outer one, none of them evenly apart, and the
/// inner edge up to 1.5 m off its line. The outer one is the cell's border.
fn uneven() -> Vec<u8> {
    let mut b = PackBuilder::new("uneven", [-HALF, -60.0, -HALF, HALF, 160.0, HALF]);
    let mut seed = 7u32;
    let mut any = move || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 8) as f32 / (1u32 << 24) as f32
    };
    // Places round the cell as numbers from 0 to 4, a whole one at each corner.
    let mut rim = |n: usize, half: f32, off: f32| -> Vec<(f32, [f32; 3])> {
        let mut at: Vec<f32> = (0..n).map(|_| any() * 4.0).filter(|s| (s - s.round()).abs() > 0.002).chain([0.0, 1.0, 2.0, 3.0]).collect();
        at.sort_by(f32::total_cmp);
        at.dedup_by(|a, b| *a - *b < 0.002);
        let mut l: Vec<_> = at.into_iter().map(|s| {
            let (along, across) = ((s.fract() * 2.0 - 1.0) * half, if s.fract() == 0.0 { half } else { half + (any() * 2.0 - 1.0) * off });
            (s, [[along, 0.0, -across], [across, 0.0, along], [-along, 0.0, across], [-across, 0.0, -along]][s as usize])
        }).collect();
        l.push((4.0, l[0].1));
        l
    };
    let (outer, inner) = (rim(260, HALF, 0.0), rim(170, INNER, 1.5));
    let (mut points, mut faces) = (vec![], vec![]);
    let (mut i, mut k) = (0, 0);
    while i + 1 < outer.len() || k + 1 < inner.len() {
        let out = k + 1 == inner.len() || i + 1 < outer.len() && outer[i + 1].0 <= inner[k + 1].0;
        let next = if out { outer[i + 1].1 } else { inner[k + 1].1 };
        let (a, c) = (outer[i].1, inner[k].1);
        let up = (next[2] - a[2]) * (c[0] - a[0]) - (next[0] - a[0]) * (c[2] - a[2]) > 0.0;
        let from = points.len() as u32;
        points.extend(if up { [a, next, c] } else { [a, c, next] });
        faces.push([from, from + 1, from + 2]);
        if out { i += 1 } else { k += 1 }
    }
    let road = b.mesh("road", &points, &faces, &[]);
    b.place(road, 0, Kind::Static, &[IDENTITY]);
    let (mut points, mut faces) = (vec![], vec![]);
    for i in 0..100u32 {
        let (x, z) = ((i % 10) as f32 * 48.0 - 216.0, (i / 10) as f32 * 48.0 - 216.0);
        let y = ((i * 53) % 100) as f32 * 1.8 - 40.0;
        let from = points.len() as u32;
        points.extend([[x - 14.0, y, z - 14.0], [x + 14.0, y, z - 14.0], [x + 14.0, y, z + 14.0], [x - 14.0, y, z + 14.0], [x, y + 9.0, z], [x, y - 22.0, z]]);
        for k in 0..4 {
            faces.extend([[from + 4, from + (k + 1) % 4, from + k], [from + 5, from + k, from + (k + 1) % 4]]);
        }
    }
    let islands = b.mesh("islands", &points, &faces, &[]);
    b.place(islands, 0, Kind::Static, &[IDENTITY]);
    cook(&b.finish(), &Options { ring: true, ..Default::default() }).unwrap().file
}

/// The triangles of the last shape, from above.
fn last(file: &[u8]) -> Vec<[[f64; 2]; 3]> {
    let far = Shard::parse(file).unwrap().far;
    let step = 2f64.powi(-far.header.grid_log2);
    let place = |i: u32| {
        let p = far.points()[(i & 255) as usize].pos();
        [p[0] as f64 * step + far.header.origin[0] as f64, p[2] as f64 * step + far.header.origin[2] as f64]
    };
    far.triangles().iter().map(|&t| [t, t >> 8, t >> 16].map(place)).collect()
}
/// How much of a line of places inside the road, 5 m from its edge, is covered, and how much of the road itself.
fn covered(tris: &[[[f64; 2]; 3]], half: f64) -> f64 {
    let over = |x: f64, z: f64| {
        tris.iter().any(|t| {
            let side = |a: [f64; 2], b: [f64; 2]| (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
            let s = [side(t[0], t[1]), side(t[1], t[2]), side(t[2], t[0])];
            let flat = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
            flat.abs() > 1e-6 && (s.iter().all(|v| *v >= -1e-6) || s.iter().all(|v| *v <= 1e-6))
        })
    };
    let n = 200;
    let hit = (0..n).flat_map(|i| {
        let v = (i as f64 + 0.5) / n as f64 * 2.0 * half - half;
        [(v, -half), (v, half), (-half, v), (half, v)]
    });
    hit.filter(|&(x, z)| over(x, z)).count() as f64 / (4 * n) as f64
}

#[test]
fn the_road_stays_open_in_its_middle_and_whole_all_round() {
    let (usual, held) = (last(&zone(false)), last(&zone(true)));
    println!("inside the road {:.3}, then {:.3}; the road {:.3}, then {:.3}", covered(&usual, 262.0), covered(&held, 262.0), covered(&usual, 278.0), covered(&held, 278.0));
    assert!(covered(&held, 262.0) < 0.02, "nothing closes inside the road");
    assert!(covered(&held, 278.0) > 0.999, "the road has no gap");
}

#[test]
fn an_uneven_road_stays_whole_too() {
    let held = last(&uneven());
    println!("uneven: inside the road {:.3}; the road {:.3}", covered(&held, 262.0), covered(&held, 278.0));
    assert!(covered(&held, 262.0) < 0.02, "nothing closes inside the road");
    assert!(covered(&held, 278.0) > 0.999, "the road has no gap");
}

#[test]
fn only_the_last_step_changes() {
    let (usual, held) = (zone(false), zone(true));
    assert!(::cook::cooked_by(&held).unwrap().contains("a ring's inner corners held"));
    assert!(!::cook::cooked_by(&usual).unwrap().contains("ring"));
    let steps = |file: &[u8]| levels::read(file).unwrap().0.iter().map(|l| (l.model, l.from.to_bits(), l.tris.iter().map(|t| t.map(|p| p.to_array().map(f32::to_bits))).collect::<Vec<_>>())).collect::<Vec<_>>();
    assert!(steps(&usual) == steps(&held), "every step before the last shape is the same");
}
