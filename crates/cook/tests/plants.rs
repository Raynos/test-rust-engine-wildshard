//! The coarser steps of plants of a field.

use ::cook::wspack::{Field, IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook};
use format::{PAGE_SIZE, Page, Shard};

/// A bent stalk with a star of `petals` on it, as Nalati grows them: `wide` is from the middle to a petal's tip.
fn flower(b: &mut PackBuilder, petals: u32, wide: f32) -> usize {
    let (mut pos, mut col, mut tris) = (vec![], vec![], vec![]);
    for (k, w) in [(0u32, 0.0006f32), (1, 0.0055)] {
        let t = k as f32 / 2.0;
        for s in [-1.0, 1.0] {
            pos.push([0.15 * t * t, t, w * s]);
            col.push([0.25, 0.5, 0.15, 1.0]);
        }
    }
    pos.push([0.15, 1.0, 0.0]);
    col.push([0.3, 0.6, 0.2, 1.0]);
    tris.extend([[0, 1, 2], [2, 1, 3], [2, 3, 4]]);
    let mid = pos.len() as u32;
    pos.push([0.13, 0.97, 0.0]);
    col.push([2.4, 1.1, 0.1, 1.0]);
    for k in 0..petals * 2 {
        let (a, r) = (k as f32 / petals as f32 * std::f32::consts::PI, if k % 2 == 1 { wide * 0.55 } else { wide });
        pos.push([0.13 + a.cos() * r, 0.97 - r * 0.45, a.sin() * r]);
        col.push([2.8, 2.6, 2.5, 1.0]);
        tris.push([mid, mid + 1 + (k + 1) % (petals * 2), mid + 1 + k]);
    }
    b.mesh("flower", &pos, &tris, &col)
}

/// Triangles with a corner that isn't green, for each step of the only plant.
fn heads(petals: u32, wide: f32) -> Vec<usize> {
    let mut b = PackBuilder::new("plants", [-250.0, -1.0, -250.0, 250.0, 60.0, 250.0]);
    // Rolling land, or the zone would have nothing to make coarser.
    let n = 12u32;
    let (mut pos, mut tris) = (vec![], vec![]);
    for (x, z) in (0..=n).flat_map(|z| (0..=n).map(move |x| (x, z))) {
        let at = |v: u32| (v as f32 / n as f32 - 0.5) * 500.0;
        pos.push([at(x), ((x * 7 + z * 3) % 5) as f32 * 0.8, at(z)]);
        if x < n && z < n {
            let a = z * (n + 1) + x;
            tris.extend([[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]);
        }
    }
    let land = b.mesh("land", &pos, &tris, &vec![[0.3, 0.5, 0.2, 1.0]; pos.len()]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let mesh = flower(&mut b, petals, wide);
    let height = b.floats(&[[0.0f32]; 16]);
    let mut density = b.texels(&[[255; 4]; 4]);
    density.n = 16;
    b.json.fields.push(Field { name: "flowers".into(), meshes: vec![mesh], material: 0, space: 0, origin: [0.0; 2], step: 1.0, w: 4, h: 4, height, density, tint: None, tall: None, per_m2: 12.0, size: [0.25, 1.3], upright: 0.0, reach: 110.0, casts: None });
    let file = cook(&b.finish(), &Options::default()).unwrap().file;
    let s = Shard::parse(&file).unwrap();
    let (materials, spaces) = (s.materials.len() as u32, s.spaces.len() as u32);
    let fields = format::field::Fields::parse(s.fields, materials, spaces).unwrap();
    let pages = fields.unpack_pages(materials, spaces).unwrap();
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let head = |row: &format::field::ShapeRow| {
        let p = Page::parse(&bytes[row.page as usize * PAGE_SIZE..][..PAGE_SIZE]).unwrap();
        let of = p.clusters.iter().skip(row.first_cluster.into()).take(row.clusters.into());
        of.flat_map(|c| p.triangles[c.first_triangle as usize..][..c.triangle_count as usize].iter().map(move |t| (c, t)))
            .filter(|(c, t)| t[..3].iter().any(|&v| { let q = p.points[c.first_point as usize + v as usize].color(); q[1] <= q[0] }))
            .count()
    };
    fields.shapes.iter().map(head).collect()
}

/// Plants of a field change to a coarser step from 8 m on. There a star whose few triangles left make a flat plate is a pale
/// scrap in the grass, bigger than the flowers beside it, so a head has at least half of its triangles or it goes.
#[test]
fn a_flower_is_a_flower_or_gone() {
    // Nalati's daisies and its smallest flowers.
    for (petals, wide) in [(5, 0.072), (9, 0.092), (3, 0.076)] {
        let steps = heads(petals, wide);
        assert_eq!((steps.len(), steps[0]), (3, 2 * petals as usize), "{steps:?}");
        assert!(steps[1] == 0 || steps[1] >= petals as usize, "{petals} petals: a plate of {} triangles, {steps:?}", steps[1]);
    }
}
