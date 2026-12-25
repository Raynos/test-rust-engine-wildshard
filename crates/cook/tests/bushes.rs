//! Bushes that are nothing but loose cards, seen from afar.

use ::cook::wspack::{Alpha, IDENTITY, Kind, PackBuilder, Side};
use ::cook::{Options, cook, levels};
use glam::Vec3;

/// No card can get simpler, so Nalati's shrubs kept every triangle up to 600 m, and in release 39 they were gone at 265 m, where
/// they were twenty pixels tall. Now a bush keeps most of what one sees of it, with half as many cards at every step.
#[test]
fn a_bush_of_cards_gets_simpler_and_stays() {
    let mut b = PackBuilder::new("bushes", [-250.0, -1.0, -250.0, 250.0, 60.0, 250.0]);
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
    let mut bark = b.json.materials[0].clone();
    (bark.name, bark.side, bark.alpha, bark.cutoff) = ("bush".into(), Side::Double, Alpha::Mask, Some(0.5));
    b.json.materials.push(bark);
    // 320 cards of 33 cm all over a dome 2 m wide.
    let (mut pos, mut uv, mut tris) = (vec![], vec![], vec![]);
    for i in 0..320u32 {
        let (a, t) = (i as f32 * 2.4, (i as f32 + 0.5) / 320.0);
        let out = Vec3::new(a.cos() * (1.0 - t * t).sqrt(), t, a.sin() * (1.0 - t * t).sqrt());
        let side = out.any_orthonormal_vector() * 0.165;
        let up = out.cross(side);
        pos.extend([-side - up, side - up, side + up, up - side].map(|p| (out + p + Vec3::Y * 0.2).to_array()));
        uv.extend([[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]]);
        tris.extend([[0, 1, 2], [0, 2, 3]].map(|t: [u32; 3]| t.map(|v| v + i * 4)));
    }
    let m = b.mesh("bush", &pos, &tris, &vec![[0.1, 0.4, 0.05, 1.0]; pos.len()]);
    b.json.meshes[m].uv = Some(b.floats(&uv));
    let places: Vec<[f32; 12]> = (0..120).map(|i| [1.0, 0.0, 0.0, (i % 12) as f32 * 30.0 - 165.0, 0.0, 1.0, 0.0, 2.0, 0.0, 0.0, 1.0, (i / 12) as f32 * 30.0 - 135.0]).collect();
    b.place(m, 1, Kind::Static, &places);
    let file = cook(&b.finish(), &Options::default()).unwrap().file;
    let (steps, _) = levels::read(&file).unwrap();
    let steps: Vec<_> = steps.iter().filter(|l| l.model != 0).collect();
    let seen = |far: f32| {
        let tris: Vec<[Vec3; 3]> = steps.iter().filter(|l| l.from <= far && far < l.to).flat_map(|l| l.tris.iter().copied()).collect();
        (tris.len(), tris.iter().map(|t| (t[1] - t[0]).cross(t[2] - t[0]).length() / 2.0).sum::<f32>())
    };
    let whole = seen(0.0);
    for (far, most) in [(100.0, 0.6), (310.0, 0.32)] {
        let (n, area) = seen(far);
        println!("{far} m: {n} of {} triangles, {area:.1} of {:.1} m2", whole.0, whole.1);
        assert!(n as f32 <= most * whole.0 as f32, "{n} of {} triangles at {far} m", whole.0);
        assert!(area > 0.7 * whole.1, "{area} of {} m2 at {far} m", whole.1);
    }
}
