//! The coarser steps of plants of a field.

use ::cook::wspack::{Alpha, Field, IDENTITY, Kind, PackBuilder, Side};
use ::cook::{Options, cook};
use ::cook::heads;
use ::cook::mesh::{Grid, Vert};
use ::cook::outline::{self, Share};
use format::zone::half;
use format::{NearPoint, PAGE_SIZE, Page, Shard};
use glam::{DVec3, Vec3};

/// Bent stalks, each with a star of `petals` on it, as Nalati grows them: `wide` is from the middle to a petal's tip.
/// `grown`: its petals begin at the stalk's own tip, as in the Village.
fn flower(b: &mut PackBuilder, heads: u32, petals: u32, wide: f32, grown: bool) -> usize {
    let (mut pos, mut col, mut tris) = (vec![], vec![], vec![]);
    for h in 0..heads {
        let (from, aside) = (pos.len() as u32, h as f32 * 0.3);
        for (k, w) in [(0u32, 0.0006f32), (1, 0.0055)] {
            let t = k as f32 / 2.0;
            for s in [-1.0, 1.0] {
                pos.push([0.15 * t * t, t, aside + w * s]);
                col.push([0.25, 0.5, 0.15, 1.0]);
            }
        }
        pos.push([0.15, 1.0, aside]);
        col.push([0.3, 0.6, 0.2, 1.0]);
        tris.extend([[0, 1, 2], [2, 1, 3], [2, 3, 4]].map(|t| t.map(|v| from + v)));
        let mid = pos.len() as u32;
        let [x, y] = if grown { [0.15, 1.0] } else { [0.13, 0.97] };
        pos.push([x, y, aside]);
        col.push([2.4, 1.1, 0.1, 1.0]);
        for k in 0..petals * 2 {
            let (a, r) = (k as f32 / petals as f32 * std::f32::consts::PI, if k % 2 == 1 { wide * 0.55 } else { wide });
            pos.push([x + a.cos() * r, y - r * 0.45, aside + a.sin() * r]);
            col.push([2.8, 2.6, 2.5, 1.0]);
            tris.push([mid, mid + 1 + (k + 1) % (petals * 2), mid + 1 + k]);
        }
    }
    b.mesh("flower", &pos, &tris, &col)
}

/// A clump of blades that lean outwards, as Nalati and the Village grow them.
fn clump(b: &mut PackBuilder, blades: u32) -> usize {
    clump_of(b, blades, false)
}

/// `both`: each triangle is stored once for each side.
fn clump_of(b: &mut PackBuilder, blades: u32, both: bool) -> usize {
    let (mut pos, mut col, mut tris) = (vec![], vec![], vec![]);
    for i in 0..blades {
        let a = i as f32 * 2.4;
        let (x, z, tall) = (a.cos(), a.sin(), 0.8 + 0.05 * i as f32);
        let from = pos.len() as u32;
        for k in 0..3u32 {
            let t = k as f32 / 3.0;
            for s in [-1.0, 1.0] {
                let (w, out) = (0.02 * (1.0 - t * 0.5) * s, 0.05 + 0.4 * t * t);
                pos.push([x * out - z * w, tall * t, z * out + x * w]);
                col.push([0.3 + t * 0.2, 0.5 + t * 0.2, 0.15, 1.0]);
            }
        }
        pos.push([x * 0.45, tall, z * 0.45]);
        col.push([0.5, 0.7, 0.15, 1.0]);
        for k in [0, 2] {
            tris.extend([[from + k, from + k + 1, from + k + 2], [from + k + 1, from + k + 3, from + k + 2]]);
        }
        tris.push([from + 4, from + 5, from + 6]);
    }
    if both {
        tris.extend(tris.clone().iter().map(|t| [t[0], t[2], t[1]]));
    }
    b.mesh("clump", &pos, &tris, &col)
}

/// What a field's file says of its only plant.
struct Told {
    /// Triangles with a corner that isn't green and those that are green, for each step.
    seen: Vec<[usize; 2]>,
    errors: Vec<f32>,
    clusters: Vec<u32>,
    /// How much of the first step's outline each one keeps, and its material: `format::BAKED` for the painted look.
    share: Vec<Share>,
    materials: Vec<u16>,
    warnings: Vec<String>,
    /// Changes with any byte of the steps.
    sum: u64,
}

