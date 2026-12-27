//! Swimming, in made-up water.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, land};
use physics::{EYES, Touch, Walker, Water, Wish};

const DT: f32 = 1.0 / 60.0;

/// A beach that slopes down from x = 0 to a bed 12 m deep at x = 40, and a quay 1 m over the water at z = 8.
/// The water stands at 0.
fn shore() -> Vec<Tri> {
    let p = |x: f32, y: f32, z: f32| Vec3::new(x, y, z);
    let mut all = vec![
        [p(-20., 2., -30.), p(-20., 2., 30.), p(0., 0.5, 30.)],
        [p(-20., 2., -30.), p(0., 0.5, 30.), p(0., 0.5, -30.)],
        [p(0., 0.5, -30.), p(0., 0.5, 30.), p(40., -12., 30.)],
        [p(0., 0.5, -30.), p(40., -12., 30.), p(40., -12., -30.)],
        [p(40., -12., -30.), p(40., -12., 30.), p(90., -12., 30.)],
        [p(40., -12., -30.), p(90., -12., 30.), p(90., -12., -30.)],
    ];
    all.extend(block(Vec3::new(20., -13., 8.), Vec3::new(60., 1., 14.)));
    all
}

/// Cells of 2 m, from x = 0 to 90, down to -12.5.
fn water() -> Water {
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -15..=15 {
        text += &format!("row 0 {z} -12.5 0*46\n");
    }
    Water::read(&text).expect("water")
}
fn zone() -> Touch {
    let mut t = land(&shore(), false);
    t.put_water(HERE[0].zone, water());
    t
}
fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
fn go(t: &Touch, w: &mut Walker, wish: Wish, secs: f32) {
    for i in 0..(secs / DT).round() as u32 {
        w.go(
            t,
            &HERE,
            Wish {
                jump: wish.jump && i == 0,
                ..wish
            },
            DT,
        );
    }
}
fn to(way: Vec3) -> Wish {
    Wish {
        way,
        look: way,
        ..Default::default()
    }
}
fn floats(w: &Walker) -> bool {
    w.swims() == Some(false) && (w.feet().y + 1.35).abs() < 0.03
}

#[test]
fn walks_in_swims_and_walks_out_again() {
    let t = zone();
    let mut w = on(Vec3::new(-3., 1., 0.));
    go(&t, &mut w, to(Vec3::X), 1.0);
    assert!(w.swims().is_none(), "knee-deep one walks");
    let (mut swims, mut changes) = (false, 0);
    for _ in 0..360 {
        w.go(&t, &HERE, to(Vec3::X), DT);
        changes += (w.swims().is_some() != swims) as u32;
        swims = w.swims().is_some();
    }
    assert!(floats(&w) && changes == 1, "{changes} {}", w.feet());
    let v = w.velocity();
    assert!((v.x - 4.2).abs() < 0.05, "{v}");
    go(
        &t,
        &mut w,
        Wish {
            run: true,
            ..to(Vec3::X)
        },
        1.0,
    );
    assert!((w.velocity().x - 6.0).abs() < 0.05);
    go(&t, &mut w, Wish::default(), 2.0);
    assert!(w.velocity().length() < 0.02 && floats(&w));
    let still = w.feet();
    go(&t, &mut w, Wish::default(), 5.0);
    assert!(w.feet().distance(still) < 0.02 && floats(&w), "it rests");
    changes = 0;
    for _ in 0..1200 {
        if w.feet().x < -5.0 {
            break;
        }
        w.go(&t, &HERE, to(-Vec3::X), DT);
        changes += (w.swims().is_some() != swims) as u32;
        swims = w.swims().is_some();
    }
    assert!(
        changes == 1 && w.stands_on().is_some() && w.feet().x < 0.0,
        "{changes} {}",
        w.feet()
    );
    assert_eq!(w.counts.rescued + w.counts.freed, 0);
}

#[test]
fn who_falls_in_comes_up_and_who_dives_stays_down() {
    let t = zone();
    let mut w = Walker::new(Vec3::new(50., 30., 0.), Vec3::ZERO);
    let mut low = 0.0f32;
    for _ in 0..480 {
        w.go(&t, &HERE, Wish::default(), DT);
        low = low.min(w.feet().y);
    }
    assert!(
        (-9.0..-3.0).contains(&low) && floats(&w),
        "{low} {}",
        w.feet()
    );
    let down = Wish {
        up: -1.0,
        ..Default::default()
    };
    go(&t, &mut w, down, 1.0);
    assert_eq!(w.swims(), Some(true));
    go(&t, &mut w, Wish::default(), 1.0);
    let still = w.feet();
    go(&t, &mut w, Wish::default(), 3.0);
    assert!(w.feet().distance(still) < 0.05 && still.y < -4.0, "{still}");
    // Straight ahead under water, though one looks at oneself a little from above.
    let ahead = Wish {
        way: Vec3::X,
        look: Vec3::new(0.97, -0.25, 0.),
        ..Default::default()
    };
    go(&t, &mut w, ahead, 2.0);
    assert!((w.velocity().x - 5.0).abs() < 0.05 && w.velocity().y.abs() < 0.05);
    // To the bed, which holds.
    go(&t, &mut w, down, 5.0);
    assert!(
        w.swims() == Some(true) && (w.feet().y + 12.0).abs() < 0.05,
        "{}",
        w.feet()
    );
    go(
        &t,
        &mut w,
        Wish {
            holds: true,
            ..Default::default()
        },
        4.0,
    );
    assert!(floats(&w), "jump held goes up, and not out: {}", w.feet());
}

