//! A whole zone file: written, read back, and damaged in every way that a test can think of.

use format::coder::linked::Above;
use format::coder::write::Written;
use format::coder::{Loss, Tables};
use format::group::*;
use format::read::write_bundle;
use format::types::{Model, Space, group_flags, tag};
use format::zone::*;
use format::{BAKED, Error, Instance, InstanceRun, NEVER, NONE, Shard};

struct Rng(u64);
impl Rng {
    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % n
    }
}

fn plain(raw: Vec<u8>) -> Pack {
    Pack { packing: packing::PLAIN, stored: raw }
}

/// One triangle, and points that go nowhere.
fn group(step: u8, near: bool) -> Group {
    let list = [[0, 0, 0], [900, 5, 0], [0, 7, 800]];
    Group {
        kind: if near { Kind::Near } else { Kind::Base },
        clusters: vec![Cluster {
            points: 3,
            triangles: !near as u8,
            parts: if near { parts::COLOR } else { parts::LIT },
            source: NO_SOURCE,
            unit: step as i8 - 10,
            ..Default::default()
        }],
        points: list.map(|place| Point { place: if near { [0; 3] } else { place }, ..Default::default() }).to_vec(),
        corners: if near { vec![] } else { vec![0, 1, 2] },
        ..Default::default()
    }
}

/// Groups of steps 11 to 0, each under the one before, some with near parts, and one of placements.
fn zone(tiles: usize) -> ZoneParts {
    let mut groups = Vec::new();
    for step in (0..12u8).rev() {
        for k in 0..if step == 3 { 300 } else { 1 } {
            let near = step > 3;
            let mut line = Vec::new();
            group(step, false).write_line(&mut line).unwrap();
            let mut more = Vec::new();
            group(step, true).write_line(&mut more).unwrap();
            groups.push(GroupPacks {
                record: Record {
                    low: [k; 3],
                    high: [k + 1; 3],
                    error: if step == 11 { NEVER } else { 2f32.powi(step as i32) },
                    triangles: 1,
                    clusters: 1,
                    step,
                    kb: 1,
                    near_kb: near as u8,
                    ..Default::default()
                },
                parents: if step == 11 { vec![] } else { vec![11 - step as u16 - (step < 3) as u16 + if step < 3 { 1 } else { 0 }] },
                base: plain(line),
                near: near.then(|| plain(more)),
            });
        }
    }
    // Numbers of parents, now that there are 300 of step 3.
    let first: Vec<u16> = (0..12u8).map(|s| groups.iter().position(|g| g.record.step == s).unwrap() as u16).collect();
    for g in &mut groups {
        if g.record.step < 11 {
            g.parents = vec![first[g.record.step as usize + 1]];
        }
    }
    // Placements lead to the model they place, which comes later.
    let batch = format::batch::Batch {
        mover: -1,
        runs: vec![InstanceRun { model: 1, count: 2, ..Default::default() }],
        list: vec![Instance { pos: [1.0, 2.0, 3.0], ..Default::default() }; 2],
    };
    let mut line = Vec::new();
    batch.write_line(&mut line).unwrap();
    let last = groups.len() as u16;
    let at = first[4] as usize;
    groups[at] = GroupPacks {
        record: Record { flags: group_flags::BATCH, near_kb: 0, ..groups[at].record },
        parents: vec![first[5], last - 1],
        base: plain(line),
        near: None,
    };
    groups[last as usize - 1].record.model = 1;
    groups[last as usize - 1].parents.clear();
    // What hung under the group that placements took the place of hangs one higher.
    for g in &mut groups {
        if g.record.step == 3 {
            g.parents = vec![first[5]];
        }
    }
    let models = [Model { top: 0, root_count: 1, ..Default::default() }, Model { top: last as u32 - 1, first_root: 1, root_count: 1, ..Default::default() }];
    let tables = write_bundle(&[
        table(tag::SPAC, &[Space { sky_material: NONE, ..Default::default() }]),
        table(tag::MODL, &models),
        table(tag::REAC, &[Reach::default(); 2]),
        table(tag::EDGE, &[0u32, last as u32 - 1]),
        table(tag::WGSL, b"fn a() {}"),
    ]);
    ZoneParts {
        head: ZoneHead { models: 2, ..Default::default() },
        groups,
        tiles: (0..tiles).map(|i| plain(vec![i as u8; 100])).collect(),
        solids: vec![plain(vec![5; 9])],
        tables,
        fields: vec![1, 2, 3, 4],
        ..Default::default()
    }
}

