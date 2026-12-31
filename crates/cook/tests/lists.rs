//! A list of copies takes a page on the card, however few it holds. With thousands of shapes that stand a few times
//! each, the cook fills its lists by shape.

use ::cook::wspack::{Far, IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook};
use format::{NEVER, Shard, group_flags, lod::K_OVER_LIMIT, name_hash};
use stream::real::RealZone;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::World;
use stream::sim::page::{Counter, Eye, PageFile};
use stream::{Config, WorldPos};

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

/// Balls of 480 triangles that leave by themselves. How many groups with a shape of their own there are, and how many triangles in the finest.
fn balls(copies: usize, single: bool) -> (usize, usize) {
    let mut b = PackBuilder::new("single", [-200.0, -20.0, -200.0, 200.0, 40.0, 200.0]);
    hills(&mut b);
    let (rings, sides) = (13u32, 20u32);
    let pos: Vec<[f32; 3]> = (0..rings * sides).map(|i| {
        let (up, round) = ((i / sides) as f32 / (rings - 1) as f32 * std::f32::consts::PI, (i % sides) as f32 / sides as f32 * std::f32::consts::TAU);
        [up.sin() * round.cos(), up.cos() + 2.0, up.sin() * round.sin()]
    }).collect();
    let tris: Vec<[u32; 3]> = (0..(rings - 1) * sides).flat_map(|i| {
        let next = i / sides * sides + (i + 1) % sides;
        [[i, next, i + sides], [next, next + sides, i + sides]]
    }).collect();
    let mesh = b.mesh("ball", &pos, &tris, &[]);
    let at: Vec<[f32; 12]> = (0..copies).map(|k| [1.0, 0.0, 0.0, k as f32 * 3.0 - 100.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 5.0]).collect();
    let i = b.place(mesh, 0, Kind::Static, &at);
    (b.json.instances[i].far, b.json.instances[i].thin, b.json.instances[i].gone) = (Some(Far::None), Some(140.0), Some(176.0));
    let file = cook(&b.finish(), &Options { single, ..Default::default() }).unwrap().file;
    let shard = Shard::parse(&file).unwrap();
    let m = shard.tables.models.len() - 1;
    let of: Vec<_> = shard.tables.groups.iter().filter(|g| g.model as usize == m && g.flags & group_flags::BATCH == 0).collect();
    (of.len(), of.iter().map(|g| g.triangle_count as usize).max().unwrap_or(0))
}

#[test]
fn what_fits_a_page_has_one_step_only_if_asked() {
    let (usual, finest) = balls(3, false);
    let (one, whole) = balls(3, true);
    assert!(usual > 1, "without the switch it has coarser steps: {usual} groups");
    assert_eq!((one, whole), (1, finest), "with it the finest form is the only one");
    assert_eq!(balls(60, true).0, balls(60, false).0, "many copies keep their coarser steps");
}

/// Six boxes of different widths close together, each standing once, gone at `gone`. From afar a plainer shape stands in
/// for the first `plain` of them. How many copies the lists hold.
fn alone(gone: f32, plain: usize, single: bool) -> usize {
    asked(gone, plain, &Options { single, ..Default::default() }).0
}
/// The same with any switches, and what the file says of them.
fn asked(gone: f32, plain: usize, options: &Options) -> (usize, String) {
    let mut b = PackBuilder::new("near", [-200.0, -20.0, -200.0, 200.0, 40.0, 200.0]);
    hills(&mut b);
    for n in 0..6 {
        let w = 0.3 + n as f32 * 1e-2;
        let pos: Vec<[f32; 3]> = (0..8).map(|i| [(i & 1) as f32 * w, (i >> 1 & 1) as f32, (i >> 2) as f32]).collect();
        let tris = [[0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]];
        let mesh = b.mesh(&format!("box {n}"), &pos, &tris, &[]);
        let i = b.place(mesh, 0, Kind::Static, &[[1.0, 0.0, 0.0, 2.0 + n as f32, 0.0, 1.0, 0.0, 1.0, 0.0, 0.0, 1.0, 5.0]]);
        (b.json.instances[i].far, b.json.instances[i].thin, b.json.instances[i].gone) = (Some(Far::None), Some(gone * 0.8), Some(gone));
        if n < plain {
            let pos: Vec<[f32; 3]> = pos.iter().map(|p| p.map(|v| v * 0.98)).collect();
            let mesh = b.mesh(&format!("plain box {n}"), &pos, &tris, &[]);
            let i = b.place(mesh, 0, Kind::Static, &[[1.0, 0.0, 0.0, 2.0 + n as f32, 0.0, 1.0, 0.0, 1.0, 0.0, 0.0, 1.0, 5.0]]);
            (b.json.instances[i].starts, b.json.instances[i].shade) = (Some(gone * 0.8), Some(false));
        }
    }
    let file = cook(&b.finish(), options).unwrap().file;
    let shard = Shard::parse(&file).unwrap();
    let pages = shard.decode_all_pages().unwrap();
    let mut copies = 0;
    for g in shard.tables.groups.iter().filter(|g| g.flags & group_flags::BATCH != 0) {
        let page = &pages[g.first_page as usize * format::PAGE_SIZE..][..format::PAGE_SIZE];
        let (runs, list) = format::read::Page::parse_instances(page).unwrap();
        // Alone, each goes the way that its author gave it.
        assert!(gone > 33.0 || !options.single || runs.iter().all(|r| r.thin_from == gone * 0.8 && r.gone_at == gone));
        copies += list.len();
    }
    (copies, ::cook::cooked_by(&file).unwrap())
}

