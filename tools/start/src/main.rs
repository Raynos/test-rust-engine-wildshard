//! What a start in a zone brings over the line, with the real streamer and the real files, without a card.
//!   start <folder> [--only zone] [--screen mac|phone|WxH] [--mbit 50] [--parts zone] [--piece 64] [--fly] [--trace] [--only-to-fly]
//!   start <folder> --dump <folder>      every pack of every zone, and how wrong the picture is without it at each start:
//!                                       needs.py works out from that what another rule for the first picture costs
//! The folder holds the zone files, their tables, world.json and world.wsworld, as the page gets them. `--parts` also
//! tells what the shapes are that a zone brings before one can fly. It's worked out, not measured: README.md.
#[path = "../../../crates/client/src/front.rs"]
#[allow(dead_code)]
mod front;
#[path = "../../../crates/client/src/openings.rs"]
#[allow(dead_code)]
mod openings;
#[path = "../../../crates/client/src/order.rs"]
#[allow(dead_code)]
mod order;
#[path = "../../../crates/client/src/pieces.rs"]
#[allow(dead_code)]
mod pieces;
#[path = "../../../crates/client/src/tally.rs"]
#[allow(dead_code)]
mod tally;
mod zone {
    pub trait Body {
        fn size(&self) -> u64;
        fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String>;
    }
}
use format::solid::Solid;
use format::zone::today::Of;
use format::{NONE, PAGE_SIZE};
use std::cell::RefCell;
use std::rc::Rc;
use stream::pos::WorldPos;
use stream::real::RealZone;
use stream::sim::{flight::Rig, host::Net, model::World};
use stream::{Config, Costs, nearest::Stands};
use zone::Body as _;

impl zone::Body for Vec<u8> {
    fn size(&self) -> u64 {
        self.len() as u64
    }
    fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
        out.copy_from_slice(self.get(at as usize..).and_then(|b| b.get(..out.len())).ok_or("too short")?);
        Ok(())
    }
}

/// Bytes by sort: opening, shapes, tiles, solids.
type Sums = [f64; 4];
struct Kind {
    name: String,
    start: front::Start,
    pieces: pieces::Pieces,
    /// By piece of the line: 1 shapes, 2 tiles, 3 solids; and whether it comes with the opening.
    sort: Vec<u8>,
    coarse: Vec<bool>,
    came: Vec<bool>,
    front: f64,
    plants: f64,
    tables: f64,
    sums: Sums,
    /// What the streamer asked for, by its own words: near pages or not, group and which of them.
    asked: std::collections::BTreeSet<(bool, u32)>,
    /// The tiles it asked for: the first of them, and how many.
    tiles: Vec<(u32, u32)>,
    solids: Vec<([f32; 3], [f32; 3], usize)>,
    /// The pieces for each group, for each of its near pages, for each tile and for each page of solids.
    of_group: Vec<Vec<usize>>,
    of_near: Vec<Vec<Vec<usize>>>,
    of_tile: Vec<usize>,
    of_solid: Vec<Vec<usize>>,
}