fn zstd_off(raw: &[u8]) -> Vec<u8> {
    raw.to_vec()
}
/// A frame of zstd that holds the bytes as they are.
fn zstd_raw(raw: &[u8]) -> Vec<u8> {
    let mut out = vec![0x28, 0xb5, 0x2f, 0xfd, 0xa0];
    out.extend((raw.len() as u32).to_le_bytes());
    out.extend(&((raw.len() as u32) << 3 | 1).to_le_bytes()[..3]);
    out.extend(raw);
    out
}
fn aligned(b: &[u8]) -> Vec<u32> {
    let mut v = vec![0u32; b.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut v)[..b.len()].copy_from_slice(b);
    v
}

#[test]
fn a_file_comes_back_as_it_was() {
    let parts = zone(600);
    let file = parts.write(&zstd_off).unwrap();
    let room = aligned(&file);
    let bytes = &bytemuck::cast_slice::<u32, u8>(&room)[..file.len()];
    let z = ZoneFile::read(bytes).unwrap();
    assert_eq!(z.groups.records.len(), parts.groups.len());
    let mut u = Unpacker::default();
    let mut g = Group::default();
    for (i, p) in parts.groups.iter().enumerate() {
        assert_eq!(z.groups.parents(i as u32), p.parents);
        assert_eq!(z.group(i as u32, false, &mut u).unwrap(), p.base.stored);
        assert_eq!(z.group(i as u32, true, &mut u).ok(), p.near.as_ref().map(|n| &n.stored[..]));
        if p.record.flags & group_flags::BATCH == 0 {
            g.read_line(&p.base.stored).unwrap();
        }
    }
    for i in [0, 255, 256, 511, 512, 599] {
        assert_eq!(z.pack(TILES, i, &mut u).unwrap(), parts.tiles[i].stored);
    }
    assert!(z.pack(TILES, 600, &mut u).is_err());
    assert_eq!(z.things().unwrap().wgsl, "fn a() {}");
    assert_eq!(z.things().unwrap().fields, [1, 2, 3, 4]);

    // What a distant zone needs lies in one piece from the start, and the root in the first block.
    let front = z.front;
    assert!(front.head.root_len as usize <= FIRST_BLOCK);
    let end = |tag, step| front.find(tag, step).map(|p| p.offset.get() + p.stored as u64).unwrap();
    let tables = front.find(part::TABL, 0).unwrap().offset.get();
    assert!((COARSE_STEP..12).all(|s| end(part::DATA, s) <= tables && end(part::PACK, s) <= tables));
    assert!((0..COARSE_STEP).all(|s| end(part::DATA, s) > tables));
    assert_eq!(front.parts[0].tag, part::LOOK);
}

#[test]
fn copies_say_up_to_where_their_shader_hides_them() {
    let count = |parts: &ZoneParts| {
        let file = parts.write(&zstd_off).unwrap();
        let words = aligned(&file);
        format::batch::hiding(&ZoneFile::read(&bytemuck::cast_slice(&words)[..file.len()]).unwrap()).unwrap()
    };
    let mut parts = zone(2);
    assert_eq!(count(&parts), 0, "older files say nothing");
    let g = parts.groups.iter().position(|g| g.record.flags & group_flags::BATCH != 0).unwrap();
    let copies = 3;
    let mut batch = format::batch::Batch { mover: -1, list: vec![Default::default(); 5], runs: vec![Default::default(); 2] };
    (batch.runs[0].count, batch.runs[1].first, batch.runs[1].count, batch.runs[1].flags) = (2, 2, copies, (105.0 / format::batch::SHOWN) as u8);
    let mut line = Vec::new();
    batch.write_line(&mut line).unwrap();
    parts.groups[g].base = plain(line);
    assert_eq!((count(&parts), batch.runs[1].flags), (copies as usize, 52));
}

