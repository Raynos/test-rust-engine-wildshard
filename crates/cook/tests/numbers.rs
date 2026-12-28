//! Pictures that hold numbers and not colours: a zone marks them as exact, and each number stays what it is.

use ::cook::renew::{Form, renew_from, same_from};
use ::cook::texture::sources_of;
use ::cook::wspack::{IDENTITY, Kind, Pack, PackBuilder};
use ::cook::{Options, cook};
use format::zone::{TILES, Unpacker, ZoneFile, packing, texture_form};

const SIDE: usize = 256;
/// One step of a road's height, as Brasscap has it: 512 m in 255 steps.
const METRES: f32 = 512.0 / 255.0;
/// Its shader paints a road only where the ground is within this of the stored height.
const CUT: f32 = 8.0;

/// How worn, height, place across: roads that cross each other at different heights, and nothing beside them.
fn roads() -> Vec<[u8; 4]> {
    let texel = |i: usize| {
        let (x, y) = ((i % SIDE) as f32, (i / SIDE) as f32);
        // Each of straight pieces with one height, as the zone paints them.
        let of = |along: f32, off: f32, n: f32| {
            let worn = (1.0 - off.abs() / 5.0).clamp(0.0, 1.0);
            let piece = (along / 32.0).floor();
            let high = 60.0 + 25.0 * n + (piece * 37.0 + n * 11.0) % 50.0;
            (worn, high, (off / 12.0 + 0.5).clamp(0.0, 1.0))
        };
        let all = [of(x, y - 60.0 - x * 0.2, 0.0), of(y, x - 90.0 + y * 0.3, 1.0), of(x, y - 190.0 + x * 0.4, 2.0), of(y, x - 200.0, 3.0)];
        let best = all.into_iter().max_by(|a, b| a.0.total_cmp(&b.0)).unwrap();
        if best.0 <= 0.0 { [0, 0, 0, 255] } else { [(best.0 * 255.0) as u8, best.1 as u8, (best.2 * 255.0) as u8, 255] }
    };
    (0..SIDE * SIDE).map(texel).collect()
}

fn pack<T>(add: impl Fn(&mut PackBuilder) -> T) -> Vec<u8> {
    let mut b = PackBuilder::new("numbers", [-50.0, 0.0, -50.0, 50.0, 10.0, 50.0]);
    let n = 40u32;
    let at = |v: u32| v as f32 * 2.0 - 40.0;
    let pos: Vec<_> = (0..(n + 1) * (n + 1)).map(|i| [at(i % (n + 1)), (i * 7 % 5) as f32 * 0.3, at(i / (n + 1))]).collect();
    let cells = (0..n * n).map(|i| i / n * (n + 1) + i % n);
    let tris: Vec<_> = cells.flat_map(|a| [[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]]).collect();
    let land = b.mesh("land", &pos, &tris, &vec![[0.3, 0.5, 0.2, 1.0]; pos.len()]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    add(&mut b);
    b.finish()
}
fn aligned(b: &[u8]) -> Vec<u128> {
    let mut copy = vec![0u128; b.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut copy)[..b.len()].copy_from_slice(b);
    copy
}
/// The finished zone file, and whether its own check is content.
fn made(pack: &[u8]) -> (Vec<u8>, Vec<u8>) {
    let shard = cook(pack, &Options::default()).expect("cooks").file;
    let sources = sources_of(pack).expect("tiles");
    let zone = renew_from(&shard, Some(&sources)).expect("new form").0;
    println!("{}", same_from(&shard, &zone, Form::default(), Some(&sources)).expect("good"));
    (shard, zone)
}

/// The finest mip of texture `n` as the page finds it: which tile, which texel, which form.
fn read(zone: &[u8], n: usize, channel: usize) -> Vec<u8> {
    let copy = aligned(zone);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&copy)[..zone.len()]).expect("reads");
    let things = z.things().expect("tables");
    let (t, mut u) = (&things.textures[n], Unpacker::default());
    let m = &things.texture_mips[t.first_mip as usize];
    let mut out = vec![0; SIDE * SIDE];
    for tile in 0..m.tiles_x as usize * m.tiles_y as usize {
        let raw = z.pack(TILES, m.first_tile as usize + tile, &mut u).expect("a tile");
        let texels: Vec<u8> = if t.form == texture_form::EXACT8 {
            raw.to_vec()
        } else {
            let mut texels = vec![0; 128 * 128];
            for (b, block) in raw.as_chunks::<16>().0.iter().enumerate() {
                astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                    texels[(b / 32 * 4 + y as usize) * 128 + b % 32 * 4 + x as usize] = c[channel];
                });
            }
            texels
        };
        let first = [tile % m.tiles_x as usize * 120, tile / m.tiles_x as usize * 120];
        for (y, x) in (first[1]..SIDE.min(first[1] + 120)).flat_map(|y| (first[0]..SIDE.min(first[0] + 120)).map(move |x| (y, x))) {
            out[y * SIDE + x] = texels[(y - first[1] + m.y as usize) * 128 + x - first[0] + m.x as usize];
        }
    }
    out
}

