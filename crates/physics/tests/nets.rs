//! Nobody is held for good who can't help it: where people are put back to who never stood firmly, or who are shut in.

mod made;

use glam::Vec3;
use made::{HERE, block, floor, land};
use physics::{EYES, Touch, Walker, Wish};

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

/// A shaft of two by two metres beside a table 35 m high: whoever walks off that falls in, and can't get out.
fn shaft() -> Touch {
    let mut list = floor(0.0);
    list.extend(block(Vec3::new(1.05, 0.0, -10.0), Vec3::new(25.0, 35.0, 10.0)));
    let solid = block(Vec3::new(-1.0, 0.0, -1.0), Vec3::new(1.0, 80.0, 1.0));
    // Its sides only, and the one at the table no higher than that.
    for mut t in solid.into_iter().filter(|t| t.iter().any(|p| p.y != t[0].y)) {
        if t.iter().all(|p| p.x == 1.0) {
            t.iter_mut().for_each(|p| p.y = p.y.min(35.0));
        }
        list.extend([t, [t[0], t[2], t[1]]]);
    }
    land(&list, false)
}

#[test]
fn whoever_runs_to_and_fro_in_a_closed_place_is_put_back_outside() {
    let t = shaft();
    let mut w = on(Vec3::new(20.0, 35.0, 0.0));
    let mut secs = 0.0;
    while w.feet().y > 1.0 {
        go(&t, &mut w, -Vec3::X, DT);
        secs += DT;
        assert!(secs < 30.0, "it doesn't fall in: {w:?}");
    }
    let freed = w.counts.freed;
    for k in 0..24 {
        let a = k as f32 * std::f32::consts::FRAC_PI_4;
        go(&t, &mut w, Vec3::new(a.cos(), 0.0, a.sin()), 0.3);
        if w.counts.freed > freed {
            break;
        }
    }
    assert!(w.counts.freed > freed && w.feet().y > 34.0 && w.feet().x > 1.0, "{w:?}");
}

#[test]
fn whoever_moves_on_one_spot_in_the_open_stays_there() {
    let t = land(&[floor(0.0), block(Vec3::new(2., 0., -3.), Vec3::new(4., 5., 3.))].concat(), false);
    let mut w = on(Vec3::ZERO);
    for k in 0..200 {
        let a = k as f32 * std::f32::consts::FRAC_PI_2;
        go(&t, &mut w, Vec3::new(a.cos(), 0.0, a.sin()), 0.2);
        assert!(w.feet().length() < 3.0, "{w:?}");
    }
    assert_eq!(w.counts.freed + w.counts.rescued, 0);
}