fn steps(plant: impl Fn(&mut PackBuilder) -> usize) -> Told {
    steps_of(plant, |_| 0)
}

/// The same with a material of its own.
fn steps_of(plant: impl Fn(&mut PackBuilder) -> usize, look: impl Fn(&mut PackBuilder) -> usize) -> Told {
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
    let (mesh, material) = (plant(&mut b), look(&mut b));
    let height = b.floats(&[[0.0f32]; 16]);
    let mut density = b.texels(&[[255; 4]; 4]);
    density.n = 16;
    b.json.fields.push(Field { name: "flowers".into(), meshes: vec![mesh], material, space: 0, origin: [0.0; 2], step: 1.0, w: 4, h: 4, height, density, tint: None, tall: None, per_m2: 12.0, size: [0.25, 1.3], upright: 0.0, reach: 110.0, whole: None, casts: None });
    let made = cook(&b.finish(), &Options::default()).unwrap();
    let file = made.file;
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
            .fold([0; 2], |mut n, (c, t)| {
                let green = t[..3].iter().all(|&v| { let q = p.points[c.first_point as usize + v as usize].color(); q[1] > q[0] });
                n[green as usize] += 1;
                n
            })
    };
    let shape = |row: &format::field::ShapeRow| -> (Vec<outline::Triangle>, Vec<u16>, bool) {
        let p = Page::parse(&bytes[row.page as usize * PAGE_SIZE..][..PAGE_SIZE]).unwrap();
        let of = || p.clusters.iter().skip(row.first_cluster.into()).take(row.clusters.into());
        let at = |c: &format::Cluster, v: u8| {
            let (q, step) = (p.points[c.first_point as usize + v as usize].pos(), 2f64.powi(-(c.grid_log2 as i32)));
            Vec3::from(c.origin).as_dvec3() + DVec3::from(q.map(f64::from)) * step
        };
        let tris = of().flat_map(|c| p.triangles[c.first_triangle as usize..][..c.triangle_count as usize].iter().map(move |t| [t[0], t[1], t[2]].map(|v| at(c, v))));
        (tris.collect(), of().map(|c| c.material).collect(), of().any(|c| c.flags & format::types::cluster_flags::DOUBLE_SIDED != 0))
    };
    let shapes: Vec<_> = fields.shapes.iter().map(shape).collect();
    let mut sum = 0xcbf2_9ce4_8422_2325u64;
    for b in bytemuck::cast_slice::<_, u8>(fields.shapes).iter().chain(&pages) {
        sum = (sum ^ *b as u64).wrapping_mul(0x100_0000_01b3);
    }
    Told {
        seen: fields.shapes.iter().map(head).collect(),
        errors: fields.shapes.iter().map(|s| s.error).collect(),
        clusters: fields.shapes.iter().map(|s| s.clusters.into()).collect(),
        share: shapes.iter().map(|s| outline::share(&shapes[0].0, &s.0, s.2)).collect(),
        materials: shapes.iter().flat_map(|s| s.1.first().copied()).collect(),
        warnings: made.report.text.lines().map(String::from).collect(),
        sum,
    }
}

/// Plants of a field change to a coarser step some metres off. No step is a stalk without a head, and no head hangs in the
/// air as long as somebody could see its stalk: Nalati's far meadows were bare for that, and the Village had no poppies or daisies.
#[test]
fn a_flower_is_a_flower_at_every_step() {
    // Nalati's daisies and its smallest flowers.
    for (petals, wide) in [(5, 0.072), (9, 0.092), (4, 0.112), (3, 0.076)] {
        for grown in [false, true] {
            let steps = steps(|b| flower(b, 1, petals, wide, grown)).seen;
            let what = format!("{petals} petals, grown on the stalk {grown}: {steps:?}");
            assert_eq!((steps.len(), steps[0]), (3, [2 * petals as usize, 3]), "{what}");
            assert_eq!([steps[1][0], steps[2][0]], [4, 2], "{what}");
            assert!((1..=3).contains(&steps[2][1]) && (steps[2][1]..=3).contains(&steps[1][1]), "{what}");
        }
    }
}

