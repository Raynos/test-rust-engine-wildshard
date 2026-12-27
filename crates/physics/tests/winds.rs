//! Somebody in the air streams, lifts and blasts of small made-up zones, and on ground without a way on.

mod made;

use glam::Vec3;
use made::{HERE, Tri, block, land};
use physics::{EYES, Near, Rider, Touch, Walker, Winds, Wish};

const DT: f32 = 1.0 / 60.0;

/// Two islands 60 m apart, the other one 20 m higher, and a small one far below.
fn islands() -> Vec<Tri> {
    let mut all = block(Vec3::new(-10., -2., -10.), Vec3::new(10., 0., 10.));
    all.extend(block(Vec3::new(60., 18., -10.), Vec3::new(80., 20., 10.)));
    all.extend(block(Vec3::new(20., -52., -10.), Vec3::new(40., -50., 10.)));
    all
}
const WINDS: &str = "winds 1
stream up 5 20 8 0 0 0 8 1 0 14 2 0 20 4 0 30 9 0 40 15 0 50 20 0 60 22 0 66 22 0
lift column 0 0 -6 20 2 12
lift to-the-side 0 0 6 20 2 12 64 20 0
blast vent -6 0 0 66 20 4 10 2.5
lost below 30 -50 0 16 8
deep here -80
later something 1 2 3
";

fn zone(winds: &str) -> Touch {
    let mut t = land(&islands(), false);
    t.put_winds(HERE[0].zone, Winds::read(winds).expect("winds"));
    t
}
fn on(at: Vec3) -> Walker {
    Walker::new(at + Vec3::Y * EYES, Vec3::ZERO)
}
fn along(x: f32) -> Wish {
    Wish { way: Vec3::X * x, ..Default::default() }
}
/// Goes on until it has rested for a second, or for so many seconds.
fn go(t: &Touch, w: &mut Walker, wish: Wish, secs: f32) {
    for _ in 0..(secs / DT).round() as u32 {
        w.go(t, &HERE, wish, DT);
    }
}

#[test]
fn a_stream_takes_who_walks_into_it_and_lands_them_on_the_other_island() {
    let t = zone(WINDS);
    let mut w = on(Vec3::new(3., 0.01, 0.));
    go(&t, &mut w, Wish::default(), 1.0);
    // Standing still, or walking away from it, nobody is taken.
    assert!(!w.is_carried() && w.feet().x < 3.1, "{w:?}");
    let mut taken = false;
    for _ in 0..240 {
        w.go(&t, &HERE, if taken { Wish::default() } else { along(1.0) }, DT);
        taken |= w.is_carried();
    }
    assert!(taken);
    go(&t, &mut w, Wish::default(), 5.0);
    assert!((60.0..75.0).contains(&w.feet().x) && (w.feet().y - 20.0).abs() < 0.1, "{w:?}");
    assert!(w.stands_on().is_some() && !w.is_carried() && w.counts.rescued == 0);
}

#[test]
fn a_fall_into_a_stream_ends_and_steering_moves_to_the_side() {
    let t = zone(WINDS);
    let ride = |wish: Wish| {
        let mut w = Walker::new(Vec3::new(30., 40., 0.), Vec3::Y * -30.0);
        let mut most = 0.0f32;
        for _ in 0..600 {
            let wish = if w.is_carried() { wish } else { Wish::default() };
            w.go(&t, &HERE, wish, DT);
            most = most.max(w.feet().z.abs());
        }
        (w, most)
    };
    let (w, straight) = ride(Wish::default());
    assert!(w.stands_on().is_some() && w.feet().x > 60.0 && straight < 0.1, "{w:?}");
    let (w, beside) = ride(Wish { way: Vec3::Z, ..Default::default() });
    assert!(w.stands_on().is_some() && w.feet().x > 60.0, "{w:?}");
    assert!((1.0..5.0).contains(&beside), "{beside}");
}

