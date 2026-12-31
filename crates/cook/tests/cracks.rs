//! The proof that detail changes can't tear, on whole cooked files.

use ::cook::bvh::Bvh;
use ::cook::prove::{Prover, Rng, Sabotage};
use ::cook::wspack::{IDENTITY, Kind, Pack, PackBuilder};
use ::cook::{Options, cook as cook_pack};
use glam::Vec3;
use std::collections::HashMap;

type Shape = (Vec<[f32; 3]>, Vec<[u32; 3]>, Vec<[f32; 4]>);

/// Cheap smooth noise.
fn noise(p: Vec3) -> f32 {
    let wave = |f: f32, a: f32| {
        a * ((p.x * f + 1.3).sin() * (p.z * f * 1.1 + 0.7).cos() + (p.y * f * 0.9 + p.x * f * 0.4).sin())
    };
    wave(0.11, 1.0) + wave(0.37, 0.35) + wave(1.3, 0.1)
}

fn paint(p: Vec3) -> [f32; 4] {
    let v = (noise(p * 0.7) * 0.3 + 0.5).clamp(0.05, 1.0);
    let path = if (p.x * 0.05).sin().abs() < 0.12 { 0.5 } else { 0.0 };
    [v * 0.5 + path * 0.4, v, v * 0.3, 1.0]
}

/// A closed ball of `n` x `2n` patches, pushed about by `bend`.
fn ball(n: u32, bend: impl Fn(Vec3) -> Vec3) -> Shape {
    let (rows, cols) = (n, n * 2);
    let mut pos = vec![Vec3::Y];
    for r in 1..rows {
        let a = r as f32 / rows as f32 * std::f32::consts::PI;
        for c in 0..cols {
            let b = c as f32 / cols as f32 * std::f32::consts::TAU;
            pos.push(Vec3::new(a.sin() * b.cos(), a.cos(), a.sin() * b.sin()));
        }
    }
    pos.push(-Vec3::Y);
    let last = pos.len() as u32 - 1;
    let at = |r: u32, c: u32| match r {
        0 => 0,
        r if r == rows => last,
        r => 1 + (r - 1) * cols + c % cols,
    };
    let mut tris = Vec::new();
    for r in 0..rows {
        for c in 0..cols {
            let (a, b, d, e) = (at(r, c), at(r, c + 1), at(r + 1, c), at(r + 1, c + 1));
            if r > 0 {
                tris.push([a, b, e]);
            }
            if r + 1 < rows {
                tris.push([a, e, d]);
            }
        }
    }
    let pos: Vec<Vec3> = pos.into_iter().map(bend).collect();
    let col = pos.iter().map(|&p| paint(p)).collect();
    (pos.iter().map(|p| p.to_array()).collect(), tris, col)
}

/// An island whose rim hangs out over a narrow waist.
fn island(n: u32) -> Shape {
    ball(n, |d| {
        let waist = 1.0 - 0.55 * (-(d.y + 0.35).powi(2) * 14.0).exp();
        let p = Vec3::new(d.x * 70.0 * waist, d.y * if d.y > 0.0 { 14.0 } else { 45.0 }, d.z * 60.0 * waist);
        p + d * noise(p) * 2.2 + Vec3::new(12.0, 60.0, -20.0)
    })
}

/// A rock with a tunnel right through it: a ring, seen from inside and out.
fn cave(n: u32) -> Shape {
    let (rows, cols) = (n, n * 2);
    let mut pos = Vec::new();
    for r in 0..rows {
        let a = r as f32 / rows as f32 * std::f32::consts::TAU;
        for c in 0..cols {
            let b = c as f32 / cols as f32 * std::f32::consts::TAU;
            let ring = 30.0 + 16.0 * a.cos();
            let p = Vec3::new(ring * b.cos(), 16.0 * a.sin() * 1.4, ring * b.sin());
            pos.push(p + p.normalize() * noise(p) * 1.5 + Vec3::new(-60.0, 10.0, 60.0));
        }
    }
    let at = |r: u32, c: u32| (r % rows) * cols + c % cols;
    let mut tris = Vec::new();
    for r in 0..rows {
        for c in 0..cols {
            let (a, b, d, e) = (at(r, c), at(r, c + 1), at(r + 1, c), at(r + 1, c + 1));
            tris.extend([[a, d, e], [a, e, b]]);
        }
    }
    let col = pos.iter().map(|&p| paint(p)).collect();
    (pos.iter().map(|p: &Vec3| p.to_array()).collect(), tris, col)
}

/// Open ground, 300 m wide, flat but for a few soft hills.
fn ground(n: u32) -> Shape {
    let mut pos = Vec::new();
    for z in 0..=n {
        for x in 0..=n {
            let p = Vec3::new(x as f32 / n as f32 - 0.5, 0.0, z as f32 / n as f32 - 0.5) * 300.0;
            let hill = (noise(p * 0.4) - 0.6).max(0.0) * 6.0;
            pos.push(p + Vec3::Y * hill);
        }
    }
    let at = |x: u32, z: u32| z * (n + 1) + x;
    let mut tris = Vec::new();
    for z in 0..n {
        for x in 0..n {
            let (a, b, c, d) = (at(x, z), at(x + 1, z), at(x, z + 1), at(x + 1, z + 1));
            tris.extend([[a, c, d], [a, d, b]]);
        }
    }
    let col = pos.iter().map(|&p| paint(p)).collect();
    (pos.iter().map(|p: &Vec3| p.to_array()).collect(), tris, col)
}

fn pack(shapes: &[Shape], rocks: usize) -> Vec<u8> {
    let mut b = PackBuilder::new("cracks", [-160.0, -30.0, -160.0, 160.0, 90.0, 160.0]);
    for (i, (pos, tris, col)) in shapes.iter().enumerate() {
        let m = b.mesh(&format!("shape{i}"), pos, tris, col);
        b.place(m, 0, Kind::Static, &[IDENTITY]);
    }
    if rocks > 0 {
        let (pos, tris, col) = ball(14, |d| d * (1.5 + noise(d * 9.0) * 0.4));
        let m = b.mesh("rock", &pos, &tris, &col);
        let mut rng = Rng(5);
        let list: Vec<[f32; 12]> = (0..rocks)
            .map(|_| {
                let (s, a) = (rng.range(0.5, 1.6), rng.range(0.0, std::f32::consts::TAU));
                let (x, z) = (rng.range(-140.0, 140.0), rng.range(-140.0, 140.0));
                [s * a.cos(), 0.0, s * a.sin(), x, 0.0, s, 0.0, 0.6, -s * a.sin(), 0.0, s * a.cos(), z]
            })
            .collect();
        b.place(m, 0, Kind::Rock, &list);
    }
    b.finish()
}

/// The source's own triangles, in zone metres.
fn triangles(shapes: &[Shape]) -> Vec<[Vec3; 3]> {
    shapes
        .iter()
        .flat_map(|(pos, tris, _)| tris.iter().map(|t| t.map(|v| Vec3::from(pos[v as usize]))))
        .collect()
}

/// Edges with no partner running the other way. On a closed shape each is a tear. This
/// judges the picture alone and shares nothing with the proof.
fn open_edges(drawn: &[::cook::prove::Drawn]) -> usize {
    let mut edges: HashMap<[[u32; 3]; 2], i32> = HashMap::new();
    for (t, ..) in drawn {
        let t = t.map(|p| p.to_array().map(f32::to_bits));
        if t[0] == t[1] || t[1] == t[2] || t[2] == t[0] {
            continue;
        }
        for k in 0..3 {
            let (a, b) = (t[k], t[(k + 1) % 3]);
            let (key, way) = if a < b { ([a, b], 1) } else { ([b, a], -1) };
            *edges.entry(key).or_default() += way;
        }
    }
    edges.values().filter(|n| **n != 0).count()
}

fn prove(name: &str, shapes: &[Shape], rocks: usize, cuts: usize) {
    let bytes = pack(shapes, rocks);
    let cooked = cook_pack(&bytes, &Options::default()).expect(name);
    let source = triangles(shapes);
    let tree = Bvh::new(&source);
    let mut p = Prover::new(&cooked.file).expect(name);
    let mut rng = Rng(42);
    for i in 0..cuts {
        let cut = p.any_cut(i, &mut rng);
        let drawn = p.check(&cut).unwrap_or_else(|e| panic!("{name}, cut {i}: {e}"));
        if ["island", "cave"].contains(&name) {
            assert_eq!(open_edges(&drawn), 0, "{name}, cut {i} is torn, and the proof missed it");
        }
        if rocks == 0 && i % 5 == 0 {
            p.check_distance(&cut, &drawn, &source, &tree, 400, &mut rng)
                .unwrap_or_else(|e| panic!("{name}, cut {i}: {e}"));
        }
    }
    let s = &p.stats;
    println!(
        "{name}: {} source triangles, {} groups, {} cuts, {} triangles followed, {} mid-morph, \
         {} distances, worst {:.0}% of its bound",
        source.len(),
        p.group_count(),
        s.cuts,
        s.triangles,
        s.morphing,
        s.distances,
        s.worst_error * 100.0
    );
    println!("{}", cooked.report.text);
    assert!(s.morphing > cuts, "{name}: too few groups were caught mid-morph");
}

#[test]
fn island_with_overhang() {
    prove("island", &[island(110)], 0, 240);
}

#[test]
fn cave_through_rock() {
    prove("cave", &[cave(100)], 0, 240);
}

#[test]
fn flat_ground_with_border() {
    prove("ground", &[ground(170)], 0, 240);
}

/// Hills with a flat strip around them that ends on the border of the zone's cell, and
/// walls of another colour that stand on the ground, close to it but not part of it.
fn cell() -> Shape {
    let half = 281.25;
    let n = 150;
    let mut pos = Vec::new();
    for i in 0..=n {
        for k in 0..=n {
            let at = |v: i32| (v as f32 / n as f32 * 2.0 - 1.0) * half;
            let (x, z) = (at(i), at(k));
            let inside = ((262.0 - x.abs().max(z.abs())) / 40.0).clamp(0.0, 1.0);
            pos.push(Vec3::new(x, inside * (4.0 + 5.0 * noise(Vec3::new(x, 0.0, z) * 0.5)), z));
        }
    }
    let mut tris = Vec::new();
    for i in 0..n as u32 {
        for k in 0..n as u32 {
            let a = i * (n as u32 + 1) + k;
            let (b, c, d) = (a + 1, a + n as u32 + 1, a + n as u32 + 2);
            tris.extend([[a, b, d], [a, d, c]]);
        }
    }
    let mut col: Vec<[f32; 4]> = pos.iter().map(|&p| paint(p)).collect();
    let mut rng = Rng(9);
    for _ in 0..900 {
        let (x, z, l) = (rng.range(-240.0, 240.0), rng.range(-240.0, 240.0), rng.range(1.0, 5.0));
        let first = pos.len() as u32;
        let y = 4.3 + 5.0 * noise(Vec3::new(x, 0.0, z) * 0.5);
        for (dx, dy) in [(-l, 0.0), (l, 0.0), (l, 3.0), (-l, 3.0)] {
            pos.push(Vec3::new(x + dx, y + dy, z));
            col.push([0.02, 0.02, 0.02, 1.0]);
        }
        tris.extend([[0, 1, 2], [0, 2, 3]].map(|t| t.map(|v| v + first)));
    }
    (pos.iter().map(|p| p.to_array()).collect(), tris, col)
}

#[test]
fn neighbouring_cells_meet() {
    let cooked = cook_pack(&pack(&[cell()], 0), &Options::default()).expect("cell");
    let mut p = Prover::new(&cooked.file).expect("cell");
    let said = p.run(60, 3).expect("cell");
    assert!(said.contains("end to end"), "the border wasn't checked: {said}");
    // A shape that moved in by a hand's breadth at one place is noticed.
    let mut drawn = p.check(&vec![0.0; p.group_count()]).expect("far record");
    assert_eq!(::cook::prove::outline(&drawn, 281.25), Ok(()));
    // Neighbours are cooked apart, so all they share is the line itself: level here, and covered from end to end. Where
    // points lie on it is up to each of them, and the far record may need none but the corners.
    let on_line = |v: &Vec3| v.x.abs() == 281.25 || v.z.abs() == 281.25;
    assert!(drawn.iter().flat_map(|d| d.0).filter(on_line).all(|v| v.y == 0.0), "the border isn't level");
    let east = |v: &Vec3| v.x == 281.25;
    let place = drawn.iter().flat_map(|d| d.0).find(east).expect("a point on the border");
    drawn.iter_mut().flat_map(|d| &mut d.0).filter(|v| **v == place).for_each(|v| v.x -= 0.1);
    assert!(::cook::prove::outline(&drawn, 281.25).is_err());
}

/// An island with a sky of its own doesn't darken the sea floor far below it, nor does a
/// ceiling of water that is marked as throwing no shade.
#[test]
fn only_what_stands_in_a_space_shades_it() {
    use ::cook::scene::{sets, shade, sources};
    let light = |space_of_roof: usize, shade_of_roof: Option<bool>| {
        let mut b = PackBuilder::new("spaces", [-50.0, 0.0, -50.0, 50.0, 40.0, 50.0]);
        let mut below = PackBuilder::new("spaces", [0.0; 6]).json.spaces;
        b.json.spaces.append(&mut below);
        let square = |y: f32| [[-50.0, y, -50.0], [50.0, y, -50.0], [50.0, y, 50.0], [-50.0, y, 50.0]];
        for (name, y, space) in [("floor", 0.0, 0), ("roof", 5.0, space_of_roof)] {
            let m = b.mesh(name, &square(y), &[[0, 2, 1], [0, 3, 2]], &[]);
            let i = b.place(m, 0, Kind::Static, &[IDENTITY]);
            b.json.instances[i].space = space;
            b.json.instances[i].shade = shade_of_roof.filter(|_| name == "roof");
        }
        let bytes = b.finish();
        let pack = Pack::read(&bytes).expect("pack");
        let (src, all) = (sources(&pack).expect("meshes"), sets(&pack).expect("sets"));
        let sun = pack.json.spaces[0].sun.as_ref().map(|s| Vec3::from(s.dir));
        shade(&pack, &src, &all).at(0, &[Vec3::ZERO], Vec3::Y, sun)
    };
    let (under, apart, clear) = (light(0, None), light(1, None), light(0, Some(false)));
    assert!(under[0] == 0.0 && under[1] < 0.1, "a roof in the same space: {under:?}");
    assert_eq!(apart, [1.0, 1.0], "a roof in another space");
    assert_eq!(clear, [1.0, 1.0], "a roof that throws no shade");
}

/// The plain trunk of a tree is much slimmer than the full one with its branches, but as high. It lies all inside it.
#[test]
fn a_plain_trunk_has_the_light_of_the_full_one() {
    use ::cook::wspack::Far;
    let cook = |shade: Option<bool>| {
        let mut b = PackBuilder::new("trunks", [-100.0, 0.0, -100.0, 100.0, 40.0, 100.0]);
        let quad = |x: [f32; 2], y: f32| [[x[0], y, -100.0], [x[1], y, -100.0], [x[1], y, 100.0], [x[0], y, 100.0]];
        let land = b.mesh("land", &quad([-100.0, 100.0], 0.0), &[[0, 2, 1], [0, 3, 2]], &[]);
        b.place(land, 0, Kind::Static, &[IDENTITY]);
        let roof = b.mesh("roof", &quad([-100.0, 0.0], 30.0), &[[0, 2, 1], [0, 3, 2]], &[]);
        b.place(roof, 0, Kind::Static, &[IDENTITY]);
        let at: Vec<[f32; 12]> = (0..64).map(|i| {
            let mut to = IDENTITY;
            (to[3], to[7], to[11]) = ((i % 8) as f32 * 20.0 - 70.0, 0.1, (i / 8) as f32 * 20.0 - 70.0);
            to
        }).collect();
        for (name, half, high, gone) in [("full", 0.7, 4.0, 200.0), ("plain", 0.08, 3.85, 900.0)] {
            let p: Vec<[f32; 3]> = (0..8).map(|i| [0, 1, 2].map(|k| match (k, i >> k & 1 == 1) {
                (1, up) => if up { high } else { 0.0 },
                (_, up) => if up { half } else { -half },
            })).collect();
            let t = [[0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6]];
            let m = b.mesh(name, &p, &t, &[]);
            let i = b.place(m, 0, Kind::Rock, &at);
            (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), Some(gone));
            b.json.instances[i].shade = if gone == 900.0 { shade } else { None };
        }
        let file = ::cook::cook(&b.finish(), &Options::default()).expect("cook").file;
        let s = format::Shard::parse(&file).expect("shard");
        let pages = s.decode_all_pages().expect("pages");
        let mut lights: Vec<([i32; 2], bool, [u8; 2])> = vec![];
        for (_, page) in s.tables.pages.iter().zip(pages.chunks(format::PAGE_SIZE)).filter(|p| p.0.kind == format::types::page_kind::INSTANCES) {
            let (runs, list) = format::Page::parse_instances(page).expect("placements");
            for r in runs {
                lights.extend(list[r.first as usize..][..r.count as usize].iter().map(|c| ([c.pos[0].round() as i32, c.pos[2].round() as i32], r.gone_at > 500.0, c.light)));
            }
        }
        lights.sort_unstable();
        assert_eq!(lights.len(), 128);
        lights
    };
    assert!(cook(None).chunks(2).all(|l| l[1].2[1] < 20), "without the mark it is dark inside the full one");
    for l in cook(Some(false)).chunks(2) {
        assert!(l[0].0 == l[1].0 && !l[0].1 && l[1].1, "one of each at a place: {l:?}");
        assert!(l[0].2[1] > 25 && (0..2).all(|k| l[0].2[k].abs_diff(l[1].2[k]) < 6), "the plain trunk is lit as the full one: {l:?}");
    }
}

