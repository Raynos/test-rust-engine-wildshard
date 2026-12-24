//! Nobody is held for good who can't help it: where people are put back to who never stood firmly.

mod made;

use glam::Vec3;
use made::{HERE, block, land};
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