#[test]
fn nothing_is_joined_if_the_cook_is_asked_so_and_the_file_says_it() {
    let (copies, said) = asked(60.0, 0, &Options { alone: true, ..Default::default() });
    assert_eq!(copies, 6, "each by itself");
    assert!(said.contains("nothing shares a shape"), "{said}");
    assert!(!asked(60.0, 0, &Options::default()).1.contains("nothing shares a shape"));
}

#[test]
fn what_goes_near_by_is_joined_unless_each_has_one_step() {
    assert_eq!(alone(30.0, 0, true), 6, "each by itself");
    assert_eq!(alone(60.0, 0, true), 1, "one block of all");
    assert_eq!(alone(30.0, 0, false), 1, "one block of all, as in every zone that doesn't ask");
}

/// The page finds a stand-in's partner by its place. In a block a thing stands at the block's middle, and its stand-in would be drawn near by too.
#[test]
fn what_has_a_stand_in_is_not_joined() {
    assert_eq!(alone(60.0, 0, false), 1, "one block of all");
    assert_eq!(alone(60.0, 2, false), 5, "two alone, the two that stand in for them, and one block of the other four");
}

/// A ball of `n` rows of faces, or for `n` = 2 something with eight, `r` metres round.
fn ball(b: &mut PackBuilder, name: &str, r: f32, n: u32) -> usize {
    let turn = |i: u32, of: u32| i as f32 / of as f32 * std::f32::consts::TAU;
    let point = |i: u32| {
        let (down, round) = (turn(i / (2 * n), 2 * n), turn(i % (2 * n), 2 * n));
        [r * down.sin() * round.cos(), r * down.cos(), r * down.sin() * round.sin()]
    };
    let pos: Vec<[f32; 3]> = (0..(n + 1) * 2 * n).map(point).collect();
    let faces = (0..n * 2 * n).flat_map(|i| {
        let next = i / (2 * n) * 2 * n + (i + 1) % (2 * n);
        let (top, end) = ([i, next, next + 2 * n], [i, next + 2 * n, i + 2 * n]);
        // (at the poles one of the two has no size)
        [(i >= 2 * n).then_some(top), (i < (n - 1) * 2 * n).then_some(end)].into_iter().flatten()
    });
    let faces: Vec<[u32; 3]> = faces.collect();
    b.mesh(name, &pos, &faces, &[])
}

/// Places a thing that is gone at `gone` metres, and gives its number.
fn leaves(b: &mut PackBuilder, mesh: usize, at: &[[f32; 3]], gone: f32) -> usize {
    let at: Vec<[f32; 12]> = at.iter().map(|p| [1.0, 0.0, 0.0, p[0], 0.0, 1.0, 0.0, p[1], 0.0, 0.0, 1.0, p[2]]).collect();
    let i = b.place(mesh, 0, Kind::Static, &at);
    (b.json.instances[i].far, b.json.instances[i].thin, b.json.instances[i].gone) = (Some(Far::None), Some(gone * 0.8), Some(gone));
    i
}

