//! What a neighbouring zone looks like may not hang on the way one came: on arrival it has to be the same as after a visit.
//!
//! A kind of zone that has no seat for its own shaders is drawn painted. Then a leaf is the whole square that it lies on, and rock
//! has another tone. So whoever sits at rest is seen, and it is a fault if that hangs on where one was before, or on how
//! far behind the card is.

use std::collections::BTreeSet;
use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::seats::{PLAIN, SHADERS, THROUGH};
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{Kind, LIGHT, World, Zone};
use stream::{Config, RUNGS, check};

/// Shaders of their own that ten real kinds have, 125 in all, and how many may sit on a laptop.
const OWN: [u32; 10] = [5, 16, 5, 10, 11, 16, 7, 17, 18, 20];
const MAY: u32 = 80;
/// Which kind stands where, a piece of a real world: x from -3 to 3, z from -4 to 5.
const KINDS: [[u32; 7]; 10] = [
    [9, 2, 3, 0, 1, 9, 5],
    [7, 6, 8, 5, 8, 7, 1],
    [1, 0, 2, 1, 2, 9, 5],
    [4, 9, 8, 5, 6, 4, 2],
    [6, 5, 7, 0, 3, 1, 3],
    [7, 0, 4, 1, 9, 5, 7],
    [3, 6, 8, 3, 8, 6, 4],
    [0, 1, 5, 4, 9, 3, 2],
    [4, 9, 7, 2, 8, 6, 9],
    [6, 3, 1, 6, 4, 0, 5],
];

fn world() -> World {
    world_with(|own| [own, 0, 0])
}

/// `split`: of so many shaders, those that draw at any distance, those one sees through and the plain ones.
fn world_with(split: impl Fn(u32) -> [u32; 3]) -> World {
    let zones = OWN.iter().enumerate().map(|(c, &own)| {
        let mut kind = Kind { near: false, ..LIGHT[1] };
        [kind.needs[SHADERS][0], kind.needs[THROUGH][0], kind.needs[PLAIN][0]] = split(own);
        Zone::exact(kind, mix(c as u64), [60, 40, 30, 20, 16, 12, 8, 4, 2, 1], 1, 650)
    });
    let places = KINDS.iter().zip(-4..).flat_map(|(row, z)| row.iter().zip(-3..).map(move |(&content, x)| Placement { origin: WorldPos::new(x, z, [0.0; 3]), content }));
    World { places: places.collect(), zones: zones.collect(), real: Vec::new() }
}

/// Where a page begins, a view from above over the neighbours, one close to the ground, and one in a zone further off.
const START: WorldPos = WorldPos::new(0, 0, [0.0, 60.0, 0.0]);
const HERE: WorldPos = WorldPos::new(0, 1, [-20.0, 45.0, 150.0]);
const NEAR: WorldPos = WorldPos::new(0, 1, [-137.0, 6.5, 31.0]);
const AWAY: WorldPos = WorldPos::new(0, -1, [150.0, 50.0, 150.0]);
/// Whoever jumps here from `AWAY` needs two kinds that aren't there, and three have to go for them.
const TWO: WorldPos = WorldPos::new(-1, 0, [-9.9, -11.1, 54.3]);

/// A visit with seats for shaders only. `behind`: so many frames until the card is through with one.
fn visit(world: &World, behind: u32) -> Rig<'_> {
    let mut seats = [0; RUNGS];
    seats[SHADERS] = 24;
    let mut cfg = Config { page_slots: 12_000, page_limit: 11_000, tile_slots: 6000, tile_limit: 5500, nodes: 30_000, kid_chunks: 30_000, tex_chunks: 12_000, seats, ..Config::laptop() };
    cfg.budgets[SHADERS][0] = MAY;
    Rig::new(cfg, Net { gpu_delay: behind, ..Net::local() }, world, 1)
}

/// Who has a seat for their shaders after a rest here.
fn rest(rig: &mut Rig, at: WorldPos) -> BTreeSet<u32> {
    for f in 0..120 * 6 {
        rig.frame(at, [0.0; 3], f == 0, &mut |work| work());
    }
    rig.check().unwrap();
    check::books(&rig.brain).unwrap();
    rig.host.gpu.seat_of.keys().filter(|k| usize::from(k.1) == SHADERS).map(|k| k.0).collect()
}

/// The same after each of these places, one jump after another.
fn sit(world: &World, way: &[WorldPos], behind: u32) -> Vec<BTreeSet<u32>> {
    let mut rig = visit(world, behind);
    way.iter().map(|&at| rest(&mut rig, at)).collect()
}

fn shaders(who: &BTreeSet<u32>) -> u32 {
    who.iter().map(|&c| OWN[c as usize]).sum()
}

