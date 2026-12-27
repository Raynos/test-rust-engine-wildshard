//! The haze's colour towards the sun, from the pack into the finished file.

use ::cook::wspack::{IDENTITY, Kind, PackBuilder, Sun, SunFog, Veil};
use ::cook::{Options, cook};
use format::Shard;

fn zone(sun: Option<Sun>, warm: Option<SunFog>) -> Vec<u8> {
    veiled(sun, warm, None)
}

fn veiled(sun: Option<Sun>, warm: Option<SunFog>, veil: Option<Veil>) -> Vec<u8> {
    let mut b = PackBuilder::new("haze", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let n = 12u32;
    let (mut pos, mut tris) = (Vec::new(), Vec::new());
    for (x, z) in (0..=n).flat_map(|z| (0..=n).map(move |x| (x, z))) {
        let at = |v: u32| (v as f32 / n as f32 - 0.5) * 500.0;
        pos.push([at(x), ((x * 7 + z * 3) % 5) as f32 * 0.8, at(z)]);
        if x < n && z < n {
            let a = z * (n + 1) + x;
            tris.extend([[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]);
        }
    }
    let land = b.mesh("land", &pos, &tris, &vec![[0.3, 0.5, 0.2, 1.0]; pos.len()]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    b.json.spaces[0].sun = sun;
    b.json.spaces[0].fog.sun = warm;
    b.json.spaces[0].fog.veil = veil;
    b.finish()
}

fn sun() -> Option<Sun> {
    Some(Sun { dir: [0.0, 1.0, 0.0], color: [1.0; 3], offset: None })
}

#[test]
fn the_colour_towards_the_sun_gets_into_the_file() {
    let read = |pack: &[u8]| {
        let file = cook(pack, &Options::default()).unwrap().file;
        let shard = Shard::parse(&file).unwrap();
        bytemuck::bytes_of(&shard.spaces[0]).to_vec()
    };
    let warm = SunFog { color: [0.9, 0.5, 0.25], power: 8.0 };
    let (with, without) = (read(&zone(sun(), Some(warm))), read(&zone(sun(), None)));
    let numbers: Vec<f32> = with[180..196].chunks(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect();
    assert_eq!(numbers, [0.9, 0.5, 0.25, 8.0]);
    // Nothing else changes, and where nobody asks for it the file holds the zeros it always held.
    assert_eq!(without[180..], [0; 76]);
    assert_eq!(with[..180], without[..180]);
}

#[test]
fn a_veil_sits_in_the_same_place_with_a_minus() {
    let veil = |density| Some(Veil { color: [0.1, 0.4, 0.5], density });
    let file = cook(&veiled(None, None, veil(0.03)), &Options::default()).unwrap().file;
    assert_eq!(Shard::parse(&file).unwrap().spaces[0].sun_fog, [0.1, 0.4, 0.5, -0.03]);
    let both = veiled(sun(), Some(SunFog { color: [1.0; 3], power: 8.0 }), veil(0.03));
    for pack in [veiled(None, None, veil(0.0)), veiled(None, None, veil(-1.0)), both] {
        let why = cook(&pack, &Options::default()).err().unwrap().to_string();
        assert!(why.contains("fog.veil"), "{why}");
    }
}

#[test]
fn it_needs_a_power_and_a_sun() {
    let refused = |sun, power| {
        let warm = SunFog { color: [1.0; 3], power };
        cook(&zone(sun, Some(warm)), &Options::default()).err().unwrap()
    };
    for (sun, power) in [(sun(), 0.0), (sun(), f32::NAN), (None, 8.0)] {
        let why = refused(sun, power).to_string();
        assert!(why.contains("fog.sun") || why.contains("null"), "{why}");
    }
}
