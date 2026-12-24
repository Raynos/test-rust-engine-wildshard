//! Over ledges and low walls, and never by accident or through anything.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, floor, land};
use physics::{EYES, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
fn go(w: &mut Walker, t: &Touch, way: Vec3, jump: bool) {
    let wish = Wish {
        way,
        jump,
        run: false,
        ..Default::default()
    };
    w.go(t, &HERE, wish, DT);
}
fn walks(t: &Touch, from: Vec3, way: Vec3, secs: f32) -> Walker {
    let mut w = on(from);
    for _ in 0..(secs / DT) as u32 {
        go(&mut w, t, way, false);
    }
    w
}
/// A box 17 m deep whose front is 3 m ahead.
fn ledge(high: f32) -> Vec<Tri> {
    block(Vec3::new(3.0, -1.0, -9.0), Vec3::new(20.0, high, 9.0))
}

#[test]
fn walking_against_a_ledge_leads_up_in_one_smooth_pull() {
    for cm in (65..=215).step_by(10) {
        let high = cm as f32 / 100.0;
        let t = land(&[floor(0.0), ledge(high)].concat(), false);
        for aside in [0.0, 0.4] {
            let mut w = on(Vec3::ZERO);
            let way = Vec3::new(1.0, 0.0, aside).normalize();
            let (mut last, mut rise, mut pulls, mut was) = (w.eyes(), 0.0, 0, false);
            for i in 0..150 {
                go(&mut w, &t, way, false);
                let now = w.climbing().is_some();
                pulls += (now && !was) as u32;
                was = now;
                let eyes = w.eyes();
                if i > 20 {
                    let r = eyes.y - last.y;
                    assert!(r > -0.02, "{high} m: down {r} at {i}");
                    assert!(
                        (r - rise).abs() < 0.03,
                        "{high} m: jerk {} at {i}",
                        r - rise
                    );
                    rise = r;
                }
                last = eyes;
            }
            let f = w.feet();
            assert!(
                (f.y - high).abs() < 0.02 && f.x > 3.2,
                "{high} {aside}: {w:?}"
            );
            assert_eq!(pulls, 1, "{high} m");
            assert_eq!(w.counts, Default::default());
        }
    }
}

#[test]
fn what_is_too_high_needs_a_jump_and_what_is_far_too_high_stays() {
    for (high, jumps, up) in [
        (2.4, 0, false),
        (2.4, 1, true),
        (3.2, 1, true),
        (4.4, 2, true),
        (6.0, 2, false),
    ] {
        let t = land(&[floor(0.0), ledge(high)].concat(), false);
        let mut w = on(Vec3::X);
        for i in 0..200 {
            let jump = jumps > 0 && i == 50 || jumps > 1 && i == 70;
            go(&mut w, &t, Vec3::X, jump);
        }
        assert_eq!(
            (w.feet().y - high).abs() < 0.02,
            up,
            "{high} {jumps}: {w:?}"
        );
    }
}

#[test]
fn whoever_walks_past_or_stands_still_stays_down() {
    let t = land(&[floor(0.0), ledge(1.0)].concat(), false);
    for deg in [40.0f32, 50.0, 70.0, 85.0] {
        let (s, c) = deg.to_radians().sin_cos();
        let mut w = on(Vec3::new(2.0, 0.0, -8.0));
        for _ in 0..120 {
            go(&mut w, &t, Vec3::new(c, 0.0, s), false);
            assert!(w.climbing().is_none() && w.feet().y < 0.02, "{deg}: {w:?}");
        }
    }
    let mut w = walks(&t, Vec3::X, Vec3::X, 0.3);
    for _ in 0..120 {
        go(&mut w, &t, Vec3::ZERO, false);
        assert!(w.climbing().is_none() && w.feet().y < 0.02);
    }
}

#[test]
fn a_low_wall_is_crossed_and_a_railing_is_not() {
    let wall = |thick: f32, high: f32| {
        block(
            Vec3::new(3.0, -1.0, -9.0),
            Vec3::new(3.0 + thick, high, 9.0),
        )
    };
    let t = land(&[floor(0.0), wall(0.4, 1.1)].concat(), false);
    let w = walks(&t, Vec3::ZERO, Vec3::X, 3.0);
    assert!(w.feet().x > 4.0 && w.feet().y < 0.02, "{w:?}");
    let t = land(&[floor(0.0), wall(0.06, 1.1)].concat(), false);
    let w = walks(&t, Vec3::ZERO, Vec3::X, 3.0);
    assert!(w.feet().x < 3.0 && w.feet().y < 0.02, "{w:?}");
}

#[test]
fn there_must_be_room_above_and_nothing_is_passed_through() {
    let lid =
        |x: f32, y: f32, thick: f32| block(Vec3::new(x, y, -9.0), Vec3::new(9.0, y + thick, 9.0));
    // A ceiling too low to stand under, one just high enough, and a window with 2 m of room.
    for (ceiling, up) in [(2.7, false), (3.0, true), (3.5, true)] {
        let t = land(
            &[floor(0.0), ledge(1.0), lid(3.0, ceiling, 3.0)].concat(),
            false,
        );
        let w = walks(&t, Vec3::ZERO, Vec3::X, 2.0);
        assert_eq!(w.feet().y > 0.9, up, "{ceiling}: {w:?}");
    }
    // A roof over the one who climbs, too low for the head on the way up.
    let t = land(
        &[floor(0.0), ledge(1.5), lid(-9.0, 2.5, 0.2)].concat(),
        false,
    );
    let w = walks(&t, Vec3::ZERO, Vec3::X, 2.0);
    assert!(w.feet().y < 0.02 && w.feet().x < 3.0, "{w:?}");
    // The same roof as a sheet that is solid only from above, as many floors are.
    let sheet = |y: f32| {
        let p = |x: f32, z: f32| Vec3::new(x, y, z);
        vec![
            [p(-9., -9.), p(-9., 9.), p(9., 9.)],
            [p(-9., -9.), p(9., 9.), p(9., -9.)],
        ]
    };
    let t = land(&[floor(0.0), ledge(1.5), sheet(2.5)].concat(), false);
    let w = walks(&t, Vec3::ZERO, Vec3::X, 2.0);
    assert!(w.feet().y < 0.02 && w.feet().x < 3.0, "{w:?}");
    // And as a thin wall that stands on the ledge and is solid only from behind.
    let q = |y: f32, z: f32| Vec3::new(3.2, y, z);
    let back = vec![
        [q(1.0, -9.), q(5.0, 9.), q(1.0, 9.)],
        [q(1.0, -9.), q(5.0, -9.), q(5.0, 9.)],
    ];
    for turned in [false, true] {
        let mut wall = back.clone();
        if turned {
            wall.iter_mut().for_each(|t| t.swap(1, 2));
        }
        let t = land(&[floor(0.0), ledge(1.0), wall].concat(), false);
        let w = walks(&t, Vec3::ZERO, Vec3::X, 2.0);
        assert!(w.feet().y < 0.02 && w.feet().x < 3.0, "{turned} {w:?}");
    }
}

#[test]
fn stepping_back_lets_go() {
    let t = land(&[floor(0.0), ledge(2.0)].concat(), false);
    let mut w = on(Vec3::X * 2.0);
    while w.climbing().is_none_or(|c| c.part < 0.4) {
        go(&mut w, &t, Vec3::X, false);
    }
    for _ in 0..60 {
        go(&mut w, &t, -Vec3::X, false);
    }
    assert!(w.feet().y < 0.02 && w.feet().x < 2.6, "{w:?}");
}

#[test]
fn nobody_goes_over_a_parapet_into_the_deep_by_holding_a_key() {
    let list = [
        floor(-10.0),
        block(Vec3::new(-9.0, -11.0, -9.0), Vec3::new(3.0, 0.0, 9.0)),
        block(Vec3::new(3.0, -11.0, -9.0), Vec3::new(3.6, 1.1, 9.0)),
    ];
    let t = land(&list.concat(), false);
    let mut w = walks(&t, Vec3::ZERO, Vec3::X, 4.0);
    assert!((w.feet().y - 1.1).abs() < 0.02, "{w:?}");
    go(&mut w, &t, Vec3::ZERO, false);
    for _ in 0..120 {
        go(&mut w, &t, Vec3::X, false);
    }
    assert!(w.feet().y < -9.0, "{w:?}");
}

#[test]
fn it_is_the_same_at_any_number_of_pictures() {
    let t = land(&[floor(0.0), ledge(1.4)].concat(), false);
    let ends = [30.0, 60.0, 120.0].map(|fps: f32| {
        let mut w = on(Vec3::ZERO);
        for _ in 0..(2.0 * fps) as u32 {
            let wish = Wish {
                way: Vec3::X,
                ..Default::default()
            };
            w.go(&t, &HERE, wish, 1.0 / fps);
        }
        w.feet()
    });
    assert!(ends.iter().all(|e| e.distance(ends[0]) < 0.06), "{ends:?}");
}