/// A copy has one light, measured above its top. A copy whose top lies in a neighbour is still lit on its sides.
#[test]
fn a_copy_whose_top_lies_in_another_thing_has_the_light_of_its_faces() {
    use ::cook::wspack::Far;
    let mut b = PackBuilder::new("tops", [-200.0, 0.0, -200.0, 200.0, 40.0, 200.0]);
    let land = b.mesh("land", &[[-200.0, 0.0, -200.0], [200.0, 0.0, -200.0], [200.0, 0.0, 200.0], [-200.0, 0.0, 200.0]], &[[0, 2, 1], [0, 3, 2]], &[]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let mut block = |name: &str, x: f32, y: f32| {
        let p: Vec<[f32; 3]> = (0..8).map(|i| std::array::from_fn(|k| [x, y, x][k] * if i >> k & 1 == 1 { 1.0 } else { -1.0 })).collect();
        let t = [[0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6]];
        b.mesh(name, &p, &t, &[])
    };
    // Every second post has a cap that hides the uppermost of its four metres.
    let (post, cap) = (block("post", 0.5, 2.0), block("cap", 0.6, 0.5));
    let at = |i: usize, y: f32| {
        let mut to = IDENTITY;
        (to[3], to[7], to[11]) = ((i % 16) as f32 * 20.0 - 150.0, y, (i / 16) as f32 * 20.0 - 150.0);
        to
    };
    let i = b.place(post, 0, Kind::Rock, &(0..256).map(|i| at(i, 2.0)).collect::<Vec<_>>());
    (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), Some(300.0));
    b.place(cap, 0, Kind::Static, &(0..256).step_by(2).map(|i| at(i, 3.6)).collect::<Vec<_>>());
    let file = ::cook::cook(&b.finish(), &Options::default()).expect("cook").file;
    let s = format::Shard::parse(&file).expect("shard");
    let pages = s.decode_all_pages().expect("pages");
    let mut sky = [vec![], vec![]];
    for (_, page) in s.tables.pages.iter().zip(pages.chunks(format::PAGE_SIZE)).filter(|p| p.0.kind == format::types::page_kind::INSTANCES) {
        let (runs, list) = format::Page::parse_instances(page).expect("placements");
        for c in runs.iter().flat_map(|r| &list[r.first as usize..][..r.count as usize]).filter(|c| (c.pos[1] - 2.0).abs() < 0.01) {
            let i = (0..256).find(|&i| (at(i, 0.0)[3] - c.pos[0]).abs() < 0.1 && (at(i, 0.0)[11] - c.pos[2]).abs() < 0.1).expect("a post");
            sky[i % 2].push(c.light[1]);
        }
    }
    let [capped, open] = sky;
    assert!(capped.len() >= 128 && open.len() >= 128, "{} and {} posts", capped.len(), open.len());
    assert!(open.iter().all(|&l| l > 250), "an open post keeps the light above its top: {open:?}");
    assert!(capped.iter().all(|&l| l > 60), "a capped post is lit on its sides: {capped:?}");
}

/// A rock that leaves, and a plainer one inside it that stays and throws no shade: when the first goes, the second
/// has to look the same, whether it is a copy or part of the zone's own shape. Without the mark it lies in the shade
/// of the first.
#[test]
fn a_plain_rock_has_the_light_of_the_one_it_stands_in_for() {
    use ::cook::wspack::Far;
    // Light and colour of all that is drawn of the rocks, by rock: of the full ones, then of the plain ones.
    let look = |rocks: usize, kind: Kind, shade: Option<bool>, takes: Option<bool>| -> [Vec<Vec<[u8; 5]>>; 2] {
        let mut b = PackBuilder::new("rocks", [-100.0, 0.0, -100.0, 100.0, 40.0, 100.0]);
        let quad = |l: [[f32; 3]; 4]| (l, [[0u32, 2, 1], [0, 3, 2]]);
        let (p, t) = quad([[-100.0, 0.0, -100.0], [100.0, 0.0, -100.0], [100.0, 0.0, 100.0], [-100.0, 0.0, 100.0]]);
        let land = b.mesh("land", &p, &t, &[]);
        b.place(land, 0, Kind::Static, &[IDENTITY]);
        // A roof over half of the rocks.
        let (p, t) = quad([[-100.0, 30.0, -100.0], [0.0, 30.0, -100.0], [0.0, 30.0, 100.0], [-100.0, 30.0, 100.0]]);
        let roof = b.mesh("roof", &p, &t, &[]);
        b.place(roof, 0, Kind::Static, &[IDENTITY]);
        // And a knoll away from them: a zone that is flat and evenly lit has no last step for the rocks to end in.
        let p = [[80.0, -1.0, 60.0], [96.0, -1.0, 60.0], [96.0, -1.0, 76.0], [80.0, -1.0, 76.0], [87.0, 5.0, 69.0]];
        let knoll = b.mesh("knoll", &p, &[[0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 0]], &[]);
        b.place(knoll, 0, Kind::Static, &[IDENTITY]);
        let block = |b: &mut PackBuilder, name: &str, half: f32| {
            let p: Vec<[f32; 3]> = (0..8).map(|i| std::array::from_fn(|k| if i >> k & 1 == 1 { half } else { -half })).collect();
            let t = [[0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6]];
            b.mesh(name, &p, &t, &[])
        };
        let (full, plain) = (block(&mut b, "full", 2.0), block(&mut b, "plain", 1.7));
        let at: Vec<[f32; 12]> = (0..rocks).map(|i| {
            let mut to = IDENTITY;
            (to[3], to[7], to[11]) = ((i % 16) as f32 * 10.0 - 75.0, 4.0, (i / 16) as f32 * 10.0 - 40.0);
            to
        }).collect();
        let i = b.place(full, 0, Kind::Rock, &at);
        (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), Some(200.0));
        let i = b.place(plain, 0, kind, &at);
        b.json.instances[i].shade = shade;
        b.json.materials[0].takes_shade = takes;
        if kind == Kind::Rock {
            (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), Some(900.0));
        }
        let file = ::cook::cook(&b.finish(), &Options::default()).expect("cook").file;
        let s = format::Shard::parse(&file).expect("shard");
        let pages = s.decode_all_pages().expect("pages");
        let groups: Vec<_> = s.tables.groups.iter().collect();
        let mut out = [vec![vec![]; rocks], vec![vec![]; rocks]];
        // Which rock a place belongs to, and which of the two: they reach 2 and 1.7 m from its middle.
        let which = |v: [f32; 3]| at.iter().position(|to| (0..3).all(|k| (v[k] - to[k * 4 + 3]).abs() < 2.1))
            .map(|i| (i, (0..3).all(|k| (v[k] - at[i][k * 4 + 3]).abs() < 1.8) as usize));
        let mut own: Vec<Vec<([f32; 3], [u8; 5])>> = vec![vec![]; s.tables.models.len()];
        let each = |f: &mut dyn FnMut(usize, [f32; 3], [u8; 5])| {
            for (_, page) in s.tables.pages.iter().zip(pages.chunks(format::PAGE_SIZE)).filter(|p| p.0.kind == format::types::page_kind::GEOMETRY) {
                let p = format::Page::parse(page).expect("page");
                // What takes the place of nothing finer: the finest shape of all.
                for c in p.clusters.iter().filter(|c| c.source == format::NONE) {
                    for v in &p.points[c.first_point as usize..][..c.point_count as usize] {
                        let at = std::array::from_fn(|k| c.origin[k] + v.pos()[k] as f32 * 2f32.powi(-(c.grid_log2 as i32)));
                        let ([r, g, b, _], [sun, sky]) = (v.color(), v.light());
                        f(groups[c.group as usize].model as usize, at, [r, g, b, sun, sky]);
                    }
                }
            }
        };
        each(&mut |model, v, l| match model {
            0 => if let Some((i, k)) = which(v) { out[k][i].push(l) },
            m => own[m].push((v, l)),
        });
        for (_, page) in s.tables.pages.iter().zip(pages.chunks(format::PAGE_SIZE)).filter(|p| p.0.kind == format::types::page_kind::INSTANCES) {
            let (runs, list) = format::Page::parse_instances(page).expect("placements");
            for r in runs {
                for i in &list[r.first as usize..][..r.count as usize] {
                    for (v, l) in &own[r.model as usize] {
                        let Some((rock, k)) = which(std::array::from_fn(|k| v[k] + i.pos[k])) else { continue };
                        let lit = |own: u8, k: usize| (own as u32 * i.light[k] as u32).div_ceil(255) as u8;
                        out[k][rock].push([l[0], l[1], l[2], lit(l[3], 0), lit(l[4], 1)]);
                    }
                }
            }
        }
        for (k, l) in out.iter().enumerate() {
            assert!(l.iter().all(|l| !l.is_empty()), "{} rocks of form {k} aren't there", l.iter().filter(|l| l.is_empty()).count());
        }
        out
    };
    let apart = |[full, plain]: &[Vec<Vec<[u8; 5]>>; 2]| -> u8 {
        let far = |a: &[[u8; 5]], b: &[[u8; 5]]| a.iter().flat_map(|a| b.iter().flat_map(move |b| (0..5).map(move |k| a[k].abs_diff(b[k])))).max();
        full.iter().zip(plain).filter_map(|(a, b)| far(a, b)).max().unwrap_or(0)
    };
    for (rocks, kind) in [(64, Kind::Rock), (16, Kind::Static)] {
        let with = look(rocks, kind, Some(false), None);
        let suns: Vec<u8> = with[0].iter().map(|l| l[0][3]).collect();
        assert!(suns.contains(&255) && suns.iter().any(|s| *s < 100), "some stand in the sun and some don't: {suns:?}");
        assert!(apart(&with) < 6, "{} of 255 apart as {kind:?}", apart(&with));
        assert!(apart(&look(rocks, kind, None, None)) > 100, "without the mark the plain one is in the shade of the full one");
        // What takes no shade has the whole sun under the roof as well, and there still less of the sky.
        let whole = look(rocks, kind, Some(false), Some(false));
        assert!(whole.iter().flatten().flatten().all(|l| l[3] == 255), "whole sun on all of them as {kind:?}");
        assert!(whole.iter().flatten().flatten().any(|l| l[4] < 200), "the roof still hides the sky as {kind:?}");
    }
}

/// A tree is a crown and a trunk, which stands in the crown's shade. The plain tree for afar is much more like the
/// trunk in size, but what one saw before was the crown. The cook says so itself if light jumps at such a place.
#[test]
fn a_plain_tree_has_the_light_of_the_crown_and_not_of_the_trunk() {
    use ::cook::wspack::Far;
    let cook = |shade: Option<bool>| {
        let mut b = PackBuilder::new("trees", [-100.0, 0.0, -100.0, 100.0, 40.0, 100.0]);
        let p = [[-100.0, 0.0, -100.0], [100.0, 0.0, -100.0], [100.0, 0.0, 100.0], [-100.0, 0.0, 100.0]];
        let land = b.mesh("land", &p, &[[0, 2, 1], [0, 3, 2]], &[]);
        b.place(land, 0, Kind::Static, &[IDENTITY]);
        // A roof over half of it, as with the rocks: on flat land alone the zone has no last step for them to end in.
        let p = [[-100.0, 30.0, -100.0], [0.0, 30.0, -100.0], [0.0, 30.0, 100.0], [-100.0, 30.0, 100.0]];
        let roof = b.mesh("roof", &p, &[[0, 2, 1], [0, 3, 2]], &[]);
        b.place(roof, 0, Kind::Static, &[IDENTITY]);
        let block = |b: &mut PackBuilder, name: &str, half: f32, low: f32, high: f32| {
            let p: Vec<[f32; 3]> = (0..8).map(|i| [0, 1, 2].map(|k| match (k, i >> k & 1 == 1) {
                (1, up) => if up { high } else { low },
                (_, up) => if up { half } else { -half },
            })).collect();
            let t = [[0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6]];
            b.mesh(name, &p, &t, &[])
        };
        let trees = [block(&mut b, "trunk", 0.7, 0.0, 3.0), block(&mut b, "crown", 2.0, 1.4, 4.0), block(&mut b, "plain", 1.7, 0.0, 4.0)];
        let at: Vec<[f32; 12]> = (0..64).map(|i| {
            let mut to = IDENTITY;
            (to[3], to[7], to[11]) = ((i % 8) as f32 * 20.0 - 70.0, 0.1, (i / 8) as f32 * 20.0 - 70.0);
            to
        }).collect();
        for (m, gone) in trees.into_iter().zip([200.0, 200.0, 900.0]) {
            let i = b.place(m, 0, Kind::Rock, &at);
            (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), Some(gone));
            if gone == 900.0 {
                b.json.instances[i].shade = shade;
            }
        }
        let cooked = ::cook::cook(&b.finish(), &Options::default()).expect("cook");
        let s = format::Shard::parse(&cooked.file).expect("shard");
        let pages = s.decode_all_pages().expect("pages");
        // The sun on the copies of each shape in the open, told apart by where they go: 900 m or, of the two that go at 200,
        // the lighter kind first.
        let mut suns: std::collections::BTreeMap<(bool, u16), Vec<u8>> = Default::default();
        for (_, page) in s.tables.pages.iter().zip(pages.chunks(format::PAGE_SIZE)).filter(|p| p.0.kind == format::types::page_kind::INSTANCES) {
            let (runs, list) = format::Page::parse_instances(page).expect("placements");
            for r in runs {
                suns.entry((r.gone_at > 500.0, r.model)).or_default().extend(list[r.first as usize..][..r.count as usize].iter().filter(|i| i.pos[0] > 5.0).map(|i| i.light[0]));
            }
        }
        (suns, cooked.report.text)
    };
    let (suns, said) = cook(Some(false));
    let full: Vec<u8> = suns.iter().filter(|s| !s.0.0).map(|s| *s.1.iter().max().unwrap()).collect();
    assert!(full.contains(&255) && full.iter().any(|s| *s < 30), "a crown in the sun and a trunk in the shade: {full:?}");
    let plain: Vec<u8> = suns.iter().filter(|s| s.0.0).flat_map(|s| s.1.clone()).collect();
    assert!(plain.len() == 32 && plain.iter().all(|s| *s > 190), "the plain trees are dark: {plain:?}");
    assert!(!said.contains("takes over from"), "{said}");
    // Without its mark the plain tree lies in the crown's shade, and the cook warns.
    let (_, said) = cook(None);
    assert!(said.contains("plain") && said.contains("takes over from"), "no warning: {said}");
}

/// A wall between posts, or tiles between ribs: the corners of the large face lie inside something else, where no
/// light comes. The face is in the sun all the same, and its corners have to say so.
#[test]
fn a_face_is_as_bright_as_the_light_on_it_though_its_corners_are_buried() {
    let ([corners, far], text) = slab_between_posts(false);
    assert!(corners.len() >= 4, "the slab has its corners: {corners:?}");
    assert!(corners.iter().all(|l| l[0] > 200 && l[1] > 200), "the slab is dark: {corners:?}");
    // From 1 km on the posts have folded into it and bring their shade along: that may show, but not stand out.
    assert!(far.iter().all(|l| l[0] > 160 && l[1] > 160), "the slab is dark from afar: {far:?}");
    assert!(!text.contains("than reaches the face"), "{text}");
}

/// The slab's shadow falls inside the large faces of the land, where no corner can say so: the cook has to tell.
#[test]
fn a_shadow_that_no_corner_can_give_is_told() {
    let (_, text) = slab_between_posts(true);
    assert!(text.contains("than reaches the face"), "{text}");
}

/// Offsets of nothing are the same as none, to the byte. Metres that can't be meant are refused.
#[test]
fn a_sun_without_offsets_cooks_as_ever() {
    use ::cook::wspack::SunOffset;
    let cook = |offset: Option<SunOffset>| {
        let mut b = PackBuilder::new("sun", [-20.0, 0.0, -20.0, 20.0, 20.0, 20.0]);
        let quad = |s: f32, y: f32| [[-s, y, -s], [s, y, -s], [s, y, s], [-s, y, s]];
        for (name, s, y) in [("land", 20.0, 0.0), ("low", 1.0, 0.25), ("roof", 5.0, 5.0)] {
            let m = b.mesh(name, &quad(s, y), &[[0, 2, 1], [0, 3, 2]], &[]);
            b.place(m, 0, Kind::Static, &[IDENTITY]);
        }
        b.json.spaces[0].sun.as_mut().expect("a sun").offset = offset;
        ::cook::cook(&b.finish(), &Options::default()).map(|c| c.file)
    };
    let plain = cook(None).expect("cook");
    assert!(plain == cook(Some(SunOffset { normal: 0.0, along: 0.0 })).expect("cook"));
    assert!(plain != cook(Some(SunOffset { normal: 0.35, along: 0.0 })).expect("cook"), "the low sheet shades no more");
    for bad in [-0.1, 6.0, f32::NAN] {
        assert!(cook(Some(SunOffset { normal: bad, along: 0.0 })).is_err(), "{bad} m");
    }
}

/// The light on the corners of a slab with a post around each of them, at the finest step and at coarser ones, and the
/// cook's report.
fn slab_between_posts(on_land: bool) -> ([Vec<[u8; 2]>; 2], String) {
    let mut b = PackBuilder::new("slab", [-20.0, 0.0, -20.0, 20.0, 20.0, 20.0]);
    b.json.spaces[0].face_light = Some(true);
    let quad = |s: f32, y: f32| [[-s, y, -s], [s, y, -s], [s, y, s], [-s, y, s]];
    let land = b.mesh("land", &quad(20.0, 0.0), &[[0, 2, 1], [0, 3, 2]], &[]);
    let slab = b.mesh("slab", &quad(3.0, 5.0), &[[0, 2, 1], [0, 3, 2]], &[]);
    let p: Vec<[f32; 3]> = (0..8).map(|i| [0, 1, 2].map(|k| if i >> k & 1 == 1 { 0.3 } else { -0.3 })).collect();
    let t = [[0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6]];
    let post = b.mesh("post", &p, &t, &[]);
    if on_land {
        b.place(land, 0, Kind::Static, &[IDENTITY]);
    }
    b.place(slab, 0, Kind::Static, &[IDENTITY]);
    for (x, z) in [(-3.0, -3.0), (3.0, -3.0), (3.0, 3.0), (-3.0, 3.0)] {
        let mut to = IDENTITY;
        (to[3], to[7], to[11]) = (x, 5.0, z);
        b.place(post, 0, Kind::Static, &[to]);
    }
    let cooked = ::cook::cook(&b.finish(), &Options::default()).expect("cook");
    let s = format::Shard::parse(&cooked.file).expect("shard");
    let pages = s.decode_all_pages().expect("pages");
    let mut corners = [vec![], vec![]];
    for (_, page) in s.tables.pages.iter().zip(pages.chunks(format::PAGE_SIZE)).filter(|p| p.0.kind == format::types::page_kind::GEOMETRY) {
        let p = format::Page::parse(page).expect("page");
        for c in p.clusters {
            for v in &p.points[c.first_point as usize..][..c.point_count as usize] {
                let at: [f32; 3] = std::array::from_fn(|k| c.origin[k] + v.pos()[k] as f32 * 2f32.powi(-(c.grid_log2 as i32)));
                if (at[0].abs() - 3.0).abs() < 0.01 && (at[1] - 5.0).abs() < 0.01 && (at[2].abs() - 3.0).abs() < 0.01 {
                    corners[(c.source != format::NONE) as usize].push(v.light());
                }
            }
        }
    }
    (corners, cooked.report.text)
}

