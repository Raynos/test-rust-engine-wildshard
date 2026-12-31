//! Pictures that are read by place: a group loads the tiles that its own points can read, and no others.

use ::cook::wspack::{IDENTITY, Kind, Material, PackBuilder, ShaderModule, SurfaceUse};
use ::cook::{Options, cook};
use format::{PAGE_SIZE, Page, Shard, group_flags, page_kind};
use std::collections::{BTreeSet, HashSet};
use stream::real::{RealZone, half_to_f32};

/// Tiles across the picture, and the texels and metres of one.
const TILES: usize = 16;
const TEXELS: usize = 120;
const METRES: f32 = 25.0;
const HALF: f32 = TILES as f32 * METRES / 2.0;
/// How far from a point its shader asks.
const REACH: f32 = 3.0;

/// Hills with posts on them, whose shader reads a map of the zone laid over them. The map keeps squares of 4 x 4 tiles
/// together, each in a row of its own, and those rows are shuffled. `reach` is what the zone says.
fn zone(reach: f32, by_place: bool) -> Vec<u8> {
    let mut b = PackBuilder::new("placed", [-HALF, -5.0, -HALF, HALF, 30.0, HALF]);
    let n = (TILES * TEXELS) as u32;
    let map: Vec<[u8; 4]> = (0..n * n).map(|i| [(i % 251) as u8, (i / n % 241) as u8, 7, 200]).collect();
    let map = b.linear("map", n, n, &map);
    if by_place {
        let square = |t: usize| {
            let [x, y] = texels_of(t).map(|v| v as f32);
            let [low_x, low_z] = [t % TILES, t / TILES].map(|v| v as f32 * METRES - HALF);
            [x, y, TEXELS as f32, TEXELS as f32, low_x, -5.0, low_z, low_x + METRES, 30.0, low_z + METRES]
        };
        b.placed(map, reach, Some([0, 0, 0, 255]), &(0..TILES * TILES).map(square).collect::<Vec<_>>());
    }
    b.json.shaders.push(ShaderModule {
        name: "reads".into(),
        wgsl: "fn surface_reads(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(ws_tex(m, 0u, p.pos.xz * 0.0025 + 0.5, vec2f(0.0), vec2f(0.0)).rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }".into(),
        hash: "reads".into(),
        nodes: 5,
        textures: 1,
        max_offset: 0.0,
        uses_extra: vec![],
        kinds: None,
        animated: false,
    });
    let base = b.json.materials[0].clone();
    let surface = Some(SurfaceUse { shader: 0, params: vec![], textures: vec![map] });
    b.json.materials.push(Material { name: "lit".into(), standard: None, surface, own_light: Some(true), ..base });
    let side = 160u32;
    let at = |v: u32| v as f32 * 2.0 * HALF / side as f32 - HALF;
    let high = |x: f32, z: f32| 4.0 + 3.0 * (x * 0.11).sin() * (z * 0.07).cos() + 0.6 * (x * 0.9 + z * 1.3).sin();
    let pos: Vec<_> = (0..(side + 1) * (side + 1)).map(|i| [at(i % (side + 1)), at(i / (side + 1))]).map(|[x, z]| [x, high(x, z), z]).collect();
    let cells = (0..side * side).map(|i| i / side * (side + 1) + i % side);
    let tris: Vec<_> = cells.flat_map(|a| [[a, a + side + 1, a + side + 2], [a, a + side + 2, a + 1]]).collect();
    let land = b.mesh("land", &pos, &tris, &[]);
    b.place(land, 1, Kind::Static, &[IDENTITY]);
    // A post is round and has many triangles, so that it becomes a model.
    let (around, up) = (24u32, 20u32);
    let ring = |i: u32| (i % around) as f32 / around as f32 * std::f32::consts::TAU;
    let post: Vec<_> = (0..around * (up + 1)).map(|i| [ring(i).cos() * 0.8, (i / around) as f32 * 0.4, ring(i).sin() * 0.8]).collect();
    let walls = (0..up * around).map(|i| [i, i / around * around + (i + 1) % around]);
    let walls: Vec<_> = walls.flat_map(|[a, c]| [[a, a + around, c], [c, a + around, c + around]]).collect();
    let post = b.mesh("post", &post, &walls, &[]);
    let spots: Vec<[f32; 12]> = (0..300u32).map(|i| [i * 7919 % 397, i * 104_729 % 389].map(|v| v as f32 - 195.0)).map(|[x, z]| {
        let mut to = IDENTITY;
        (to[3], to[7], to[11]) = (x, high(x, z), z);
        to
    }).collect();
    b.place(post, 1, Kind::Rock, &spots);
    cook(&b.finish(), &Options::default()).expect("cooks").file
}
/// Where the map keeps the texels of tile `t` of the zone.
fn texels_of(t: usize) -> [usize; 2] {
    let (x, z) = (t % TILES, t / TILES);
    let (square, of_it) = (z / 4 * 4 + x / 4, z % 4 * 4 + x % 4);
    [of_it * 7 % TILES * TEXELS, square * 5 % TILES * TEXELS]
}
/// Which tile of the picture a shader reads for this place.
fn read_at(x: f32, z: f32) -> usize {
    let cell = |v: f32| (((v + HALF) / METRES).floor().max(0.0) as usize).min(TILES - 1);
    let [x, y] = texels_of(cell(z) * TILES + cell(x));
    y / TEXELS * TILES + x / TEXELS
}

