//! What flies, over made-up land: a field, a cliff, and a hall with a low roof.

mod made;

use glam::{Quat, Vec3};
use made::{HERE, block, land};
use physics::mover::Pose;
use physics::{
    ADRIFT, BOARD, Body, EYES, Rider, Riding, SHIP, Touch, Walker, Winds, Wish, ship_deck,
};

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
/// Its hull, its fans and its sail, a little smaller: balls in a row, each solid by itself.
fn is_free(t: &Touch, r: &Rider) -> bool {
    let hull = SHIP.hull.expect("a hull");
    let yaw = r.riding().yaw;
    let along = Vec3::new(yaw.sin(), 0.0, yaw.cos());
    let left = Vec3::new(yaw.cos(), 0.0, -yaw.sin());
    let row = |middle: Vec3, half: Vec3, wide: f32| {
        (-4..=4).all(|k| {
            let at = r.ground() + middle + half * (k as f32 / 4.0);
            t.out_of(&HERE, &Body::ball(wide - 0.02), at).length() < 0.01
        })
    };
    row(Vec3::Y * hull.above, along * hull.long, hull.radius)
        && hull.spars.iter().all(|s| {
            let middle = along * s.ahead + Vec3::Y * s.above;
            row(middle, left * s.across + along * s.along, s.radius)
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

    // A zone says how far up its own air goes, and down.
    let mut t = zone();
    t.put_winds(HERE[0].zone, Winds::read("winds 1\nair here 40 560\n").expect("its air"));
    go(&t, &mut r, holds, 60.0);
    assert!((555.0..=560.5).contains(&r.feet().y), "{}", r.feet());
    let sinks = Wish {
        up: -1.0,
        ..level(Vec3::ZERO)
    };
    go(&t, &mut r, sinks, 90.0);
    assert!((39.5..=45.0).contains(&r.feet().y), "{}", r.feet());
}

/// One page with somebody who left the helm, or never had it, and the ship that goes on without them.
struct Aboard {
    touch: Touch,
    ship: Rider,
    walker: Walker,
    seconds: f64,
}
const OWN: u16 = 7;
fn pose(r: &Rider) -> Pose {
    let Riding { yaw, face, .. } = r.riding();
    // As it is shown: its bow goes up with it, and it leans into the curve.
    let lean = Quat::from_rotation_z(r.riding().bank * 0.6 * r.riding().speed);
    Pose {
        pos: r.ground(),
        turn: Quat::from_rotation_arc(Vec3::Y, face) * Quat::from_rotation_y(yaw) * lean,
    }
}
impl Aboard {
    /// Whoever had the helm lets go of it.
    fn let_go(mut touch: Touch, ship: Rider) -> Aboard {
        let (eyes, velocity) = ship.gets_off(&touch, &HERE).expect("room");
        touch.set_time(0.0);
        touch.put_ship(OWN, 0.0, pose(&ship));
        let walker = Walker::new(eyes, velocity).with_home(ship.home());
        let walker = walker.with_ride(ship.ride());
        Aboard {
            touch,
            ship,
            walker,
            seconds: 0.0,
        }
    }
    /// `helm`: what somebody else steers. `wish`: where those on the deck go.
    fn go(&mut self, helm: Wish, wish: Wish, secs: f32) {
        for _ in 0..(secs / DT).round() as u32 {
            self.seconds += DT as f64;
            self.touch.set_time(self.seconds);
            self.ship.go(&self.touch, &HERE, helm, None, DT);
            (self.touch).put_ship(OWN, self.seconds, pose(&self.ship));
            self.walker.go(&self.touch, &HERE, wish, DT);
        }
    }
    /// Where they stand on it, by its own axes.
    fn on_deck(&self) -> Vec3 {
        let p = pose(&self.ship);
        p.turn.inverse() * (self.walker.eyes() - Vec3::Y * EYES - p.pos)
    }
}

#[test]
fn who_lets_go_of_the_helm_stands_on_the_deck_and_the_ship_comes_to_rest() {
    let t = zone();
    let mut r = call(&t, Vec3::new(-10., 20., -80.), Vec3::ZERO).expect("a ship");
    go(&t, &mut r, level(Vec3::Z), 3.0);
    let mut a = Aboard::let_go(t, r);
    let start = a.ship.feet();
    a.go(ADRIFT, Wish::default(), 6.0);
    assert!(a.ship.velocity().length() < 0.01, "{}", a.ship.velocity());
    let by = a.ship.feet() - start;
    assert!((5.0..40.0).contains(&by.z) && by.y.abs() < 0.1, "{by}");
    let at = a.on_deck();
    assert!(a.walker.rides_along(), "they are at {at}");
    assert!((at - Vec3::Y * 0.3).length() < 0.22, "{at}");
    // It hovers there for as long as one likes.
    let start = a.ship.feet();
    a.go(ADRIFT, Wish::default(), 60.0);
    assert!(a.ship.feet().distance(start) < 0.01);
}

#[test]
fn others_ride_along_through_curves_and_climbs() {
    let t = zone();
    let r = call(&t, Vec3::new(-10., 20., -40.), Vec3::ZERO).expect("a ship");
    let mut a = Aboard::let_go(t, r);
    a.go(ADRIFT, Wish::default(), 0.5);
    let start = a.on_deck();
    for (i, secs) in [1.0, 2.0, 1.5, 2.0, 1.0].into_iter().enumerate() {
        let round = i as f32 * 1.9;
        let helm = Wish {
            run: i % 2 == 0,
            holds: i % 3 == 1,
            ..level(Vec3::new(round.sin(), 0.0, round.cos()))
        };
        a.go(helm, Wish::default(), secs);
        let at = a.on_deck();
        assert!(a.walker.rides_along(), "{at} after {i}");
        assert!(at.distance(start) < 0.12, "{at}, and before {start}");
    }
    assert!(a.ship.velocity().length() > 5.0);
    // On the deck one walks as on the ground, and its sides hold them.
    let ahead = a.ship.riding().yaw;
    let aside = Vec3::new(ahead.cos(), 0.0, -ahead.sin());
    let walks = Wish {
        way: aside,
        ..Default::default()
    };
    a.go(ADRIFT, walks, 0.6);
    let at = a.on_deck();
    assert!(a.walker.rides_along() && at.x > 0.3 && at.x < 1.0, "{at}");
}

#[test]
fn one_jumps_off_onto_an_island_and_the_ship_stays_there() {
    let t = zone();
    // Beside the cliff's edge, a little higher than its top.
    let mut r = call(&t, Vec3::new(30., 60., 0.), Vec3::ZERO).expect("a ship");
    go(&t, &mut r, level(Vec3::ZERO), 0.5);
    let mut a = Aboard::let_go(t, r);
    a.go(ADRIFT, Wish::default(), 1.0);
    let there = a.ship.feet();
    let jumps = Wish {
        way: Vec3::X,
        run: true,
        jump: true,
        ..Default::default()
    };
    let runs = Wish {
        jump: false,
        ..jumps
    };
    a.go(ADRIFT, runs, 0.15);
    a.go(ADRIFT, jumps, DT);
    a.go(ADRIFT, runs, 0.3);
    a.go(ADRIFT, jumps, DT);
    a.go(ADRIFT, runs, 1.2);
    a.go(ADRIFT, Wish::default(), 1.0);
    let feet = a.walker.feet();
    assert!(feet.x > 40.0 && (feet.y - 60.0).abs() < 0.05, "{feet}");
    assert!(!a.walker.rides_along() && a.ship.feet() == there);
}

/// From a ship before a cliff with a ladder up it, somebody jumps to the ladder. `touches`: its bow is at the cliff,
/// and so where they will hang. Else it lies along the cliff, clear of them. `helm`: what the ship does meanwhile.
fn to_the_ladder(touches: bool, helm: Wish) -> Aboard {
    let mut t = zone();
    let marks = "winds 1\nladder a 39.9 0 0 39.9 60 0 -1 0 0.4\n";
    t.put_winds(HERE[0].zone, Winds::read(marks).unwrap());
    let there = (Vec3::new(35.5, 20., 0.), Vec3::ZERO);
    let (ahead, way, x) = if touches {
        (std::f32::consts::FRAC_PI_2, Vec3::X, 37.0)
    } else {
        (0.0, Vec3::ZERO, 35.5)
    };
    let mut r = Rider::called(&SHIP, &t, &HERE, there, ahead).expect("a ship");
    go(&t, &mut r, level(way), 4.0);
    let feet = r.feet();
    assert!(
        (feet.x - x).abs() < 0.1 && feet.z.abs() < 0.1,
        "it stops at {feet}"
    );
    let mut a = Aboard::let_go(t, r);
    a.go(ADRIFT, Wish::default(), 0.5);
    a.go(helm, Wish::default(), 0.5);
    assert!(a.walker.rides_along());
    for i in 0..150 {
        let runs = Wish {
            way: Vec3::X,
            run: true,
            jump: i == 9 || i == 28,
            ..Default::default()
        };
        a.go(helm, runs, DT);
        if a.walker.climbing().is_some() {
            println!("on the ladder after {i} steps, at {}", a.walker.feet());
            assert!(!a.walker.rides_along());
            return a;
        }
    }
    panic!("no ladder: {}, on deck {}", a.walker.feet(), a.on_deck());
}
fn rises(part: f32) -> Wish {
    Wish {
        up: part,
        ..level(Vec3::ZERO)
    }
}

#[test]
fn whoever_takes_a_ladder_from_a_moving_deck_hangs_there_and_the_ship_goes_on() {
    for helm in [ADRIFT, rises(0.3), rises(-0.3)] {
        let mut a = to_the_ladder(false, helm);
        // The rest of the grip, while the ship goes on as it did.
        a.go(helm, Wish::default(), 0.5);
        let (there, ship) = (a.walker.feet(), a.ship.feet());
        // Then it leaves. Whoever turns round before a cliff comes nearer to it first.
        for _ in 0..120 {
            a.go(level(Vec3::Z), Wish::default(), DT);
            let feet = a.walker.feet();
            assert!(a.walker.climbing().is_some() && !a.walker.rides_along());
            assert!(feet.distance(there) < 0.02, "{there} and then {feet}");
        }
        let feet = a.walker.feet();
        assert!(a.ship.feet().distance(ship) > 5.0);
        assert!(a.walker.velocity().length() < 0.01);
        let climbs = Wish {
            way: Vec3::X,
            ..Default::default()
        };
        a.go(ADRIFT, climbs, 1.5);
        let by = a.walker.feet() - feet;
        assert!(by.y > 1.0 && by.with_y(0.0).length() < 0.1, "{by}");
    }
}

#[test]
fn whoever_jumps_off_a_ladder_onto_a_deck_rides_along_at_once() {
    for helm in [ADRIFT, rises(0.3), rises(-0.3)] {
        let mut a = to_the_ladder(true, ADRIFT);
        a.go(ADRIFT, Wish::default(), 0.5);
        let leaps = Wish {
            way: -Vec3::X,
            jump: true,
            ..Default::default()
        };
        a.go(helm, leaps, DT);
        let mut steps = 0;
        while a.walker.stands_on().is_none() && steps < 90 {
            a.go(helm, Wish::default(), DT);
            steps += 1;
        }
        let at = a.on_deck();
        println!("on deck after {steps} steps, at {at}");
        assert!(
            a.walker.climbing().is_none() && a.walker.rides_along(),
            "{at}"
        );
        a.go(helm, Wish::default(), 1.0);
        a.go(level(-Vec3::X), Wish::default(), 2.0);
        let now = a.on_deck();
        assert!(
            a.walker.rides_along() && now.distance(at) < 0.15,
            "{at}, {now}"
        );
    }
}

/// Metres to the side from where somebody hangs on the ladder of `to_the_ladder`.
fn off_the_ladder(w: &Walker) -> f32 {
    w.feet().with_y(0.0).distance(Vec3::new(39.59, 0.0, 0.0))
}

#[test]
fn a_ship_that_touches_who_hangs_on_a_ladder_takes_them_nowhere() {
    // Its bow comes up under them, lifts them, and flies off.
    let mut a = to_the_ladder(true, rises(0.3));
    let start = a.walker.feet();
    a.go(rises(0.3), Wish::default(), 0.6);
    assert!(a.walker.feet().y > start.y + 0.5, "{}", a.walker.feet());
    for _ in 0..120 {
        a.go(level(-Vec3::X), Wish::default(), DT);
        let off = off_the_ladder(&a.walker);
        assert!(a.walker.climbing().is_some() && off < 0.35, "{off}");
    }
    assert!(off_the_ladder(&a.walker) < 0.02 && a.walker.velocity().length() < 0.01);
    // One flies past along the cliff, with a fan through the place where they hang.
    for fast in [5.0f32, 21.0] {
        let there = a.walker.feet();
        let start = a.seconds;
        let long = 20.0 / fast;
        while a.seconds < start + long as f64 {
            a.seconds += DT as f64;
            let z = -10.0 + fast * (a.seconds - start) as f32;
            let at = Vec3::new(37.2, there.y + 0.6, z);
            a.touch.set_time(a.seconds);
            (a.touch).put_ship(OWN, a.seconds, ship_deck(at, Vec3::Z * fast, 0.0, 0.0));
            a.walker.go(&a.touch, &HERE, Wish::default(), DT);
            let off = off_the_ladder(&a.walker);
            assert!(
                a.walker.climbing().is_some() && off < 0.35,
                "{off} at {fast}"
            );
        }
        let feet = a.walker.feet();
        assert!(feet.distance(there) < 0.3, "{there} and then {feet}");
        assert!(off_the_ladder(&a.walker) < 0.02 && a.walker.velocity().length() < 0.01);
    }
}

#[test]
fn its_sail_and_fans_fit_through_nothing_that_is_too_low_or_too_narrow() {
    // A bridge 4 m over the field, and a gate 4.5 m wide.
    let mut all = block(Vec3::new(-90., -2., -90.), Vec3::new(90., 0., 90.));
    all.extend(block(Vec3::new(-90., 4., 0.), Vec3::new(0., 5., 6.)));
    all.extend(block(Vec3::new(0., 0., 0.), Vec3::new(20., 30., 6.)));
    all.extend(block(Vec3::new(24.5, 0., 0.), Vec3::new(90., 30., 6.)));
    let t = land(&all, false);
    for x in [-30.0, 22.25] {
        let mut r = call(&t, Vec3::new(x, 0.01, -30.), Vec3::ZERO).expect("a ship");
        go(&t, &mut r, level(Vec3::Z), 5.0);
        assert!(r.feet().z < 0.5, "through at {}", r.feet());
        assert_eq!(r.counts.freed, 0);
        go(&t, &mut r, level(-Vec3::Z), 3.0);
        assert!(r.feet().z < -15.0, "off again: {}", r.feet());
    }
}

/// What goes in between the middle of a wing and its tip has neither of them in front of all its sides.
#[test]
fn no_rock_goes_through_its_sail_or_its_fans() {
    let mut all = block(Vec3::new(-90., -2., -90.), Vec3::new(90., 0., 90.));
    // A needle 0.4 m thick, and a slope of narrow steps that a wing's end comes to first.
    all.extend(block(Vec3::new(-0.2, 0., -0.2), Vec3::new(0.2, 40., 0.2)));
    for i in 1..30 {
        let x = 30.0 + i as f32 * 0.5;
        all.extend(block(
            Vec3::new(x, 0., -20.),
            Vec3::new(x + 0.5, i as f32, 20.),
        ));
    }
    let t = land(&all, false);
    for aside in [-3.0f32, -2.4, -1.6, -0.7, 0.0, 1.1, 2.0, 2.9] {
        // Down onto it.
        let mut r = call(&t, Vec3::new(aside, 50., 0.7), Vec3::ZERO).expect("a ship");
        let sinks = Wish {
            up: -1.0,
            ..level(Vec3::ZERO)
        };
        go(&t, &mut r, sinks, 6.0);
        // Against it, and round it, at the height of its fans and of its sail.
        for high in [20.0, 37.5] {
            let mut r = call(&t, Vec3::new(aside, high, -20.), Vec3::ZERO).expect("a ship");
            go(&t, &mut r, level(Vec3::Z), 3.0);
            for i in 0..12 {
                let round = i as f32 * 2.1;
                go(
                    &t,
                    &mut r,
                    level(Vec3::new(round.sin(), 0.0, round.cos())),
                    0.6,
                );
            }
        }
        let mut r = call(&t, Vec3::new(20., 6., aside), Vec3::ZERO).expect("a ship");
        for i in 0..8 {
            let round = i as f32 * 0.8;
            go(&t, &mut r, level(Vec3::X), 1.0);
            go(
                &t,
                &mut r,
                level(Vec3::new(round.sin(), 0.0, round.cos())),
                0.7,
            );
        }
    }
}

#[test]
fn a_wind_tunnel_lets_no_ship_in_but_over_it_and_out_again() {
    let mut t = zone();
    // 5 m wide to each side, 30 m up, from x = -80 to 30.
    let winds = "winds 1\nstream road 5 20 8 0 0 0 -80 30 0 -20 30 0 30 30 0\n";
    t.put_winds(HERE[0].zone, Winds::read(winds).expect("winds"));
    let off = |r: &Rider| {
        (r.ground() + Vec3::Y * 0.6 - Vec3::Y * 30.0)
            .with_x(0.0)
            .length()
    };
    // Straight at it, and aslant.
    for way in [Vec3::Z, Vec3::new(0.7, 0.0, 0.7)] {
        let mut r = call(&t, Vec3::new(-60., 29., -30.), Vec3::ZERO).expect("a ship");
        let mut least = f32::MAX;
        for _ in 0..240 {
            go(&t, &mut r, level(way), DT);
            least = least.min(off(&r));
        }
        assert!(least > 6.4, "{least} m from its middle on the way {way}");
    }
    // Over it is free air.
    let mut r = call(&t, Vec3::new(-60., 42., -30.), Vec3::ZERO).expect("a ship");
    go(&t, &mut r, level(Vec3::Z), 4.0);
    assert!(r.feet().z > 20.0, "{}", r.feet());
    // Whoever calls it in the middle of one gets out of it, and it stays outside.
    let mut r = call(&t, Vec3::new(-60., 28., 1.), Vec3::ZERO).expect("a ship");
    go(&t, &mut r, ADRIFT, 6.0);
    assert!(
        off(&r) > 6.4 && r.velocity().length() < 0.05,
        "{} {}",
        r.feet(),
        r.velocity()
    );
}

#[test]
fn needs_room_and_the_hoverboard_does_not() {
    assert!(SHIP.needs_room() && !BOARD.needs_room());
}