/// A large block that ends far away and stands once is lit where it stands, by all that stands
/// round it, and stays whole until it ends, whatever else thins out near it.
#[test]
fn a_block_that_ends_is_lit_in_place_and_stays_whole() {
    use ::cook::wspack::Far;
    let mut b = PackBuilder::new("block", [-100.0, 0.0, -100.0, 100.0, 40.0, 100.0]);
    let at = |x: f32, y: f32, z: f32| [1., 0., 0., x, 0., 1., 0., y, 0., 0., 1., z];
    let sheet = |half: f32, n: u32| {
        let pos: Vec<[f32; 3]> = (0..=n).flat_map(|z| (0..=n).map(move |x| [x, z]))
            .map(|[x, z]| [(x as f32 / n as f32 * 2.0 - 1.0) * half, 0.0, (z as f32 / n as f32 * 2.0 - 1.0) * half])
            .collect();
        let tris: Vec<[u32; 3]> = (0..n * n).flat_map(|k| {
            let a = k / n * (n + 1) + k % n;
            [[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]
        }).collect();
        (pos, tris)
    };
    let (pos, tris) = sheet(100.0, 4);
    let land = b.mesh("land", &pos, &tris, &[]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let (pos, tris) = sheet(20.0, 16);
    let floor = b.mesh("floor", &pos, &tris, &[]);
    let i = b.place(floor, 0, Kind::Static, &[at(50.0, 10.0, 0.0)]);
    b.json.instances[i].far = Some(Far::None);
    // A roof over the half of it past x 50.
    let (pos, tris) = sheet(30.0, 1);
    let roof = b.mesh("roof", &pos, &tris, &[]);
    b.place(roof, 0, Kind::Static, &[at(80.0, 14.0, 0.0)]);
    let (pos, tris) = sheet(1.5, 1);
    for k in 0..7 {
        let small = b.mesh(&format!("small {k}"), &pos, &tris, &[]);
        let i = b.place(small, 0, Kind::Static, &[at(20.0 + 8.0 * k as f32, 20.0, 60.0)]);
        b.json.instances[i].far = Some(Far::None);
    }
    let file = cook_pack(&b.finish(), &Options::default()).expect("cook").file;
    let shard = format::Shard::parse(&file).expect("file");
    let named = |name: &str| shard.tables.models.iter().position(|m| m.name == format::name_hash(name)).expect("model");
    let floor = named("floor");
    let (mut open, mut under, mut ranks) = (vec![], vec![], vec![]);
    let pages = shard.decode_all_pages().expect("pages");
    for (page, e) in pages.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(shard.tables.pages.iter()) {
        if e.kind == format::types::page_kind::INSTANCES {
            let (runs, list) = format::Page::parse_instances(page).expect("copies");
            for r in runs {
                let of = &list[r.first as usize..][..r.count as usize];
                ranks.extend(of.iter().map(|i| (r.model as usize == floor, i.rank)));
            }
        }
        if e.kind != format::types::page_kind::GEOMETRY { continue; }
        let page = format::Page::parse(page).expect("page");
        for c in page.clusters.iter().filter(|c| shard.tables.groups.iter().nth(c.group as usize).is_some_and(|g| g.model as usize == floor)) {
            for p in &page.points[c.first_point as usize..][..c.point_count as usize] {
                let x = c.origin[0] + p.pos()[0] as f32 * 2f32.powi(-(c.grid_log2 as i32));
                if x < -8.0 { open.push(p.light()) } else if x > 8.0 { under.push(p.light()) }
            }
        }
    }
    let mean = |l: &[[u8; 2]], k: usize| l.iter().map(|v| v[k] as f32).sum::<f32>() / l.len() as f32 / 255.0;
    assert!(!open.is_empty() && !under.is_empty());
    assert!(mean(&open, 1) > 0.8, "sky over its open half: {}", mean(&open, 1));
    assert!(mean(&under, 1) < 0.4, "sky under the roof: {}", mean(&under, 1));
    assert_eq!(ranks.iter().filter(|r| r.0).map(|r| r.1).collect::<Vec<_>>(), [0]);
    assert!(ranks.iter().any(|r| !r.0 && r.1 > 0), "small things still thin out: {ranks:?}");
}

/// The author may say where things leave. The file must hold just that, a block must go by rank
/// like any copy, the land under it takes on its colour, and what leaves while it's wide is named.
#[test]
fn things_leave_where_the_author_says() {
    use ::cook::wspack::Far;
    let at = |x: f32, y: f32, z: f32| [1., 0., 0., x, 0., 1., 0., y, 0., 0., 1., z];
    let build = |leave: Option<(f32, Option<f32>)>, mist: Option<[f32; 2]>| {
        let mut b = PackBuilder::new("leave", [-281.25, -5.0, -281.25, 281.25, 40.0, 281.25]);
        let (pos, tris, _) = cell();
        let green = vec![[0.05, 0.5, 0.05, 1.0]; pos.len()];
        let flat: Vec<[f32; 3]> = pos.iter().map(|p| [p[0], 0.0, p[2]]).collect();
        let land = b.mesh("land", &flat, &tris, &green);
        b.place(land, 0, Kind::Static, &[IDENTITY]);
        let corner = |i: u32| [i & 1, i >> 1 & 1, i >> 2].map(|v| v as f32);
        let box_of = |s: [f32; 3]| -> Vec<[f32; 3]> {
            (0..8).map(corner).map(|c| [(c[0] - 0.5) * s[0], c[1] * s[1], (c[2] - 0.5) * s[2]]).collect()
        };
        let faces = [[0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]];
        let red = [[0.9, 0.05, 0.05, 1.0]; 8];
        for k in 0..4 {
            let house = b.mesh(&format!("house {k}"), &box_of([60.0, 20.0, 60.0]), &faces, &red);
            let i = b.place(house, 0, Kind::Static, &[at(-120.0 + 80.0 * k as f32, 0.0, 60.0)]);
            b.json.instances[i].far = Some(Far::None);
            (b.json.instances[i].gone, b.json.instances[i].thin) = (leave.map(|l| l.0), leave.and_then(|l| l.1));
        }
        let post = b.mesh("post", &box_of([0.2, 2.0, 0.2]), &faces, &red);
        let list: Vec<_> = (0..40).map(|k| at(-100.0 + 5.0 * k as f32, 0.0, -60.0)).collect();
        let i = b.place(post, 0, Kind::Static, &list);
        b.json.instances[i].far = Some(Far::None);
        (b.json.instances[i].gone, b.json.instances[i].thin) = (leave.map(|_| 300.0), leave.map(|_| 100.0));
        b.json.spaces[0].mist = mist;
        b.finish()
    };
    let cooked = |pack: &[u8]| cook_pack(pack, &Options::default()).expect("cook");
    let runs = |file: &[u8]| {
        let shard = format::Shard::parse(file).expect("file");
        let mut out = vec![];
        for page in shard.decode_all_pages().expect("pages").as_chunks::<{ format::PAGE_SIZE }>().0 {
            let Ok((runs, list)) = format::Page::parse_instances(page) else { continue };
            for r in runs {
                let ranks: Vec<u16> = list[r.first as usize..][..r.count as usize].iter().map(|i| i.rank).collect();
                out.push((r.thin_from, r.gone_at, ranks));
            }
        }
        out
    };
    let made = cooked(&build(Some((2500.0, Some(1500.0))), None));
    let all = runs(&made.file);
    let houses: Vec<_> = all.iter().filter(|r| r.1 == 2500.0).collect();
    assert_eq!(houses.len(), 4, "{all:?}");
    assert!(houses.iter().all(|r| r.0 == 1500.0));
    let mut ranks: Vec<u16> = houses.iter().flat_map(|r| r.2.clone()).collect();
    ranks.sort_unstable();
    ranks.dedup();
    assert_eq!(ranks.len(), 4, "houses leave one by one: {ranks:?}");
    let posts: Vec<_> = all.iter().filter(|r| r.1 == 300.0).collect();
    assert_eq!(posts.iter().map(|r| r.2.len()).sum::<usize>(), 40);
    assert!(posts.iter().all(|r| r.0 == 100.0));
    Prover::new(&made.file).and_then(|mut p| p.run(20, 5)).expect("no crack");

    // 60 m at 2.5 km is 46 pixels. Thick mist hides that.
    let text = &made.report.text;
    assert!(text.contains("house 0: 1 of them leave while they can be seen"), "{text}");
    let hidden = cooked(&build(Some((2500.0, Some(1500.0))), Some([240.0, 0.9])));
    assert!(!hidden.report.text.contains("house 0: "), "{}", hidden.report.text);

    // Seen from far above, the land has the red of the houses that are gone.
    let red = |file: &[u8]| {
        let shard = format::Shard::parse(file).expect("file");
        shard.far.header.average[0]
    };
    let (with, without) = (red(&made.file), red(&cooked(&build(None, None)).file));
    println!("mean red from afar: {with} with the houses' colour, {without} without");
    assert!(with > without * 1.3, "{with} is hardly redder than {without}");

    // What a pack may not say. (It can't say "infinite" or "no number" at all; those the kit refuses.)
    let refused = |change: &dyn Fn(&mut ::cook::wspack::Instances)| {
        let mut b = PackBuilder::new("bad", [-10.0, 0.0, -10.0, 10.0, 10.0, 10.0]);
        let m = b.mesh("thing", &[[0., 0., 0.], [1., 0., 0.], [0., 1., 0.]], &[[0, 1, 2]], &[]);
        let i = b.place(m, 0, Kind::Static, &[IDENTITY]);
        let s = &mut b.json.instances[i];
        (s.far, s.gone, s.thin) = (Some(Far::None), Some(100.0), Some(50.0));
        change(s);
        ::cook::wspack::Pack::read(&b.finish()).is_err()
    };
    assert!(!refused(&|_| ()));
    assert!(refused(&|s| s.far = None));
    assert!(refused(&|s| s.gone = None));
    assert!(refused(&|s| s.gone = Some(0.0)));
    assert!(refused(&|s| s.thin = Some(81.0)));
    assert!(refused(&|s| s.kind = Kind::Plant));
    assert!(!refused(&|s| s.loads = Some(100.0)));
    assert!(refused(&|s| s.loads = Some(99.0)));
    assert!(refused(&|s| (s.gone, s.thin, s.loads) = (None, None, Some(200.0))));
    assert!(refused(&|s| s.starts = Some(50.0)), "what leaves can't start");
    for (starts, bad) in [(95.0, false), (0.0, true), (501.0, true)] {
        assert_eq!(refused(&|s| (s.far, s.gone, s.thin, s.starts) = (None, None, None, Some(starts))), bad, "{starts}");
    }
}

/// A plain shape that stands in for a tree carries its distance in its run, and what can't be right is refused with its name.
#[test]
fn a_stand_in_says_from_where_on_it_is_drawn() {
    use ::cook::wspack::Far;
    let made = |starts: Option<f32>, thin: Option<f32>, off: f32| {
        let mut b = PackBuilder::new("starts", [-281.25, -5.0, -281.25, 281.25, 40.0, 281.25]);
        let (pos, tris, _) = cell();
        let flat: Vec<[f32; 3]> = pos.iter().map(|p| [p[0], 0.0, p[2]]).collect();
        let land = b.mesh("land", &flat, &tris, &vec![[0.05, 0.5, 0.05, 1.0]; pos.len()]);
        b.place(land, 0, Kind::Static, &[IDENTITY]);
        let spire = |s: f32| [[-3.0 * s, 0., -3.0 * s], [3.0 * s, 0., -3.0 * s], [0., 12.0 * s, 0.], [0., 0., 3.0 * s]];
        let faces = [[0, 2, 1], [1, 2, 3], [3, 2, 0]];
        let tree = b.mesh("tree", &spire(1.0), &faces, &[]);
        let plain = b.mesh("plain tree", &spire(0.9), &faces, &[]);
        let list = |off: f32| -> Vec<[f32; 12]> { (0..40).map(|k| [1., 0., 0., -200.0 + 10.0 * k as f32, 0., 1., 0., 0., 0., 0., 1., 30.0 + off]).collect() };
        let i = b.place(tree, 0, Kind::Static, &list(0.0));
        let s = &mut b.json.instances[i];
        (s.far, s.gone, s.thin) = (Some(Far::None), Some(60.0), thin);
        let i = b.place(plain, 0, Kind::Static, &list(off));
        let s = &mut b.json.instances[i];
        (s.starts, s.shade) = (starts, Some(false));
        cook_pack(&b.finish(), &Options::default()).map(|c| c.file)
    };
    let file = made(Some(40.0), Some(40.0), 0.0).expect("cook");
    Prover::new(&file).and_then(|mut p| p.run(20, 5)).expect("no crack");
    let shard = format::Shard::parse(&file).expect("file");
    let (mut starts, mut leaves) = (0, 0);
    for page in shard.decode_all_pages().expect("pages").as_chunks::<{ format::PAGE_SIZE }>().0 {
        let Ok((runs, _)) = format::Page::parse_instances(page) else { continue };
        for r in runs {
            starts += if format::batch::starts(r) == Some(40.0) { r.count as u32 } else { 0 };
            leaves += if (r.thin_from, r.gone_at) == (40.0, 60.0) { r.count as u32 } else { 0 };
        }
    }
    assert_eq!((starts, leaves), (40, 40));
    // Up to a tenth before is right too.
    assert!(made(Some(36.5), Some(40.0), 0.0).is_ok());
    let why = |starts: f32, thin: Option<f32>, off: f32| made(Some(starts), thin, off).expect_err("it is refused");
    for from in [35.0, 41.0] {
        let why = why(from, Some(40.0), 0.0);
        assert!(why.contains("plain tree") && why.contains("thins out from 40 m"), "{why}");
    }
    // By itself a tree thins out from about a third of the way on.
    assert!(why(40.0, None, 0.0).contains("thins out from 21"));
    assert!(why(40.0, Some(40.0), 0.5).contains("nothing leaves at its place"));
}

/// `loads` changes how far a thing is loaded, and nothing about where it is drawn.
#[test]
fn a_thing_loads_further_than_it_is_drawn_if_its_author_says_so() {
    use ::cook::wspack::Far;
    let cooked = |loads: Option<f32>, other: Option<f32>| {
        let mut b = PackBuilder::new("loads", [-281.25, -5.0, -281.25, 281.25, 40.0, 281.25]);
        let (pos, tris, _) = cell();
        let flat: Vec<[f32; 3]> = pos.iter().map(|p| [p[0], 0.0, p[2]]).collect();
        let land = b.mesh("land", &flat, &tris, &vec![[0.05, 0.5, 0.05, 1.0]; pos.len()]);
        b.place(land, 0, Kind::Static, &[IDENTITY]);
        let post = b.mesh("post", &[[-0.2, 0., 0.], [0.2, 0., 0.], [0., 2., 0.], [0., 0., 0.2]], &[[0, 1, 2], [1, 3, 2], [3, 0, 2]], &[]);
        for (z, loads) in [(-60.0, loads), (60.0, other)] {
            let list: Vec<_> = (0..40).map(|k| [1., 0., 0., -100.0 + 5.0 * k as f32, 0., 1., 0., 0., 0., 0., 1., z]).collect();
            let i = b.place(post, 0, Kind::Static, &list);
            let s = &mut b.json.instances[i];
            (s.far, s.gone, s.thin, s.loads) = (Some(Far::None), Some(128.0), Some(95.0), loads);
        }
        cook_pack(&b.finish(), &Options::default()).expect("cook").file
    };
    // Of each run of copies: where it thins, where it is gone, up to where its group is loaded, and how many it has.
    let runs = |file: &[u8]| {
        let shard = format::Shard::parse(file).expect("file");
        let mut out = vec![];
        let pages = shard.decode_all_pages().expect("pages");
        for (page, entry) in pages.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(shard.tables.pages.iter()) {
            let Ok((runs, _)) = format::Page::parse_instances(page) else { continue };
            let to = shard.tables.groups.get(entry.first_group).expect("group").error * format::lod::K_OVER_LIMIT;
            out.extend(runs.iter().filter(|r| r.gone_at > 0.0).map(|r| (r.thin_from, r.gone_at, to.round(), r.count)));
        }
        out
    };
    let count = |list: &[(f32, f32, f32, u16)], to: f32| list.iter().filter(|r| r.2 == to).map(|r| r.3 as u32).sum::<u32>();
    let (plain, both, one) = (cooked(None, None), cooked(Some(430.0), Some(430.0)), cooked(Some(430.0), None));
    for file in [&plain, &both, &one] {
        assert!(runs(file).iter().all(|r| (r.0, r.1) == (95.0, 128.0)), "{:?}", runs(file));
        Prover::new(file).and_then(|mut p| p.run(20, 5)).expect("no crack");
    }
    assert_eq!((count(&runs(&plain), 128.0), count(&runs(&both), 430.0)), (80, 80));
    // Two that load differently far never share a group.
    assert_eq!((count(&runs(&one), 128.0), count(&runs(&one), 430.0)), (40, 40), "{:?}", runs(&one));
    // To say what holds anyway changes nothing in the file.
    assert!(plain == cooked(Some(128.0), Some(128.0)), "`loads` as far as `gone` is the same as none");
}

/// What loads further than it is drawn has the same steps as without that, to the triangle. A phone takes each step at a
/// fraction of its metres, but a thing goes at the same place for everybody, so a step more would be seen there.
#[test]
fn loading_further_makes_nothing_coarser() {
    /// From and to where a step is drawn, and its triangles, all as bits.
    type LevelOf = (u32, u32, Vec<[[u32; 3]; 3]>);
    use ::cook::wspack::Far;
    let steps = |loads: Option<f32>| {
        let mut b = PackBuilder::new("heap", [-281.25, -5.0, -281.25, 281.25, 40.0, 281.25]);
        let (pos, tris, _) = cell();
        let flat: Vec<[f32; 3]> = pos.iter().map(|p| [p[0], 0.0, p[2]]).collect();
        let land = b.mesh("land", &flat, &tris, &vec![[0.05, 0.5, 0.05, 1.0]; pos.len()]);
        b.place(land, 0, Kind::Static, &[IDENTITY]);
        // 80 planks of three metres, crossed and in all heights.
        let mut rng = Rng(7);
        let (mut pos, mut tris): (Vec<[f32; 3]>, Vec<[u32; 3]>) = (vec![], vec![]);
        for plank in 0..80 {
            let at = Vec3::from([rng.range(-12.0, 12.0), rng.range(1.0, 14.0), rng.range(-12.0, 12.0)]);
            let half = if plank % 2 == 0 { Vec3::new(1.5, 0.03, 0.1) } else { Vec3::new(0.1, 0.03, 1.5) };
            let first = pos.len() as u32;
            for k in 0..8 {
                let side = Vec3::new([-1.0, 1.0][k & 1], [-1.0, 1.0][k >> 1 & 1], [-1.0, 1.0][k >> 2]);
                pos.push((at + half * side).to_array());
            }
            let faces = [[0, 2, 1], [1, 2, 3], [4, 5, 6], [5, 7, 6], [0, 1, 4], [1, 5, 4], [2, 6, 3], [3, 6, 7], [0, 4, 2], [2, 4, 6], [1, 3, 5], [3, 7, 5]];
            tris.extend(faces.map(|t: [u32; 3]| t.map(|v| v + first)));
        }
        let heap = b.mesh("planks", &pos, &tris, &[]);
        let i = b.place(heap, 0, Kind::Static, &[IDENTITY]);
        let s = &mut b.json.instances[i];
        (s.far, s.gone, s.thin, s.loads) = (Some(Far::None), Some(200.0), Some(150.0), loads);
        let file = cook_pack(&b.finish(), &Options::default()).expect("cook").file;
        Prover::new(&file).and_then(|mut p| p.run(20, 3)).expect("no crack");
        let shard = format::Shard::parse(&file).expect("file");
        let model = shard.tables.models.iter().position(|m| m.name == format::name_hash("planks")).expect("model");
        let mut out: Vec<LevelOf> = vec![];
        for l in ::cook::levels::read(&file).expect("levels").0.iter().filter(|l| l.model as usize == model) {
            let mut tris: Vec<_> = l.tris.iter().map(|t| t.map(|p| p.to_array().map(f32::to_bits))).collect();
            tris.sort_unstable();
            out.push((l.from.to_bits(), l.to.to_bits(), tris));
        }
        out.sort_unstable();
        out
    };
    let (plain, far) = (steps(None), steps(Some(870.0)));
    let from = |s: &[LevelOf]| s.iter().map(|l| (f32::from_bits(l.0).round(), l.2.len())).collect::<Vec<_>>();
    assert!(plain.iter().filter(|l| l.0 == 0).map(|l| l.2.len()).sum::<usize>() >= 80 * 12, "{:?}", from(&plain));
    assert!(plain == far, "steps from (m) and triangles: {:?} without `loads`, {:?} with it", from(&plain), from(&far));
}

/// A thing that is gone at a distance has no steps that begin past it: nobody would see them, and
/// it would need a place under a group as coarse as the last one. A small copy takes each step
/// nearer than a large one, so it has to have the steps that it reaches.
#[test]
fn nothing_has_steps_past_where_it_is_gone() {
    use ::cook::wspack::Far;
    let mut b = PackBuilder::new("steps", [-281.25, -40.0, -281.25, 281.25, 80.0, 281.25]);
    let (pos, tris, col) = cell();
    let land = b.mesh("land", &pos, &tris, &col);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    // A rough ball of 9,600 triangles, 24 m across.
    let (n, m) = (80u32, 60u32);
    let mut rng = Rng(5);
    let mut ball: Vec<[f32; 3]> = vec![];
    for i in 0..=m {
        for k in 0..n {
            let (a, h) = (k as f32 / n as f32 * std::f32::consts::TAU, i as f32 / m as f32 * std::f32::consts::PI);
            let r = if i == 0 || i == m { 12.0 } else { rng.range(11.8, 12.2) };
            ball.push([r * h.sin() * a.cos(), r * h.cos(), r * h.sin() * a.sin()]);
        }
    }
    let faces: Vec<[u32; 3]> = (0..m * n)
        .flat_map(|q| {
            let (i, k) = (q / n, q % n);
            let (a, c) = (i * n + k, i * n + (k + 1) % n);
            [[a, c, c + n], [a, c + n, a + n]]
        })
        .collect();
    let at = |s: f32, x: f32| [s, 0., 0., x, 0., s, 0., 30., 0., 0., s, 0.];
    let mut place = |name: &str, copies: &[[f32; 12]], gone: Option<f32>| {
        let mesh = b.mesh(name, &ball, &faces, &[]);
        let i = b.place(mesh, 0, Kind::Static, copies);
        (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), gone);
    };
    place("by size", &[at(1.0, -150.0), at(1.0, -100.0)], None);
    place("near", &[at(1.0, -50.0), at(1.0, 0.0)], Some(120.0));
    place("mixed", &[at(1.0, 50.0), at(0.125, 100.0)], Some(120.0));
    place("far", &[at(1.0, 150.0), at(1.0, 200.0)], Some(3000.0));
    // Tubes in many small heaps: each heap goes on its own, and its group with it. What can still be seen may not
    // go: at 250 m, where the author ends the first ones, a tube 6 cm wide is a quarter of a pixel and has four sides
    // already, so only wires have a coarser step before that. The same tubes in the zone's own shape, which has no such
    // end, are all there up to 250 m, and go further away, once they are under a pixel wide.
    let mut heaps = |name: &str, wide: f32, high: f32, own: bool| {
        let (mut pos, mut tris) = (vec![], vec![]);
        for heap in 0..24 {
            let at = Vec3::new((heap % 6) as f32 * 45.0 - 112.0, high, (heap / 6) as f32 * 70.0 - 105.0);
            for _ in 0..40 {
                let [x, y, z] = [0.0; 3].map(|_: f32| rng.range(-2.0, 2.0));
                let first = pos.len() as u32;
                for k in 0..8 {
                    let (e, a) = ((k / 4) as f32 * 0.4, (k % 4) as f32 * std::f32::consts::FRAC_PI_2);
                    pos.push([at.x + x + e, at.y + y + 0.5 * wide * a.cos(), at.z + z + 0.5 * wide * a.sin()]);
                }
                tris.extend((0..4u32).flat_map(|k| {
                    let l = (k + 1) % 4;
                    [[k, l, l + 4], [k, l + 4, k + 4]].map(|t| t.map(|v| v + first))
                }));
            }
        }
        let mesh = b.mesh(name, &pos, &tris, &[]);
        let i = b.place(mesh, 0, Kind::Static, &[IDENTITY]);
        if !own {
            (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), Some(250.0));
        }
    };
    heaps("wires", 0.01, 30.0, false);
    heaps("tubes", 0.06, 60.0, true);
    let file = cook_pack(&b.finish(), &Options::default()).expect("cook").file;
    let shard = format::Shard::parse(&file).expect("file");
    let last = |name: &str| {
        let m = shard.tables.models.iter().position(|m| m.name == format::name_hash(name)).expect("model");
        let own = shard.tables.groups.iter().filter(|g| g.model as usize == m && g.error < format::NEVER);
        own.map(|g| g.error * format::lod::K_OVER_LIMIT).fold(0.0, f32::max)
    };
    // The distance from which a copy of full size shows the last step of each.
    let [size, near, mixed, far, wires] = ["by size", "near", "mixed", "far", "wires"].map(last);
    let (levels, _) = ::cook::levels::read(&file).expect("levels");
    let tubes = [30.0, 240.0, 700.0, 1100.0, 2100.0, 4200.0].map(|d: f32| {
        let drawn = levels.iter().filter(|l| l.model == 0 && (l.from..l.to).contains(&d));
        drawn.flat_map(|l| &l.tris).filter(|t| t.iter().all(|p| p.y > 50.0)).count()
    });
    println!("last steps from {size:.0}, {near:.0}, {mixed:.0}, {far:.0}, and {wires:.0} m; triangles of tubes {tubes:?}");
    assert!((250.0..1100.0).contains(&size), "gone by 500 m, but its last step begins at {size} m");
    assert!((60.0..260.0).contains(&near), "gone by 120 m, but its last step begins at {near} m");
    assert!(mixed * 0.125 >= 60.0, "its small copy lacks steps: the last begins at {} m", mixed * 0.125);
    assert!((100.0..600.0).contains(&wires), "gone by 250 m, but their last step begins at {wires} m");
    assert!(tubes[1] >= 24 * 40 * 2, "tubes can be seen at 240 m, but {tubes:?} triangles are left");
    assert_eq!(tubes[4], 0, "tubes are too thin to be made out at 2,100 m, but {tubes:?} triangles are left");
    assert!(far >= 1500.0, "gone by 3,000 m, but its last step begins at {far} m");
    Prover::new(&file).and_then(|mut p| p.run(20, 9)).expect("no crack");
}