impl Kind {
    fn read(folder: &str, name: &str, most: u32) -> Result<(Kind, RealZone, (Costs, Stands)), String> {
        let bytes = std::fs::read(format!("{folder}/{name}.wshard")).map_err(|e| format!("{name}: {e}"))?;
        let way = front::way(&bytes[..bytes.len().min(16 << 20)]).map_err(|e| format!("{e:?}"))?.ok_or("no zone file")?;
        let (end, hole) = (way.end as f64, way.hole.len() as f64);
        let plants = way.plants.map_or(0.0, |p| way.end as f64 - p as f64);
        let body = bytes;
        let mut start = front::Start::read(&body)?;
        let mut today = start.today.take().ok_or("an old file")?;
        let (real, costs, stands, solids, sort, coarse);
        {
            let shard = start.shard()?;
            let (mut r, mut c) = (stream::real::Making::new(&shard), stream::costs::Making::new(&shard));
            let mut room: Vec<u32> = Vec::new();
            for s in shard.tables.segments.iter() {
                let mut s = *s;
                s.raw = s.page_count as u32 * PAGE_SIZE as u32;
                room.resize(s.raw as usize / 4, 0);
                for (page, to) in (s.first_page..).zip(room.as_chunks_mut::<{ PAGE_SIZE / 4 }>().0) {
                    today.page(page, &mut |at, out| body.read(at, out), to).map_err(|e| format!("page {page}: {e}"))?;
                }
                r.add(&shard, &s, bytemuck::cast_slice(&room))?;
                c.add(&shard, &s, bytemuck::cast_slice(&room))?;
            }
            real = r.end(&shard)?;
            costs = c.end();
            stands = Stands::of(&shard, &costs);
            let s = Solid::parse(shard.solid, u64::MAX >> 1).ok();
            solids = s.map_or(Vec::new(), |s| s.pages.iter().enumerate().map(|(i, p)| (p.min, p.max, i)).collect::<Vec<_>>());
        }
        start.today = Some(today);
        let pieces = pieces::Pieces::cut(&start, most)?;
        {
            let shard = start.shard()?;
            let today = start.today.as_ref().unwrap();
            let of = |p: &order::Piece| {
                let i = today.pieces().partition_point(|q| q.entry.offset < p.at);
                today.pieces()[i].of
            };
            sort = pieces.list.iter().map(|p| match of(p) { Of::Tile(_) => 2, Of::Solid(_) => 3, _ => 1 }).collect::<Vec<u8>>();
            coarse = pieces.list.iter().map(|p| matches!(of(p), Of::Group(g) if shard.tables.groups.get(g).is_some_and(|g| g.tier >= front::COARSE))).collect::<Vec<bool>>();
        }
        // The host sends them packed.
        let packed = std::process::Command::new("gzip").args(["-6", "-c", &format!("{folder}/{name}.tables")]).output().map_err(|e| e.to_string())?;
        let tables = packed.stdout.len() as f64;
        let (of_group, of_near, of_tile, of_solid);
        {
            let shard = start.shard()?;
            let today = start.today.as_deref();
            let needs = |ask: &pieces::Ask| pieces.needs(&shard, today, ask);
            let t = &shard.tables;
            of_group = (0..t.groups.len() as u32).map(|g| needs(&pieces::Ask::Group(g))).collect::<Result<Vec<_>, _>>()?;
            of_near = (0..t.groups.len() as u32).map(|g| (0..t.groups.get(g).map_or(0, |g| g.page_count.min(32) as u32)).map(|i| needs(&pieces::Ask::Near(g, 1 << i)).unwrap_or_default()).collect()).collect();
            of_tile = (0..).map_while(|i| today.unwrap().tile_piece(i)).map(|p| pieces.at(today.unwrap().pieces()[p as usize].entry.offset, 1).unwrap().0).collect();
            of_solid = (0..solids.len() as u32).map(|p| needs(&pieces::Ask::Solid(p + 1))).collect::<Result<Vec<_>, _>>()?;
        }
        let n = pieces.list.len();
        let k = Kind { name: name.into(), start, pieces, sort, coarse, came: vec![false; n], front: end - hole - plants, plants, tables, sums: [0.0; 4], asked: Default::default(), tiles: Vec::new(), solids, of_group, of_near, of_tile, of_solid };
        Ok((k, real, (costs, stands)))
    }
    fn anew(&mut self) {
        self.came.fill(false);
        self.sums = [0.0; 4];
        self.asked.clear();
        self.tiles.clear();
    }
    fn bring(&mut self, piece: usize) -> f64 {
        if std::mem::replace(&mut self.came[piece], true) {
            return 0.0;
        }
        let len = self.pieces.list[piece].len as f64;
        self.sums[self.sort[piece] as usize] += len;
        len
    }
    fn open(&mut self, bare: bool) -> f64 {
        let mut sum = self.front + self.tables + if bare { 0.0 } else { self.plants };
        for i in 0..self.came.len() {
            if self.coarse[i] && !std::mem::replace(&mut self.came[i], true) {
                sum += self.pieces.list[i].len as f64;
            }
        }
        self.sums[0] += sum;
        sum
    }
}