/// A list of copies in a finished file.
#[derive(Debug)]
struct List {
    /// Up to how many metres it is loaded at full detail.
    loaded: f32,
    /// The name of each of its shapes, and the distance where that is gone.
    runs: Vec<(u32, f32)>,
}
fn read_lists(shard: &Shard) -> Vec<List> {
    let pages = shard.decode_all_pages().unwrap();
    let lists = shard.tables.groups.iter().filter(|g| g.flags & group_flags::BATCH != 0);
    lists.map(|g| {
        let page = &pages[g.first_page as usize * format::PAGE_SIZE..][..format::PAGE_SIZE];
        let (runs, _) = format::read::Page::parse_instances(page).unwrap();
        let runs = runs.iter().map(|r| (shard.tables.models[r.model as usize].name, r.gone_at)).collect();
        List { loaded: g.error * K_OVER_LIMIT, runs }
    }).collect()
}

/// Things that leave and stand close together become one shape. Only what is loaded as far may share one: a wall that should
/// stay loaded for longer went missing in low detail, since the shape took the word of its widest thing. And it gets coarser
/// as late as any of its things asks.
#[test]
fn what_shares_a_shape_keeps_how_far_it_is_loaded_and_how_round_it_stays() {
    let [asks, silent] = [Some(8), None].map(first_change_beside_something_wider);
    // (to a hundredth: errors are rounded)
    assert!((asks / silent - 8.0).abs() < 0.01, "gets coarser at {asks}, and at {silent} if the round one asks for nothing");
}

/// 16 times as long is the most, for what ends a kilometre away and more: one coarser shape less has to be stored of it.
#[test]
fn sixteen_times_as_round_is_allowed_and_nothing_between_or_above_or_without_an_end() {
    let [asks, silent] = [Some(16), None].map(first_change_beside_something_wider);
    assert!((asks / silent - 16.0).abs() < 0.02, "gets coarser at {asks}, and at {silent} if the round one asks for nothing");
    let cooked = |rounder: u32, ends: bool| {
        let mut b = PackBuilder::new("round", [-200.0, -20.0, -200.0, 200.0, 60.0, 200.0]);
        hills(&mut b);
        let mesh = ball(&mut b, "round", 3.0, 16);
        let i = leaves(&mut b, mesh, &[[30.0, 20.0, 30.0]], 170.0);
        b.json.instances[i].rounder = Some(rounder);
        if !ends {
            (b.json.instances[i].gone, b.json.instances[i].thin, b.json.instances[i].far) = (None, None, None);
        }
        cook(&b.finish(), &Options::default()).map(|_| ()).map_err(|e| e.to_string())
    };
    assert_eq!(cooked(16, true), Ok(()));
    for (rounder, ends) in [(0, true), (1, true), (3, true), (12, true), (32, true), (16, false), (8, false)] {
        let said = cooked(rounder, ends).expect_err("has to be refused");
        assert!(said.contains("`rounder` has to be 2, 4, 8 or 16, and needs `gone`"), "{rounder}, ends: {ends}: {said}");
    }
}

/// Where the shape of something wide changes first, if something beside it asks to stay round for `rounder` times as long.
fn first_change_beside_something_wider(rounder: Option<u32>) -> f32 {
    let mut b = PackBuilder::new("shares", [-200.0, -20.0, -200.0, 200.0, 60.0, 200.0]);
    hills(&mut b);
    // In one block of the zone something wide, and two walls that are loaded further.
    let [wide, wall] = [("wide", 9.0), ("wall", 2.0)].map(|(name, r)| ball(&mut b, name, r, 2));
    leaves(&mut b, wide, &[[30.0, 20.0, 30.0]], 170.0);
    let i = leaves(&mut b, wall, &[[50.0, 20.0, 30.0], [60.0, 20.0, 30.0]], 170.0);
    b.json.instances[i].loads = Some(520.0);
    // In another something round beside something larger.
    let [large, round] = [("large", 5.0), ("round", 3.0)].map(|(name, r)| ball(&mut b, name, r, 16));
    leaves(&mut b, large, &[[-30.0, 20.0, 30.0]], 170.0);
    let i = leaves(&mut b, round, &[[-45.0, 20.0, 30.0]], 170.0);
    b.json.instances[i].rounder = rounder;
    let file = cook(&b.finish(), &Options::default()).unwrap().file;
    let shard = Shard::parse(&file).unwrap();
    let lists = read_lists(&shard);
    let find = |name: &str| lists.iter().find_map(|l| l.runs.iter().find(|r| r.0 == name_hash(name)).map(|r| (l.loaded, r.1)));
    // Two of them 10 m apart, and they go by the distance from between them.
    let (loaded, gone) = find("wall").expect("the walls are in the shape of something that is loaded less far");
    assert!((gone - 175.0).abs() < 0.1 && loaded > 519.0, "gone at {gone} m and loaded up to {loaded} m, not 175 and 520");
    let (loaded, _) = find("wide").expect("it stands alone now");
    assert!(loaded < 200.0, "nobody asked to load it up to {loaded} m");
    assert!(find("round").is_none(), "it shares no shape, so the rest tests nothing: {lists:?}");
    let m = shard.tables.models.iter().position(|m| m.name == name_hash("large")).expect("model");
    let first = shard.tables.groups.iter().filter(|g| usize::from(g.model) == m && g.error < NEVER).map(|g| g.error).fold(NEVER, f32::min);
    assert!(first < NEVER, "it never changes");
    first
}

