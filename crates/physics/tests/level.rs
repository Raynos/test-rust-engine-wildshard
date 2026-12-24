//! Two overlapping flat decks, the upper one 1 to 3 cm higher, its edge slanted.

mod made;

use glam::Vec3;
use made::{HERE, Rng, Tri, land};
use physics::{EYES, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

/// Triangles over x from `a` to `b`, cut at slanted lines; heights by `y`.
fn deck(rng: &mut Rng, [a, b]: [f32; 2], slant: f32, y: &dyn Fn(f32) -> f32) -> Vec<Tri> {
    let mut list = vec![];
    let mut x = a;
    let p = |x: f32, z: f32| Vec3::new(x + slant * z, y(x + slant * z), z);
    while x < b {
        let n = (x + 0.7 + rng.next()).min(b);
        let mid = rng.next() * 2.0 - 1.0;
        for (l, h) in [(-4.0, mid), (mid, 4.0)] {
            list.push([p(x, l), p(x, h), p(n, h)]);
            list.push([p(x, l), p(n, h), p(n, l)]);
        }
        x = n;
    }
    list
}

/// Crossings in which it got less than 1 cm on in some second, and how many there were.
fn holds(tilt: f32) -> (Vec<String>, u32) {
    let mut rng = Rng(7);
    let (mut held, mut all) = (vec![], 0);
    for scene in 0..60 {
        let rise = 0.01 + 0.02 * rng.next();
        let slant = (rng.next() - 0.5) * 0.6;
        let mut list = deck(&mut rng, [-9.0, 1.5], 0.0, &|x| tilt * -x);
        list.extend(deck(&mut rng, [0.0, 9.0], slant, &|_| rise));
        let t = land(&list, false);
        for k in 0..40 {
            let side = if k % 2 == 1 { -1.0 } else { 1.0 };
            let turn = (rng.next() - 0.5) * 0.2;
            let way = Vec3::new(turn.cos(), 0.0, turn.sin()) * side;
            let from = Vec3::new(-5.0 * side + rng.next(), 0.1, rng.next() - 0.5);
            let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::ZERO);
            for _ in 0..30 {
                w.go(&t, &HERE, Wish::default(), DT);
            }
            all += 1;
            let mut since = (w.feet(), 0);
            for _ in 0..90 {
                let wish = Wish {
                    way,
                    ..Default::default()
                };
                w.go(&t, &HERE, wish, DT);
                since.1 += 1;
                if w.feet().distance(since.0) > 0.01 {
                    since = (w.feet(), 0);
                }
                if since.1 >= 60 {
                    held.push(format!("tilt {tilt} scene {scene} walk {k}: {}", w.feet()));
                    break;
                }
            }
        }
    }
    (held, all)
}

/// The floor's normal is 0.99999994 long, and the way on it points down by some micrometres. Rapier took
/// that for slipping down and gave no way at all, and the walker kept that answer for good.
#[test]
fn a_level_floor_holds_nobody() {
    for tilt in [0.0, 0.001, 0.003, 0.01] {
        let (held, all) = holds(tilt);
        assert!(held.is_empty(), "{} of {all} held: {held:?}", held.len());
    }
}

/// Its first form was withdrawn: it let go of everybody who hung for half a second, wherever that led, and more people
/// went through something solid at Brasscap's trains and lifts than without it. Old branches still have it, and a merge
/// brings it back without a conflict.
#[test]
fn the_withdrawn_cure_for_who_hangs_in_rock_is_not_back() {
    let walker = include_str!("../src/walker.rs");
    assert!(!walker.contains("falls_through") || walker.contains("&& leads_out("), "032864fa is back in walker.rs");
}

/// The rule that no mover pushes anybody through a wall once held people in rock where nothing moves: from inside it
/// the way out is barred by the rock itself. They crept or stood there for good, and eight ways in the zones were lost.
#[test]
fn whoever_is_in_rock_that_stands_still_comes_out_and_walks_on() {
    let wall = made::block(Vec3::new(-1.4, -9.0, -9.0), Vec3::new(-1.2, 9.0, 9.0));
    let slope = |x: f32, z: f32| Vec3::new(x, x, z);
    let slope = vec![
        [slope(-9.0, -9.0), slope(-9.0, 9.0), slope(9.0, 9.0)],
        [slope(-9.0, -9.0), slope(9.0, 9.0), slope(9.0, -9.0)],
    ];
    let beside = [made::floor(0.0), wall].concat();
    for (rock, double, depths, far) in [
        (&beside, false, &[0.05, 0.2, 0.35, 0.85][..], 6.0),
        (&slope, false, &[0.05, 0.35, 0.55, 0.85], 6.0),
        (&made::floor(0.0), true, &[0.95, 1.05, 1.15], 4.0),
    ] {
        let t = land(rock, double);
        for deep in depths {
            let mut w = Walker::new(Vec3::Y * (EYES - deep), Vec3::ZERO);
            for _ in 0..90 {
                let wish = Wish {
                    way: Vec3::Z,
                    ..Default::default()
                };
                w.go(&t, &HERE, wish, DT);
            }
            assert!(w.feet().z > far, "from {deep} m deep to {}", w.feet());
        }
    }
}

/// Beside the seam of two triangles each pushed them out over the seam and into the other one, to and fro, and they
/// stayed there. A rounding step that came out differently each time had let some of them go.
#[test]
fn nobody_stays_in_a_floor_where_two_triangles_meet() {
    let t = land(&made::floor(0.0), true);
    let mut stuck = vec![];
    for cm in 0..120 {
        for k in 0..12 {
            let deep = cm as f32 * 0.01;
            let at = Vec3::new(k as f32 * 0.137, 0.0, k as f32 * -0.211);
            let mut w = Walker::new(at + Vec3::Y * (EYES - deep), Vec3::ZERO);
            for _ in 0..90 {
                let wish = Wish {
                    way: Vec3::Z,
                    ..Default::default()
                };
                w.go(&t, &HERE, wish, DT);
            }
            if w.feet().z < at.z + 4.0 {
                stuck.push((deep, k, w.feet()));
            }
        }
    }
    assert!(stuck.is_empty(), "{} stay: {stuck:?}", stuck.len());
}