/// As in web/menu.js.
const SPOTS: [(&str, [f32; 5]); 10] = [
    ("village", [-74.0, 2.433, 88.0, -0.785, 0.0]),
    ("brasscap", [-21.0, 3.4, -196.0, 3.088, 0.011]),
    ("cratefall", [-10.0, 3.0, 1.5, 1.541, 0.08]),
    ("driftwood", [-62.0, 4.5, 122.0, 0.49, -0.015]),
    ("nalati", [30.0, 24.0, 120.0, 0.359, -0.039]),
    ("mossgate", [-14.0, -8.0, 52.0, -1.004, -0.096]),
    ("signal-dunes", [-32.0, -4.0, 50.0, -0.484, -0.116]),
    ("sky-reach", [-20.0, 45.0, 150.0, 0.278, -0.255]),
    ("pine-hollow", [-14.0, 225.5, -10.0, -2.313, -0.077]),
    ("glowfen", [-36.0, 1.4, -14.0, 0.464, 0.045]),
];

/// What the page takes of the card with each size of the pools, as in `crates/gpu/src/rows.rs`: a test checks that.
#[derive(Clone, Copy)]
struct Pools {
    pages: u32,
    tiles: u32,
    indices: u32,
}
const PLACED: u32 = 393_216;
const LARGE: Pools = Pools { pages: 49_152, tiles: 16_384, indices: 39 * 1024 * 1024 };
const SMALL: Pools = Pools { pages: 24_000, tiles: 8_192, indices: 14 * 1024 * 1024 };
/// The last page slots are for plants: `PLANT_SLOTS` in `crates/client/src/world/seated.rs`.
const PLANT_SLOTS: u32 = 128 / 2 * 3;

/// A picture as the page draws it: its width and height in real pixels, and its pools.
#[derive(Clone, Copy)]
struct Screen {
    name: &'static str,
    size: (f64, f64),
    pools: Pools,
}
const SCREENS: [Screen; 2] = [
    // 1728 x 1117 of the page's own, two real pixels each, and no limit with the large pools.
    Screen { name: "mac", size: (3456.0, 2234.0), pools: LARGE },
    // An iPhone 17 Pro in Safari: 402 x 714, three real pixels each. A phone takes the small pools, and with those
    // a canvas has at most 1.5 million pixels: `PIXELS` in `crates/client/src/share.rs`.
    Screen { name: "phone", size: (919.0, 1632.0), pools: SMALL },
];
impl Screen {
    /// `set_picture` in `crates/client/src/world.rs`: no more rows than the zones are made for, or than the pools hold.
    fn rows(&self) -> f32 {
        (self.size.1 as f32).min(Config::laptop().rows).min(self.pools.pages as f32 / 25.0)
    }
}

