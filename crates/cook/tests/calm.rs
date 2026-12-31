//! `calm=`: a shape that is named keeps its long edges where its look changes along them. Nothing else changes, no slit
//! opens where it meets something else, and without the option a cook writes the same bytes.

use ::cook::wspack::{IDENTITY, Kind, Material, PackBuilder, ShaderModule, Side, SurfaceUse};
use ::cook::{Calm, Options, cook, levels};

/// A lawn of 6 m squares, and from its edge at z = 0 a wall of such squares down to 96 m below it. Both are striped, so
/// every edge of theirs is worth a cut.
fn zone(calm: Vec<Calm>) -> Vec<u8> {
    let mut b = PackBuilder::new("calm", [-48.0, -100.0, 0.0, 48.0, 20.0, 96.0]);
    let base = b.json.materials[0].clone();
    let wgsl = "fn surface_stripes(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { let s = 0.5 + 0.5 * sin((p.pos.x + p.pos.y * 1.3 + p.pos.z * 1.7) * 2.1); return Surface(vec3f(s * s), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }";
    b.json.shaders.push(ShaderModule { name: "stripes".into(), wgsl: wgsl.into(), hash: "stripes".into(), nodes: 10, textures: 0, max_offset: 0.0, uses_extra: vec![], kinds: None, animated: false });
    b.json.materials.push(Material { name: "stripes".into(), standard: None, surface: Some(SurfaceUse { shader: 0, params: vec![], textures: vec![] }), side: Side::Double, ..base });
    for (name, down) in [("lawn", false), ("wall, south", true)] {
        let points: Vec<[f32; 3]> = (0..17 * 17).map(|i| [(i % 17) as f32 * 6.0 - 48.0, (i / 17) as f32 * 6.0]).map(|[x, d]| if down { [x, -d, 0.0] } else { [x, 0.0, d] }).collect();
        let faces: Vec<[u32; 3]> = (0..16 * 17).filter(|i| i % 17 < 16).flat_map(|i| [[i, i + 17, i + 18], [i, i + 18, i + 1]]).collect();
        let mesh = b.mesh(name, &points, &faces, &[]);
        b.place(mesh, 1, Kind::Static, &[IDENTITY]);
    }
    cook(&b.finish(), &Options { calm, ..Default::default() }).unwrap().file
}

fn calm(said: &str) -> Vec<Calm> {
    vec![Calm::read(said).unwrap()]
}

/// The triangles of the finest step, as they are drawn right before the eye.
fn finest(file: &[u8]) -> Vec<[[f32; 3]; 3]> {
    let (steps, _) = levels::read(file).unwrap();
    steps.iter().filter(|l| l.model == 0 && l.from == 0.0).flat_map(|l| &l.tris).map(|t| t.map(|p| p.to_array())).collect()
}
fn wall(t: &&[[f32; 3]; 3]) -> bool {
    t.iter().any(|p| p[1] < -0.01)
}

#[test]
fn only_the_named_shape_keeps_its_long_edges() {
    let (usual, long) = (zone(vec![]), zone(calm("wall:100")));
    let (a, b) = (finest(&usual), finest(&long));
    let count = |l: &[[[f32; 3]; 3]]| (l.iter().filter(wall).count(), l.iter().filter(|t| !wall(t)).count());
    println!("wall and lawn: {:?}, then {:?}", count(&a), count(&b));
    assert!(count(&a).0 > 4 * 512, "the stripes are worth cuts");
    assert!(count(&b).0 * 3 < count(&a).0);
    // The lawn is the same surface. The finest step leaves out a point of what is flat here and there, and which one
    // depends on what else is in its cluster: two of some 2,000 differ, 4 m and more from the rim.
    let area = |l: &[[[f32; 3]; 3]]| -> f32 { l.iter().filter(|t| !wall(t)).map(|t| ((t[1][0] - t[0][0]) * (t[2][2] - t[0][2]) - (t[1][2] - t[0][2]) * (t[2][0] - t[0][0])).abs() / 2.0).sum() };
    assert!((area(&a) - 96.0 * 96.0).abs() < 0.5 && (area(&b) - 96.0 * 96.0).abs() < 0.5, "{} {}", area(&a), area(&b));
    assert!(count(&a).1.abs_diff(count(&b).1) * 200 < count(&a).1, "{:?} {:?}", count(&a), count(&b));
}

#[test]
fn no_slit_where_it_meets_something_else() {
    let mut rim = [vec![], vec![]];
    for t in finest(&zone(calm("wall:100"))) {
        let on: Vec<i32> = t.iter().filter(|p| p[1].abs() < 0.01 && p[2].abs() < 0.01).map(|p| (p[0] * 100.0).round() as i32).collect();
        if on.len() == 2 {
            rim[usize::from(wall(&&t))].extend(on);
        }
    }
    for side in &mut rim {
        side.sort_unstable();
        side.dedup();
    }
    assert!(rim[0].len() > 17 && rim[0] == rim[1], "{rim:?}");
}

#[test]
fn only_below_a_height() {
    let high = |l: &[[[f32; 3]; 3]]| l.iter().filter(|t| wall(t) && t.iter().all(|p| p[1] > -40.0)).count();
    let (usual, low) = (finest(&zone(vec![])), finest(&zone(calm("wall:100:-48"))));
    assert_eq!(high(&usual), high(&low));
    assert!(low.len() < usual.len());
}

#[test]
fn nothing_changes_where_no_edge_is_longer_for_it() {
    // The head says which switches a cook had, and its sum goes over that. All behind it is the same.
    let (usual, same) = (zone(vec![]), zone(calm("wall:3")));
    assert_eq!(usual.len(), same.len());
    assert!(usual[256..] == same[256..]);
    assert!(::cook::cooked_by(&same).unwrap().contains("longer edges on some shapes"));
    assert!(!::cook::cooked_by(&usual).unwrap().contains("longer edges"));
}

#[test]
fn what_it_takes() {
    assert_eq!(Calm::read("cliff, east:8:-12").unwrap(), Calm { name: "cliff, east".into(), metres: 8.0, below: -12.0 });
    for bad in ["", "wall", ":8", "wall:2", "wall:x", "wall:8:x"] {
        assert!(Calm::read(bad).is_err(), "{bad}");
    }
}
