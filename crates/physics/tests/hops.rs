//! Whoever hangs in the air jumps by themselves, and nobody else does.

mod made;

use glam::Vec3;
use made::{HERE, block, floor, land};
use physics::{EYES, Touch, Walker, Water, Winds, Wish};

const DT: f32 = 1.0 / 60.0;

fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
fn walk(way: Vec3) -> Wish {
    Wish { way, ..Default::default() }
}
/// The jump is pressed in the first picture only.
fn go(t: &Touch, w: &mut Walker, wish: Wish, secs: f32) {
    for i in 0..(secs / DT).round() as u32 {
        w.go(t, &HERE, Wish { jump: wish.jump && i == 0, ..wish }, DT);
    }
}
/// Rock 5 m over the ground, and they are in it, as where rock is open from above. Its underside, met from behind,
/// doesn't let them out.
fn rock() -> Touch {
    land(&[floor(0.0), block(Vec3::new(-3., 5., -3.), Vec3::new(3., 80., 3.))].concat(), false)
}

/// Only its underside: rock that is open from above and at its sides, as under the islands. Out of rock that is closed
/// all round no jump leads.
fn shell() -> Touch {
    let mut under = block(Vec3::new(-3., 5., -3.), Vec3::new(3., 80., 3.));
    under.retain(|t| t.iter().all(|p| p.y == 5.0));
    assert_eq!(under.len(), 2);
    land(&[floor(0.0), under].concat(), false)
}

#[test]
fn whoever_hangs_under_rock_hops_and_gets_out_with_a_key() {
    let t = shell();
    for way in [Vec3::X, -Vec3::Z] {
        let mut w = on(Vec3::Y * 20.0);
        go(&t, &mut w, Wish::default(), 4.0);
        assert!(w.counts.hopped > 0 && w.stands_on().is_none(), "it doesn't hang here: {w:?}");
        go(&t, &mut w, walk(way), 8.0);
        assert!(w.feet().y.abs() < 0.05 && w.feet().dot(way) > 3.0, "{way}: {w:?}");
        let hopped = w.counts.hopped;
        go(&t, &mut w, Wish::default(), 3.0);
        assert_eq!(w.counts.hopped, hopped, "on the ground");
    }
}

#[test]
fn without_a_key_it_hops_the_way_they_last_wanted_to_go() {
    let t = rock();
    let mut w = on(Vec3::Y * 20.0);
    go(&t, &mut w, walk(Vec3::Z), DT);
    while w.counts.hopped == 0 {
        go(&t, &mut w, Wish::default(), DT);
    }
    let v = w.velocity();
    assert!(v.y > 5.0 && v.z > 3.0 && v.x.abs() < 0.1, "{v}");
}

#[test]
fn whoever_stands_walks_or_falls_does_not_hop() {
    let wall = block(Vec3::new(2., -1., -9.), Vec3::new(4., 9., 9.));
    let t = land(&[floor(0.0), wall].concat(), false);
    let mut w = on(Vec3::ZERO);
    go(&t, &mut w, Wish::default(), 5.0);
    // Against a wall, too, and in a long fall.
    go(&t, &mut w, walk(Vec3::X), 5.0);
    let mut falls = on(Vec3::new(-9., 150., 0.));
    go(&t, &mut falls, Wish::default(), 6.0);
    assert_eq!([w.counts.hopped, falls.counts.hopped], [0, 0]);
    assert!(w.feet().y.abs() < 0.05 && falls.feet().y.abs() < 0.05);
}

#[test]
fn whoever_glides_under_rock_does_not_hop_before_they_let_go() {
    let t = rock();
    let mut w = on(Vec3::Y * 20.0);
    go(&t, &mut w, Wish { jump: true, ..Default::default() }, 0.2);
    let holds = Wish { jump: true, holds: true, ..Default::default() };
    let mut glided = 0;
    go(&t, &mut w, holds, DT);
    for _ in 0..900 {
        go(&t, &mut w, Wish { jump: false, ..holds }, DT);
        glided += u32::from(w.glides());
        assert!(!w.glides() || w.counts.hopped == 0, "{w:?}");
    }
    assert!(glided > 600, "{glided}: {w:?}");
    go(&t, &mut w, Wish::default(), 2.0);
    assert!(!w.glides() && w.counts.hopped > 0, "{w:?}");
}

#[test]
fn whoever_swims_under_rock_does_not_hop() {
    let mut t = rock();
    let mut text = String::from("water 1\ncell 2\n");
    for z in -9..=9 {
        text += &format!("row -9 {z} -1 60*19\n");
    }
    t.put_water(HERE[0].zone, Water::read(&text).expect("water"));
    let mut w = on(Vec3::Y * 20.0);
    for up in [0.0, -1.0] {
        go(&t, &mut w, Wish { up, ..Default::default() }, 8.0);
        assert!(w.swims().is_some() && w.counts.hopped == 0, "{w:?}");
    }
}

#[test]
fn whoever_holds_a_ladder_or_is_carried_by_the_air_does_not_hop() {
    let tower = block(Vec3::new(3., -1., -5.), Vec3::new(12., 8., 5.));
    let mut t = land(&[floor(0.0), tower].concat(), false);
    let marks = "winds 1\nladder a 2.9 0 0 2.9 8 0 -1 0 0.4\nlift column -20 0 0 20 2 12\n";
    t.put_winds(HERE[0].zone, Winds::read(marks).expect("winds"));
    let mut w = on(Vec3::ZERO);
    go(&t, &mut w, walk(Vec3::X), 1.5);
    // What they had begun comes to its end first.
    go(&t, &mut w, Wish::default(), 1.0);
    let high = w.feet().y;
    go(&t, &mut w, Wish::default(), 5.0);
    assert!(high > 1.0 && w.climbing().is_some() && w.counts.hopped == 0, "{w:?}");
    assert!((w.feet().y - high).abs() < 0.1, "{high}: {w:?}");
    let mut w = on(Vec3::new(-20., 0.01, 0.));
    let mut carried = 0;
    for _ in 0..600 {
        w.go(&t, &HERE, Wish::default(), DT);
        carried += u32::from(w.is_carried());
        assert!(!w.is_carried() || w.counts.hopped == 0, "{w:?}");
    }
    assert!(carried > 60, "{carried}: {w:?}");
}
