//! Somebody on lifts, sliders and a turning deck in small made-up zones.

mod made;

use format::{ClipKey, Mover};
use glam::Vec3;
use made::{HERE, Tri, block, floor, land};
use physics::{Body, Carries, EYES, Rider, TALL, Touch, Walker, Winds, Wish};

const DT: f32 = 1.0 / 60.0;

fn key(time: f32, at: Vec3) -> ClipKey {
    ClipKey {
        time,
        pos: at.to_array(),
        rot: [0.0, 0.0, 0.0, 1.0],
    }
}
/// There and back in 20 s, with a rest of 2 s at each end.
fn way(from: Vec3, to: Vec3) -> Vec<ClipKey> {
    vec![
        key(0.0, from),
        key(0.1, from),
        key(0.5, to),
        key(0.6, to),
        key(1.0, from),
    ]
}
fn mover(keys: &[ClipKey]) -> Mover {
    Mover {
        parent: -1,
        period: 20.0,
        key_count: keys.len() as u32,
        ..Default::default()
    }
}
/// A deck 4 m wide and long, whose top is where the mover is, with a wall of 2 m at its -X end if `wall`.
fn deck(at: Vec3, wall: bool) -> String {
    let mut list = block(Vec3::new(-2., -0.3, -2.), Vec3::new(2., 0., 2.));
    if wall {
        list.extend(block(Vec3::new(-2., 0., -2.), Vec3::new(-1.7, 2., 2.)));
    }
    listed(at, &list)
}
/// The list of a mover of that shape.
fn listed(at: Vec3, shape: &[Tri]) -> String {
    let points: Vec<String> = shape
        .iter()
        .flatten()
        .map(|p| format!("{} {} {}", p.x * 100.0, p.y * 100.0, p.z * 100.0))
        .collect();
    let faces: Vec<String> = (0..points.len()).map(|i| i.to_string()).collect();
    format!(
        "carries 1\nlater 1 2 3\nmover deck 20 {} {} {}\npoints {}\nfaces metal 1 {}\n",
        at.x,
        at.y,
        at.z,
        points.join(" "),
        faces.join(" ")
    )
}
fn zone(world: &[Tri], m: Mover, keys: &[ClipKey], wall: bool) -> Touch {
    let mut t = land(world, false);
    let mut c = Carries::read(&deck(keys[0].pos.into(), wall)).expect("a list");
    assert!(c.tie(&[m], keys).is_empty());
    t.put_carries(HERE[0].zone, c);
    t
}
fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
fn walks(way: Vec3) -> Wish {
    Wish {
        way,
        ..Default::default()
    }
}
/// From one time to another; `each` sees the walker after each picture.
fn go(
    t: &mut Touch,
    w: &mut Walker,
    wish: Wish,
    from: f64,
    to: f64,
    mut each: impl FnMut(&Walker, f64),
) {
    let mut now = from;
    let mut wish = wish;
    while now < to - 1e-6 {
        now += DT as f64;
        t.set_time(now);
        w.go(t, &HERE, wish, DT);
        wish.jump = false;
        each(w, now);
    }
}
fn place(keys: &[ClipKey], seconds: f64) -> Vec3 {
    physics::mover::pose(&[mover(keys)], keys, 0, seconds).pos
}

#[test]
fn a_lift_takes_along_who_stands_on_it_just_as_the_picture_shows_it() {
    let keys = way(Vec3::new(0., 0.2, 0.), Vec3::new(0., 40.2, 0.));
    let mut t = zone(&floor(0.0), mover(&keys), &keys, false);
    let mut w = on(Vec3::new(0.5, 0.3, 0.));
    let k = keys.clone();
    go(&mut t, &mut w, Wish::default(), 0.0, 45.0, |w, now| {
        let high = w.eyes().y - EYES - place(&k, now).y;
        assert!(
            now < 0.5 || (high - 0.002).abs() < 0.02,
            "{high} above it after {now}"
        );
        assert!(now < 0.5 || w.rides_along() && w.velocity().length() < 0.01);
        assert!((w.feet().x - 0.5).abs() < 0.01);
    });
    assert_eq!(w.counts.rescued + w.counts.freed + w.counts.hopped, 0);
}

#[test]
fn a_jump_on_it_comes_down_at_the_same_place_and_one_off_it_keeps_its_speed() {
    let keys = way(Vec3::new(-40., 5., 0.), Vec3::new(40., 5., 0.));
    let mut t = zone(&floor(0.0), mover(&keys), &keys, false);
    let mut w = on(Vec3::new(-40., 5.1, 0.));
    go(&mut t, &mut w, Wish::default(), 0.0, 4.0, |_, _| {});
    let jump = Wish {
        jump: true,
        ..Default::default()
    };
    let mut high = 0.0f32;
    go(&mut t, &mut w, jump, 4.0, 5.5, |w, _| {
        high = high.max(w.feet().y)
    });
    assert!(high > 6.2 && w.stands_on().is_some(), "{high} {w:?}");
    assert!((w.eyes().x - place(&keys, 5.5).x).abs() < 0.02, "{w:?}");
    // Over the edge to the side: 10 m/s ahead for the second and more that the fall takes.
    let before = w.feet();
    go(
        &mut t,
        &mut w,
        Wish {
            run: true,
            ..walks(Vec3::Z)
        },
        5.5,
        6.6,
        |_, _| {},
    );
    assert!(
        w.feet().z > 3.0 && w.feet().x - before.x > 9.0,
        "{:?} to {w:?}",
        before
    );
    go(&mut t, &mut w, Wish::default(), 6.6, 7.6, |_, _| {});
    assert!(
        w.feet().y < 0.1 && !w.rides_along() && w.velocity().length() < 0.1,
        "{w:?}"
    );
}

#[test]
fn a_wall_of_the_world_holds_back_whom_a_deck_would_carry_through_it() {
    let keys = way(Vec3::new(-10., 1., 0.), Vec3::new(10., 1., 0.));
    let mut world = floor(0.0);
    // A thin wall over the deck's way, that the deck goes through below.
    world.extend(block(Vec3::new(0., 1.3, -5.), Vec3::new(0.1, 6., 5.)));
    for wall in [false, true] {
        let mut t = zone(&world, mover(&keys), &keys, wall);
        let mut w = on(Vec3::new(-9.0, 1.1, 0.));
        go(&mut t, &mut w, Wish::default(), 0.0, 9.0, |w, now| {
            assert!(w.feet().x < -0.27, "through the wall at {now}: {w:?}");
        });
        assert!(w.stands_on().is_some() && w.counts.rescued == 0, "{w:?}");
    }
}

#[test]
fn a_lift_that_comes_down_on_somebody_doesnt_push_them_into_the_ground() {
    let keys = way(Vec3::new(0., 10., 0.), Vec3::new(0., 0.3, 0.));
    let mut t = zone(&floor(0.0), mover(&keys), &keys, false);
    let mut w = on(Vec3::new(0.3, 0.01, 0.));
    go(&mut t, &mut w, Wish::default(), 0.0, 21.0, |w, now| {
        assert!(w.feet().y > -0.03, "in the ground at {now}: {w:?}");
    });
    // It went up again without them, or with them on top.
    assert!(w.stands_on().is_some() && w.counts.rescued == 0, "{w:?}");
}

#[test]
fn a_lift_that_comes_up_through_a_thin_floor_keeps_who_stands_on_it() {
    let keys = way(Vec3::new(0., 0.2, 0.), Vec3::new(0., 10.2, 0.));
    let mut world = floor(0.0);
    // Solid from above only.
    world.extend(floor(5.0));
    let mut t = zone(&world, mover(&keys), &keys, false);
    let mut w = on(Vec3::new(0.5, 0.3, 0.));
    go(&mut t, &mut w, Wish::default(), 0.0, 11.0, |_, _| {});
    assert!(w.rides_along() && w.feet().y > 10.1, "{w:?}");
}

#[test]
fn a_lift_keeps_who_stands_on_it_under_a_low_beam() {
    let keys = way(Vec3::new(0., 0.2, 0.), Vec3::new(0., 10.2, 0.));
    let mut world = floor(0.0);
    world.extend(block(Vec3::new(-0.2, 11.7, -5.), Vec3::new(0.2, 12.1, 5.)));
    let mut t = zone(&world, mover(&keys), &keys, false);
    let mut w = on(Vec3::new(0., 0.3, 0.));
    go(&mut t, &mut w, Wish::default(), 0.0, 30.0, |w, now| {
        let high = w.eyes().y - EYES - place(&keys, now).y;
        assert!(
            now < 0.5 || high.abs() < 0.03 && w.rides_along(),
            "{high} at {now}: {w:?}"
        );
    });
    assert!(w.counts.rescued + w.counts.freed == 0, "{w:?}");
}