/// Rails of all widths, each on a thick block: up to 245 m all of them are there, up to 500 m those that are a pixel wide or
/// more, and further away those of two pixels. Whatever is slimmer may go, and does, or a zone would have twice the
/// triangles from 2 km.
#[test]
fn a_rail_stays_while_one_sees_it() {
    let mut b = PackBuilder::new("rails", [-281.25, -40.0, -281.25, 281.25, 80.0, 281.25]);
    let (pos, tris, col) = cell();
    let land = b.mesh("land", &pos, &tris, &col);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let (mut pos, mut tris): (Vec<[f32; 3]>, Vec<[u32; 3]>) = (vec![], vec![]);
    let wide = |r: usize| 0.06 * 1.09f32.powi(r as i32);
    let at = |r: usize| Vec3::new((r % 6) as f32 * 40.0 - 100.0, 30.0, (r / 6) as f32 * 40.0 - 100.0);
    const RAILS: usize = 36;
    for r in 0..RAILS {
        let first = pos.len() as u32;
        let ends: Vec<(f32, f32)> = [(0.0, 1.5), (2.0, 1.5)].into_iter().chain((0..9).map(|k| (2.01 + k as f32, wide(r)))).collect();
        for &(x, w) in &ends {
            pos.extend([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(|s| (at(r) + Vec3::new(x, s[0] * w, s[1] * w)).to_array()));
        }
        for k in 0..ends.len() as u32 - 1 {
            tris.extend((0..4u32).flat_map(|s| {
                let l = (s + 1) % 4;
                [[s, l, l + 4], [s, l + 4, s + 4]].map(|t| t.map(|v| first + 4 * k + v))
            }));
        }
        let last = first + 4 * (ends.len() as u32 - 1);
        tris.extend([[first, first + 2, first + 1], [first, first + 3, first + 2], [last, last + 1, last + 2], [last, last + 2, last + 3]]);
    }
    let mesh = b.mesh("rails", &pos, &tris, &[]);
    b.place(mesh, 0, Kind::Static, &[IDENTITY]);
    let file = cook_pack(&b.finish(), &Options::default()).expect("cook").file;
    let (levels, _) = ::cook::levels::read(&file).expect("levels");
    let mut went = 0;
    for step in 0..60 {
        let d = 200.0 * 1.05f32.powi(step);
        let seen = if d < 500.0 { 1.0 } else { 2.0 } * d / 1700.9;
        let drawn: Vec<&[Vec3; 3]> = levels.iter().filter(|l| l.model == 0 && (l.from..l.to).contains(&d)).flat_map(|l| &l.tris).collect();
        for r in 0..RAILS {
            let end = at(r) + Vec3::X * 10.0;
            let there = drawn.iter().any(|t| t.iter().any(|p| p.distance(end) < 1.5));
            assert!(there || d >= 245.0 && wide(r) < 1.02 * seen, "a rail {:.2} m wide is gone from {d:.0} m, where one sees what is {seen:.2} m", wide(r));
            went += (!there && d < 3000.0) as usize;
        }
    }
    println!("{went} times one of {RAILS} rails is gone nearer than 3 km");
    assert!(went > 20, "what is too slim to be made out stays: {went}");
    Prover::new(&file).and_then(|mut p| p.run(20, 9)).expect("no crack");
}

/// Where the land ends and the ring begins the two must also meet in height. A ring that shares
/// the land's edge does so at every step. One with points of its own, and a lip that closes the
/// slit up close, doesn't: far away the lip is gone, and the sky shows.
#[test]
fn land_and_ring_meet_in_height() {
    let edge = |s: f32| 3.0 * (s * 0.11).sin() + 1.5 * (s * 0.047 + 1.0).cos();
    let square = |shared: bool| {
        let (mut pos, mut tris): (Vec<[f32; 3]>, Vec<[u32; 3]>) = (vec![], vec![]);
        let mut quad = |p: [[f32; 3]; 4]| {
            let i = pos.len() as u32;
            pos.extend(p);
            tris.extend([[i, i + 1, i + 2], [i, i + 2, i + 3]]);
        };
        // The land in rings of 100 strips a side, so that its edge has a point every 5 m.
        let turn = |side: usize, along: f32, out: f32, y: f32| match side {
            0 => [along, y, out],
            1 => [out, y, -along],
            2 => [-along, y, -out],
            _ => [-out, y, along],
        };
        let n = 100;
        for side in 0..4 {
            for k in 0..n {
                let (a, b) = (k as f32 / n as f32 * 2.0 - 1.0, (k + 1) as f32 / n as f32 * 2.0 - 1.0);
                let place = |s: f32| edge(s * 250.0 + 500.0 * side as f32) * (1.0 - s * s);
                // Every other point of the ring lies half a metre lower, if they aren't shared.
                let ring = |k: usize, s: f32| place(s) - if shared || k == 0 || k == n { 0.0 } else { (k % 2) as f32 * 0.5 + 0.2 };
                for r in 0..25 {
                    let (i, o) = (r as f32 * 10.0, (r + 1) as f32 * 10.0);
                    let y = |s: f32, d: f32| place(s) * (d / 250.0).powi(2);
                    quad([turn(side, a * i, i, y(a, i)), turn(side, a * o, o, y(a, o)), turn(side, b * o, o, y(b, o)), turn(side, b * i, i, y(b, i))]);
                }
                let (ra, rb) = (ring(k, a), ring(k + 1, b));
                quad([turn(side, a * 250.0, 250.0, ra), turn(side, a * 281.25, 281.25, 0.0), turn(side, b * 281.25, 281.25, 0.0), turn(side, b * 250.0, 250.0, rb)]);
                if !shared {
                    // Upright, 2 cm in, as the road tool makes it.
                    quad([turn(side, a * 249.98, 249.98, ra - 0.1), turn(side, b * 249.98, 249.98, rb - 0.1), turn(side, b * 249.98, 249.98, place(b)), turn(side, a * 249.98, 249.98, place(a))]);
                }
            }
        }
        let col = pos.iter().map(|&p| paint(p.into())).collect();
        let cooked = cook_pack(&pack(&[(pos, tris, col)], 0), &Options::default()).expect("square");
        Prover::new(&cooked.file).expect("file").run(4, 5)
    };
    let shared = square(true).expect("a shared edge meets at every step");
    assert!(shared.contains("ring's inner edge") && !shared.contains("WARNING"), "{shared}");
    let apart = square(false).expect_err("an edge of its own opens far away");
    assert!(apart.contains("different heights"), "{apart}");
}

/// The ring has points of its own on the land's edge, never the same ones. The finest shapes meet within 2 cm, but each
/// side gets simpler in its own way, and somewhere the sky shows. Held there, both stay by the finest outline.
#[test]
fn an_outline_that_opens_is_held_there() {
    let turn = |side: usize, along: f32, out: f32, y: f32| match side {
        0 => [along, y, out],
        1 => [out, y, -along],
        2 => [-along, y, -out],
        _ => [-out, y, along],
    };
    let (mut pos, mut tris): (Vec<[f32; 3]>, Vec<[u32; 3]>) = (vec![], vec![]);
    let mut quad = |p: [[f32; 3]; 4]| {
        let i = pos.len() as u32;
        pos.extend(p);
        tris.extend([[i, i + 1, i + 2], [i, i + 2, i + 3]]);
    };
    let n = 100;
    for side in 0..4 {
        // Under a metre in all, which is what the last steps may be off: the far record has its own way to choose.
        let edge = |s: f32| {
            let at = s * 250.0 + 500.0 * side as f32;
            (0.5 * (at * 0.11).sin() + 0.4 * (at * 0.045 + 1.0).cos()) * (1.0 - s.powi(4))
        };
        for k in 0..n {
            let (a, b) = (k as f32 / n as f32 * 2.0 - 1.0, (k + 1) as f32 / n as f32 * 2.0 - 1.0);
            for r in 0..25 {
                let (i, o) = (r as f32 * 10.0, (r + 1) as f32 * 10.0);
                let y = |s: f32, d: f32| edge(s) * (d / 250.0).powi(2);
                quad([turn(side, a * i, i, y(a, i)), turn(side, a * o, o, y(a, o)), turn(side, b * o, o, y(b, o)), turn(side, b * i, i, y(b, i))]);
            }
            // From the middle of one strip of land to the middle of the next, and the corners.
            let half = 1.0 / n as f32;
            for (p, q) in [(if k == 0 { a } else { a - half }, a + half), (b - half, b)].into_iter().take(1 + (k + 1 == n) as usize) {
                quad([turn(side, p * 250.0, 250.0, edge(p)), turn(side, p * 281.25, 281.25, 0.0), turn(side, q * 281.25, 281.25, 0.0), turn(side, q * 250.0, 250.0, edge(q))]);
            }
        }
    }
    let col = pos.iter().map(|&p| paint(p.into())).collect();
    let pack = pack(&[(pos, tris, col)], 0);
    let plain = cook_pack(&pack, &Options::default()).expect("square");
    let said = Prover::new(&plain.file).expect("file").run(4, 5).expect_err("this one has to open, or it tests nothing");
    assert!(said.contains("different heights") && !said.contains("WARNING"), "{said}");
    let (held, report) = ::cook::rim::cook_shut(&pack, &Options::default(), None).expect("square");
    // The first cook may be one that is there already.
    let again = ::cook::rim::cook_shut(&pack, &Options::default(), Some(plain.file.clone())).expect("square");
    assert!(held == again.0, "another file when the first cook was given");
    // Or one says from the start what has to be held, as an earlier cook named it.
    let open = ::cook::rim::named(&report).expect("its own words");
    assert!(!open.is_empty());
    let once = ::cook::rim::cook_shut(&pack, &Options { open, ..Default::default() }, None).expect("square");
    assert!(held == once.0 && once.1.contains("after 0 rounds"), "another file, or more rounds: {}", once.1);
    // What holds the outline takes the place of other points: no more of anything, within 1%.
    let size = |f: &[u8]| {
        let s = format::Shard::parse(f).expect("file");
        let shapes: usize = s.tables.segments.iter().map(|s| s.stored as usize).sum();
        let clusters: usize = s.tables.pages.iter().map(|p| p.cluster_count as usize).sum();
        [shapes, clusters]
    };
    let ([a, b], [c, d]) = (size(&plain.file), size(&held));
    println!("{said}\n{report}{a} bytes of shapes in {b} clusters, then {c} in {d}");
    assert!(c * 100 <= a * 101 && d * 100 <= b * 101, "{a} bytes and {b} clusters, then {c} and {d}");
    println!("{}", Prover::new(&held).expect("file").run(30, 5).expect("shut at every step"));
}

/// Where the land ends high above the ring a wall closes the gap. Its top row is the land's own
/// edge, but its foot ends in the ground a little outside the line, on an open edge. In long
/// steps that foot may not run off along its edge, or the wall leans in under the land.
#[test]
fn a_wall_keeps_its_foot_by_the_line() {
    let turn = |side: usize, along: f32, out: f32, y: f32| match side {
        0 => [along, y, out],
        1 => [out, y, -along],
        2 => [-along, y, -out],
        _ => [-out, y, along],
    };
    let (mut pos, mut tris): (Vec<[f32; 3]>, Vec<[u32; 3]>) = (vec![], vec![]);
    let mut quad = |p: [[f32; 3]; 4]| {
        let i = pos.len() as u32;
        pos.extend(p);
        tris.extend([[i, i + 1, i + 2], [i, i + 2, i + 3]]);
    };
    let n = 100;
    for side in 0..4 {
        for k in 0..n {
            let (a, b) = (k as f32 / n as f32 * 2.0 - 1.0, (k + 1) as f32 / n as f32 * 2.0 - 1.0);
            // 8 to 18 m above the ring, and the same at the corners.
            let top = |s: f32| 13.0 + (5.0 * (s * 27.0 + side as f32).sin()) * (1.0 - s.powi(4));
            for r in 0..25 {
                let (i, o) = (r as f32 * 10.0, (r + 1) as f32 * 10.0);
                // Steep hills, so that the last steps have to go far past their error.
                let hills = |[x, _, z]: [f32; 3], d: f32| 45.0 * (x * 0.13).sin() * (z * 0.11).sin() * (1.0 - (d / 250.0).powi(4));
                let y = |s: f32, d: f32| 13.0 + (top(s) - 13.0) * (d / 250.0).powi(2) + hills(turn(side, s * d, d, 0.0), d);
                quad([turn(side, a * i, i, y(a, i)), turn(side, a * o, o, y(a, o)), turn(side, b * o, o, y(b, o)), turn(side, b * i, i, y(b, i))]);
            }
            quad([turn(side, a * 250.0, 250.0, top(a)), turn(side, a * 251.0, 251.0, -13.0), turn(side, b * 251.0, 251.0, -13.0), turn(side, b * 250.0, 250.0, top(b))]);
            quad([turn(side, a * 250.0, 250.0, 0.0), turn(side, a * 281.25, 281.25, 0.0), turn(side, b * 281.25, 281.25, 0.0), turn(side, b * 250.0, 250.0, 0.0)]);
        }
    }
    let col = pos.iter().map(|&p| paint(p.into())).collect();
    let cooked = cook_pack(&pack(&[(pos, tris, col)], 0), &Options::default()).expect("walls");
    Prover::new(&cooked.file).expect("file").run(4, 5).expect("the walls stay upright");
}

/// A kerb that is gone far away leaves closed ground. Ground that sinks doesn't.
#[test]
fn only_a_kerb_may_be_missing_at_the_border() {
    use ::cook::prove::{Drawn, Outline};
    let half = 281.25;
    // From the middle of the cell to its east side, so high at the border.
    let sheet = |y: f32, along: [f32; 2]| -> [Drawn; 2] {
        let [a, b] = along;
        let p = [[0.0, y, a], [0.0, y, b], [half, y, b], [half, y, a]].map(Vec3::from);
        [([p[0], p[1], p[2]], 0, false), ([p[0], p[2], p[3]], 0, false)]
    };
    let worst = |now: &[Drawn], finest: &[Drawn]| {
        Outline::of(now, half).slits_to(&Outline::of(finest, half), 0.05).into_iter().fold(0.0, f32::max)
    };
    let ground = sheet(0.0, [-half, half]);
    let with = |y: f32| [&ground[..], &sheet(y, [10.0, 14.0])[..]].concat();
    assert_eq!(worst(&ground, &with(0.16)), 0.0, "a kerb is gone");
    assert_eq!(worst(&ground, &with(1.0)), 1.0, "a wall is gone");
    assert_eq!(worst(&with(0.16), &ground), 0.16, "a kerb where the neighbour has none");
    assert!((worst(&sheet(-0.16, [-half, half]), &ground) - 0.16).abs() < 1e-6, "the ground sank");
}

/// A rock's top edge lies on the line and its face stands further in. Who looks from the lower
/// side sees the face, unless it shows its back, is far behind, or is only rising ground.
#[test]
fn a_face_behind_the_line_closes_it() {
    use ::cook::prove::{Drawn, Outline};
    let half = 250.0;
    // From one line along the east side to another: how far in, how high.
    let sheet = |[a, b]: [[f32; 2]; 2], both: bool| -> [Drawn; 2] {
        let p = [[half - a[0], a[1], -9.0], [half - a[0], a[1], 9.0], [half - b[0], b[1], 9.0], [half - b[0], b[1], -9.0]].map(Vec3::from);
        [([p[0], p[1], p[2]], 0, both), ([p[0], p[2], p[3]], 0, both)]
    };
    let ring = sheet([[0.0, 0.0], [-31.0, 0.0]], false);
    let top = sheet([[20.0, 5.0], [0.0, 5.0]], false);
    let open = |more: &[Drawn]| {
        let drawn = [&ring[..], &top[..], more].concat();
        (Outline::of(&drawn, half).slits().into_iter().fold(0.0, f32::max) * 1000.0).round() / 1000.0
    };
    assert_eq!(open(&[]), 5.0, "nothing under the rock's edge");
    assert_eq!(open(&sheet([[0.0, 5.0], [4.0, 0.0]], false)), 0.0, "its face, 4 m deep at the foot");
    assert_eq!(open(&sheet([[4.0, 0.0], [0.0, 5.0]], false)), 5.0, "the back of a face");
    assert_eq!(open(&sheet([[4.0, 0.0], [0.0, 5.0]], true)), 0.0, "one that is drawn on both sides");
    assert_eq!(open(&sheet([[30.0, 5.0], [30.0, 0.0]], false)), 5.0, "far behind");
    assert!(open(&sheet([[11.0, 5.0], [2.0, 0.0]], false)) > 4.0, "ground that rises behind");
}

/// Where the heights differ, a look across says whether it is open: a face far behind that belongs there closes it, and
/// one that only shows because the nearer one is gone doesn't.
#[test]
fn a_look_across_tells_a_gap_from_a_face_further_in() {
    use ::cook::across::Sight;
    use ::cook::prove::{Drawn, Outline};
    let half = 250.0;
    let sheet = |[a, b]: [[f32; 2]; 2]| -> [Drawn; 2] {
        let p = [[half - a[0], a[1], -9.0], [half - a[0], a[1], 9.0], [half - b[0], b[1], 9.0], [half - b[0], b[1], -9.0]].map(Vec3::from);
        [([p[0], p[1], p[2]], 0, false), ([p[0], p[2], p[3]], 0, false)]
    };
    // How high the check calls it open by heights, and by looking, at the middle of the east side.
    let open = |now: &[[Drawn; 2]], finest: &[[Drawn; 2]]| {
        let (now, finest) = (now.concat(), finest.concat());
        let line = Outline::of(&now, half);
        let slits = line.slits();
        let k = slits.len() / 4 * 3 / 2;
        let seen = line.seen_through(k, half, 0.05, &Sight::new(&now), Some(&Sight::new(&finest)));
        [slits[k], seen].map(|v| (v * 100.0).round() / 100.0)
    };
    let ring = sheet([[0.0, 0.0], [-31.0, 0.0]]);
    let top = sheet([[20.0, 5.0], [0.0, 5.0]]);
    let (near, far) = (sheet([[0.0, 5.0], [4.0, 0.0]]), sheet([[20.0, 5.0], [20.0, 0.0]]));
    assert_eq!(open(&[ring, top], &[ring, top, near]), [5.0; 2], "nothing under the rock's edge");
    assert_eq!(open(&[ring, top, far], &[ring, top, far]), [5.0, 0.0], "a rock whose face is 20 m further in");
    assert_eq!(open(&[ring, top, far], &[ring, top, near]), [5.0; 2], "that face shows only because another is gone");
    let back = sheet([[4.0, 0.0], [0.0, 5.0]]);
    assert_eq!(open(&[ring, top, back], &[ring, top, near]), [5.0; 2], "the back of a face");
    // The ring sank by 40 cm: who stands on it is under the finest ground, and still sees through.
    let (sunk, level) = (sheet([[0.0, -0.4], [-31.0, -0.4]]), sheet([[20.0, 0.0], [0.0, 0.0]]));
    assert_eq!(open(&[sunk, level], &[ring, level]), [0.4; 2], "the ground sank");
    let slope = sheet([[11.0, 5.0], [0.0, 0.0]]);
    assert_eq!(open(&[ring, slope], &[ring, slope]), [0.0; 2], "ground that meets");
}

/// A wall outside may touch the line with a crease, a little above the ground, and go on above
/// and below. The land ends where its ground does, and the crease hides no gap in that.
#[test]
fn a_crease_of_a_wall_is_no_end_of_the_land() {
    use ::cook::prove::{Drawn, Outline};
    let half = 250.0;
    let sheet = |[a, b]: [[f32; 2]; 2]| -> [Drawn; 2] {
        let p = [[half + a[0], a[1], -9.0], [half + a[0], a[1], 9.0], [half + b[0], b[1], 9.0], [half + b[0], b[1], -9.0]].map(Vec3::from);
        [([p[0], p[1], p[2]], 0, false), ([p[0], p[2], p[3]], 0, false)]
    };
    let open = |parts: &[[Drawn; 2]]| {
        let slits = Outline::of(&parts.concat(), half).slits();
        (slits.into_iter().fold(0.0, f32::max) * 1000.0).round() / 1000.0
    };
    let inside = sheet([[-20.0, 0.0], [0.0, 0.0]]);
    let outside = |y: f32| sheet([[0.0, y], [31.0, y]]);
    // Both face away from the zone.
    let (over, under) = (sheet([[0.2, 7.0], [0.0, 0.14]]), sheet([[0.0, 0.14], [0.5, -7.0]]));
    assert!(over.iter().chain(&under).all(|(t, ..)| (t[1] - t[0]).cross(t[2] - t[0]).x > 0.0));
    assert_eq!(open(&[inside, outside(0.0), over, under]), 0.0, "the ground meets");
    assert_eq!(open(&[inside, outside(0.5), over, under]), 0.5, "the ground is torn behind a crease");
    assert_eq!(open(&[inside, over, under]), 0.14, "no ground outside");
    assert_eq!(open(&[inside, outside(0.0), over]), 0.14, "the wall ends at the line");
}

/// Kerbs, posts and slabs of all heights along the whole border, some with gaps between
/// them, on ground that reaches it. The far record has 156 points for all of it.
#[test]
fn a_busy_border_still_fits() {
    let (mut pos, mut tris, mut col) = cell();
    let mut rng = Rng(77);
    let half = 281.25;
    for i in 0..1200 {
        let (a, w) = (rng.range(-half, half - 6.0), rng.range(0.4, 6.0));
        let (y, h, d) = (rng.range(0.0, 0.3), rng.range(0.1, 2.5), rng.range(0.3, 5.0));
        let first = pos.len() as u32;
        // A top and an inner side, open towards the border.
        for (along, up, inward) in
            [(a, h, 0.0), (a + w, h, 0.0), (a, h, d), (a + w, h, d), (a, y - 1.0, d), (a + w, y - 1.0, d)]
        {
            pos.push(match i % 4 {
                0 => [along, y + up, half - inward],
                1 => [along, y + up, inward - half],
                2 => [half - inward, y + up, along],
                _ => [inward - half, y + up, along],
            });
            col.push([0.4, 0.4, 0.42, 1.0]);
        }
        let turned = [1, 2].contains(&(i % 4));
        for t in [[0, 1, 3], [0, 3, 2], [2, 3, 5], [2, 5, 4]] {
            let t = if turned { [t[0], t[2], t[1]] } else { t };
            tris.push(t.map(|v| v + first));
        }
    }
    // A wall that stands exactly on each side of the land, joined to a shelf outside at its top
    // and to a sheet inside at its foot, so that no edge on the line is open.
    for side in 0..4 {
        let first = pos.len() as u32;
        let n = 500;
        for i in 0..=n {
            let a = (i as f32 / n as f32 * 2.0 - 1.0) * 250.0;
            let (top, foot) = (0.3, rng.range(-3.0, -0.6));
            for (out, y) in [(2.0, top), (0.0, top), (0.0, foot), (-1.0, foot)] {
                let away = 250.0 + out;
                pos.push(match side {
                    0 => [a, y, away],
                    1 => [a, y, -away],
                    2 => [away, y, a],
                    _ => [-away, y, a],
                });
                col.push([0.3, 0.3, 0.3, 1.0]);
            }
        }
        for i in 0..n as u32 {
            for k in 0..3 {
                let v = first + i * 4 + k;
                // Facing up, and the wall inwards, where the land is lower.
                let t = [[v, v + 4, v + 5], [v, v + 5, v + 1]];
                tris.extend(t.map(|t| if side == 1 || side == 2 { [t[0], t[2], t[1]] } else { t }));
            }
        }
    }
    let cooked = cook_pack(&pack(&[(pos, tris, col)], 0), &Options::default()).expect("busy");
    let mut p = Prover::new(&cooked.file).expect("busy");
    // Posts taller than a kerb, cut in half by the border, are gone far away: that is named. All
    // the rest holds.
    let said = p.run(40, 3).expect_err("posts on the border end at different heights");
    assert!(said.contains("No crack") && said.contains("at 281.25 m") && !said.contains("at 250 m, up to"), "{said}");
    assert!(said.contains("end to end"), "the border wasn't checked: {said}");
    assert!(said.contains("inner edge"), "the wall wasn't checked: {said}");
}

/// Ground that takes on the normal of a wall it slid onto turns dark over its whole width.
#[test]
fn ground_keeps_its_own_normal() {
    use format::types::cluster_flags;
    let cooked = cook_pack(&pack(&[cell()], 0), &Options::default()).expect("cell");
    let s = format::Shard::parse(&cooked.file).expect("cell");
    let bytes = s.decode_all_pages().expect("pages");
    let (mut all, mut turned) = ([0f32; 16], [0f32; 16]);
    for (page, e) in bytes.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(s.tables.pages.iter()) {
        if e.kind != format::page_kind::GEOMETRY {
            continue;
        }
        let p = format::Page::parse(page).expect("page");
        for c in p.clusters.iter().filter(|c| c.flags & cluster_flags::FLAT == 0) {
            let tier = p.header.tier as usize;
            let points = &p.points[c.first_point as usize..][..c.point_count as usize];
            for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                let q = [t[0], t[1], t[2]].map(|v| &points[v as usize]);
                let w = q.map(|q| Vec3::from(q.pos().map(|v| v as f32)));
                let n = (w[1] - w[0]).cross(w[2] - w[0]);
                if n.y > 0.7 * n.length() {
                    let up = |q: &&format::Point| format::point::decode_normal(q.normal())[1] > 0.3;
                    all[tier] += n.length();
                    turned[tier] += if q.iter().all(up) { 0.0 } else { n.length() };
                }
            }
        }
    }
    for (t, (all, turned)) in all.iter().zip(&turned).enumerate().filter(|(_, a)| *a.0 > 0.0) {
        println!("step {t}: {:.2}% of the ground has a corner that faces sideways", 100.0 * turned / all);
        assert!(turned / all < 0.03, "step {t}: {turned} of {all}");
    }
}

