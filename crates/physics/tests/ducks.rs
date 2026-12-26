//! Under things that hang a little lower than somebody is tall: they duck and walk on, and never into anything.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, floor, land};
use physics::{Body, EYES, TALL, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
fn go(w: &mut Walker, t: &Touch, way: Vec3, run: bool, jump: bool) {
    let wish = Wish {
        way,
        run,
        jump,
        ..Default::default()
    };
    w.go(t, &HERE, wish, DT);
}
fn goes(w: &mut Walker, t: &Touch, way: Vec3, run: bool, frames: usize) {
    for _ in 0..frames {
        go(w, t, way, run, false);
    }
}
/// Somebody of full height has room there.
fn has_room(t: &Touch, w: &Walker) -> bool {
    let middle = w.feet() + Vec3::Y * (TALL * 0.5 + 0.004);
    t.out_of(&HERE, &Body::capsule(0.3, TALL), middle) == Vec3::ZERO
}
/// Something 3 m ahead that hangs down to so high over the floor, and is so deep.
fn hangs(low: f32, deep: f32) -> Vec<Tri> {
    block(Vec3::new(3.0, low, -5.0), Vec3::new(3.0 + deep, 4.0, 5.0))
}
/// A cloth: one sheet without any thickness.
fn cloth(low: f32) -> Vec<Tri> {
    let p = |y: f32, z: f32| Vec3::new(3.0, y, z);
    vec![
        [p(low, -5.0), p(low, 5.0), p(4.0, 5.0)],
        [p(low, -5.0), p(4.0, 5.0), p(4.0, -5.0)],
    ]
}

#[test]
fn they_duck_under_what_stops_only_their_head() {
    for low in [1.79, 1.76, 1.71, 1.66] {
        let things = [cloth(low), hangs(low, 0.1), hangs(low, 3.0)];
        for (i, thing) in things.into_iter().enumerate() {
            let t = land(&[floor(0.0), thing].concat(), i == 0);
            for run in [false, true] {
                for aside in [0.0, 0.6, 1.5] {
                    let mut w = on(Vec3::new(0.0, 0.0, -2.0));
                    let way = Vec3::new(1.0, 0.0, aside).normalize();
                    let mut late = 0;
                    for _ in 0..300 {
                        let from = w.feet();
                        go(&mut w, &t, way, run, false);
                        let got = (w.feet() - from).dot(way);
                        late += usize::from(got < 0.5 * DT * 5.0);
                        assert!(w.feet().y.abs() < 0.02, "{low} {i}: {w:?}");
                        if w.feet().x > 7.0 {
                            break;
                        }
                    }
                    let what = format!("{low} {i} {run} {aside}: {late} {w:?}");
                    assert!(w.feet().x > 7.0, "{what}");
                    // They don't stop before it either.
                    assert!(late < 12, "{what}");
                    goes(&mut w, &t, way, run, 30);
                    let eyes = w.eyes().y - w.feet().y;
                    assert!(has_room(&t, &w) && (eyes - EYES).abs() < 0.01, "{what}");
                }
            }
        }
    }
}

#[test]
fn nobody_gets_under_what_is_lower_or_into_what_stands() {
    // Too low to duck.
    for low in [1.6, 1.2, 0.8] {
        let t = land(&[floor(0.0), hangs(low, 3.0)].concat(), false);
        let mut w = on(Vec3::ZERO);
        goes(&mut w, &t, Vec3::X, true, 200);
        assert!(w.feet().x < 2.95, "{low}: {w:?}");
        assert!(
            (w.eyes().y - w.feet().y - EYES).abs() < 0.01,
            "{low}: {w:?}"
        );
        assert!(has_room(&t, &w), "{low}: {w:?}");
    }
    // A wall behind the thing that hangs, and a ceiling that comes down further and further.
    let wall = block(Vec3::new(3.6, -1.0, -5.0), Vec3::new(9.0, 4.0, 5.0));
    let p = |x: f32, y: f32, z: f32| Vec3::new(x, y, z);
    let slope = vec![
        [p(2.0, 2.2, -5.0), p(9.0, 1.2, -5.0), p(9.0, 1.2, 5.0)],
        [p(2.0, 2.2, -5.0), p(9.0, 1.2, 5.0), p(2.0, 2.2, 5.0)],
    ];
    for (i, more) in [[hangs(1.7, 0.1), wall].concat(), slope]
        .into_iter()
        .enumerate()
    {
        let t = land(&[floor(0.0), more].concat(), true);
        let mut w = on(Vec3::ZERO);
        goes(&mut w, &t, Vec3::X, true, 300);
        let far = if i == 0 { 3.31 } else { 6.1 };
        assert!(w.feet().x < far && w.feet().y.abs() < 0.02, "{i}: {w:?}");
        // And the same way back out, to stand up straight.
        goes(&mut w, &t, -Vec3::X, false, 200);
        assert!(w.feet().x < 1.0 && has_room(&t, &w), "{i}: {w:?}");
        assert!((w.eyes().y - w.feet().y - EYES).abs() < 0.01, "{i}: {w:?}");
    }
}

#[test]
fn under_it_they_can_stop_turn_and_jump() {
    let t = land(&[floor(0.0), hangs(1.7, 3.0)].concat(), false);
    let mut w = on(Vec3::ZERO);
    for _ in 0..200 {
        if w.feet().x < 4.5 {
            go(&mut w, &t, Vec3::X, false, false);
        }
    }
    assert!((4.5..5.0).contains(&w.feet().x), "{w:?}");
    let at = w.feet();
    goes(&mut w, &t, Vec3::ZERO, false, 120);
    assert!(
        w.feet().distance(at) < 0.4 && w.stands_on().is_some(),
        "{w:?}"
    );
    // The eyes stay under the ceiling, and nobody jumps up into it.
    assert!(w.eyes().y < 1.7, "{w:?}");
    for i in 0..120 {
        go(&mut w, &t, Vec3::ZERO, false, i % 30 == 0);
        assert!(w.feet().y < 0.12 && w.eyes().y < 1.75, "{w:?}");
    }
    goes(&mut w, &t, Vec3::Z, false, 30);
    assert!(w.feet().z > 1.5, "{w:?}");
    goes(&mut w, &t, -Vec3::X, true, 120);
    assert!(w.feet().x < 0.0 && has_room(&t, &w), "{w:?}");
    assert_eq!(w.counts, Default::default());
}

#[test]
fn a_wall_a_low_step_and_a_slope_make_nobody_duck() {
    let wall = block(Vec3::new(3.0, -1.0, -5.0), Vec3::new(9.0, 9.0, 5.0));
    let step = block(Vec3::new(3.0, -1.0, -5.0), Vec3::new(9.0, 0.4, 5.0));
    for more in [wall, step] {
        let t = land(&[floor(0.0), more].concat(), false);
        for aside in [0.0, 0.5, 2.0] {
            let mut w = on(Vec3::new(0.0, 0.0, -4.0));
            let way = Vec3::new(1.0, 0.0, aside).normalize();
            for _ in 0..80 {
                go(&mut w, &t, way, false, false);
                // On a step the eyes come after. They are never lower than that.
                assert!(w.eyes().y > 1.69, "{aside}: {w:?}");
            }
        }
    }
}

#[test]
fn a_low_roof_is_no_pit() {
    // Against a table, or a wall, under a roof that they fit under: they stay there as long as they press, and come out again.
    for (low, high) in [(1.7, 1.0), (1.7, 4.0), (2.0, 1.0)] {
        let table = block(Vec3::new(6.0, -1.0, -9.0), Vec3::new(7.0, high, 9.0));
        let roof = block(Vec3::new(2.0, low, -9.0), Vec3::new(9.0, 4.0, 9.0));
        let t = land(&[floor(0.0), roof, table].concat(), false);
        let mut w = on(Vec3::ZERO);
        goes(&mut w, &t, Vec3::X, false, 900);
        assert!(
            w.feet().x > 5.6 && w.counts.freed == 0,
            "{low} {high}: {w:?}"
        );
        goes(&mut w, &t, -Vec3::X, false, 120);
        assert!(w.feet().x < 1.0 && has_room(&t, &w), "{low} {high}: {w:?}");
    }
}

/// On which side of a face somebody is goes by their middle, and that is lower while they duck. In Cratefall people who were
/// behind the face of a leaning rock ducked, got further into it than they ever do at full height, and went through it.
#[test]
fn nobody_ducks_through_a_leaning_face_from_behind() {
    // It lies 4 m ahead at the height of somebody's middle, and further off lower down.
    let p = |y: f32, z: f32| Vec3::new(4.0 - 0.5 * (y - TALL * 0.5), y, z);
    let face = vec![
        [p(-1.0, -5.0), p(6.0, -5.0), p(6.0, 5.0)],
        [p(-1.0, -5.0), p(6.0, 5.0), p(-1.0, 5.0)],
    ];
    let normal = (face[0][1] - face[0][0]).cross(face[0][2] - face[0][0]);
    let face: Vec<Tri> = if normal.x > 0.0 { face } else { face.into_iter().map(|[a, b, c]| [a, c, b]).collect() };
    for low in [1.76, 1.71, 1.66] {
        let beam = block(Vec3::new(3.6, low, -5.0), Vec3::new(6.0, 6.0, 5.0));
        let t = land(&[floor(0.0), face.clone(), beam].concat(), false);
        for run in [false, true] {
            for aside in [0.0, 0.6, 1.5] {
                let mut w = on(Vec3::new(0.0, 0.0, -2.0));
                let (way, mut far) = (Vec3::new(1.0, 0.0, aside).normalize(), 0.0f32);
                for _ in 0..300 {
                    go(&mut w, &t, way, run, false);
                    far = far.max(w.feet().x);
                }
                assert!(far < 4.005, "{low} {run} {aside}: {far} {w:?}");
            }
        }
    }
}