fn main() -> Result<(), String> {
    let a: Vec<String> = std::env::args().collect();
    let option = |name: &str| a.iter().position(|x| x == name).and_then(|i| a.get(i + 1)).cloned();
    let mbit = option("--mbit").map_or(50.0, |m| m.parse::<f64>().expect("a number"));
    let most = option("--piece").map_or(pieces::PACKS >> 10, |m| m.parse::<u32>().expect("a number"));
    let dump = option("--dump");
    let trace = a.iter().any(|x| x == "--trace");
    // Until one can fly, and no further: quicker.
    let to_fly = a.iter().any(|x| x == "--only-to-fly");
    let brief = a.iter().any(|x| x == "--fly");
    let (only, parts) = (option("--only"), option("--parts"));
    let screens: Vec<Screen> = match option("--screen") {
        None => SCREENS.to_vec(),
        Some(s) => match SCREENS.iter().find(|x| x.name == s) {
            Some(x) => vec![*x],
            None => {
                let (w, h) = s.split_once('x').ok_or("--screen mac, phone or WxH")?;
                let n = |t: &str| t.parse::<f64>().map_err(|e| e.to_string());
                vec![Screen { name: "window", size: (n(w)?, n(h)?), pools: LARGE }]
            }
        },
    };
    let text = std::fs::read_to_string(format!("{}/world.json", a[1])).map_err(|e| e.to_string())?;
    let names: Vec<String> = text.split("\"shards\"").nth(1).unwrap().split(']').next().unwrap().split('"').filter(|s| s.ends_with(".wshard")).map(|s| s.replace(".wshard", "")).collect();
    let all: Vec<u32> = text.split("\"shard\":").skip(1).map(|s| s.trim().split(|c: char| !c.is_ascii_digit()).next().unwrap().parse().unwrap()).collect();
    let side = all.len().isqrt() as i32;
    let (mut kinds, mut files, mut costs) = (Vec::new(), Vec::new(), Vec::new());
    for n in &names {
        let (k, r, both) = Kind::read(&a[1], n, most << 10)?;
        kinds.push(k);
        files.push(r);
        costs.push(both);
    }
    if let Some(to) = &dump {
        std::fs::create_dir_all(to).map_err(|e| e.to_string())?;
        for k in &kinds { dump_packs(k, to)?; }
    }
    let kinds = Rc::new(RefCell::new(kinds));
    let world = std::fs::read(format!("{}/world.wsworld", a[1])).map_err(|e| e.to_string())?;
    let mut words = vec![0u32; world.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..world.len()].copy_from_slice(&world);
    let w = format::world::World::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..world.len()]).map_err(|e| format!("{e:?}"))?;
    let mut errors = vec![0.0f32; names.len()];
    for c in w.cells.iter().filter(|c| c.shard != NONE) {
        errors[c.shard as usize] = w.far[c.far_record as usize].header.error;
    }
    for (name, pose) in SPOTS.iter().filter(|(n, _)| only.as_deref().is_none_or(|o| o == *n)) {
        for screen in &screens {
            println!("== {name} {}, {:.0} rows", screen.name, screen.rows());
            kinds.borrow_mut().iter_mut().for_each(Kind::anew);
            files = run(&names, name, *pose, screen, parts.as_deref() == Some(name), dump.as_deref(), trace, brief, to_fly, mbit, &all, side, files, &kinds, &costs, &errors);
        }
    }
    Ok(())
}

/// What the shapes are that came before one could fly, of `home`: for each piece its step, its ball in the zone's own
/// metres, and how wrong the picture would be with the coarser form instead.
fn tell_parts(k: &Kind, asked: &[(bool, u32)], costs: &Costs, eye: [f32; 3], dir: [f32; 3], px_at_1: f32) -> Result<(), String> {
    let shard = k.start.shard()?;
    let today = k.start.today.as_ref().unwrap();
    let mut size = std::collections::HashMap::<(bool, u32), u32>::new();
    for p in today.pieces() {
        if let Of::Group(g) | Of::Near(g) = p.of {
            *size.entry((matches!(p.of, Of::Near(_)), g)).or_default() += p.entry.len;
        }
    }
    for &(near, g) in asked {
        let Some(group) = shard.tables.groups.get(g) else { continue };
        let ball = |c: [f32; 3], r: f32| {
            let d: [f32; 3] = std::array::from_fn(|n| c[n] - eye[n]);
            let l = d.iter().map(|v| v * v).sum::<f32>().sqrt();
            (( l - r).max(1.5), c, r, (0..3).map(|n| d[n] * dir[n]).sum::<f32>() / l.max(0.01))
        };
        let s = group.sphere;
        // A copy counts by the nearest clump of its model.
        let nearest = match group.model {
            0 => ball([s[0], s[1], s[2]], s[3]),
            m => costs.clumps.iter().filter(|c| c.curve == m as u32).map(|c| ball(c.at, c.radius)).min_by(|a, b| a.0.total_cmp(&b.0)).unwrap_or(ball([s[0], s[1], s[2]], s[3])),
        };
        let (d, c, r, ahead) = nearest;
        println!("part {} {} {} {} {} {:.2} {:.1} {:.1} {:.1} {:.1} {d:.1} {ahead:.3} {:.2}", size.get(&(near, g)).copied().unwrap_or(0), group.model, group.tier, u8::from(near), g, group.error.min(9999.0), c[0], c[1], c[2], r, group.error.min(9999.0) * px_at_1 / d);
    }
    Ok(())
}

