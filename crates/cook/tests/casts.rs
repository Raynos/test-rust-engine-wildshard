//! What throws no shadow in its room: the sun shines through it in the cook's light, and the page can tell at every distance.

use ::cook::wspack::{Field, IDENTITY, Kind, Leaves, Pack, PackBuilder};
use ::cook::{Options, cook};
use format::types::cluster_flags::{LOOSE, NO_SHADOW};
use format::{PAGE_SIZE, Page, Shard, page_kind};
use glam::Vec3;

const LAND: [f32; 4] = [0.1, 0.1, 0.6, 1.0];
const THROWS: [f32; 4] = [0.1, 0.6, 0.1, 1.0];
const NONE: [f32; 4] = [0.6, 0.1, 0.1, 1.0];

/// Loose leaves in a ball.
fn crown(b: &mut PackBuilder, name: &str, color: [f32; 4]) -> usize {
    let (mut pos, mut tris) = (vec![], vec![]);
    for i in 0..600u32 {
        let (y, a) = (1.0 - (i as f32 + 0.5) / 300.0, i as f32 * 2.4);
        let r = (1.0 - y * y).sqrt();
        let mid = Vec3::new(a.cos() * r, y, a.sin() * r) * (1.2 + (i % 7) as f32 * 0.1) + Vec3::Y * 4.0;
        let (side, up) = Vec3::new(r * a.sin(), y, 0.3).normalize().any_orthonormal_pair();
        let at = pos.len() as u32;
        pos.extend([-side - up, side - up, side + up, up - side].map(|c| (mid + c * 0.09).to_array()));
        tris.extend([[at, at + 1, at + 2], [at, at + 2, at + 3]]);
    }
    let mesh = b.mesh(name, &pos, &tris, &vec![color; pos.len()]);
    b.json.meshes[mesh].leaves = Some(Leaves { each: 2, steps: vec![(600, 1.0), (300, 1.4), (150, 2.0)] });
    mesh
}

/// A lump of many triangles.
fn rock(b: &mut PackBuilder, name: &str, color: [f32; 4]) -> usize {
    let (w, h) = (24u32, 12u32);
    let at = |i: u32| {
        let (a, t) = ((i % w) as f32 / w as f32 * std::f32::consts::TAU, (i / w) as f32 / (h - 1) as f32 * 3.0 + 0.07);
        let r = 1.5 + (i * 7 % 5) as f32 * 0.05;
        [a.cos() * t.sin() * r, t.cos() * r + 1.0, a.sin() * t.sin() * r]
    };
    let pos: Vec<_> = (0..w * h).map(at).collect();
    let cells = (0..w * (h - 1)).map(|i| [i, i / w * w + (i + 1) % w, i + w, i / w * w + (i + 1) % w + w]);
    let tris: Vec<_> = cells.flat_map(|[a, b, c, d]| [[a, b, c], [b, d, c]]).collect();
    b.mesh(name, &pos, &tris, &vec![color; pos.len()])
}

