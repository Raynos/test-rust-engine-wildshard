//! Low steps as they are in the zones: sills, stairs and landings that aren't quite straight.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, floor, land};
use physics::{EYES, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;
/// The grid that `made` puts all points on.
const GRID: f32 = 1.0 / 128.0;

fn walks(t: &Touch, from: Vec3, way: Vec3, secs: f32) -> Walker {
    let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::ZERO);
    let wish = Wish {
        way,
        ..Default::default()
    };
    for _ in 0..(secs / DT).round() as u32 {
        w.go(t, &HERE, wish, DT);
    }
    w
}

/// A step across the way at `x`, `high` metres up from `low`. Its riser leans out towards the walker
/// by `lean` at the top.
fn step(x: f32, low: f32, high: f32, lean: f32) -> Vec<Tri> {
    let p = |x: f32, y: f32, z: f32| Vec3::new(x, y, z * 9.0);
    let top = low + high;
    let quad = |a: Vec3, b: Vec3, c: Vec3, d: Vec3| [[a, b, c], [a, c, d]];
    let list: Vec<Tri> = [
        quad(
            p(x, low - 1.0, -1.),
            p(x, low - 1.0, 1.),
            p(x - lean, top, 1.),
            p(x - lean, top, -1.),
        ),
        quad(
            p(x - lean, top, -1.),
            p(x - lean, top, 1.),
            p(x + 20.0, top, 1.),
            p(x + 20.0, top, -1.),
        ),
    ]
    .concat();
    list
}

#[test]
fn a_riser_that_leans_out_is_climbed() {
    for high in [0.2, 0.32, 0.41, 0.48] {
        for lean in [-2.0, -1.0, 0.0, 1.0, 2.0, 4.0] {
            let t = land(
                &[floor(0.0), step(3.0, 0.0, high, lean * GRID)].concat(),
                false,
            );
            for aside in [0.0, 0.1, 0.28] {
                let w = walks(&t, Vec3::ZERO, Vec3::new(1.0, 0.0, aside).normalize(), 1.5);
                assert!(
                    w.feet().x > 4.0,
                    "{high} m, leans {lean}/128, {aside} aside: {w:?}"
                );
            }
        }
    }
}

/// How long it takes to get past `x`, walking along x from `from`; None if it doesn't within `secs`.
fn time_to(t: &Touch, from: Vec3, x: f32, secs: f32) -> Option<f32> {
    let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::ZERO);
    let wish = Wish {
        way: Vec3::X,
        ..Default::default()
    };
    (1..(secs / DT) as u32).find_map(|i| {
        w.go(t, &HERE, wish, DT);
        (w.feet().x > x).then_some(i as f32 * DT)
    })
}

#[test]
fn a_flight_whose_risers_lean_out_is_climbed_at_the_same_speed() {
    let flight = |rise: f32, lean: f32| {
        let mut list = floor(0.0);
        for i in 0..12 {
            list.extend(step(3.0 + i as f32 * 0.4, i as f32 * rise, rise, lean));
        }
        land(&list, false)
    };
    for rise in [0.2, 0.32, 0.41] {
        let straight = time_to(&flight(rise, 0.0), Vec3::ZERO, 9.0, 6.0).expect("straight risers");
        let leaning = time_to(&flight(rise, GRID), Vec3::ZERO, 9.0, 6.0);
        let leaning = leaning.unwrap_or_else(|| panic!("{rise}: stopped on the flight"));
        assert!(
            (leaning - straight).abs() < 0.15,
            "{rise}: {leaning} s, not {straight}"
        );
        // The speed on the map is never more than on the level.
        assert!(straight > 9.0 / 5.0 && leaning > 9.0 / 5.0);
    }
}

#[test]
fn a_tread_that_juts_out_is_climbed() {
    // Slabs 6 cm thick that stand 3 cm over the riser below.
    let mut list = floor(0.0);
    for i in 0..6 {
        let (x, y) = (3.0 + i as f32 * 0.4, (i + 1) as f32 * 0.32);
        list.extend(block(
            Vec3::new(x, -1.0, -3.0),
            Vec3::new(20.0, y - 0.06, 3.0),
        ));
        list.extend(block(
            Vec3::new(x - 0.03, y - 0.06, -3.0),
            Vec3::new(20.0, y, 3.0),
        ));
    }
    let t = land(&list, false);
    assert!(time_to(&t, Vec3::ZERO, 7.0, 3.0).is_some());
}

#[test]
fn a_low_sill_under_a_lintel_is_climbed() {
    // A gate 2 m high over its sill: no room to be lifted by all it may climb.
    for lean in [0.0, GRID] {
        let lintel = block(Vec3::new(2.0, 2.32, -9.0), Vec3::new(9.0, 4.0, 9.0));
        let t = land(
            &[floor(0.0), step(3.0, 0.0, 0.32, lean), lintel].concat(),
            false,
        );
        assert!(time_to(&t, Vec3::ZERO, 6.0, 3.0).is_some(), "leans {lean}");
    }
}

