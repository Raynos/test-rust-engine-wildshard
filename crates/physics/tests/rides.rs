//! Somebody on a hoverboard in small made-up zones.

mod made;

use glam::Vec3;
use made::{HERE, block, floor, land, road};
use physics::{HOVERS, Rider, TALL, Touch, Wish};
use std::f32::consts::FRAC_PI_2;

const DT: f32 = 1.0 / 60.0;

/// At `at`, looking along +x.
fn on(at: Vec3) -> Rider {
    Rider::new(at, Vec3::ZERO, FRAC_PI_2)
}
fn ride(way: Vec3) -> Wish {
    Wish {
        way,
        ..Default::default()
    }
}
/// Goes on for so many seconds over dry land, and gives the greatest height that it had.
fn go(t: &Touch, r: &mut Rider, wish: Wish, secs: f32) -> f32 {
    let mut most = f32::MIN;
    for i in 0..(secs / DT).round() as u32 {
        let jump = wish.jump && i == 0;
        r.go(t, &HERE, Wish { jump, ..wish }, None, DT);
        most = most.max(r.feet().y);
    }
    most
}
fn speed(r: &Rider) -> f32 {
    r.velocity().with_y(0.0).length()
}

#[test]
fn hovers_and_is_twice_as_fast_on_a_road() {
    for (t, top) in [
        (land(&floor(0.0), false), 20.0),
        (road(&floor(0.0)), physics::FASTEST),
    ] {
        let mut r = on(Vec3::new(-95.0, 0.5, 0.0));
        go(&t, &mut r, Wish::default(), 0.5);
        assert!((r.feet().y - HOVERS).abs() < 0.03, "at {}", r.feet());
        assert!(r.rides() && speed(&r) < 0.01);
        go(&t, &mut r, ride(Vec3::X), 3.5);
        assert!((speed(&r) - top).abs() < 0.5, "{} m/s", speed(&r));
        assert!((r.feet().y - HOVERS).abs() < 0.05, "at {}", r.feet());
        // Against the way it goes, it brakes before it turns.
        go(&t, &mut r, ride(Vec3::NEG_X), 0.4);
        assert!(speed(&r) < top - 5.0 && r.velocity().x > 0.0);
        go(&t, &mut r, ride(Vec3::NEG_X), 3.0);
        assert!(r.velocity().x < -5.0, "{}", r.velocity());
    }
}

#[test]
fn a_thin_wall_stops_it_at_full_speed_from_any_side() {
    let mut list = floor(0.0);
    list.extend(block(
        Vec3::new(30.0, 0.0, -99.0),
        Vec3::new(30.05, 6.0, 99.0),
    ));
    let t = road(&list);
    for k in -5..=5 {
        let a = k as f32 * 0.25;
        let way = Vec3::new(a.cos(), 0.0, a.sin());
        let start = Vec3::new(-30.0, 0.5, -50.0 * a.sin());
        let mut r = Rider::new(start, way * 40.0, 0.0);
        for i in 0..240 {
            // Now and then it jumps against it.
            let jump = i % 50 == 40;
            r.go(
                &t,
                &HERE,
                Wish {
                    way,
                    run: false,
                    jump,
                    ..Default::default()
                },
                None,
                DT,
            );
            assert!(r.feet().x < 29.75, "{a}, {i}: at {}", r.feet());
        }
        // The nose is out of it, too.
        go(&t, &mut r, ride(Vec3::X), 1.5);
        assert!(r.feet().x < 29.5, "{a}: at {}", r.feet());
    }
}

#[test]
fn glides_over_steps_and_up_a_slope_but_slower() {
    let mut list = floor(0.0);
    // Stairs of 20 cm each 30 cm.
    for k in 0..15 {
        let x = k as f32 * 0.3;
        list.extend(block(
            Vec3::new(x, 0.0, -4.0),
            Vec3::new(20.0, 0.2 * (k + 1) as f32, 4.0),
        ));
    }
    let t = land(&list, false);
    let mut r = on(Vec3::new(-20.0, 0.5, 0.0));
    go(&t, &mut r, ride(Vec3::X), 3.0);
    assert!(
        r.feet().x > 5.0 && r.feet().y > 3.0,
        "it is at {}",
        r.feet()
    );

    let p = |x: f32, z: f32| Vec3::new(x, x * 0.7, z);
    let slope = [
        [p(0., -9.), p(0., 9.), p(60., 9.)],
        [p(0., -9.), p(60., 9.), p(60., -9.)],
    ];
    let t = land(&slope, false);
    let mut r = on(Vec3::new(3.0, 3.0, 0.0));
    go(&t, &mut r, ride(Vec3::X), 3.0);
    assert!((5.0..12.0).contains(&speed(&r)), "{} m/s", speed(&r));
    assert!(r.rides() && r.feet().y - r.feet().x * 0.7 < 1.0);
}

