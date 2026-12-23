//! What a sudden turn shows while much is still waiting.

use stream::layout::mix;
use stream::meta::Placement;
use stream::pos::WorldPos;
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::{FOREST, Kind, World, Zone};
use stream::{Config, Sabotage, check};

fn world() -> World {
    let (mut zones, mut places) = (Vec::new(), Vec::new());
    for z in -5..=5 {
        for x in -5..=5 {
            zones.push(Zone::new(
                Kind {
                    near: true,
                    ..FOREST
                },
                mix(zones.len() as u64),
                0.3,
                650,
            ));
            places.push(Placement {
                origin: WorldPos::new(x, z, [0.0; 3]),
                content: zones.len() as u32 - 1,
            });
        }
    }
    World {
        places,
        zones,
        real: Vec::new(),
    }
}

/// Lands somewhere with nothing loaded, and turns right round once at least `queue` things wait. Returns the most pixels that the new
/// view is wrong by after each frame, and how many shapes are missing in it.
fn turn(world: &World, high: f32, queue: u32, sabotage: Sabotage) -> Vec<(f32, usize)> {
    let cfg = Config {
        sabotage,
        ..Config::laptop()
    };
    let mut rig = Rig::new(
        cfg,
        Net {
            bytes_per_s: 60.0e6,
            ..Net::local()
        },
        world,
        7,
    );
    rig.step = 1.0 / 60.0;
    let at = WorldPos::new(0, 0, [40.0, high, 60.0]);
    let mut frame = |z: f32, jump| {
        rig.brain.look([0.0, -0.1, z]);
        rig.frame(at, [0.0; 3], jump, &mut |f| f());
        rig.check().unwrap();
        (check::missing(&rig.brain), rig.brain.stats.queued)
    };
    frame(1.0, true);
    let mut waiting = 0;
    for _ in 0..6000 {
        waiting = waiting.max(frame(1.0, false).1);
        if waiting >= queue {
            break;
        }
    }
    println!("{high} m up: {waiting} waiting when it turns");
    assert!(waiting >= queue, "never more than {waiting} waiting");
    (0..120).map(|_| frame(-1.0, false).0).collect()
}

/// Frames until the picture is within so many pixels, and until nothing in it is missing.
fn frames(v: &[(f32, usize)]) -> [usize; 3] {
    let until = |done: &dyn Fn(&(f32, usize)) -> bool| {
        v.iter().rposition(|x| !done(x)).map_or(0, |k| k + 1)
    };
    [
        until(&|x| x.0 <= 4.0),
        until(&|x| x.0 <= 2.0),
        until(&|x| x.1 == 0),
    ]
}

/// It turns while a thousand things wait. Later it would show nothing: what is wrong by more than 4 pixels comes first
/// all round, so by the time that thousands wait it's there behind the camera too, whatever the order.
#[test]
fn a_sudden_turn_loads_what_is_seen_now() {
    let world = world();
    let mut all = [0; 2];
    for high in [2.0, 30.0, 100.0] {
        let [new, old] =
            [Sabotage::None, Sabotage::KeepOldOrder].map(|s| frames(&turn(&world, high, 1000, s)));
        println!(
            "  frames to 4 px, to 2 px, and to all in view: {new:?}, in the order of the old view {old:?}"
        );
        assert!(
            new[0] < old[0] && new[1] < old[1],
            "{high} m up: the order of the old view must do worse"
        );
        all = [all[0] + new[1], all[1] + old[1]];
    }
    assert!(all[0] * 10 < all[1] * 9, "{all:?} frames to 2 px");
}
