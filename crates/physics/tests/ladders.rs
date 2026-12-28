//! Ladders and walls to climb: up, down, sideways, off, and over the top.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, floor, land};
use physics::{EYES, How, Touch, Walker, Winds, Wish};

const DT: f32 = 1.0 / 60.0;

fn go(w: &mut Walker, t: &Touch, way: Vec3, jump: bool) {
    let wish = Wish {
        way,
        jump,
        ..Default::default()
    };
    w.go(t, &HERE, wish, DT);
}
/// Towards the tower until they stand on it, or until the time is over.
fn up(w: &mut Walker, t: &Touch, frames: usize) {
    for _ in 0..frames {
        if w.climbing().is_none() && w.feet().y > 5.9 && w.stands_on().is_some() {
            return;
        }
        go(w, t, Vec3::X, false);
    }
}
fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
/// A tower with its front at x = 3, 8 m high, and what is marked on it.
fn tower(marks: &str, more: Vec<Tri>) -> Touch {
    let tower = block(Vec3::new(3.0, -1.0, -5.0), Vec3::new(12.0, 8.0, 5.0));
    let mut t = land(&[floor(0.0), tower, more].concat(), false);
    t.put_winds(
        HERE[0].zone,
        Winds::read(&format!("winds 1\n{marks}\n")).unwrap(),
    );
    t
}
const LADDER: &str = "ladder a 2.9 0 0 2.9 8 0 -1 0 0.4";
const WALL: &str = "wall a 3 0 0 3 8 0 -1 0 3";

/// The same wall, 76 m wide: whoever comes back to it at a slant doesn't come out beside it.
fn wide_wall() -> Touch {
    let block = block(Vec3::new(3.0, -1.0, -40.0), Vec3::new(30.0, 8.0, 40.0));
    let mut t = land(&[floor(0.0), block].concat(), false);
    t.put_winds(
        HERE[0].zone,
        Winds::read("winds 1\nwall a 3 0 0 3 8 0 -1 0 38").expect("a list"),
    );
    t
}

/// Rungs, as many ladders have them, each a solid bar.
fn rungs() -> Vec<Tri> {
    (1..26)
        .flat_map(|i| {
            let y = i as f32 * 0.3;
            block(Vec3::new(2.86, y, -0.35), Vec3::new(2.92, y + 0.05, 0.35))
        })
        .collect()
}

#[test]
fn up_a_ladder_over_the_top_and_down_again() {
    for more in [vec![], rungs()] {
        let t = tower(LADDER, more);
        let mut w = on(Vec3::ZERO);
        let (mut secs, mut jerk, mut was) = (0.0f32, 0.0f32, [0.0f32; 2]);
        while w.feet().x < 3.2 {
            let before = w.eyes().y;
            go(&mut w, &t, Vec3::X, false);
            let rise = w.eyes().y - before;
            jerk = jerk.max((rise - was[0]).abs());
            was = [rise, before];
            secs += DT;
            assert!(secs < 5.0, "{w:?}");
        }
        assert!((w.feet().y - 8.0).abs() < 0.05, "{w:?}");
        assert!(secs > 2.0, "{secs} s for 8 m");
        assert!(jerk < 0.045, "{jerk}");
        // Back over the edge, and down with the same key.
        let mut held = 0;
        for _ in 0..240 {
            go(&mut w, &t, -Vec3::X, false);
            if let Some(c) = w.climbing() {
                assert_eq!(c.how, How::Ladder);
                assert!(c.into.distance(Vec3::X) < 0.01);
                held += 1;
            }
            // It never falls: nobody climbs faster than 5 m/s.
            assert!(w.velocity().y > -7.0, "{w:?}");
        }
        assert!(held > 60, "{held}");
        assert!(w.feet().y < 0.02 && w.feet().x < 2.0, "{w:?}");
    }
}

#[test]
fn a_ladder_holds_whoever_does_nothing_and_a_jump_leads_off() {
    let t = tower(LADDER, rungs());
    let mut w = on(Vec3::ZERO);
    for _ in 0..600 {
        if w.feet().y < 4.0 {
            go(&mut w, &t, Vec3::X, false);
        }
    }
    // They come to a stop at once, but not with a jerk.
    let before = w.feet().y;
    for _ in 0..10 {
        go(&mut w, &t, Vec3::ZERO, false);
    }
    let at = w.feet();
    assert!(at.y - before < 0.2, "{before} {at}");
    for _ in 0..120 {
        go(&mut w, &t, Vec3::ZERO, false);
    }
    assert!((w.feet().y - at.y).abs() < 0.03, "{at} {w:?}");
    // Sideways nothing happens on a ladder.
    for _ in 0..60 {
        go(&mut w, &t, Vec3::Z, false);
    }
    assert!((w.feet().z - at.z).abs() < 0.03, "{at} {w:?}");
    go(&mut w, &t, Vec3::ZERO, true);
    assert!(w.climbing().is_none() && w.velocity().x < -2.0, "{w:?}");
    for _ in 0..120 {
        go(&mut w, &t, Vec3::ZERO, false);
        assert!(w.climbing().is_none());
    }
    assert!(w.feet().y < 0.02 && w.feet().x < 2.0, "{w:?}");
}