#[test]
fn a_pack_from_another_place_is_noticed() {
    let mut parts = zone(4);
    parts.tiles[1].stored = vec![9; 100];
    let mut file = parts.write(&zstd_off).unwrap();
    let room = aligned(&file);
    let front = Front::parse(bytemuck::cast_slice(&room)).unwrap();
    let at = front.find(part::DATA, TILES).unwrap().offset.get() as usize;
    // Two tiles change places: each is whole, but not where it should be.
    let (a, b) = file[at..at + 200].split_at_mut(100);
    a.swap_with_slice(b);
    let room = aligned(&file);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u32, u8>(&room)[..file.len()]).unwrap();
    let mut u = Unpacker::default();
    assert_eq!(z.pack(TILES, 0, &mut u), Err(Error::Hash("pack")));
    assert!(z.pack(TILES, 2, &mut u).is_ok());
}

#[test]
fn unknown_ways_of_packing_are_refused_by_name() {
    let mut parts = zone(2);
    parts.tiles[1].packing = packing::TABLES;
    let file = parts.write(&zstd_off).unwrap();
    let room = aligned(&file);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u32, u8>(&room)[..file.len()]).unwrap();
    let mut u = Unpacker::default();
    assert!(z.pack(TILES, 0, &mut u).is_ok());
    assert!(matches!(z.pack(TILES, 1, &mut u), Err(Error::Decode(_))));
}

#[test]
fn groups_with_tables_are_read_like_the_others() {
    let mut parts = zone(1);
    // A near part's clusters say no more than what is in them.
    let bare = |step: u8| {
        let mut g = group(step, true);
        g.clusters[0] = Cluster { points: 3, parts: parts::COLOR, ..Default::default() };
        g
    };
    assert!(Written::group(&group(5, true), Some(&group(5, false)), Loss::default()).is_err());
    for (i, g) in parts.groups.iter_mut().enumerate().filter(|g| g.1.record.flags & group_flags::BATCH == 0) {
        let (step, base) = (g.record.step, group(g.record.step, false));
        let pack = |g: &Group, base: Option<&Group>| Pack {
            packing: packing::TABLES,
            stored: Written::group(g, base, Loss::default()).unwrap().pack_group(Tables::ours()).unwrap(),
        };
        // Both ways in one file, and in one group.
        if i % 3 > 0 {
            g.base = pack(&base, None);
        }
        if i % 2 > 0 && g.near.is_some() {
            g.near = Some(pack(&bare(step), Some(&base)));
        }
    }
    let file = parts.write(&zstd_off).unwrap();
    let room = aligned(&file);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u32, u8>(&room)[..file.len()]).unwrap();
    let (mut u, mut base, mut near) = (Unpacker::default(), Group::default(), Group::default());
    for (i, g) in (0..).zip(&parts.groups).filter(|g| g.1.record.flags & group_flags::BATCH == 0) {
        z.read_group(i, None, &mut u, &mut base).unwrap();
        assert!(base == group(g.record.step, false));
        assert_eq!(z.read_group(i, Some(&base), &mut u, &mut near).is_ok(), g.near.is_some());
        let tables = g.near.as_ref().map(|n| n.packing == packing::TABLES);
        let of = |tables: bool| if tables { bare(g.record.step) } else { group(g.record.step, true) };
        assert!(tables.is_none_or(|t| near == of(t)));
        // The quicker way, in which the base leaves something for its near part.
        let r = z.groups.records[i as usize];
        let p = z.front.find(part::GRUP, r.step).unwrap();
        let list = z.entries(r.step).unwrap();
        let stored = |k: u32| (list.first + k, list.get(k as usize).unwrap());
        let bytes = |e: &Entry| &file[e.offset as usize..][..e.len as usize];
        let ((n, e), mut again) = (stored(i - p.first), Group::default());
        let ways = u.base(n, &e, bytes(&e), &[], &mut again).unwrap();
        assert!(again == base && ways.is_some() == (e.packing == packing::TABLES));
        assert!(u.base(n + 1, &e, bytes(&e), &[], &mut again).is_err());
        if g.near.is_some() {
            let (n, e) = stored(p.count + r.near as u32);
            for w in [ways.as_ref(), None] {
                u.near(n, &e, bytes(&e), (&base, w), &mut again).unwrap();
                assert!(again == near);
                assert!(u.near(n + 1, &e, bytes(&e), (&base, w), &mut again).is_err());
            }
        }
        // It has no line form.
        assert_eq!(z.group(i, false, &mut u).is_ok(), g.base.packing != packing::TABLES);
    }
}