/// Rows by which a phone with 8,192 pages chooses its detail, and those of a computer.
const PHONE: f32 = 327.68;
const COMPUTER: f32 = 1964.0;

/// Triangles in view of somebody who stands at `at`, looks to `to` and waits until all is there. The streamer itself says
/// what that is, so it doesn't matter how a file and a page bring it about.
fn drawn(file: &[u8], rows: f32, at: [f32; 3], to: [f32; 3]) -> u32 {
    let world = World::from_files(0, 1, vec![RealZone::read(file).unwrap()], false);
    let files = [PageFile::read(file).unwrap()];
    let mut rig = Rig::new(Config { rows, ..Config::laptop() }, Net::local(), &world, 1);
    let off: [f32; 3] = std::array::from_fn(|k| to[k] - at[k]);
    let far = off.iter().map(|v| v * v).sum::<f32>().sqrt();
    let eye = Eye { at: WorldPos::new(0, 0, at), yaw: (-off[0]).atan2(-off[2]), pitch: (off[1] / far).asin(), aspect: 0.5 };
    rig.brain.look(eye.dir());
    rig.frame(eye.at, [0.0; 3], true, &mut |work| work());
    let took = rig.settle(eye.at, 60.0);
    assert!(took < 60.0, "still loading after a minute");
    Counter::default().count(&rig.brain, &files, &eye, &mut |_| ()).triangles
}

/// Balls high over the land, `far` metres from the eye and halfway up the sky, so that nothing else is in view but the land's coarsest shape. Each with how
/// far beside the middle it is, its radius, where it is gone and up to where it asks to be loaded. What a phone and a
/// computer draw of them, without the land.
fn in_the_sky(far: f32, things: &[(f32, f32, f32, Option<f32>)]) -> [u32; 2] {
    let up = far * std::f32::consts::FRAC_1_SQRT_2;
    let (at, to) = ([30.0, 10.0, 90.0], [30.0, 10.0 + up, 90.0 - up]);
    let cooked = |things: &[(f32, f32, f32, Option<f32>)]| {
        let mut b = PackBuilder::new("sky", [-200.0, -20.0, -200.0, 200.0, 140.0, 200.0]);
        hills(&mut b);
        for (i, &(beside, r, gone, loads)) in things.iter().enumerate() {
            let mesh = ball(&mut b, &format!("thing {i}"), r, 6);
            let i = leaves(&mut b, mesh, &[[to[0] + beside, to[1], to[2]]], gone);
            b.json.instances[i].loads = loads;
        }
        cook(&b.finish(), &Options::default()).unwrap().file
    };
    let (with, without) = (cooked(things), cooked(&[]));
    [PHONE, COMPUTER].map(|rows| drawn(&with, rows, at, to).saturating_sub(drawn(&without, rows, at, to)))
}

/// A piece of a wall in a hall: gone at 170 m, and loaded up to 520 so that a phone has it across the hall. Beside it stands
/// a wider piece that asks for nothing. They shared a shape, and the wall was missing from 28 m on.
#[test]
fn a_phone_draws_a_wall_that_asks_to_be_loaded_further() {
    let [phone, computer] = in_the_sky(65.0, &[(-3.0, 3.0, 170.0, Some(520.0)), (3.0, 3.0, 170.0, Some(520.0)), (9.0, 7.0, 170.0, None)]);
    assert!(computer > 0, "not even a computer draws it");
    assert!(phone > 0, "the wall is missing on a phone");
}
