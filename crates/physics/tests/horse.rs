//! Somebody on a horse, a camel, a boar or an elk, in small made-up zones.

mod made;

use glam::Vec3;
use made::{HERE, block, floor, land};
use physics::{BOAR, CAMEL, ELK, HORSE, Mount, Rider, Touch, Wish};
use std::f32::consts::FRAC_PI_2;
use std::ops::Range;

const DT: f32 = 1.0 / 60.0;

/// At `at`, looking along +x.
fn on(at: Vec3) -> Rider {
    on_a(&HORSE, at)
}
fn on_a(mount: &'static Mount, at: Vec3) -> Rider {
    Rider::on(mount, at, Vec3::ZERO, FRAC_PI_2)
}
fn ride(way: Vec3, run: bool) -> Wish {
    Wish {
        way,
        run,
        ..Default::default()
    }
}
/// Goes on for so many seconds, and gives the least and the greatest height of his hooves.
fn go(t: &Touch, r: &mut Rider, wish: Wish, water: Option<f32>, secs: f32) -> [f32; 2] {
    let mut seen = [f32::MAX, f32::MIN];
    for i in 0..(secs / DT).round() as u32 {
        let jump = wish.jump && i == 0;
        r.go(t, &HERE, Wish { jump, ..wish }, water, DT);
        seen = [seen[0].min(r.ground().y), seen[1].max(r.ground().y)];
    }
    seen
}
fn speed(r: &Rider) -> f32 {
    r.velocity().with_y(0.0).length()
}

#[test]
fn has_four_paces_and_stands_still_with_hands_off() {
    let t = land(&floor(0.0), false);
    for (push, run, pace) in [
        (0.2, false, 1.9),
        (0.6, false, 4.4),
        (1.0, false, 8.6),
        (1.0, true, 14.8),
    ] {
        let mut r = on(Vec3::new(-90.0, 0.5, 0.0));
        go(&t, &mut r, ride(Vec3::X * push, run), None, 4.0);
        assert!(
            (speed(&r) - pace).abs() < 0.05,
            "{} m/s, not {pace}",
            speed(&r)
        );
        assert!(
            r.rides() && r.ground().y.abs() < 0.03,
            "hooves at {}",
            r.ground()
        );
        go(&t, &mut r, Wish::default(), None, 3.0);
        assert!(speed(&r) < 0.01);
    }
}

#[test]
fn jumps_a_fence_once() {
    let mut list = floor(0.0);
    list.extend(block(Vec3::new(0.0, 0.0, -9.0), Vec3::new(0.2, 1.0, 9.0)));
    let t = land(&list, false);
    // 14 m of run up at a canter, then over it.
    let mut r = on(Vec3::new(-20.0, 0.5, 0.0));
    while r.feet().x < -3.6 {
        r.go(&t, &HERE, ride(Vec3::X, false), None, DT);
    }
    let over = Wish {
        jump: true,
        ..ride(Vec3::X, false)
    };
    let [_, high] = go(&t, &mut r, over, None, 1.5);
    assert!((1.1..1.5).contains(&high), "{high} m high");
    assert!(r.feet().x > 2.0 && r.rides(), "at {}", r.feet());
    // In the air there is nothing to jump from.
    go(&t, &mut r, over, None, 0.4);
    go(&t, &mut r, over, None, DT);
    assert!(r.velocity().y < 1.0, "a second jump: {}", r.velocity());
}

#[test]
fn his_head_stays_out_of_a_wall_and_steps_go_by_under_him() {
    let mut list = floor(0.0);
    list.extend(block(
        Vec3::new(30.0, 0.0, -90.0),
        Vec3::new(31.0, 6.0, 90.0),
    ));
    // A bank of 35 cm on the way.
    list.extend(block(
        Vec3::new(-5.0, 0.0, -90.0),
        Vec3::new(5.0, 0.35, 90.0),
    ));
    let t = land(&list, false);
    let mut r = on(Vec3::new(-40.0, 0.5, 0.0));
    let [low, high] = go(&t, &mut r, ride(Vec3::X, true), None, 9.0);
    assert!(
        low > -0.1 && (0.3..0.75).contains(&high),
        "hooves from {low} to {high}"
    );
    // At the wall he shies back a little now and then.
    assert!((26.0..28.8).contains(&r.feet().x), "at {}", r.feet());
    // And he comes away from it.
    go(&t, &mut r, ride(Vec3::NEG_X, false), None, 4.0);
    assert!(r.feet().x < 20.0, "at {}", r.feet());
}

/// Steps from x = 4 on, so high and so deep each, and level ground behind the last.
fn steps(rise: f32, tread: f32, count: u32) -> Touch {
    let mut all = floor(0.0);
    for i in 0..count {
        let from = Vec3::new(4.0 + i as f32 * tread, -1.0, -30.0);
        all.extend(block(from, Vec3::new(60.0, (i + 1) as f32 * rise, 30.0)));
    }
    land(&all, false)
}

