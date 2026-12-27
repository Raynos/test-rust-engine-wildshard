//! What a neighbouring zone looks like may not hang on the way one came: on arrival it has to be the same as after a visit.
//!
//! A kind of zone that has no seat for its own shaders is drawn painted. Then a leaf is the whole square that it lies on, and rock
//! has another tone. So whoever sits at rest is seen, and it is a fault if that hangs on where one was before, or on how
//! far behind the card is.

use std::collections::BTreeSet;
use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::seats::SHADERS;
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
    let zones = OWN.iter().enumerate().map(|(c, &own)| {
        let mut kind = Kind { near: false, ..LIGHT[1] };
        kind.needs[SHADERS][0] = own;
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

/// The kinds that have a seat for their shaders after a rest at each of these places, one jump after another. `behind`: so many
/// frames until the card is through with one.
fn sit(world: &World, way: &[WorldPos], behind: u32) -> Vec<BTreeSet<u32>> {
    let mut seats = [0; RUNGS];
    seats[SHADERS] = 24;
    let mut cfg = Config { page_slots: 12_000, page_limit: 11_000, tile_slots: 6000, tile_limit: 5500, nodes: 30_000, kid_chunks: 30_000, tex_chunks: 12_000, seats, ..Config::laptop() };
    cfg.budgets[SHADERS][0] = MAY;
    let mut rig = Rig::new(cfg, Net { gpu_delay: behind, ..Net::local() }, world, 1);
    let rests = way.iter().map(|&at| {
        for f in 0..120 * 6 {
            rig.frame(at, [0.0; 3], f == 0, &mut |work| work());
        }
        rig.check().unwrap();
        check::books(&rig.brain).unwrap();
        rig.host.gpu.seat_of.keys().filter(|k| usize::from(k.1) == SHADERS).map(|k| k.0).collect()
    });
    rests.collect()
}

fn shaders(who: &BTreeSet<u32>) -> u32 {
    who.iter().map(|&c| OWN[c as usize]).sum()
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