/// `packing::LEARNT` and `packing::LINKED`, mixed with the older ways: whoever reads a group opens those that it was
/// written in view of, and a near part opens over a base of any packing.
#[test]
fn linked_groups_are_read_like_the_others() {
    let mut parts = zone(1);
    let bare = |step: u8| {
        let mut g = group(step, true);
        g.clusters[0] = Cluster { points: 3, parts: parts::COLOR, ..Default::default() };
        g
    };
    let mut led = vec![false; parts.groups.len()];
    parts.groups.iter().flat_map(|g| &g.parents).for_each(|p| led[*p as usize] = true);
    let steps: Vec<u8> = parts.groups.iter().map(|g| g.record.step).collect();
    let mut seen = [0; 7];
    for (i, g) in parts.groups.iter_mut().enumerate().filter(|g| g.1.record.flags & group_flags::BATCH == 0) {
        let (step, base) = (g.record.step, group(g.record.step, false));
        let up: Vec<(u16, Group)> = g.parents.iter().map(|p| (*p, group(steps[*p as usize], false))).collect();
        let above: Vec<Above> = up.iter().map(|(number, group)| Above { number: *number, group }).collect();
        let linked = !led[i] && !above.is_empty();
        let pack = |g: &Group, base: Option<&Group>, above: Option<&[Above]>| Pack {
            packing: if above.is_some() { packing::LINKED } else { packing::LEARNT },
            stored: Written::linked(g, base, above).unwrap().pack_linked(Tables::linked()).unwrap(),
        };
        if linked || i % 3 > 0 {
            g.base = pack(&base, None, linked.then_some(&above));
        }
        if i % 2 > 0 && g.near.is_some() {
            g.near = Some(pack(&bare(step), Some(&base), None));
        }
        seen[g.base.packing as usize] += 1;
    }
    assert!(seen[packing::LINKED as usize] > 0 && seen[packing::LEARNT as usize] > 0, "{seen:?}");
    let file = parts.write(&zstd_off).unwrap();
    let room = aligned(&file);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u32, u8>(&room)[..file.len()]).unwrap();
    let (mut u, mut base, mut near) = (Unpacker::default(), Group::default(), Group::default());
    for (i, g) in (0..).zip(&parts.groups).filter(|g| g.1.record.flags & group_flags::BATCH == 0) {
        z.read_group(i, None, &mut u, &mut base).unwrap();
        assert!(base == group(g.record.step, false), "group {i}");
        assert_eq!(z.read_group(i, Some(&base), &mut u, &mut near).is_ok(), g.near.is_some());
        let learnt = g.near.as_ref().map(|n| n.packing == packing::LEARNT);
        assert!(learnt.is_none_or(|l| near == if l { bare(g.record.step) } else { group(g.record.step, true) }), "group {i}");
        assert_eq!(z.group(i, false, &mut u).is_ok(), g.base.packing < packing::LEARNT);
    }
}

/// `packing::LEAVES`: the numbers go in, the points of all leaves come out, and nothing takes one kind of pack for another.
#[test]
fn leaves_are_read_like_the_others() {
    use format::leaves::{Corner, Leaf, Leaves, Next, Row};
    let corner = |along, across, side, to| Corner { along, across, side, to, uv: [along, across] };
    let some = |unit: i8, up: bool| Leaves {
        material: 0,
        unit,
        uv_unit: -14,
        slots: if up { vec![Slot { group: 0, bank: 0 }] } else { vec![] },
        triangles: vec![[0, 1, 2], [0, 3, 1]],
        corners: vec![corner(0, 0, 0, 0), corner(16_384, 0, 0, 1), corner(8_000, -3_000, -1, 2), corner(8_000, 3_000, 1, 3)],
        kinds: 1,
        rows: vec![Row { leaves: 2, source: NO_SOURCE, ball: [128, 128, 128, 90] }],
        leaves: vec![Leaf { at: [100, 700, 90], parts: [9; 16] }, Leaf { at: [300, 720, -80], parts: [7; 16] }].into_iter().map(|mut l| { l.parts[7] = 0; l.parts[15] = 3; l }).collect(),
        next: if up { vec![Next { aim: 0, ends: true }, Next { aim: 1, ends: true }] } else { vec![] },
        ..Default::default()
    };
    let mut parts = zone(1);
    let mut want = vec![None; parts.groups.len()];
    for (i, g) in parts.groups.iter_mut().enumerate().filter(|g| g.1.record.flags & group_flags::BATCH == 0) {
        if g.near.is_some() || i % 2 == 0 {
            continue;
        }
        let l = some(-10, !g.parents.is_empty());
        let mut out = Group::default();
        l.unfold(&mut out).unwrap();
        want[i] = Some(out);
        g.base = Pack { packing: packing::LEAVES, stored: zstd_raw(&l.write().unwrap()) };
        (g.record.triangles, g.record.clusters) = (4, 1);
    }
    assert!(want.iter().flatten().count() > 100);
    let file = parts.write(&zstd_off).unwrap();
    let room = aligned(&file);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u32, u8>(&room)[..file.len()]).unwrap();
    let (mut u, mut got) = (Unpacker::default(), Group::default());
    for (i, w) in (0..).zip(&want).filter_map(|(i, w)| Some((i, w.as_ref()?))) {
        z.read_group(i, None, &mut u, &mut got).unwrap();
        assert!(got == *w && got.points.len() == 8 && got.triangles() == 4, "group {i}");
        // It has no line form, so whoever asks for that hears that this isn't one.
        assert_eq!(z.group(i, false, &mut u).err(), Some(Error::Decode("a way of packing that this reader doesn't know")));
        assert!(z.read_group(i, Some(&got.clone()), &mut u, &mut got).is_err());
    }
}