#[test]
fn a_lift_keeps_who_walks_about_on_it_under_a_low_beam() {
    // So fast that who is held back for a step or two is deep in the deck.
    let keys = way(Vec3::new(0., 0.2, 0.), Vec3::new(0., 20.2, 0.));
    let mut world = floor(0.0);
    // Nobody pulls themselves up on it, though it is as low as a wall that they would climb.
    world.extend(block(Vec3::new(-0.2, 21.6, -5.), Vec3::new(0.2, 22., 5.)));
    // From one edge of the beam to the other and back, and from one side of it to the other.
    for far in [0.2, 0.8] {
        let mut t = zone(&world, mover(&keys), &keys, false);
        let mut w = on(Vec3::new(0., 0.3, 0.));
        let mut now = 0.0;
        while now < 30.0 {
            now += DT as f64;
            t.set_time(now);
            let to = Vec3::X * if now % 2.0 < 1.0 { far } else { -far };
            let way = (to - w.feet()).with_y(0.0).clamp_length_max(1.0);
            w.go(&t, &HERE, walks(way), DT);
            let high = w.eyes().y - EYES - place(&keys, now).y;
            assert!(
                now < 0.5 || high.abs() < 0.05 && w.rides_along(),
                "{high} at {now}, {far}: {w:?}"
            );
        }
        assert!(w.counts.rescued + w.counts.freed == 0, "{w:?}");
    }
}

#[test]
fn a_lift_leaves_nobody_behind_on_a_ledge_beside_it() {
    let keys = way(Vec3::new(0., 20.3, 0.), Vec3::new(0., 0.3, 0.));
    let mut world = floor(0.0);
    // The landing's sill a little under the deck, 5 cm beside it, and another ledge halfway down.
    for (low, high) in [(19.8, 20.15), (9., 10.)] {
        world.extend(block(Vec3::new(-6., low, 2.05), Vec3::new(6., high, 6.)));
    }
    for (how, wide) in [("stands", 0.0), ("walks", 0.5), ("runs", 1.0)] {
        let mut t = zone(&world, mover(&keys), &keys, false);
        let mut w = on(Vec3::new(0., 20.4, 1.85));
        let (mut now, mut off) = (0.0, 0);
        while now < 40.0 {
            now += DT as f64;
            t.set_time(now);
            // In a round that touches the edge.
            let s = now as f32 * 3.0;
            let to = Vec3::new(s.sin(), 0.0, s.cos()) * wide + Vec3::Z * (1.9 - wide);
            let way = ((to - w.feet()) * 3.0).with_y(0.0).clamp_length_max(1.0);
            let wish = Wish {
                run: how == "runs",
                ..walks(if how == "stands" { Vec3::ZERO } else { way })
            };
            w.go(&t, &HERE, wish, DT);
            let high = w.eyes().y - EYES - place(&keys, now).y;
            // Whoever walks at the ledge may step onto it as onto any landing, and comes back down with their round.
            let rides = w.rides_along() && high.abs() < 0.4;
            off = if rides { 0 } else { off + 1 };
            let most = if how == "stands" { 0 } else { 90 };
            assert!(
                now < 0.5 || off <= most,
                "{how}: {high} at {now}, {off} steps off it: {w:?}"
            );
        }
        assert!(w.counts.rescued + w.counts.freed == 0, "{w:?}");
    }
}

#[test]
fn a_lift_leaves_nobody_hanging_by_a_hairs_breadth() {
    let keys = way(Vec3::new(0., 20.3, 0.), Vec3::new(0., 0.3, 0.));
    let mut world = floor(0.0);
    // The landing's floor, level with the deck and 5 cm beside it.
    world.extend(block(Vec3::new(-6., 19.8, 2.05), Vec3::new(6., 20.3, 6.)));
    let mut held = vec![];
    // From 12 cm over its edge to 2 cm beside it.
    for k in 0..56 {
        let z = 1.87 - k as f32 * 0.0025;
        let mut t = zone(&world, mover(&keys), &keys, false);
        let mut w = on(Vec3::new(0., 20.4, z));
        go(&mut t, &mut w, Wish::default(), 0.0, 9.0, |_, _| {});
        let high = w.eyes().y - EYES - place(&keys, 9.0).y;
        if !w.rides_along() || high.abs() > 0.1 {
            held.push((z, high));
        }
    }
    assert!(
        held.is_empty(),
        "left behind, by where they stood: {held:.4?}"
    );
}

/// Landings 5 cm beside the deck where it rests at the top and at the bottom, a ledge as near halfway down, and between
/// them a wall 20 cm further off.
fn shaft() -> (Vec<ClipKey>, Vec<Tri>) {
    let keys = way(Vec3::new(0., 20.3, 0.), Vec3::new(0., 0.3, 0.));
    let mut world = floor(0.0);
    for (low, high, z) in [
        (19.8, 20.3, 2.05),
        (9., 10., 2.05),
        (0., 0.3, 2.05),
        (2.5, 19.8, 2.25),
    ] {
        world.extend(block(Vec3::new(-6., low, z), Vec3::new(6., high, 20.)));
    }
    (keys, world)
}

#[test]
fn nobody_can_walk_off_a_lift_into_a_ledge_that_it_goes_past() {
    let (keys, world) = shaft();
    let mut left = vec![];
    for run in [false, true] {
        // They walk at it from the moment the lift leaves, or only on the way down.
        for start in [2.0, 2.05, 2.1, 2.2, 3.0, 4.0, 5.0, 5.5, 6.0] {
            let mut t = zone(&world, mover(&keys), &keys, false);
            let mut w = on(Vec3::new(0., 20.4, 1.2));
            go(&mut t, &mut w, Wish::default(), 0.0, start, |_, _| {});
            let wish = Wish {
                run,
                ..walks(Vec3::Z)
            };
            // On the first half metre they may still step off, onto the landing and nowhere else.
            let (mut far, mut off) = (0.0f32, false);
            go(&mut t, &mut w, wish, start, 9.0, |w, now| {
                // Well past the landing and not yet near the ledge, nothing holds them back from the wall.
                if (3.3..3.6).contains(&now) {
                    far = far.max(w.feet().z);
                }
                let sunk = 20.3 - place(&keys, now).y;
                off |= w.feet().z > 2.05 && sunk < 0.5 && (w.feet().y - 20.3).abs() < 0.05;
            });
            if off {
                continue;
            }
            let high = w.eyes().y - EYES - place(&keys, 9.0).y;
            if !w.rides_along() || high.abs() > 0.1 || start < 2.5 && far < 1.85 {
                left.push((run, start, high, far));
            }
        }
    }
    assert!(left.is_empty(), "left behind or held: {left:.2?}");
}

#[test]
fn whoever_gets_off_a_lift_that_rests_or_arrives_is_not_held() {
    let (keys, world) = shaft();
    // It rests at the top from 0 to 2 s and from 20 to 22 s, and at the bottom from 10 to 12 s. When their middle is
    // over the landing if they begin to walk then, and whether they stand on that a second later.
    let off = |run: bool, bottom: bool, start: f64| {
        let mut t = zone(&world, mover(&keys), &keys, false);
        let (from, high) = if start < 10.5 {
            (0.1, 20.3)
        } else {
            (10.1, 0.3)
        };
        t.set_time(from);
        let mut w = on(Vec3::new(0., high + 0.1, 1.2));
        go(&mut t, &mut w, Wish::default(), from, start, |_, _| {});
        let mut over = None;
        let wish = Wish {
            run,
            ..walks(Vec3::Z)
        };
        go(&mut t, &mut w, wish, start, start + 1.5, |w, now| {
            if w.feet().z > 2.05 && over.is_none() {
                over = Some(now);
            }
        });
        let floor = if bottom { 0.3 } else { 20.3 };
        let stands = !w.rides_along() && (w.feet().y - floor).abs() < 0.1;
        (over.unwrap_or(f64::INFINITY), stands)
    };
    let mut late = vec![];
    for run in [false, true] {
        let needs = off(run, false, 0.6).0 - 0.6;
        assert!(needs < 0.6, "{needs}");
        for (bottom, stops, leaves) in [(false, 20.0, 2.0), (true, 10.0, 12.0)] {
            // While it still goes its last half metre, as it stops, and soon after: as early as whoever waits for the
            // stop, or as whoever has all the time.
            for k in [-0.2, -0.1, -0.05, 0.0, 0.05, 0.2] {
                let start = stops + k;
                let (over, stands) = off(run, bottom, start);
                let slow = over - (start.max(if bottom { start } else { stops }) + needs);
                if slow > 0.034 || !stands {
                    late.push((run, bottom, "arrives", k, slow, stands));
                }
            }
            // Just before it leaves.
            for k in [0.04, 0.1, 0.2, 0.4, 0.6, 0.8] {
                let start = leaves - needs - k;
                let (over, stands) = off(run, bottom, start);
                let slow = over - (start + needs);
                if slow > 0.034 || !stands {
                    late.push((run, bottom, "leaves", k, slow, stands));
                }
            }
        }
    }
    assert!(late.is_empty(), "held or lost: {late:.3?}");
}

