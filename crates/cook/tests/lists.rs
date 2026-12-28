//! A list of copies takes a page on the card, however few it holds. With thousands of shapes that stand a few times
//! each, the cook fills its lists by shape.

use ::cook::wspack::{Far, IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook};
use format::{Shard, group_flags};

/// Hills, so that the land has coarse steps from which all these shapes can hang.
fn hills(b: &mut PackBuilder) {
    let side = 97u32;
    let hill = |i: u32| {
        let [x, z] = [i % side, i / side].map(|v| v as f32 / (side - 1) as f32 * 400.0 - 200.0);
        [x, -10.0 + 6.0 * (x * 0.05).sin() * (z * 0.04).cos() + 2.0 * (x * 0.31 + z * 0.23).sin(), z]
    };
    let points: Vec<[f32; 3]> = (0..side * side).map(hill).collect();
    let squares = (0..side * (side - 1)).filter(|i| i % side < side - 1);
    let faces: Vec<[u32; 3]> = squares.flat_map(|i| [[i, i + side, i + side + 1], [i, i + side + 1, i + 1]]).collect();
    let ground = b.mesh("ground", &points, &faces, &[]);
    b.place(ground, 0, Kind::Static, &[IDENTITY]);
}

/// `shapes` boxes, each a little wider than the one before, 60 copies of each strewn over 300 m: too many to be joined
/// into blocks. How many lists, how many copies in all, and the most shapes in one list.
fn lists(shapes: usize) -> (usize, usize, usize) {
    let mut b = PackBuilder::new("many", [-200.0, -20.0, -200.0, 200.0, 40.0, 200.0]);
    hills(&mut b);
    for n in 0..shapes {
        let w = 0.3 + n as f32 * 1e-3;
        let pos: Vec<[f32; 3]> = (0..8).map(|i| [(i & 1) as f32 * w, (i >> 1 & 1) as f32, (i >> 2) as f32]).collect();
        let tris = [[0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]];
        let mesh = b.mesh(&format!("box {n}"), &pos, &tris, &[]);
        let at: Vec<[f32; 12]> = (0..60).map(|k| {
            let i = (n * 60 + k) as u32;
            let [x, z] = [i.wrapping_mul(2_654_435_769), i.wrapping_mul(1_664_525).wrapping_mul(2_654_435_769)].map(|v| v as f32 / u32::MAX as f32 * 300.0 - 150.0);
            [1.0, 0.0, 0.0, x, 0.0, 1.0, 0.0, 1.0, 0.0, 0.0, 1.0, z]
        }).collect();
        let i = b.place(mesh, 0, Kind::Static, &at);
        (b.json.instances[i].far, b.json.instances[i].thin, b.json.instances[i].gone) = (Some(Far::None), Some(90.0), Some(120.0 + (n % 3) as f32));
    }
    let file = cook(&b.finish(), &Options::default()).unwrap().file;
    let shard = Shard::parse(&file).unwrap();
    let pages = shard.decode_all_pages().unwrap();
    let (mut n, mut copies, mut most) = (0, 0, 0);
    for g in shard.tables.groups.iter().filter(|g| g.flags & group_flags::BATCH != 0) {
        let page = &pages[g.first_page as usize * format::PAGE_SIZE..][..format::PAGE_SIZE];
        let (runs, list) = format::read::Page::parse_instances(page).unwrap();
        // Each shape keeps the distance that its author gave it.
        assert!(runs.iter().all(|r| r.thin_from == 90.0 && [120.0, 121.0, 122.0].contains(&r.gone_at)));
        n += 1;
        copies += list.len();
        most = most.max(runs.len());
    }
    (n, copies, most)
}

#[test]
fn thousands_of_shapes_have_full_lists() {
    let (lists, copies, most) = lists(1_600);
    assert_eq!(copies, 1_600 * 60, "no copy is lost");
    assert!(most <= 8, "a list hangs under eight shapes at most");
    assert!(copies / lists >= 60, "{lists} lists for {copies} copies");
}

/// Equal things that move place one model. But each brings a list of its own, and a model may hang from 32 at most.
#[test]
fn many_equal_movers_share_as_few_models_as_can_hold_them() {
    let mut b = PackBuilder::new("washing", [-200.0, -20.0, -200.0, 200.0, 40.0, 200.0]);
    hills(&mut b);
    for k in 0..70usize {
        let mesh = b.mesh(&format!("shirt {k}"), &[[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [1.0, 1.0, 0.0], [0.0, 1.0, 0.0]], &[[0, 1, 2], [0, 2, 3]], &[]);
        let at = |time: f32, turn: f32| [time, (k % 10) as f32 * 9.0 - 45.0, 5.0, (k / 10) as f32 * 9.0 - 30.0, turn, 0.0, 0.0, (1.0 - turn * turn).sqrt()];
        let keys = b.floats(&[at(0.0, 0.0), at(1.0, 0.1), at(2.0, 0.0)]);
        b.json.movers.push(::cook::wspack::Mover {
            name: format!("shirt {k}"),
            kind: ::cook::wspack::MoverKind::Track,
            parent: -1,
            period: 2.0,
            phase: 0.0,
            keys,
            ease: ::cook::wspack::Ease::Linear,
            spin: None,
            wave: None,
        });
        let i = b.place(mesh, 0, Kind::Static, &[IDENTITY]);
        b.json.instances[i].mover = Some(k);
    }
    // (the cook asks the streamer whether it can use the file)
    let file = cook(&b.finish(), &Options::default()).unwrap().file;
    let shard = Shard::parse(&file).unwrap();
    assert_eq!(shard.tables.models.len(), 1 + 3, "the zone, and three models for 70 shirts");
}
