//! What flies, over made-up land: a field, a cliff, and a hall with a low roof.

mod made;

use glam::Vec3;
use made::{HERE, block, land};
use physics::{BOARD, Body, EYES, Rider, SHIP, TALL, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;
/// As one looks from behind at the horizon: 0.2 radians down.
const LEVEL: Vec3 = Vec3::new(0.0, -0.199, 0.98);

/// A field at 0, a cliff 60 m high from x = 40, and a hall round (-40, 0) whose roof is 3 m up.
fn zone() -> Touch {
    let mut all = block(Vec3::new(-90., -2., -90.), Vec3::new(90., 0., 90.));
    all.extend(block(Vec3::new(40., 0., -90.), Vec3::new(90., 60., 90.)));
    all.extend(block(Vec3::new(-60., 3., -20.), Vec3::new(-20., 4., 20.)));
    land(&all, false)
}
fn call(t: &Touch, feet: Vec3, velocity: Vec3) -> Option<Rider> {
    Rider::called(&SHIP, t, &HERE, (feet, velocity), 0.0)
}
fn go(t: &Touch, r: &mut Rider, wish: Wish, secs: f32) {
    for _ in 0..(secs / DT).round() as u32 {
        r.go(t, &HERE, wish, None, DT);
        assert!(is_free(t, r), "inside something at {}", r.ground());
    }
}
fn level(way: Vec3) -> Wish {
    Wish {
        way,
        look: LEVEL,
        ..Default::default()
    }
}
/// Its hull, a little smaller: three balls along the keel.
fn is_free(t: &Touch, r: &Rider) -> bool {
    let yaw = r.riding().yaw;
    let along = Vec3::new(yaw.sin(), 0.0, yaw.cos());
    [-1.5, 0.0, 1.5].into_iter().all(|k| {
        let at = r.ground() + along * k + Vec3::Y * 0.6;
        t.out_of(&HERE, &Body::ball(1.48), at).length() < 0.01
    })
}

#[test]
fn comes_under_who_stands_and_who_falls_but_not_into_a_hall() {
    let t = zone();
    let r = call(&t, Vec3::new(0., 0.01, 0.), Vec3::ZERO).expect("a ship");
    assert!(is_free(&t, &r) && r.feet().distance(Vec3::ZERO) < 2.0);
    let mut r = call(&t, Vec3::new(0., 50., 0.), Vec3::Y * -50.0).expect("a ship");
    go(&t, &mut r, level(Vec3::ZERO), 4.0);
    assert!(r.feet().y > 40.0, "it catches them: {}", r.feet());
    assert!(call(&t, Vec3::new(-40., 0.01, 0.), Vec3::ZERO).is_none());
}

#[test]
fn flies_as_one_looks_and_as_the_keys_say() {
    let t = zone();
    let start = Vec3::new(-10., 20., -80.);
    let fly = |wish: Wish, secs: f32| {
        let mut r = call(&t, start, Vec3::ZERO).expect("a ship");
        go(&t, &mut r, wish, secs);
        (r.feet() - start - Vec3::Y * 1.25, r.velocity())
    };
    let (by, v) = fly(level(Vec3::Z), 4.0);
    assert!((v.length() - 21.0).abs() < 0.1 && by.y.abs() < 0.01, "{v}");
    let fast = Wish {
        run: true,
        ..level(Vec3::Z)
    };
    assert!((fly(fast, 4.0).1.length() - 27.3).abs() < 0.1);
    let up = Wish {
        look: Vec3::new(0.0, 0.4, 0.9),
        ..level(Vec3::Z)
    };
    let (by, v) = fly(up, 4.0);
    assert!(by.y > 25.0 && v.y > 8.0, "{by} {v}");
    // On the spot, by the keys.
    let holds = Wish {
        holds: true,
        ..level(Vec3::ZERO)
    };
    let (by, v) = fly(holds, 3.0);
    assert!((v.y - 10.0).abs() < 0.1 && by.y > 25.0, "{v}");
    let sinks = Wish {
        up: -1.0,
        ..level(Vec3::ZERO)
    };
    // To the ground, and no further.
    let (by, _) = fly(sinks, 6.0);
    assert!(by.y < -19.0 && by.with_y(0.0).length() < 0.1, "{by}");
}

#[test]
fn goes_along_a_cliff_and_never_into_it() {
    let t = zone();
    let mut r = call(&t, Vec3::new(0., 20., -60.), Vec3::ZERO).expect("a ship");
    go(&t, &mut r, level(Vec3::new(0.7, 0.0, 0.7)), 7.0);
    assert!(r.feet().x < 40.0 && r.feet().z > -15.0, "{}", r.feet());
    // Straight at it she gets nowhere, and off again when told to.
    let mut r = call(&t, Vec3::new(20., 20., 0.), Vec3::ZERO).expect("a ship");
    go(&t, &mut r, level(Vec3::X), 8.0);
    assert!(r.feet().x < 40.0 && r.counts.freed == 0);
    go(&t, &mut r, level(-Vec3::X), 5.0);
    assert!(r.feet().x < 10.0, "{}", r.feet());
}

#[test]
fn keeps_between_the_clouds_and_the_end_of_the_sky() {
    let t = zone();
    let holds = Wish {
        holds: true,
        ..level(Vec3::ZERO)
    };
    let mut r = call(&t, Vec3::new(0., 210., 0.), Vec3::ZERO).expect("a ship");
    go(&t, &mut r, holds, 20.0);
    assert!((225.0..=230.5).contains(&r.feet().y), "{}", r.feet());
}

#[test]
fn who_gets_off_goes_up_a_little_and_lands_on_their_feet() {
    let t = zone();
    let mut r = call(&t, Vec3::new(0., 0.01, 0.), Vec3::ZERO).expect("a ship");
    go(&t, &mut r, level(Vec3::Z), 2.0);
    let (eyes, velocity) = r.gets_off(&t, &HERE);
    let feet = eyes - Vec3::Y * EYES;
    let body = Body::capsule(0.3, TALL);
    assert_eq!(
        t.out_of(&HERE, &body, feet + Vec3::Y * (TALL * 0.5)),
        Vec3::ZERO
    );
    assert!(velocity.y > 4.0 && velocity.z > 8.0, "{velocity}");
    let mut w = Walker::new(eyes, velocity);
    for _ in 0..180 {
        w.go(&t, &HERE, Wish::default(), DT);
    }
    assert!(w.stands_on().is_some() && w.feet().y.abs() < 0.05);
    // Whoever falls into the clouds later comes back to ground that they flew over.
    let home = r.home().expect("some ground");
    assert!(home.z > 5.0 && home.y < 0.1, "{home}");
}

#[test]
fn needs_room_and_the_hoverboard_does_not() {
    assert!(SHIP.needs_room() && !BOARD.needs_room());
}
