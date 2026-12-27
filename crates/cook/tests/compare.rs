//! Files that weren't cooked alike must not be compared quietly.

use ::cook::compare::{compare, rounded};
use ::cook::wspack::{IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook};

/// Rough land, so that there are coarser shapes with places of their own.
fn land() -> Vec<u8> {
    let mut b = PackBuilder::new("land", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let n = 120u32;
    let at = |v: u32| (v as f32 / n as f32 - 0.5) * 500.0;
    let height = |x: u32, z: u32| ((x * 7919 + z * 104_729 + x * z * 31) % 97) as f32 * 0.03 + (x as f32 * 0.21).sin() * 6.0;
    let pos: Vec<[f32; 3]> = (0..=n).flat_map(|z| (0..=n).map(move |x| (x, z))).map(|(x, z)| [at(x), height(x, z), at(z)]).collect();
    let tris: Vec<[u32; 3]> = (0..n * n)
        .flat_map(|k| {
            let a = k / n * (n + 1) + k % n;
            [[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]
        })
        .collect();
    let m = b.mesh("land", &pos, &tris, &[]);
    b.place(m, 0, Kind::Static, &[IDENTITY]);
    b.finish()
}

#[test]
fn files_cooked_with_other_switches_are_told_apart() {
    let pack = land();
    let [plain, round] = [false, true].map(|rounded| cook(&pack, &Options { rounded, ..Options::default() }).expect("cook"));
    assert!(plain.report.text.contains("switches of this cook: none"), "{}", plain.report.text);
    assert!(round.report.text.contains("switches of this cook: rounded"), "{}", round.report.text);
    assert_eq!([&plain, &round].map(|c| rounded(&c.file).expect("read")), [Some(false), Some(true)]);

    let by = ::cook::cooked_by(&round.file).expect("read");
    assert!(by.ends_with(", switches: rounded") || by.contains("unknown cook"), "{by}");

    let said = compare(&plain.file, &round.file, false).unwrap_err();
    assert!(said.starts_with("NOT COOKED WITH THE SAME SWITCHES. The old file: none. The new one: rounded."), "{said}");
    let said = compare(&plain.file, &round.file, true).expect("compared");
    assert!(said.starts_with("WARNING: NOT COOKED WITH THE SAME SWITCHES.") && said.contains("+0"), "{said}");
    let said = compare(&round.file, &round.file, false).expect("compared");
    assert!(!said.contains("WARNING"), "{said}");
    assert!(said.contains("bytes") && said.contains("+0.00%"), "{said}");
}

/// The land with a roof 20 m above it that is `wide` metres across, and `moved` off its middle.
fn roofed(wide: f32, moved: f32) -> Vec<u8> {
    let mut b = PackBuilder::new("land", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let n = 40u32;
    let pos: Vec<[f32; 3]> = (0..=n).flat_map(|z| (0..=n).map(move |x| [x as f32 * 12.5 - 250.0, (x * 7 % 5) as f32, z as f32 * 12.5 - 250.0])).collect();
    let tris: Vec<[u32; 3]> = (0..n * n).flat_map(|k| { let a = k / n * (n + 1) + k % n; [[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]] }).collect();
    let land = b.mesh("land", &pos, &tris, &[]);
    let w = wide / 2.0;
    let roof = b.mesh("roof", &[[-w, 20.0, -w], [w, 20.0, -w], [w, 20.0, w], [-w, 20.0, w]], &[[0, 2, 1], [0, 3, 2]], &[]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let mut at = IDENTITY;
    at[3] = moved;
    b.place(roof, 0, Kind::Static, &[at]);
    b.finish()
}

/// `light=` takes the shade from another pack. Without it nothing is different, and nothing is with the pack itself.
#[test]
fn shade_from_another_pack_only_when_asked() {
    let (small, big, off) = (roofed(60.0, 0.0), roofed(120.0, 0.0), roofed(60.0, 5.0));
    let made = |pack: &[u8], light: Option<&Vec<u8>>| cook(pack, &Options { light: light.map(|l| std::sync::Arc::new(l.clone())), ..Options::default() }).map(|c| c.file).map_err(|e| e.to_string());
    // The header alone, 256 bytes, says that the switch was on.
    let rest = |file: Vec<u8>| file[256..].to_vec();
    let plain = made(&small, None).expect("cook");
    assert!(rest(plain.clone()) == rest(made(&small, Some(&small)).expect("cook")), "its own light changed the file");
    assert!(rest(plain) != rest(made(&small, Some(&big)).expect("cook")), "a wider roof throws the same shade");
    assert!(made(&small, Some(&off)).unwrap_err().contains("other places"));
}
