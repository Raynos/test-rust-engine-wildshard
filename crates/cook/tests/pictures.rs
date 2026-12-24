//! Texture tiles with loss: small, good enough, and the same bytes each time.

use ::cook::renew::{Form, renew, renew_from, same, same_from};
use ::cook::picture::Texels;
use ::cook::texture::sources_of;
use format::zone::{TILES, Unpacker, ZoneFile, packing};
use ::cook::wspack::{IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook};

/// Land with a picture of soft colours and one with a cut-out: a disc, and noise where nothing shows.
fn pack(shade: u8) -> Vec<u8> {
    let mut b = PackBuilder::new("pictures", [-50.0, 0.0, -50.0, 50.0, 10.0, 50.0]);
    let n = 40u32;
    let at = |v: u32| v as f32 * 2.0 - 40.0;
    let pos: Vec<_> =
        (0..(n + 1) * (n + 1)).map(|i| [at(i % (n + 1)), (i * 7 % 5) as f32 * 0.3, at(i / (n + 1))]).collect();
    let cells = (0..n * n).map(|i| i / n * (n + 1) + i % n);
    let tris: Vec<_> = cells.flat_map(|a| [[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]).collect();
    let land = b.mesh("land", &pos, &tris, &vec![[0.3, 0.5, 0.2, 1.0]; pos.len()]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let side = 256i32;
    let mut seed = 7u32;
    let mut noise = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 24) as u8
    };
    let soft: Vec<[u8; 4]> = (0..side * side)
        .map(|i| {
            let (x, y) = ((i % side) as f32, (i / side) as f32);
            let v =
                (x * 0.11).sin() * 40.0 + (y * 0.07).cos() * 40.0 + 100.0 + (noise() / 32) as f32;
            [v as u8, (v * 0.8) as u8 + 20, (v * 0.5) as u8 + shade, 255]
        })
        .collect();
    b.texture("soft", side as u32, side as u32, &soft);
    // The disc is in the middle of the first 256; behind that comes transparent black, whole tiles of it.
    let wide = 600i32;
    let disc: Vec<[u8; 4]> = (0..wide * side)
        .map(|i| {
            let (x, y) = (i % wide - side / 2, i / wide - side / 2);
            if x * x + y * y < 90 * 90 {
                [90 + (x / 4) as u8 % 40, 140, 60, 255]
            } else if x < side / 2 && y < 60 {
                [noise(), noise(), noise(), 0]
            } else {
                [0; 4]
            }
        })
        .collect();
    b.texture("disc", wide as u32, side as u32, &disc);
    // Smoke: opacity goes slowly from nothing to all, and most of it is in between.
    let smoke: Vec<[u8; 4]> = (0..side * side)
        .map(|i| {
            let (x, y) = ((i % side) as f32, (i / side) as f32);
            let v = (x * 0.05).sin() * (y * 0.04).cos() * 180.0 + 120.0;
            [150 + (x / 8.0) as u8, 150, 160, v.clamp(0.0, 255.0) as u8]
        })
        .collect();
    b.texture("smoke", side as u32, side as u32, &smoke);
    // A rough relief: two channels that have nothing to do with each other, more than blocks can hold.
    let relief: Vec<[u8; 4]> = (0..side * side).map(|_| [40 + noise() / 2, 40 + noise() / 2, 255, 255]).collect();
    b.texture("relief", side as u32, side as u32, &relief);
    b.finish()
}