#[test]
fn a_lift_takes_nobodys_head_into_a_beam() {
    // As fast as Cratefall's course lift, with its beam 1.5 m over where it rests.
    let keys = way(Vec3::new(0., 0.2, 0.), Vec3::new(0., 12.2, 0.));
    let mut world = floor(0.0);
    world.extend(block(
        Vec3::new(-0.2, 13.7, -2.15),
        Vec3::new(0.2, 14.1, 2.15),
    ));
    let body = Body::capsule(0.3, TALL);
    for how in ["stands", "walks", "runs"] {
        let mut t = zone(&world, mover(&keys), &keys, false);
        let mut w = on(Vec3::new(0., 0.3, 0.));
        let (mut now, mut most) = (0.0f64, 0.0f32);
        while now < 40.0 {
            now += DT as f64;
            t.set_time(now);
            let s = now as f32;
            let to = match how {
                "walks" => Vec3::X * if s % 2.0 < 1.0 { 0.5 } else { -0.5 },
                "runs" => Vec3::new((s * 3.0).sin(), 0.0, (s * 3.0).cos()) * 0.6,
                _ => w.feet(),
            };
            let way = ((to - w.feet()) * if how == "runs" { 3.0 } else { 1.0 }).with_y(0.0);
            let wish = Wish {
                run: how == "runs",
                ..walks(way.clamp_length_max(1.0))
            };
            w.go(&t, &HERE, wish, DT);
            if now > 0.5 {
                let deep = t.out_of(&HERE, &body, w.feet() + Vec3::Y * TALL * 0.5);
                most = most.max(deep.length());
                assert!(w.rides_along(), "{how} at {now}: {w:?}");
            }
        }
        assert!(most < 0.05, "{how}: {most} m in the beam");
        assert!(w.counts.rescued + w.counts.freed == 0, "{w:?}");
    }
}

#[test]
fn a_wall_on_a_moving_deck_is_climbed_as_if_it_stood_still() {
    let keys = way(Vec3::new(0., 1., -20.), Vec3::new(0., 1., 20.));
    let mut t = zone(&floor(0.0), mover(&keys), &keys, true);
    let mut w = on(Vec3::new(0., 1.1, -20.));
    go(&mut t, &mut w, Wish::default(), 0.0, 4.0, |_, _| {});
    let (mut high, mut climbs) = (0.0f32, 0);
    go(&mut t, &mut w, walks(-Vec3::X), 4.0, 6.0, |w, now| {
        let p = w.feet() - place(&keys, now + DT as f64);
        if w.climbing().is_some() {
            climbs += 1;
            assert!(p.z.abs() < 0.1, "{p} at {now}: {w:?}");
        }
        high = high.max(p.y);
    });
    assert!(climbs > 5 && high > 1.95, "{climbs} {high}: {w:?}");
    assert!(w.counts.rescued + w.counts.freed == 0, "{w:?}");
}

#[test]
fn whoever_steps_onto_the_board_on_a_moving_deck_and_off_it_stays_in_place() {
    // Most pictures come between two steps.
    for dt in [1.0 / 60.0, 1.0 / 75.0, 1.0 / 100.0, 1.0 / 144.0] {
        let keys = way(Vec3::new(-40., 1., 0.), Vec3::new(40., 1., 0.));
        let mut t = zone(&floor(0.0), mover(&keys), &keys, false);
        let mut w = on(Vec3::new(-40., 1.1, 0.));
        go(&mut t, &mut w, Wish::default(), 0.0, 4.0, |_, _| {});
        let (on, mut now) = (w.rides_on().expect("the deck"), 4.0);
        let mut deck = |t: &mut Touch| {
            now += dt as f64;
            t.set_time(now);
            t.deck(on.zone().0, on.number()).expect("the deck").pos.x
        };
        let mut r = Rider::new(w.feet(), w.velocity(), 0.0).with_ride(w.ride());
        for i in 0..61 {
            let x = deck(&mut t);
            r.go(&t, &HERE, Wish::default(), None, dt);
            let off = r.eyes().x - x;
            assert!(
                off.abs() < 0.03 && r.velocity().x.abs() < 0.1,
                "{off} at {i} of {dt}: {r:?}"
            );
        }
        let mut w = Walker::new(r.eyes(), r.velocity()).with_ride(r.ride());
        for i in 0..61 {
            let x = deck(&mut t);
            w.go(&t, &HERE, Wish::default(), dt);
            let off = w.eyes().x - x;
            assert!(
                off.abs() < 0.03 && w.velocity().x.abs() < 0.1,
                "{off} at {i} of {dt}: {w:?}"
            );
        }
        assert!(w.rides_along() && w.stands_on().is_some());
    }
}

#[test]
fn whoever_rides_when_the_clock_is_put_right_goes_with_the_deck() {
    let keys = way(Vec3::new(-40., 1., 0.), Vec3::new(40., 1., 0.));
    let mut t = zone(&floor(0.0), mover(&keys), &keys, false);
    let mut w = on(Vec3::new(-39.5, 1.1, 0.));
    go(&mut t, &mut w, Wish::default(), 0.0, 4.0, |_, _| {});
    for start in [1005.0, 2.5, 2.4, 700_013.0] {
        go(
            &mut t,
            &mut w,
            Wish::default(),
            start,
            start + 1.0,
            |w, now| {
                let off = w.eyes().x - place(&keys, now).x;
                assert!(
                    (off - 0.5).abs() < 0.05 && w.rides_along(),
                    "{off} at {now}: {w:?}"
                );
            },
        );
    }
    assert!(w.counts.rescued + w.counts.freed == 0, "{w:?}");
}

#[test]
fn a_lift_goes_down_with_the_board_that_stands_before_its_landing() {
    let keys = way(Vec3::new(0., 5., 0.), Vec3::new(0., 0.3, 0.));
    let mut world = floor(0.0);
    // It looks 0.7 m ahead, and the edge of the landing is nearer than that.
    world.extend(block(Vec3::new(-3., 4., -6.), Vec3::new(3., 5., -0.5)));
    let mut t = zone(&world, mover(&keys), &keys, false);
    let mut r = Rider::new(Vec3::new(0., 5.45, 0.), Vec3::ZERO, 0.0);
    let mut now = 0.0;
    while now < 10.0 {
        now += DT as f64;
        t.set_time(now);
        r.go(&t, &HERE, Wish::default(), None, DT);
    }
    assert!(r.rides_along() && r.feet().y < 1.0, "{r:?}");
}

#[test]
fn a_lift_keeps_the_board_that_is_beside_the_edge_of_its_landings() {
    let keys = way(Vec3::new(0., 10.3, 0.), Vec3::new(0., 0.3, 0.));
    let mut world = floor(0.0);
    // Both edges are 0.2 m beside its middle. The one below is a little higher than the deck.
    world.extend(block(Vec3::new(-3., 10., 0.2), Vec3::new(3., 10.3, 6.)));
    world.extend(block(Vec3::new(-3., 0., 0.2), Vec3::new(3., 0.5, 6.)));
    let mut t = zone(&world, mover(&keys), &keys, false);
    let mut r = Rider::new(Vec3::new(0., 10.75, 0.), Vec3::ZERO, 0.0);
    let mut now = 0.0;
    while now < 60.0 {
        now += DT as f64;
        t.set_time(now);
        r.go(&t, &HERE, Wish::default(), None, DT);
        let deck = place(&keys, now).y;
        let over = r.feet().y - deck;
        assert!(over.abs() < 1.1, "{over} over it at {now}: {r:?}");
        let between = (2.0..8.0).contains(&deck);
        assert!(!between || r.rides_along(), "at {now}: {r:?}");
    }
}