#[test]
fn an_old_reader_and_a_new_one_refuse_each_other() {
    let file = zone(1).write(&zstd_off).unwrap();
    let room = aligned(&file);
    let bytes = bytemuck::cast_slice::<u32, u8>(&room);
    assert_eq!(format::Root::parse(bytes).err(), Some(Error::Version { major: ZONE_MAJOR, minor: ZONE_MINOR }));
    let mut old = room.clone();
    old[2] = format::MAJOR as u32;
    assert!(matches!(Front::parse(bytemuck::cast_slice(&old)), Err(Error::Version { .. })));
}

#[test]
fn every_changed_bit_is_noticed() {
    let mut rng = Rng(3);
    let file = zone(30).write(&zstd_off).unwrap();
    for _ in 0..600 {
        let mut bad = file.clone();
        let at = if rng.below(2) == 0 { rng.below(3000) } else { rng.below(file.len() as u64) } as usize;
        bad[at] ^= 1 << rng.below(8);
        let room = aligned(&bad);
        let mut u = Unpacker::default();
        let broken = match ZoneFile::read(&bytemuck::cast_slice::<u32, u8>(&room)[..bad.len()]) {
            Err(_) => true,
            Ok(z) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, TILES, SOLIDS]
                .iter()
                .any(|&s| (0..z.entries(s).unwrap().len()).any(|i| z.pack(s, i, &mut u).is_err())),
        };
        assert!(broken, "a changed bit in byte {at} went unnoticed");
    }
    for _ in 0..200 {
        let room = aligned(&file);
        let n = rng.below(file.len() as u64) as usize;
        assert!(ZoneFile::read(&bytemuck::cast_slice::<u32, u8>(&room)[..n]).is_err());
    }
}

/// With the checksums right again, so that the checks behind them have to do the work.
#[test]
fn crooked_numbers_are_refused_and_never_panic() {
    let mut rng = Rng(11);
    let mut refused = 0;
    for _ in 0..1500 {
        let mut p = zone(3);
        let i = rng.below(p.groups.len() as u64) as usize;
        let r = &mut p.groups[i].record;
        match rng.below(9) {
            0 => r.error = f32::from_bits(rng.below(1 << 32) as u32),
            1 => r.model = rng.below(4) as u16,
            2 => r.low = [rng.below(400) as u16; 3],
            3 => r.kb = 0,
            4 => r.near_kb ^= 1,
            5 => p.groups[i].parents = (0..rng.below(4)).map(|_| rng.below(400) as u16).collect(),
            6 => r.flags = rng.below(256) as u8,
            7 => p.head.models = rng.below(5) as u32,
            _ => {
                let at = rng.below(p.tables.len().min(200) as u64) as usize;
                p.tables[at] ^= 1 << rng.below(8);
            }
        }
        let file = p.write(&zstd_off).unwrap();
        let room = aligned(&file);
        refused += ZoneFile::read(&bytemuck::cast_slice::<u32, u8>(&room)[..file.len()]).is_err() as usize;
    }
    assert!(refused > 700, "only {refused} refused");
}

