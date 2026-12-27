//! An unseen wall over a rail holds only whoever is on foot.

use cook::wspack::{Collider, IDENTITY, Kind, Pack, PackBuilder};
use cook::{scene, solid};
use format::solid::{ON_FOOT, SLOT, Solid, SolidView};

/// The author's rail over a deadly drop: each of its triangles says that it holds only whoever is on foot, and nothing else does.
#[test]
fn a_rail_is_marked_for_those_on_foot() {
    let mut b = PackBuilder::new("rail", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let flat = [[0.0, 5.0, 0.0], [0.0, 5.0, 8.0], [8.0, 5.0, 8.0], [8.0, 5.0, 0.0]];
    let high = [[8.0, 5.0, 0.0], [8.0, 5.0, 8.0], [8.0, 9.0, 8.0], [8.0, 9.0, 0.0]];
    let tris = [[0, 1, 2], [0, 2, 3]];
    let floor = b.mesh("floor", &flat, &tris, &[[1.0; 4]; 4]);
    let rail = b.mesh("rail", &high, &tris, &[[1.0; 4]; 4]);
    b.place(floor, 0, Kind::Static, &[IDENTITY]);
    b.json.colliders.push(Collider { mesh: rail, instances: None, surface: "wood".into(), mover: None, always: true, on_foot: true });
    let bytes = b.finish();
    let pack = Pack::read(&bytes).expect("a good pack");
    let (src, sets) = (scene::sources(&pack).expect("shapes"), scene::sets(&pack).expect("placements"));
    let out = solid::solid(&pack, &src, &sets, None).expect("solid");
    let tables = Solid::parse(&out.tables, out.pages.len() as u64).expect("tables");
    let mut marked = [0; 2];
    for (i, p) in tables.pages.iter().enumerate() {
        let mut words = [0; SLOT];
        let stored = &out.pages[p.offset as usize..(p.offset + p.stored) as usize];
        tables.unpack(i, stored, &mut words).expect("a page");
        let v = SolidView::new(&words);
        for (t, k) in v.tris.iter().zip(v.kinds).filter(|(t, _)| t[0] != t[1]) {
            let up = t.map(|c| v.at(v.points[c as usize])[1]);
            let stands = up.iter().any(|y| *y > 6.0);
            assert_eq!(k & ON_FOOT != 0, stands, "{up:?}");
            marked[stands as usize] += 1;
        }
    }
    assert!(marked[0] > 0 && marked[1] > 0, "{marked:?}");
}