#[test]
fn jumps_twice_and_no_more() {
    let t = land(&floor(0.0), false);
    let mut r = on(Vec3::Y * 0.5);
    go(&t, &mut r, Wish::default(), 1.0);
    let jump = Wish {
        jump: true,
        ..Default::default()
    };
    let once = go(&t, &mut r, jump, 1.5) - HOVERS;
    assert!((1.4..2.1).contains(&once), "{once} m");
    assert!(r.rides());
    go(&t, &mut r, jump, 0.3);
    let twice = go(&t, &mut r, jump, 0.2);
    go(&t, &mut r, jump, 0.1);
    assert!(twice > 2.0 && r.velocity().y < 4.0, "a third jump");
}

#[test]
fn hovers_over_water_and_comes_out_on_the_shore() {
    // The sea is 0 up, its ground 20 m down, and land begins at x = 20, a metre above.
    let mut list = floor(-20.0);
    list.extend(block(
        Vec3::new(20.0, -20.0, -90.0),
        Vec3::new(90.0, 0.6, 90.0),
    ));
    let t = land(&list, false);
    let mut r = on(Vec3::new(-40.0, 1.0, 0.0));
    let mut lowest = f32::MAX;
    for _ in 0..300 {
        r.go(&t, &HERE, ride(Vec3::X), Some(0.0), DT);
        lowest = lowest.min(r.feet().y);
    }
    assert!(lowest > 0.2, "it sank to {lowest}");
    assert!(
        r.feet().x > 30.0 && r.feet().y > 0.9,
        "it is at {}",
        r.feet()
    );
}

#[test]
fn stops_before_what_is_not_here_yet() {
    // Nothing has come but the tables of the zone in the middle.
    let t = road(&floor(0.0));
    let near = [
        HERE[0],
        physics::Near {
            zone: 9,
            at: Vec3::X * format::GROUND_CELL,
        },
    ];
    let edge = format::GROUND_CELL * 0.4;
    let mut r = Rider::new(Vec3::new(edge - 60.0, 0.5, 0.0), Vec3::X * 40.0, FRAC_PI_2);
    for _ in 0..600 {
        r.go(&t, &near, ride(Vec3::X), Some(0.0), DT);
    }
    assert!(r.feet().x < edge + 0.5, "it went on to {}", r.feet());
    assert!(r.feet().x > edge - 30.0, "it stopped at {}", r.feet());
}

#[test]
fn may_count_from_another_place() {
    let t = land(&floor(0.0), false);
    let mut r = on(Vec3::Y * 0.5);
    go(&t, &mut r, ride(Vec3::X), 1.0);
    let by = Vec3::new(562.5, 0.0, 0.0);
    let before = r.feet();
    r.shift(by);
    assert!((r.feet() + by).distance(before) < 1e-3);
}

#[test]
fn keeps_its_head_out_of_a_slanted_slab() {
    // It faces up and hangs at head height: the middle of the body is behind its plane.
    let mut list = floor(0.0);
    let p = |x: f32, z: f32| Vec3::new(x, 3.0 - (x - 5.0) * 0.5, z);
    list.extend([
        [p(2., -9.), p(2., 9.), p(8., 9.)],
        [p(2., -9.), p(8., 9.), p(8., -9.)],
    ]);
    let t = land(&list, false);
    let mut r = on(Vec3::new(-5.0, 0.5, 0.0));
    for _ in 0..240 {
        let before = r.feet() + Vec3::Y * (TALL - 0.3);
        r.go(&t, &HERE, ride(Vec3::X), None, DT);
        let by = r.feet() + Vec3::Y * (TALL - 0.3) - before;
        let hit = t.sweep(&HERE, &physics::Body::ball(0.01), before, by);
        assert!(by.length() < 1e-4 || hit.is_none(), "at {}", r.feet());
    }
}

#[test]
fn hops_back_when_it_is_stuck() {
    // It is pushed into the corner of a narrow yard, and held there.
    let mut list = floor(0.0);
    for (min, max) in [
        ([5.0, 0.0, -9.0], [6.0, 5.0, 9.0]),
        ([-9.0, 0.0, 1.0], [6.0, 5.0, 2.0]),
        ([-9.0, 0.0, -2.0], [6.0, 5.0, -1.0]),
    ] {
        list.extend(block(Vec3::from(min), Vec3::from(max)));
    }
    let t = land(&list, false);
    let mut r = on(Vec3::new(-5.0, 0.5, 0.0));
    go(&t, &mut r, ride(Vec3::X), 1.5);
    let corner = r.feet();
    let (mut up, mut back) = (0.0_f32, 0.0_f32);
    for _ in 0..150 {
        r.go(&t, &HERE, ride(Vec3::X), None, DT);
        up = up.max(r.feet().y);
        back = back.max(corner.x - r.feet().x);
    }
    assert!(
        corner.x > 3.0 && up > 1.0 && back > 0.5,
        "{corner} {up} {back}"
    );
    // Who lets go is left alone.
    go(&t, &mut r, Wish::default(), 2.0);
    let still = r.feet();
    assert!(go(&t, &mut r, Wish::default(), 4.0) < 0.6);
    assert!(r.feet().distance(still) < 0.1);
}

