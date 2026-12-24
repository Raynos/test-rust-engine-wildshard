//! Balls and capsules against small made-up zones.

mod made;

use format::solid::{COPIES, Copy, LAND, SHAPES, SolidShape, boxes, write_copies, write_tables};
use glam::{Mat3, Vec3};
use made::{BALL, HERE, Rng, block, floor, land, page, raw, words, zone};
use physics::{Ask, Body, Near, Touch};

fn near(a: Vec3, b: Vec3) -> bool {
    a.distance(b) < 0.01
}

#[test]
fn a_ball_stops_at_faces_edges_and_corners() {
    let t = land(&block(Vec3::ZERO, Vec3::splat(10.0)), false);
    // The middle of a face.
    let h = t
        .sweep(&HERE, &BALL, Vec3::new(-10., 5., 5.), Vec3::X * 20.0)
        .unwrap();
    assert!(
        (h.part * 20.0 - 9.5).abs() < 0.01 && near(h.normal, -Vec3::X),
        "{h:?}"
    );
    assert!(near(h.point, Vec3::new(0., 5., 5.)));
    assert_eq!(h.kind, 2);
    // Past an edge, 0.3 above it: 0.4 metres of the ball's 0.5 are left.
    let h = t
        .sweep(&HERE, &BALL, Vec3::new(-10., 10.3, 5.), Vec3::X * 20.0)
        .unwrap();
    assert!((h.part * 20.0 - 9.6).abs() < 0.01 && near(h.normal, Vec3::new(-0.8, 0.6, 0.)));
    // Towards a corner.
    let d = Vec3::ONE.normalize();
    let h = t.sweep(&HERE, &BALL, d * -10.0, d * 20.0).unwrap();
    assert!((h.part * 20.0 - 9.5).abs() < 0.01 && near(h.normal, -d));
    // Just past it, and away from it.
    assert_eq!(
        t.sweep(&HERE, &BALL, Vec3::new(-10., 10.51, 5.), Vec3::X * 30.0),
        None
    );
    assert_eq!(
        t.sweep(&HERE, &BALL, Vec3::new(-0.4, 5., 5.), -Vec3::X),
        None
    );
}

#[test]
fn a_capsule_stops_with_its_side_and_its_ends() {
    let t = land(&block(Vec3::ZERO, Vec3::splat(10.0)), false);
    let body = Body::capsule(0.4, 1.8);
    let h = t
        .sweep(&HERE, &body, Vec3::new(5., 20., 5.), Vec3::Y * -20.0)
        .unwrap();
    assert!((h.part * 20.0 - 9.1).abs() < 0.01 && near(h.normal, Vec3::Y));
    // Its middle is above the edge, its lower part isn't.
    let h = t
        .sweep(&HERE, &body, Vec3::new(-10., 10.3, 5.), Vec3::X * 20.0)
        .unwrap();
    assert!(
        (h.part * 20.0 - 9.6).abs() < 0.01 && near(h.normal, -Vec3::X),
        "{h:?}"
    );
}

/// The middle of a small triangle is met as soon as it is reached, wherever the body starts.
/// A place that rounding puts 0.1 micrometres off the triangle's plane still lies on it.
#[test]
fn a_capsule_meets_small_triangles_in_time() {
    let mut rng = Rng(11);
    let body = Body::capsule(0.3, 1.8);
    for _ in 0..12 {
        let mut p = |x: f32, z: f32| {
            let p = Vec3::new(
                x + rng.next() * 0.2,
                rng.next() * 0.25,
                z + rng.next() * 0.2,
            );
            (p * 128.0).round() / 128.0
        };
        let tri = [p(0., 0.), p(0., 0.5), p(0.5, 0.)];
        let n = (tri[1] - tri[0]).cross(tri[2] - tri[0]).normalize();
        let t = land(&[tri], false);
        for _ in 0..400 {
            let (u, v) = (0.1 + rng.next() * 0.35, 0.1 + rng.next() * 0.35);
            let on = tri[0] + (tri[1] - tri[0]) * u + (tri[2] - tri[0]) * v;
            let high = 0.002 + rng.next() * 0.4;
            let from = on + n * 0.3 + Vec3::Y * (0.6 + high);
            let h = t.sweep(&HERE, &body, from, Vec3::Y * -0.5).unwrap();
            assert!((h.part * 0.5 - high).abs() < 1e-4, "{high} m above: {h:?}");
        }
    }
}