#[test]
fn a_stream_takes_who_glides_into_it_and_they_glide_on_only_behind_it() {
    let t = zone(WINDS);
    let mut w = Walker::new(Vec3::new(10., 32., 0.), Vec3::ZERO);
    let holds = Wish { holds: true, look: Vec3::X, ..Default::default() };
    // The second jump is used up first, and glides from its top.
    w.go(&t, &HERE, Wish { jump: true, ..holds }, DT);
    let (mut glided, mut taken) = (false, false);
    for _ in 0..1200 {
        w.go(&t, &HERE, holds, DT);
        glided |= !taken && w.glides();
        taken |= w.is_carried();
        assert!(!(w.is_carried() && w.glides()), "{w:?}");
        if w.stands_on().is_some() {
            break;
        }
    }
    assert!(glided && taken, "glided {glided}, taken {taken}: {w:?}");
    assert!(w.stands_on().is_some() && (60.0..80.0).contains(&w.feet().x), "{w:?}");
    assert!((w.feet().y - 20.0).abs() < 0.1 && w.counts.rescued == 0, "{w:?}");
}

#[test]
fn the_board_goes_through_a_stream_too_and_stops_on_the_island() {
    let t = zone(WINDS);
    let mut r = Rider::new(Vec3::new(-2., 0.4, 0.), Vec3::ZERO, std::f32::consts::FRAC_PI_2);
    let mut taken = false;
    for _ in 0..720 {
        r.go(&t, &HERE, if taken { Wish::default() } else { along(1.0) }, None, DT);
        taken |= r.is_carried();
    }
    assert!(taken && r.rides() && r.counts.rescued == 0, "{r:?}");
    assert!((60.0..80.0).contains(&r.feet().x) && r.velocity().length() < 0.5, "{r:?}");
}

#[test]
fn a_lift_holds_nobody_for_ever() {
    let t = zone(WINDS);
    // One sets them down where they were, the other one beside its top.
    for (z, x, y) in [(-6., 0., 0.), (6., 64., 20.)] {
        let mut w = on(Vec3::new(0., 0.01, z));
        go(&t, &mut w, Wish::default(), 2.0);
        assert!(w.is_carried() && w.feet().y > 5.0, "{w:?}");
        let mut landed = false;
        for _ in 0..1800 {
            w.go(&t, &HERE, Wish::default(), DT);
            let f = w.feet();
            landed |= w.stands_on().is_some() && (f.x - x).abs() < 4.0 && (f.y - y).abs() < 0.1;
        }
        assert!(landed, "{w:?}");
    }
    // Whoever steers leaves it.
    let mut w = on(Vec3::new(0., 0.01, -6.));
    go(&t, &mut w, Wish::default(), 2.0);
    go(&t, &mut w, along(-1.0), 1.0);
    assert!(!w.is_carried() && w.feet().x < -2.0, "{w:?}");
}

#[test]
fn a_blast_throws_to_its_place_also_when_places_are_counted_from_elsewhere() {
    let t = zone(WINDS);
    for moves in [false, true] {
        let mut w = on(Vec3::new(-6., 0.01, 0.));
        let (mut near, mut from) = (HERE.to_vec(), Vec3::ZERO);
        for i in 0..300 {
            if moves && i == 60 {
                from = Vec3::new(500., 0., -200.);
                near = near.iter().map(|n| Near { at: n.at - from, ..*n }).collect();
                w.shift(from);
            }
            w.go(&t, &near, Wish::default(), DT);
        }
        let at = w.feet() + from;
        assert!(at.distance(Vec3::new(66., 20., 4.)) < 1.5, "{at} {w:?}");
        assert!(w.stands_on().is_some());
    }
}

