//! Rocks that are open underneath and hang out over a slope: nobody gets into one from below, and
//! whoever is inside something all the same gets out.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, floor, land};
use physics::{EYES, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

fn go(w: &mut Walker, t: &Touch, way: Vec3, jump: bool) {
    let wish = Wish {
        way,
        jump,
        ..Default::default()
    };
    w.go(t, &HERE, wish, DT);
}
/// More than a hand's breadth into the rock.
fn is_in(w: &Walker) -> bool {
    let p = head(w);
    (1.5..8.5).contains(&p.x) && p.z.abs() < 3.5 && (3.3..9.0).contains(&p.y)
}
fn head(w: &Walker) -> Vec3 {
    w.feet() + Vec3::Y * 1.5
}
/// Up by 1 m on 2 m from x = 0 on.
fn slope() -> Vec<Tri> {
    let p = |x: f32, z: f32| Vec3::new(x, x * 0.5, z);
    vec![
        [p(0.0, -20.0), p(0.0, 20.0), p(20.0, 20.0)],
        [p(0.0, -20.0), p(20.0, 20.0), p(20.0, -20.0)],
    ]
}
/// A rock without an underside, whose lower rim is at 3 m.
fn rock() -> Vec<Tri> {
    let mut list = block(Vec3::new(1.0, 3.0, -4.0), Vec3::new(9.0, 9.0, 4.0));
    list.retain(|t| t.iter().any(|p| p.y > 3.0));
    list
}

#[test]
fn nobody_gets_into_a_rock_from_below() {
    let t = land(&[floor(0.0), slope(), rock()].concat(), false);
    assert!(t.inside(&HERE, Vec3::new(5.0, 5.0, 0.0)));
    for aside in [0.0, 0.2, -0.3] {
        for jumps in [false, true] {
            let mut w = Walker::new(Vec3::new(-3.0, EYES, 0.0), Vec3::ZERO);
            let way = Vec3::new(1.0, 0.0, aside).normalize();
            for i in 0..240 {
                go(&mut w, &t, way, jumps && i % 40 == 0);
                assert!(!is_in(&w), "{w:?}");
            }
            assert!(w.counts.kept > 0 && w.counts.freed == 0, "{w:?}");
            // It isn't held there: down on its feet, and away again.
            for _ in 0..60 {
                go(&mut w, &t, Vec3::ZERO, false);
            }
            assert!(w.stands_on().is_some(), "{w:?}");
            let from = w.feet();
            for _ in 0..120 {
                go(&mut w, &t, -Vec3::X, false);
            }
            assert!(from.x - w.feet().x > 3.0, "{from} {w:?}");
        }
    }
}

#[test]
fn whoever_is_inside_something_gets_out_and_only_then() {
    let bare = land(&[floor(0.0), slope()].concat(), false);
    let with = land(&[floor(0.0), slope(), rock()].concat(), false);
    let mut w = Walker::new(Vec3::new(-3.0, EYES, 0.0), Vec3::ZERO);
    // The rock arrives when they already stand where it will be.
    while head(&w).y < 3.3 {
        go(&mut w, &bare, Vec3::X, false);
    }
    for _ in 0..20 {
        go(&mut w, &with, Vec3::ZERO, false);
    }
    assert_eq!(w.counts.freed, 0);
    for _ in 0..60 {
        go(&mut w, &with, Vec3::ZERO, false);
    }
    assert!(w.counts.freed == 1 && w.stands_on().is_some(), "{w:?}");
    assert!(!is_in(&w), "{w:?}");
    // Nor is anybody stopped or moved who stands beside it.
    let mut w = Walker::new(Vec3::new(-3.0, EYES, 0.0), Vec3::ZERO);
    for _ in 0..60 {
        go(&mut w, &with, Vec3::ZERO, false);
    }
    assert_eq!((w.counts.freed, w.counts.kept), (0, 0));
}

#[test]
fn a_hall_of_sheets_that_are_solid_from_both_sides_can_be_entered() {
    // Four walls and a roof with a door in the front.
    let hall = |double| {
        let mut list = block(Vec3::new(2.0, 0.0, -5.0), Vec3::new(12.0, 5.0, 5.0));
        list.retain(|t| t.iter().any(|p| p.x > 2.0) && t.iter().any(|p| p.y > 0.0));
        land(&[floor(0.0), list].concat(), double)
    };
    let t = hall(true);
    assert!(!t.inside(&HERE, Vec3::new(6.0, 1.5, 0.0)));
    let mut w = Walker::new(Vec3::new(-3.0, EYES, 0.0), Vec3::ZERO);
    for _ in 0..180 {
        go(&mut w, &t, Vec3::X, false);
    }
    assert!(w.feet().x > 10.0 && w.counts.kept == 0, "{w:?}");
}

#[test]
fn nobody_is_stopped_on_a_square_among_things_that_are_open_underneath() {
    // Crowns of trees as shells without an underside, all round and overhead.
    let mut list = floor(0.0);
    for (x, z) in [(-30.0, 0.0), (30.0, 0.0), (0.0, -30.0), (0.0, 30.0)] {
        let min = Vec3::new(x - 14.0, 3.0, z - 14.0);
        let mut crown = block(min, min + Vec3::new(28.0, 40.0, 28.0));
        crown.retain(|t| t.iter().any(|p| p.y > 3.0));
        list.extend(crown);
    }
    let t = land(&list, false);
    let mut w = Walker::new(Vec3::new(-10.0, EYES, -10.0), Vec3::ZERO);
    for i in 0..240 {
        let way = if i < 120 { Vec3::X } else { Vec3::Z };
        go(&mut w, &t, way, false);
    }
    assert!(
        w.counts.kept == 0 && w.feet().x > -1.0 && w.feet().z > -1.0,
        "{w:?}"
    );
}

#[test]
fn a_passage_between_shells_that_face_outwards_stays_open() {
    // A rock without its front and its back: a way leads through.
    let mut list = floor(0.0);
    let far = block(Vec3::new(2.0, -1.0, -6.0), Vec3::new(14.0, 4.0, 6.0));
    list.extend(
        far.into_iter()
            .filter(|t| t.iter().any(|p| p.x > 2.0) && t.iter().any(|p| p.x < 14.0)),
    );
    let t = land(&list, false);
    let mut w = Walker::new(Vec3::new(-3.0, EYES, 0.0), Vec3::ZERO);
    for _ in 0..300 {
        go(&mut w, &t, Vec3::X, false);
    }
    assert!(w.counts.kept == 0 && w.feet().x > 16.0, "{w:?}");
}