#[test]
fn of_two_beside_each_other_they_take_the_one_that_they_face() {
    // The other one goes down at the tower's side, 0.9 m from there. Whichever is written last.
    let other = "wall b 4 0 -5 4 8 -5 0 -1 1.2";
    for marks in [format!("{WALL}\n{other}"), format!("{other}\n{WALL}")] {
        let t = tower(&marks.replace("8 0 -1 0 3", "8 0 -1 0 4.6"), vec![]);
        // They come over the edge in the air, as from a stone that lies up there.
        let mut w = on(Vec3::new(3.6, 8.3, -4.4));
        for _ in 0..90 {
            go(&mut w, &t, Vec3::new(-0.9, 0., -0.43), false);
        }
        let held = w.climbing().expect("they hold on");
        assert!(held.into.distance(Vec3::X) < 0.01, "{w:?}");
    }
}

#[test]
fn from_a_ledge_close_under_the_top_they_get_up_too() {
    // On the last rung, on a narrow ledge and on a wide one: too high for a step from there, or too low for a pull.
    for (front, back) in [(2.86, 2.92), (2.7, 2.9), (2.0, 2.9)] {
        for high in [7.5, 7.6, 7.7, 7.76] {
            let ledge = block(
                Vec3::new(front, high - 0.05, -0.35),
                Vec3::new(back, high, 0.35),
            );
            let t = tower(LADDER, ledge);
            let mut w = on(Vec3::new(2.68, high + 0.02, 0.));
            let up = (0..150).any(|_| {
                go(&mut w, &t, Vec3::X, false);
                w.feet().y > 7.95 && w.feet().x > 3.0
            });
            assert!(up, "from {front} at {high}: {w:?}");
        }
    }
}

#[test]
fn whoever_walks_past_a_ladder_or_off_beside_it_does_not_take_it() {
    let t = tower(LADDER, vec![]);
    for way in [
        Vec3::Z,
        Vec3::new(0.6, 0.0, 0.8),
        Vec3::new(-0.3, 0.0, 0.95),
    ] {
        let mut w = on(Vec3::new(2.5, 0.0, -3.0));
        for _ in 0..90 {
            go(&mut w, &t, way, false);
            assert!(w.climbing().is_none(), "{way}: {w:?}");
        }
    }
    // Over the edge 2 m beside it one falls, and with a jump one gets over it.
    let mut w = on(Vec3::new(5.0, 8.0, 2.0));
    for _ in 0..180 {
        go(&mut w, &t, -Vec3::X, false);
        assert!(w.climbing().is_none(), "{w:?}");
    }
    let mut w = on(Vec3::new(5.0, 8.0, 0.0));
    for i in 0..180 {
        go(&mut w, &t, -Vec3::X, i == 20);
        assert!(w.climbing().is_none(), "{w:?}");
    }
    assert!(w.feet().y < 0.02, "{w:?}");
}

#[test]
fn a_wall_is_climbed_sideways_too_as_far_as_it_is_marked() {
    let t = tower(WALL, vec![]);
    let mut w = on(Vec3::new(0.0, 0.0, 1.0));
    for _ in 0..600 {
        if w.feet().y < 3.0 {
            go(&mut w, &t, Vec3::X, false);
        }
    }
    for (way, end) in [(Vec3::Z, 3.0), (-Vec3::Z, -3.0)] {
        for _ in 0..240 {
            // Who presses on at its end lets go there: see below.
            let there = (w.feet().z - end).abs() < 0.02;
            go(&mut w, &t, if there { Vec3::ZERO } else { way }, false);
            assert_eq!(w.climbing().unwrap().how, How::Wall);
        }
        assert!((w.feet().z - end).abs() < 0.05, "{w:?}");
        assert!((w.feet().y - 3.0).abs() < 0.2, "{w:?}");
    }
    up(&mut w, &t, 240);
    assert!((w.feet().y - 8.0).abs() < 0.05, "{w:?}");
}