/// From far away a zone is its skyline. Sliding down the side of a thin peak looks cheap to the
/// simplifier, so the far record has to hold on to the top.
#[test]
fn a_thin_peak_stands_in_the_far_record() {
    let (mut pos, tris, col) = cell();
    let peaks = [(100.0, 60.0, 230.0, 26.0), (-150.0, -120.0, 180.0, 20.0), (-60.0, 150.0, 120.0, 18.0)];
    // Canyons all over the land, so that there is more than the record can hold.
    let mut rng = Rng(77);
    let blocks: Vec<_> = (0..260)
        .map(|_| (rng.range(-240.0, 240.0), rng.range(-240.0, 240.0), rng.range(-90.0, 60.0), rng.range(6.0, 26.0)))
        .collect();
    for p in &mut pos {
        for &(x, z, high, wide) in &blocks {
            if (p[0] - x).abs() < wide && (p[2] - z).abs() < wide && p[0].abs().max(p[2].abs()) < 245.0 {
                p[1] = high;
            }
        }
        for (x, z, high, wide) in peaks {
            let r = Vec3::new(p[0] - x, 0.0, p[2] - z).length() / wide;
            p[1] += high * (3.0 * (1.0 - r)).clamp(0.0, 1.0);
        }
    }
    let half = 281.25;
    let mut b = PackBuilder::new("peaks", [-half, -100.0, -half, half, 300.0, half]);
    let m = b.mesh("land", &pos, &tris, &col);
    b.place(m, 0, Kind::Static, &[IDENTITY]);
    let cooked = cook_pack(&b.finish(), &Options::default()).expect("peaks");
    let s = format::Shard::parse(&cooked.file).expect("peaks");
    let (step, bottom) = (2f32.powi(-s.far.header.grid_log2), s.tables.models[0].origin[1]);
    let places: Vec<Vec3> = s
        .far
        .triangles()
        .iter()
        .flat_map(|t| format::world::unpack_far_triangle(*t).0)
        .map(|v| Vec3::from(s.far.points[v as usize].pos().map(|v| v as f32)) * step)
        .collect();
    let origin = Vec3::from(s.tables.models[0].origin);
    for (x, z, high, wide) in peaks {
        let before = pos.iter().filter(|p| Vec3::new(p[0] - x, 0.0, p[2] - z).length() < wide);
        let before = before.map(|p| p[1]).fold(0.0, f32::max);
        let near = places.iter().map(|p| *p + origin).filter(|p| Vec3::new(p.x - x, 0.0, p.z - z).length() < wide);
        let after = near.map(|p| p.y).fold(bottom, f32::max);
        println!("a peak of {before:.0} m is {after:.0} m high in the far record");
        assert!(after > before - (0.1 * high).max(16.0), "the peak at {x}, {z} sank from {before} to {after} m");
    }
    Prover::new(&cooked.file).and_then(|mut p| p.run(10, 3)).expect("peaks");
}

/// `Options::cliffs` on a zone with two mountains that ends in a cliff right beside the line where the road ring begins. Its cliff doesn't
/// come to lie on that line, so nothing is taken for a gap there: the option may change nothing of the last shape then, both mountains
/// stand, and the border stays shut. What it does where a cliff does lie on the line is asked in `rim.rs`, on shapes made by hand.
#[test]
fn cliffs_change_nothing_where_none_lies_on_the_line() {
    // Every 6.25 m, so that the line lies on edges, and one row half a metre outside of it: the foot of the cliff.
    let mut at: Vec<f32> = (-45..=45).map(|i| i as f32 * 6.25).collect();
    at.extend([-250.5, 250.5]);
    at.sort_by(f32::total_cmp);
    let n = at.len() as u32;
    let hills = [(-110.0, -90.0, 215.0, 150.0), (130.0, 60.0, 150.0, 110.0)];
    let mut rng = Rng(9);
    let (mut pos, mut tris) = (Vec::new(), Vec::new());
    for &x in &at {
        for &z in &at {
            let hill = hills.iter().map(|(a, b, high, wide)| high * (1.0 - Vec3::new(x - a, 0.0, z - b).length() / wide).max(0.0)).fold(0.0, f32::max);
            // Along the north the land stands 145 m over the ring in the west and 80 m in the east.
            let cliff = (112.0 - x * 0.13) * ((z + 250.0) / -160.0 + 1.0).clamp(0.0, 1.0);
            let inside = x.abs() <= 250.0 && z.abs() <= 250.0;
            let y = if inside { hill.max(cliff) + if x.abs().max(z.abs()) < 245.0 { rng.range(-3.0, 3.0) } else { 0.0 } } else { 0.0 };
            pos.push([x, y, z]);
        }
    }
    for i in 0..n - 1 {
        for k in 0..n - 1 {
            let a = i * n + k;
            tris.extend([[a, a + 1, a + n + 1], [a, a + n + 1, a + n]]);
        }
    }
    let half = 281.25;
    let mut b = PackBuilder::new("cliff", [-half, -100.0, -half, half, 300.0, half]);
    let m = b.mesh("land", &pos, &tris, &vec![[0.4, 0.45, 0.3, 1.0]; pos.len()]);
    b.place(m, 0, Kind::Static, &[IDENTITY]);
    let pack = b.finish();
    let mut shapes = vec![];
    for cliffs in [false, true] {
        let cooked = cook_pack(&pack, &Options { cliffs, ..Options::default() }).expect("cliff");
        let s = format::Shard::parse(&cooked.file).expect("cliff");
        let (step, origin) = (2f32.powi(-s.far.header.grid_log2), Vec3::from(s.tables.models[0].origin));
        let places = s.far.triangles().iter().flat_map(|t| format::world::unpack_far_triangle(*t).0);
        let places: Vec<Vec3> = places.map(|v| Vec3::from(s.far.points[v as usize].pos().map(|v| v as f32)) * step + origin).collect();
        println!("cliffs {cliffs}, the last shape: {}", cooked.report.text.lines().filter(|l| l.contains("LAST SHAPE") || l.contains("far record:")).collect::<Vec<_>>().join(" | "));
        for (x, z, high, wide) in hills {
            let top = places.iter().filter(|p| Vec3::new(p.x - x, 0.0, p.z - z).length() < wide / 2.0).map(|p| p.y).fold(0.0, f32::max);
            println!("cliffs {cliffs}: a mountain of {high} m is {top:.0} m high in the far record");
            assert!(top > high - (0.1 * high).max(32.0) - 3.0, "cliffs {cliffs}: the mountain at {x}, {z} sank from {high} to {top} m");
        }
        Prover::new(&cooked.file).and_then(|mut p| p.run(10, 3)).expect("cliff");
        shapes.push(places);
    }
    assert!(shapes[0] == shapes[1], "the option changed a last shape that had no cliff on the line");
}