/// Of a plant with several flowers none goes missing, and each is cheaper: 34 of them stand in a square metre of the Village.
#[test]
fn three_flowers_are_three_at_every_step() {
    let t = steps(|b| flower(b, 3, 5, 0.072, true));
    let seen: Vec<_> = t.seen.iter().map(|s| s[0]).collect();
    assert_eq!(seen, [30, 6, 3], "{:?}", t.seen);
    // From there on nobody could see a stalk.
    assert_eq!(t.seen[2][1], 0, "{:?}", t.seen);
    // The change to single triangles comes later than the first.
    assert!(t.errors[2] > 1.5 * t.errors[1], "{:?}", t.errors);
}

/// Its colour and its surface from far away are those it had.
#[test]
fn a_far_head_shows_as_much_as_the_whole_one() {
    let grid = Grid::fit(Vec3::splat(-1.0), Vec3::splat(2.0));
    let point = |at: [f32; 3], color: [u8; 4]| Vert { pos: grid.encode(Vec3::from(at).as_dvec3()), uv: [0; 2], color, normal: [0; 2], light: [0; 2], near: (color[2] < 100) as u32, surface: 0 };
    // What a zone's own shader reads: two parts of the petals' colour and one of the middle's.
    let read = |c: [f32; 4]| NearPoint { color: c.map(half::encode), extra: [0; 4] };
    let mut near = vec![read([0.2, 0.1, 0.6, 1.0]), read([0.8, 0.4, 0.0, 1.0])];
    // Flat and hanging petals, from above and from the side.
    for (petals, droop) in [(5u32, 0.0f32), (5, 0.45), (9, 0.45), (4, 1.0)] {
        for lies in [false, true] {
            let turn = |[x, y, z]: [f32; 3]| if lies { [y, x, z] } else { [x, y, z] };
            let tip = |k: u32| {
                let (a, r) = (k as f32 / petals as f32 * std::f32::consts::PI, if k % 2 == 1 { 0.04 } else { 0.072 });
                point(turn([a.cos() * r, 1.0 - r * droop, a.sin() * r]), [250, 240, 230, 9])
            };
            let whole: Vec<_> = (0..petals * 2).map(|k| [point(turn([0.0, 1.0, 0.0]), [255, 180, 20, 9]), tip(k + 1), tip(k)]).collect();
            let paint = heads::Paint::of(grid, &whole, &mut near);
            for few in [4, 2, 1] {
                let far = heads::simple(grid, &whole, few, paint);
                let area = |list: &[[Vert; 3]]| list.iter().map(|t| { let [a, b, c] = t.map(|v| grid.decode(v.pos)); (b - a).cross(c - a) / 2.0 }).fold((0.0, DVec3::ZERO), |s, n| (s.0 + n.length(), s.1 + n));
                let ((was, faced), (is, faces)) = (area(&whole), area(&far));
                let what = format!("{petals} petals, droop {droop}, lies {lies}, few {few}: {was:.5} m2, then {is:.5}");
                assert_eq!(far.len(), few, "{what}");
                assert!((0.8..1.05).contains(&(is / was)), "{what}");
                // It faces the same way.
                assert!(faces.normalize().dot(faced.normalize()) > 0.95, "{what}");
                assert!(far.iter().flatten().all(|v| v.color == [252, 222, 188, 9]), "{what}: {:?}", far[0][0].color);
                let from_near = near[far[0][0].near as usize].color.map(half::decode);
                assert!(from_near.iter().zip([0.4, 0.2, 0.4, 1.0]).all(|(a, b)| (a - b).abs() < 0.001), "{what}: {from_near:?}");
            }
        }
    }
}

/// Grass holds nothing up. Its steps are what they were before heads had a rule of their own.
#[test]
fn grass_is_what_it_was() {
    let told = [5, 9, 16].map(|n| steps(|b| clump(b, n)).sum);
    assert_eq!(told, GRASS, "{told:#x?}");
}
const GRASS: [u64; 3] = [0xc17e_9e3c_eccc_72ba, 0x73bf_1ecd_f5d7_b29a, 0x5629_39f2_c188_0461];

/// Every edge of such grass has two triangles, and still it is no closed body.
#[test]
fn grass_stored_for_both_sides_is_what_it_was() {
    let told = [5, 9, 16].map(|n| steps(|b| clump_of(b, n, true)).sum);
    assert_eq!(told, DOUBLED, "{told:#x?}");
}
const DOUBLED: [u64; 3] = [0x216c_632c_6a9a_48ff, 0xaa16_a30e_194b_4542, 0x084d_6642_1589_e66f];