#[test]
fn a_ceiling_stops_a_climb_and_nothing_is_passed_through() {
    let lid = block(Vec3::new(0.0, 5.0, -5.0), Vec3::new(3.0, 5.3, 5.0));
    let t = tower(LADDER, lid);
    let mut w = on(Vec3::new(1.0, 0.0, 0.0));
    for _ in 0..300 {
        go(&mut w, &t, Vec3::X, false);
        assert!(w.feet().y + 1.8 < 5.01 && w.feet().x < 2.71, "{w:?}");
    }
    assert!(w.feet().y > 2.5, "{w:?}");
}

#[test]
fn a_ladder_that_leans_is_climbed() {
    // 2 m high for each metre in.
    let p = |x: f32, y: f32, z: f32| Vec3::new(x, y, z);
    let bank = vec![
        [p(3.0, 0.0, -5.0), p(3.0, 0.0, 5.0), p(6.0, 6.0, 5.0)],
        [p(3.0, 0.0, -5.0), p(6.0, 6.0, 5.0), p(6.0, 6.0, -5.0)],
        [p(6.0, 6.0, -5.0), p(6.0, 6.0, 5.0), p(15.0, 6.0, 5.0)],
        [p(6.0, 6.0, -5.0), p(15.0, 6.0, 5.0), p(15.0, 6.0, -5.0)],
    ];
    let mut t = land(&[floor(0.0), bank].concat(), false);
    let marks = "winds 1\nladder a 2.9 0 0 5.9 6 0 -1 0 0.4\n";
    t.put_winds(HERE[0].zone, Winds::read(marks).unwrap());
    let mut w = on(Vec3::ZERO);
    up(&mut w, &t, 300);
    assert!((w.feet().y - 6.0).abs() < 0.05 && w.feet().x > 6.0, "{w:?}");
}

#[test]
fn what_is_written_wrong_is_said() {
    assert!(Winds::read("winds 1\nladder a 0 0 0 0 5 0 1 0 0.4").is_ok());
    for bad in [
        "ladder a 0 0 0 0 5 0 1 0",
        "wall a 0 5 0 0 5 0 1 0 1",
        "ladder a 0 0 0 0 5 0 0 0 1",
    ] {
        assert!(Winds::read(&format!("winds 1\n{bad}")).is_err(), "{bad}");
    }
}

#[test]
fn a_strut_across_a_ladder_is_climbed_round_up_and_down() {
    for z in [0.0, 0.12, -0.3] {
        let strut = block(Vec3::new(0.0, 4.0, z - 0.1), Vec3::new(3.0, 4.6, z + 0.1));
        let t = tower(LADDER, strut);
        let mut w = on(Vec3::ZERO);
        up(&mut w, &t, 480);
        assert!((w.feet().y - 8.0).abs() < 0.05, "{z}: {w:?}");
        for _ in 0..480 {
            go(&mut w, &t, -Vec3::X, false);
            assert!(w.velocity().y > -7.0, "{z}: {w:?}");
        }
        assert!(w.feet().y < 0.02 && w.feet().x < 2.0, "{z}: {w:?}");
    }
}

/// Rails that stand up by a metre over the floor, closer together than a body is wide.
fn rails() -> Vec<Tri> {
    let rail = |z: f32| {
        block(
            Vec3::new(2.86, 0.0, z - 0.03),
            Vec3::new(2.93, 9.0, z + 0.03),
        )
    };
    [rungs(), rail(0.25), rail(-0.25)].concat()
}

#[test]
fn between_rails_that_stand_up_over_the_floor_and_back_down() {
    let t = tower(LADDER, rails());
    let mut w = on(Vec3::ZERO);
    up(&mut w, &t, 360);
    assert!((w.feet().y - 8.0).abs() < 0.05 && w.feet().x > 3.2, "{w:?}");
    let mut held = 0;
    for _ in 0..600 {
        go(&mut w, &t, -Vec3::X, false);
        held += u32::from(w.climbing().is_some());
        assert!(w.velocity().y > -7.0, "{w:?}");
    }
    assert!(
        held > 60 && w.feet().y < 0.02 && w.feet().x < 2.9,
        "{held} {w:?}"
    );
}

#[test]
fn through_a_hatch_with_a_frame_and_a_beam_across_it() {
    // A deck at 8 m with a hatch of 1.1 m, a frame 0.12 m high round it and a beam below its middle.
    let deck = |a: [f32; 3], b: [f32; 3]| block(Vec3::from(a), Vec3::from(b));
    let more = [
        deck([-4.0, 7.9, -5.0], [1.8, 8.0, 5.0]),
        deck([1.8, 7.9, -5.0], [3.0, 8.0, -0.55]),
        deck([1.8, 7.9, 0.55], [3.0, 8.0, 5.0]),
        deck([1.7, 8.0, -0.6], [1.8, 8.12, 0.6]),
        deck([-4.0, 7.6, 0.0], [3.0, 7.9, 0.2]),
    ];
    let t = tower(LADDER, more.concat());
    let mut w = on(Vec3::ZERO);
    up(&mut w, &t, 480);
    assert!((w.feet().y - 8.0).abs() < 0.05, "{w:?}");
    for _ in 0..600 {
        go(&mut w, &t, -Vec3::X, false);
        assert!(w.velocity().y > -7.0, "{w:?}");
    }
    assert!(w.feet().y < 0.02, "{w:?}");
}