#[test]
fn who_begins_under_water_stays_where_they_are() {
    // Somebody who flew there and goes on foot, or gets off something.
    let t = zone();
    for y in [-3.0, -5.0, -9.0] {
        let mut w = on(Vec3::new(50., y, 0.));
        for _ in 0..600 {
            go(&t, &mut w, Wish::default(), DT);
            let up = w.feet().y - y;
            assert!(up.abs() < 0.3, "{up} m from where they were at {y}");
            assert_eq!(w.swims(), Some(true));
        }
    }
    // Close to the top one floats.
    let mut w = on(Vec3::new(50., -1.6, 0.));
    go(&t, &mut w, Wish::default(), 2.0);
    assert!(floats(&w), "{}", w.feet());
}

#[test]
fn a_look_down_dives_and_a_look_up_comes_back() {
    let t = zone();
    let mut w = on(Vec3::new(50., -1.3, -20.));
    go(&t, &mut w, Wish::default(), 1.0);
    let look = |y: f32| Wish {
        way: Vec3::Z,
        look: Vec3::new(0., y, 1.).normalize(),
        ..Default::default()
    };
    go(&t, &mut w, look(-0.5), 1.0);
    assert!(floats(&w), "from behind one looks down a little");
    go(&t, &mut w, look(-1.2), 1.5);
    assert!(w.swims() == Some(true) && w.feet().y < -4.0, "{}", w.feet());
    go(&t, &mut w, look(0.8), 2.5);
    assert!(floats(&w), "{}", w.feet());
}

#[test]
fn a_jump_leaves_the_water_onto_a_quay_and_no_wall_catches_a_swimmer() {
    let t = zone();
    let mut w = on(Vec3::new(50., -1.3, 4.));
    go(&t, &mut w, Wish::default(), 1.0);
    // Against the quay it stays where it is, without being put anywhere.
    go(&t, &mut w, to(Vec3::Z), 6.0);
    assert!(
        floats(&w) && (7.5..7.8).contains(&w.feet().z),
        "{}",
        w.feet()
    );
    go(
        &t,
        &mut w,
        Wish {
            jump: true,
            ..to(Vec3::Z)
        },
        1.2,
    );
    assert!(
        w.stands_on().is_some() && (w.feet().y - 1.0).abs() < 0.05,
        "{}",
        w.feet()
    );
    assert_eq!(w.counts.rescued + w.counts.freed, 0);
}

#[test]
fn a_dry_world_under_the_water_stays_dry_and_so_does_a_zone_without_any() {
    let text = "zone sea\nwater 1\ncell 2\nrow -3 0 -5 1.5*4 2*3\nzone hills\nwater 1\ncell 1\n";
    let all = Water::read_all(text).expect("water");
    assert_eq!(all.len(), 2);
    let sea = &all[0].1;
    assert_eq!(sea.cells(), 7);
    for (at, high) in [
        (Vec3::new(-6.4, 0., 0.9), Some(1.5)),
        (Vec3::new(6.9, 1.9, -0.9), Some(2.0)),
        (Vec3::new(6.9, 2.1, 0.), None),
        (Vec3::new(7.1, 0., 0.), None),
        (Vec3::new(0., -5.1, 0.), None),
        (Vec3::new(0., 0., 1.1), None),
    ] {
        assert_eq!(sea.over(at), high, "{at}");
    }
    assert!(all[1].1.over(Vec3::ZERO).is_none());
    for bad in [
        "",
        "winds 1",
        "water 1\nrow 0 0 0 1",
        "water 1\ncell 2\nrow 0 0 0 1*99999",
        "water 1\ncell 2\nrow 0 0 0 x",
    ] {
        assert!(Water::read(bad).is_err(), "{bad}");
    }
}

#[test]
fn it_goes_the_same_way_at_any_rate_of_pictures() {
    let t = zone();
    let swim = |dt: f32| {
        let mut w = on(Vec3::new(-2., 0.8, 0.));
        for i in 0..(12.0 / dt).round() as u32 {
            let secs = i as f32 * dt;
            let up = if (6.0..7.0).contains(&secs) {
                -1.0
            } else {
                0.0
            };
            w.go(&t, &HERE, Wish { up, ..to(Vec3::X) }, dt);
        }
        w.feet()
    };
    let (a, b) = (swim(1.0 / 60.0), swim(1.0 / 30.0));
    assert!(a.distance(b) < 0.1, "{a} {b}");
}
