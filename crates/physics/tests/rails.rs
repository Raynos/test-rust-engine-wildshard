//! What holds whoever is on foot, and nobody else.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, floor, land, railed};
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

/// They come down from a hill 3.5 m high into a pit from which no jump leads out, and press on to all sides but back to the
/// hill for 20 s. An unseen wall of so many metres stands across the pit, its back to the hill. Whether they were put back
/// or led up there, and where they are.
fn into_a_pit(high: Option<f32>) -> (u32, Vec3) {
    let b = |x: [f32; 2], y: f32, z: [f32; 2]| block(Vec3::new(x[0], -0.5, z[0]), Vec3::new(x[1], y, z[1]));
    let list = [
        floor(0.0),
        b([-30.0, -0.8], 9.0, [-30.0, 30.0]),
        b([0.7, 30.0], 3.5, [-30.0, 30.0]),
        b([-0.9, 0.8], 9.0, [-30.0, -0.6]),
        b([-0.9, 0.8], 9.0, [0.6, 30.0]),
    ]
    .concat();
    let t = high.map_or_else(
        || land(&list, false),
        |high| {
            let [a, b] = [Vec3::new(0.0, 0.0, 0.6), Vec3::new(0.0, 0.0, -0.6)];
            let up = Vec3::Y * high;
            railed(&list, &[[a, b + up, b], [a, a + up, b + up]])
        },
    );
    let mut w = on(6.0, 3.5);
    let walk = |way: Vec3| Wish { way, ..Default::default() };
    go(&t, &mut w, walk(Vec3::NEG_X), 2.0);
    assert!(w.feet().x < -0.35 && w.feet().y < 0.1, "{high:?}: {:?}", w.feet());
    for i in 0..50 {
        let (s, c) = (std::f32::consts::FRAC_PI_4 * [2, 3, 4, 5, 6][i % 5] as f32).sin_cos();
        go(&t, &mut w, walk(Vec3::new(c, 0.0, s)), 0.4);
        if w.counts.freed + w.counts.led > 0 {
            break;
        }
    }
    // Whoever is led needs a moment.
    go(&t, &mut w, walk(Vec3::ZERO), 4.0);
    assert_eq!(w.counts.rescued, 0);
    (w.counts.freed + w.counts.led, w.feet())
}
#[test]
fn nobody_is_put_back_past_it_out_of_a_pit() {
    // Without it they get back to where they came from.
    let (freed, feet) = into_a_pit(None);
    assert!(freed == 1 && feet.x > 0.7 && feet.y > 3.4, "{freed} {feet:?}");
    for high in [0.3, 1.0, 9.0] {
        let (freed, feet) = into_a_pit(Some(high));
        assert!(freed == 0 && feet.x < 0.0, "{high} m: {freed} {feet:?}");
    }
}