#[test]
fn with_a_wall_behind_the_ladder_they_get_off_beside_it() {
    // The tower goes on up behind the rungs. The floor is a deck round them, open before them.
    let deck = |a: [f32; 3], b: [f32; 3]| block(Vec3::from(a), Vec3::from(b));
    let more = [
        deck([3.0, 8.0, -5.0], [12.0, 14.0, 5.0]),
        deck([0.0, 5.8, 0.6], [3.0, 6.0, 5.0]),
    ];
    let t = tower("ladder a 2.9 0 0 2.9 6 0 -1 0 0.4", more.concat());
    let mut w = on(Vec3::ZERO);
    for _ in 0..600 {
        go(&mut w, &t, Vec3::X, false);
    }
    // They push on, and still don't walk back into the hole.
    assert!((w.feet().y - 6.0).abs() < 0.05 && w.feet().z > 0.6, "{w:?}");
}

#[test]
fn a_bump_in_a_wall_lets_nobody_fall_and_a_gap_before_the_ladder_neither() {
    let bump = block(Vec3::new(2.6, 5.0, -1.0), Vec3::new(3.0, 5.3, 1.0));
    let gap = "ladder a 2.2 0 0 2.2 8 0 -1 0 0.4";
    for (marks, more) in [(WALL, bump), (gap, vec![])] {
        let t = tower(marks, more);
        let mut w = on(Vec3::new(5.0, 8.0, 0.0));
        for _ in 0..600 {
            go(&mut w, &t, -Vec3::X, false);
            assert!(w.velocity().y > -7.0, "{marks}: {w:?}");
        }
        assert!(w.feet().y < 0.02, "{marks}: {w:?}");
    }
}

/// A rock that leans against the tower between two heights, so steep that nobody stands on it.
fn steep(front: f32, low: f32, high: f32) -> Vec<Tri> {
    let far = front - (high - low) * 0.55;
    let [a, b] = [-2.0, 2.0].map(|z| {
        [
            Vec3::new(front, high, z),
            Vec3::new(far, low, z),
            Vec3::new(front, low, z),
        ]
    });
    vec![
        [a[0], a[1], b[1]],
        [a[0], b[1], b[0]],
        [a[1], a[2], b[2]],
        [a[1], b[2], b[1]],
        [a[0], a[2], a[1]],
        [b[0], b[1], b[2]],
    ]
    .into_iter()
    .flat_map(|t| [t, [t[0], t[2], t[1]]])
    .collect()
}

#[test]
fn under_a_bulge_they_come_all_the_way_down_onto_a_ledge() {
    for thick in [0.2, 0.35, 0.5, 0.7] {
        for high in [0.6, 0.9, 1.4, 3.0] {
            // The wall juts out below, and a ledge lies before that: they come down a good way out from the wall.
            let bulge = block(Vec3::new(3.0 - thick, 0.0, -5.0), Vec3::new(3.0, 4.0, 5.0));
            let ledge = block(Vec3::new(0.0, 0.0, -5.0), Vec3::new(3.0 - thick, high, 5.0));
            let t = tower(WALL, [bulge, ledge].concat());
            for z in [0.0, 1.0] {
                let mut w = on(Vec3::new(3.8, 8.0, z));
                for _ in 0..420 {
                    go(&mut w, &t, Vec3::NEG_X, false);
                    if w.climbing().is_none() && w.feet().x < 2.0 && w.stands_on().is_some() {
                        break;
                    }
                }
                assert!(
                    w.climbing().is_none() && w.feet().y < high + 0.02,
                    "{thick} m thick, the ledge {high} m up, z {z}: {:.2}",
                    w.feet()
                );
            }
        }
    }
}