/// How deep a place is in a box, seen from above.
fn deep(at: Vec3, min: Vec3, max: Vec3) -> f32 {
    let to = [at.x - min.x, max.x - at.x, at.z - min.z, max.z - at.z];
    to.into_iter().fold(f32::MAX, f32::min)
}

#[test]
fn does_not_creep_into_the_corner_of_a_pier() {
    let (min, max) = (Vec3::new(2.68, 0.0, 6.67), Vec3::new(3.98, 6.0, 8.37));
    let mut list = floor(0.0);
    list.extend(block(min, max));
    let t = road(&list);
    let corner = Vec3::new(min.x, 0.5, min.z);
    let mut worst = (f32::MIN, 0.0, 0.0, 0.0, Vec3::ZERO);
    for k in 0..48 {
        let a = k as f32 * std::f32::consts::TAU / 48.0;
        let way = Vec3::new(a.sin(), 0.0, a.cos());
        let side = Vec3::new(way.z, 0.0, -way.x);
        for speed in [3.0, 20.0, 40.0] {
            for off in -4..=4 {
                let off = off as f32 * 0.09;
                let start = corner - way * (4.0 + speed * 0.3) + side * off;
                if deep(start, min, max) > -0.4 {
                    continue;
                }
                let mut r = Rider::new(start, way * speed, a);
                for i in 0..240 {
                    // It keeps heading for the corner, and jumps at it.
                    let to = (corner - r.feet()).with_y(0.0);
                    let way = if i % 90 < 60 {
                        to.normalize_or(way)
                    } else {
                        way
                    };
                    let jump = i % 77 == 30;
                    r.go(
                        &t,
                        &HERE,
                        Wish {
                            way,
                            run: false,
                            jump,
                            ..Default::default()
                        },
                        None,
                        DT,
                    );
                    let d = deep(r.feet(), min, max);
                    if d > worst.0 && r.feet().y < 6.0 {
                        worst = (d, a, speed, off, r.feet());
                    }
                }
            }
        }
    }
    // The body is 0.3 thick, so its middle stays away from every side.
    assert!(worst.0 < -0.2, "{worst:?}");
}

/// Whoever goes on steering into a wall slides along it: they lose what points into it, and no more.
#[test]
fn slides_along_a_wall_that_it_is_steered_into() {
    // The wall is at x = 0 and faces -x, once smooth, and once like rock: every 2 m its face turns by 11 degrees.
    let smooth = vec![[0.0, -200.0], [0.0, 200.0]];
    let rough: Vec<_> = (-100..=100)
        .map(|i: i32| [0.4 * i.rem_euclid(2) as f32, i as f32 * 2.0])
        .collect();
    for (name, line) in [("smooth", smooth), ("rough", rough)] {
        let mut list = Vec::new();
        for x in [-200.0, -100.0] {
            for z in [-200.0, 0.0] {
                let [a, b] = [Vec3::new(x, 0.0, z), Vec3::new(x + 101.0, 0.0, z + 200.0)];
                let [c, d] = [Vec3::new(a.x, 0.0, b.z), Vec3::new(b.x, 0.0, a.z)];
                list.extend([[a, c, b], [a, b, d]]);
            }
        }
        for w in line.windows(2) {
            let [a, b] = [w[0], w[1]].map(|[x, z]| Vec3::new(x, -1.0, z));
            let up = Vec3::Y * 9.0;
            list.extend([[a, b, b + up], [a, b + up, a + up]]);
        }
        let t = land(&list, false);
        for angle in [10.0f32, 20.0, 30.0, 45.0, 60.0] {
            let (into, along) = angle.to_radians().sin_cos();
            let way = Vec3::new(into, 0.0, along);
            let at = Vec3::new(-4.0 * into - 1.0, HOVERS, -190.0);
            let mut r = Rider::new(at, way * 20.0, way.x.atan2(way.z));
            let mut least = f32::MAX;
            for _ in 0..360 {
                r.go(&t, &HERE, ride(way), None, DT);
                least = least.min(r.velocity().z);
                assert!(
                    r.feet().x < 0.4,
                    "{name} {angle}: through it at {}",
                    r.feet()
                );
            }
            let part = if name == "smooth" { 0.85 } else { 0.6 };
            let keeps = 20.0 * along * part;
            assert!(
                least > keeps,
                "{name} {angle}: {least} m/s of {}",
                20.0 * along
            );
            assert_eq!(r.counts.freed + r.counts.rescued, 0, "{name} {angle}");
        }
    }
}
