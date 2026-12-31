//! `far-grid=`: what stands in from afar may have its places on a coarser grid, and nothing else may.

use ::cook::wspack::{Far, IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook};
use format::Shard;

/// A house that is gone at 225 m and the plain one that stands in for it from 180 m on. For each the grid of its places.
fn grids(options: &Options) -> Vec<i32> {
    let mut b = PackBuilder::new("grid", [-100.0, -1.0, -100.0, 100.0, 40.0, 100.0]);
    let land = b.mesh("land", &[[-90.0, 0.0, -90.0], [90.0, 0.0, -90.0], [90.0, 0.0, 90.0], [-90.0, 0.0, 90.0]], &[[0, 2, 1], [0, 3, 2]], &[]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let tris = [[0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]];
    let box_of = |r: f32| -> Vec<[f32; 3]> { (0..8).map(|i| [0, 1, 2].map(|k| if i >> k & 1 == 1 { r } else { -r })).collect() };
    for (name, r) in [("house", 3.0), ("plain house", 2.95)] {
        let mesh = b.mesh(name, &box_of(r), &tris, &[]);
        let i = b.place(mesh, 0, Kind::Static, &[[1.0, 0.0, 0.0, 20.0, 0.0, 1.0, 0.0, 3.0, 0.0, 0.0, 1.0, 20.0]]);
        let s = &mut b.json.instances[i];
        if name == "house" {
            (s.far, s.thin, s.gone) = (Some(Far::None), Some(180.0), Some(225.0));
        } else {
            (s.starts, s.shade) = (Some(180.0), Some(false));
        }
    }
    let file = cook(&b.finish(), options).expect("cooks").file;
    let shard = Shard::parse(&file).expect("shard");
    let of = |name: &str| shard.tables.models.iter().find(|m| m.name == format::name_hash(name)).expect("model").grid_log2;
    [of("house"), of("plain house")].to_vec()
}

#[test]
fn only_what_stands_in_from_afar_gets_the_coarser_grid() {
    let usual = grids(&Options::default());
    assert!(usual.iter().all(|g| *g > 8), "both are finer unless asked: {usual:?}");
    let asked = grids(&Options { far_grid: 8, ..Default::default() });
    assert_eq!(asked, [usual[0], 8], "the house as before, and what stands in for it in steps of 1/256 m");
}