#[test]
fn a_lift_takes_the_board_down_again_from_a_landing_with_a_low_ceiling() {
    // More than 1 cm a step, or the ceiling only holds the head back.
    let keys = way(Vec3::new(0., 0.3, 0.), Vec3::new(0., 10.3, 0.));
    let mut world = floor(0.0);
    // The landing is half a metre above the deck, with a gap in it that is narrower than the rider. The head of who
    // hovers is in the ceiling.
    world.extend(block(Vec3::new(-3., 10.6, 0.06), Vec3::new(3., 10.8, 6.)));
    world.extend(block(Vec3::new(-3., 10.6, -0.4), Vec3::new(3., 10.8, -0.1)));
    world.extend(block(Vec3::new(-3., 12.1, -6.), Vec3::new(3., 14.3, 6.)));
    let mut t = zone(&world, mover(&keys), &keys, false);
    // It comes up behind the landing, and is in the gap when the deck sinks.
    let mut r = Rider::new(Vec3::new(0., 0.75, -1.3), Vec3::ZERO, 0.0);
    let (mut now, mut high, mut moved) = (0.0, 0.0f32, false);
    while now < 20.0 {
        now += DT as f64;
        t.set_time(now);
        if now > 10.5 && !moved {
            r = Rider::new(r.feet().with_z(0.0), Vec3::ZERO, 0.0).with_ride(r.ride());
            moved = true;
        }
        r.go(&t, &HERE, Wish::default(), None, DT);
        let over = r.feet().y - place(&keys, now).y;
        assert!(
            now < 1.0 || r.rides_along() && over < 0.7,
            "{over} over it at {now}: {r:?}"
        );
        high = high.max(r.feet().y);
    }
    assert!(high > 10.7 && r.feet().y < 1.0, "{high}: {r:?}");
}

#[test]
fn whoever_takes_a_ladder_from_a_deck_stays_on_it_when_the_deck_goes_on() {
    // A deck that leaves to a side, a lift that sinks, and a deck that passes the ladder without a stop.
    for (from, to, x, begins) in [
        (Vec3::new(0., 0.2, 0.), Vec3::new(40., 0.2, 0.), 0.0, 0.5),
        (Vec3::new(0., 6., 0.), Vec3::new(0., 0.2, 0.), 0.0, 0.5),
        (Vec3::new(0., 0.2, 0.), Vec3::new(8., 0.2, 0.), 4.0, 5.65),
    ] {
        let keys = way(from, to);
        let mut t = zone(&floor(0.0), mover(&keys), &keys, false);
        let mark = format!("winds 1\nladder a {x} 0 -1.9 {x} 14 -1.9 0 1 0.4\n");
        t.put_winds(HERE[0].zone, Winds::read(&mark).expect("a ladder"));
        let mut w = on(from + Vec3::new(0., 0.1, -1.3));
        go(&mut t, &mut w, Wish::default(), 0.0, begins, |_, _| {});
        assert!(w.rides_along(), "{w:?}");
        go(
            &mut t,
            &mut w,
            walks(-Vec3::Z),
            begins,
            begins + 0.9,
            |_, _| {},
        );
        // Their hands come to rest.
        go(
            &mut t,
            &mut w,
            Wish::default(),
            begins + 0.9,
            begins + 1.1,
            |_, _| {},
        );
        let held = w.feet();
        assert!(w.climbing().is_some() && held.y > from.y + 0.5, "{w:?}");
        go(
            &mut t,
            &mut w,
            Wish::default(),
            begins + 1.1,
            30.0,
            |w, now| {
                let moved = w.feet().distance(held);
                assert!(moved < 0.05, "{moved} m at {now}: {w:?}");
                assert!(w.climbing().is_some() && !w.rides_along(), "{w:?}");
            },
        );
    }
}

#[test]
fn a_train_pushes_whoever_stands_in_its_way() {
    let keys = way(Vec3::new(-20., 0.5, 0.), Vec3::new(20., 0.5, 0.));
    let mut t = zone(&floor(0.0), mover(&keys), &keys, false);
    // It is 0.8 m high there, more than a step.
    let keys = way(Vec3::new(20., 1.5, 0.), Vec3::new(-20., 1.5, 0.));
    let mut c = Carries::read(&deck(keys[0].pos.into(), true)).expect("a list");
    assert!(c.tie(&[mover(&keys)], &keys).is_empty());
    t.put_carries(HERE[0].zone, c);
    let mut w = on(Vec3::new(0., 0.01, 0.));
    go(&mut t, &mut w, Wish::default(), 0.0, 9.9, |_, _| {});
    assert!(w.feet().x < -17.0 && w.feet().y.abs() < 0.1, "{w:?}");
}

#[test]
fn whoever_stands_between_a_mover_and_a_wall_or_a_floor_stays_on_their_side() {
    // A truck 0.8 m high that goes on through a thin wall, and a lift that comes down a little into the floor. Each
    // has its front, or its underside, at its middle.
    let truck = block(Vec3::new(-4., 0.05, -2.), Vec3::new(0., 0.8, 2.));
    let lift = block(Vec3::new(-2., 0., -2.), Vec3::new(2., 0.3, 2.));
    let wall = block(Vec3::new(0., -1., -20.), Vec3::new(0.1, 9., 20.));
    let slab = block(Vec3::new(-20., 2.8, -20.), Vec3::new(20., 3., 20.));
    for (shape, thing, to, back, at) in [
        (&truck, &wall, Vec3::X * 3., -Vec3::X, Vec3::X * -0.8),
        (
            &lift,
            &slab,
            Vec3::Y * 2.85,
            Vec3::Y,
            Vec3::new(-0.5, 3.01, 0.),
        ),
    ] {
        for speed in [1.0, 3.0, 8.0, 15.0] {
            for more in 0..8 {
                let keys = way(to + back * (8.0 * speed + 0.02 * more as f32), to);
                let mut t = land(&[floor(0.0), thing.clone()].concat(), false);
                let mut c = Carries::read(&listed(keys[0].pos.into(), shape)).expect("a list");
                assert!(c.tie(&[mover(&keys)], &keys).is_empty());
                t.put_carries(HERE[0].zone, c);
                let mut w = on(at);
                go(&mut t, &mut w, Wish::default(), 0.0, 20.0, |w, now| {
                    let feet = w.feet();
                    let stays = if to.y > 0.0 {
                        feet.y > 2.9
                    } else {
                        feet.x < -0.2
                    };
                    assert!(
                        stays && w.counts.hopped == 0,
                        "{speed} m/s, {more}, at {now}: {w:?}"
                    );
                });
            }
        }
    }
}

#[test]
fn a_deck_that_turns_turns_who_stands_on_it() {
    let keys = [key(0.0, Vec3::new(0., 1., 0.))];
    let m = Mover {
        spin_turns: 1.0,
        spin_axis: [0.0, 1.0, 0.0],
        ..mover(&keys)
    };
    let mut t = zone(&floor(0.0), m, &keys, false);
    let mut w = on(Vec3::new(1.5, 1.01, 0.));
    let mut turned = 0.0;
    // A quarter turn takes +x to -z.
    go(&mut t, &mut w, Wish::default(), 0.0, 5.0, |w, _| {
        turned += w.moved_by_it()[0]
    });
    assert!(w.feet().distance(Vec3::new(0., 1., -1.5)) < 0.05, "{w:?}");
    assert!(
        (turned - std::f32::consts::FRAC_PI_2).abs() < 0.05,
        "{turned}"
    );
    let mut r = Rider::new(Vec3::new(1.5, 1.4, 0.), Vec3::ZERO, 0.0);
    let mut now = 0.0;
    while now < 5.0 {
        now += DT as f64;
        t.set_time(now);
        r.go(&t, &HERE, Wish::default(), None, DT);
    }
    assert!(
        r.feet().with_y(0.0).distance(Vec3::new(0., 0., -1.5)) < 0.1 && r.rides_along(),
        "{r:?}"
    );
    assert!(
        (r.riding().yaw - std::f32::consts::FRAC_PI_2).abs() < 0.06,
        "{r:?}"
    );
}