/// Flat ground with a colour of its own every few metres needs all its triangles to look right,
/// but not where each is under a few pixels. Its mean colour has to stay.
#[test]
fn colours_too_small_to_see_cost_no_triangles() {
    let (n, half) = (140u32, 281.25);
    let mut rng = Rng(21);
    let (mut pos, mut col, mut tris) = (Vec::new(), Vec::new(), Vec::new());
    for i in 0..=n {
        for k in 0..=n {
            let at = |v: u32| (v as f32 / n as f32 * 2.0 - 1.0) * half;
            pos.push([at(i), 0.0, at(k)]);
            let light = rng.range(0.05, 0.5);
            col.push([light, light * 0.9, 0.05, 1.0]);
            if i < n && k < n {
                let a = i * (n + 1) + k;
                tris.extend([[a, a + 1, a + n + 2], [a, a + n + 2, a + n + 1]]);
            }
        }
    }
    let cooked = cook_pack(&pack(&[(pos, tris, col)], 0), &Options::default()).expect("ground");
    let s = format::Shard::parse(&cooked.file).expect("ground");
    let bytes = s.decode_all_pages().expect("pages");
    let grid = 2f32.powi(-s.tables.models[0].grid_log2);
    // Triangles, area and colour in the pages of each step.
    let mut steps = [(0u32, 0f64, 0f64); 16];
    for (page, e) in bytes.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(s.tables.pages.iter()) {
        if e.kind != format::page_kind::GEOMETRY {
            continue;
        }
        let p = format::Page::parse(page).expect("page");
        let step = &mut steps[p.header.tier as usize];
        for c in p.clusters.iter() {
            let points = &p.points[c.first_point as usize..][..c.point_count as usize];
            for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                let q = [t[0], t[1], t[2]].map(|v| &points[v as usize]);
                let w = q.map(|q| Vec3::from(q.pos().map(|v| v as f32)) * grid);
                let area = ((w[1] - w[0]).cross(w[2] - w[0]).length() / 2.0) as f64;
                let red = q.iter().map(|q| format::point::decode_channel(q.color()[0]) as f64).sum::<f64>();
                step.0 += 1;
                step.1 += area;
                step.2 += area * red / 3.0;
            }
        }
    }
    let mean = |s: (u32, f64, f64)| s.2 / s.1;
    for (t, s) in steps.iter().enumerate().filter(|(_, s)| s.0 > 0) {
        println!("step {t}: {} triangles of {:.1} m2, red {:.4}", s.0, s.1 / s.0 as f64, mean(*s));
        // Those that begin to be drawn where an error is a pixel wide.
        let error = 2f64.powi(t as i32 - 6);
        assert!(t < 6 || s.1 / s.0 as f64 > 6.0 * error * error, "step {t}: triangles stay small");
        assert!(t < 6 || (mean(*s) / 0.275 - 1.0).abs() < 0.02, "step {t}: the ground's colour moved");
    }
}

#[test]
fn everything_with_rocks() {
    prove("all", &[island(60), cave(50), ground(90)], 400, 160);
}

/// Crowns of loose leaves, some one of a kind and some placed many times, over a field of
/// small closed stones that must vanish without leaving anything behind.
#[test]
fn crowns_and_pebbles() {
    let mut b = PackBuilder::new("crowns", [-160.0, -30.0, -160.0, 160.0, 90.0, 160.0]);
    let (pos, tris, col) = ground(60);
    let m = b.mesh("ground", &pos, &tris, &col);
    b.place(m, 0, Kind::Static, &[IDENTITY]);
    let mut rng = Rng(77);
    let crown = |rng: &mut Rng, leaves: u32| {
        let (mut pos, mut tris, mut col) = (vec![], vec![], vec![]);
        for i in 0..leaves {
            let mut dir = || {
                let v = Vec3::new(rng.range(-1.0, 1.0), rng.range(-1.0, 1.0), rng.range(-1.0, 1.0));
                v.normalize_or(Vec3::Y)
            };
            let (at, a, b) = (dir() * 3.0 + Vec3::Y * 7.0, dir() * 0.2, dir() * 0.15);
            pos.extend([at - a, at - b, at + a, at + b].map(|p| p.to_array()));
            tris.extend([[0, 1, 2], [0, 2, 3]].map(|t: [u32; 3]| t.map(|v| v + i * 4)));
            col.extend([[0.1, rng.range(0.2, 0.6), 0.05, 1.0]; 4]);
        }
        (pos, tris, col)
    };
    for k in 0..4 {
        let (pos, tris, col) = crown(&mut rng, 1500);
        let m = b.mesh(&format!("crown{k}"), &pos, &tris, &col);
        b.json.meshes[m].leaves = Some(::cook::wspack::Leaves {
            each: 2,
            steps: vec![(1500, 1.0), (750, 1.4), (300, 2.2), (100, 3.8)],
        });
        let copies = if k < 2 { 1 } else { 300 };
        let list: Vec<[f32; 12]> = (0..copies)
            .map(|_| {
                let (x, z) = (rng.range(-140.0, 140.0), rng.range(-140.0, 140.0));
                [1.0, 0.0, 0.0, x, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, z]
            })
            .collect();
        b.place(m, 0, Kind::Tree, &list);
    }
    let (p, t, c) = ball(4, |d| d * 0.4);
    let (mut pos, mut tris, mut col) = (vec![], vec![], vec![]);
    for _ in 0..600 {
        let first = pos.len() as u32;
        let at = Vec3::new(rng.range(-140.0, 140.0), 1.0, rng.range(-140.0, 140.0));
        pos.extend(p.iter().map(|p| (Vec3::from(*p) + at).to_array()));
        tris.extend(t.iter().map(|t| t.map(|v| v + first)));
        col.extend(&c);
    }
    let m = b.mesh("pebbles", &pos, &tris, &col);
    b.place(m, 0, Kind::Static, &[IDENTITY]);
    let cooked = cook_pack(&b.finish(), &Options::default()).expect("cook");
    println!("{}", cooked.report.text);
    let mut p = Prover::new(&cooked.file).expect("prover");
    println!("crowns: {}", p.run(200, 5).expect("whole"));
    let s = format::Shard::parse(&cooked.file).expect("shard");
    let pinned = s.tables.pages.iter().filter(|p| p.flags & format::page_flags::PINNED != 0);
    let pinned = pinned.count();
    assert!(pinned <= 4, "{pinned} pages can never leave memory");
    // The cook itself refuses groups that hold both leaves and other things.
    let leaves = s.tables.groups.iter().filter(|g| g.flags & format::group_flags::LEAVES != 0);
    let leaves: Vec<_> = leaves.collect();
    let far = leaves.iter().filter(|g| g.model == 0 && g.tier >= 6).count();
    println!("crowns: {} groups of leaves, {far} of them the zone's from the 1 m step on", leaves.len());
    assert!(far > 0, "far leaves should have groups of their own");
}

/// Giant crowns with leaves so wide that none may go at the steps a model has near the eye,
/// and too many to fit one group. They must go on to steps that allow it, not lose half their
/// leaves right in front of the camera.
#[test]
fn giant_crowns_keep_their_leaves_up_close() {
    let mut b = PackBuilder::new("giants", [-160.0, -30.0, -160.0, 160.0, 90.0, 160.0]);
    let (pos, tris, col) = ground(60);
    let m = b.mesh("ground", &pos, &tris, &col);
    b.place(m, 0, Kind::Static, &[IDENTITY]);
    let mut rng = Rng(5);
    let (mut pos, mut tris, mut col) = (vec![], vec![], vec![]);
    for i in 0..3000 {
        let mut dir = || {
            let v = Vec3::new(rng.range(-1.0, 1.0), rng.range(-1.0, 1.0), rng.range(-1.0, 1.0));
            v.normalize_or(Vec3::Y)
        };
        let (at, a, b) = (dir() * 30.0 + Vec3::Y * 50.0, dir() * 2.0, dir() * 2.0);
        pos.extend([at - a, at - b, at + a, at + b].map(|p| p.to_array()));
        tris.extend([[0, 1, 2], [0, 2, 3]].map(|t: [u32; 3]| t.map(|v| v + i * 4)));
        col.extend([[0.1, 0.4, 0.05, 1.0]; 4]);
    }
    let m = b.mesh("giant", &pos, &tris, &col);
    b.json.meshes[m].leaves = Some(::cook::wspack::Leaves {
        each: 2,
        steps: vec![(3000, 1.0), (1500, 1.4), (750, 2.0), (300, 3.2)],
    });
    let list: Vec<[f32; 12]> = (0..12)
        .map(|i| {
            let (x, z) = ((i % 4) as f32 * 70.0 - 105.0, (i / 4) as f32 * 70.0 - 70.0);
            [1.0, 0.0, 0.0, x, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, z]
        })
        .collect();
    b.place(m, 0, Kind::Static, &list);
    let cooked = cook_pack(&b.finish(), &Options::default()).expect("cook");
    println!("giants: {}", Prover::new(&cooked.file).expect("prover").run(60, 9).expect("whole"));
    let s = format::Shard::parse(&cooked.file).expect("shard");
    let of_giant = s.tables.groups.iter().filter(|g| g.model != 0 && g.error != format::NEVER);
    let least = of_giant.map(|g| g.error).fold(f32::INFINITY, f32::min);
    // Two metres from middle to corner may go from 200 m on, and are then 1.4 times as large.
    assert!(least < f32::INFINITY && least > 0.5, "leaves go at an error of {least} m");
}

/// Small chips that touch the ground with one corner only, as stones and planks from many
/// hands do. Where that corner is held in place by a border between groups, the whole chip
/// shrinks onto it, and the ground moves on without it later.
#[test]
fn chips_that_touch_at_one_corner() {
    let (mut pos, mut tris, mut col) = ground(90);
    let mut rng = Rng(21);
    let corners = pos.len();
    for _ in 0..4000 {
        let at = Vec3::from(pos[rng.below(corners)]);
        let mut d = || Vec3::new(rng.range(-0.3, 0.3), rng.range(0.05, 0.3), rng.range(-0.3, 0.3));
        let (a, b, c) = (at + d(), at + d(), at + d());
        let first = pos.len() as u32;
        pos.extend([at, a, b, c].map(|p| p.to_array()));
        col.extend([[0.4, 0.3, 0.2, 1.0]; 4]);
        tris.extend([[0, 1, 2], [0, 2, 3]].map(|t: [u32; 3]| t.map(|v| v + first)));
    }
    prove("chips", &[(pos, tris, col)], 0, 160);
}

/// A flight in small steps, down and back up, so that every group morphs both ways.
/// Walls of panels that share their corners but not their triangles: two kinds, placed many
/// times, merging at different distances. Each panel must stay as close to where it was as
/// its groups say, so what opens between two of them is never more than their errors.
#[test]
fn separate_copies_that_touch() {
    let mut b = PackBuilder::new("panels", [-160.0, -10.0, -160.0, 160.0, 30.0, 160.0]);
    let panel = |n: u32, thick: f32, rough: f32| -> Shape {
        let (mut pos, mut tris, mut col) = (vec![], vec![], vec![]);
        let at = |x: u32, y: u32, side: u32| side * (n + 1) * (n + 1) + y * (n + 1) + x;
        for side in 0..2 {
            for y in 0..=n {
                for x in 0..=n {
                    let edge = x == 0 || y == 0 || x == n || y == n;
                    let bump = if edge { 0.0 } else { noise(Vec3::new(x as f32, y as f32, 0.0) * 1.7) * rough };
                    let z = if side == 0 { 0.0 } else { thick + bump };
                    pos.push([x as f32 * 4.0 / n as f32, y as f32 * 4.0 / n as f32, z]);
                    col.push([0.6, 0.5, 0.4, 1.0]);
                }
            }
        }
        let mut quad = |a, b, c, d| tris.extend([[a, b, c], [a, c, d]]);
        for y in 0..n {
            for x in 0..n {
                quad(at(x, y, 1), at(x + 1, y, 1), at(x + 1, y + 1, 1), at(x, y + 1, 1));
                quad(at(x, y, 0), at(x, y + 1, 0), at(x + 1, y + 1, 0), at(x + 1, y, 0));
            }
        }
        for i in 0..n {
            quad(at(i, 0, 0), at(i + 1, 0, 0), at(i + 1, 0, 1), at(i, 0, 1));
            quad(at(i, n, 0), at(i, n, 1), at(i + 1, n, 1), at(i + 1, n, 0));
            quad(at(0, i, 0), at(0, i, 1), at(0, i + 1, 1), at(0, i + 1, 0));
            quad(at(n, i, 0), at(n, i + 1, 0), at(n, i + 1, 1), at(n, i, 1));
        }
        (pos, tris, col)
    };
    let kinds = [panel(6, 0.5, 0.05), panel(24, 1.5, 2.0)];
    let mut source = vec![];
    for (k, shape) in kinds.iter().enumerate() {
        let m = b.mesh(&format!("panel{k}"), &shape.0, &shape.1, &shape.2);
        let mut list: Vec<[f32; 12]> = vec![];
        for row in 0..6 {
            for i in 0..60 {
                for floor in 0..4 {
                    if (i + floor) as usize % 2 == k {
                        let at = Vec3::new(i as f32 * 4.0 - 120.0, floor as f32 * 4.0, row as f32 * 30.0 - 75.0);
                        list.push([1.0, 0.0, 0.0, at.x, 0.0, 1.0, 0.0, at.y, 0.0, 0.0, 1.0, at.z]);
                        source.extend(triangles(std::slice::from_ref(shape)).iter().map(|t| t.map(|v| v + at)));
                    }
                }
            }
        }
        b.place(m, 0, Kind::Static, &list);
    }
    let cooked = cook_pack(&b.finish(), &Options::default()).expect("cook");
    println!("{}", cooked.report.text);
    let shard = format::Shard::parse(&cooked.file).expect("shard");
    let batches: Vec<usize> = (shard.tables.groups.iter().enumerate())
        .filter(|(_, g)| g.flags & format::group_flags::BATCH != 0)
        .map(|(i, _)| i)
        .collect();
    let tree = Bvh::new(&source);
    let mut p = Prover::new(&cooked.file).expect("prover");
    let mut rng = Rng(9);
    let mut whole = 0;
    for i in 0..400 {
        let cut = p.any_cut(i, &mut rng);
        let drawn = p.check(&cut).unwrap_or_else(|e| panic!("cut {i}: {e}"));
        // Only once every copy is part of the zone's own shape can that be measured alone.
        if batches.iter().all(|&g| cut[g] <= 0.0) {
            whole += 1;
            p.check_distance(&cut, &drawn, &source, &tree, 1500, &mut rng)
                .unwrap_or_else(|e| panic!("cut {i}: {e}"));
        }
    }
    let s = &p.stats;
    println!("panels: {} batches, {whole} of 400 cuts measured, {} distances, worst {:.0}% of its bound, {:?}",
        batches.len(), s.distances, s.worst_error * 100.0, s.apart);
    assert!(whole > 20 && s.apart.places > 0, "the case never came up");
}

#[test]
fn moving_camera() {
    let bytes = pack(&[island(70), ground(100)], 0);
    let cooked = cook_pack(&bytes, &Options::default()).expect("cook");
    let mut p = Prover::new(&cooked.file).expect("prover");
    let mut before = 0;
    let mut changes = 0;
    for i in 0..400 {
        let t = (i as f32 / 200.0 - 1.0).abs();
        let camera = [20.0 + 40.0 * t, 62.0 + 9_000.0 * t * t * t, -30.0 * t];
        let cut = p.camera_cut(camera, &|_| true, &|_| 1.0);
        p.check(&cut).unwrap_or_else(|e| panic!("step {i}: {e}"));
        let drawn = cut.iter().filter(|w| **w > 0.0).count();
        changes += usize::from(drawn != before);
        before = drawn;
    }
    assert!(changes > 40, "the flight changed detail only {changes} times");
}

/// Pages arrive one at a time in a random order and leave in another. The shape must be
/// whole after each one.
#[test]
fn every_order_of_arrival() {
    let bytes = pack(&[island(56)], 0);
    let cooked = cook_pack(&bytes, &Options::default()).expect("cook");
    let mut p = Prover::new(&cooked.file).expect("prover");
    let pages = format::Shard::parse(&cooked.file).expect("shard").root.header.page_count;
    let mut rng = Rng(9);
    for _ in 0..12 {
        let mut order: Vec<u32> = (0..pages).collect();
        for i in (1..order.len()).rev() {
            order.swap(i, rng.below(i + 1));
        }
        let mut loaded = vec![false; pages as usize];
        for &n in order.iter().chain(order.iter().rev()) {
            loaded[n as usize] = !loaded[n as usize];
            let cut = p.camera_cut([20.0, 62.0, 0.0], &|p| loaded[p as usize], &|_| 1.0);
            p.check(&cut).unwrap_or_else(|e| panic!("page {n}: {e}"));
        }
    }
}

