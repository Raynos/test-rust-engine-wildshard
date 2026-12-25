//! The wood of trees, seen from afar.

use ::cook::bvh::Bvh;
use ::cook::wspack::{Far, IDENTITY, Kind, Leaves, PackBuilder};
use ::cook::{Options, cook, levels};
use glam::Vec3;

/// A tube of six sides that gets half as wide towards its end, closed at both.
fn tube(from: Vec3, to: Vec3, wide: f32, rings: u32, out: &mut (Vec<[f32; 3]>, Vec<[u32; 3]>)) {
    let first = out.0.len() as u32;
    let way = (to - from).normalize();
    let side = way.any_orthonormal_vector();
    for r in 0..=rings {
        let t = r as f32 / rings as f32;
        for k in 0..6 {
            let a = k as f32 / 6.0 * std::f32::consts::TAU;
            let off = (side * a.cos() + way.cross(side) * a.sin()) * wide * 0.5 * (1.0 - 0.5 * t);
            out.0.push((from.lerp(to, t) + off).to_array());
        }
    }
    for (r, k) in (0..rings).flat_map(|r| (0..6).map(move |k| (r, k))) {
        let at = |r: u32, k: u32| first + r * 6 + k % 6;
        out.1.extend([[at(r, k), at(r, k + 1), at(r + 1, k)], [at(r + 1, k), at(r, k + 1), at(r + 1, k + 1)]]);
    }
    let end = first + rings * 6;
    for k in 1..5 {
        out.1.extend([[first, first + k + 1, first + k], [end, end + k, end + k + 1]]);
    }
}

/// Under a crown a tree's branches are drawn with less care from 250 m on, but never so little that the leaves hang free: none goes
/// while it is over 0.6 of a pixel wide. Pine Hollow's pines lost all of them at 205 m, where they were two pixels wide.
#[test]
fn a_tree_keeps_its_branches_while_they_can_be_seen() {
    for wide in [0.16f32, 0.24, 0.36] {
        let mut b = PackBuilder::new("trees", [-250.0, -1.0, -250.0, 250.0, 60.0, 250.0]);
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
        // A trunk of 16 m with 24 branches, and a crown of loose leaves at their ends.
        let mut wood = (vec![], vec![]);
        tube(Vec3::ZERO, Vec3::Y * 16.0, 0.8, 8, &mut wood);
        let branches: Vec<[Vec3; 2]> = (0..24)
            .map(|i| {
                let (a, y) = (i as f32 * 2.4, 4.0 + i as f32 * 0.45);
                let from = Vec3::Y * y;
                [from, from + Vec3::new(a.cos(), 0.25, a.sin()) * (5.0 - i as f32 * 0.13)]
            })
            .collect();
        branches.iter().for_each(|b| tube(b[0], b[1], wide, 4, &mut wood));
        let (mut pos, mut tris) = (vec![], vec![]);
        for i in 0..480u32 {
            let at = branches[i as usize % 24][1] + Vec3::new((i as f32).sin(), (i as f32 * 1.7).cos(), (i as f32 * 0.6).sin()) * 0.7;
            pos.extend([[-0.2, 0.0, 0.0], [0.0, 0.0, -0.2], [0.2, 0.0, 0.0], [0.0, 0.1, 0.2]].map(|p| (at + Vec3::from(p)).to_array()));
            tris.extend([[0, 1, 2], [0, 2, 3]].map(|t: [u32; 3]| t.map(|v| v + i * 4)));
        }
        let places: Vec<[f32; 12]> = (0..30).map(|i| [1.0, 0.0, 0.0, (i % 6) as f32 * 60.0 - 150.0, 0.0, 1.0, 0.0, 2.0, 0.0, 0.0, 1.0, (i / 6) as f32 * 60.0 - 120.0]).collect();
        let m = b.mesh("wood", &wood.0, &wood.1, &vec![[0.25, 0.15, 0.08, 1.0]; wood.0.len()]);
        let i = b.place(m, 0, Kind::Tree, &places);
        (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), Some(700.0));
        let m = b.mesh("leaves", &pos, &tris, &vec![[0.1, 0.4, 0.05, 1.0]; pos.len()]);
        b.json.meshes[m].leaves = Some(Leaves { each: 2, steps: vec![(480, 1.0), (240, 1.4), (120, 2.0)] });
        let i = b.place(m, 0, Kind::Tree, &places);
        (b.json.instances[i].far, b.json.instances[i].gone) = (Some(Far::None), Some(700.0));
        let file = cook(&b.finish(), &Options::default()).unwrap().file;
        let (steps, _, ends) = levels::read_ends(&file).unwrap();
        // The wood is the model with the trunk's foot.
        let model = steps.iter().find(|l| l.model != 0 && l.tris.iter().flatten().any(|p| p.y.abs() < 1e-2 && p.x.hypot(p.z) < 0.5)).unwrap().model;
        let steps: Vec<_> = steps.iter().filter(|l| l.model == model).collect();
        let mut starts: Vec<f32> = steps.iter().map(|l| l.from).filter(|f| *f > 0.0).collect();
        starts.sort_by(f32::total_cmp);
        starts.dedup_by(|a, b| *a - *b < 1.0);
        println!("{wide} m: steps from {starts:.0?}, ends {:?}", ends.get(&model));
        for far in starts.iter().map(|f| f + 1.0).filter(|f| *f < ends.get(&model).copied().unwrap_or(f32::MAX)) {
            let pixel = far / 1700.9;
            let drawn: Vec<[Vec3; 3]> = steps.iter().filter(|l| l.from <= far && far < l.to).flat_map(|l| l.tris.iter().copied()).collect();
            let tree = Bvh::new(&drawn);
            // At two thirds of its length a branch is two thirds as wide.
            let gone = branches.iter().filter(|b| tree.nearest(b[0].lerp(b[1], 0.66), 0.5 * wide + 2.0 * pixel).is_none()).count();
            println!("   {far:.0} m: {} triangles, {gone} branches gone, {:.2} pixels wide", drawn.len(), wide * 0.67 / pixel);
            assert!(gone == 0 || wide * 0.67 / pixel < 0.6, "{gone} of 24 branches gone at {far:.0} m, where they are {:.2} pixels wide", wide * 0.67 / pixel);
        }
    }
}
