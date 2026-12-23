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

    let said = compare(&plain.file, &round.file).expect("compared");
    assert!(said.starts_with("WARNING: NOT COOKED WITH THE SAME SWITCHES. The old file: without `rounded`. The new one: with `rounded`."), "{said}");
    let said = compare(&round.file, &round.file).expect("compared");
    assert!(!said.contains("WARNING"), "{said}");
    assert!(said.contains("bytes") && said.contains("+0.00%"), "{said}");
}
