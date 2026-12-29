//! Somebody on foot in small made-up zones.

mod made;

use glam::Vec3;
use made::{HERE, Rng, Tri, block, floor, land};
use physics::{Ask, EYES, Near, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
fn walk(way: Vec3) -> Wish {
    Wish {
        way,
        ..Default::default()
    }
}

/// Goes on for so many seconds; returns the most its eyes rose or sank from one picture to
/// the next.
fn go(t: &Touch, w: &mut Walker, wish: Wish, secs: f32) -> f32 {
    let mut most = 0.0f32;
    for i in 0..(secs / DT).round() as u32 {
        let y = w.eyes().y;
        w.go(
            t,
            &HERE,
            Wish {
                jump: wish.jump && i == 0,
                ..wish
            },
            DT,
        );
        most = most.max((w.eyes().y - y).abs());
    }
    most
}

fn near(a: Vec3, b: Vec3, d: f32) -> bool {
    a.distance(b) < d
}

/// A slope that rises along x, so many degrees, from x = 0.
fn slope(degrees: f32) -> Vec<[Vec3; 3]> {
    let up = degrees.to_radians().tan() * 40.0;
    let p = |x: f32, z: f32| Vec3::new(x, x / 40.0 * up, z);
    vec![
        [p(0., -9.), p(0., 9.), p(40., 9.)],
        [p(0., -9.), p(40., 9.), p(40., -9.)],
    ]
}

#[test]
fn walks_and_runs_at_its_speed_and_stops() {
    let t = land(&floor(0.0), false);
    let mut w = on(Vec3::Y);
    go(&t, &mut w, Wish::default(), 1.0);
    assert!(
        near(w.feet(), Vec3::ZERO, 0.01) && w.stands_on() == Some(2),
        "{w:?}"
    );
    go(&t, &mut w, walk(Vec3::X), 1.0);
    let x = w.feet().x;
    go(&t, &mut w, walk(Vec3::X), 2.0);
    assert!((w.feet().x - x - 10.0).abs() < 0.05, "{w:?}");
    let x = w.feet().x;
    go(
        &t,
        &mut w,
        Wish {
            run: true,
            ..walk(Vec3::X)
        },
        0.5,
    );
    let x2 = w.feet().x;
    assert!(x2 - x > 4.0);
    go(
        &t,
        &mut w,
        Wish {
            run: true,
            ..walk(Vec3::X)
        },
        1.0,
    );
    assert!((w.feet().x - x2 - 10.0).abs() < 0.1);
    go(&t, &mut w, Wish::default(), 1.0);
    let at = w.feet();
    go(&t, &mut w, Wish::default(), 1.0);
    assert!(near(w.feet(), at, 1e-4), "{at} {w:?}");
}

#[test]
fn jumps_and_jumps_again_but_not_a_third_time() {
    let t = land(&floor(0.0), false);
    let top = |jumps: &[u32]| {
        let mut w = on(Vec3::ZERO);
        go(&t, &mut w, Wish::default(), 0.5);
        let mut top = 0.0f32;
        for i in 0..150 {
            let wish = Wish {
                jump: jumps.contains(&i),
                ..Default::default()
            };
            w.go(&t, &HERE, wish, DT);
            top = top.max(w.feet().y);
        }
        assert!(near(w.feet(), Vec3::ZERO, 0.01), "came down again");
        top
    };
    let (one, two) = (top(&[0]), top(&[0, 18]));
    assert!((1.2..1.4).contains(&one), "{one}");
    assert!((2.3..2.8).contains(&two), "{two}");
    assert!((top(&[0, 18, 34]) - two).abs() < 0.01);
}

#[test]
fn climbs_stairs_up_and_down_without_jerks() {
    for rise in [0.18f32, 0.3, 0.48] {
        let mut list = floor(0.0);
        for i in 0..10 {
            let x = 2.0 + i as f32 * 0.6;
            let y = (i + 1) as f32 * rise;
            list.extend(block(Vec3::new(x, -1.0, -3.0), Vec3::new(20.0, y, 3.0)));
        }
        let t = land(&list, false);
        let mut w = on(Vec3::ZERO);
        let jerk = go(&t, &mut w, walk(Vec3::X), 3.0);
        assert!(
            w.feet().x > 12.0 && (w.feet().y - rise * 10.0).abs() < 0.02,
            "{rise}: {w:?}"
        );
        // The stairs' own slope, and a little.
        let steady = rise / 0.6 * 5.0 * DT;
        assert!(
            jerk < steady * 2.2 + 0.02,
            "{rise} jerks {jerk}, against {steady}"
        );
        let mut low = 0;
        for _ in 0..180 {
            w.go(&t, &HERE, walk(-Vec3::X), DT);
            low += u32::from(w.stands_on().is_none());
        }
        assert!(
            near(w.feet().with_x(0.0), Vec3::ZERO, 0.02),
            "{rise}: {w:?}"
        );
        assert_eq!(low, 0, "{rise}: left the ground on the way down");
    }
}

/// Each riser once took a part of the way ahead, so whoever ran up a flight went 7 m/s in one picture and 10 in the next.
#[test]
fn keeps_its_speed_up_a_flight() {
    // Rise and tread of a house's stairs and of a street's.
    for [rise, tread] in [[0.17f32, 0.28f32], [0.2, 0.25], [0.12, 0.4], [0.3, 0.3]] {
        let mut list = floor(0.0);
        for i in 0..24 {
            let x = 4.0 + i as f32 * tread;
            list.extend(block(Vec3::new(x, -1.0, -9.0), Vec3::new(30.0, (i + 1) as f32 * rise, 9.0)));
        }
        let t = land(&list, false);
        for run in [false, true] {
            for aside in [0.0f32, 20.0, 45.0] {
                let way = Vec3::new(aside.to_radians().cos(), 0.0, aside.to_radians().sin());
                let mut w = on(Vec3::ZERO);
                let top = if run { 10.0 } else { 5.0 };
                let (mut least, mut most, mut n) = (f32::MAX, 0.0f32, 0);
                for _ in 0..240 {
                    let from = w.feet();
                    w.go(&t, &HERE, Wish { run, ..walk(way) }, DT);
                    let to = w.feet();
                    if from.x > 4.0 && to.x < 4.0 + 23.0 * tread {
                        let v = (to - from).with_y(0.0).length() / DT;
                        (least, most, n) = (least.min(v), most.max(v), n + 1);
                    }
                }
                println!("rise {rise}, tread {tread}, {aside} degrees, {top} m/s: {least:.2} to {most:.2} in {n} pictures");
                assert!(n > 20 && least > top * 0.85 && most < top * 1.03, "{rise} on {tread}, {aside} degrees: {least} to {most} of {top}");
            }
        }
    }
}

/// A low box at the foot of a wall, and somebody running at both askew: once up on its lip and off again, ten times a second.
#[test]
fn takes_a_low_box_along_a_wall_without_shaking() {
    for high in [0.2f32, 0.37, 0.45] {
        let list = [
            floor(0.0),
            block(Vec3::new(-20.0, -1.0, 0.0), Vec3::new(20.0, 6.0, 1.0)),
            block(Vec3::new(2.0, -1.0, -0.38), Vec3::new(2.5, high, 0.1)),
        ]
        .concat();
        let t = land(&list, false);
        for degrees in [30.0f32, 54.0, 70.0] {
            for run in [false, true] {
                let way = Vec3::new(degrees.to_radians().cos(), 0.0, degrees.to_radians().sin());
                let mut w = on(Vec3::new(0.0, 0.0, -1.0));
                let (mut turns, mut last) = (0, 0.0f32);
                for _ in 0..360 {
                    let from = w.feet().y;
                    w.go(&t, &HERE, Wish { run, ..walk(way) }, DT);
                    let up = w.feet().y - from;
                    if up.abs() > 0.02 {
                        turns += u32::from(up * last < 0.0);
                        last = up;
                    }
                }
                println!("{high} m, {degrees} degrees, run {run}: {turns} turns, at {}", w.feet());
                assert!(turns <= 2 && w.feet().x > 3.0, "{high} m, {degrees} degrees, run {run}: {turns} turns, at {}", w.feet());
            }
        }
    }
}

#[test]
fn a_wall_too_high_for_a_step_stops_it() {
    let list = [
        floor(0.0),
        block(Vec3::new(3., -1., -9.), Vec3::new(9., 2.3, 9.)),
    ]
    .concat();
    let t = land(&list, false);
    let mut w = on(Vec3::ZERO);
    go(&t, &mut w, walk(Vec3::X), 3.0);
    assert!(
        (w.feet().x - 2.7).abs() < 0.02 && w.feet().y < 0.02,
        "{w:?}"
    );
    // A jump gets it up there.
    go(
        &t,
        &mut w,
        Wish {
            jump: true,
            ..walk(Vec3::X)
        },
        1.0,
    );
    assert!((w.feet().y - 2.3).abs() < 0.02, "{w:?}");
}

#[test]
fn holds_on_slopes_and_slides_off_steep_ones() {
    for (degrees, holds) in [
        (20.0, true),
        (45.0, true),
        (49.0, true),
        (55.0, false),
        (70.0, false),
    ] {
        let t = land(&[slope(degrees), floor(-0.01)].concat(), false);
        let x = 8.0f32;
        let mut w = on(Vec3::new(x, x * degrees.to_radians().tan() + 0.3, 0.0));
        go(&t, &mut w, Wish::default(), 1.0);
        let at = w.feet();
        go(&t, &mut w, Wish::default(), 3.0);
        assert_eq!(near(w.feet(), at, 0.001), holds, "{degrees}: {at} {w:?}");
        if !holds {
            assert!(w.feet().x < 1.0, "{degrees}: {w:?}");
            // Nor can it be walked up.
            go(
                &t,
                &mut w,
                Wish {
                    run: true,
                    ..walk(Vec3::X)
                },
                3.0,
            );
            assert!(w.feet().y < 0.6, "{degrees}: {w:?}");
        }
    }
}

#[test]
fn a_zone_says_how_steep_one_walks_there() {
    // Said for another zone it changes nothing here.
    for (degrees, zone, says, holds) in [
        (40.0, HERE[0].zone, 35.0, false),
        (40.0, HERE[0].zone, 45.0, true),
        (60.0, HERE[0].zone, 65.0, true),
        (60.0, HERE[0].zone, 55.0, false),
        (40.0, HERE[0].zone + 1, 35.0, true),
        (60.0, HERE[0].zone + 1, 65.0, false),
    ] {
        let mut t = land(&[slope(degrees), floor(-0.01)].concat(), false);
        t.put_steepest(zone, says);
        let up = degrees.to_radians().tan();
        let mut w = on(Vec3::new(4.0, 4.0 * up + 0.3, 0.0));
        go(&t, &mut w, Wish::default(), 1.0);
        let before = w.feet();
        go(&t, &mut w, walk(Vec3::X), 1.0);
        let climbs = w.feet().y > before.y + 2.0;
        assert_eq!(climbs, holds, "{degrees}, said {says} for {zone}: {before} {w:?}");
    }
}

#[test]
fn stays_on_the_ground_down_a_slope() {
    let t = land(&[slope(40.0), floor(-0.01)].concat(), false);
    let mut w = on(Vec3::new(20.0, 20.0 * 40f32.to_radians().tan() + 0.1, 0.0));
    go(&t, &mut w, Wish::default(), 0.5);
    while w.feet().x > 1.0 {
        w.go(
            &t,
            &HERE,
            Wish {
                run: true,
                ..walk(-Vec3::X)
            },
            DT,
        );
        assert!(w.stands_on().is_some(), "{w:?}");
    }
}

/// The same ground gives the same walk, whatever was walked before: it goes on at every
/// picture, also over small triangles.
#[test]
fn goes_down_a_slope_of_small_triangles_without_a_stop() {
    let mut rng = made::Rng(5);
    let mut p = [[Vec3::ZERO; 11]; 19];
    for (i, row) in p.iter_mut().enumerate() {
        for (k, p) in row.iter_mut().enumerate() {
            let (x, z) = (
                i as f32 * 0.5 + rng.next() * 0.2,
                k as f32 * 0.5 + rng.next() * 0.2,
            );
            *p = Vec3::new(x, x * -0.36 + z * 0.1, z);
        }
    }
    let mut list: Vec<Tri> = vec![];
    for i in 0..18 {
        for k in 0..10 {
            let (a, b, c, d) = (p[i][k], p[i][k + 1], p[i + 1][k], p[i + 1][k + 1]);
            list.extend([[a, b, c], [b, d, c]]);
        }
    }
    let t = land(&list, false);
    for i in 0..40 {
        let (x, z) = (1.0 + rng.next() * 0.5, 1.5 + rng.next() * 2.0);
        let mut w = on(Vec3::new(x, x * -0.36 + z * 0.1 + 0.05, z));
        go(&t, &mut w, Wish::default(), 0.3);
        go(&t, &mut w, walk(Vec3::X), 0.4);
        while w.feet().x < 8.0 {
            let x = w.feet().x;
            go(&t, &mut w, walk(Vec3::X), DT);
            assert!(w.feet().x - x > 4.5 * DT, "walk {i} stops at {w:?}");
        }
    }
}

#[test]
fn goes_through_a_doorway_and_over_a_bridge() {
    let wall = |a: [f32; 3], b: [f32; 3]| block(a.into(), b.into());
    let list = [
        floor(0.0),
        // A door 0.9 m wide and 2 m high, with a sill.
        wall([5., -1., -9.], [5.3, 4., -0.45]),
        wall([5., -1., 0.45], [5.3, 4., 9.]),
        wall([5., 2., -0.45], [5.3, 4., 0.45]),
        wall([4.9, -1., -0.45], [5.4, 0.1, 0.45]),
        // A bridge 1.5 m wide and 0.2 m thick, 3 m up.
        wall([10., 2.8, -0.75], [30., 3., 0.75]),
    ];
    let t = land(&list.concat(), false);
    // Not quite straight at the door: it finds its way in along the frame.
    let mut w = on(Vec3::new(0.0, 0.0, 0.1));
    go(&t, &mut w, walk(Vec3::X), 1.8);
    assert!(w.feet().x > 8.0 && w.feet().y < 0.01, "{w:?}");
    // Under the bridge and out again, without touching it.
    go(&t, &mut w, walk(Vec3::X), 5.0);
    assert!(w.feet().x > 32.0 && w.feet().y < 0.01, "{w:?}");
    let mut w = on(Vec3::new(11.0, 3.5, 0.0));
    go(
        &t,
        &mut w,
        Wish {
            run: true,
            ..walk(Vec3::X)
        },
        1.5,
    );
    assert!(
        (w.feet().y - 3.0).abs() < 0.01 && w.feet().x > 24.0,
        "{w:?}"
    );
}

#[test]
fn edges_between_triangles_do_not_catch_it() {
    // A floor of many small triangles, each corner a millimetre or so off.
    let mut rng = Rng(3);
    let up: Vec<f32> = (0..15 * 15).map(|_| rng.next() * 0.002).collect();
    let p = |x: usize, z: usize| Vec3::new(x as f32 - 7.0, up[z * 15 + x], z as f32 - 7.0);
    let mut list = vec![];
    for z in 0..14 {
        for x in 0..14 {
            list.push([p(x, z), p(x, z + 1), p(x + 1, z + 1)]);
            list.push([p(x, z), p(x + 1, z + 1), p(x + 1, z)]);
        }
    }
    let t = land(&list, false);
    for i in 0..16 {
        let turn = i as f32 * 0.4;
        let way = Vec3::new(turn.cos(), 0.0, turn.sin());
        let mut w = on(way * -6.5 + Vec3::Y * 0.1);
        go(&t, &mut w, walk(way), 0.4);
        let at = w.feet();
        go(&t, &mut w, walk(way), 2.0);
        assert!((w.feet().distance(at) - 10.0).abs() < 0.1, "{i}: {w:?}");
    }
}

#[test]
fn goes_the_same_way_at_any_number_of_pictures() {
    let mut list = floor(0.0);
    list.extend(block(Vec3::new(3., -1., -9.), Vec3::new(9., 0.4, 1.)));
    let t = land(&list, false);
    let run = |pictures: u32| {
        let mut w = on(Vec3::ZERO);
        for _ in 0..pictures * 3 {
            w.go(
                &t,
                &HERE,
                walk(Vec3::new(1.0, 0.0, 0.1)),
                1.0 / pictures as f32,
            );
        }
        w.eyes()
    };
    let at = run(120);
    for pictures in [30, 60, 144, 240] {
        assert!(
            near(run(pictures), at, 0.05),
            "{pictures}: {} and {at}",
            run(pictures)
        );
    }
}

#[test]
fn waits_for_the_ground_and_comes_back_from_below() {
    let none = Touch::new();
    let mut w = on(Vec3::Y * 5.0);
    let mut asks = [physics::Ask::Tables { zone: 0 }; 2];
    let mut none = none;
    none.plan(&HERE, Vec3::ZERO, Vec3::ZERO, &mut asks);
    go(&none, &mut w, Wish::default(), 1.0);
    assert!(w.counts.held > 100 && w.feet().y == 5.0, "{w:?}");
    // Off the edge of the world, and back on it.
    let t = land(
        &block(Vec3::new(-5., -2., -5.), Vec3::new(5., 0., 5.)),
        false,
    );
    let mut w = on(Vec3::ZERO);
    go(&t, &mut w, walk(Vec3::X), 1.95);
    assert_eq!(w.counts.rescued, 1);
    assert!(w.feet().y >= -0.1 && w.feet().x > 4.0, "{w:?}");
}

#[test]
fn may_count_from_another_place() {
    let t = land(&floor(0.0), false);
    let mut w = on(Vec3::ZERO);
    go(&t, &mut w, walk(Vec3::X), 1.0);
    let by = Vec3::new(562.5, 0.0, 0.0);
    let (feet, eyes) = (w.feet(), w.eyes());
    w.shift(by);
    assert!(near(w.feet(), feet - by, 1e-3) && near(w.eyes(), eyes - by, 1e-3));
    let moved = [Near { zone: 3, at: -by }];
    w.go(&t, &moved, walk(Vec3::X), DT);
    assert!(w.stands_on().is_some());
}

/// Level ground at `deep` with a pit in it, its bottom at 0 and all its sides 57 degrees steep.
fn pit(deep: f32) -> Vec<Tri> {
    let half = deep / 57f32.to_radians().tan();
    let mut list = vec![];
    for k in 0..4 {
        let turn = glam::Quat::from_rotation_y(k as f32 * std::f32::consts::FRAC_PI_2);
        let p = |x: f32, y: f32, z: f32| turn * Vec3::new(x, y, z);
        let (a, b) = (p(half, deep, -half), p(half, deep, half));
        let (c, d) = (p(50.0, deep, -50.0), p(50.0, deep, 50.0));
        list.extend([[Vec3::ZERO, b, a], [a, b, d], [a, d, c]]);
    }
    for t in &list {
        assert!((t[1] - t[0]).cross(t[2] - t[0]).y > 0.0);
    }
    list
}

#[test]
fn scrambles_out_of_a_pit_but_only_a_small_one() {
    for (deep, out) in [(1.2, true), (4.0, false)] {
        let t = land(&pit(deep), false);
        for k in 0..8 {
            let a = k as f32 * std::f32::consts::FRAC_PI_4 + 0.1;
            let mut w = on(Vec3::Y * 0.4);
            go(&t, &mut w, Wish::default(), 1.0);
            let way = walk(Vec3::new(a.cos(), 0.0, a.sin()));
            let mut high = 0.0f32;
            for _ in 0..180 {
                w.go(&t, &HERE, way, DT);
                high = high.max(w.feet().y);
            }
            assert_eq!(
                w.feet().y > deep - 0.01 && w.counts.led == 0,
                out,
                "{deep}, way {k}: {w:?}"
            );
            // Out of the deep one they are led after two seconds.
            assert!(
                out || high < 2.0 || w.counts.led == 1,
                "{deep}, way {k}: {high}"
            );
        }
    }
}

#[test]
fn gets_out_of_a_hole_it_can_stand_in_but_not_up_a_wall() {
    // Steep walls all round a bottom one metre wide, 1.1 m down.
    let hole = |high: f32| {
        let mut list = floor(0.0);
        for k in 0..4 {
            let turn = glam::Quat::from_rotation_y(k as f32 * std::f32::consts::FRAC_PI_2);
            let p = |x: f32, y: f32, z: f32| turn * Vec3::new(x, y, z);
            let (a, b) = (p(0.5, 0.0, -0.5), p(0.5, 0.0, 0.5));
            let lean = 0.5 + high * 0.3;
            let (c, d) = (p(lean, high, -lean), p(lean, high, lean));
            let (e, f) = (p(50.0, high, -50.0), p(50.0, high, 50.0));
            list.extend([[a, b, d], [a, d, c], [c, d, f], [c, f, e]]);
        }
        land(&list, false)
    };
    for (high, out) in [(1.1, true), (3.0, false)] {
        let t = hole(high);
        let mut w = on(Vec3::Y * 0.1);
        go(&t, &mut w, walk(Vec3::X), 4.0);
        assert_eq!(w.feet().y > high - 0.01, out, "{high}: {w:?}");
    }
    // The same wall with the way back open stays a wall.
    let p = |x: f32, y: f32, z: f32| Vec3::new(x, y, z);
    let (a, b) = (p(3.0, 0.0, -50.0), p(3.0, 0.0, 50.0));
    let (c, d) = (p(3.33, 1.1, -50.0), p(3.33, 1.1, 50.0));
    let t = land(&[floor(0.0), vec![[a, b, d], [a, d, c]]].concat(), false);
    let mut w = on(Vec3::ZERO);
    go(&t, &mut w, walk(Vec3::X), 4.0);
    assert!(w.feet().y < 0.1 && w.feet().x < 3.0, "{w:?}");
}

#[test]
fn steps_up_only_where_there_is_room_above() {
    for (room, up) in [(1.84, false), (2.0, true)] {
        let bench = block(Vec3::new(2.0, -1.0, -9.0), Vec3::new(9.0, 0.45, 9.0));
        let roof = block(Vec3::new(1.0, 0.45 + room, -9.0), Vec3::new(9.0, 5.0, 9.0));
        let t = land(&[floor(0.0), bench, roof].concat(), false);
        let mut w = on(Vec3::ZERO);
        go(&t, &mut w, walk(Vec3::X), 1.5);
        assert_eq!(w.feet().y > 0.4, up, "{room}: {w:?}");
        go(&t, &mut w, walk(-Vec3::X), 1.5);
        assert!(w.feet().x < 1.0 && w.feet().y < 0.01, "{room}: {w:?}");
    }
}

#[test]
fn a_well_does_not_keep_it_for_good() {
    // A shaft 1.5 m wide and 3 m deep in level ground.
    let mut list = vec![];
    for (min, max) in [
        ([-50., -50.], [0., 50.]),
        ([1.5, -50.], [50., 50.]),
        ([0., -50.], [1.5, -0.7]),
        ([0., 0.7], [1.5, 50.]),
    ] {
        list.extend(block(
            Vec3::new(min[0], -4.0, min[1]),
            Vec3::new(max[0], 0.0, max[1]),
        ));
    }
    let t = land(&[list, floor(-3.0)].concat(), false);
    // Who walks into it catches the other edge.
    let mut w = on(Vec3::new(-5.0, 0.0, 0.0));
    go(&t, &mut w, walk(Vec3::X), 2.0);
    assert!(w.feet().y > -0.02 && w.feet().x > 1.5, "{w:?}");
    // Who lets go over it falls in.
    let mut w = on(Vec3::new(-5.0, 0.0, 0.0));
    while w.feet().x < 0.35 {
        go(&t, &mut w, walk(Vec3::X), DT);
    }
    go(&t, &mut w, walk(Vec3::ZERO), 1.0);
    assert!(w.feet().y < -2.9, "{w:?}");
    let mut secs = 0.0;
    while w.counts.freed + w.counts.led == 0
        || w.feet().y < -0.02
        || (-0.1..1.6).contains(&w.feet().x)
    {
        go(&t, &mut w, walk(Vec3::X), DT);
        secs += DT;
        assert!(secs < 8.0, "{w:?}");
    }
    assert!(w.feet().y > -0.1, "{w:?}");
}

#[test]
fn finds_room_for_its_feet_where_it_starts() {
    // A room with a floor, a ceiling at 2.4 m and a roof far above, and a post.
    let post = block(Vec3::new(0.28, 0.0, -0.2), Vec3::new(0.6, 2.4, 0.2));
    let ceiling = block(Vec3::new(-9.0, 2.4, -9.0), Vec3::new(9.0, 8.0, 9.0));
    let t = land(&[floor(0.0), ceiling, post].concat(), false);
    for height in [0.4f32, 0.6, 1.0, 1.69, 2.2] {
        let mut w = Walker::new(Vec3::Y * height, Vec3::ZERO);
        w.unstick(&t, &HERE);
        assert!((w.eyes().y - height).abs() < 0.12, "{height}: {w:?}");
        go(&t, &mut w, Wish::default(), 1.0);
        assert!(
            w.feet().y.abs() < 0.02 && w.feet().length() < 0.2,
            "{height}: {w:?}"
        );
        assert!((w.eyes().y - EYES).abs() < 0.02, "{height}: {w:?}");
        go(&t, &mut w, walk(-Vec3::X), 1.0);
        assert!(w.feet().x < -4.0, "{height}: {w:?}");
    }
}

#[test]
fn asks_for_nine_different_zones_at_once() {
    let near: Vec<Near> = (0..9)
        .map(|i| Near {
            zone: i as u32,
            at: Vec3::new((i % 3 - 1) as f32, 0.0, (i / 3 - 1) as f32) * format::GROUND_CELL,
        })
        .collect();
    let mut t = Touch::new();
    let mut seen = std::collections::BTreeSet::new();
    for _ in 0..40 {
        let mut asks = [Ask::Tables { zone: 99 }; 4];
        let n = t.plan(&near, Vec3::ZERO, Vec3::ZERO, &mut asks);
        for a in &asks[..n] {
            if let Ask::Tables { zone } = *a {
                assert!(seen.insert(zone), "asked twice for {zone}");
                t.put_tables(zone, &[]);
            }
        }
    }
    assert_eq!(seen.len(), 9);
}

/// Jumps, jumps again at the top and holds it for `secs`, looking along `look`.
fn glides(t: &Touch, mut w: Walker, wish: Wish, secs: f32) -> Walker {
    let press = Wish {
        jump: true,
        holds: true,
        ..wish
    };
    go(t, &mut w, press, DT);
    go(
        t,
        &mut w,
        Wish {
            holds: false,
            ..wish
        },
        0.3,
    );
    assert!(!w.glides(), "a first jump isn't a glide");
    go(t, &mut w, press, secs);
    w
}

#[test]
fn a_jump_held_in_the_air_glides_where_the_eyes_look() {
    let t = land(&floor(0.0), false);
    let wish = Wish {
        look: Vec3::X,
        ..Default::default()
    };
    let high = Vec3::new(-15.0, 100.0, 0.0);
    let mut w = glides(&t, on(high), wish, 6.0);
    let v = w.velocity();
    assert!(
        w.glides() && near(v, Vec3::new(10.0, -2.0, 0.0), 0.1),
        "{v}"
    );
    // The way it goes follows the eyes, but not at once.
    let round = Wish {
        look: Vec3::Z,
        holds: true,
        ..Default::default()
    };
    go(&t, &mut w, round, 0.2);
    assert!(w.velocity().x > 5.0);
    go(&t, &mut w, round, 2.0);
    let v = w.velocity();
    assert!(near(v, Vec3::new(0.0, -2.0, 10.0), 0.1), "{v}");
    // Down at the ground it is faster, and sinks faster.
    let down = Wish {
        look: Vec3::new(0.0, -0.9, 0.436),
        ..round
    };
    go(&t, &mut w, down, 4.0);
    let v = w.velocity();
    assert!(v.z > 15.0 && (-6.1..-5.9).contains(&v.y), "{v}");
    // Let go, it falls.
    go(&t, &mut w, Wish::default(), 0.5);
    assert!(!w.glides() && w.velocity().y < -12.0);
    // Held again without a press it goes on falling; with one it glides at once, though no jump is left.
    go(&t, &mut w, round, 0.1);
    assert!(!w.glides());
    go(
        &t,
        &mut w,
        Wish {
            jump: true,
            ..round
        },
        0.05,
    );
    assert!(
        w.glides() && w.velocity().y < -5.0,
        "a fall is caught softly"
    );
}

#[test]
fn a_glide_ends_on_the_ground_and_needs_a_new_press() {
    let t = land(&floor(0.0), false);
    let wish = Wish {
        look: Vec3::X,
        ..Default::default()
    };
    let mut w = on(Vec3::new(-15.0, 0.1, 0.0));
    go(&t, &mut w, Wish::default(), 0.2);
    let mut w = glides(&t, w, wish, 0.6);
    let top = w.feet().y;
    assert!(w.glides() && top > 1.5, "{top}");
    let still = Wish {
        holds: true,
        ..wish
    };
    go(&t, &mut w, still, 1.6);
    assert!(!w.glides() && w.stands_on().is_some(), "{}", w.feet());
    go(
        &t,
        &mut w,
        Wish {
            jump: true,
            ..still
        },
        0.5,
    );
    assert!(!w.glides(), "held from the ground on it is only a jump");
}

#[test]
fn a_short_second_press_is_only_a_jump() {
    let t = land(&floor(0.0), false);
    let mut w = on(Vec3::Y * 0.1);
    go(&t, &mut w, Wish::default(), 0.2);
    for _ in 0..2 {
        go(
            &t,
            &mut w,
            Wish {
                jump: true,
                holds: true,
                ..Default::default()
            },
            0.1,
        );
        go(&t, &mut w, Wish::default(), 0.15);
    }
    assert!(w.jumped_again() && !w.glides());
    go(&t, &mut w, Wish::default(), 2.0);
    assert!(!w.jumped_again() && w.stands_on().is_some());
}

#[test]
fn a_glide_meets_a_wall_and_sinks_along_it() {
    let mut shapes = floor(0.0);
    shapes.extend(block(Vec3::new(5.0, 0.0, -9.0), Vec3::new(7.0, 60.0, 9.0)));
    let t = land(&shapes, false);
    let wish = Wish {
        look: Vec3::X,
        ..Default::default()
    };
    let w = glides(&t, on(Vec3::new(-5.0, 30.0, 0.0)), wish, 6.0);
    let at = w.feet();
    assert!(
        w.glides() && at.x < 4.8 && (15.0..25.0).contains(&at.y),
        "{at}"
    );
}