#[test]
fn whoever_steps_off_at_the_top_stays_there_and_falls_come_back_to_the_ground_they_left() {
    let keys = way(Vec3::new(0., 0., 0.), Vec3::new(0., 20., 0.));
    let mut world = block(Vec3::new(-8., -1., -8.), Vec3::new(-2.05, 0., 8.));
    world.extend(block(Vec3::new(2.05, 19., -8.), Vec3::new(8., 20., 8.)));
    let mut t = zone(&world, mover(&keys), &keys, false);
    let mut w = on(Vec3::new(-3., 0.01, 0.));
    go(&mut t, &mut w, walks(Vec3::X), 0.0, 0.7, |_, _| {});
    assert!(w.rides_along(), "{w:?}");
    go(&mut t, &mut w, Wish::default(), 0.7, 10.2, |_, _| {});
    assert!((w.feet().y - 20.0).abs() < 0.05, "{w:?}");
    let up = w;
    go(&mut t, &mut w, walks(Vec3::X), 10.2, 11.5, |_, _| {});
    go(&mut t, &mut w, Wish::default(), 11.5, 14.0, |_, _| {});
    assert!(
        w.stands_on().is_some() && !w.rides_along() && (w.feet().y - 20.0).abs() < 0.05,
        "{w:?}"
    );
    // Over the side of the deck, where there is nothing.
    let mut w = up;
    go(
        &mut t,
        &mut w,
        Wish {
            run: true,
            ..walks(Vec3::Z)
        },
        10.2,
        11.0,
        |_, _| {},
    );
    go(&mut t, &mut w, Wish::default(), 11.0, 16.0, |_, _| {});
    assert!(
        w.counts.rescued == 1 && w.feet().x < -2.0 && w.feet().y.abs() < 0.1,
        "{w:?}"
    );
}

#[test]
fn a_way_that_jumps_back_leaves_them_and_a_long_pause_does_not() {
    // Up in 20 s, and at once down again.
    let keys = vec![
        key(0.0, Vec3::new(0., 0.5, 0.)),
        key(1.0, Vec3::new(0., 60.5, 0.)),
    ];
    let mut t = zone(&floor(0.0), mover(&keys), &keys, false);
    let mut w = on(Vec3::new(0., 0.51, 0.));
    go(&mut t, &mut w, Wish::default(), 0.0, 5.0, |_, _| {});
    // Three seconds without a picture.
    go(&mut t, &mut w, Wish::default(), 8.0, 19.9, |w, _| {
        assert!(w.rides_along(), "{w:?}")
    });
    assert!((w.feet().y - 60.2).abs() < 0.2, "{w:?}");
    go(&mut t, &mut w, Wish::default(), 19.9, 20.3, |_, _| {});
    assert!(!w.rides_along() && w.feet().y > 50.0, "{w:?}");
}

#[test]
fn far_from_all_movers_nothing_is_different() {
    let keys = way(Vec3::new(60., 0.2, 0.), Vec3::new(60., 40.2, 0.));
    let mut world = floor(0.0);
    world.extend(block(Vec3::new(2., 0., -3.), Vec3::new(4., 0.4, 3.)));
    let plain = land(&world, false);
    let mut with = zone(&world, mover(&keys), &keys, false);
    let (mut a, mut b) = (on(Vec3::Y * 0.2), on(Vec3::Y * 0.2));
    for i in 0..900 {
        let turn = i as f32 * 0.02;
        let wish = Wish {
            jump: i % 70 == 0,
            run: i % 200 < 90,
            ..walks(Vec3::new(turn.cos(), 0., turn.sin()))
        };
        with.set_time(i as f64 * DT as f64);
        a.go(&plain, &HERE, wish, DT);
        b.go(&with, &HERE, wish, DT);
        assert_eq!(
            (a.feet(), a.velocity(), a.eyes()),
            (b.feet(), b.velocity(), b.eyes()),
            "picture {i}"
        );
    }
}

#[test]
fn what_no_mover_fits_stays_away_and_odd_lists_say_so() {
    let keys = way(Vec3::ZERO, Vec3::Y);
    let mut c = Carries::read(&deck(Vec3::X, false)).expect("a list");
    assert_eq!(c.tie(&[mover(&keys)], &keys), ["deck"]);
    assert!(c.list(0.0).is_empty());
    assert!(Carries::read("winds 1\n").is_err());
    assert!(Carries::read("carries 1\nmover a 20 0 0\n").is_err());
    assert!(
        Carries::read("carries 1\nmover a 20 0 0 0\npoints 0 0 0\nfaces wood 1 0 0 1\n").is_err()
    );
    let two = format!(
        "zone a\n{}zone b\n{}",
        deck(Vec3::X, false),
        deck(Vec3::Y, true)
    );
    let names: Vec<String> = Carries::read_all(&two)
        .expect("two")
        .into_iter()
        .map(|z| z.0)
        .collect();
    assert_eq!(names, ["a", "b"]);
}

/// A cage: bars at its sides hold a body and hide nothing, and a roof hides and is solid for nobody.
#[test]
fn the_camera_meets_what_a_mover_says_it_does_and_bodies_do_not() {
    let at = Vec3::new(0.0, 5.0, 0.0);
    let roof = listed(at, &block(Vec3::new(-2., 3., -2.), Vec3::new(2., 3.5, 2.)));
    let roof = roof.split_once("points").expect("its points").1;
    let sight = format!("sight-points{}", roof.replace("faces", "sight-faces"));
    let keys = way(at, at + Vec3::Y * 9.0);
    let (up, aside, ball) = (Vec3::Y * 4.0, Vec3::X * -4.0, Body::ball(0.2));
    for with in [false, true] {
        let text = deck(at, true) + if with { &sight } else { "" };
        let mut c = Carries::read(&text).expect("a list");
        assert!(c.tie(&[mover(&keys)], &keys).is_empty());
        let mut t = land(&floor(0.0), false);
        t.put_carries(HERE[0].zone, c);
        // Where it starts, and at its other end.
        for (seconds, high) in [(1.0, 5.0), (11.0, 14.0)] {
            t.set_time(seconds);
            let from = Vec3::new(0.0, high + 1.0, 0.0);
            let meets = |way| t.sweep(&HERE, &ball, from, way).is_some();
            let looks = |way| t.looks(&HERE, &ball, from, way).is_some();
            assert!(!meets(up) && meets(aside), "{with} {seconds}");
            assert_eq!((looks(up), looks(aside)), (with, !with), "{seconds}");
        }
        // The world is the same for both.
        let beside = Vec3::new(9.0, 2.0, 0.0);
        assert!(t.looks(&HERE, &ball, beside, Vec3::Y * -4.0).is_some());
    }
}

/// A lift of three stops: 8 s at 0, 8 s at 20 m, 4 s at 40 m, and down again without a stop, in 40 s.
fn stops() -> (Mover, Vec<ClipKey>) {
    let at = |s: f32, y: f32| key(s / 40.0, Vec3::new(0., y, 0.));
    let keys = vec![
        at(0., 0.2),
        at(4., 0.2),
        at(10., 20.2),
        at(18., 20.2),
        at(24., 40.2),
        at(28., 40.2),
        at(36., 0.2),
        at(40., 0.2),
    ];
    let m = Mover {
        period: 40.0,
        ..mover(&keys)
    };
    (m, keys)
}
fn with(world: &[Tri], text: &str, all: &[Mover], keys: &[ClipKey]) -> Touch {
    let mut t = land(world, false);
    let mut c = Carries::read(text).expect("a list");
    assert!(c.tie(all, keys).is_empty());
    t.put_carries(HERE[0].zone, c);
    t
}