/// Metres that a road's height is off at most, and the share of the road that a shader leaves out for it.
fn off(roads: &[[u8; 4]], read: &[u8]) -> (f32, f32) {
    let on = roads.iter().zip(read).filter(|(r, _)| r[0] > 40);
    let off: Vec<f32> = on.map(|(r, v)| r[1].abs_diff(*v) as f32 * METRES).collect();
    let gone = off.iter().filter(|m| **m >= CUT).count() as f32 / off.len() as f32;
    (off.into_iter().fold(0.0, f32::max), gone)
}

#[test]
fn a_roads_height_stays_what_it_is() {
    let roads = roads();
    let heights: Vec<u8> = roads.iter().map(|r| r[1]).collect();
    let n = SIDE as u32;
    let (_, lossy) = made(&pack(|b| b.linear("roads", n, n, &roads)));
    let before = off(&roads, &read(&lossy, 0, 1));
    println!("As a picture: {:.1} m off at most, {:.1} % of the road 8 m or more", before.0, before.1 * 100.0);
    assert!(before.0 >= CUT, "this road needs no mark: {} m", before.0);

    let source = pack(|b| b.numbers("heights", n, n, &heights));
    let (_, exact) = made(&source);
    let after = off(&roads, &read(&exact, 0, 1));
    println!("As numbers: {:.1} m off at most", after.0);
    assert_eq!(after, (0.0, 0.0));
    assert!(read(&exact, 0, 1) == heights, "beside the road too");
    assert!(exact == made(&source).1, "not the same bytes twice");
    damage_is_refused(&exact);

    // Held against another source, or by one that isn't told that they are numbers, it doesn't pass.
    let mut other = heights.clone();
    other[SIDE * 100 + 100] ^= 1;
    let others = sources_of(&pack(|b| b.numbers("heights", n, n, &other))).unwrap();
    let shard = cook(&source, &Options::default()).unwrap().file;
    let refused = renew_from(&shard, Some(&others)).unwrap_err();
    assert!(refused.contains("holds numbers"), "{refused}");
    let refused = same_from(&shard, &exact, Form::default(), Some(&others)).unwrap_err();
    assert!(refused.contains("holds numbers"), "{refused}");
}

/// Every changed bit is noticed, and what gets past the checksum is no whole tile.
fn damage_is_refused(zone: &[u8]) {
    let copy = aligned(zone);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&copy)[..zone.len()]).expect("reads");
    let list = z.entries(TILES).expect("tiles");
    let (mut u, mut tried) = (Unpacker::default(), 0);
    for i in 0..list.len() {
        let (e, number) = (list.get(i).unwrap(), list.first + i as u32);
        assert_eq!(e.packing, packing::EXACT, "a reader from before has to refuse tile {i}");
        let good = &zone[e.offset as usize..][..e.len as usize];
        for at in 0..good.len() {
            let mut bad = good.to_vec();
            bad[at] ^= 1 << (at % 8);
            assert!(u.pack(number, &e, &bad).is_err(), "tile {i}: a changed bit in byte {at} went unnoticed");
            tried += 1;
        }
        assert!(u.pack(number + 1, &e, good).is_err(), "tile {i}: from another place");
        // With a checksum that fits: too short, too long, and no zstd at all.
        for raw in [vec![0; 16_383], vec![0; 16_385]] {
            let stored = zstd::bulk::compress(&raw, 3).unwrap();
            let e = format::zone::Entry { len: stored.len() as u32, check: format::zone::pack_check(number, &stored), ..e };
            assert!(u.pack(number, &e, &stored).is_err(), "{} texels", raw.len());
        }
        let e = format::zone::Entry { len: 9, check: format::zone::pack_check(number, &[7; 9]), ..e };
        assert!(u.pack(number, &e, &[7; 9]).is_err());
    }
    assert!(tried > 500, "{tried} tries");
}

