//! What floats, in made-up water: a shore with a quay, and a rock in the sea.

mod made;

use glam::Vec3;
use made::{HERE, Rng, Tri, block, land};
use physics::{BOAT, Body, EYES, Rider, TALL, Touch, Water, Winds, Wish};
use std::f32::consts::PI;

const DT: f32 = 1.0 / 60.0;

/// A beach that slopes down from x = 0 to a bed 12 m deep at x = 40, a quay 1 m over the water at z = 40, and a
/// rock in the middle of the sea. The water stands at 0.
fn shore() -> Vec<Tri> {
    let p = |x: f32, y: f32, z: f32| Vec3::new(x, y, z);
    let mut all = vec![];
    for (a, b, ya, yb) in [
        (-20., 0., 3., 0.5),
        (0., 40., 0.5, -12.),
        (40., 190., -12., -12.),
    ] {
        all.push([p(a, ya, -90.), p(a, ya, 90.), p(b, yb, 90.)]);
        all.push([p(a, ya, -90.), p(b, yb, 90.), p(b, yb, -90.)]);
    }
    all.extend(block(Vec3::new(20., -13., 40.), Vec3::new(120., 1., 60.)));
    all.extend(block(Vec3::new(90., -13., -8.), Vec3::new(98., 4., 2.)));
    all
}
/// Cells of 2 m, from x = 0 to 180.
fn zone() -> Touch {
    let mut text = String::from("water 1\ncell 2\n");
    for z in -45..=45 {
        text += &format!("row 0 {z} -12.5 0*91\n");
    }
    let mut t = land(&shore(), false);
    t.put_water(HERE[0].zone, Water::read(&text).expect("water"));
    t
}
fn call(t: &Touch, feet: Vec3, yaw: f32) -> Option<Rider> {
    Rider::afloat(&BOAT, t, &HERE, feet, yaw)
}
fn at_sea(t: &Touch, x: f32, z: f32, yaw: f32) -> Rider {
    call(t, Vec3::new(x, -1.35, z), yaw).expect("a boat")
}
fn go(t: &Touch, r: &mut Rider, way: Vec3, run: bool, secs: f32) {
    for _ in 0..(secs / DT).round() as u32 {
        let wish = Wish {
            way,
            run,
            ..Default::default()
        };
        r.go(t, &HERE, wish, None, DT);
    }
}
/// Its hull, a little smaller: three balls along the keel.
fn is_free(t: &Touch, r: &Rider) -> bool {
    let yaw = r.riding().yaw;
    let along = Vec3::new(yaw.sin(), 0.0, yaw.cos());
    [-1.7, 0.0, 1.7].into_iter().all(|k| {
        let at = r.ground() + along * k + Vec3::Y * 0.55;
        t.out_of(&HERE, &Body::ball(0.88), at).length() < 0.01
    })
}

#[test]
fn comes_to_the_nearest_deep_water_with_its_bow_away() {
    let t = zone();
    let r = call(&t, Vec3::new(-3., 0.9, 0.), 0.0).expect("a boat");
    let at = r.ground();
    assert!(at.y.abs() < 0.01 && at.x > 4.0 && at.x < 14.0, "{at}");
    let yaw = r.riding().yaw;
    assert!((yaw - PI / 2.0).abs() < 0.9, "out to sea: {yaw}");
    assert!(is_free(&t, &r));
    // From the hill behind it is too far.
    assert!(call(&t, Vec3::new(-60., 9., 0.), 0.0).is_none());
}

#[test]
fn sails_with_the_wind_and_slower_against_it() {
    let t = zone();
    let wind = Vec3::new(0.8, 0.0, 0.6);
    for (way, run, fast) in [
        (wind, false, 13.0),
        (wind, true, 16.2),
        (-wind, false, 13.0 * 0.55),
    ] {
        let from = Vec3::new(70., 0., -30.) - way * 35.0;
        let mut r = at_sea(&t, from.x, from.z, way.x.atan2(way.z));
        let mut most = 0.0f32;
        for _ in 0..240 {
            go(&t, &mut r, way, run, DT);
            most = most.max(r.velocity().length());
            assert!(r.rides() && r.ground().y.abs() < 1e-3);
        }
        assert!((most - fast).abs() < 0.3, "{way} {run}: {most}");
    }
}

#[test]
fn in_a_zone_with_a_wind_of_its_own_it_is_fastest_with_that_one() {
    let mut t = zone();
    t.put_winds(HERE[0].zone, Winds::read("winds 1\nwind here 0 2\n").expect("a wind"));
    let mut fast = [Vec3::Z, Vec3::new(0.8, 0.0, 0.6), -Vec3::Z].map(|way| {
        let from = Vec3::new(70., 0., -30.) - way * 35.0;
        let mut r = at_sea(&t, from.x, from.z, way.x.atan2(way.z));
        go(&t, &mut r, way, false, 4.0);
        r.velocity().length()
    });
    assert!((fast[0] - 13.0).abs() < 0.3 && (fast[2] - 13.0 * 0.55).abs() < 0.3, "{fast:?}");
    fast.reverse();
    assert!(fast.is_sorted(), "{fast:?}");
    // Its sail stands to the left when the wind comes from the right.
    let mut r = at_sea(&t, 120., 20., -PI / 2.0);
    go(&t, &mut r, -Vec3::X, false, 2.0);
    assert_eq!(r.riding().sail, 1.0);
    for odd in ["wind here 0 0", "wind here 1", "air here 9 9", "air here 5", "air here 0 900"] {
        assert!(Winds::read(&format!("winds 1\n{odd}\n")).is_err(), "{odd}");
    }
}