#[test]
fn over_a_steep_rock_at_its_foot_they_let_go_but_not_high_up() {
    // From the top straight down, and nothing but down.
    let comes_down = |rock: Vec<Tri>, z: f32| {
        let t = tower(WALL, rock);
        let mut w = on(Vec3::new(3.8, 8.0, z));
        let (mut lowest, mut falls) = (8.0f32, 0.0f32);
        for _ in 0..600 {
            go(&mut w, &t, Vec3::NEG_X, false);
            falls = falls.max(-w.velocity().y);
            lowest = lowest.min(w.feet().y);
            if w.stands_on().is_some() && w.climbing().is_none() && w.feet().y < 1.0 {
                break;
            }
        }
        (w, lowest, falls)
    };
    for z in [0.0, 0.6, -1.3] {
        for (high, thick) in [0.8, 1.2, 1.6]
            .into_iter()
            .flat_map(|h| [(h, 0.0), (h, 0.35)])
        {
            // It leans against the wall, or against a bulge in it that keeps them away from the wall.
            let bulge = block(Vec3::new(2.99 - thick, 0.0, -5.0), Vec3::new(3.0, 4.0, 5.0));
            let rock = steep(2.99 - thick, 0.0, high);
            let (w, _, falls) = comes_down([bulge, rock].concat(), z);
            assert!(
                w.climbing().is_none() && w.feet().y < 0.3,
                "z {z}, {high} m high, a bulge of {thick} m: {:.2}, on it {:?}",
                w.feet(),
                w.climbing().is_some()
            );
            assert!(falls < 9.0, "z {z}, {high} m high: {falls:.1} m/s");
        }
        // The same rock high up, with nothing below it: letting go there would be a fall.
        let (w, lowest, falls) = comes_down(steep(3.0, 4.0, 5.2), z);
        assert!(
            w.climbing().is_some() || lowest < 0.3 && falls < 5.0,
            "z {z}: fell from it, {falls:.1} m/s, {:.2}",
            w.feet()
        );
    }
}

#[test]
fn whoever_takes_hold_at_the_edge_under_a_bulge_gets_up_too() {
    // It juts out 2 m over the left part, and leaves the middle free.
    let bulge = block(Vec3::new(1.0, 4.0, -3.0), Vec3::new(3.0, 4.6, -0.32));
    let t = tower("wall a 3 0 0 3 8 0 -1 0 0.6", bulge);
    for z in [-0.6, -0.4, 0.0, 0.6] {
        let mut w = on(Vec3::new(1.5, 0.0, z));
        up(&mut w, &t, 600);
        assert!(w.feet().y > 7.9 && w.climbing().is_none(), "{z}: {w:?}");
    }
}

/// The floor may lie over the ladder's head, and a rim over that: nothing pushes them, so they hold on.
#[test]
fn over_a_floor_that_is_higher_than_the_ladder_they_climb_down_and_do_not_fall() {
    let t = tower("ladder a 2.9 0 0 2.9 7.65 0 -1 0 0.4", vec![]);
    let mut w = on(Vec3::new(3.6, 8.0, 0.0));
    for _ in 0..30 {
        go(&mut w, &t, Vec3::ZERO, false);
    }
    let (mut held, mut fastest) = (0, 0.0f32);
    for _ in 0..300 {
        let before = w.feet().y;
        go(&mut w, &t, -Vec3::X, false);
        held += u32::from(w.climbing().is_some());
        fastest = fastest.max((before - w.feet().y) / DT);
    }
    assert!(
        w.feet().y < 0.05 && held > 60 && fastest < 5.0,
        "{held}, {fastest} m/s: {w:?}"
    );
}

/// Rails as far apart as somebody is wide, on the floor behind its edge: Cratefall has such a tower.
#[test]
fn between_rails_that_just_let_them_through_they_walk_on() {
    let rail = |z: f32| {
        block(
            Vec3::new(3.32, 7.0, z - 0.05),
            Vec3::new(3.48, 8.73, z + 0.05),
        )
    };
    let marks = "ladder a 3.4 0 0 3.4 8 0 -1 0 0.3";
    let t = tower(marks, [rail(0.35), rail(-0.35)].concat());
    for z in [-0.3, 0.0, 0.3] {
        let mut w = on(Vec3::new(1.7, 0.0, z));
        for _ in 0..360 {
            if w.feet().x < 4.5 {
                go(&mut w, &t, Vec3::X, false);
            }
        }
        assert!(w.feet().y > 7.9 && w.feet().x >= 4.5, "{z}: {w:?}");
    }
}