#[test]
fn whoever_falls_to_ground_without_a_way_on_or_deeper_comes_back() {
    let t = zone(WINDS);
    // Off the edge and onto the island below.
    let mut w = on(Vec3::new(8., 0.01, 8.));
    go(&t, &mut w, Wish::default(), 1.0);
    let home = w.home().expect("ground");
    let mut fallen = Walker::new(Vec3::new(30., -20., 0.), Vec3::ZERO).with_home(Some(home));
    go(&t, &mut fallen, Wish::default(), 4.0);
    assert!(fallen.feet().y < -49.0 && fallen.counts.rescued == 0, "{fallen:?}");
    go(&t, &mut fallen, Wish::default(), 3.0);
    assert!(fallen.feet().distance(home) < 0.5 && fallen.counts.rescued == 1, "{fallen:?}");
    // Past it, long before 5 m below the lowest thing would be.
    let mut fallen = Walker::new(Vec3::new(0., -60., 0.), Vec3::ZERO).with_home(Some(home));
    go(&t, &mut fallen, Wish::default(), 2.0);
    assert!(fallen.feet().distance(home) < 0.5, "{fallen:?}");
    // On the board as well.
    let mut r = Rider::new(Vec3::new(30., -49., 0.), Vec3::ZERO, 0.0).with_home(Some(home));
    for _ in 0..360 {
        r.go(&t, &HERE, Wish::default(), None, DT);
    }
    assert!(r.feet().distance(home) < 1.0 && r.counts.rescued == 1, "{r:?}");
}

#[test]
fn whoever_flew_to_ground_without_a_way_on_stays() {
    let t = zone(WINDS);
    let mut w = on(Vec3::new(30., -49.9, 0.));
    go(&t, &mut w, Wish::default(), 10.0);
    assert!(w.feet().distance(Vec3::new(30., -50., 0.)) < 0.1 && w.counts.rescued == 0, "{w:?}");
}

#[test]
fn ground_that_is_hard_to_leave_undoes_falls_and_nothing_else() {
    let t = zone("winds 1\nhard below 30 -50 0 16 8\nhard here 0 0 0 16 8\n");
    let home = Vec3::new(8., 0., 8.);
    let lands = |high: f32, velocity: f32, home: Option<Vec3>| {
        let mut w = Walker::new(Vec3::new(30., -50. + EYES + high, 0.), Vec3::Y * velocity).with_home(home);
        go(&t, &mut w, Wish::default(), 3.0);
        assert!(w.stands_on().is_some() && w.feet().y < -49.0, "{w:?}");
        // Hopping about there changes nothing.
        w.go(&t, &HERE, Wish { jump: true, ..Default::default() }, DT);
        go(&t, &mut w, Wish::default(), 5.0);
        w
    };
    let fell = lands(30.0, 0.0, Some(home));
    assert!(fell.feet().distance(home) < 0.5 && fell.counts.rescued == 1, "{fell:?}");
    // A jump from a little higher up, and somebody who came from nowhere.
    for stays in [lands(12.0, 0.0, Some(home)), lands(30.0, 0.0, None)] {
        assert!(stays.feet().y < -49.0 && stays.counts.rescued == 0, "{stays:?}");
        assert!(stays.home().expect("ground").y < -49.0, "{stays:?}");
    }
    // Down from a rock on the same ground.
    let same = lands(30.0, 0.0, Some(Vec3::new(35., -50., 0.)));
    assert!(same.feet().y < -49.0 && same.counts.rescued == 0, "{same:?}");
    let mut r = Rider::new(Vec3::new(30., -20., 0.), Vec3::ZERO, 0.0).with_home(Some(home));
    for _ in 0..480 {
        r.go(&t, &HERE, Wish::default(), None, DT);
    }
    assert!(r.feet().distance(home) < 1.0 && r.counts.rescued == 1, "{r:?}");
}