#[test]
fn backs_let_out_and_double_sides_do_not() {
    let list = block(Vec3::ZERO, Vec3::splat(10.0));
    let (inside, out) = (Vec3::splat(5.0), Vec3::X * 20.0);
    assert_eq!(land(&list, false).sweep(&HERE, &BALL, inside, out), None);
    assert!(land(&list, true).sweep(&HERE, &BALL, inside, out).is_some());
}

#[test]
fn inside_is_told_from_outside() {
    let t = land(
        &[block(Vec3::ZERO, Vec3::splat(10.0)), floor(-1.0)].concat(),
        false,
    );
    assert!(t.inside(&HERE, Vec3::splat(5.0)));
    assert!(!t.inside(&HERE, Vec3::new(-3.0, 1.0, 5.0)));
    assert!(!t.inside(&HERE, Vec3::new(5.0, 40.0, 5.0)));
    // Under the land in the open isn't inside.
    assert!(!t.inside(&HERE, Vec3::new(40.0, -30.0, 5.0)));
}

#[test]
fn slides_along_a_wall_and_does_not_stick() {
    let t = land(
        &block(Vec3::new(0., -50., -100.), Vec3::new(5., 50., 100.)),
        false,
    );
    let step = Vec3::new(1.0, 0.0, 1.0) * 0.1;
    let mut at = Vec3::new(-1.0, 0.0, -90.0);
    for i in 0..1000 {
        let m = t.slide(&HERE, &BALL, at, step);
        // All of the part that goes along the wall is kept.
        if i > 10 {
            assert!(
                (m.to.z - at.z - 0.1).abs() < 1e-3 && (m.to.x - at.x).abs() < 1e-3,
                "{m:?}"
            );
        }
        at = m.to;
    }
    assert!(at.x < -0.5 && at.x > -0.51);
}

#[test]
fn rests_in_a_corner_without_shaking() {
    let list = [
        floor(0.0),
        block(Vec3::new(5., -1., -50.), Vec3::new(9., 20., 50.)),
        block(Vec3::new(-50., -1., 5.), Vec3::new(50., 20., 9.)),
    ];
    let t = land(&list.concat(), false);
    let mut at = Vec3::new(0.0, 3.0, 0.0);
    let mut last = 0.0;
    for i in 0..400 {
        let m = t.slide(&HERE, &BALL, at, Vec3::new(0.3, -0.2, 0.25));
        last = m.to.distance(at);
        at = m.to;
        assert!(i < 100 || last < 1e-4, "step {i} moved {last}");
    }
    assert!(last < 1e-4 && near(at, Vec3::new(4.5, 0.5, 4.5)), "{at}");
}

#[test]
fn never_tunnels_however_fast() {
    // A closed room with walls of paper: nothing behind them would stop the ball.
    let mut list = block(Vec3::splat(-20.0), Vec3::splat(20.0));
    for t in &mut list {
        t.swap(1, 2);
    }
    list.extend(block(Vec3::new(-3., -3., -3.), Vec3::new(3., 3., -2.98)));
    list.extend(block(Vec3::new(-20., -20., 5.), Vec3::new(4., 10., 5.02)));
    let t = land(&list, false);
    let mut rng = Rng(5);
    for step in [0.01, 0.1, 8.0, 1000.0] {
        let mut at = Vec3::new(0.0, 0.0, 15.0);
        for _ in 0..20_000 {
            let m = t.slide(&HERE, &BALL, at, rng.way() * step);
            // No wall lies between the two places, whichever way round it went.
            assert!(
                m.to.abs().max_element() < 19.503,
                "step {step} from {at} to {}",
                m.to
            );
            assert!(m.to.is_finite());
            at = m.to;
        }
    }
}