/// A rock that juts out of one half of the wall, too far to climb round: the middle and the other half are free.
fn beside(low: f32, high: f32) -> Vec<Tri> {
    let to_side = |t: Tri| t.map(|p| Vec3::new(p.x, p.y, p.z * 1.2 + 3.0));
    let mut rock: Vec<Tri> = steep(3.0, low, high).into_iter().map(to_side).collect();
    rock.extend(block(
        Vec3::new(1.2, low - 0.2, 0.6),
        Vec3::new(3.0, low, 5.4),
    ));
    rock
}
/// Back or on, and so many degrees to the side with the rock.
fn slanting(ahead: f32, degrees: f32) -> Vec3 {
    let (s, c) = degrees.to_radians().sin_cos();
    Vec3::new(ahead * c, 0.0, s)
}
/// Holding on to the wall, there. From its head on they came down over the edge.
fn holds_at(t: &Touch, y: f32, z: f32) -> Walker {
    let above = y > 7.9;
    let (x, way) = if above {
        (3.8, -Vec3::X)
    } else {
        (2.6, Vec3::X)
    };
    let mut w = on(Vec3::new(x, y, z));
    for _ in 0..90 {
        go(&mut w, t, way, false);
        if w.climbing().is_some_and(|c| c.how == How::Wall) {
            return w;
        }
    }
    panic!("they never held on at {y}, {z}: {w:?}");
}

#[test]
fn beside_a_rock_they_come_down_and_up_wherever_it_ends() {
    // How high the rock ends, also right over the foot and right under the head, and where they begin.
    for (high, from) in [(0.4, 3.0), (0.8, 3.0), (1.6, 4.0), (4.0, 6.0), (7.2, 8.0)] {
        let t = tower(WALL, beside(high - 3.0, high));
        for degrees in [0.0, 30.0, 60.0, 72.0] {
            for z in [0.0, 1.5] {
                let mut w = holds_at(&t, from, z);
                for _ in 0..1800 {
                    if w.climbing().is_none() && w.stands_on().is_some() && w.feet().y < 0.1 {
                        break;
                    }
                    go(&mut w, &t, slanting(-1.0, degrees), false);
                }
                let what = format!("rock to {high}, {degrees} degrees, from {z}: {w:?}");
                assert!(w.climbing().is_none() && w.feet().y < 0.1, "{what}");
            }
        }
    }
    // Where the rock begins that is over them, also over the head of the wall.
    for low in [2.6, 5.0, 8.4, 9.2, 9.7] {
        let t = tower(WALL, beside(low, low + 3.0));
        for degrees in [0.0, 30.0, 60.0, 72.0] {
            for z in [0.0, 1.5] {
                let mut w = holds_at(&t, 0.5, z);
                for _ in 0..1800 {
                    if w.climbing().is_none() && w.feet().y > 7.95 {
                        break;
                    }
                    go(&mut w, &t, slanting(1.0, degrees), false);
                }
                let what = format!("rock from {low}, {degrees} degrees, from {z}: {w:?}");
                assert!(w.climbing().is_none() && w.feet().y > 7.95, "{what}");
            }
        }
    }
}

#[test]
fn in_the_middle_beside_a_rock_every_key_works_at_once() {
    let t = tower(WALL, beside(1.0, 4.0));
    let way = slanting(-1.0, 45.0);
    // They got stuck on the rock and were brought to the middle, and still press to the side.
    let brought = || {
        let mut w = holds_at(&t, 6.0, 1.5);
        let mut frames = 0;
        while w.feet().z > 0.1 || w.feet().y > 3.9 {
            go(&mut w, &t, way, false);
            frames += 1;
            assert!(frames < 600, "{w:?}");
        }
        assert!(w.climbing().is_some());
        w
    };
    let mut w = brought();
    go(&mut w, &t, way, true);
    assert!(w.climbing().is_none(), "a jump lets go: {w:?}");
    for side in [Vec3::Z, -Vec3::Z] {
        let mut w = brought();
        let z = w.feet().z;
        // Up again a little first, or the rock itself is in the way.
        for _ in 0..if side.z > 0.0 { 50 } else { 0 } {
            go(&mut w, &t, Vec3::X, false);
        }
        for _ in 0..12 {
            go(&mut w, &t, side, false);
        }
        let went = (w.feet().z - z) * side.z;
        assert!(went > 0.25, "sideways alone goes sideways: {went} {w:?}");
    }
    let mut w = brought();
    let y = w.feet().y;
    for _ in 0..30 {
        go(&mut w, &t, Vec3::X, false);
    }
    assert!(w.feet().y > y + 0.8, "back up: {w:?}");
    let mut w = brought();
    let at = w.feet();
    for _ in 0..60 {
        go(&mut w, &t, Vec3::ZERO, false);
    }
    assert!(
        w.climbing().is_some() && w.feet().distance(at) < 0.3,
        "without a key they stay: {w:?}"
    );
    // Past the rock the side key counts again.
    let small = tower(WALL, beside(3.2, 4.0));
    let mut w = holds_at(&small, 6.0, 1.5);
    let mut middle = false;
    for _ in 0..600 {
        go(&mut w, &small, way, false);
        middle |= w.feet().z < 0.1;
        if w.feet().y < 0.8 {
            break;
        }
    }
    assert!(
        middle && w.feet().z > 0.5,
        "past it they go sideways: {middle} {w:?}"
    );
}

