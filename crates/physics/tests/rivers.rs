//! Rivers in the sea, in made-up water.

mod made;

use glam::Vec3;
use made::{HERE, floor, land};
use physics::{EYES, Touch, Walker, Water, Winds, Wish};

const DT: f32 = 1.0 / 60.0;

/// 24 m of water over a bed, and a river in it from x = -60 to 60, 12 m deep.
fn sea() -> Touch {
    let mut t = land(&floor(0.0), false);
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -45..=45 {
        text += &format!("row -45 {z} 0 24*91\n");
    }
    t.put_water(HERE[0].zone, Water::read(&text).expect("water"));
    let river = "winds 1\nstream river 4 11 11 0 0 0 -60 12 0 0 12 0 60 12 0\n";
    t.put_winds(HERE[0].zone, Winds::read(river).expect("a river"));
    t
}

#[test]
fn a_river_carries_a_swimmer_who_goes_on_swimming() {
    let t = sea();
    let mut w = Walker::new(Vec3::new(-50.0, 12.5 + EYES, 1.0), Vec3::ZERO);
    let mut far = 0f32;
    for i in 0..(12.0 / DT) as u32 {
        w.go(&t, &HERE, Wish::default(), DT);
        assert!(i < 2 || w.swims() == Some(true), "it falls at {}", w.feet());
        assert!((w.feet().y - 12.0).abs() < 2.0, "{}", w.feet());
        far = far.max(w.feet().x);
    }
    assert!(far > 55.0, "it got to {far}");
    assert!(!w.is_carried() && w.velocity().length() < 0.2, "{}", w.velocity());
    // A few strokes across lead out of it.
    let mut w = Walker::new(Vec3::new(-50.0, 12.5 + EYES, 0.0), Vec3::ZERO);
    let out = Wish { way: Vec3::Z, look: Vec3::Z, ..Default::default() };
    for _ in 0..(8.0 / DT) as u32 {
        w.go(&t, &HERE, out, DT);
    }
    assert!(!w.is_carried() && w.feet().z > 8.0, "{}", w.feet());
}

/// This sea ends in the open, and a dry world lies 100 m under it.
fn hangs(wind: &str) -> Touch {
    let mut t = land(&floor(-100.0), false);
    let mut text = String::from("water 1\ncell 2\nlater 1 2\n");
    for z in -45..=45 {
        text += &format!("row -45 {z} 0 24*91\n");
    }
    t.put_water(HERE[0].zone, Water::read(&text).expect("water"));
    if !wind.is_empty() {
        t.put_winds(HERE[0].zone, Winds::read(&format!("winds 1\n{wind}\n")).expect("a wind"));
    }
    t
}
/// Somebody who swam down through its end, just under it.
fn drops(t: &Touch) -> Walker {
    let mut w = Walker::new(Vec3::new(0.0, 6.0, 0.0), Vec3::ZERO);
    let down = Wish { up: -1.0, look: Vec3::X, ..Default::default() };
    while w.feet().y > -0.5 {
        w.go(t, &HERE, down, DT);
    }
    w
}

#[test]
fn who_drops_out_of_a_sea_and_touches_no_key_sinks_straight_down() {
    let t = hangs("");
    let mut w = drops(&t);
    // One always looks somewhere.
    let still = Wish { look: Vec3::X, ..Default::default() };
    let mut most = 0f32;
    let mut secs = 0f32;
    while w.stands_on().is_none() && secs < 30.0 {
        w.go(&t, &HERE, still, DT);
        (most, secs) = (most.max(-w.velocity().y), secs + DT);
        assert!(w.feet().with_y(0.0).length() < 0.1, "it drifts to {}", w.feet());
    }
    assert!((8.9..9.01).contains(&most), "{most} m/s down");
    assert!(secs < 13.0 && (w.feet().y + 100.0).abs() < 0.1, "{} after {secs} s", w.feet());
}

#[test]
fn who_drops_out_of_a_sea_and_steers_glides_as_ever() {
    let t = hangs("");
    let mut w = drops(&t);
    let on = Wish { way: Vec3::X, look: Vec3::X, ..Default::default() };
    for _ in 0..(5.0 / DT) as u32 {
        w.go(&t, &HERE, on, DT);
    }
    let v = w.velocity();
    assert!(w.glides() && (v.x - 10.0).abs() < 0.2 && (v.y + 2.0).abs() < 0.1, "{v}");
    assert!(w.feet().x > 35.0, "{}", w.feet());
}