#[test]
fn copies_are_solid_where_they_stand() {
    let list = block(Vec3::splat(-1.0), Vec3::splat(1.0));
    let turn = Mat3::from_rotation_y(0.7) * Mat3::from_diagonal(Vec3::new(1.0, 5.0, 2.0));
    let copy = |at: Vec3| {
        let r = turn.transpose();
        let row = |i: usize| [r.col(i).x, r.col(i).y, r.col(i).z, at[i]];
        let m: [f32; 12] = bytemuck::cast([row(0), row(1), row(2)]);
        Copy { m, shape: 0 }
    };
    let copies: Vec<Copy> = (0..5)
        .map(|i| copy(Vec3::new(i as f32 * 20.0, 0.0, 0.0)))
        .collect();
    let shape = SolidShape {
        min: [-1.0; 3],
        max: [1.0; 3],
        page: 1,
        first_leaf: 0,
        leaves: 2,
        first_box: 0,
    };
    assert_eq!(boxes(2), 4);
    let pages = [
        (
            page(COPIES, 1),
            write_copies([-200.0; 3], 1.0 / 128.0, &copies),
        ),
        (page(SHAPES, 0), raw(SHAPES, &list, false)),
    ];
    let t = zone(&pages, &[shape], &[1]);
    for c in &copies {
        let at = Vec3::new(c.m[3], 0.0, 0.0);
        // Five times as tall, and straight against its turned side.
        let h = t
            .sweep(&HERE, &BALL, at + Vec3::Y * 20.0, Vec3::Y * -40.0)
            .unwrap();
        assert!(
            (h.part * 40.0 - 14.5).abs() < 0.02 && near(h.normal, Vec3::Y),
            "{h:?}"
        );
        let side = Mat3::from_rotation_y(0.7) * Vec3::Z;
        let h = t.sweep(&HERE, &BALL, at + side * 8.0, side * -8.0).unwrap();
        assert!(
            (h.part * 8.0 - 5.5).abs() < 0.02 && near(h.normal, side),
            "{h:?}"
        );
        assert!(t.inside(&HERE, at));
    }
}

#[test]
fn what_is_not_there_yet_is_counted_and_stops_nothing() {
    let mut t = Touch::new();
    let mut asks = [Ask::Tables { zone: 0 }; 4];
    assert_eq!(t.plan(&HERE, Vec3::ZERO, Vec3::ZERO, &mut asks), 1);
    assert_eq!(t.has_shapes(3), None);
    let tables = write_tables(0.05, &[page(LAND, 0)], &[], &[]);
    t.put_tables(3, bytemuck::cast_slice(&words(&tables)));
    assert_eq!(t.has_shapes(3), Some(true));
    let m = t.slide(&HERE, &BALL, Vec3::Y, Vec3::Y * -5.0);
    assert_eq!((m.to, m.touched), (Vec3::Y * -4.0, None));
    assert_eq!(t.stats().missed, 1);
    // A zone without shapes says so.
    let other = [Near {
        zone: 4,
        at: Vec3::ZERO,
    }];
    assert_eq!(t.plan(&other, Vec3::ZERO, Vec3::ZERO, &mut asks), 1);
    t.put_tables(4, &[]);
    assert_eq!(t.has_shapes(4), Some(false));
    assert!(t.bytes() <= 33 << 20);
}