/// The other way about: the middle is no way, and only the side that they press to leads past.
#[test]
fn a_rock_in_the_middle_is_passed_by_the_side_key() {
    for (ahead, from, low) in [(-1.0, 6.0, 1.0), (1.0, 0.5, 4.0)] {
        let over = |t: Tri| t.map(|p| Vec3::new(p.x, p.y, p.z - 1.6));
        let rock = beside(low, low + 3.0).into_iter().map(over).collect();
        let t = tower(WALL, rock);
        for degrees in [-40.0, -60.0] {
            for z in [0.0, 1.5] {
                let there = |w: &Walker| {
                    let y = w.feet().y;
                    w.climbing().is_none() && if ahead > 0.0 { y > 7.95 } else { y < 0.1 }
                };
                let mut w = holds_at(&t, from, z);
                for _ in 0..1800 {
                    if there(&w) {
                        break;
                    }
                    go(&mut w, &t, slanting(ahead, degrees), false);
                }
                assert!(there(&w), "{ahead}, {degrees} degrees, from {z}: {w:?}");
            }
        }
    }
}

/// With a key held at a slant they come over the top of one wall and at once to the head of the next. In a corner of rock that led
/// up, down and up again without an end. They stop there now, and climb down once they have let go of the key.
#[test]
fn over_the_top_of_a_wall_nobody_goes_down_the_next_one_with_the_key_still_held() {
    let marks = "wall a 3 0 3 3 8 3 -1 0 1.5\nwall b 4 0 5 4 8 5 0 1 1.5";
    for degrees in [60.0, 70.0, 75.0] {
        for z in [2.0, 3.0, 4.0] {
            let t = tower(marks, vec![]);
            let mut w = on(Vec3::new(2.2, 0.0, z));
            // (put down with a key pressed already, their feet are in the floor itself)
            for _ in 0..30 {
                go(&mut w, &t, Vec3::ZERO, false);
            }
            for _ in 0..60 {
                go(&mut w, &t, Vec3::X, false);
            }
            assert_eq!(w.climbing().unwrap().how, How::Wall);
            for _ in 0..1800 {
                go(&mut w, &t, slanting(1.0, degrees), false);
                assert!(w.feet().z < 5.3, "{degrees} from {z}: {w:?}");
            }
            assert!((w.feet().y - 8.0).abs() < 0.05, "{degrees} from {z}: {w:?}");
            // Anew or only turned straight at it: both lead down.
            if z != 3.0 {
                go(&mut w, &t, Vec3::ZERO, false);
            }
            let mut held = 0;
            for _ in 0..420 {
                go(&mut w, &t, Vec3::Z, false);
                held += usize::from(w.climbing().is_some_and(|c| c.how == How::Wall));
            }
            assert!(
                held > 60 && w.feet().y < 0.05,
                "{degrees} from {z}: {held} {w:?}"
            );
        }
    }
}

/// With the key held they turn on top of a wall by the mouse, slowly or at once, right there or some steps further, and come
/// back to it. Whatever way they turn: nobody falls there, and nobody stands at its head for longer than a second with a key
/// that points down it.
#[test]
fn whoever_turns_round_on_top_of_a_wall_climbs_down_it() {
    let t = wide_wall();
    // Degrees a second, or all in one step, and seconds before they begin.
    for turns in [60.0f32, 90.0, 180.0, 360.0, 1e6] {
        for waits in [0.0f32, 0.1, 0.5, 1.5] {
            for (side, last) in [
                (1.0f32, 180.0f32),
                (-1.0, 180.0),
                (1.0, 150.0),
                (-1.0, 140.0),
            ] {
                let case = format!("{turns} degrees a second after {waits} s, {side} to {last}");
                let mut w = on(Vec3::new(2.2, 0.0, 0.0));
                for _ in 0..30 {
                    go(&mut w, &t, Vec3::ZERO, false);
                }
                for _ in 0..900 {
                    go(&mut w, &t, Vec3::X, false);
                    if w.feet().y > 7.95 && w.climbing().is_none() {
                        break;
                    }
                }
                assert!(w.feet().y > 7.95, "{case}: {w:?}");
                let (mut stands, mut held, mut secs) = (0.0f32, 0, 0.0f32);
                while w.feet().y > 0.05 && secs < 40.0 {
                    let by = ((secs - waits).max(0.0) * turns).min(last) * side;
                    let (sin, cos) = by.to_radians().sin_cos();
                    let (way, was) = (Vec3::new(cos, 0.0, sin), w.feet());
                    go(&mut w, &t, way, false);
                    secs += DT;
                    let went = w.feet() - was;
                    let down = cos < -0.75 && was.x < 4.0;
                    stands = if down && went.length() < 0.001 {
                        stands + DT
                    } else {
                        0.0
                    };
                    assert!(stands < 1.1, "{case}: stands at the edge, {w:?}");
                    let holds = w.climbing().is_some();
                    held += usize::from(holds);
                    let falls = -went.y / DT;
                    assert!(
                        holds || was.y < 1.0 || falls < 4.6,
                        "{case}: falls {falls} m/s, {w:?}"
                    );
                }
                assert!(held > 60 && w.feet().y < 0.05, "{case}: {held} {w:?}");
            }
        }
    }
}

