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
