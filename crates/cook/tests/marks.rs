//! What is solid lies at the same place to the last bit, whatever else a zone has.

use cook::wspack::{Collider, IDENTITY, Kind, Pack, PackBuilder};
use cook::{scene, solid};
use format::solid::{LAND, SLOT, Solid};

/// Four corners each, none of them at a round number.
fn wedge(at: [f32; 3]) -> [[f32; 3]; 4] {
    [[0.0, 0.0, 0.0], [0.913, 0.0, 0.127], [0.211, 0.0, 0.877], [0.377, 2.351, 0.333]].map(|p| [0, 1, 2].map(|i| at[i] + p[i]))
}
const SIDES: [[u32; 3]; 4] = [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]];

/// The points of the wedge at `POST`, as they are read back from a zone where the others stand, too, and on how many pages all of it lies.
const POST: [f32; 3] = [-98.4371, 3.0013, -56.8219];
fn post(others: &[[f32; 3]]) -> (Vec<[u32; 3]>, usize) {
    let mut b = PackBuilder::new("marks", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let (mut pos, mut tris) = (vec![], vec![]);
    for at in std::iter::once(&POST).chain(others) {
        let first = pos.len() as u32;
        pos.extend(wedge(*at));
        tris.extend(SIDES.map(|t| t.map(|v| v + first)));
    }
    let mesh = b.mesh("wedges", &pos, &tris, &vec![[1.0; 4]; pos.len()]);
    b.place(mesh, 0, Kind::Static, &[IDENTITY]);
    b.json.colliders.push(Collider { mesh, instances: None, surface: "wood".into(), mover: None, always: true });
    let bytes = b.finish();
    let pack = Pack::read(&bytes).expect("a good pack");
    let (src, sets) = (scene::sources(&pack).expect("shapes"), scene::sets(&pack).expect("placements"));
    let made = solid::solid(&pack, &src, &sets, None).expect("what is solid");
    let mut words = vec![0u32; made.tables.len().div_ceil(4)];
    bytemuck::cast_slice_mut(&mut words)[..made.tables.len()].copy_from_slice(&made.tables);
    let all = Solid::parse(bytemuck::cast_slice(&words), made.pages.len() as u64).expect("its shapes");
    let (mut found, mut page) = (vec![], Box::new([0u32; SLOT]));
    for (i, p) in all.pages.iter().enumerate().filter(|(_, p)| p.kind == LAND) {
        all.unpack(i, &made.pages[p.offset as usize..][..p.stored as usize], &mut page).expect("a page");
        let t = format::coder::solid::triangles(&page[..]).expect("triangles");
        for q in &t.points {
            let v = [0, 1, 2].map(|c| t.origin[c] + f32::from(q[c]) * t.step);
            if (0..3).all(|c| v[c] > POST[c] - 0.1 && v[c] < POST[c] + 2.5) {
                found.push(v.map(f32::to_bits));
            }
        }
    }
    found.sort_unstable();
    found.dedup();
    (found, all.pages.len())
}

/// The land of a zone always goes from one end to the other: how fine the simplifier counts hangs on that alone. Not quite as far as in
/// a real one, since a page of more than 507 m can't count as finely as the others.
const ENDS: [[f32; 3]; 2] = [[-245.0, 0.0, -245.0], [245.0, 60.0, 245.0]];

#[test]
fn a_shape_has_the_same_points_whatever_else_is_there() {
    let (alone, _) = post(&ENDS);
    assert_eq!(alone.len(), 4);
    // More and more beside it, and each time a little elsewhere, so that its page begins at another place and has other shapes.
    let mut most = 0;
    for n in [300, 700, 1300, 2500] {
        let off = n as f32 * 0.00137;
        let some = (0..n).map(|i| [-240.0 + off + (i % 50) as f32 * 9.1037, 20.0 + off + (i % 7) as f32, -240.0 + off + (i / 50) as f32 * 9.1713]);
        let (points, pages) = post(&ENDS.into_iter().chain(some).collect::<Vec<_>>());
        let show = |l: &[[u32; 3]]| l.iter().map(|p| p.map(f32::from_bits)).collect::<Vec<_>>();
        assert_eq!(show(&points), show(&alone), "among {n} others");
        most = most.max(pages);
    }
    assert!(most > 5, "{most} pages");
}