/// Whoever turns round on top of a wall and goes straight back climbs down it, with no moment without a key between.
#[test]
fn up_a_wall_and_straight_back_down_it() {
    let t = wide_wall();
    for degrees in [0.0f32, 30.0, -30.0] {
        for waits in [0, 6, 90] {
            let mut w = on(Vec3::new(2.2, 0.0, 0.0));
            for _ in 0..30 {
                go(&mut w, &t, Vec3::ZERO, false);
            }
            for _ in 0..600 {
                go(&mut w, &t, Vec3::X, false);
                if w.feet().y > 7.95 && w.climbing().is_none() {
                    break;
                }
            }
            for _ in 0..waits {
                go(&mut w, &t, Vec3::X, false);
            }
            assert!(w.feet().y > 7.95, "{degrees} after {waits}: {w:?}");
            let mut held = 0;
            for _ in 0..600 {
                go(&mut w, &t, -slanting(1.0, degrees), false);
                held += usize::from(w.climbing().is_some_and(|c| c.how == How::Wall));
            }
            assert!(
                held > 60 && w.feet().y < 0.05,
                "{degrees} after {waits}: {held} {w:?}"
            );
        }
    }
}

/// Over the top of one wall and on up the next one right behind it, with the key held all the way: nobody waits there.
#[test]
fn from_the_top_of_a_wall_straight_on_up_the_next_one() {
    for deep in [0.8, 1.2, 2.0, 3.0] {
        for degrees in [-30.0f32, 0.0, 30.0] {
            // (over a wide ledge a slant leads past the next wall's end)
            if deep > 1.5 && degrees != 0.0 {
                continue;
            }
            let x = 3.0 + deep;
            let more = block(Vec3::new(x, 7.0, -5.0), Vec3::new(12.0, 14.0, 5.0));
            let t = tower(&format!("{WALL}\nwall b {x} 8 0 {x} 14 0 -1 0 3"), more);
            let mut w = on(Vec3::new(2.2, 0.0, 0.0));
            for _ in 0..30 {
                go(&mut w, &t, Vec3::ZERO, false);
            }
            let (mut secs, mut top) = (0.0f32, None);
            while w.feet().y < 9.0 && secs < 20.0 {
                go(&mut w, &t, slanting(1.0, degrees), false);
                secs += DT;
                if top.is_none() && w.feet().y > 7.95 {
                    top = Some(secs);
                }
            }
            let waits = secs - top.unwrap_or(0.0);
            assert!(
                waits < 1.2,
                "{deep} m deep, {degrees} degrees: {waits:.2} s, {w:?}"
            );
        }
    }
}

/// Whoever presses only to a side comes to the wall's end or to a rock, and lets go there after a second. Whoever holds still, or
/// presses up as well, holds on.
#[test]
fn at_the_end_of_a_wall_they_let_go() {
    let rock = block(Vec3::new(1.5, 1.0, 1.4), Vec3::new(3.0, 8.0, 2.0));
    for more in [vec![], rock] {
        let t = tower(WALL, more);
        for side in [1.0, -1.0] {
            let mut w = holds_at(&t, 4.0, 0.0);
            let way = Vec3::Z * side;
            let mut waits = 0.0;
            for _ in 0..300 {
                let z = w.feet().z;
                go(&mut w, &t, way, false);
                if w.climbing().is_none() {
                    break;
                }
                waits = if (w.feet().z - z).abs() < 0.001 {
                    waits + DT
                } else {
                    0.0
                };
            }
            assert!((0.9..1.2).contains(&waits), "{side}: {waits} s, {w:?}");
            for _ in 0..180 {
                go(&mut w, &t, way, false);
                assert!(w.climbing().is_none(), "{side}: {w:?}");
            }
            assert!(w.feet().y < 0.05, "{side}: {w:?}");
        }
        let mut w = holds_at(&t, 4.0, 0.0);
        for _ in 0..600 {
            go(&mut w, &t, Vec3::ZERO, false);
        }
        assert!(w.climbing().is_some(), "{w:?}");
    }
}