/// What it does once a wind that carried it through the end of the sea has let go of it in the open air.
fn after_the_wind(way: Vec3) -> (Vec3, Vec3, f32, f32) {
    let t = hangs("stream lift 2 20 20 0 0 0 0 12 0 0 -10 0 0 -40 0");
    let mut w = Walker::new(Vec3::new(0.0, 12.0 + EYES, 0.0), Vec3::ZERO);
    let (mut from, mut secs, mut most) = (None, 0f32, 0f32);
    for _ in 0..(30.0 / DT) as u32 {
        let way = if from.is_some() { way } else { Vec3::ZERO };
        w.go(&t, &HERE, Wish { way, look: Vec3::X, ..Default::default() }, DT);
        if w.stands_on().is_some() || w.feet().x > 60.0 {
            break;
        }
        if w.feet().y > -20.0 || w.is_carried() {
            assert!(from.is_none() && !w.glides(), "at {}", w.feet());
            continue;
        }
        from.get_or_insert(w.feet());
        secs += DT;
        assert!(w.glides(), "it falls at {}", w.feet());
        if secs > 1.0 {
            most = most.max(-w.velocity().y);
        }
    }
    let from = from.expect("carried through, and let go");
    assert!(from.y < -35.0, "{from} to {}", w.feet());
    (from, w.feet(), secs, most)
}

#[test]
fn whom_a_wind_lets_go_below_a_sea_never_falls_at_full_speed() {
    // Without a key straight down, and not away from where the wind brought it.
    let (from, to, secs, most) = after_the_wind(Vec3::ZERO);
    assert!(most < 9.1 && secs < 9.0, "{most} m/s, {secs} s");
    assert!((to - from).with_y(0.0).length() < 0.5 && to.y < -99.9, "{from} to {to}");
    // With one it glides.
    let (from, to, _, most) = after_the_wind(Vec3::X);
    assert!(most < 3.0 && to.x - from.x > 59.0, "{most} m/s, {from} to {to}");
}

/// Off a cliff, 90 m over the ground and far from any water: where they are after 2, 5 and 9 s.
fn off_a_cliff(wish: Wish) -> [Vec3; 3] {
    let t = land(&floor(-90.0), false);
    let mut w = Walker::new(Vec3::new(0.0, EYES, 0.0), Vec3::new(3.0, 0.0, 0.0));
    let mut jumps = wish.holds;
    [2.0, 3.0, 4.0].map(|secs| {
        for i in 0..(secs / DT) as u32 {
            // The second press in the air opens it.
            w.go(&t, &HERE, Wish { jump: jumps && i % 20 == 0, ..wish }, DT);
        }
        jumps = false;
        w.feet()
    })
}

#[test]
fn everywhere_else_one_falls_and_glides_as_before() {
    let look = Vec3::new(0.0, -0.3, 1.0);
    for (wish, was) in [
        (Wish { look, ..Default::default() }, WAS[0]),
        (Wish { look, way: Vec3::X, ..Default::default() }, WAS[1]),
        (Wish { look, holds: true, ..Default::default() }, WAS[2]),
        (Wish { look, holds: true, way: Vec3::X, ..Default::default() }, WAS[3]),
        (Wish { look: Vec3::new(0.0, -1.0, 0.3), holds: true, ..Default::default() }, WAS[4]),
    ] {
        let now = off_a_cliff(wish);
        for (now, was) in now.iter().zip(was) {
            assert!(now.distance(Vec3::from_array(was)) < 0.002, "{now} and not {was:?}");
        }
    }
}
/// Without a key and with one, falling and gliding, and looking at the ground: taken from release 51's walker.
const WAS: [[[f32; 3]; 3]; 5] = [
    [[1.034, -43.451, 0.0], [1.037, -89.998, 0.0], [1.037, -89.998, 0.0]],
    [[9.227, -43.451, 0.0], [24.142, -89.998, 0.0], [44.059, -89.998, 0.0]],
    [[2.429, -1.614, 10.38], [2.429, -7.581, 39.812], [2.429, -15.547, 79.642]],
    [[14.346, -1.614, 0.0], [43.921, -7.581, 0.0], [83.752, -15.547, 0.0]],
    [[3.29, -7.364, 16.355], [3.29, -25.264, 63.416], [3.29, -49.164, 127.144]],
];