#[test]
fn whoever_waits_at_a_stop_is_told_when_the_lift_comes_and_when_it_leaves() {
    let (m, keys) = stops();
    let text = deck(keys[0].pos.into(), false).replace("mover deck 20 ", "mover deck 40 ");
    let mut t = with(&floor(0.0), &text, &[m], &keys);
    // At the edge of the deck, on it, and up at the second stop. Its first rest goes on over the end of the round.
    let [beside, on, second] = [
        Vec3::new(3.5, 0.0, 0.),
        Vec3::new(1.0, 0.2, 0.),
        Vec3::new(3.0, 20.2, 0.),
    ];
    let cases = [
        (beside, 1.0, true, 3.0),
        (on, 38.0, true, 6.0),
        (beside, 6.0, false, 30.0),
        (beside, 40.0 * 7.0 + 30.0, false, 6.0),
        (second, 12.0, true, 6.0),
        (second, 20.0, false, 30.0),
        (second, 1.0, false, 9.0),
    ];
    for (feet, now, here, seconds) in cases {
        t.set_time(now);
        let s = t.stop_at(&HERE, feet).expect("a stop");
        assert_eq!(s.here, here, "{feet} at {now}: {s:?}");
        assert!((s.seconds - seconds).abs() < 0.01, "{feet} at {now}: {s:?}");
    }
    // Far to the side, halfway up, and on the floor under a stop nobody waits.
    for feet in [Vec3::new(9., 0., 0.), Vec3::Y * 10.0, Vec3::Y * 17.0] {
        assert_eq!(t.stop_at(&HERE, feet), None, "{feet}");
    }
}

#[test]
fn what_never_rests_has_no_stops() {
    let ways = [
        vec![
            key(0., Vec3::ZERO),
            key(0.5, Vec3::X * 9.0),
            key(1., Vec3::ZERO),
        ],
        vec![key(0., Vec3::ZERO), key(1., Vec3::ZERO)],
    ];
    for keys in ways {
        let mut t = zone(&floor(-1.0), mover(&keys), &keys, false);
        t.set_time(3.0);
        assert_eq!(t.stop_at(&HERE, Vec3::ZERO), None);
    }
}

/// A ferry between two quays and a cart up a gentle slope rest as long as a lift does, but aren't one. A lift that leans is.
#[test]
fn only_what_goes_up_and_down_is_a_lift() {
    for (far, is_lift) in [
        (Vec3::X * 60.0, false),
        (Vec3::new(60.0, 20.0, 0.0), false),
        (Vec3::new(5.0, 20.0, 0.0), true),
    ] {
        let there = Vec3::Y * 0.2 + far;
        let keys = [
            key(0., Vec3::Y * 0.2),
            key(0.2, Vec3::Y * 0.2),
            key(0.5, there),
            key(0.7, there),
            key(1., Vec3::Y * 0.2),
        ];
        let m = Mover {
            period: 40.0,
            ..mover(&keys)
        };
        let text = deck(keys[0].pos.into(), false).replace("mover deck 20 ", "mover deck 40 ");
        let mut t = with(&floor(0.0), &text, &[m], &keys);
        t.set_time(1.0);
        let stop = t.stop_at(&HERE, Vec3::new(1.0, 0.2, 0.0));
        assert_eq!(stop.is_some(), is_lift, "{far}: {stop:?}");
    }
}

/// Discs one over the other that all go up one storey at a time and rest between, and the last starts again below: a
/// zone may have such columns, up and down. Whoever rides to the end of one stays there when their disc is gone,
/// since the next has come.
#[test]
fn a_column_of_discs_that_go_up_keeps_who_rides_to_its_end() {
    column(true);
}
/// The next disc comes down through whoever stands at the end. For that long movers go through them, the one under their
/// feet too, so without a floor below they begin to fall. No zone's file has such a column yet.
#[test]
#[ignore = "the walker doesn't tell the disc it stands on from the one that comes down on it"]
fn a_column_of_discs_that_go_down_keeps_who_rides_to_its_end() {
    column(false);
}
fn column(up: bool) {
    const STOREYS: usize = 4;
    const HIGH: f32 = 15.0;
    let y = |level: usize| {
        let level = if up { level } else { STOREYS - 1 - level };
        1.0 + level as f32 * HIGH
    };
    let (mut movers, mut keys, mut text) = (Vec::new(), Vec::new(), String::new());
    for disc in 0..STOREYS {
        let first = keys.len();
        let mut put = |s: f32, y: f32| keys.push(key(s / 40.0, Vec3::new(0., y, 0.)));
        for step in 0..STOREYS {
            let (level, s) = ((disc + step) % STOREYS, step as f32 * 10.0);
            let last = level == STOREYS - 1;
            put(s, y(level));
            put(s + 5.0, y(level));
            put(s + 10.0, y(if last { level } else { level + 1 }));
        }
        movers.push(Mover {
            parent: -1,
            period: 40.0,
            first_key: first as u32,
            key_count: (keys.len() - first) as u32,
            ..Default::default()
        });
        let one = deck(keys[first].pos.into(), false);
        let one = one.replace("mover deck 20 ", &format!("mover disc-{disc} 40 "));
        text.push_str(
            one.strip_prefix("carries 1\nlater 1 2 3\n")
                .expect("a list"),
        );
    }
    // Nothing but the discs holds anybody at the end of the way up or down.
    let mut t = with(&floor(-60.0), &format!("carries 1\n{text}"), &movers, &keys);
    let mut w = on(Vec3::new(0.5, y(0) + 0.05, 0.));
    let end = y(STOREYS - 1);
    go(&mut t, &mut w, Wish::default(), 0.0, 100.0, |w, now| {
        let high = w.feet().y - end;
        assert!(
            now < 30.5 || high.abs() < 0.1,
            "up {up}: {high} m off its end after {now}"
        );
    });
    assert_eq!(w.counts.rescued + w.counts.freed, 0, "up {up}: {w:?}");
}

#[test]
fn a_shuttle_passes_a_post_beside_its_way_without_losing_who_is_at_its_edge() {
    let keys = way(Vec3::new(-10., 0.3, 0.), Vec3::new(10., 1.3, 0.));
    let mut world = floor(-5.0);
    // 5 cm beside the deck.
    world.extend(block(Vec3::new(-0.1, -5., 2.05), Vec3::new(0.1, 6., 2.3)));
    for (how, wide) in [("stands", 0.0), ("walks", 0.5), ("runs", 1.0)] {
        let mut t = zone(&world, mover(&keys), &keys, false);
        let mut w = on(Vec3::new(-10., 0.4, 1.85));
        let mut now = 0.0;
        while now < 40.0 {
            now += DT as f64;
            t.set_time(now);
            let s = now as f32 * 3.0;
            let to = place(&keys, now) + Vec3::new(s.sin(), 0.0, s.cos()) * wide + Vec3::Z * (1.85 - wide);
            let way = ((to - w.feet()) * 3.0).with_y(0.0).clamp_length_max(1.0);
            let wish = Wish {
                run: how == "runs",
                ..walks(if how == "stands" { Vec3::ZERO } else { way })
            };
            w.go(&t, &HERE, wish, DT);
            let high = w.eyes().y - EYES - place(&keys, now).y;
            assert!(now < 0.5 || w.rides_along() && high.abs() < 0.4, "{how}: {high} at {now}: {w:?}");
        }
        assert!(w.counts.rescued + w.counts.freed == 0, "{how}: {w:?}");
    }
}

/// The board on it, step by step until `to`; `each` sees it after each picture. Returns for how many steps on end its
/// rider was more than 5 cm in something.
fn board(
    t: &mut Touch,
    at: Vec3,
    yaw: f32,
    wish: impl Fn(Vec3, f64) -> Vec3,
    to: f64,
    mut each: impl FnMut(&Rider, f64),
) -> u32 {
    let (body, up) = (Body::capsule(0.3, TALL), Vec3::Y * (TALL * 0.5));
    let mut r = Rider::new(at, Vec3::ZERO, yaw);
    let (mut now, mut inside, mut most) = (0.0, 0, 0);
    while now < to {
        now += DT as f64;
        t.set_time(now);
        r.go(t, &HERE, walks(wish(r.feet(), now)), None, DT);
        let out = t.out_of(&HERE, &body, r.feet() + up).length();
        inside = if out > 0.05 { inside + 1 } else { 0 };
        most = most.max(inside);
        each(&r, now);
    }
    most
}

/// Hands off.
fn rests(_: Vec3, _: f64) -> Vec3 {
    Vec3::ZERO
}