/// The packs of a zone in the file's order: offset, length, sort, step, group, model.
fn dump_packs(k: &Kind, to: &str) -> Result<(), String> {
    use std::fmt::Write;
    let shard = k.start.shard()?;
    let mut out = String::new();
    for p in k.start.today.as_ref().unwrap().pieces() {
        let (sort, g) = match p.of { Of::Group(g) => ("shape", g), Of::Near(g) => ("near", g), Of::Tile(g) => ("tile", g), Of::Solid(g) => ("solid", g) };
        let group = if sort == "shape" || sort == "near" { shard.tables.groups.get(g) } else { None };
        writeln!(out, "{} {} {sort} {} {g} {}", p.entry.offset, p.entry.len, group.map_or(0, |g| g.tier), group.map_or(0, |g| g.model)).unwrap();
    }
    std::fs::write(format!("{to}/{}.packs", k.name), out).map_err(|e| e.to_string())
}

/// For each group of an open zone that anyone near this start could see: its nearest copy's distance, and the pixels at
/// one metre that its absence makes wrong. Only those over `least` pixels.
#[allow(clippy::too_many_arguments)]
fn dump_groups(k: &Kind, costs: &Costs, at_cells: &[[f32; 3]], eye: [f32; 3], sees: &dyn Fn([f32; 3], f32) -> bool, px_at_1: f32, least: f32, out: &mut String) -> Result<(), String> {
    use std::fmt::Write;
    let shard = k.start.shard()?;
    let mut clumps: std::collections::HashMap<u32, Vec<([f32; 3], f32, f32)>> = Default::default();
    for c in &costs.clumps {
        clumps.entry(c.curve).or_default().push((c.at, c.radius, if c.gone_at > 0.0 { c.gone_at } else { f32::INFINITY }));
    }
    for (g, group) in shard.tables.groups.iter().enumerate() {
        let s = group.sphere;
        let own = [([s[0], s[1], s[2]], s[3], f32::INFINITY)];
        let balls: &[([f32; 3], f32, f32)] = if group.model == 0 { &own } else { clumps.get(&(group.model as u32)).map_or(&own, |v| v) };
        // The nearest one in the picture, and the nearest of all.
        let mut near = [f32::INFINITY; 2];
        for cell in at_cells {
            for (c, r, gone) in balls {
                let to: [f32; 3] = std::array::from_fn(|n| c[n] + cell[n] - eye[n]);
                let d = (to.iter().map(|v| v * v).sum::<f32>().sqrt() - r).max(1.5);
                if d > *gone { continue; }
                if d < near[1] { near[1] = d; }
                if d < near[0] && sees(to, *r) { near[0] = d; }
            }
        }
        if group.error * px_at_1 / near[1] >= least {
            writeln!(out, "{} {g} {:.3} {:.1} {:.1}", k.name, group.error.min(9999.0), near[0].min(99999.0), near[1]).unwrap();
        }
    }
    Ok(())
}

/// The far shapes of 3 x 3 and of 9 x 9 zones have slots of their own.
fn blocks_of(side: i32) -> usize {
    let n = |of: i32| (side as usize).div_ceil(of as usize).pow(2);
    n(3) + n(9)
}

