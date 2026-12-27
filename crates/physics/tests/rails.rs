//! What holds whoever is on foot, and nobody else.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, floor, railed};
use physics::{Body, EYES, HORSE, Rider, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

/// A roof 60 m over the ground that ends at x = 0, with a rail unseen over its edge: 12 m high, its front to the roof.
fn roof() -> Touch {
    let house = block(Vec3::new(-20.0, 0.0, -90.0), Vec3::new(0.0, 60.0, 90.0));
    let p = |y: f32, z: f32| Vec3::new(-0.3, y, z);
    let rail: Vec<Tri> = vec![
        [p(60.0, -90.0), p(60.0, 90.0), p(72.0, 90.0)],
        [p(60.0, -90.0), p(72.0, 90.0), p(72.0, -90.0)],
    ];
    railed(&[floor(0.0), house].concat(), &rail)
}
fn on(x: f32, y: f32) -> Walker {
    Walker::new(Vec3::new(x, y + EYES, 0.0), Vec3::ZERO)
}
fn go(t: &Touch, w: &mut Walker, wish: Wish, secs: f32) {
    for _ in 0..(secs / DT) as u32 {
        w.go(t, &HERE, wish, DT);
    }
}
fn to(way: Vec3) -> Wish {
    Wish {
        way,
        look: way,
        run: true,
        ..Default::default()
    }
}

#[test]
fn nobody_on_foot_gets_over_the_edge_however_they_jump() {
    let t = roof();
    for slant in [0.0, 0.5, 1.0] {
        let way = Vec3::new(1.0, 0.0, slant).normalize();
        let mut w = on(-5.0, 60.0);
        go(&t, &mut w, to(way), 2.0);
        assert!(w.stands_on() == Some(2) && w.feet().x < -0.3, "{w:?}");
        for _ in 0..20 {
            go(
                &t,
                &mut w,
                Wish {
                    jump: true,
                    ..to(way)
                },
                DT,
            );
            go(&t, &mut w, to(way), 0.4);
            assert!(w.feet().x < -0.3 && w.feet().y > 59.9, "{w:?}");
        }
        assert_eq!(w.counts.rescued + w.counts.freed, 0);
    }
}

#[test]
fn whoever_comes_from_the_drop_is_let_in_and_whoever_glides_let_out() {
    let t = roof();
    // By a leap from outside.
    let mut w = Walker::new(Vec3::new(1.5, 62.0 + EYES, 0.0), Vec3::X * -8.0);
    go(&t, &mut w, to(-Vec3::X), 1.5);
    assert!(w.stands_on().is_some() && w.feet().x < -1.0, "{w:?}");
    // On a glider.
    let mut w = on(-12.0, 68.0);
    let holds = Wish {
        jump: true,
        holds: true,
        ..to(Vec3::X)
    };
    go(&t, &mut w, holds, DT);
    go(
        &t,
        &mut w,
        Wish {
            jump: false,
            ..holds
        },
        2.5,
    );
    assert!(w.glides() && w.feet().x > 1.0, "{w:?}");
}

#[test]
fn no_flyer_and_no_mount_notices_it() {
    let t = roof();
    let (from, way) = (Vec3::new(-3.0, 62.0, 0.0), Vec3::X * 6.0);
    for body in [Body::ball(0.5), Body::capsule(0.3, 1.8)] {
        assert_eq!(t.sweep(&HERE, &body, from, way), None);
        assert!(t.slide(&HERE, &body, from, way).to.distance(from + way) < 1e-3);
        let hit = t.sweep(&HERE, &body.on_foot(), from, way).expect("held");
        assert!((hit.kind, hit.normal.x < -0.99) == (2, true), "{hit:?}");
        assert_eq!(t.sweep(&HERE, &body.on_foot(), from + way, -way), None);
        // Nobody is pushed out of it, on foot or not.
        let beside = Vec3::new(-0.4, 65.0, 0.0);
        assert_eq!(t.out_of(&HERE, &body.on_foot(), beside), Vec3::ZERO);
    }
    assert!(!t.inside(&HERE, Vec3::new(-3.0, 65.0, 0.0)));
    let mut r = Rider::on(
        &HORSE,
        Vec3::new(-8.0, 60.0 + HORSE.hovers, 0.0),
        Vec3::ZERO,
        0.0,
    );
    for _ in 0..240 {
        r.go(&t, &HERE, to(Vec3::X), None, DT);
    }
    assert!(r.feet().x > 0.0, "{:?}", r.feet());
}