#[test]
fn what_is_too_high_is_no_step_whatever_way_it_leans() {
    for lean in [-4.0, 0.0, 1.0, 4.0, 12.0] {
        let t = land(
            &[floor(0.0), step(3.0, 0.0, 0.62, lean * GRID)].concat(),
            false,
        );
        for aside in [0.0, 0.3, 1.0] {
            // Pushing straight against it they pull themselves up, see climbs.rs: until then it stops
            // them, and slantwise always.
            let mut w = Walker::new(Vec3::Y * EYES, Vec3::ZERO);
            let wish = Wish {
                way: Vec3::new(1.0, 0.0, aside).normalize(),
                ..Default::default()
            };
            for _ in 0..120 {
                w.go(&t, &HERE, wish, DT);
                if w.climbing().is_some() {
                    assert!(aside < 0.5, "leans {lean}: {w:?}");
                    break;
                }
                assert!(w.feet().y < 0.02 && w.feet().x < 3.0, "leans {lean}: {w:?}");
            }
        }
    }
    // A railing 0.9 m high with a bar 0.4 m up, that one can't stand on.
    let bar = |y: f32| block(Vec3::new(3.0, y - 0.04, -9.0), Vec3::new(3.04, y, 9.0));
    let t = land(&[floor(0.0), bar(0.4), bar(0.9)].concat(), false);
    let w = walks(&t, Vec3::ZERO, Vec3::X, 4.0);
    assert!(w.feet().x < 3.0 && w.feet().y < 0.02, "{w:?}");
    // A cliff that leans out, in ledges of 5 cm, each 0.4 m above the last.
    let mut list = floor(0.0);
    for i in 0..8 {
        let y = i as f32 * 0.4;
        list.extend(block(
            Vec3::new(3.0 + i as f32 * 0.05, y - 0.5, -9.0),
            Vec3::new(20.0, y + 0.4, 9.0),
        ));
    }
    let w = walks(&land(&list, false), Vec3::ZERO, Vec3::X, 4.0);
    assert!(w.feet().y < 0.5, "{w:?}");
}

#[test]
fn leaning_on_a_step_too_high_it_stands_still() {
    // With no room to stand on it.
    let lintel = block(Vec3::new(3.0, 2.0, -9.0), Vec3::new(9.0, 4.0, 9.0));
    let t = land(
        &[floor(0.0), step(3.0, 0.0, 0.6, GRID), lintel].concat(),
        false,
    );
    let mut w = walks(&t, Vec3::ZERO, Vec3::X, 2.0);
    let at = w.feet();
    let wish = Wish {
        way: Vec3::X,
        ..Default::default()
    };
    for _ in 0..240 {
        w.go(&t, &HERE, wish, DT);
        assert!(w.feet().distance(at) < 0.002, "{at} {w:?}");
    }
}

#[test]
fn a_kerb_in_front_of_a_sill_is_climbed() {
    // As before the vault in Cratefall: a kerb 0.14 m high, and 0.15 m behind its edge a sill, both
    // higher than the ground by less than one climbs.
    for (kerb, sill) in [(0.14, 0.32), (0.17, 0.34), (0.3, 0.48)] {
        for aside in [0.0, 0.1, 0.28] {
            let list = [
                floor(0.0),
                block(Vec3::new(3.0, -0.2, -9.0), Vec3::new(3.3, kerb, 9.0)),
                block(Vec3::new(3.15, -1.0, -9.0), Vec3::new(20.0, sill, 9.0)),
            ];
            let t = land(&list.concat(), false);
            let w = walks(&t, Vec3::ZERO, Vec3::new(1.0, 0.0, aside).normalize(), 1.5);
            assert!(w.feet().x > 5.0, "{kerb} {sill} {aside}: {w:?}");
        }
    }
}

#[test]
fn two_flights_side_by_side_are_climbed_on_the_edge_between_them() {
    // As on the stair in Signal Dunes: the steps of one flight are higher than the
    // other's, and a wall stands beside each.
    let mut list = floor(0.0);
    for i in 0..12 {
        let (x, y) = (3.0 + i as f32 * 0.4, (i + 1) as f32 * 0.32);
        list.extend(block(Vec3::new(x, -1.0, -2.0), Vec3::new(20.0, y, 0.0)));
        list.extend(block(
            Vec3::new(x, -1.0, 0.0),
            Vec3::new(20.0, y + 0.15, 2.0),
        ));
    }
    let wall = |z: f32| {
        let p = |x: f32, y: f32| Vec3::new(x, y, z + x * 0.004 * z.signum());
        [
            [p(-9.0, -1.0), p(20.0, -1.0), p(20.0, 9.0)],
            [p(-9.0, -1.0), p(20.0, 9.0), p(-9.0, 9.0)],
        ]
    };
    list.extend(wall(-2.0));
    list.extend(wall(2.0));
    list.extend(wall(2.0).map(|[a, b, c]| [a, c, b]));
    list.extend(wall(-2.0).map(|[a, b, c]| [a, c, b]));
    let t = land(&list, false);
    for z in [-1.69, -1.0, -0.35, -0.25, -0.1, 0.0, 0.1, 0.25, 1.0, 1.69] {
        let time = time_to(&t, Vec3::new(0.0, 0.0, z), 8.5, 5.0);
        assert!(time.is_some_and(|t| t > 1.7 && t < 2.6), "{z}: {time:?}");
    }
}