/// `grow` takes the last step whose error is small enough for its distance. So exactly one is drawn at any distance, if no step
/// has a smaller error than the one before; and where two steps are the same plant their errors are too, or it would change
/// for nothing.
#[test]
fn of_a_flowers_steps_one_is_drawn_at_every_distance() {
    for (heads, petals, wide) in [(1, 2, 0.072), (1, 3, 0.076), (1, 5, 0.072), (1, 9, 0.092), (2, 5, 0.072), (3, 9, 0.092)] {
        let t = steps(|b| flower(b, heads, petals, wide, false));
        let what = format!("{heads} heads of {petals} petals: {:?} {:?} {:?}", t.seen, t.errors, t.clusters);
        assert_eq!(t.errors[0], 0.0, "{what}");
        assert!(t.errors.windows(2).all(|e| e[0] <= e[1]), "{what}");
        assert!(t.clusters[1..].iter().all(|&n| n == 1), "{what}");
        for k in 1..3 {
            assert!(t.seen[k] != t.seen[k - 1] || t.errors[k] == t.errors[k - 1], "{what}");
        }
    }
}

/// A sprig as the second newcomer grew it: a closed cone, eight triangles round it and eight below. `split`: its sides
/// share no points, as three.js makes it with hard edges.
fn cone(b: &mut PackBuilder, split: bool) -> usize {
    let round = |k: u32| (k % 8) as f32 / 8.0 * std::f32::consts::TAU;
    let foot = |k: u32| [round(k).cos() * 0.08, 0.0, round(k).sin() * 0.08];
    let (mut pos, mut tris) = (vec![], vec![]);
    if split {
        for k in 0..8 {
            let from = pos.len() as u32;
            pos.extend([foot(k), foot(k + 1), [0.0, 1.0, 0.0], [0.0; 3]]);
            tris.extend([[from, from + 2, from + 1], [from, from + 1, from + 3]]);
        }
    } else {
        pos.extend((0..8).map(foot));
        pos.extend([[0.0, 1.0, 0.0], [0.0; 3]]);
        tris.extend((0..8).flat_map(|k| [[k, 8, (k + 1) % 8], [k, (k + 1) % 8, 9]]));
    }
    b.mesh("cone", &pos, &tris, &vec![[0.45, 0.25, 0.5, 1.0]; pos.len()])
}

/// Such a sprig was gone from 10 m on: its last step was folded flat. It may get coarser, but never leave a hole.
#[test]
fn a_closed_sprig_stands_at_every_step() {
    for split in [false, true] {
        let t = steps(|b| cone(b, split));
        let what = format!("split {split}: {:?} {:?} {:?}", t.seen, t.errors, t.share);
        assert!(t.share.iter().all(|s| s.sides >= 0.5 && s.above >= 0.5), "{what}");
        assert!(t.errors.windows(2).all(|e| e[0] <= e[1]), "{what}");
        assert!(!t.warnings.iter().any(|w| w.contains("outline")), "{:?}", t.warnings);
    }
}

/// Loose blades lose most of their outline at the last step. Their author reads it once, with the plant's name.
#[test]
fn whoever_grows_what_thins_away_reads_it_once() {
    let t = steps(|b| clump(b, 16));
    let told: Vec<_> = t.warnings.iter().filter(|w| w.contains("outline")).collect();
    assert!(told.len() == 1 && told[0].contains("'clump' of field 'flowers'"), "{:?}", t.warnings);
}

/// Three crossed cards with a picture that has holes, as grass and ferns are in Pine Hollow.
fn crossed(b: &mut PackBuilder) -> usize {
    let (mut pos, mut uv, mut tris) = (vec![], vec![], vec![]);
    for c in 0..3u32 {
        let (sin, cos) = (c as f32 / 3.0 * std::f32::consts::PI).sin_cos();
        for (side, up) in [(-1.0f32, 0.0f32), (1.0, 0.0), (1.0, 1.0), (-1.0, 1.0)] {
            pos.push([side * 0.55 * cos, up * 0.6, side * 0.55 * sin]);
            uv.push([side * 0.5 + 0.5, up]);
        }
        tris.extend([[0, 1, 2], [0, 2, 3]].map(|t: [u32; 3]| t.map(|v| c * 4 + v)));
    }
    let mesh = b.mesh("tuft", &pos, &tris, &vec![[0.3, 0.5, 0.2, 1.0]; pos.len()]);
    b.json.meshes[mesh].uv = Some(b.floats(&uv));
    mesh
}