/// Points in the zone's own shapes and in all its copies, how many of them read a tile that no list has which loads with
/// them, and tiles in each list on average. A shader is taken to read up to `far` metres beside what it draws.
fn missed(file: &[u8], far: f32) -> (usize, usize, f32) {
    let s = Shard::parse(file).expect("shard");
    let real = RealZone::read(file).expect("lists");
    let map = s.texture_mips[s.textures[0].first_mip as usize];
    let first = map.first_tile;
    let tiles: Vec<BTreeSet<u32>> = (0..s.root.header.group_count).map(|g| {
        let rows = real.tex(g).iter().filter(|t| !t.is_near());
        rows.flat_map(|t| t.block..t.block + t.count()).filter(|t| (first..first + (TILES * TILES) as u32).contains(t)).map(|t| t - first).collect()
    }).collect();
    // A group's coarser ones are always loaded with it.
    let with = |g: usize| {
        let (mut seen, mut todo, mut all) = (HashSet::new(), vec![g as u32], BTreeSet::new());
        while let Some(g) = todo.pop() {
            if seen.insert(g) {
                all.extend(&tiles[g as usize]);
                todo.extend(&real.parents[g as usize]);
            }
        }
        all
    };
    let bytes = s.decode_all_pages().expect("pages");
    let pages: Vec<_> = bytes.as_chunks::<PAGE_SIZE>().0.iter().zip(s.tables.pages.iter()).collect();
    let mut spun = 1u32;
    let mut random = move || {
        spun = spun.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (spun >> 8) as f32 / (1 << 24) as f32
    };
    let groups: Vec<_> = s.tables.groups.iter().collect();
    let (mut points, mut lost) = (0, 0);
    let mut by = std::collections::BTreeMap::<(&str, u32), [usize; 2]>::new();
    let mut ask = |what: &'static str, g: u32, all: &BTreeSet<u32>, x: f32, z: f32| {
        let turn = random() * std::f32::consts::TAU;
        points += 1;
        let gone = usize::from(!all.contains(&(read_at(x + turn.cos() * far, z + turn.sin() * far) as u32)));
        lost += gone;
        let b = by.entry((what, g)).or_default();
        *b = [b[0] + 1, b[1] + gone];
    };
    for (page, e) in &pages {
        if e.kind == page_kind::GEOMETRY && groups[e.first_group as usize].model == 0 {
            let p = Page::parse(&page[..]).expect("page");
            // A baked look reads no picture.
            for c in p.clusters.iter().filter(|c| c.material != format::BAKED) {
                let all = with(c.group as usize);
                for q in &p.points[c.first_point as usize..][..c.point_count as usize] {
                    let at: [f32; 3] = std::array::from_fn(|k| c.origin[k] + q.pos()[k] as f32 * 2f32.powi(-i32::from(c.grid_log2)));
                    ask("land", c.group, &all, at[0], at[2]);
                }
            }
        }
        if e.kind == page_kind::INSTANCES {
            let all = with(e.first_group as usize);
            for i in Page::parse_instances(&page[..]).expect("copies").1 {
                assert!(half_to_f32(i.scale[0]) > 0.9);
                (0..8).for_each(|k| ask("copies", e.first_group, &all, i.pos[0] + (k as f32).cos() * 0.8, i.pos[2] + (k as f32).sin() * 0.8));
            }
        }
    }
    for ((what, g), [n, gone]) in by.iter().filter(|b| b.1[1] > 0).take(12) {
        println!("  {what} of group {g}: {gone} of {n}, error {}, itself {} tiles, with its coarser ones {}", groups[*g as usize].error, tiles[*g as usize].len(), with(*g as usize).len());
    }
    assert!(groups.iter().any(|g| g.flags & group_flags::BATCH != 0), "the posts are copies");
    let used: Vec<_> = tiles.iter().filter(|t| !t.is_empty()).collect();
    println!("{points} points, {lost} without their tile; {} lists, {:.1} tiles each", used.len(), used.iter().map(|t| t.len()).sum::<usize>() as f32 / used.len() as f32);
    (points, lost, used.iter().map(|t| t.len()).sum::<usize>() as f32 / used.len() as f32)
}