#[test]
fn a_wall_in_a_stream_stops_nobody() {
    let mut all = islands();
    all.extend(block(Vec3::new(34., 0., -20.), Vec3::new(35., 40., 20.)));
    let mut t = land(&all, false);
    t.put_winds(HERE[0].zone, Winds::read(WINDS).expect("winds"));
    let mut w = Walker::new(Vec3::new(20., 7., 0.), Vec3::ZERO);
    go(&t, &mut w, Wish::default(), 8.0);
    assert!(w.stands_on().is_some() && w.feet().x > 60.0, "{w:?}");
}

/// Up over what is in the way would be back, on a way that goes down.
#[test]
fn a_floor_in_a_stream_that_goes_down_stops_nobody() {
    let mut list = made::floor(0.0);
    for y in [20.0, 32.0] {
        list.extend(made::block(Vec3::new(-15., y, -15.), Vec3::new(15., y + 3.0, 15.)));
    }
    let mut t = made::land(&list, false);
    let down = "winds 1\nstream shaft 2 20 3 0 0 0 0 60 0 0 1 0\n";
    t.put_winds(HERE[0].zone, Winds::read(down).expect("a way down"));
    let mut w = on(Vec3::new(0.3, 50.0, 0.0));
    go(&t, &mut w, Wish::default(), 8.0);
    assert!(w.feet().y < 2.0 && w.stands_on().is_some(), "{w:?}");
}

#[test]
fn one_text_holds_the_winds_of_many_zones() {
    let all = Winds::read_all(&format!("zone one\n{WINDS}zone two-b\nwinds 1\ndeep here -5\n"));
    let all = all.expect("both");
    let names: Vec<_> = all.iter().map(|(n, w)| (n.as_str(), w.counts())).collect();
    assert_eq!(names, [("one", [1, 2, 1]), ("two-b", [0, 0, 0])]);
    assert_eq!(Winds::read_all(WINDS).map(|a| a.len()), Ok(1));
    assert!(Winds::read_all("").is_ok_and(|a| a.is_empty()));
    assert!(Winds::read_all("zone one\nnonsense").is_err());
}

#[test]
fn a_shaft_through_rock_is_dark_and_nothing_beside_it() {
    let mut touch = Touch::new();
    touch.put_winds(3, Winds::read("winds 1\ndark shaft 5 -20 0 -8 2\n").expect("one"));
    let near = [Near { zone: 3, at: Vec3::new(562.5, 0.0, 0.0) }];
    let dark = |x: f32, y: f32| touch.is_dark(&near, Vec3::new(562.5 + x, y, 0.0));
    assert!(dark(5.0, -10.0) && dark(6.5, -19.0));
    assert!(!dark(5.0, -7.0) && !dark(5.0, -21.0) && !dark(8.0, -10.0));
    assert!(Winds::read("winds 1\ndark shaft 5 -20 0\n").is_err());
}

#[test]
fn a_list_with_a_fault_says_so_and_unknown_words_are_left_out() {
    assert_eq!(Winds::read(WINDS).map(|w| w.counts()), Ok([1, 2, 1]));
    assert!(Winds::read("<!DOCTYPE html>").is_err());
    for odd in ["stream a 5 20 8 0 0 0 1 2 3 4 5", "lift a 0 0 0 x 2 3", "blast a 0 0 0 1 1 1 5 0", "deep a NaN"] {
        assert!(Winds::read(&format!("winds 1\n{odd}\n")).is_err(), "{odd}");
    }
}

/// A zone's file may say more than this page knows, and each of two pages reads what the other's zones wrote.
#[test]
fn a_word_of_a_later_version_spoils_nothing() {
    let text = "winds 1\nmount horse 1 0 0 0\nsomething-new hall 1 2 3 1.5 4 5 6 0.5 1\nlift up 0 0 0 9 2 8\n";
    let all = Winds::read(text).expect("the other lines");
    assert_eq!((all.mounts().len(), all.counts()), (1, [0, 1, 0]));
    assert!(Winds::read("winds 1\nmount horse 1 0\n").is_err());
}