/// Rocks so fine that their last level still comes from many groups, and so many that one
/// batch of them would spread over many groups of the zone. The streamer has a place for 32
/// finer and 8 coarser groups, and the cook refuses what the streamer would.
#[test]
fn groups_keep_to_the_streamers_limits() {
    let mut b = PackBuilder::new("limits", [-260.0, -30.0, -260.0, 260.0, 90.0, 260.0]);
    let (pos, tris, col) = ball(150, |d| d * (9.0 + noise(d * 40.0) * 2.0));
    let rock = b.mesh("boulder", &pos, &tris, &col);
    let mut rng = Rng(11);
    let list: Vec<[f32; 12]> = (0..400)
        .map(|_| {
            let (x, z) = (rng.range(-240.0, 240.0), rng.range(-240.0, 240.0));
            [1.0, 0.0, 0.0, x, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, z]
        })
        .collect();
    b.place(rock, 0, Kind::Rock, &list);
    let cooked = cook_pack(&b.finish(), &Options::default()).expect("limits");
    let zone = stream::real::RealZone::read(&cooked.file).expect("the streamer takes it");
    let most = |n: &dyn Fn(usize) -> usize| (0..zone.parents.len()).map(n).max();
    let coarser = most(&|g| zone.parents[g].len());
    let finer = most(&|g| zone.kids(g as u32).len());
    println!("limits: at most {finer:?} finer and {coarser:?} coarser groups");
    assert!(finer <= Some(32) && coarser <= Some(8));
    let mut p = Prover::new(&cooked.file).expect("prover");
    p.run(60, 5).expect("no crack");
}

/// More moving things than the coarse groups have places for. They must find room without the
/// land being drawn finer than it has to be.
#[test]
fn many_movers_leave_the_land_as_it_is() {
    let cooked = |movers: usize| {
        let mut b = PackBuilder::new("fair", [-160.0, -30.0, -160.0, 160.0, 90.0, 160.0]);
        let (pos, tris, col) = ground(160);
        let land = b.mesh("land", &pos, &tris, &col);
        b.place(land, 0, Kind::Static, &[IDENTITY]);
        for k in 0..movers {
            let size = 0.4 + 0.6 * k as f32 / movers as f32;
            let (pos, tris, col) = ball(6, |d| d * (size + noise(d * 5.0) * 0.2));
            let m = b.mesh(&format!("car {k}"), &pos, &tris, &col);
            let at = |x: f32| [0.0, x, 10.0, (k / 20) as f32 * 14.0 - 120.0, 0.0, 0.0, 0.0, 1.0];
            let x = (k % 20) as f32 * 12.0 - 120.0;
            let keys = b.floats(&[at(x), [1.0, x + 8.0, 10.0, at(x)[3], 0.0, 0.0, 0.0, 1.0]]);
            b.json.movers.push(::cook::wspack::Mover {
                name: format!("car {k}"),
                kind: ::cook::wspack::MoverKind::Track,
                parent: -1,
                period: 10.0,
                phase: 0.0,
                keys,
                ease: ::cook::wspack::Ease::Linear,
                spin: None,
                wave: None,
            });
            let i = b.place(m, 0, Kind::Static, &[IDENTITY]);
            b.json.instances[i].mover = Some(k);
        }
        cook_pack(&b.finish(), &Options::default()).expect("cook").file
    };
    let errors = |file: &[u8]| {
        let shard = format::Shard::parse(file).expect("file");
        let land = shard.tables.groups.iter().filter(|g| g.model == 0 && g.flags & format::types::group_flags::BATCH == 0);
        let mut list: Vec<(u32, u32)> = land.filter(|g| g.triangle_count > 1).map(|g| (g.error.to_bits(), g.triangle_count)).collect();
        list.sort_unstable();
        list
    };
    let file = cooked(300);
    assert_eq!(errors(&cooked(0)), errors(&file));
    stream::real::RealZone::read(&file).expect("the streamer finds a home for each");
    let mut p = Prover::new(&file).expect("file");
    p.run(60, 7).expect("proof");
}

/// The proof is worth something only if it can fail.
#[test]
fn broken_rules_are_noticed() {
    let bytes = pack(&[island(70)], 0);
    let cooked = cook_pack(&bytes, &Options::default()).expect("cook");
    for how in [
        Sabotage::IgnoreParents,
        Sabotage::MovePoint,
        Sabotage::KeepReplaced,
        Sabotage::LoseCluster,
    ] {
        let mut p = Prover::new(&cooked.file).expect("prover");
        p.sabotage = how;
        let mut rng = Rng(3);
        let mut caught: Vec<String> = Vec::new();
        for i in 0..60 {
            let cut = p.any_cut(i, &mut rng);
            match p.check(&cut) {
                Ok(drawn) => assert_eq!(open_edges(&drawn), 0, "{how:?}: cut {i} is torn, unnoticed"),
                Err(e) => caught.push(e),
            }
        }
        println!("{how:?}: noticed in {} of 60 cuts, e.g. {:?}", caught.len(), caught.first());
        assert!(caught.len() > 10, "{how:?} was noticed only {} times", caught.len());
    }
    // The last shape alone, where equal triangles count as one: a missing one is noticed all the same.
    let mut p = Prover::new(&cooked.file).expect("prover");
    let cut = p.camera_cut([0.0; 3], &|_| false, &|_| 1.0);
    assert!(cut.iter().all(|w| *w <= 0.0));
    assert!(!p.check(&cut).expect("the last shape").is_empty());
    p.sabotage = Sabotage::LoseCluster;
    let e = p.check(&cut).expect_err("a triangle of the last shape is gone");
    assert!(e.contains("(-1)"), "{e}");
}

#[test]
fn same_input_same_bytes() {
    let bytes = pack(&[island(90), ground(150)], 60);
    let one = cook_pack(&bytes, &Options::default()).expect("cook").file;
    for threads in [1, 3, 12] {
        let pool = rayon::ThreadPoolBuilder::new().num_threads(threads).build().expect("pool");
        let two = pool.install(|| cook_pack(&bytes, &Options::default()).expect("cook").file);
        assert!(one == two, "{threads} threads make other bytes");
    }
    assert!(Pack::read(&bytes[..bytes.len() - 64]).is_err());
}

/// A shader may go by its place in the zone. A large block that ends far away and stands once is
/// painted as the shader paints it there, not as it would in the middle of the zone.
#[test]
fn a_block_that_ends_is_painted_in_place() {
    use ::cook::wspack::{Far, Material, ShaderModule, SurfaceUse};
    let mut b = PackBuilder::new("place", [-100.0, 0.0, -100.0, 100.0, 40.0, 100.0]);
    let sheet = |half: f32, n: u32| {
        let pos: Vec<[f32; 3]> = (0..=n).flat_map(|z| (0..=n).map(move |x| [x, z]))
            .map(|[x, z]| [(x as f32 / n as f32 * 2.0 - 1.0) * half, 0.0, (z as f32 / n as f32 * 2.0 - 1.0) * half])
            .collect();
        let tris: Vec<[u32; 3]> = (0..n * n).flat_map(|k| {
            let a = k / n * (n + 1) + k % n;
            [[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]
        }).collect();
        (pos, tris)
    };
    // Green around the middle of the zone, and red only past x 30.
    b.json.shaders.push(ShaderModule {
        name: "place".into(),
        wgsl: "fn surface_place(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let there = p.pos.x > 30.0 && p.origin.x > 30.0;
  return Surface(select(vec3f(0.0, 0.8, 0.0), vec3f(0.8, 0.0, 0.0), there), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0);
}".into(),
        hash: "place".into(),
        nodes: 10,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec![],
        kinds: None,
        animated: false,
    });
    let look = Material {
        name: "place".into(),
        standard: None,
        surface: Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] }),
        ..b.json.materials[0].clone()
    };
    b.json.materials.push(look);
    let (pos, tris) = sheet(100.0, 4);
    let land = b.mesh("land", &pos, &tris, &[]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let (pos, tris) = sheet(15.0, 16);
    let floor = b.mesh("floor", &pos, &tris, &[]);
    let i = b.place(floor, 1, Kind::Static, &[[1., 0., 0., 60., 0., 1., 0., 10., 0., 0., 1., 0.]]);
    b.json.instances[i].far = Some(Far::None);
    let file = cook_pack(&b.finish(), &Options::default()).expect("cook").file;
    let shard = format::Shard::parse(&file).expect("file");
    let floor = shard.tables.models.iter().position(|m| m.name == format::name_hash("floor")).expect("model");
    let mut seen = 0;
    let pages = shard.decode_all_pages().expect("pages");
    for (page, e) in pages.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(shard.tables.pages.iter()) {
        if e.kind != format::types::page_kind::GEOMETRY { continue; }
        let page = format::Page::parse(page).expect("page");
        for c in page.clusters.iter().filter(|c| shard.tables.groups.iter().nth(c.group as usize).is_some_and(|g| g.model as usize == floor)) {
            for p in &page.points[c.first_point as usize..][..c.point_count as usize] {
                let [red, green, ..] = p.color();
                assert!(red > 150 && green < 60, "painted as in the middle of the zone: {:?}", p.color());
                seen += 1;
            }
        }
    }
    assert!(seen > 0);
}

/// The zone's shader reads the light of lamps from each point. One flame among dim corners mustn't cost the dim
/// ones their light, in any step of detail.
#[test]
fn dim_corners_beside_a_flame_keep_their_light() {
    use ::cook::wspack::{Material, ShaderModule, SurfaceUse};
    let mut b = PackBuilder::new("flame", [-60.0, -30.0, -60.0, 60.0, 90.0, 60.0]);
    b.json.shaders.push(ShaderModule {
        name: "lamps".into(),
        wgsl: "fn surface_lamps(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(0.5), 1.0, p.nrm, 1.0, vec3f(0.0), p.extra.x, 0.0); }".into(),
        hash: "lamps".into(),
        nodes: 10,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec!["lamps".into()],
        kinds: None,
        animated: false,
    });
    let look = Material {
        name: "lamps".into(),
        standard: None,
        surface: Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] }),
        ..b.json.materials[0].clone()
    };
    b.json.materials.push(look);
    let (pos, tris, col) = ground(60);
    let mesh = b.mesh("land", &pos, &tris, &col);
    let bright = pos.len() / 2;
    let light: Vec<f32> = pos.iter().enumerate().map(|(i, p)| if i == bright { 1101.0 } else { 0.3 + 0.25 * (p[0] * 0.2).sin() }).collect();
    b.extra(mesh, "lamps", &light);
    b.place(mesh, b.json.materials.len() - 1, Kind::Static, &[IDENTITY]);
    let file = cook_pack(&b.finish(), &Options { rounded: true, ..Default::default() }).expect("cook").file;
    let (new, _) = ::cook::renew::renew(&file).expect("new form");
    let made = ::cook::back::back(&new).expect("pages");
    let told = ::cook::back::same_pages(&file, &made).expect("the same");
    let steps = ::cook::back::steps(&new).expect("steps");
    println!("{told}{steps}");
    let line = told.lines().find(|l| l.contains("extra 1 before a change")).expect("it has lamp light");
    assert!(line.contains(": 0 of ") && line.contains("the largest is 1101"), "{line}");
    // Only the group with the flame pays for it.
    let line = steps.lines().find(|l| l.contains("extra 1")).expect("steps");
    assert!(line.contains("; 1 of "), "{line}");
}

/// The renderer adds up eight lamps on a cluster and no more. Where many stand close together, the ground can jump
/// where its coarser form counts another eight. The cook holds such groups back (`light_jumps`), and the new form may
/// not add to it. Finished light isn't looked at here: it jumps too on other grounds than this one, and no zone ships
/// it. Whoever turns it on has to cure that first, see docs/format.md.
#[test]
fn light_doesnt_jump_among_many_lamps() {
    use ::cook::wspack::Light;
    let mut b = PackBuilder::new("lanterns", [-60.0, -30.0, -60.0, 60.0, 90.0, 60.0]);
    let (pos, tris, col) = ground(60);
    let mesh = b.mesh("land", &pos, &tris, &col);
    b.place(mesh, 0, Kind::Static, &[IDENTITY]);
    for i in 0..100 {
        let at = [(i % 10) as f32 * 10.0 - 45.0, 6.0, (i / 10) as f32 * 10.0 - 45.0];
        b.json.lights.push(Light { space: 0, pos: at, color: [30.0, 20.0, 8.0], range: 12.0, cone: None, pulse: None, mover: None, live: None });
    }
    let file = cook_pack(&b.finish(), &Options { rounded: true, ..Default::default() }).expect("cook").file;
    let (new, _) = ::cook::renew::renew(&file).expect("new form");
    let made = ::cook::back::back(&new).expect("pages");
    println!("{}", ::cook::back::same_pages(&file, &made).expect("the same"));
    let [was, is] = [&file, &made].map(|f| ::cook::back::ends_meet(f).expect("light"));
    println!("before: {was}after: {is}");
    // Rounding moves finished light by one of its 63 steps, which is 4 of 255: a corner that was just under one of these
    // limits may be just over it, but none can skip one.
    assert!(is.over[1] <= was.over[0] && is.over[2] <= was.over[1], "light jumps where a group gives way to its coarser form, and didn't before");
}

/// The renderer lights a cluster with the first eight lamps that reach its ball. So a new ball has to pick the
/// same ones as the old one, for a copy wherever it stands.
#[test]
fn every_cluster_keeps_its_lamps() {
    use ::cook::wspack::Light;
    let mut b = PackBuilder::new("lanterns", [-60.0, -30.0, -60.0, 60.0, 90.0, 60.0]);
    let (pos, tris, col) = ground(60);
    let land = b.mesh("land", &pos, &tris, &col);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let (pos, tris, col) = ball(24, |d| d * (1.5 + noise(d * 9.0) * 0.4));
    let rock = b.mesh("rock", &pos, &tris, &col);
    let mut rng = Rng(7);
    let rocks: Vec<[f32; 12]> = (0..60)
        .map(|_| {
            let (s, a) = (rng.range(0.5, 3.0), rng.range(0.0, std::f32::consts::TAU));
            let (x, z) = (rng.range(-50.0, 50.0), rng.range(-50.0, 50.0));
            [s * a.cos(), 0.0, s * a.sin(), x, 0.0, s, 0.0, 0.6, -s * a.sin(), 0.0, s * a.cos(), z]
        })
        .collect();
    b.place(rock, 0, Kind::Rock, &rocks);
    for _ in 0..150 {
        let pos = [rng.range(-55.0, 55.0), 6.0, rng.range(-55.0, 55.0)];
        b.json.lights.push(Light { space: 0, pos, color: [3.0, 2.0, 0.8], range: 14.0, cone: None, pulse: None, mover: None, live: None });
    }
    let file = cook_pack(&b.finish(), &Options { rounded: true, ..Default::default() }).expect("cook").file;
    let models = format::Shard::parse(&file).expect("shard").tables.models.len();
    assert!(models > 1, "the rocks aren't copies");
    let (new, report) = ::cook::renew::renew(&file).expect("new form");
    println!("{}", report.lines().filter(|l| l.contains("other lamps")).collect::<String>());
    ::cook::renew::same(&file, &new).expect("the same lamps");
    let made = ::cook::back::back(&new).expect("pages");
    ::cook::back::same_pages(&file, &made).expect("the same lamps in its pages");
}

/// A reader has a group open before its near part. So what stands more than once has its places on the texture in the
/// group, and only the author's values in the near part.
#[test]
fn a_near_part_leaves_out_what_its_group_has() {
    use ::cook::wspack::{Material, ShaderModule, SurfaceUse};
    use format::group::{Group, parts};
    use format::zone::{NO_NEAR, Unpacker, ZoneFile};
    let mut b = PackBuilder::new("marked", [-60.0, -30.0, -60.0, 60.0, 90.0, 60.0]);
    b.json.shaders.push(ShaderModule {
        name: "marks".into(),
        wgsl: "fn surface_marks(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(fract(p.uv), 0.5), 1.0, p.nrm, 1.0, vec3f(0.0), p.extra.x, 0.0); }".into(),
        hash: "marks".into(),
        nodes: 10,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec!["lamps".into()],
        kinds: None,
        animated: false,
    });
    let look = Material {
        name: "marks".into(),
        standard: None,
        surface: Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] }),
        ..b.json.materials[0].clone()
    };
    b.json.materials.push(look);
    let (pos, tris, col) = ground(60);
    let land = b.mesh("land", &pos, &tris, &col);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let (pos, tris, col) = ball(24, |d| d * (3.0 + noise(d * 9.0) * 0.8));
    let rock = b.mesh("rock", &pos, &tris, &col);
    let uv: Vec<[f32; 2]> = pos.iter().map(|p| [p[0] * 0.3 + p[1], p[2] * 0.3]).collect();
    b.json.meshes[rock].uv = Some(b.floats(&uv));
    b.extra(rock, "lamps", &pos.iter().map(|p| 0.5 + 0.1 * p[1]).collect::<Vec<_>>());
    let at = |i: u32| [(i % 8) as f32 * 14.0 - 49.0, (i / 8) as f32 * 20.0 - 40.0];
    let rocks: Vec<[f32; 12]> =
        (0..40).map(at).map(|[x, z]| [1.0, 0.0, 0.0, x, 0.0, 1.0, 0.0, 0.6, 0.0, 0.0, 1.0, z]).collect();
    b.place(rock, b.json.materials.len() - 1, Kind::Rock, &rocks);
    let file = cook_pack(&b.finish(), &Options { rounded: true, ..Default::default() }).expect("cook").file;
    let (new, _) = ::cook::renew::renew(&file).expect("new form");
    let mut words = vec![0u128; new.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..new.len()].copy_from_slice(&new);
    let zone = ZoneFile::read(&bytemuck::cast_slice(&words)[..new.len()]).expect("zone");
    let mut u = Unpacker::default();
    let (mut base, mut near) = (Group::default(), Group::default());
    let mut textured = 0;
    for (g, r) in (0..).zip(&zone.groups.records).filter(|(_, r)| r.near != NO_NEAR) {
        zone.read_group(g, None, &mut u, &mut base).expect("a group");
        zone.read_group(g, Some(&base), &mut u, &mut near).expect("a near part");
        for (b, n) in base.clusters.iter().zip(&near.clusters) {
            assert_eq!(b.parts & n.parts, 0, "group {g} of step {} has something twice", r.step);
            textured += (b.parts & parts::UV != 0 && n.parts & parts::AUTHOR != 0) as usize;
        }
    }
    assert!(textured > 0, "no textured copy has a near part");
    let made = ::cook::back::back(&new).expect("pages");
    ::cook::back::same_pages(&file, &made).expect("the same pages");
}