/// The steps of a plant whose surface shows a cut-out picture from both sides.
fn cut_out(mesh: impl Fn(&mut PackBuilder) -> usize) -> Told {
    steps_of(mesh, |b| {
        let blade = [[90, 120, 60, 255], [90, 120, 60, 0]];
        let picture = b.texture("blades", 4, 4, &std::array::from_fn::<_, 16, _>(|i| blade[i % 2]));
        let mut m = b.json.materials[0].clone();
        (m.name, m.side, m.alpha, m.cutoff) = ("blades".into(), Side::Double, Alpha::Mask, Some(0.35));
        m.standard.as_mut().unwrap().map = Some(picture);
        b.json.materials.push(m);
        1
    })
}

/// Pine Hollow's river bank was strewn with black shards: the last step was half a card, without its picture and its shader.
#[test]
fn cards_stay_whole_cards_in_their_own_look() {
    let t = cut_out(crossed);
    let what = format!("{:?} {:?} {:?} {:?}", t.seen, t.errors, t.share, t.materials);
    assert!(t.materials.iter().all(|&m| m == t.materials[0] && m != format::BAKED), "{what}");
    // Two, as one alone is gone when seen from its edge.
    assert_eq!(t.seen[2], [0, 4], "{what}");
    assert!(t.share.iter().all(|s| s.least >= 0.5 && s.above >= 0.5), "{what}");
    assert!(t.errors[0] < t.errors[2] && t.errors.windows(2).all(|e| e[0] <= e[1]), "{what}");
}

/// Cards of `size` as a ring stands them up, each at its own place.
fn ring(b: &mut PackBuilder, cards: u32, rows: u32, size: f32) -> usize {
    let (mut pos, mut col, mut uv, mut tris) = (vec![], vec![], vec![], vec![]);
    for c in 0..cards {
        let a = c as f32 / cards as f32 * std::f32::consts::TAU;
        let at = pos.len() as u32;
        for k in 0..=rows {
            for side in [-0.5, 0.5] {
                let up = k as f32 / rows as f32;
                // Leans outwards and bends, or the coarser step would have as few triangles.
                let out = 0.4 + 0.3 * size * up * up;
                pos.push([a.cos() * out - a.sin() * side * size, size * up, a.sin() * out + a.cos() * side * size]);
                uv.push([side + 0.5, up]);
                col.push([0.3, 0.6, 0.2, 1.0]);
            }
        }
        tris.extend((0..rows).flat_map(|k| [[0, 1, 3], [0, 3, 2]].map(|t| t.map(|i| at + 2 * k + i))));
    }
    let mesh = b.mesh("ring", &pos, &tris, &col);
    b.json.meshes[mesh].uv = Some(b.floats(&uv));
    mesh
}

/// Where the cards are no fewer than the step before, that one stays, and nothing painted comes back.
#[test]
fn cards_that_cannot_be_fewer_stay_as_they_are() {
    for (cards, rows) in [(3, 1), (2, 1), (4, 1), (3, 2)] {
        let t = cut_out(|b| ring(b, cards, rows, 0.3));
        let what = format!("{cards} cards of {rows}: {:?} {:?} {:?}", t.seen, t.errors, t.materials);
        assert!(t.materials.iter().all(|&m| m != format::BAKED), "{what}");
        assert!(t.seen[2][1] > 0 && t.seen[2][1] <= t.seen[1][1] && t.errors.windows(2).all(|e| e[0] <= e[1]), "{what}");
    }
}

/// Twenty small cards could need fifteen to keep half of the outline. Four are the most.
#[test]
fn a_plant_of_many_cards_keeps_four() {
    let t = cut_out(|b| ring(b, 20, 1, 0.1));
    let what = format!("{:?} {:?} {:?} {:?}", t.seen, t.errors, t.share, t.materials);
    assert!(t.materials.iter().all(|&m| m != format::BAKED), "{what}");
    assert_eq!(t.seen[2], [0, 8], "{what}");
    assert!(t.share[2].sides < 0.5 && t.warnings.iter().any(|w| w.contains("outline")), "{what}");
}