/// Texel by texel, without the cook's own measure: what is transparent stays so, what is solid stays solid. In
/// between, opacity is at most 24 of 255 off, or 8 more than before; the colour of what is solid 48, or 16 more.
fn looks(zone: &[u8], before: &[u8], sources: &[Texels]) {
    let (before, zone) = (texels(before, sources), texels(zone, sources));
    let (mut clear, mut half, mut rough) = (0, 0, 0);
    for (i, t) in sources.iter().enumerate() {
        clear += t.source.iter().zip(&t.used).all(|(p, used)| !used || p[3] == 0) as u32;
        let solid = t.used.iter().zip(&t.source).all(|(used, p)| !used || p[3] == 255) && t.used.contains(&true);
        let sum = |tile: &[[u8; 4]]| -> f64 {
            let used = (0..tile.len()).filter(|at| t.used[*at]);
            used.flat_map(|at| (0..3).map(move |k| (tile[at][k] as f64 - t.source[at][k] as f64).powi(2))).sum()
        };
        let db = |tile: &[[u8; 4]]| 10.0 * (65025.0 * 3.0 * t.used.iter().filter(|u| **u).count() as f64 / sum(tile)).log10();
        rough += (solid && db(&before[i]) < 27.9) as u32;
        // A tile in its old form is as the cook made it before.
        if zone[i] == before[i] {
            continue;
        }
        // What the cook's blocks can't hold changes only for the better.
        assert!(!solid || db(&zone[i]) > 27.9 && db(&before[i]) > 27.9 || db(&zone[i]) > db(&before[i]) + 0.4, "tile {i}: {:.1} dB, {:.1} before", db(&zone[i]), db(&before[i]));
        let used = || (0..t.used.len()).filter(|at| t.used[*at]);
        let off = |tile: &[[u8; 4]], at: usize| tile[at][3].abs_diff(t.source[at][3]);
        // Where blocks can't hold where something ends, a truer one does no worse than they did.
        let ends_before = used().filter(|at| matches!(t.source[*at][3], 0 | 255)).map(|at| off(&before[i], at)).max().unwrap_or(0).max(4);
        let most = used().map(|at| off(&before[i], at)).max().unwrap_or(0).saturating_add(8).max(24);
        let colour = |tile: &[[u8; 4]], at: usize| (0..3).map(|k| tile[at][k].abs_diff(t.source[at][k])).max().unwrap_or(0);
        let solid = used().filter(|at| t.source[*at][3] == 255);
        let far = solid.map(|at| colour(&before[i], at)).max().unwrap_or(0).saturating_add(16).max(48);
        for at in used() {
            let (now, from) = (zone[i][at], t.source[at]);
            let ends = matches!(from[3], 0 | 255);
            half += !ends as u32;
            assert!(off(&zone[i], at) <= if ends { ends_before } else { most }, "tile {i}, texel {at}: {now:?}, was {from:?}");
            if from[3] == 255 {
                assert!(colour(&zone[i], at) <= far, "tile {i}, texel {at}: {now:?}, was {from:?}, {far} allowed");
            }
        }
    }
    assert!(rough > 3, "{rough} tiles that blocks can't hold, too few to test");
    assert!(clear > 3, "{clear} tiles with nothing in them");
    assert!(half > 20_000, "{half} texels that are half transparent");
}

fn texels(zone: &[u8], sources: &[Texels]) -> Vec<Vec<[u8; 4]>> {
    let mut copy = vec![0u128; zone.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut copy)[..zone.len()].copy_from_slice(zone);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&copy)[..zone.len()]).expect("reads");
    let mut u = Unpacker::default();
    let open = |i: usize| {
        let tile = z.pack(TILES, i, &mut u).expect("a tile");
        let mut out = vec![[0; 4]; 128 * 128];
        for (b, block) in tile.as_chunks::<16>().0.iter().enumerate() {
            astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                out[(b / 32 * 4 + y as usize) * 128 + b % 32 * 4 + x as usize] = c;
            });
        }
        out
    };
    (0..sources.len()).map(open).collect()
}

/// One changed bit anywhere in a tile with loss, and the zone's reader says no.
fn damage_is_refused(zone: &[u8]) {
    let mut copy = vec![0u128; zone.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut copy)[..zone.len()].copy_from_slice(zone);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&copy)[..zone.len()]).expect("reads");
    let list = z.entries(TILES).expect("tiles");
    let (mut u, mut tried) = (Unpacker::default(), 0);
    for (i, e) in (0..list.len()).filter_map(|i| Some((i, list.get(i)?))).filter(|(_, e)| e.packing == packing::PICTURE) {
        let good = &zone[e.offset as usize..][..e.len as usize];
        let number = list.first + i as u32;
        assert_eq!(u.pack(number, &e, good).expect("a good tile").len(), 128 * 128);
        for at in (0..good.len()).step_by(7) {
            let mut bad = good.to_vec();
            bad[at] ^= 1 << (at % 8);
            assert!(u.pack(number, &e, &bad).is_err(), "tile {i}: a changed bit in byte {at} went unnoticed");
            tried += 1;
        }
        assert!(u.pack(number, &e, &good[..good.len() - 1]).is_err(), "tile {i}: cut");
        assert!(u.pack(number + 1, &e, good).is_err(), "tile {i}: from another place");
    }
    assert!(tried > 1000, "{tried} tries");
}

#[test]
fn small_pictures_are_as_good() {
    let source = pack(3);
    let shard = cook(&source, &Options::default()).expect("cooks").file;
    let sources = sources_of(&source).expect("tiles");
    let plain = renew(&shard).expect("new form").0;
    let small = renew_from(&shard, Some(&sources)).expect("new form").0;
    assert!(
        small.len() * 3 < plain.len() * 2,
        "{} bytes, {} before",
        small.len(),
        plain.len()
    );
    assert!(
        small == renew_from(&shard, Some(&sources)).expect("again").0,
        "not the same bytes twice"
    );
    println!(
        "{}",
        same_from(&shard, &small, Form::default(), Some(&sources)).expect("good enough")
    );
    looks(&small, &plain, &sources);
    damage_is_refused(&small);
    same(&shard, &plain).expect("the same");
    assert!(
        same(&shard, &small).is_err(),
        "nobody may call them the same"
    );
    assert!(
        same_from(
            &shard,
            &small,
            Form::default(),
            Some(&sources_of(&pack(150)).expect("tiles"))
        )
        .is_err(),
        "another picture"
    );
    assert!(renew_from(&shard, Some(&[])).is_err());
}
