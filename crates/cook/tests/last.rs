//! The zone's last shape has room for 156 points. Whether a zone can be brought down to them is asked before all else.

use ::cook::wspack::{Far, IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook, far};

/// Hills 400 m wide, a crowd that merges with them, and one that leaves with distance.
fn hills(leaving: bool) -> Vec<u8> {
    let mut b = PackBuilder::new("last", [-200.0, -20.0, -200.0, 200.0, 40.0, 200.0]);
    let side = 97u32;
    let high = |x: f32, z: f32| -10.0 + 6.0 * (x * 0.05).sin() * (z * 0.04).cos() + 2.0 * (x * 0.31 + z * 0.23).sin();
    let points: Vec<[f32; 3]> = (0..side * side)
        .map(|i| [i % side, i / side].map(|v| v as f32 / (side - 1) as f32 * 400.0 - 200.0))
        .map(|[x, z]| [x, high(x, z), z])
        .collect();
    let squares = (0..side * (side - 1)).filter(|i| i % side < side - 1);
    let faces: Vec<[u32; 3]> = squares.flat_map(|i| [[i, i + side, i + side + 1], [i, i + side + 1, i + 1]]).collect();
    let ground = b.mesh("ground", &points, &faces, &[]);
    b.place(ground, 0, Kind::Static, &[IDENTITY]);
    let strewn = |many: u32, off: f32| -> Vec<[f32; 12]> {
        (0..many).map(|k| {
            let [x, z] = [(k * 37 % 97) as f32 * 3.8 - 180.0 + off, (k * 53 % 89) as f32 * 4.0 - 176.0];
            let mut to = IDENTITY;
            (to[3], to[7], to[11]) = (x, high(x, z) + 1.0, z);
            to
        }).collect()
    };
    let (p, t) = tent(2.0);
    let stays = b.mesh("stays", &p, &t, &[]);
    b.place(stays, 0, Kind::Static, &strewn(2_000, 0.0));
    if leaving {
        let goes = b.mesh("goes", &p, &t, &[]);
        let i = b.place(goes, 0, Kind::Static, &strewn(300, 1.7));
        let s = &mut b.json.instances[i];
        (s.far, s.gone, s.thin) = (Some(Far::None), Some(150.0), Some(120.0));
    }
    b.finish()
}

/// Four corners and four faces.
fn tent(r: f32) -> (Vec<[f32; 3]>, Vec<[u32; 3]>) {
    (vec![[-r, -r, -r], [r, -r, -r], [0.0, -r, r], [0.0, r, 0.0]], vec![[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]])
}

/// It would be worth nothing if it asked about another shape than the one that the file gets.
#[test]
fn the_last_shape_made_alone_is_the_one_in_the_file() {
    let options = Options::default();
    for leaving in [false, true] {
        let pack = hills(leaving);
        let (alone, file) = (far(&pack, &options).unwrap(), cook(&pack, &options).unwrap());
        assert!(alone.triangles == file.last.triangles && alone.points == file.last.points, "another shape, with things that leave: {leaving}");
    }
}

/// Frames as wide as the zone, one over the other, cooked with `ring`: of each the place nearest to every corner of the cell
/// is held on its inner edge, and its outer edge lies on the cell's border. So none can be left out or shrink to a sliver.
/// Five of them have room in the last shape, thirty need more triangles than it has.
#[test]
fn a_zone_that_cannot_have_a_last_shape_is_refused_at_once() {
    let options = Options { ring: true, ..Default::default() };
    let frames = |many: u32| {
        let mut b = PackBuilder::new("frames", [-281.25, -30.0, -281.25, 281.25, 1200.0, 281.25]);
        let (mut p, mut t) = (vec![], vec![]);
        for k in 0..many {
            let (y, n) = (k as f32 * 40.0 - 10.0, p.len() as u32);
            for r in [281.25, 235.0] {
                p.extend([[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]);
            }
            t.extend((0..4).flat_map(|i| [[n + i, n + 4 + i, n + 4 + (i + 1) % 4], [n + i, n + 4 + (i + 1) % 4, n + (i + 1) % 4]]));
        }
        let mesh = b.mesh("frames", &p, &t, &[]);
        b.place(mesh, 0, Kind::Static, &[IDENTITY]);
        let pack = b.finish();
        [far(&pack, &options).err(), cook(&pack, &options).err()]
    };
    assert_eq!(frames(5), [None, None], "refused, though there is room");
    let [early, late] = frames(30);
    let early = early.expect("the check lets it pass");
    assert!(early.contains("far record can't be brought down"), "{early}");
    assert_eq!(Some(early), late, "the cook says something else");
}
