//! Nobody is held for good who can't help it: where people are put back to who never stood firmly.

mod made;

use glam::Vec3;
use made::{HERE, block, floor, land};
use physics::{BOARD, EYES, HORSE, Mount, Rider, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
fn go(t: &Touch, w: &mut Walker, way: Vec3, secs: f32) {
    for _ in 0..(secs / DT).round() as u32 {
        w.go(t, &HERE, Wish { way, ..Default::default() }, DT);
    }
}

#[test]
fn whoever_falls_before_they_ever_stood_comes_to_the_nearest_ground() {
    let t = land(&block(Vec3::new(-5., -2., -5.), Vec3::new(5., 0., 5.)), false);
    for off in [6.5, 12.0, 30.0] {
        let mut w = on(Vec3::new(off, 3.0, 0.0));
        while w.counts.rescued == 0 {
            go(&t, &mut w, Vec3::ZERO, DT);
            assert!(w.feet().y > -500.0, "{w:?}");
        }
        go(&t, &mut w, Vec3::ZERO, 1.0);
        assert!(w.stands_on().is_some() && !w.is_lost() && w.feet().y.abs() < 0.05, "{off}: {w:?}");
        let from = w.feet();
        go(&t, &mut w, -Vec3::X, 0.5);
        assert!(w.feet().distance(from) > 1.0, "{off}: {w:?}");
    }
}

/// Land that is one sheet with nothing under it but a rock far off and 150 m down, as hills are from inside. A bridge
/// stands on it, 40 m up, and another one 120 m up.
fn hill() -> Touch {
    let deep = block(Vec3::new(80., -152., 80.), Vec3::new(90., -150., 90.));
    let bridge = block(Vec3::new(20., 40., -10.), Vec3::new(40., 42., 10.));
    let high = block(Vec3::new(50., 120., -10.), Vec3::new(70., 122., 10.));
    land(&[floor(0.0), deep, bridge, high].concat(), false)
}
/// How low the feet came, and for how many seconds they fell till they stood.
fn rides(t: &Touch, on: &'static Mount, feet: Vec3) -> (f32, f32, Rider) {
    let mut r = Rider::on(on, feet, Vec3::ZERO, 0.0);
    let (mut low, mut secs) = (feet.y, 0.0);
    while !r.rides() && secs < 12.0 {
        r.go(t, &HERE, Wish::default(), None, DT);
        (low, secs) = (r.feet().y.min(low), secs + DT);
    }
    (low, secs, r)
}

#[test]
fn whoever_begins_under_the_ground_comes_up_soon() {
    let t = hill();
    for deep in [3.0, 10.0, 40.0] {
        let feet = Vec3::new(5.0, -deep, 5.0);
        let (mut w, mut secs, mut low) = (on(feet), 0.0, feet.y);
        while w.stands_on().is_none() && secs < 12.0 {
            go(&t, &mut w, Vec3::ZERO, DT);
            (low, secs) = (w.feet().y.min(low), secs + DT);
        }
        assert!(secs < 2.5 && w.feet().y.abs() < 0.1 && low > feet.y - 35.0, "{deep}: {secs} s, {low} m, {w:?}");
        for mount in [&BOARD, &HORSE] {
            let (low, secs, r) = rides(&t, mount, feet);
            assert!(secs < 2.5 && r.feet().y.abs() < 1.0 && low > feet.y - 35.0, "{deep}: {secs} s, {low} m, {r:?}");
        }
    }
}

#[test]
fn whoever_falls_through_the_ground_comes_back_to_where_they_stood() {
    let t = hill();
    let home = Vec3::new(-30.0, 0.0, 5.0);
    let mut w = on(Vec3::new(5.0, -3.0, 5.0)).with_home(Some(home));
    go(&t, &mut w, Vec3::ZERO, 2.5);
    assert!(w.feet().distance(home) < 0.5 && w.counts.rescued == 1, "{w:?}");
    let mut r = Rider::new(Vec3::new(5.0, -3.0, 5.0), Vec3::ZERO, 0.0).with_home(Some(home));
    for _ in 0..150 {
        r.go(&t, &HERE, Wish::default(), None, DT);
    }
    assert!(r.feet().distance(home) < 1.5 && r.counts.rescued == 1, "{r:?}");
}

#[test]
fn a_long_fall_onto_something_goes_on() {
    let t = hill();
    // In the air under each bridge, from high over one, and from high over the land.
    for feet in [Vec3::new(30.0, 38.0, 0.0), Vec3::new(60.0, 118.0, 0.0), Vec3::new(30.0, 190.0, 0.0), Vec3::new(-30.0, 190.0, 0.0)] {
        let mut w = on(feet);
        go(&t, &mut w, Vec3::ZERO, 8.0);
        assert!(w.stands_on().is_some() && w.counts.rescued == 0, "{w:?}");
        for mount in [&BOARD, &HORSE] {
            let (_, secs, r) = rides(&t, mount, feet);
            assert!(secs < 8.0 && r.counts.rescued == 0 && r.feet().with_y(0.0).distance(feet.with_y(0.0)) < 1.0, "{r:?}");
        }
    }
}

#[test]
fn whoever_hangs_in_rock_that_they_began_in_comes_out_on_top() {
    // Closed all round, 5 m over the ground: its underside holds them, and no jump helps.
    let t = land(&[floor(0.0), block(Vec3::new(-3., 5., -3.), Vec3::new(3., 80., 3.))].concat(), false);
    let mut w = on(Vec3::Y * 20.0);
    go(&t, &mut w, Vec3::ZERO, 4.0);
    assert!(w.counts.rescued == 0 && w.counts.hopped > 0, "{w:?}");
    go(&t, &mut w, Vec3::ZERO, 3.0);
    assert!(w.counts.rescued == 1 && (w.feet().y - 80.0).abs() < 0.05, "{w:?}");
}

#[test]
fn whoever_glides_over_nothing_is_left_alone_but_not_under_the_ground() {
    let t = hill();
    let home = Vec3::new(-30.0, 0.0, 5.0);
    let glides = |feet: Vec3| {
        let mut w = on(feet).with_home(Some(home));
        let holds = Wish { jump: true, holds: true, ..Default::default() };
        w.go(&t, &HERE, holds, DT);
        let mut glided = 0;
        for _ in 0..240 {
            w.go(&t, &HERE, Wish { jump: false, ..holds }, DT);
            glided += u32::from(w.glides());
        }
        (glided, w)
    };
    // Beside the land, where no ground is at any depth.
    let (glided, w) = glides(Vec3::new(150.0, 80.0, 0.0));
    assert!(glided > 200 && w.counts.rescued == 0, "{glided}: {w:?}");
    let (glided, w) = glides(Vec3::new(5.0, -5.0, 5.0));
    assert!(glided > 0 && w.counts.rescued == 1 && w.feet().distance(home) < 0.5, "{glided}: {w:?}");
}