/// What finds no room on the card is read from a coarser mip, and that isn't blurred but wrong.
#[test]
fn more_numbers_than_the_card_has_room_for_are_refused() {
    let picture = |b: &mut PackBuilder| b.numbers("heights", 2_400, 2_400, &[7; 2_400 * 2_400]);
    let of = |many: usize| cook(&pack(|b| (0..many).for_each(|_| _ = picture(b))), &Options::default());
    assert!(of(1).is_ok());
    let said = of(3).map(drop).unwrap_err();
    assert!(said.contains("1024 is the most"), "{said}");
}

#[test]
fn only_numbers_can_be_exact() {
    let refused = |add: &dyn Fn(&mut PackBuilder)| Pack::read(&pack(add)).map(drop).unwrap_err();
    let mut b = PackBuilder::new("one", [0.0; 6]);
    b.numbers("fine", 8, 8, &[3; 64]);
    let fine = b.finish();
    assert!(Pack::read(&fine).expect("numbers").json.textures[0].exact);
    // A pack that says nothing about it is what it was, to the byte.
    let plain = pack(|b| b.linear("plain", 8, 8, &[[1, 2, 3, 255]; 64]));
    assert!(!plain.windows(7).any(|w| w == b"\"exact\""));
    assert!(!Pack::read(&plain).expect("as before").json.textures[0].exact);
    let said = refused(&|b| {
        let i = b.numbers("two", 8, 8, &[3; 64]);
        b.json.textures[i].srgb = true;
    });
    assert!(said.contains("no sRGB"), "{said}");
    let said = refused(&|b| {
        let i = b.linear("colours", 8, 8, &[[1, 2, 3, 255]; 64]);
        b.json.textures[i].exact = true;
    });
    assert!(said.contains("texel 0, 0"), "{said}");
}

/// A picture that is always whole has one size, and its tiles come with the zone and not with what wears them.
#[test]
fn a_whole_picture_comes_and_goes_as_one() {
    let (w, h) = (360usize, 250usize);
    let values: Vec<u8> = (0..w * h).map(|i| (i * 31 + i / w * 7) as u8).collect();
    let (shard, zone) = made(&pack(|b| b.whole("lamps", w as u32, h as u32, &values)));
    let copy = aligned(&zone);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&copy)[..zone.len()]).expect("reads");
    let things = z.things().expect("tables");
    let t = things.textures[0];
    assert_eq!((t.form, t.mips), (texture_form::WHOLE8, 1));
    let m = things.texture_mips[t.first_mip as usize];
    assert_eq!([m.tiles_x, m.tiles_y, m.x, m.y], [3, 3, 4, 4]);
    let mut u = Unpacker::default();
    for tile in 0..9usize {
        let raw = z.pack(TILES, m.first_tile as usize + tile, &mut u).expect("a tile");
        let first = [tile % 3 * 120, tile / 3 * 120];
        for (y, x) in (first[1]..h.min(first[1] + 120)).flat_map(|y| (first[0]..first[0] + 120).map(move |x| (y, x))) {
            assert_eq!(raw[(y - first[1] + 4) * 128 + x - first[0] + 4], values[y * w + x], "{x}, {y}");
        }
    }
    let real = stream::real::RealZone::read(&shard).expect("groups");
    let lists = |g: u32| real.tex(g).iter().filter(|t| !t.is_near() && (t.block..t.block + t.count()).contains(&m.first_tile)).copied().collect::<Vec<_>>();
    let top = lists(real.info.top.group);
    assert_eq!(top.len(), 1);
    assert_eq!((top[0].count(), top[0].tiles & stream::meta::WHOLE != 0), (9, true));
    let others = (0..z.front.head.groups).filter(|&g| g != real.info.top.group);
    assert!(others.into_iter().all(|g| lists(g).is_empty()));

    let refused = |add: &dyn Fn(&mut PackBuilder) -> usize| Pack::read(&pack(add)).map(drop).unwrap_err();
    let said = refused(&|b| b.whole("narrow", 128, 8, &[3; 1024]));
    assert!(said.contains("a multiple of 120"), "{said}");
    let said = refused(&|b| {
        b.whole("one", 120, 8, &[3; 960]);
        b.whole("two", 120, 8, &[4; 960])
    });
    assert!(said.contains("one whole picture"), "{said}");
}