#[test]
fn a_deck_that_circles_past_the_end_of_a_railing_keeps_the_board_at_its_corner() {
    // Cratefall's orbiting deck and its fourth checkpoint: 0.4 m between the two, and a railing at that one's side.
    const ROUND: f64 = 10.134;
    let at = |k: usize| {
        let a = k as f32 / 72.0 * std::f32::consts::TAU + std::f32::consts::PI;
        Vec3::new(a.sin() * 4.0, 8.0, a.cos() * 4.0)
    };
    let keys: Vec<ClipKey> = (0..=72).map(|k| key(k as f32 / 72.0, at(k))).collect();
    let m = Mover {
        period: ROUND as f32,
        ..mover(&keys)
    };
    let shape = block(Vec3::new(-1.3, -0.28, -1.3), Vec3::new(1.3, 0.02, 1.3));
    let text = listed(at(0), &shape).replace("mover deck 20 ", &format!("mover deck {} ", ROUND as f32));
    let mut world = floor(0.0);
    world.extend(block(Vec3::new(-1.7, 7.7, 5.7), Vec3::new(1.7, 8., 9.1)));
    world.extend(block(Vec3::new(-1.7, 8., 5.7), Vec3::new(-1.58, 9.65, 9.1)));
    for corner in [Vec3::new(-1.1, 0.47, 1.15), Vec3::new(-1.17, 0.47, 1.14)] {
        for yaw in [0.0, 0.5, -0.5] {
            let mut t = with(&world, &text, &[m], &keys);
            let mut stood = None;
            board(&mut t, at(0) + corner, yaw, rests, ROUND * 3.0, |r, now| {
                let on_it = r.feet() - physics::mover::pose(&[m], &keys, 0, now).pos;
                if now > 1.0 {
                    let off = on_it.distance(*stood.get_or_insert(on_it));
                    assert!(off < 0.1 && r.rides_along(), "{off} m off at {now}, yaw {yaw}: {r:?}");
                }
            });
        }
    }
}

#[test]
fn the_nose_of_the_board_is_still_pushed_out_of_a_wall_on_the_ground_and_of_its_own_decks() {
    let mut world = floor(0.0);
    world.extend(block(Vec3::new(-3., 0., 0.), Vec3::new(3., 3., 0.2)));
    let mut t = land(&world, false);
    let mut last = 0.0;
    board(&mut t, Vec3::new(0., 0.45, -0.5), 0.0, rests, 2.0, |r, _| last = r.feet().z);
    assert!(last < -0.8, "on the ground: {last}");
    let keys = way(Vec3::new(-20., 1., 0.), Vec3::new(20., 1., 0.));
    let mut t = zone(&floor(0.0), mover(&keys), &keys, true);
    // Its wall ends 1.7 m from its middle.
    let from = Vec3::new(-20. - 1.2, 1.45, 0.);
    let left = -std::f32::consts::FRAC_PI_2;
    let mut last = 0.0;
    board(&mut t, from, left, rests, 4.0, |r, now| last = r.feet().x - place(&keys, now).x);
    assert!(last > -0.9, "on a deck: {last}");
}

#[test]
fn a_deck_takes_nobody_on_the_board_through_a_wall_or_a_beam_or_a_deck_beside_it() {
    let wall = block(Vec3::new(0., 1.1, -4.), Vec3::new(0.2, 6., 4.));
    // Their head is at 3.2 m on it.
    let beam = block(Vec3::new(0., 2.4, -4.), Vec3::new(0.4, 2.7, 4.));
    let quarter = std::f32::consts::FRAC_PI_2;
    for (what, thing) in [("wall", &wall), ("beam", &beam)] {
        // With 1.5 to 15 m/s.
        for from in [-6., -20., -54., -114.] {
            for yaw in [quarter, 0.0, -quarter] {
                // Where they want to be on it: they stay as they are, or steer to its front or to its back.
                for goal in [None, Some(1.2), Some(-1.2)] {
                    let keys = way(Vec3::new(from, 1., 0.), Vec3::new(6., 1., 0.));
                    let world = [floor(0.0), thing.clone()].concat();
                    let mut t = zone(&world, mover(&keys), &keys, false);
                    let steers = |at: Vec3, now: f64| {
                        let to = goal.map_or(0.0, |g: f32| g - (at - place(&keys, now)).x);
                        // 1.4 m/s at most, or they would be over its edge.
                        Vec3::X * (to * 0.3).clamp(-0.07, 0.07)
                    };
                    let told = format!("{what}, from {from}, yaw {yaw}, to {goal:?}");
                    let from = Vec3::from(keys[0].pos) + Vec3::Y * 0.45;
                    let inside = board(&mut t, from, yaw, steers, 10.0, |r, now| {
                        // Nobody gets under that wall: its lower edge is 10 cm over the deck.
                        let beyond = r.feet().x > 0.2 && r.feet().z.abs() < 4.0;
                        assert!(what == "beam" || !beyond, "{told}, at {now}: {r:?}");
                        let comes = now > 0.5 && place(&keys, now).x < -4.0;
                        assert!(!comes || r.rides_along(), "{told}, off it at {now}: {r:?}");
                    });
                    assert!(inside < 12, "{told}: {inside} steps on end inside");
                }
            }
        }
    }
    // Another deck, 10 cm beside the edge, with a wall at its end, comes the other way.
    let keys = [
        way(Vec3::new(-10., 1., 0.), Vec3::new(10., 1., 0.)),
        way(Vec3::new(10., 1., 4.1), Vec3::new(-10., 1., 4.1)),
    ];
    let all = keys.concat();
    let movers = [0, 5].map(|first| Mover {
        first_key: first,
        ..mover(&keys[0])
    });
    let other = deck(keys[1][0].pos.into(), true).replace("mover deck ", "mover other ");
    let other = other.strip_prefix("carries 1\nlater 1 2 3\n").expect("a list");
    let text = format!("{}{other}", deck(keys[0][0].pos.into(), false));
    for x in [-1.8, 0.0, 1.8] {
        let mut t = with(&floor(0.0), &text, &movers, &all);
        board(&mut t, Vec3::new(x - 10., 1.45, 1.85), 0.0, rests, 40.0, |r, now| {
            let on_it = r.feet() - place(&keys[0], now);
            let off = (on_it - Vec3::new(x, on_it.y, 1.85)).length();
            assert!(off < 0.1 && r.rides_along(), "{off} m off at {now}, from {x}: {r:?}");
        });
    }
}

/// A deck 4 m wide and long goes 40 m along X past a wall that hangs over its middle, 0.8 m long, whose near side is
/// at that Z. The board that stands there and faces it, after three rounds, counted from the deck.
fn passes(wall: f32, from: Vec3, yaw: f32, also: &[Tri]) -> Rider {
    let keys = way(Vec3::new(-20., 1., 0.), Vec3::new(20., 1., 0.));
    let mut world = floor(0.0);
    world.extend(block(Vec3::new(-0.4, 1.1, wall), Vec3::new(0.4, 4., wall + 0.2)));
    world.extend_from_slice(also);
    let mut t = zone(&world, mover(&keys), &keys, false);
    let mut last = None;
    let start = Vec3::from(keys[0].pos) + from.with_y(0.45);
    board(&mut t, start, yaw, rests, 60.0, |r, now| {
        let on_it = r.feet() - place(&keys, now);
        assert!(r.rides_along(), "from {from}, yaw {yaw}: off it at {now}, {on_it} on it: {r:?}");
        assert!(on_it.x.abs() < 2.0 && on_it.z.abs() < 2.0, "from {from}, yaw {yaw}: {on_it} at {now}");
        last = Some((*r, on_it));
    });
    let (mut r, on_it) = last.expect("a ride");
    r.shift(r.feet() - on_it);
    r
}

#[test]
fn a_wall_that_a_deck_passes_pushes_nobody_over_its_edge_or_its_corner_or_into_a_gap() {
    // Behind them the deck ends after 0.05 to 0.5 m.
    for back in [0.05, 0.12, 0.2, 0.3, 0.5] {
        for x in [-1.9, 0.0, 1.9] {
            for yaw in [0.0, 0.7, -0.7] {
                let z = -2.0 + back;
                let ends = passes(z + 0.4, Vec3::new(x, 0., z), yaw, &[]).feet();
                assert!(ends.z > -2.0 && (ends.x - x).abs() < 0.3, "{back} m, {x}, yaw {yaw}: {ends:?}");
                // The same with a kerb beside its way, 10 cm off its edge and as high: that is no floor of its own.
                let kerb = block(Vec3::new(-30., 0.7, -6.), Vec3::new(30., 1., -2.1));
                let ends = passes(z + 0.4, Vec3::new(x, 0., z), yaw, &kerb).feet();
                assert!(ends.z > -2.0 && (ends.x - x).abs() < 0.3, "kerb, {back} m, {x}, yaw {yaw}: {ends:?}");
            }
        }
    }
}