#[allow(clippy::too_many_arguments)]
fn run(names: &[String], name: &str, pose: [f32; 5], screen: &Screen, parts: bool, dump: Option<&str>, trace: bool, brief: bool, to_fly: bool, mbit: f64, all: &[u32], side: i32, files: Vec<RealZone>, kinds: &Rc<RefCell<Vec<Kind>>>, costs: &[(Costs, Stands)], errors: &[f32]) -> Vec<RealZone> {
    let own = names.iter().position(|n| *n == name).unwrap() as u32;
    let mid = side / 2;
    // The nearest cell of that kind, as `nearest` in web/menu.js finds it: the first of those equally near.
    let at = |x: i32, z: i32| all[((z + mid) * side + x + mid) as usize];
    let mut home = (i32::MAX, 0, 0);
    for z in -mid..=mid {
        for x in -mid..=mid {
            if at(x, z) == own && x * x + z * z < home.0 { home = (x * x + z * z, x, z); }
        }
    }
    let half = 6;
    let cells: Vec<u32> = (-half..=half).flat_map(|z| (-half..=half).map(move |x| (x, z))).map(|(x, z)| at(home.1 + x, home.2 + z)).collect();
    let places = World::from_layout(files, &cells);
    let slots = screen.pools.pages - PLANT_SLOTS - (names.len() + blocks_of(side)) as u32;
    let part = |n: u32| (n as f32 * 0.85) as u32;
    let rows = screen.rows();
    let cfg = Config {
        page_slots: slots,
        page_limit: part(slots),
        tile_slots: screen.pools.tiles,
        tile_limit: part(screen.pools.tiles),
        view_tris: 0.9 * 96.0 * PLACED as f32,
        seen_tris: 0.9 * (screen.pools.indices / 3 - 131_072) as f32,
        rows, aspect: (screen.size.0 / screen.size.1) as f32, view_first: true, tex_chunks: 131_072, nodes: 120_000, entries: 200_000, kid_chunks: 200_000, timeout_s: f64::INFINITY, lists_drop: true, ..Config::laptop()
    };
    let px_at_1 = rows / (2.0 * (cfg.fov_y * 0.5).tan());
    let net = Net { bytes_per_s: mbit * 1.25e5, latency_s: 0.045, jitter_s: 0.0, compile_s: 0.05, shader_fetch_s: 0.01, ..Net::local() };
    let mut rig = Rig::new(cfg, net, &places, 1);
    for i in 0..names.len() as u32 {
        rig.brain.shut(i);
        rig.brain.set_costs(i, costs[i as usize].0.clone());
        rig.brain.set_stands(i, costs[i as usize].1.clone());
    }
    let k2 = kinds.clone();
    rig.host.wire_of = Some(Box::new(move |ask| {
        let mut kinds = k2.borrow_mut();
        let k = &mut kinds[ask.content as usize];
        let what = ask.what as usize;
        if ask.tiles {
            k.tiles.push((ask.what, ask.pages.into()));
        } else {
            k.asked.insert((ask.near, ask.what));
        }
        let mut needs: Vec<usize> = match (ask.tiles, ask.near) {
            (true, _) => k.of_tile[what..what + ask.pages as usize].to_vec(),
            (_, true) => (0..k.of_near[what].len()).filter(|i| ask.first_page >> i & 1 == 1).flat_map(|i| k.of_near[what][i].clone()).collect(),
            _ => k.of_group[what].clone(),
        };
        needs.sort_unstable();
        needs.dedup();
        needs.into_iter().map(|p| k.bring(p)).sum()
    }));
    let (yaw, pitch) = (pose[3], pose[4]);
    // As `Camera` has it: 0 looks north, which is -z, and positive turns to the left.
    let dir = [-yaw.sin() * pitch.cos(), pitch.sin(), -yaw.cos() * pitch.cos()];
    rig.brain.look(dir);
    rig.brain.line_brings(net.bytes_per_s as f32, 0.05);
    let here = WorldPos::new(0, 0, [pose[0], pose[1], pose[2]]);
    let round: Vec<usize> = { let mut v: Vec<usize> = (-2..=2).flat_map(|z| (-2..=2).map(move |x| (x, z))).map(|(x, z)| cells[((z + half) * 13 + x + half) as usize] as usize).collect(); v.sort(); v.dedup(); v };
    let beside = |k: usize| (0..169).any(|i| cells[i] as usize == k && {
        let c = [(i as i32 % 13 - half) as f32 * 562.5, (i as i32 / 13 - half) as f32 * 562.5];
        let d = [(c[0] - pose[0]).abs() - 281.25, (c[1] - pose[2]).abs() - 281.25].map(|d| d.max(0.0));
        d[0].hypot(d[1]) <= 150.0
    });
    let mut open = vec![false; names.len()];
    let mut opened: Vec<String> = Vec::new();
    let mut coming: Vec<(f64, u32)> = Vec::new();
    // Seconds that openings take the line for.
    let mut waits_until = 0.0f64;
    let mut to_open: Vec<usize> = Vec::new();
    let mut fit: Option<(f64, Vec<Sums>)> = None;
    let mut came: Vec<(bool, u32)> = Vec::new();
    let mut sharp_for = 0;
    let steps = (300.0 / rig.step) as u64;
    for f in 0..steps {
        rig.frame(here, [0.0; 3], false, &mut |work| work());
        if f == 3 {
            let mut first: Vec<usize> = (0..names.len()).filter(|&k| beside(k)).collect();
            for k in rig.brain.closed_in_view(0.075, errors) { if !first.contains(&(k as usize)) { first.push(k as usize); } }
            to_open = first;
            if let Some(folder) = dump {
                let mut out = format!("px {px_at_1} beside {}\n", to_open.iter().filter(|&&k| beside(k)).map(|&k| names[k].as_str()).collect::<Vec<_>>().join(","));
                for &k in &to_open {
                    let kinds = kinds.borrow();
                    let bare = kinds[k].front + kinds[k].tables + if beside(k) { kinds[k].plants } else { 0.0 };
                    out += &format!("open {} {bare}\n", kinds[k].name);
                    let at: Vec<[f32; 3]> = (0..169).filter(|&i| cells[i] as usize == k).map(|i| [(i as i32 % 13 - half) as f32 * 562.5, 0.0, (i as i32 / 13 - half) as f32 * 562.5]).collect();
                    dump_groups(&kinds[k], &costs[k].0, &at, [pose[0], pose[1], pose[2]], &|c, r| rig.brain.sees_ball(c, r), px_at_1, 1.7, &mut out).unwrap();
                }
                std::fs::write(format!("{folder}/{name}.{}", screen.name), out).unwrap();
                break;
            }
        }
        for k in std::mem::take(&mut to_open) {
            if !std::mem::replace(&mut open[k], true) {
                waits_until = waits_until.max(rig.now).max(rig.host.line_free) + kinds.borrow_mut()[k].open(fit.is_none() && !beside(k)) / net.bytes_per_s;
                opened.push(format!("{}{}", if fit.is_some() { "(later) " } else { "" }, names[k]));
                rig.host.line_free = waits_until;
                coming.push((waits_until + net.latency_s, k as u32));
            }
        }
        coming.retain(|&(at, k)| {
            if at <= rig.now {
                rig.brain.opened(k);
            }
            at > rig.now
        });
        let going = opened.is_empty() || !coming.is_empty();
        rig.brain.only_to_fly(to_fly && fit.is_none());
        rig.brain.wait_for_zones(going && fit.is_none());
        if trace && fit.is_none() && f % 6 == 0 {
            let s = &rig.brain.stats;
            let all: f64 = kinds.borrow().iter().flat_map(|k| k.sums).sum();
            println!("  {:.1} s, {:.1} MB, wrong near {:.0} {:.0}, seen {:.0} {:.0}, wanted {:.1}{}", rig.now, all / 1e6, s.near_px[0], s.near_px[1], s.seen_px[0], s.seen_px[1], rig.brain.wanted_px(), if going { ", zones still open" } else { "" });
        }
        if fit.is_none() && !going && f > 6 && rig.brain.fit_to_fly() {
            fit = Some((rig.now, kinds.borrow().iter().map(|k| k.sums).collect()));
            came = kinds.borrow()[own as usize].asked.iter().copied().collect();
            to_open = round.clone();
        }
        let s = &rig.brain.stats;
        let most = s.near_px.iter().chain(&s.seen_px).fold(0.0f32, |a, &b| a.max(b));
        sharp_for = if fit.is_some() && !going && most <= 1.7 * 1.03 && rig.brain.wanted_px() <= 1.7 * 1.03 { sharp_for + 1 } else { 0 };
        if sharp_for > 12 || f == steps - 1 || brief && fit.is_some() {
            let round_eye = |k: usize| -> f64 {
                let kinds = kinds.borrow();
                let mut sum = std::collections::BTreeMap::new();
                for i in (0..169).filter(|&i| cells[i] as usize == k) {
                    let c = [(i as i32 % 13 - half) as f32 * 562.5, 0.0, (i as i32 / 13 - half) as f32 * 562.5];
                    for (min, max, page) in &kinds[k].solids {
                        let d = (0..3).map(|a| (min[a] + c[a] - pose[a]).max(pose[a] - max[a] - c[a]).max(0.0).powi(2)).sum::<f32>().sqrt();
                        if d <= 200.0 {
                            for &p in &kinds[k].of_solid[*page] {
                                sum.insert(p, kinds[k].pieces.list[p].len as f64);
                            }
                        }
                    }
                }
                sum.values().sum()
            };
            let solids: Vec<f64> = (0..names.len()).map(round_eye).collect();
            let end: Vec<Sums> = kinds.borrow().iter().map(|k| k.sums).collect();
            let (t, first) = fit.clone().unwrap_or((f64::NAN, end.clone()));
            let mb = |v: f64| v / 1e6;
            let tell = |what: &str, t: f64, s: &[Sums]| {
                let mine = s[own as usize];
                let others: f64 = s.iter().enumerate().filter(|(k, _)| *k != own as usize).flat_map(|(_, s)| s).sum();
                println!("{what} {:.1} s, {:.1} MB: own opening {:.1}, shapes {:.1}, tiles {:.1}; others {:.1}", t, mb(mine.iter().sum::<f64>() + others), mb(mine[0]), mb(mine[1]), mb(mine[2]), mb(others));
            };
            println!("{} in cell {} {}, {} kinds in the 5 x 5{}", name, home.1, home.2, round.len(), if sharp_for > 12 { "" } else { "; NOT SHARP after 300 s" });
            tell("fly", t, &first);
            tell("sharp", rig.now, &end);
            println!("solids within 200 m: own {:.1}, others {:.1}; wrong by {most:.2} px, wanted {:.2}", mb(solids[own as usize]), mb(solids.iter().sum::<f64>() - solids[own as usize]), rig.brain.wanted_px());
            println!("opened {}", opened.join(", "));
            for (k, s) in kinds.borrow().iter().zip(&first) { if s.iter().sum::<f64>() > 0.0 { println!("  {:14} before flying: opening {:.1}, shapes {:.1}, tiles {:.1}; at the end {:.1}", k.name, mb(s[0]), mb(s[1]), mb(s[2]), mb(k.sums.iter().sum::<f64>())); } }
            if parts {
                for (what, pages) in &kinds.borrow()[own as usize].tiles { println!("tiles {what} {pages}"); }
                let c = &costs[own as usize].0;
                tell_parts(&kinds.borrow()[own as usize], &came, c, [pose[0], pose[1], pose[2]], dir, px_at_1).unwrap();
            }
            break;
        }
    }
    drop(rig);
    places.real
}

#[cfg(test)]
#[test]
fn the_pools_are_as_large_as_the_pages() {
    let rows = include_str!("../../../crates/gpu/src/rows.rs");
    for (name, p) in [("LAPTOP", LARGE), ("SMALL", SMALL)] {
        let text = rows.split(&format!("pub const {name}: PoolSizes")).nth(1).unwrap();
        let text = &text[..text.find("};").unwrap()];
        let of = |field: &str| {
            let v = text.split(&format!(" {field}: ")).nth(1).unwrap().split(',').next().unwrap();
            v.split('*').map(|n| n.trim().replace('_', "").parse::<u32>().unwrap()).product::<u32>()
        };
        assert_eq!([of("pages"), of("tiles"), of("indices")], [p.pages, p.tiles, p.indices]);
    }
    assert!(rows.contains("self.pages as f32 / 25.0"));
    let share = include_str!("../../../crates/client/src/share.rs");
    assert!(share.contains("const PIXELS: [f64; 4] = [f64::INFINITY, 3.0e6, 1.5e6, f64::INFINITY];"));
}