/// Land, and on it copies and single things of both kinds, each kind with its own colour.
fn pack(casts: Option<bool>) -> Vec<u8> {
    let mut b = PackBuilder::new("casts", [-250.0, -5.0, -250.0, 250.0, 60.0, 250.0]);
    let n = 40u32;
    let at = |v: u32| (v as f32 / n as f32 - 0.5) * 500.0;
    let pos: Vec<_> = (0..(n + 1) * (n + 1)).map(|i| [at(i % (n + 1)), (i * 7 % 5) as f32 * 0.4 - 2.0, at(i / (n + 1))]).collect();
    let tris: Vec<_> = (0..n * n).map(|i| i / n * (n + 1) + i % n).flat_map(|a| [[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]).collect();
    let land = b.mesh("land", &pos, &tris, &vec![LAND; pos.len()]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    for (k, color) in [THROWS, NONE].into_iter().enumerate() {
        let to = |i: usize, z: f32| {
            let mut m = IDENTITY;
            (m[3], m[7], m[11]) = (i as f32 * 23.0 - 220.0, 0.0, z + k as f32 * 9.0);
            m
        };
        let (leaves, stone) = (crown(&mut b, "crown", color), rock(&mut b, "stone", color));
        let many = |z: f32| (0..20).map(|i| to(i, z)).collect::<Vec<_>>();
        let made = [b.place(leaves, 0, Kind::Tree, &many(-60.0)), b.place(stone, 0, Kind::Rock, &many(0.0)), b.place(stone, 0, Kind::Static, &[to(9, 60.0)])];
        for i in made.into_iter().filter(|_| k == 1) {
            b.json.instances[i].casts = casts;
        }
        let height = b.floats(&[[0.0f32]; 16]);
        let mut density = b.texels(&[[255; 4]; 4]);
        density.n = 16;
        b.json.fields.push(Field {
            name: format!("field {k}"), meshes: vec![stone], material: 0, space: 0, origin: [k as f32 * 30.0, 100.0], step: 1.0, w: 4, h: 4,
            height, density, tint: None, tall: None, per_m2: 1.0, size: [0.2, 0.4], upright: 1.0, reach: 90.0, whole: None, casts: casts.filter(|_| k == 1),
        });
    }
    b.finish()
}

/// Of a page's clusters: whether each says it throws none, whether it wears the colour of such things, whether it is loose.
fn told(page: &[u8]) -> Vec<(bool, bool, bool)> {
    let p = Page::parse(page).expect("a page");
    p.clusters
        .iter()
        .map(|c| {
            let points = &p.points[c.first_point as usize..][..c.point_count as usize];
            let red = points.iter().filter(|q| q.color()[0] > q.color()[1].max(q.color()[2])).count();
            // Without the mark both kinds may be one far away.
            let none = c.flags & NO_SHADOW != 0;
            assert!(!none || red == points.len(), "marked, and only {red} of {} points are of such a thing", points.len());
            (none, red == points.len(), c.flags & LOOSE != 0)
        })
        .collect()
}

fn aligned(b: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; b.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..b.len()].copy_from_slice(b);
    words
}

fn check(file: &[u8], marked: bool, what: &str) {
    let words = aligned(file);
    let s = Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..file.len()]).expect("a file");
    let mut seen = [0; 4];
    let pages = aligned(&s.decode_all_pages().expect("pages"));
    let pages: &[u8] = bytemuck::cast_slice(&pages);
    for (i, _) in s.tables.pages.iter().enumerate().filter(|(_, p)| p.kind == page_kind::GEOMETRY) {
        for (none, red, loose) in told(&pages[i * PAGE_SIZE..][..PAGE_SIZE]) {
            assert_eq!(none, red && marked, "{what}: page {i}, a cluster of a thing that throws {}", if red { "none" } else { "one" });
            seen[red as usize * 2 + loose as usize] += 1;
        }
    }
    assert!(seen.iter().all(|n| *n > 3), "{what}: too few of a kind to test, {seen:?}");
    let (materials, spaces) = (s.materials.len() as u32, s.spaces.len() as u32);
    let pages = format::field::Fields::parse(s.fields, materials, spaces).unwrap().unpack_pages(materials, spaces).unwrap();
    // Each page of theirs has its near page behind it.
    let plants: Vec<_> = bytemuck::cast_slice::<u128, u8>(&aligned(&pages)).as_chunks::<PAGE_SIZE>().0.iter().step_by(2).flat_map(|p| told(p)).collect();
    assert!(plants.iter().any(|p| p.1) && plants.iter().any(|p| !p.1), "plants of both kinds");
    assert!(plants.iter().all(|p| p.0 == (p.1 && marked)), "{what}: a field's plants");
}

#[test]
fn what_throws_none_says_so_at_every_distance() {
    let file = cook(&pack(Some(false)), &Options::default()).expect("cooks").file;
    check(&file, true, "the large file");
    let small = ::cook::renew::renew(&file).expect("the new form").0;
    check(&::cook::back::back(&small).expect("pages"), true, "what a page makes of the small one");
    let plain = cook(&pack(None), &Options::default()).expect("cooks").file;
    check(&plain, false, "without the mark");
    assert!(plain == cook(&pack(Some(true)), &Options::default()).expect("cooks").file, "saying that it throws one is as saying nothing");
}

#[test]
fn the_sun_shines_through_it_and_the_sky_does_not() {
    use ::cook::scene::{sets, shade, sources};
    let light = |casts: Option<bool>| {
        let mut b = PackBuilder::new("roof", [-50.0, 0.0, -50.0, 50.0, 40.0, 50.0]);
        let square = |y: f32| [[-50.0, y, -50.0], [50.0, y, -50.0], [50.0, y, 50.0], [-50.0, y, 50.0]];
        for (name, y) in [("floor", 0.0), ("roof", 5.0)] {
            let m = b.mesh(name, &square(y), &[[0, 2, 1], [0, 3, 2]], &[]);
            let i = b.place(m, 0, Kind::Static, &[IDENTITY]);
            b.json.instances[i].casts = casts.filter(|_| name == "roof");
        }
        let bytes = b.finish();
        let pack = Pack::read(&bytes).expect("pack");
        let (src, all) = (sources(&pack).expect("meshes"), sets(&pack).expect("sets"));
        let sun = pack.json.spaces[0].sun.as_ref().map(|s| Vec3::from(s.dir));
        shade(&pack, &src, &all).at(0, &[Vec3::ZERO], Vec3::Y, sun)
    };
    let (under, through) = (light(None), light(Some(false)));
    assert_eq!(under[0], 0.0, "a roof that throws a shadow");
    assert_eq!(through[0], 1.0, "a roof that throws none");
    assert_eq!(under[1], through[1], "the sky's light is the same");
}