/// All shaders within reach are far more than have room. Yet whatever draws something from here has its seat: what is cut out at any
/// distance, what one sees through in the 3 x 3 cells round the camera, and the plain rest up to 240 m.
#[test]
fn nothing_that_can_be_seen_goes_without_for_what_cannot() {
    // At these places 58 to 71 of up to 125 draw something, and 74 fit.
    let lacking = |world: &World| {
        let mut lacks = Vec::new();
        for at in [START, HERE, NEAR, AWAY, TWO] {
            let mut cfg = Config { page_slots: 12_000, page_limit: 11_000, tile_slots: 6000, tile_limit: 5500, nodes: 30_000, kid_chunks: 30_000, tex_chunks: 12_000, ..Config::laptop() };
            cfg.seats = [0; RUNGS];
            for rung in [SHADERS, THROUGH, PLAIN] {
                (cfg.seats[rung], cfg.budgets[rung][0]) = (24, MAY);
            }
            let mut rig = Rig::new(cfg, Net { gpu_delay: 3, ..Net::local() }, world, 1);
            rest(&mut rig, at);
            let seat_of = &rig.host.gpu.seat_of;
            let taken: u32 = seat_of.keys().map(|&(c, rung)| world.zones[c as usize].kind.needs[usize::from(rung)][0]).sum();
            assert!(taken <= MAY, "{taken} shaders in one budget of {MAY}");
            // How near the nearest one is that goes without.
            let edge = |rung: usize| rig.brain.seated()[rung].1;
            let beside = world.places.iter().filter(|p| (0..2).all(|k| (p.origin.cell[k] - at.cell[k]).abs() <= 1));
            let mut dry = beside.filter(|p| !seat_of.contains_key(&(p.content, THROUGH as u8)));
            lacks.push([edge(SHADERS) < f32::MAX, dry.next().is_some(), edge(PLAIN) <= 240.0]);
        }
        lacks
    };
    let split = |own: u32| [own / 4, own / 4, own - own / 4 * 2];
    assert_eq!(lacking(&world_with(split)), [[false; 3]; 5]);
    assert!(lacking(&world()).iter().all(|l| l[0]), "with one seat for all of them somebody goes without everywhere");
}

/// One place, seen on arrival, after a look at something close by, and after visits elsewhere. What is drawn there may go by
/// distance and by how much each kind needs, but not by the way. What is kept made on the card is another matter.
#[test]
#[ignore = "red: a kind that is no longer chosen keeps its look until somebody needs the room. Meant for 53"]
fn who_sits_at_rest_does_not_hang_on_the_way() {
    let world = world();
    let ways: [(&str, &[WorldPos]); 6] = [
        ("at once", &[HERE]),
        ("from the start", &[START, HERE]),
        ("after a look close by", &[START, HERE, NEAR, HERE]),
        ("after a visit", &[START, HERE, NEAR, AWAY, HERE]),
        ("from there", &[START, AWAY, HERE]),
        ("after a visit and the start", &[START, HERE, AWAY, START, HERE]),
    ];
    let mut seen = BTreeSet::new();
    for behind in 1..=4 {
        for (name, way) in ways {
            let who = sit(&world, way, behind).pop().unwrap();
            println!("card {behind} frames behind, {name}: {} shaders of {who:?}", shaders(&who));
            seen.insert(who);
        }
    }
    assert!(seen.len() == 1, "one place, {} looks of its neighbours: {seen:?}", seen.len());
}

/// Who has to go makes room for somebody who comes. If the room is enough without that, nobody has to go: it was drawn a moment
/// ago, and the next visit has to ask for it again.
#[test]
fn nobody_loses_a_seat_that_nobody_needs() {
    let world = world();
    let mut lost = Vec::new();
    for behind in 1..=4 {
        let rests = sit(&world, &[START, HERE, NEAR, AWAY, HERE], behind);
        for two in rests.windows(2) {
            let room = MAY - shaders(&two[1]);
            lost.extend(two[0].difference(&two[1]).filter(|&&c| OWN[c as usize] <= room).map(|&c| (behind, c, OWN[c as usize], room)));
        }
    }
    assert!(lost.is_empty(), "frames behind, kind, its shaders, and the room there is without it going: {lost:?}");
}

/// Two kinds need room in the same frame. The second waits for the first, but not for long: the card is waited for once for
/// each of them, and one frame goes for each kind that leaves. No seat is asked for before the card is through with its last one.
#[test]
fn two_that_need_room_at_once_both_get_it_soon() {
    let world = world();
    for behind in 1..=4 {
        let mut rig = visit(&world, behind);
        let before = rest(&mut rig, AWAY);
        let (mut came, mut went) = (Vec::new(), Vec::new());
        for f in 0..120 {
            rig.frame(TWO, [0.0; 3], f == 0, &mut |work| work());
            rig.check().unwrap();
            check::books(&rig.brain).unwrap();
            came.extend(rig.brain.table_asks().iter().filter(|s| usize::from(s.rung) == SHADERS).map(|s| (f, s.content)));
            went.extend(rig.brain.tables_gone().iter().filter(|s| usize::from(s.rung) == SHADERS).map(|s| (f, s.content)));
        }
        let after = rest(&mut rig, TWO);
        println!("card {behind} frames behind: {came:?} came, {went:?} went, {before:?} before, {after:?} after");
        assert_eq!(came.len(), 2, "both come, and each once");
        assert!(went.len() >= 2, "without somebody who goes the test says nothing");
        assert!(came.iter().all(|c| after.contains(&c.1)), "both sit in the end");
        assert_eq!(rig.host.gpu.overwrites, 0, "a seat was given away while the card still drew from it");
        let most = 2 * (behind + 3) + 4;
        assert!(came[1].0 <= most, "the second came after {} frames, {most} at most", came[1].0);
    }
}
