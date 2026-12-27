//! The manta, in made-up water.

mod made;

use glam::Vec3;
use made::{HERE, block, floor, land};
use physics::{MANTA, Rider, Touch, Walker, Water, Wish};

const DT: f32 = 1.0 / 60.0;

/// 24 m of water over a bed, with its top at 24, and a wall across it at x = 30. From z = 60 on it is only 3 m deep.
fn sea() -> Touch {
    let mut all = floor(0.0);
    all.extend(block(Vec3::new(30., 0., -90.), Vec3::new(32., 40., 90.)));
    let mut t = land(&all, false);
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -45..=45 {
        let low = if z < 30 { 0 } else { 21 };
        text += &format!("row -45 {z} {low} 24*91\n");
    }
    t.put_water(HERE[0].zone, Water::read(&text).expect("water"));
    t
}
fn go(t: &Touch, r: &mut Rider, wish: Wish, secs: f32, mut each: impl FnMut(&Rider)) {
    for _ in 0..(secs / DT).round() as u32 {
        r.go(t, &HERE, wish, None, DT);
        each(r);
    }
}
fn call(t: &Touch, at: Vec3) -> Option<Rider> {
    Rider::called(&MANTA, t, &HERE, (at, Vec3::ZERO), 0.0)
}
fn to(look: Vec3, up: f32) -> Wish {
    Wish {
        way: look.with_y(0.0).normalize_or_zero(),
        look,
        up,
        run: true,
        ..Default::default()
    }
}

#[test]
fn she_comes_anywhere_in_deep_water_and_nowhere_else() {
    let t = sea();
    for y in [0.1, 3.0, 12.0, 20.0, 22.0] {
        for x in [-40.0, 0.0, 28.9] {
            let r = call(&t, Vec3::new(x, y, 0.)).unwrap_or_else(|| panic!("not at {x} {y}"));
            assert!(r.feet().distance(Vec3::new(x, y, 0.)) < 7.0, "{}", r.feet());
        }
    }
    assert!(call(&t, Vec3::new(0., 30., 0.)).is_none(), "over the water");
    assert!(call(&t, Vec3::new(0., 22., 80.)).is_none(), "in a shallow");
}

#[test]
fn she_stays_where_nobody_steers_her() {
    let t = sea();
    for y in [4.0, 12.0, 20.0] {
        let mut r = call(&t, Vec3::new(0., y, 0.)).unwrap();
        go(&t, &mut r, Wish::default(), 1.0, |_| {});
        let from = r.feet();
        go(&t, &mut r, Wish::default(), 10.0, |r| {
            assert!(r.feet().distance(from) < 0.1, "{} {from}", r.feet())
        });
    }
}

#[test]
fn she_goes_where_one_looks_and_never_out_of_the_water() {
    let t = sea();
    let mut r = call(&t, Vec3::new(-80., 12., 0.)).unwrap();
    go(&t, &mut r, to(Vec3::X, 0.0), 2.5, |_| {});
    assert!(r.velocity().x > 20.0, "{}", r.velocity());
    let inside = |r: &Rider| {
        let y = r.feet().y;
        // Under the troughs of the waves too, with her rider.
        assert!((0.8..24.0 - 2.8).contains(&y), "{}", r.feet());
        assert!(r.feet().x < 30.0 && r.feet().z < 60.5, "{}", r.feet());
    };
    // Up, down, against the wall, and to the shallow.
    for look in [
        Vec3::new(-0.6, 0.8, 0.),
        Vec3::new(-0.6, -0.8, 0.),
        Vec3::new(1.0, 0.6, 0.3),
        Vec3::new(1.0, -0.6, 0.2),
        Vec3::new(0.1, 0., 1.),
    ] {
        go(&t, &mut r, to(look, 0.0), 6.0, inside);
    }
    for up in [1.0, -1.0] {
        let y = r.feet().y;
        go(&t, &mut r, to(Vec3::ZERO, up), 3.0, inside);
        assert!((r.feet().y - y) * up > -0.5, "{y} {}", r.feet());
    }
}