#[test]
fn every_point_has_the_tile_it_reads() {
    let file = zone(REACH, true);
    let (points, lost, each) = missed(&file, REACH * 0.99);
    assert!(points > 10_000 && lost == 0, "{lost} of {points} points read a tile that no list has");
    // Coarser groups hold what their finer ones share, a block counts whole, and it is still a small part of all.
    assert!(each < (TILES * TILES) as f32 / 3.0, "{each} tiles in a list, of {}", TILES * TILES);
    // They are listed 16 at a time and always the same 16: the pool knows a block by its first tile.
    let (s, real) = (Shard::parse(&file).expect("shard"), RealZone::read(&file).expect("lists"));
    let first = s.texture_mips[s.textures[0].first_mip as usize].first_tile;
    let map = first..first + (TILES * TILES) as u32;
    let rows = (0..s.root.header.group_count).flat_map(|g| real.tex(g)).filter(|t| !t.is_near() && map.contains(&t.block));
    assert!(rows.map(|t| ((t.block - first) % 16, t.count())).all(|r| r == (0, 16)), "a block that starts or ends elsewhere");
    // The check sees it when a shader reads further than the zone says: by more than a block, for those come whole.
    let short = missed(&file, REACH + 5.0 * METRES);
    assert!(short.1 > 0, "that far beside a shape its lists should lack some");
    let shard = Shard::parse(&file).unwrap();
    assert_eq!((shard.textures[0].mips, shard.placed.len(), shard.tile_boxes.len()), (1, 1, TILES * TILES));
    assert_eq!(shard.placed[0].missing, 127 << 21);
}

#[test]
fn it_stays_in_the_new_form_and_damage_is_refused() {
    let file = zone(REACH, true);
    let new = ::cook::renew::renew(&file).expect("new form").0;
    let mut copy = vec![0u128; new.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut copy)[..new.len()].copy_from_slice(&new);
    let z = format::zone::ZoneFile::read(&bytemuck::cast_slice(&copy)[..new.len()]).expect("reads");
    let (old, now) = (Shard::parse(&file).unwrap(), z.things().unwrap());
    assert!(old.placed == now.placed && old.tile_boxes == now.tile_boxes);

    let parts = || format::write::ShardParts::of(&old).unwrap();
    let refuses = |change: &dyn Fn(&mut format::write::ShardParts)| {
        let mut p = parts();
        change(&mut p);
        p.write().expect_err("it should be refused");
    };
    parts().write().expect("unchanged it is fine");
    refuses(&|p| p.placed[0].texture = 9);
    refuses(&|p| p.placed[0].reach = f32::NAN);
    refuses(&|p| p.placed[0].first_box = 1);
    refuses(&|p| p.placed[0].missing = u32::MAX);
    refuses(&|p| p.tile_boxes.truncate(TILES));
    refuses(&|p| p.placed.clear());
    refuses(&|p| p.placed.push(p.placed[0]));
}

#[test]
fn a_picture_that_says_nothing_stays_as_it_was() {
    let file = zone(REACH, false);
    let s = Shard::parse(&file).unwrap();
    assert!(s.placed.is_empty() && s.tile_boxes.is_empty() && s.textures[0].mips > 8);
    assert!(s.root.find(*b"PLAC", 0).is_none() && s.root.find(*b"TBOX", 0).is_none());
}