#[test]
fn the_sail_stands_out_away_from_the_wind() {
    let t = zone();
    // The wind goes to +X and +Z. Facing +Z that is out to the left, and facing -Z to the right.
    let mut r = at_sea(&t, 60., -60., 0.0);
    go(&t, &mut r, Vec3::Z, false, 2.0);
    assert_eq!(r.riding().sail, 1.0);
    let mut r = at_sea(&t, 60., 20., PI);
    go(&t, &mut r, -Vec3::Z, false, 2.0);
    assert_eq!(r.riding().sail, -1.0);
}

#[test]
fn turns_slowly_and_slides() {
    let t = zone();
    let mut r = at_sea(&t, 40., -60., PI / 2.0);
    go(&t, &mut r, Vec3::X, false, 3.0);
    let (mut slid, mut took) = (0.0f32, 0.0);
    while (r.velocity().normalize() - Vec3::Z).length() > 0.1 && took < 20.0 {
        go(&t, &mut r, Vec3::Z, false, DT);
        took += DT;
        let yaw = r.riding().yaw;
        slid = slid.max(
            r.velocity()
                .dot(Vec3::new(yaw.cos(), 0.0, -yaw.sin()))
                .abs(),
        );
    }
    assert!((1.2..4.0).contains(&took), "a quarter turn takes {took} s");
    assert!(slid > 1.5, "{slid}");
    // Hands off it runs on for long.
    let was = r.velocity().length();
    go(&t, &mut r, Vec3::ZERO, false, 1.0);
    assert!(r.velocity().length() > 0.5 * was);
    go(&t, &mut r, Vec3::ZERO, false, 20.0);
    assert_eq!(r.velocity(), Vec3::ZERO);
}

#[test]
fn a_beach_a_quay_and_the_end_of_the_water_stop_it_and_it_gets_away_again() {
    let t = zone();
    for (from, way) in [
        (Vec3::new(40., 0., 0.), -Vec3::X),
        (Vec3::new(60., 0., 10.), Vec3::Z),
        (Vec3::new(60., 0., -3.), Vec3::X),
        (Vec3::new(150., 0., 0.), Vec3::X),
    ] {
        let mut r = at_sea(&t, from.x, from.z, way.x.atan2(way.z));
        for _ in 0..900 {
            go(&t, &mut r, way, true, DT);
            assert!(is_free(&t, &r), "{way} {}", r.ground());
            assert!(r.ground().y.abs() < 1e-3);
        }
        let there = r.ground();
        assert!(
            r.velocity().length() < 6.0,
            "{way} {there} {}",
            r.velocity()
        );
        go(&t, &mut r, -way, false, 9.0);
        let by = (r.ground() - there).dot(-way);
        assert!(by > 12.0, "{way}: {by} from {there}");
    }
}

#[test]
fn whoever_gets_off_stands_on_dry_ground_or_swims_beside_it() {
    let t = zone();
    let body = Body::capsule(0.3, TALL);
    let feet = |r: &Rider| r.gets_off(&t, &HERE).expect("room").0 - Vec3::Y * EYES;
    // Out at sea.
    let r = at_sea(&t, 60., -40., 0.0);
    let to = feet(&r);
    assert!((to.y + 1.35).abs() < 0.01, "{to}");
    assert!((to - r.ground()).with_y(0.0).length() > 1.4);
    // On the beach.
    let mut r = at_sea(&t, 30., 0., -PI / 2.0);
    go(&t, &mut r, -Vec3::X, false, 9.0);
    let to = feet(&r);
    assert!(to.y > -0.35 && to.y < 1.0, "{to} from {}", r.ground());
    // On the quay.
    let mut r = at_sea(&t, 60., 20., 0.0);
    go(&t, &mut r, Vec3::Z, false, 6.0);
    let to = feet(&r);
    assert!((to.y - 1.0).abs() < 0.05, "{to} from {}", r.ground());
    let middle = to + Vec3::Y * (TALL * 0.5);
    assert_eq!(t.out_of(&HERE, &body, middle), Vec3::ZERO);
}

#[test]
fn an_hour_of_wild_sailing_never_goes_into_anything() {
    let t = zone();
    let mut rng = Rng(7);
    for _ in 0..24 {
        let (x, z) = (50. + 30. * rng.next(), -30. + 40. * rng.next());
        let mut r = at_sea(&t, x, z, 6. * rng.next());
        for _ in 0..50 {
            let way = rng.way().with_y(0.0).normalize();
            let (run, secs) = (rng.next() > 0.5, 0.5 + 5.0 * rng.next());
            for _ in 0..(secs / DT) as u32 {
                go(&t, &mut r, way, run, DT);
                assert!(is_free(&t, &r), "{} {}", r.ground(), r.riding().yaw);
                assert!(r.velocity().is_finite() && r.ground().y.abs() < 1e-3);
            }
        }
    }
}