#[test]
fn whoever_gets_off_swims_there() {
    let t = sea();
    let mut r = call(&t, Vec3::new(0., 12., 0.)).unwrap();
    go(&t, &mut r, Wish::default(), 1.0, |_| {});
    let (eyes, velocity) = r.gets_off(&t, &HERE).expect("room");
    let mut w = Walker::new(eyes, velocity);
    let from = w.feet();
    assert!(from.distance(r.feet()) < 2.0);
    for _ in 0..600 {
        w.go(&t, &HERE, Wish::default(), DT);
        assert_eq!(w.swims(), Some(true));
        assert!((w.feet().y - from.y).abs() < 0.5, "{} {from}", w.feet());
    }
}

/// This sea ends in the open, and a dry world lies 60 m under it.
#[test]
fn down_through_the_end_of_the_sea_one_glides_to_the_ground_below() {
    let mut t = land(&floor(-60.0), false);
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -45..=45 {
        text += &format!("row -45 {z} 0 24*91\n");
    }
    t.put_water(HERE[0].zone, Water::read(&text).expect("water"));
    let down = to(Vec3::ZERO, -1.0);
    let mut r = call(&t, Vec3::new(0., 6., 0.)).unwrap();
    go(&t, &mut r, down, 4.0, |r| assert!(r.feet().y > 0.8, "{}", r.feet()));
    assert!(r.lets_through(&t, &HERE, &Wish::default()).is_none(), "nobody asked");
    let (eyes, velocity) = r.lets_through(&t, &HERE, &down).expect("a way down");
    let glides = |mut w: Walker| {
        let mut most = 0f32;
        for _ in 0..(40.0 / DT) as u32 {
            w.go(&t, &HERE, Wish::default(), DT);
            most = most.max(-w.velocity().y);
        }
        assert!(w.stands_on().is_some() && (w.feet().y + 60.0).abs() < 0.1, "{}", w.feet());
        assert!(most < 9.01, "it falls at {most}");
    };
    glides(Walker::new(eyes, velocity).glides_alone());
    // The same for who swims down through it.
    let mut w = Walker::new(Vec3::new(0., 8., 0.), Vec3::ZERO);
    while w.feet().y > -0.5 {
        w.go(&t, &HERE, down, DT);
    }
    glides(w);
    // Over a bed she lets nobody through.
    let t = sea();
    let mut r = call(&t, Vec3::new(0., 6., 0.)).unwrap();
    go(&t, &mut r, down, 4.0, |_| {});
    assert!(r.lets_through(&t, &HERE, &down).is_none());
}

#[test]
fn into_the_shallows_she_lets_her_rider_go_and_along_a_cliff_she_does_not() {
    let t = sea();
    let mut r = call(&t, Vec3::new(0., 12., 40.)).unwrap();
    let mut beached = 0;
    let on = to(Vec3::Z, 0.0);
    go(&t, &mut r, on, 6.0, |r| beached += u32::from(r.is_beached(&t, &HERE, &on)));
    assert!(beached > 120, "{beached} {}", r.feet());
    assert!(!r.is_beached(&t, &HERE, &Wish::default()), "nobody steers");
    assert!(!r.is_beached(&t, &HERE, &to(Vec3::NEG_Z, 0.0)), "back out");
    let (eyes, velocity) = r.gets_off(&t, &HERE).expect("room");
    let mut w = Walker::new(eyes, velocity);
    for _ in 0..(20.0 / DT) as u32 {
        w.go(&t, &HERE, on, DT);
    }
    assert!(w.feet().z > 65.0, "they go on alone: {}", w.feet());
    // Against the wall there is water of its full depth, or none.
    let mut r = call(&t, Vec3::new(20., 12., 0.)).unwrap();
    let on = to(Vec3::X, 0.0);
    go(&t, &mut r, on, 6.0, |r| assert!(!r.is_beached(&t, &HERE, &on), "{}", r.feet()));
}