#[test]
fn a_pack_that_is_too_long_is_refused() {
    let mut p = zone(1);
    p.tiles[0].stored = vec![0; MAX_PACK + 1];
    assert!(p.write(&zstd_off).is_err());
    p.tiles[0].stored.pop();
    // Longer than 16 bits can say, and what lies behind it is still found.
    let next = p.tiles[0].clone();
    let next = Pack { stored: next.stored[..900].to_vec(), ..next };
    p.tiles.push(next.clone());
    let file = p.write(&zstd_off).expect("just short enough");
    let room = aligned(&file);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u32, u8>(&room)[..file.len()]).expect("reads");
    let mut u = Unpacker::default();
    assert_eq!(z.pack(TILES, 0, &mut u).expect("long pack"), p.tiles[0].stored);
    assert_eq!(z.entries(TILES).unwrap().get(1).unwrap().len as usize, next.stored.len());
    z.pack(TILES, 1, &mut u).expect("the one behind it");
}

#[test]
fn lanes_come_back() {
    let mut rng = Rng(8);
    for stride in [2usize, 4, 32, 36] {
        for n in [0, 1, 7, 300] {
            let raw: Vec<u8> = (0..n * stride).map(|_| rng.below(256) as u8).collect();
            let mut lanes = Vec::new();
            split_lanes(&raw, stride, &mut lanes);
            let mut back = vec![0; raw.len()];
            join_lanes(&lanes, stride, &mut back);
            assert_eq!(back, raw);
        }
    }
}

/// Groups of one triangle, the first `wide` at the top. Then one that is linked under all of those, and one under that.
fn chain(wide: u16) -> Vec<u8> {
    let small = |slots: Vec<Slot>| Group {
        clusters: vec![Cluster { points: 3, triangles: 1, parts: parts::LIT, material: BAKED, unit: -10, source: NO_SOURCE, cone: [0, 0, NO_CONE], ..Default::default() }],
        points: [[0; 3], [9, 0, 0], [0, 9, 0]].map(|place| format::group::Point { place, ..Default::default() }).to_vec(),
        corners: vec![0, 1, 2],
        slots,
        ..Default::default()
    };
    let record = |step, error| Record { high: [1; 3], error, triangles: 1, clusters: 1, step, kb: 1, ..Default::default() };
    let pack = |g: &Group, above: Option<&[Above]>| Pack {
        packing: if above.is_some() { packing::LINKED } else { packing::LEARNT },
        stored: Written::linked(g, None, above).unwrap().pack_linked(Tables::linked()).unwrap(),
    };
    let top = small(vec![]);
    let mut groups: Vec<GroupPacks> = (0..wide).map(|_| GroupPacks { record: record(11, NEVER), parents: vec![], base: pack(&top, None), near: None }).collect();
    let mut up = top;
    for (step, error, parents) in [(8, 8.0, (0..wide).collect::<Vec<_>>()), (5, 1.0, vec![wide])] {
        let g = small(vec![Slot { group: parents[0], bank: 0 }]);
        let base = pack(&g, Some(&[Above { number: parents[0], group: &up }]));
        groups.push(GroupPacks { record: record(step, error), parents, base, near: None });
        up = g;
    }
    let n = groups.len();
    let rows = vec![format::zone::today::Row { groups: 1, clusters: 1, points: 3, triangles: 1, ..Default::default() }; n];
    let tables = write_bundle(&[
        table(tag::SPAC, &[Space { sky_material: NONE, ..Default::default() }]),
        table(tag::MODL, &[Model { top: 0, root_count: 1, grid_log2: 10, ..Default::default() }]),
        table(tag::REAC, &[Reach::default(); 1]),
        table(tag::EDGE, &[0u32]),
        table(tag::WGSL, b"fn a() {}"),
    ]);
    let head = ZoneHead { models: 1, ..Default::default() };
    let pages = (n as u32, format::zone::today::write_part(&rows, &vec![[0.0; 4]; n], &[]));
    let bytes = |n: u8| Pack { packing: packing::PLAIN, stored: vec![n; 100] };
    let (tiles, solids) = (vec![bytes(1), bytes(2)], vec![bytes(3), bytes(4), bytes(5)]);
    ZoneParts { head, groups, tiles, solids, tables, more: write_bundle(&[]), pages, ..Default::default() }.write(&zstd_off).unwrap()
}

