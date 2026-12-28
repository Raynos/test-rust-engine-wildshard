//! An unseen wall over a rail holds only whoever is on foot.

use cook::wspack::{Collider, IDENTITY, Kind, Pack, PackBuilder};
use cook::{scene, solid};
use format::solid::{ON_FOOT, SLOT, Solid, SolidView};

/// The author's rail over a deadly drop: each of its triangles says that it holds only whoever is on foot, and nothing else does.
#[test]
fn a_rail_is_marked_for_those_on_foot() {
    let mut b = PackBuilder::new("rail", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let flat = [
        [0.0, 5.0, 0.0],
        [0.0, 5.0, 8.0],
        [8.0, 5.0, 8.0],
        [8.0, 5.0, 0.0],
    ];
    let high = [
        [8.0, 5.0, 0.0],
        [8.0, 5.0, 8.0],
        [8.0, 9.0, 8.0],
        [8.0, 9.0, 0.0],
    ];
    let tris = [[0, 1, 2], [0, 2, 3]];
    let floor = b.mesh("floor", &flat, &tris, &[[1.0; 4]; 4]);
    let rail = b.mesh("rail", &high, &tris, &[[1.0; 4]; 4]);
    b.place(floor, 0, Kind::Static, &[IDENTITY]);
    b.json.colliders.push(Collider {
        mesh: rail,
        instances: None,
        surface: "wood".into(),
        mover: None,
        always: true,
        on_foot: true,
    });
    let bytes = b.finish();
    let pack = Pack::read(&bytes).expect("a good pack");
    let (src, sets) = (
        scene::sources(&pack).expect("shapes"),
        scene::sets(&pack).expect("placements"),
    );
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

/// The land's shape and an author's own boxes in it, as solid triangles.
fn hills(boxes: bool) -> Vec<[[f32; 3]; 3]> {
    let mut b = PackBuilder::new("fence", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    const N: u32 = 60;
    let up = |x: u32, z: u32| {
        let wave = 1.5 * (x as f32 * 0.31).sin() * (z as f32 * 0.23).cos();
        20.0 + wave + 0.12 * ((x * 7 + z * 13) % 11) as f32 / 11.0
    };
    let land: Vec<[f32; 3]> = (0..N * N)
        .map(|i| (i % N, i / N))
        .map(|(x, z)| [x as f32 * 1.5 - 44.0, up(x, z), z as f32 * 1.5 - 44.0])
        .collect();
    let squares = (0..(N - 1) * (N - 1)).map(|i| i / (N - 1) * N + i % (N - 1));
    let tris: Vec<[u32; 3]> = squares
        .flat_map(|a| [[a, a + N, a + N + 1], [a, a + N + 1, a + 1]])
        .collect();
    let land = b.mesh("land", &land, &tris, &vec![[1.0; 4]; land.len()]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    if boxes {
        const SIDES: [[u32; 4]; 6] = [
            [0, 4, 6, 2],
            [1, 3, 7, 5],
            [0, 1, 5, 4],
            [2, 6, 7, 3],
            [0, 2, 3, 1],
            [4, 5, 7, 6],
        ];
        let (mut corners, mut tris) = (vec![], vec![]);
        for i in 0..400u32 {
            let (turn, first) = (i as f32 * 0.37, corners.len() as u32);
            let half = [
                [0.03, 0.55, 0.03],
                [1.1, 0.03, 0.03],
                [0.9, 0.5, 0.44],
                [1.4, 1.3, 1.4],
            ][i as usize % 4];
            let at = [
                (i % 20) as f32 * 2.1 - 20.0,
                21.0,
                (i / 20) as f32 * 2.1 - 20.0,
            ];
            for k in 0..8 {
                let [x, y, z]: [f32; 3] =
                    std::array::from_fn(|a| if k >> a & 1 == 1 { half[a] } else { -half[a] });
                let (sin, cos) = turn.sin_cos();
                corners.push([
                    at[0] + x * cos + z * sin,
                    at[1] + y,
                    at[2] - x * sin + z * cos,
                ]);
            }
            let two = SIDES
                .iter()
                .flat_map(|q| [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]);
            tris.extend(two.map(|t| t.map(|v| v + first)));
        }
        let given = b.mesh("given", &corners, &tris, &vec![[1.0; 4]; corners.len()]);
        b.json.colliders.push(Collider {
            mesh: given,
            instances: None,
            surface: "stone".into(),
            mover: None,
            always: true,
            on_foot: false,
        });
    }
    let bytes = b.finish();
    let pack = Pack::read(&bytes).expect("a good pack");
    let (src, sets) = (
        scene::sources(&pack).expect("shapes"),
        scene::sets(&pack).expect("sets"),
    );
    let out = solid::solid(&pack, &src, &sets, None).expect("solid");
    let tables = Solid::parse(&out.tables, out.pages.len() as u64).expect("tables");
    let mut all = vec![];
    for (i, p) in tables.pages.iter().enumerate() {
        let mut words = [0; SLOT];
        let stored = &out.pages[p.offset as usize..(p.offset + p.stored) as usize];
        tables.unpack(i, stored, &mut words).expect("a page");
        let v = SolidView::new(&words);
        let whole = v.tris.iter().filter(|t| t[0] != t[1]);
        all.extend(whole.map(|t| t.map(|c| v.at(v.points[c as usize]))));
    }
    all
}

/// An author's boxes change nothing about the land they stand on. (Simplified together with it, they changed which of its
/// corners went, and a narrow way between rocks was shut.)
#[test]
fn an_authors_boxes_leave_the_land_as_it_is() {
    let (bare, built) = (hills(false), hills(true));
    let same = |a: &[[f32; 3]; 3], b: &[[f32; 3]; 3]| {
        let off = |p: &[f32; 3], q: &[f32; 3]| (0..3).all(|i| (p[i] - q[i]).abs() < 0.012);
        (0..3).any(|turn| (0..3).all(|i| off(&a[i], &b[(i + turn) % 3])))
    };
    let lost = bare
        .iter()
        .filter(|t| !built.iter().any(|u| same(t, u)))
        .count();
    println!(
        "LAND {}, with boxes {}, {lost} are others",
        bare.len(),
        built.len()
    );
    assert!(bare.len() > 100 && built.len() > bare.len() + 1000);
    assert_eq!(lost, 0, "of {} triangles of land", bare.len());
}