/// In a real zone the water is known to end far below, and a beach is ground in it.
#[test]
fn a_beach_is_ground_that_comes_up_through_the_water() {
    let steep = |rises: f32| {
        let mut all = floor(0.0);
        // Ground that comes up from x = 0 on.
        let far = 60.0 / rises;
        let [a, b] = [-90.0, 90.0].map(|z| Vec3::new(0., 0., z));
        let [c, d] = [-90.0, 90.0].map(|z| Vec3::new(far, 60., z));
        all.extend([[a, b, d], [a, d, c]]);
        let mut t = land(&all, false);
        let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
        for z in -45..=45 {
            text += &format!("row -45 {z} 0 24*91\n");
        }
        t.put_water(HERE[0].zone, Water::read(&text).expect("water"));
        let mut r = call(&t, Vec3::new(-40., 20., 0.)).unwrap();
        let on = to(Vec3::X, 0.0);
        let mut beached = 0;
        go(&t, &mut r, on, 20.0, |r| beached += u32::from(r.is_beached(&t, &HERE, &on)));
        beached
    };
    assert!(steep(0.4) > 60, "{}", steep(0.4));
    assert_eq!(steep(8.0), 0, "a cliff");
}

/// Where a sea ends in a hollow under the land, nobody is let go deep down for the ground that is high over them.
#[test]
fn deep_down_at_the_end_of_the_water_she_keeps_her_rider() {
    let mut all = floor(0.0);
    // The land, a little higher than the water, from where that ends.
    let at = |x: f32, z: f32| Vec3::new(x, 24.5, z);
    let [a, b, c, d] = [at(21., -90.), at(21., 90.), at(90., -90.), at(90., 90.)];
    all.extend([[a, b, d], [a, d, c]]);
    let mut t = land(&all, false);
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -45..=45 {
        text += &format!("row -45 {z} 0 24*56\n");
    }
    t.put_water(HERE[0].zone, Water::read(&text).expect("water"));
    let on = to(Vec3::X, 0.0);
    let beached = |deep: f32| {
        let mut r = call(&t, Vec3::new(-20., deep, 0.)).unwrap();
        let mut beached = 0;
        go(&t, &mut r, on, 10.0, |r| beached += u32::from(r.is_beached(&t, &HERE, &on)));
        assert!(r.feet().x > 15.0 && r.feet().x < 22.0, "{}", r.feet());
        beached
    };
    assert_eq!(beached(5.0), 0, "deep down");
    assert!(beached(20.0) > 60, "just under the top");
}

/// She fits under a ledge that is too low for somebody upright on her back. They get off all the same.
#[test]
fn under_a_low_ledge_one_gets_off_too() {
    let mut all = floor(0.0);
    all.extend(block(Vec3::new(0., 3.2, -90.), Vec3::new(40., 6., 90.)));
    let mut t = land(&all, false);
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -45..=45 {
        text += &format!("row -45 {z} 0 24*91\n");
    }
    t.put_water(HERE[0].zone, Water::read(&text).expect("water"));
    let mut r = call(&t, Vec3::new(-20., 1.6, 0.)).unwrap();
    let on = to(Vec3::X, 0.0);
    let mut under = 0;
    go(&t, &mut r, on, 4.0, |r| {
        under += u32::from(r.feet().x > 4.0 && r.feet().x < 36.0);
        let (eyes, _) = r.gets_off(&t, &HERE).unwrap_or_else(|| panic!("no way off at {}", r.feet()));
        assert!(!t.inside(&HERE, eyes) && eyes.y > 0.0, "{eyes}");
    });
    assert!(under > 20, "she was under it {under} times, and is at {}", r.feet());
}