/// A zone's own shader paints each point's colour and lets it fade into haze. From 400 m, where the bake looks, the wall
/// is one colour everywhere. From near its middle is dark, and stays so in every step that still has the points' colour.
#[test]
fn a_dark_place_that_only_shows_from_near_stays_dark() {
    use ::cook::wspack::{Far, Material, ShaderModule, SurfaceUse};
    let mut b = PackBuilder::new("cellar", [-160.0, -30.0, -160.0, 160.0, 90.0, 160.0]);
    b.json.shaders.push(ShaderModule {
        name: "cellar".into(),
        wgsl: "fn surface_cellar(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(0.0), 1.0, p.nrm, 1.0, mix(p.col.rgb, vec3f(0.02), 1.0 - exp(-p.dist * 0.02)), 1.0, 0.0); }".into(),
        hash: "cellar".into(),
        nodes: 10,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec![],
        kinds: None,
        animated: false,
    });
    let look = Material {
        name: "cellar".into(),
        standard: None,
        surface: Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] }),
        ..b.json.materials[0].clone()
    };
    b.json.materials.push(look);
    let (pos, tris, col) = ground(60);
    let land = b.mesh("land", &pos, &tris, &col);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    // Flat, 32 m wide and 8 m high, in squares of 25 cm.
    let at = |x: u32, y: u32| [x as f32 / 4.0 - 16.0, y as f32 / 4.0 + 20.0, 0.0];
    let pos: Vec<[f32; 3]> = (0..=32).flat_map(|y| (0..=128).map(move |x| at(x, y))).collect();
    let tris: Vec<[u32; 3]> = (0..32)
        .flat_map(|y| (0..128).map(move |x| y * 129 + x))
        .flat_map(|a| [[a, a + 1, a + 130], [a, a + 130, a + 129]])
        .collect();
    let col: Vec<[f32; 4]> = pos.iter().map(|p| [if p[0].abs() < 4.5 { 0.03 } else { 0.3 }; 3]).map(|c| [c[0], c[1], c[2], 1.0]).collect();
    let wall = b.mesh("wall", &pos, &tris, &col);
    let i = b.place(wall, b.json.materials.len() - 1, Kind::Static, &[IDENTITY]);
    b.json.instances[i].far = Some(Far::None);
    let file = cook_pack(&b.finish(), &Options::default()).expect("cook").file;
    let shard = format::Shard::parse(&file).expect("file");
    let pages = shard.decode_all_pages().expect("pages");
    let mut words = vec![0u128; pages.len() / 16];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words).copy_from_slice(&pages);
    let page = |i: usize| &bytemuck::cast_slice::<u128, u8>(&words)[i * format::PAGE_SIZE..][..format::PAGE_SIZE];
    // By step: points in the wall's middle, and how many of them are dark.
    let mut middle = std::collections::BTreeMap::<u8, [usize; 2]>::new();
    for (i, e) in shard.tables.pages.iter().enumerate().filter(|(_, e)| e.kind == format::page_kind::GEOMETRY && e.near_page != format::NONE) {
        let p = format::Page::parse(page(i)).expect("page");
        let near = format::Page::parse_near(page(e.near_page as usize)).expect("near page");
        for c in p.clusters.iter().filter(|c| c.material == 1) {
            let step = shard.tables.groups.get(c.group).expect("a group").tier;
            for k in c.first_point as usize..c.first_point as usize + c.point_count as usize {
                let x = c.origin[0] + p.points[k].pos()[0] as f32 * 2f32.powi(-(c.grid_log2 as i32));
                let seen = middle.entry(step).or_default();
                if x.abs() < 4.5 {
                    *seen = [seen[0] + 1, seen[1] + (format::zone::half::decode(near[k].color[0]) < 0.05) as usize];
                }
            }
        }
    }
    println!("{middle:?}");
    assert!(middle.len() > 1, "more than one step has the points' colour: {middle:?}");
    for (step, [points, dark]) in middle {
        assert!(points > 0 && dark == points, "step {step}: {dark} of {points} points in the middle are dark");
    }
}

/// The boat of a ride that has one at each gate is in the file once. A boat with another deck is another model.
#[test]
fn movers_that_carry_the_same_share_a_model() {
    let mut b = PackBuilder::new("rides", [-160.0, -30.0, -160.0, 160.0, 90.0, 160.0]);
    let (pos, tris, col) = ground(40);
    let land = b.mesh("land", &pos, &tris, &col);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let (pos, tris, col) = ball(20, |d| d * (4.0 + noise(d * 5.0)));
    let hull = b.mesh("hull", &pos, &tris, &col);
    let (pos, tris, col) = ball(12, |d| d * 2.0 + Vec3::Y * 4.0);
    let deck = b.mesh("deck", &pos, &tris, &col);
    for k in 0..4 {
        let at = |x: f32| [x / 8.0, x, 30.0, k as f32 * 30.0 - 45.0, 0.0, 0.0, 0.0, 1.0];
        let keys = b.floats(&[at(0.0), at(8.0)]);
        b.json.movers.push(::cook::wspack::Mover {
            name: format!("boat {k}"),
            kind: ::cook::wspack::MoverKind::Track,
            parent: -1,
            period: 10.0,
            phase: 0.0,
            keys,
            ease: ::cook::wspack::Ease::Linear,
            spin: None,
            wave: None,
        });
        let turned = [0., 0., 1., 0., 0., 1., 0., 0., -1., 0., 0., 0.];
        for (part, to) in [(hull, IDENTITY), (deck, if k == 3 { turned } else { IDENTITY })] {
            let i = b.place(part, 0, Kind::Static, &[to]);
            b.json.instances[i].mover = Some(k);
        }
    }
    let file = cook_pack(&b.finish(), &Options::default()).expect("cook").file;
    let shard = format::Shard::parse(&file).expect("file");
    assert_eq!(shard.tables.models.len(), 3, "the zone, a boat for three movers and one for the fourth");
    // Each mover still places its own, and the one with the turned deck another model.
    let pages = shard.decode_all_pages().expect("pages");
    let mut placed = vec![0; 4];
    for (p, e) in pages.as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(shard.tables.pages.iter()) {
        if e.kind == format::page_kind::INSTANCES {
            let (runs, _) = format::Page::parse_instances(p).expect("placements");
            placed[format::Page::header(p).expect("head").mover as usize] = runs[0].model;
        }
    }
    assert!(placed[0] > 0 && placed[1] == placed[0] && placed[2] == placed[0] && placed[3] != placed[0], "{placed:?}");
    Prover::new(&file).expect("file").run(60, 7).expect("proof");
}

/// Files of older cooks hold up to 16 pages in a segment. Packed anew they're what this cook
/// would have written.
#[test]
fn old_files_can_be_packed_anew() {
    use format::write::{PackedSegment, ShardParts};
    let file = cook_pack(&pack(&[island(60)], 40), &Options::default()).expect("cook").file;
    let shard = format::Shard::parse(&file).expect("file");
    assert!(shard.tables.segments.iter().all(|s| s.page_count <= 4));
    let pages = shard.decode_all_pages().expect("pages");

    let mut old = ShardParts::of(&shard).expect("parts");
    old.segments.clear();
    let mut start = 0;
    for i in 1..=old.pages.len() {
        let same = |p: &format::PageEntry| (p.tier, p.flags) == (old.pages[start].tier, old.pages[start].flags);
        if i < old.pages.len() && i - start < 16 && same(&old.pages[i]) {
            continue;
        }
        let mut raw = vec![];
        for p in start..i {
            format::codec::filter_page(&pages[p * format::PAGE_SIZE..][..format::PAGE_SIZE], &mut raw);
        }
        let tier = old.pages[start].tier;
        old.pages[start..i].iter_mut().for_each(|p| p.segment = old.segments.len() as u32);
        let stored = zstd::bulk::compress(&raw, 17).unwrap();
        old.segments.push(PackedSegment { stored, codec: format::codec_id::FILTER_ZSTD, page_count: (i - start) as u16, tier });
        start = i;
    }
    let old = old.write().expect("old file");
    let shorter = format::Shard::parse(&old).expect("old").tables.segments.len();
    assert!(shorter < shard.tables.segments.len(), "{shorter} segments");
    assert!(cook::repack(&old).expect("repack") == file, "not the bytes the cook writes");
    assert!(cook::repack(&file).expect("again") == file);

    let single = cook::repack_alone(&file).expect("alone");
    let back = format::Shard::parse(&single).expect("single");
    assert!(back.tables.segments.iter().chain(back.tile_segments).all(|s| s.page_count == 1));
    assert!(back.decode_all_pages().expect("pages") == pages);
    assert!(back.decode_all_tiles().expect("tiles") == shard.decode_all_tiles().expect("tiles"));
}

/// The new form is made from a finished file, and must hold the same: every triangle at both ends of its
/// change, every look, every placement. A file with one point elsewhere must not pass for it.
#[test]
fn the_new_form_holds_the_same() {
    use cook::renew::{renew, same};
    use format::write::ShardParts;
    let options = Options { rounded: true, ..Default::default() };
    let file = cook_pack(&pack(&[island(60), cave(40)], 40), &options).expect("cook").file;
    println!("{}", ::cook::prove::Prover::new(&file).expect("file").run(60, 3).expect("no crack in the rounded shape"));
    // A whole cell, so that its border is checked too.
    let whole = cook_pack(&pack(&[cell()], 0), &options).expect("cook").file;
    println!("{}", ::cook::prove::Prover::new(&whole).expect("file").run(60, 3).expect("the border stays shut"));
    same(&whole, &renew(&whole).expect("new form").0).expect("the same");
    let (new, _) = renew(&file).expect("new form");
    assert!(new == renew(&file).expect("again").0, "not the same bytes twice");
    println!("{}", same(&file, &new).expect("the same"));

    // And back to pages, as the loader makes them.
    use cook::back::{back, same_pages};
    let made = back(&new).expect("pages from the new form");
    println!("{}", same_pages(&file, &made).expect("the same pages"));
    // The other packing of the same groups opens to the same bytes.
    let linked = cook::renew::Form { linked: true, ..Default::default() };
    let (less, _) = cook::renew::renew_as(&file, linked, None).expect("the form with linked groups");
    println!("{} bytes, with linked groups {}", new.len(), less.len());
    assert!(less.len() < new.len() && back(&less).expect("its pages") == made);
    println!("{}", ::cook::prove::Prover::of_made(&made).expect("file").run(60, 3).expect("no crack in those pages"));
    let [was, is] = [&file, &made].map(|f| ::cook::back::ends_meet(f).expect("light"));
    println!("before: {was}after: {is}");
    assert!(is.over[1] <= was.over[1], "light jumps where a group gives way to its coarser form");

    // Copies told in whole steps of 1/1024 m stand where they stood, at most half a step off, and only who asks gets them.
    let places = cook::renew::Form { places: true, ..Default::default() };
    let (stepped, _) = cook::renew::renew_as(&file, places, None).expect("the form with places in whole steps");
    println!("{} bytes, with places in whole steps {}", new.len(), stepped.len());
    println!("{}", cook::renew::same_from(&file, &stepped, places, None).expect("the same but for half a step"));
    let whole_ones = |bytes: &[u8]| -> usize {
        let mut words = vec![0u128; bytes.len().div_ceil(16)];
        bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(bytes);
        let zone = format::zone::ZoneFile::read(&bytemuck::cast_slice(&words)[..bytes.len()]).expect("zone");
        zone.parts().expect("parts").groups.iter().filter(|g| g.base.packing == format::zone::packing::PLACES).count()
    };
    assert!(whole_ones(&stepped) > 0 && whole_ones(&new) == 0);

    // Finished light in place of colour, normal, sun and sky isn't the same picture, and has to be refused.
    let frozen = cook::renew::Form { frozen: true, ..Default::default() };
    let (light, _) = cook::renew::renew_as(&file, frozen, None).expect("the form with finished light");
    let lit = back(&light).expect("its pages");
    let e = same_pages(&file, &lit).expect_err("finished light passes for the same");
    // Who asks for it by name gets it, with that said. The file is held to its form, so it is no other.
    println!("{}", cook::renew::same_from(&file, &light, frozen, None).expect("what was asked for"));
    // What it does on the screen isn't let pass: clusters without highlights part from their neighbours that have them.
    let parts = cook::back::same_but_light(&file, &lit).expect_err("finished light shows no edge");
    assert!(parts.contains("part by more than 3 of 255 in") && !parts.contains(" in 0 of "), "{parts}");
    cook::renew::same(&file, &light).expect_err("finished light that nobody asked for");
    println!("finished light: {e}");
    assert!(e.contains("more than rounding") || e.contains("material"), "{e}");

    let shard = format::Shard::parse(&file).expect("file");
    let finest = ShardParts::of(&shard).expect("parts").pages;
    let which = finest.iter().rposition(|p| p.kind == format::page_kind::GEOMETRY).expect("a page");
    // The first point of the finest page, changed at one of its bytes: what `same` says then.
    let changed = |byte: usize, bits: u8| {
        let mut parts = ShardParts::of(&shard).expect("parts");
        let mut pages = shard.decode_all_pages().expect("pages");
        let page = &mut pages[which * format::PAGE_SIZE..][..format::PAGE_SIZE];
        let at = format::Page::header(page).expect("page").point_offset as usize;
        page[at + byte] ^= bits;
        let s = parts.pages[which].segment as usize;
        let mut raw = vec![];
        for i in parts.pages.iter().enumerate().filter(|p| p.1.segment as usize == s).map(|p| p.0) {
            format::codec::filter_page(&pages[i * format::PAGE_SIZE..][..format::PAGE_SIZE], &mut raw);
        }
        parts.segments[s].stored = zstd::bulk::compress(&raw, 17).unwrap();
        let changed = parts.write().expect("file");
        let there = same_pages(&changed, &made);
        let was = same_pages(&file, &made);
        assert_eq!(there != was, bits != 0, "byte {byte} of a page: {there:?} and {was:?}");
        same(&changed, &new)
    };
    changed(0, 0).expect("nothing has changed");
    let e = changed(0, 1).expect_err("a point one step to the side");
    assert!(e.contains("triangles") || e.contains("place"), "{e}");
    for (what, byte, bits) in [("colour", 8, 0x40), ("normal", 12, 0x20), ("light", 14, 0x40), ("aim", 7, 1)] {
        println!("another {what}: {}", changed(byte, bits).expect_err(what));
    }
    // Nothing beside the shapes may differ at all: a space, an opening or a lamp off by one bit is another zone.
    type Change = fn(&mut ShardParts) -> Option<()>;
    let beside: [(&str, Change); 5] = [
        ("spaces", |p| p.spaces.last_mut().map(|s| s.sun_col[0] = f32::from_bits(s.sun_col[0].to_bits() ^ 1))),
        ("materials", |p| p.materials.last_mut().map(|m| bytemuck::bytes_of_mut(m)[0] ^= 1)),
        ("lamps", |p| p.lights.last_mut().map(|l| bytemuck::bytes_of_mut(l)[0] ^= 1)),
        ("openings", |p| p.openings.last_mut().map(|o| bytemuck::bytes_of_mut(o)[0] ^= 1)),
        ("head", |p| { p.header.seed ^= 1; Some(()) }),
    ];
    for (what, change) in beside {
        let mut parts = ShardParts::of(&shard).expect("parts");
        if change(&mut parts).is_none() {
            println!("this zone has no {what}");
            continue;
        }
        let other = parts.write().expect("a file that can be read");
        let e = same_pages(&other, &made).expect_err(what);
        assert!(e.contains(what), "{e}");
    }
    let mut parts = ShardParts::of(&shard).expect("parts");
    if let Some(b) = parts.solid_pages.last_mut() {
        *b ^= 1;
        let e = parts.write().map_err(|e| e.to_string()).and_then(|f| same(&f, &new)).expect_err("another solid page");
        println!("another solid page: {e}");
    }
    // The first solid page packed again by the other packer: as it was, then with one triangle turned over.
    use format::solid::{SLOT, Solid, hash8, write_tables};
    let t = Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("solid shapes");
    let first = t.pages[0];
    let mut page = Box::new([0; SLOT]);
    t.unpack(0, &shard.solid_pages[..first.stored as usize], &mut page).expect("a page");
    let mut tris = format::coder::solid::triangles(&page[..]).expect("triangles");
    let packed = |tris: &format::coder::solid::Triangles| {
        let mut parts = ShardParts::of(&shard).expect("parts");
        let stored = format::coder::write::Written::solid(tris).unwrap().pack_solid(format::coder::Tables::ours()).unwrap();
        let (mut pages, less) = (t.pages.to_vec(), first.stored - stored.len() as u32);
        (pages[0].stored, pages[0].hash) = (stored.len() as u32, hash8(&stored));
        pages[1..].iter_mut().for_each(|p| p.offset -= less);
        parts.solid = write_tables(t.head.error, &pages, t.shapes, t.needs);
        parts.solid_pages.splice(..first.stored as usize, stored);
        same(&parts.write().expect("file"), &new)
    };
    packed(&tris).expect("the same triangles from another packer");
    let real = tris.tris.iter().position(|t| !format::coder::solid::empty(t)).expect("a triangle");
    tris.tris[real].swap(1, 2);
    let e = packed(&tris).expect_err("a triangle turned over");
    assert!(e.contains("solid page 0"), "{e}");
}

/// The same over 24 grounds, since how one falls into groups is chance. Without `light_jumps` 486 corners jump by more
/// than 8 of 255, and 353 did before thin things kept their width. With it 117 do.
#[test]
fn light_seldom_jumps_on_any_ground() {
    use ::cook::wspack::Light;
    let mut sum = [[0usize; 4]; 2];
    for turn in 0..24 {
        let mut b = PackBuilder::new("lanterns", [-60.0, -30.0, -60.0, 60.0, 90.0, 60.0]);
        // Another ground every time: how it falls into groups is chance.
        let (mut pos, tris, mut col) = ground(60);
        for (p, c) in pos.iter_mut().zip(&mut col) {
            let at = Vec3::new(p[0] + 700.0 * turn as f32, 0.0, p[2]);
            p[1] = (noise(at * 0.4) - 0.6).max(0.0) * 6.0;
            *c = paint(Vec3::new(at.x, p[1], at.z));
        }
        let mesh = b.mesh("land", &pos, &tris, &col);
        b.place(mesh, 0, Kind::Static, &[IDENTITY]);
        let (dx, dz) = ((turn % 4) as f32 * 25.0 - 37.5, (turn / 4 % 3) as f32 * 25.0 - 25.0);
        for i in 0..100 {
            let at = [(i % 10) as f32 * 10.0 - 45.0 + dx, 6.0, (i / 10) as f32 * 10.0 - 45.0 + dz];
            b.json.lights.push(Light { space: 0, pos: at, color: [30.0, 20.0, 8.0], range: 12.0, cone: None, pulse: None, mover: None, live: None });
        }
        let file = cook_pack(&b.finish(), &Options { rounded: true, ..Default::default() }).expect("cook").file;
        let made = ::cook::back::back(&::cook::renew::renew(&file).expect("new form").0).expect("pages");
        for (sum, f) in sum.iter_mut().zip([&file, &made]) {
            let meet = ::cook::back::ends_meet(f).expect("light");
            assert!(meet.lit[1] > 0, "no cluster has as many lamps as the renderer adds up, so nothing is tried");
            sum.iter_mut().zip(meet.over).for_each(|(s, n)| *s += n);
        }
    }
    println!("corners that jump by more than 4, 8, 16 and 32 of 255: as cooked {:?}, in the small form {:?}", sum[0], sum[1]);
    assert!(sum[1][0] <= 700 && sum[1][1] <= 180, "light jumps more than it did: {:?}", sum[1]);
}
