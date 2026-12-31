//! Nobody is held for good who can't help it: where people are put back to who never stood firmly.

mod made;

use glam::Vec3;
use made::{HERE, block, floor, land};
use physics::{BOARD, EYES, HORSE, Mount, Rider, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
fn go(t: &Touch, w: &mut Walker, way: Vec3, secs: f32) {
    for _ in 0..(secs / DT).round() as u32 {
        w.go(t, &HERE, Wish { way, ..Default::default() }, DT);
    }
}

#[test]
fn whoever_falls_before_they_ever_stood_comes_to_the_nearest_ground() {
    let t = land(&block(Vec3::new(-5., -2., -5.), Vec3::new(5., 0., 5.)), false);
    for off in [6.5, 12.0, 30.0] {
        let mut w = on(Vec3::new(off, 3.0, 0.0));
        while w.counts.rescued == 0 {
            go(&t, &mut w, Vec3::ZERO, DT);
            assert!(w.feet().y > -500.0, "{w:?}");
        }
        go(&t, &mut w, Vec3::ZERO, 1.0);
        assert!(w.stands_on().is_some() && !w.is_lost() && w.feet().y.abs() < 0.05, "{off}: {w:?}");
        let from = w.feet();
        go(&t, &mut w, -Vec3::X, 0.5);
        assert!(w.feet().distance(from) > 1.0, "{off}: {w:?}");
    }
}

/// Somebody begins high over an island, as after flying there, and never stood anywhere. They run off its edge while they still fall, or
/// they began beside it already. The ground lies deeper under where they began than the search round that place looks.
#[test]
fn whoever_begins_high_up_and_misses_the_ground_comes_down_to_it() {
    for high in [40.0, 70.0, 100.0, 150.0, 400.0] {
        let t = land(&block(Vec3::new(-5., -20., -5.), Vec3::new(5., 0., 5.)), false);
        for (x, runs) in [(0.0, Vec3::X), (20.0, Vec3::ZERO)] {
            let mut w = on(Vec3::new(x, high, 0.0));
            let mut secs = 0.0;
            while w.counts.rescued == 0 {
                go(&t, &mut w, runs, DT);
                secs += DT;
                assert!(secs < 30.0, "{high} {x}: {w:?}");
            }
            go(&t, &mut w, Vec3::ZERO, 3.0);
            assert!(w.stands_on().is_some() && !w.is_lost() && w.feet().y.abs() < 0.05 && w.counts.rescued == 1, "{high} {x}: {w:?}");
        }
    }
}

/// Far from all ground there is nothing to be put back onto. They wait where they began and don't fall again and again. But whoever
/// steers falls again after a little while, and gets on. All the while it is known that they are lost.
#[test]
fn whoever_finds_no_ground_far_and_wide_is_not_held_for_ever() {
    let t = land(&block(Vec3::new(-5., -400., -5.), Vec3::new(5., 0., 5.)), false);
    let mut w = on(Vec3::new(300.0, 120.0, 0.0));
    while w.counts.rescued == 0 {
        go(&t, &mut w, Vec3::ZERO, DT);
        assert!(w.feet().y > -500.0, "{w:?}");
    }
    let there = w.feet();
    for _ in 0..1200 {
        go(&t, &mut w, Vec3::ZERO, DT);
        assert!(w.feet() == there && w.is_lost() && w.counts.rescued == 1, "{w:?}");
    }
    let (mut moved, mut far) = (0, 0.0_f32);
    for _ in 0..1200 {
        let from = w.feet();
        go(&t, &mut w, Vec3::X, DT);
        moved += u32::from(w.feet() != from);
        far = far.max(w.feet().x - 300.0);
        assert!(w.is_lost(), "{w:?}");
    }
    assert!(moved > 400 && far > 5.0, "{moved} of 1200 frames, {far} m: {w:?}");
}

/// Land that is one sheet with nothing under it but a rock far off and 150 m down, as hills are from inside. A bridge
/// stands on it, 40 m up, and another one 120 m up.
fn hill() -> Touch {
    let deep = block(Vec3::new(80., -152., 80.), Vec3::new(90., -150., 90.));
    let bridge = block(Vec3::new(20., 40., -10.), Vec3::new(40., 42., 10.));
    let high = block(Vec3::new(50., 120., -10.), Vec3::new(70., 122., 10.));
    land(&[floor(0.0), deep, bridge, high].concat(), false)
}
/// How low the feet came, and for how many seconds they fell till they stood.
fn rides(t: &Touch, on: &'static Mount, feet: Vec3) -> (f32, f32, Rider) {
    let mut r = Rider::on(on, feet, Vec3::ZERO, 0.0);
    let (mut low, mut secs) = (feet.y, 0.0);
    while !r.rides() && secs < 12.0 {
        r.go(t, &HERE, Wish::default(), None, DT);
        (low, secs) = (r.feet().y.min(low), secs + DT);
    }
    (low, secs, r)
}

#[test]
fn whoever_begins_under_the_ground_comes_up_soon() {
    let t = hill();
    for deep in [3.0, 10.0, 40.0] {
        let feet = Vec3::new(5.0, -deep, 5.0);
        let (mut w, mut secs, mut low) = (on(feet), 0.0, feet.y);
        while w.stands_on().is_none() && secs < 12.0 {
            go(&t, &mut w, Vec3::ZERO, DT);
            (low, secs) = (w.feet().y.min(low), secs + DT);
        }
        assert!(secs < 2.5 && w.feet().y.abs() < 0.1 && low > feet.y - 35.0, "{deep}: {secs} s, {low} m, {w:?}");
        for mount in [&BOARD, &HORSE] {
            let (low, secs, r) = rides(&t, mount, feet);
            assert!(secs < 2.5 && r.feet().y.abs() < 1.0 && low > feet.y - 35.0, "{deep}: {secs} s, {low} m, {r:?}");
        }
    }
}

#[test]
fn whoever_falls_through_the_ground_comes_back_to_where_they_stood() {
    let t = hill();
    let home = Vec3::new(-30.0, 0.0, 5.0);
    let mut w = on(Vec3::new(5.0, -3.0, 5.0)).with_home(Some(home));
    go(&t, &mut w, Vec3::ZERO, 2.5);
    assert!(w.feet().distance(home) < 0.5 && w.counts.rescued == 1, "{w:?}");
    let mut r = Rider::new(Vec3::new(5.0, -3.0, 5.0), Vec3::ZERO, 0.0).with_home(Some(home));
    for _ in 0..150 {
        r.go(&t, &HERE, Wish::default(), None, DT);
    }
    assert!(r.feet().distance(home) < 1.5 && r.counts.rescued == 1, "{r:?}");
}

#[test]
fn a_long_fall_onto_something_goes_on() {
    let t = hill();
    // In the air under each bridge, from high over one, and from high over the land.
    for feet in [Vec3::new(30.0, 38.0, 0.0), Vec3::new(60.0, 118.0, 0.0), Vec3::new(30.0, 190.0, 0.0), Vec3::new(-30.0, 190.0, 0.0)] {
        let mut w = on(feet);
        go(&t, &mut w, Vec3::ZERO, 8.0);
        assert!(w.stands_on().is_some() && w.counts.rescued == 0, "{w:?}");
        for mount in [&BOARD, &HORSE] {
            let (_, secs, r) = rides(&t, mount, feet);
            assert!(secs < 8.0 && r.counts.rescued == 0 && r.feet().with_y(0.0).distance(feet.with_y(0.0)) < 1.0, "{r:?}");
        }
    }
}

#[test]
fn whoever_hangs_in_rock_that_they_began_in_comes_out_on_top() {
    // Closed all round, 5 m over the ground: its underside holds them, and no jump helps.
    let t = land(&[floor(0.0), block(Vec3::new(-3., 5., -3.), Vec3::new(3., 80., 3.))].concat(), false);
    let mut w = on(Vec3::Y * 20.0);
    go(&t, &mut w, Vec3::ZERO, 4.0);
    assert!(w.counts.rescued == 0 && w.counts.hopped > 0, "{w:?}");
    go(&t, &mut w, Vec3::ZERO, 3.0);
    assert!(w.counts.rescued == 1 && (w.feet().y - 80.0).abs() < 0.05, "{w:?}");
}

#[test]
fn whoever_glides_over_nothing_is_left_alone_but_not_under_the_ground() {
    let t = hill();
    let home = Vec3::new(-30.0, 0.0, 5.0);
    let glides = |feet: Vec3| {
        let mut w = on(feet).with_home(Some(home));
        let holds = Wish { jump: true, holds: true, ..Default::default() };
        w.go(&t, &HERE, holds, DT);
        let mut glided = 0;
        for _ in 0..240 {
            w.go(&t, &HERE, Wish { jump: false, ..holds }, DT);
            glided += u32::from(w.glides());
        }
        (glided, w)
    };
    // Beside the land, where no ground is at any depth.
    let (glided, w) = glides(Vec3::new(150.0, 80.0, 0.0));
    assert!(glided > 200 && w.counts.rescued == 0, "{glided}: {w:?}");
    let (glided, w) = glides(Vec3::new(5.0, -5.0, 5.0));
    assert!(glided > 0 && w.counts.rescued == 1 && w.feet().distance(home) < 0.5, "{glided}: {w:?}");
}

/// The ledge at the end of a long floor lets nobody stay: whoever keeps their keys down is off it again at once.
#[test]
fn whoever_falls_off_the_same_place_again_and_again_goes_further_back() {
    let t = land(&block(Vec3::new(-60., -2., -5.), Vec3::new(0., 0., 5.)), false);
    let mut w = on(Vec3::new(-40.0, 0.0, 0.0));
    go(&t, &mut w, Vec3::ZERO, 0.5);
    let mut backs = Vec::new();
    for _ in 0..(90.0 / DT) as u32 {
        let was = w.counts.rescued;
        go(&t, &mut w, Vec3::X, DT);
        if w.counts.rescued > was {
            backs.push(w.feet().x);
        }
        if backs.len() == 3 {
            break;
        }
    }
    assert!(backs.len() == 3 && backs[..2].iter().all(|x| *x > -3.0), "{backs:?}");
    assert!((-20.0..-3.0).contains(&backs[2]) && w.feet().y.abs() < 0.1, "{backs:?}, {w:?}");
    go(&t, &mut w, Vec3::ZERO, 1.0);
    assert!(w.stands_on().is_some() && !w.is_lost(), "{w:?}");
}

/// An ordinary fall ends where it always did, however often, if they were elsewhere in between.
#[test]
fn a_fall_now_and_then_goes_back_to_the_last_place() {
    let t = land(&block(Vec3::new(-60., -2., -5.), Vec3::new(0., 0., 5.)), false);
    let mut w = on(Vec3::new(-20.0, 0.0, 0.0));
    for i in 1..6 {
        while w.counts.rescued < i {
            go(&t, &mut w, Vec3::X, DT);
        }
        assert!(w.feet().x > -3.0, "{i}: {w:?}");
        go(&t, &mut w, -Vec3::X, 2.0);
        assert!(w.feet().x < -4.0 && w.stands_on().is_some(), "{i}: {w:?}");
    }
}

/// After a page was loaded anew no older place is known. A place in the air, where nobody can stand, is left all the same.
#[test]
fn a_home_where_nobody_can_stand_is_given_up() {
    let t = land(&block(Vec3::new(-60., -2., -5.), Vec3::new(0., 0., 5.)), false);
    let mut w = on(Vec3::new(3.0, 1.0, 0.0)).with_home(Some(Vec3::new(2.0, 1.0, 0.0)));
    go(&t, &mut w, Vec3::ZERO, 90.0);
    let c = w.counts.rescued;
    go(&t, &mut w, Vec3::ZERO, 10.0);
    assert!(w.stands_on().is_some() && !w.is_lost() && w.feet().y.abs() < 0.1 && w.counts.rescued == c && c <= 6, "{w:?}");
}

/// A gap between two walls, narrower than they are: it lets them stand for a moment now and then, and that is no standing.
#[test]
fn a_gap_that_holds_whoever_is_put_back_is_left() {
    let far = block(Vec3::new(-60., -2., -5.), Vec3::new(0., 0., 5.));
    for wide in [0.3, 0.45, 0.55, 0.58] {
        let left = block(Vec3::new(1.0, -30.0, -5.0), Vec3::new(4.0, 30.0, 5.0));
        let right = block(Vec3::new(4.0 + wide, -30.0, -5.0), Vec3::new(7.0, 30.0, 5.0));
        let t = land(&[far.clone(), left, right].concat(), false);
        let gap = Vec3::new(4.0 + wide / 2.0, 1.0, 0.0);
        let mut w = on(gap).with_home(Some(gap));
        // Once they are taken back to it, and once more beside it: ten seconds each, so that whoever can wriggle out does.
        go(&t, &mut w, Vec3::ZERO, 26.0);
        let c = w.counts.rescued;
        go(&t, &mut w, Vec3::ZERO, 15.0);
        assert!(w.stands_on().is_some() && !w.is_lost() && w.feet().distance(gap) > 1.0 && w.counts.rescued == c, "{wide}: {w:?}");
        let from = w.feet();
        go(&t, &mut w, -Vec3::X, 0.5);
        assert!(w.feet().distance(from) > 1.0, "{wide}: {w:?}");
    }
}

/// The same gap, for somebody who falls into it from high above: back to where they fell from. A nook that they only
/// walk or hop into lets them jump out again and holds nobody, so nobody is taken out of it.
#[test]
fn whoever_falls_deep_into_a_gap_comes_back_up() {
    for wide in [0.3, 0.45, 0.55, 0.58] {
        let floor = block(Vec3::new(-20., 38., -5.), Vec3::new(3.9, 40., 5.));
        let left = block(Vec3::new(1.0, -30.0, -5.0), Vec3::new(4.0, 20.0, 5.0));
        let right = block(Vec3::new(4.0 + wide, -30.0, -5.0), Vec3::new(7.0, 50.0, 5.0));
        let t = land(&[floor, left, right].concat(), false);
        let mut w = on(Vec3::new(0.0, 40.0, 0.0));
        go(&t, &mut w, Vec3::ZERO, 0.5);
        go(&t, &mut w, Vec3::X, 4.0);
        go(&t, &mut w, Vec3::ZERO, 20.0);
        assert!(w.stands_on().is_some() && !w.is_lost() && w.feet().y > 19.0, "{wide}: {w:?}");
    }
}

/// Whoever stands on good ground and only pushes against a rock is left there, though they came from a little way off.
#[test]
fn whoever_pushes_against_a_rock_stays_where_they_stand() {
    let rocks = [block(Vec3::new(1.0, 0.0, -5.0), Vec3::new(4.0, 9.0, 5.0)), block(Vec3::new(-0.2, 0.0, 0.5), Vec3::new(1.0, 9.0, 5.0))];
    let t = land(&[floor(0.0), rocks.concat()].concat(), false);
    let mut w = on(Vec3::new(0.1, 0.0, 0.0));
    go(&t, &mut w, Vec3::ZERO, 0.5);
    go(&t, &mut w, Vec3::X, 12.0);
    assert!(w.counts.rescued == 0 && w.feet().x > 0.3 && w.stands_on().is_some(), "{w:?}");
}

/// Whoever runs into a nook with steep sides is left there for as long as a key is down, and is taken out after they let go.
#[test]
fn whoever_still_tries_is_left_alone() {
    let left = block(Vec3::new(1.0, -30.0, -5.0), Vec3::new(4.0, 30.0, 5.0));
    let right = block(Vec3::new(4.45, -30.0, -5.0), Vec3::new(7.0, 30.0, 5.0));
    let far = block(Vec3::new(-60., -2., -5.), Vec3::new(0., 0., 5.));
    let t = land(&[far, left, right].concat(), false);
    let gap = Vec3::new(4.225, 1.0, 0.0);
    let mut w = on(gap).with_home(Some(gap));
    go(&t, &mut w, Vec3::X, 30.0);
    assert_eq!(w.counts.rescued, 0, "{w:?}");
    go(&t, &mut w, Vec3::ZERO, 26.0);
    assert!(w.counts.rescued > 0 && w.stands_on().is_some(), "{w:?}");
}