#[test]
fn what_a_linked_group_may_lead_into() {
    use format::zone::today::{PAGE_WORDS, Today};
    let made = |file: &[u8], order: &[u32]| -> Vec<bool> {
        let mut read = |at: u64, to: &mut [u8]| {
            to.copy_from_slice(&file[at as usize..][..to.len()]);
            Ok(())
        };
        let (_, mut z) = Today::open(&mut read, file.len() as u64).map_err(|e| e.to_string()).unwrap();
        let mut out = Box::new([0; PAGE_WORDS]);
        let page = |z: &Today, g: u32| z.pages().iter().position(|p| p.first_group == g).unwrap() as u32;
        order.iter().map(|g| z.page(page(&z, *g), &mut read, &mut out).map_err(|e| println!("group {g}: {e}")).is_ok()).collect()
    };
    // Under a plain one it is good. Under a linked one it never is, whatever was opened before.
    assert_eq!(made(&chain(1), &[0, 1, 2]), [true, true, false]);
    assert_eq!(made(&chain(1), &[2, 1, 0]), [false, true, true]);
    // More than a group can name: refused before they are all opened.
    assert_eq!(made(&chain(200), &[200, 0]), [false, true]);
}

#[test]
fn a_front_without_its_pages_opens_the_same_zone() {
    use format::zone::today::Today;
    let file = chain(3);
    let mut read = |at: u64, to: &mut [u8]| {
        to.copy_from_slice(&file[at as usize..][..to.len()]);
        Ok(())
    };
    let size = file.len() as u64;
    let (paged, mut whole) = Today::open(&mut read, size).map_err(|e| e.to_string()).unwrap();
    let (short, less) = Today::open_unpaged(&mut read, size).map_err(|e| e.to_string()).unwrap();
    // No longer, and in so small a zone no shorter either: the large part of a file begins at a multiple of 4096 bytes.
    assert!(short.len() <= paged.len() && whole.is_paged() && !less.is_paged());
    let (a, b): (&[u8], &[u8]) = (bytemuck::cast_slice(&paged), bytemuck::cast_slice(&short));
    // Neither passes for the other.
    assert!(Shard::parse_front(b).is_err() && Shard::parse_unpaged(a).is_err());
    let (a, b) = (Shard::parse_front(a).unwrap(), Shard::parse_unpaged(b).unwrap());
    assert!(!a.tables.pages.is_empty() && b.tables.pages.is_empty());
    let words = |s: &Shard| s.tables.groups.iter().flat_map(|g| bytemuck::bytes_of(g).to_vec()).collect::<Vec<_>>();
    assert!(words(&a) == words(&b) && a.tables.edges.iter().eq(b.tables.edges.iter()) && a.wgsl == b.wgsl);
    assert_eq!((less.page_count(), less.group_count()), (a.tables.pages.len() as u32, a.tables.groups.len() as u32));
    let table: Vec<_> = whole.pages().iter().copied().collect();
    whole.let_go();
    for (page, e) in (0..).zip(table) {
        let e = format::PageEntry { sphere: [0.0; 4], error: 0.0, segment: 0, ..e };
        for today in [&whole, &less] {
            assert_eq!(bytemuck::bytes_of(&today.entry(page).unwrap()), bytemuck::bytes_of(&e));
        }
    }
    assert!(less.entry(less.page_count()).is_none());
}

#[test]
fn a_tile_or_solid_page_that_there_isnt_is_none() {
    use format::zone::today::{Of, Today};
    let file = chain(1);
    let mut read = |at: u64, to: &mut [u8]| {
        to.copy_from_slice(&file[at as usize..][..to.len()]);
        Ok(())
    };
    let (_, z) = Today::open(&mut read, file.len() as u64).map_err(|e| e.to_string()).unwrap();
    let is = |piece: Option<u32>| piece.map(|p| z.piece(p).unwrap().of);
    for i in 0..3 {
        assert_eq!(is(z.tile_piece(i)), (i < 2).then_some(Of::Tile(i)));
        assert_eq!(is(z.solid_piece(i)), Some(Of::Solid(i)));
    }
    // Other pieces lie before them, so with the highest numbers a sum would go over the end.
    for i in [3, 4, u32::MAX - 1, u32::MAX] {
        assert_eq!((z.tile_piece(i), z.solid_piece(i)), (None, None), "{i}");
    }
}