#[test]
fn every_beast_gets_up_the_stairs_that_somebody_on_foot_gets_up() {
    for mount in [&HORSE, &CAMEL, &BOAR, &ELK] {
        // 17, 31, 39, 45 and 48 degrees, straight on and askew, from rest and close by.
        for (rise, tread) in [(0.12, 0.4), (0.17, 0.28), (0.2, 0.25), (0.3, 0.3), (0.45, 0.4)] {
            let t = steps(rise, tread, 24);
            for (x, askew) in [(1.0f32, 0.0f32), (1.0, 20.0), (1.0, -35.0), (3.0, 0.0)] {
                let (z, x_) = askew.to_radians().sin_cos();
                let way = Vec3::new(x_, 0.0, z);
                let mut r = on_a(mount, Vec3::new(x, 0.5, -z * 6.0));
                go(&t, &mut r, ride(way, false), None, 4.0);
                go(&t, &mut r, Wish::default(), None, 1.0);
                let (high, top) = (r.ground().y, 24.0 * rise);
                assert!(
                    (high - top).abs() < 0.05,
                    "number {} stands at {high} of {top}, steps of {rise} by {tread}, {askew} askew",
                    mount.number
                );
            }
        }
    }
}

#[test]
fn no_beast_gets_up_a_wall_or_steps_that_are_too_high() {
    for mount in [&HORSE, &CAMEL, &BOAR, &ELK] {
        // A wall, one behind a step, one behind two, and steps of 0.7 m.
        let wall = |x: f32, high: f32| {
            block(Vec3::new(x, -1.0, -9.0), Vec3::new(60.0, high, 9.0))
        };
        for (what, all) in [
            ("a wall", wall(5.0, 0.9)),
            ("a step", [wall(5.0, 0.3), wall(5.5, 1.3)].concat()),
            (
                "two steps",
                [wall(5.0, 0.4), wall(5.4, 0.8), wall(5.8, 2.5)].concat(),
            ),
            (
                "high steps",
                (0..8).flat_map(|i| wall(5.0 + i as f32 * 0.7, (i + 1) as f32 * 0.7)).collect(),
            ),
        ] {
            let t = land(&[floor(0.0), all].concat(), false);
            for run in [false, true] {
                let mut r = on_a(mount, Vec3::new(-10.0, 0.5, 0.0));
                let [_, high] = go(&t, &mut r, ride(Vec3::X, run), None, 6.0);
                assert!(high < 0.85, "number {} is at {high} behind {what}", mount.number);
            }
        }
    }
}

#[test]
fn wades_to_the_belly_and_turns_back() {
    // A beach: dry up to x = 0, then a metre down on six.
    let p = |x: f32, z: f32| Vec3::new(x, -x / 6.0, z);
    let beach = [
        [p(-60., -60.), p(-60., 60.), p(60., 60.)],
        [p(-60., -60.), p(60., 60.), p(60., -60.)],
    ];
    let t = land(&beach, false);
    for run in [false, true] {
        let mut r = on(Vec3::new(-20.0, 4.0, 0.0));
        go(&t, &mut r, ride(Vec3::X, run), Some(0.0), 8.0);
        assert!((2.0..6.2).contains(&r.feet().x), "stopped at {}", r.feet());
        assert!(
            r.ground().y > -1.1 && speed(&r) < 0.3,
            "{} at {} m/s",
            r.ground(),
            speed(&r)
        );
        go(&t, &mut r, ride(Vec3::NEG_X, run), Some(0.0), 4.0);
        assert!(r.feet().x < -5.0, "he doesn't come out: {}", r.feet());
    }
    // Whoever falls into deep water floats, and gets out.
    let mut r = on(Vec3::new(30.0, 2.0, 0.0));
    go(&t, &mut r, Wish::default(), Some(0.0), 3.0);
    assert!((r.ground().y + 1.0).abs() < 0.1, "at {}", r.ground());
    go(&t, &mut r, ride(Vec3::NEG_X, false), Some(0.0), 9.0);
    assert!(r.feet().x < 0.0, "he stays in the water: {}", r.feet());
}

#[test]
fn a_camel_a_boar_and_an_elk_have_their_own_four_paces_and_jumps() {
    paces_and_jumps(&CAMEL, 0.9..1.4, 0.05);
    // From twice the height he comes down faster, and the spring gives a little more.
    paces_and_jumps(&BOAR, 2.1..2.7, 0.08);
    paces_and_jumps(&ELK, 1.8..2.3, 0.08);
}
fn paces_and_jumps(mount: &'static Mount, height: Range<f32>, gives: f32) {
    let t = land(&floor(0.0), false);
    let pushes = [(0.2, false), (0.6, false), (1.0, false), (1.0, true)];
    for ((push, run), pace) in pushes.into_iter().zip(mount.paces.unwrap()) {
        let mut r = on_a(mount, Vec3::new(-90.0, 0.5, 0.0));
        go(&t, &mut r, ride(Vec3::X * push, run), None, 5.0);
        assert!((speed(&r) - pace).abs() < 0.05, "{} not {pace}", speed(&r));
        assert!(r.rides() && r.ground().y.abs() < 0.03);
        let jump = Wish {
            jump: true,
            ..ride(Vec3::X * push, run)
        };
        let [low, high] = go(&t, &mut r, jump, None, 2.0);
        assert!(low > -gives && height.contains(&high), "{low} to {high} m");
        go(&t, &mut r, Wish::default(), None, 4.0);
        assert!(speed(&r) < 0.01);
    }
}