#[test]
fn a_board_between_two_walls_that_leave_no_room_for_its_nose_stays_where_it_is() {
    // Both stand on the deck itself, and the one behind them is a little askew: along it they crept off the deck.
    let keys = way(Vec3::new(-20., 1., 0.), Vec3::new(20., 1., 0.));
    for front in [0.4, 0.5, 0.6] {
        let mut shape = block(Vec3::new(-2., -0.3, -2.), Vec3::new(2., 0., 2.));
        shape.extend(block(Vec3::new(-2., 0., front), Vec3::new(2., 2., front + 0.2)));
        let behind = block(Vec3::new(-2., 0., -0.57), Vec3::new(2., 2., -0.33));
        for askew in [0.05, 0.02, -0.02, -0.05] {
            let slot: Vec<Tri> = behind.iter().map(|t| t.map(|p| p + Vec3::Z * (p.x * askew))).collect();
            let text = listed(keys[0].pos.into(), &[shape.clone(), slot].concat());
            for yaw in [0.0, 0.3] {
                let mut t = with(&floor(0.0), &text, &[mover(&keys)], &keys);
                let mut stood = None;
                board(&mut t, Vec3::new(-20., 1.45, 0.), yaw, rests, 60.0, |r, now| {
                    let on_it = r.feet() - place(&keys, now);
                    if now > 1.0 {
                        let off = on_it.distance(*stood.get_or_insert(on_it));
                        assert!(off < 0.1 && r.rides_along(), "{front}, askew {askew}, yaw {yaw}: {off} m off at {now}: {r:?}");
                    }
                });
            }
        }
    }
}

#[test]
fn who_stands_on_a_plank_that_only_just_clears_a_post_stays_where_they_are() {
    // It sways 6 cm towards the post and back, and 1 cm is left between that and their body.
    let keys = way(Vec3::new(0., 1., 0.), Vec3::new(0., 1., 0.06));
    let mut world = floor(0.0);
    world.extend(block(Vec3::new(-0.1, 0., 1.07), Vec3::new(0.1, 6., 1.3)));
    let mut t = zone(&world, mover(&keys), &keys, false);
    let mut w = on(Vec3::new(0., 1.02, 0.7));
    go(&mut t, &mut w, Wish::default(), 0.0, 60.0, |w, now| {
        let off = (w.feet() - place(&keys, now) - Vec3::new(0., 0., 0.7)).with_y(0.0).length();
        // They come down the first 2 cm onto it.
        assert!(now < 0.5 || off < 0.02 && w.rides_along(), "{off} m off at {now}: {w:?}");
    });
}

#[test]
fn a_board_at_rest_beside_the_ropes_of_a_bridge_stays_down_on_its_plank() {
    // A plank that sways a little, with ropes at 0.5 and 1.45 m: the lower one was taken for a step, and from there the upper.
    let keys = way(Vec3::new(0., 5., 0.), Vec3::new(0.1, 5.05, 0.05));
    for wide in [0.6, 0.75, 0.87] {
        let mut shape = block(Vec3::new(-2., -0.1, -0.9), Vec3::new(2., 0., 0.9));
        for z in [-wide, wide] {
            for high in [0.5, 1.45] {
                shape.extend(block(Vec3::new(-2., high - 0.06, z - 0.03), Vec3::new(2., high, z + 0.03)));
            }
        }
        let text = listed(keys[0].pos.into(), &shape);
        for from in [0.0, 0.1, 0.2, 0.28] {
            for yaw in [0.0, 0.4, -0.4, std::f32::consts::PI] {
                let mut t = with(&floor(0.0), &text, &[mover(&keys)], &keys);
                board(&mut t, Vec3::new(0., 5.45, from), yaw, rests, 21.0, |r, now| {
                    let on_it = r.feet() - place(&keys, now);
                    let down = on_it.y < 0.8 && on_it.z.abs() < 0.9;
                    assert!(now < 2.0 || down, "ropes at {wide}, from {from}, yaw {yaw}: {on_it} at {now}: {r:?}");
                });
            }
        }
    }
}

#[test]
fn a_board_in_a_narrow_cage_stays_down_between_its_low_walls() {
    // Its sides are 0.86 m high, and 2.06 m apart. The nose of whoever begins near one reaches into it, and is pushed out.
    // Over where a board hovers they are no higher than a step.
    let keys = way(Vec3::new(0., 5., 0.), Vec3::new(0., 25., 0.));
    let mut shape = block(Vec3::new(-1.16, -0.26, -1.12), Vec3::new(1.16, 0., 1.12));
    for z in [-1.1, 1.1] {
        shape.extend(block(Vec3::new(-1.16, 0., z - 0.07), Vec3::new(1.16, 0.86, z + 0.07)));
    }
    let text = listed(keys[0].pos.into(), &shape);
    for from in [0.3, 0.45, 0.6, 0.67] {
        for aside in [-0.6, 0.0, 0.6] {
            for (z, yaw) in [(from, 0.0), (from, 0.3), (-from, std::f32::consts::PI)] {
                let mut t = with(&floor(0.0), &text, &[mover(&keys)], &keys);
                board(&mut t, Vec3::new(aside, 5.45, z), yaw, rests, 21.0, |r, now| {
                    let on_it = r.feet() - place(&keys, now);
                    let down = on_it.y < 0.7 && on_it.z.abs() < 0.9;
                    assert!(now < 0.5 || down, "from {aside}, {z}, yaw {yaw}: {on_it} at {now}: {r:?}");
                });
            }
        }
    }
}

#[test]
fn a_lift_that_leaves_along_its_station_keeps_the_board_whose_nose_is_in_the_wall() {
    // The wall stands 10 cm beside the lift on the whole way. The nose of whoever
    // stands at these places reaches up to 0.5 m into it, their body not.
    let mut world = floor(0.0);
    world.extend(block(Vec3::new(-3., 0., 2.1), Vec3::new(3., 45., 2.4)));
    // And one with ledges, which begin over the nose of whoever waits below.
    let mut ledges = world.clone();
    for y in [4.0, 9.0, 14.0] {
        ledges.extend(block(Vec3::new(-3., y, 2.05), Vec3::new(3., y + 0.5, 2.2)));
    }
    for (what, world) in [("wall", &world), ("ledges", &ledges)] {
        // With 2.5 and 5 m/s, and down again.
        for high in [20.3, 40.3] {
            let keys = way(Vec3::new(0., 0.3, 0.), Vec3::new(0., high, 0.));
            for z in [1.3, 1.5, 1.7] {
                for yaw in [0.0, 0.6, -0.6] {
                    for push in [0.0, 0.2, 1.0] {
                        let told = format!("{what}, up to {high}, from {z}, yaw {yaw}, pushes {push}");
                        let mut t = zone(world, mover(&keys), &keys, false);
                        let steers = |_: Vec3, now: f64| Vec3::Z * if now > 1.0 { push } else { 0.0 };
                        let (mut last, mut stood) = (Vec3::ZERO, None);
                        let inside = board(&mut t, Vec3::new(0., 0.75, z), yaw, steers, 40.0, |r, now| {
                            let on_it = r.feet() - place(&keys, now);
                            assert!(now < 0.5 || r.rides_along(), "{told}, off it at {now}: {r:?}");
                            // Whoever pushes against a wall for long hops back by themselves, and comes down on it again.
                            // The lift leaves after 2 s. By 1 s whoever was set down there has come to rest on it.
                            if now > 1.0 && push == 0.0 {
                                let was = *stood.get_or_insert(on_it);
                                let nose = was.z + 0.6 * yaw.cos() + 0.3;
                                assert!(z < 1.4 || nose > 2.15, "{told}: its nose isn't in the wall, {was}");
                                assert!(on_it.distance(was) < 0.1, "{told}, from {was} to {on_it}, {now}: {r:?}");
                            }
                            assert!(on_it.y > 0.1, "{told}, sinks to {on_it} at {now}: {r:?}");
                            last = on_it;
                        });
                        assert!(last.y < 2.5 && last.x.abs() < 2.0 && last.z.abs() < 2.0, "{told}: {last}");
                        assert!(inside < 12, "{told}: {inside} steps on end inside");
                    }
                }
            }
        }
    }
}