#[test]
fn memory_is_taken_as_pages_come_and_no_more_than_allowed() {
    let mut t = Touch::new();
    let empty = t.bytes();
    assert!(empty < 1 << 20, "{empty}");
    t.at_most(40);
    let mut asks = [Ask::Tables { zone: 0 }; 2];
    // A hundred pages in a row, and somebody who flies along above them.
    let pages: Vec<_> = (0..100)
        .map(|i| {
            let x = i as f32 * 4.0 - 200.0;
            let p = page(LAND, 0);
            let (min, max) = ([x, -1.0, -200.0], [x + 4.0, 1.0, 200.0]);
            format::solid::SolidPage { min, max, ..p }
        })
        .collect();
    let tables = write_tables(0.05, &pages, &[], &[]);
    let mut came = 0;
    for i in 0..4000 {
        let at = Vec3::new(i as f32 * 0.1 - 200.0, 50.0, 0.0);
        let mut n = t.plan_tables(&HERE, at, &mut asks);
        if t.has_room() {
            n += t.plan_here(&HERE, at, 3.0, 300.0, &mut asks[n..]);
        }
        for a in &asks[..n] {
            match *a {
                Ask::Tables { zone } => t.put_tables(zone, bytemuck::cast_slice(&words(&tables))),
                Ask::Page { zone, page } => {
                    came += 1;
                    t.put_page(zone, page, Some(&[0; format::solid::SLOT]));
                }
            }
        }
        assert!(t.stats().pages <= 40 && t.stats().short == 0);
        // Two pages a call are enough at that speed.
        assert!(i < 10 || t.ready(&HERE, at, 1.0, 300.0), "{i}");
    }
    // Each came once: those behind made room.
    assert_eq!(came, 100);
    assert!(t.bytes() < empty + (2 << 20), "{}", t.bytes());
}

#[test]
fn ending_noclip_partway_through_a_wall_pushes_the_ball_out() {
    let t = land(&block(Vec3::ZERO, Vec3::splat(10.0)), false);
    let at = Vec3::new(-0.2, 5., 5.);
    for d in [Vec3::ZERO, Vec3::Z * 0.1, Vec3::X * 0.1] {
        let to = t.slide(&HERE, &BALL, at, d).to;
        assert!((-0.51..=-0.5).contains(&to.x), "{to}");
    }
}

#[test]
fn what_could_not_be_had_is_missing_until_it_comes() {
    let mut t = Touch::new();
    let mut asks = [Ask::Tables { zone: 0 }; 4];
    let ready = |t: &Touch| {
        (
            t.ready(&HERE, Vec3::Y, 1.0, 1.0),
            t.ready_or_given_up(&HERE, Vec3::Y, 1.0, 1.0),
        )
    };
    assert_eq!(t.plan(&HERE, Vec3::ZERO, Vec3::ZERO, &mut asks), 1);
    assert_eq!(ready(&t), (false, false));
    t.no_tables(3);
    // That isn't a zone without shapes, and it is asked for again only when that is wanted.
    assert_eq!((t.has_shapes(3), ready(&t)), (None, (false, true)));
    assert_eq!(t.plan(&HERE, Vec3::ZERO, Vec3::ZERO, &mut asks), 0);
    t.try_again();
    assert_eq!(t.plan(&HERE, Vec3::ZERO, Vec3::ZERO, &mut asks), 1);
    assert_eq!(asks[0], Ask::Tables { zone: 3 });
    let tables = write_tables(0.05, &[page(LAND, 0)], &[], &[]);
    t.put_tables(3, bytemuck::cast_slice(&words(&tables)));
    // The same with a page.
    let first = Ask::Page { zone: 3, page: 0 };
    assert_eq!(ready(&t), (false, false));
    assert_eq!(t.plan_here(&HERE, Vec3::Y, 1.0, 1.0, &mut asks), 1);
    assert_eq!(asks[0], first);
    assert_eq!(t.plan_here(&HERE, Vec3::Y, 1.0, 1.0, &mut asks), 0);
    t.put_page(3, 0, None);
    assert_eq!(ready(&t), (false, true));
    t.try_again();
    assert_eq!(t.plan_here(&HERE, Vec3::Y, 1.0, 1.0, &mut asks), 1);
    // Asked for again, it still holds nobody who may pass.
    assert_eq!(ready(&t), (false, true));
    t.put_page(3, 0, Some(&[0; format::solid::SLOT]));
    assert_eq!(ready(&t), (true, true));
}
