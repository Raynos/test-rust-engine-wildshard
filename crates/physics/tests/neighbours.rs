//! What is known of a kind of zone comes when somebody is near it and goes when they are far. Whoever stands on a lift or
//! a raft, swims, or is carried by the wind in another zone meanwhile mustn't notice, not by a hair.

mod made;

use format::{ClipKey, Mover};
use glam::Vec3;
use made::{HERE, block, floor, land};
use physics::{Carries, EYES, Loose, Touch, Walker, Water, Winds, Wish};

const DT: f32 = 1.0 / 60.0;
const OWN: u32 = HERE[0].zone;
/// Two others: numbers below and above their own.
const OTHERS: [u32; 2] = [1, 8];

fn key(time: f32, at: Vec3) -> ClipKey {
    ClipKey {
        time,
        pos: at.to_array(),
        rot: [0.0, 0.0, 0.0, 1.0],
    }
}

/// A deck 4 m wide that goes there and back in 20 s.
fn deck(from: Vec3, to: Vec3) -> Carries {
    let shape = block(Vec3::new(-2., -0.3, -2.), Vec3::new(2., 0., 2.));
    let points: Vec<String> = shape
        .iter()
        .flatten()
        .map(|p| format!("{} {} {}", p.x * 100.0, p.y * 100.0, p.z * 100.0))
        .collect();
    let faces: Vec<String> = (0..points.len()).map(|i| i.to_string()).collect();
    let text = format!(
        "carries 1\nmover deck 20 {} {} {}\npoints {}\nfaces metal 1 {}\n",
        from.x,
        from.y,
        from.z,
        points.join(" "),
        faces.join(" ")
    );
    let keys = [
        key(0.0, from),
        key(0.1, from),
        key(0.5, to),
        key(0.6, to),
        key(1.0, from),
    ];
    let mover = Mover {
        parent: -1,
        period: 20.0,
        key_count: keys.len() as u32,
        ..Default::default()
    };
    let mut all = Carries::read(&text).expect("a list");
    assert!(all.tie(&[mover], &keys).is_empty());
    all
}
fn winds() -> Winds {
    Winds::read("winds 1\nlift column 0 0 0 20 2 12\n").expect("winds")
}
fn water() -> Water {
    let rows = (-15..=15).map(|z| format!("row -15 {z} -12.5 3*31\n"));
    Water::read(&format!("water 1\ncell 2\n{}", rows.collect::<String>())).expect("water")
}
fn loose() -> Loose {
    Loose::read("loose 1\nbox crate 0.4 0.4 0.4 0 0.4 0 40\nat 3 0 0 0 0 0 1 1\n").expect("a list")
}

/// All that a zone can have, with its deck, its wind, its water and its crate where they stand.
fn come(t: &mut Touch, zone: u32) {
    t.put_carries(zone, deck(Vec3::ZERO, Vec3::Y * 9.0));
    t.put_winds(zone, winds());
    t.put_water(zone, water());
    t.put_loose(zone, loose());
}

/// Where they are in each step of 12 seconds, to the last bit, and how fast. `each` is called before each step.
fn way(own: impl Fn(&mut Touch), wish: Wish, mut each: impl FnMut(&mut Touch, u32)) -> Vec<[u32; 6]> {
    let mut t = land(&floor(0.0), false);
    own(&mut t);
    let mut w = Walker::new(Vec3::new(0.5, 0.1 + EYES, 0.25), Vec3::ZERO);
    (0..720)
        .map(|n| {
            each(&mut t, n);
            t.set_time(f64::from(n + 1) * f64::from(DT));
            w.go(&t, &HERE, wish, DT);
            let [a, b, c] = w.feet().to_array();
            let [d, e, f] = w.velocity().to_array();
            [a, b, c, d, e, f].map(f32::to_bits)
        })
        .collect()
}

#[test]
fn nobody_notices_when_what_is_known_of_other_zones_comes_and_goes() {
    let still = Wish::default();
    let swims = Wish {
        way: Vec3::new(0.3, 0.0, 0.1),
        look: Vec3::X,
        ..Default::default()
    };
    type Own = fn(&mut Touch);
    let all: [(&str, Own, Wish, u32); 5] = [
        ("a lift", |t| t.put_carries(OWN, deck(Vec3::ZERO, Vec3::Y * 9.0)), still, 300),
        ("a raft", |t| t.put_carries(OWN, deck(Vec3::ZERO, Vec3::X * 30.0)), still, 300),
        ("a swimmer", |t| t.put_water(OWN, water()), swims, 300),
        ("the wind", |t| t.put_winds(OWN, winds()), still, 60),
        ("all of it", |t| come(t, OWN), still, 60),
    ];
    for (name, own, wish, breaks) in all {
        let alone = way(own, wish, |_, _| {});
        // Something really happens there: without it their way is another one.
        let without = way(|_| {}, wish, |_, _| {});
        assert!(alone != without, "{name}: nothing of it is felt");
        // Every few steps something of the others comes or goes, one after the other and both at once.
        let beside = way(own, wish, |t, n| {
            for (i, zone) in OTHERS.into_iter().enumerate() {
                match (n + 7 * i as u32) % 29 {
                    0 => come(t, zone),
                    13 => t.lose(zone),
                    _ => {}
                }
            }
        });
        let first = alone.iter().zip(&beside).position(|(a, b)| a != b);
        assert_eq!(first, None, "{name}: they notice it in this step");
        // And this test would see it: what they stand on, swim in or fly with goes under them, and is there again half
        // a second later.
        let broken = way(own, wish, |t, n| match n {
            _ if n == breaks => t.lose(OWN),
            _ if n == breaks + 30 => own(t),
            _ => {}
        });
        let first = alone.iter().zip(&broken).position(|(a, b)| a != b);
        assert!(first.is_some_and(|n| (breaks..breaks + 30).contains(&(n as u32))), "{name}: {first:?}");
    }
}

#[test]
fn a_zone_is_of_use_while_its_ground_is_here() {
    let mut t = land(&floor(0.0), false);
    for zone in OTHERS {
        come(&mut t, zone);
        assert!(!t.is_of_use(zone));
    }
    assert!(t.is_of_use(OWN));
}
