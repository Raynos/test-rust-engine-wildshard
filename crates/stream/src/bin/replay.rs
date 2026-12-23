//! Flies the brain over a whole world and prints what it needed.
//!
//! On macOS use `--ride scenario.json --counters` for per-update instructions and user CPU.
//! See tools/flight/native/counters.md for the paired comparison.
//!
//! `replay [--world nine|copies|different|files] [--files a,b] [--shared] [--swap kind=file] [--net local|internet] [--flight text]
//!   [--tris n] [--check n] [--lead-mul x] [--lead s] [--tile-lead s] [--ahead s] [--shader-ahead s] [--seed n]
//!   [--half cells] [--far-first share] [--poses bytes] [--segment pages] [--morph-step x] [--frame-kb n] [--timeline]`
//!
//! `replay --layout world.json --stand metres_up [--cell-z n] [--z m] [--rows n] [--seconds n] [--stay] [--trace] [--costs]` stands
//! where a picture was taken, in the page's own world, and prints which steps are drawn.
//! With `--look yaw,pitch` it counts what the page would report looking that way, copies and
//! plants too (`--old-index` for reports from before the page's copies were fixed). With `--fit`
//! it looks every way, and prints what full detail asks for and what the page settles at.
//! `--layout world.json --flight text --fit` does the same along a flight.

use std::collections::VecDeque;
use stream::real::RealZone;
use stream::sim::flight::{self, Camera, FRAME, Flight, Rig};
use stream::sim::host::Net;
use stream::sim::model::World;
use stream::sim::page::{Counter, Eye, Item, Loop, PageFile};
use stream::sim::parting::Parting;
use stream::{Config, WorldPos, check};

#[cfg(target_os = "macos")]
#[path = "replay/counters.rs"]
mod counters;

/// Processor time of this thread, so other work on a shared Mac doesn't count.
fn cpu_ns() -> u64 {
    unsafe extern "C" {
        fn clock_gettime_nsec_np(clock: u32) -> u64;
    }
    const THREAD_CPUTIME: u32 = 16;
    // SAFETY: a plain macOS call that takes a clock number and returns a count.
    unsafe { clock_gettime_nsec_np(THREAD_CPUTIME) }
}

struct Args(Vec<String>);

impl Args {
    fn has(&self, name: &str) -> bool {
        self.0.iter().any(|a| a == name)
    }
    fn text(&self, name: &str) -> Option<&str> {
        let i = self.0.iter().position(|a| a == name)?;
        self.0.get(i + 1).map(String::as_str)
    }
    fn num<T: std::str::FromStr>(&self, name: &str, or: T) -> T {
        self.text(name).map_or(or, |t| {
            t.parse()
                .unwrap_or_else(|_| panic!("{name} needs a number"))
        })
    }
}

/// Peak sum over any `n` frames in a row.
struct Window {
    n: usize,
    items: VecDeque<f64>,
    sum: f64,
    peak: f64,
}

impl Window {
    fn new(n: usize) -> Self {
        Self {
            n,
            items: VecDeque::new(),
            sum: 0.0,
            peak: 0.0,
        }
    }
    fn add(&mut self, v: f64) {
        self.items.push_back(v);
        self.sum += v;
        if self.items.len() > self.n {
            self.sum -= self.items.pop_front().unwrap_or(0.0);
        }
        self.peak = self.peak.max(self.sum);
    }
}

#[derive(Default)]
struct Peaks {
    pages: u32,
    resident: u32,
    tiles: u32,
    nodes: u32,
    entries: u32,
    easing: u32,
    tris: f32,
    queued: u32,
    entry_bytes: u32,
    total: u32,
    over: u32,
    left: u32,
    full: [f32; 7],
}

fn main() {
    let args = Args(std::env::args().skip(1).collect());
    let tris = args.num("--tris", 650);
    let world_name = args.text("--world").unwrap_or("different");
    let files = |list: &str| -> Vec<RealZone> {
        let read = |p: &str| {
            std::fs::read(p)
                .map_err(|e| e.to_string())
                .and_then(|f| RealZone::read(&f))
        };
        list.split(',')
            .map(|p| read(p).unwrap_or_else(|e| panic!("{p}: {e}")))
            .collect()
    };
    let mut world = match world_name {
        _ if args.has("--layout") => {
            let path = std::path::Path::new(args.text("--layout").expect("--layout world.json"));
            let (shards, cells) = layout(&std::fs::read_to_string(path).expect("the layout"));
            let read = |s: &String| {
                RealZone::read(&std::fs::read(path.with_file_name(s)).expect("a shard"))
                    .expect("a good shard")
            };
            World::from_layout(shards.iter().map(read).collect(), &cells)
        }
        "files" => World::from_files(
            args.num("--half", 40),
            81,
            files(args.text("--files").expect("--files a.wshard,b.wshard")),
            args.has("--shared"),
        ),
        "nine" => World::nine_kinds(40, 81, true, tris),
        "copies" => World::nine_kinds(40, 81, false, tris),
        "different" => World::all_different(40, 81, tris),
        w => panic!("no world called {w}"),
    };
    // A real file in place of one made-up kind: `--swap label=file`.
    if let Some((label, file)) = args.text("--swap").and_then(|t| t.split_once('=')) {
        let n = world.swap_in(label, files(file).remove(0));
        println!("{n} of the {label} zones' files are now {file}");
        assert!(n > 0, "no zone is called {label}");
    }
    let mut net = if args.text("--net") == Some("internet") {
        Net::internet()
    } else {
        Net::local()
    };
    net.segment = args.num("--segment", net.segment);
    // A slow disk: seconds to answer, and megabytes a second.
    net.latency_s = args.num("--latency", net.latency_s);
    net.jitter_s = args.num("--latency", net.jitter_s);
    net.bytes_per_s = args.num("--mb-s", net.bytes_per_s / 1.0e6) * 1.0e6;
    let mut cfg = Config::laptop();
    cfg.lead_mul = args.num("--lead-mul", cfg.lead_mul);
    // By rung: file, tables, plants, models, shaders. The page's: 640,24,24,96,24.
    if let Some(seats) = args.text("--seats") {
        cfg.seats
            .iter_mut()
            .zip(seats.split(','))
            .for_each(|(n, t)| *n = t.parse().expect("--seats 640,24,24,96,24"));
    }
    cfg.queue_s = args.num("--queue", cfg.queue_s);
    cfg.lead_s = args.num("--lead", cfg.lead_s);
    cfg.tile_lead_s = args.num("--tile-lead", cfg.tile_lead_s);
    cfg.near_lead_s = args.num("--near-lead", cfg.near_lead_s);
    cfg.page_ahead_s = args.num("--ahead", cfg.page_ahead_s);
    cfg.ahead_s = args.num("--shader-ahead", cfg.ahead_s);
    cfg.far_first = args.num("--far-first", cfg.far_first);
    cfg.frame_bytes = args.num("--frame-kb", cfg.frame_bytes / 1024) * 1024;
    cfg.view_tris = args.num("--view-tris", cfg.view_tris);
    cfg.seen_tris = args.num("--seen-tris", cfg.seen_tris);
    cfg.lists_drop = args.has("--fit") || args.has("--ride");
    cfg.entries = args.num("--entries", cfg.entries);
    cfg.page_slots = args.num("--slots", cfg.page_slots);
    cfg.page_limit = args.num("--pages", cfg.page_limit);
    cfg.turn_deg = args.num("--turn-deg", cfg.turn_deg);
    cfg.turn_share = [
        args.num("--wide-share", cfg.turn_share[0]),
        args.num("--turn-share", cfg.turn_share[1]),
    ];
    cfg.tex_chunks = args.num("--tex-chunks", cfg.tex_chunks);
    cfg.rows = args.num("--rows", cfg.rows);
    cfg.back_px_per_s = args.num("--back", cfg.back_px_per_s);
    cfg.aspect = args.num("--aspect", cfg.aspect);
    cfg.morph_step = args.num("--morph-step", cfg.morph_step);
    if args.has("--measure-only") {
        // See the true need, with nothing pushing back.
        (cfg.page_slots, cfg.page_limit, cfg.nodes) = (65_000, 65_000, 200_000);
        (cfg.tile_slots, cfg.tile_limit, cfg.view_tris) = (65_000, 65_000, 1.0e9);
        (cfg.kid_chunks, cfg.tex_chunks, cfg.entries) = (200_000, 80_000, 400_000);
    }
    let every: u32 = args.num("--check", 60);
    let total: u64 = world.zones.iter().map(|z| u64::from(world.pages(z))).sum();
    println!(
        "world {world_name}: {} zones, {} files, {:.1} GB of pages; {tris} triangles a page; lead {:.2}x + {:.1} s; ahead {:.2} s",
        world.places.len(),
        world.zones.len(),
        total as f64 * 16_384.0 / 1e9,
        cfg.lead_mul,
        cfg.lead_s,
        cfg.page_ahead_s
    );
    if args.has("--thinning") {
        return thinning(&world, net, cfg, &args);
    }
    if args.has("--ride") {
        ride(&world, net, cfg, &args);
        return;
    }
    if args.has("--stand") {
        stand(&world, net, cfg, &args);
        return;
    }
    if args.has("--probe") {
        probe(&world, net, cfg, &args);
        return;
    }
    let mut failed = false;
    for f in flight::all()
        .iter()
        .filter(|f| args.text("--flight").is_none_or(|t| f.name.contains(t)))
    {
        failed |= !fly(f, &world, net, cfg, every, &args);
    }
    if failed {
        std::process::exit(1);
    }
}

/// The same files again, with every cluster and copy.
fn page_files(args: &Args) -> Vec<PageFile> {
    let read = |p: &std::path::Path| {
        let file = std::fs::read(p).map_err(|e| e.to_string());
        file.and_then(|f| PageFile::read(&f))
            .unwrap_or_else(|e| panic!("{}: {e}", p.display()))
    };
    let path = std::path::Path::new(args.text("--layout").expect("--layout world.json"));
    let (shards, _) = layout(&std::fs::read_to_string(path).expect("the layout"));
    shards
        .iter()
        .map(|s| read(&path.with_file_name(s)))
        .collect()
}

/// The shard names and the cells of a layout file, as `tools/world` writes it.
fn layout(text: &str) -> (Vec<String>, Vec<u32>) {
    let list = text
        .split("\"shards\":")
        .nth(1)
        .and_then(|t| t.split(']').next())
        .expect("a list of shards");
    let shards = list
        .split('"')
        .skip(1)
        .step_by(2)
        .map(str::to_owned)
        .collect();
    let number = |t: &str| {
        t.trim_start()
            .split(|c: char| !c.is_ascii_digit())
            .next()?
            .parse()
            .ok()
    };
    let cells = text
        .split("\"shard\":")
        .skip(1)
        .map(|t| number(t).expect("a shard's number"))
        .collect();
    (shards, cells)
}

/// Stands still high over the middle and prints what is drawn there, step by step.
fn stand(world: &World, net: Net, cfg: Config, args: &Args) {
    let mut rig = told(cfg, net, world, args);
    let high = args.num("--stand", 2000.0f32);
    let cam = WorldPos::new(
        args.num("--cell-x", 0),
        args.num("--cell-z", 0),
        [args.num("--x", 0.0), high, args.num("--z", 0.0)],
    );
    let (mut now, mut quiet, mut level) = (0.0, 0, Vec::new());
    const QUIET: i32 = 60;
    if args.has("--fit") {
        stand_fit(&mut rig, cam, args);
        return;
    }
    while (quiet < QUIET || args.has("--stay")) && now < args.num("--seconds", 60.0) {
        rig.frame(cam, [0.0; 3], now == 0.0, &mut |f| f());
        let s = &rig.brain.stats;
        let busy = s.queued + s.in_flight + s.easing + s.cut_left + s.want_left;
        quiet = if busy == 0 { quiet + 1 } else { 0 };
        now += FRAME;
        level.push(s.quality);
        if args.has("--trace") && level.len() % 30 == 0 {
            println!(
                "    {now:5.2} s quality {:.3} full {:.2} waiting {} sliding {}",
                s.quality,
                s.full[6],
                s.queued + s.in_flight,
                s.easing
            );
        }
    }
    let s = rig.brain.stats;
    let end = level
        .iter()
        .rposition(|&q| (q / s.quality - 1.0).abs() > 0.02)
        .map_or(0, |i| i + 1);
    println!(
        "{high} m up, {} rows, list {:.0} clusters: quality {:.3} (level after {:.2} s), margin {:.2}; {}",
        rig.brain.cfg.rows,
        rig.brain.cfg.view_tris / 96.0,
        s.quality,
        end as f64 * FRAME,
        s.margin,
        if quiet < QUIET {
            format!("NOT settled after {now:.1} s")
        } else {
            format!("settled after {:.1} s", now - f64::from(QUIET) * FRAME)
        }
    );
    println!(
        "  clusters in the worst view {:.0}; pages needed {}, spare {}, copied {}; nodes {}, entries {}; full {:.2?}; picture {:?}",
        s.view_tris / 96.0,
        s.pages_needed,
        s.pages_spare,
        s.copied_pages,
        s.nodes,
        s.entries,
        s.full,
        rig.check()
    );
    let mips = pictures(world, &rig.brain);
    if mips.iter().any(|m| m[1] > 0) {
        let list = mips.map(|[ready, all]| format!("{ready} of {all}"));
        println!(
            "  ground pictures loaded, by mip: {}; texture tiles needed {}, spare {}, limit {}",
            list.join(", "),
            s.tiles_needed,
            s.tiles_spare,
            rig.brain.cfg.tile_limit
        );
    }
    if let Some(pose) = args.text("--look") {
        // As the page counts it, looking one way: yaw and pitch.
        let v: Vec<f32> = pose
            .split(',')
            .map(|n| n.parse().expect("--look yaw,pitch"))
            .collect();
        let eye = Eye {
            at: cam,
            yaw: v[0],
            pitch: v[1],
            aspect: args.num("--picture", 3456.0 / 2234.0),
        };
        let files = page_files(args);
        println!(
            "  parts of models, by file: {:?}",
            files.iter().map(|f| f.parts).collect::<Vec<_>>()
        );
        let mut counter = Counter::default();
        counter.old_index = args.has("--old-index");
        counter.count(&rig.brain, &files, &eye, &mut |_| ());
        let t = cpu_ns();
        let d = counter.count(&rig.brain, &files, &eye, &mut |_| ());
        println!(
            "  the page: {} looked at, {} seen, {} copies and plants, {} triangles; {:.1} ms of CPU",
            d.looked_at(),
            d.seen,
            d.copies + d.plants,
            d.triangles,
            (cpu_ns() - t) as f64 / 1e6
        );
        println!(
            "  {d:?}, full {:.3?}; asked past the end {:?}",
            d.full(),
            counter.strayed
        );
        return;
    }
    if args.has("--costs") {
        costs(world, &rig.brain);
        return;
    }
    for (content, z) in world.real.iter().enumerate() {
        let steps = z.steps();
        println!(
            "  file {content}: how far each step has slid in, by distance to the zone's middle"
        );
        for (t, (n, tris, low, top)) in steps.iter().enumerate().filter(|(_, s)| s.0 > 0) {
            println!(
                "    step {t}: {n} groups, {} clusters, comes in at {low:.2} to {top:.2} m of error",
                tris / 96
            );
        }
        for band in 0..24 {
            let at = band as f32 * 500.0;
            let (zones, on) = check::steps_near(&rig.brain, cam, content as u32, at..at + 500.0);
            if zones > 0 {
                let share = |(t, s): (usize, &(u32, u32, f32, f32))| match s.0 {
                    0 => "    -".to_owned(),
                    n => format!("{:5.2}", on[t] / (n * zones) as f32),
                };
                let row: String = steps.iter().enumerate().map(share).collect();
                println!(
                    "    {:4.1} to {:4.1} km, {zones:3} zones:{row}",
                    at / 1e3,
                    at / 1e3 + 0.5
                );
            }
        }
    }
}

/// Stands still with the page's own lists and its own way of making things fit.
fn stand_fit(rig: &mut Rig, cam: WorldPos, args: &Args) {
    let files = page_files(args);
    let aspect = args.num("--picture", 3456.0 / 2234.0);
    {
        // What it would take with nothing in the way.
        let mut cfg = rig.brain.cfg;
        (cfg.page_slots, cfg.page_limit, cfg.nodes) = (65_000, 65_000, 200_000);
        (cfg.tile_slots, cfg.tile_limit, cfg.view_tris) = (65_000, 65_000, 1.0e9);
        (cfg.kid_chunks, cfg.tex_chunks, cfg.entries) = (200_000, 80_000, 400_000);
        let mut free = told(cfg, Net::local(), rig.world, args);
        free.settle(cam, 90.0);
        let mut page = Loop::default();
        let eye = page.worst(&free.brain, &files, cam, aspect);
        let d = page.counter.count(&free.brain, &files, &eye, &mut |_| ());
        println!(
            "AT FULL QUALITY (streamer {:.3}): {} clusters, {:.2} M triangles, {} copies and plants: {:.2?} of the page's fullest list",
            free.brain.stats.quality,
            d.looked_at(),
            d.triangles as f32 / 1e6,
            d.copies + d.plants,
            d.full()
        );
        by_kind(&mut page.counter, &free.brain, &files, &eye);
        println!("AS THE PAGE FITS IT");
    }
    rig.settle(cam, 60.0);
    let mut page = Loop::default();
    let mut eye = page.worst(&rig.brain, &files, cam, aspect);
    let (mut history, seconds) = (Vec::new(), args.num("--seconds", 60.0));
    for n in 0..(seconds / FRAME) as u64 {
        // What is worst can change as detail goes.
        if n % 600 == 300 {
            eye = page.worst(&rig.brain, &files, cam, aspect);
        }
        page.frame(&mut rig.brain, &files, &eye, n, 4);
        rig.frame(cam, [0.0; 3], false, &mut |f| f());
        history.push((
            rig.brain.stats.quality,
            rig.brain.quality_of_models(),
            page.last.full().0,
        ));
    }
    let last = &history[history.len() * 3 / 4..];
    let range = |f: fn(&(f32, f32, f32)) -> f32| {
        last.iter()
            .map(f)
            .fold((f32::MAX, 0.0f32), |a, v| (a.0.min(v), a.1.max(v)))
    };
    let (land, copies, full) = (range(|h| h.0), range(|h| h.1), range(|h| h.2));
    let d = page.last;
    println!(
        "{} m up: land {:.3} to {:.3}, copies {:.3} to {:.3}; fullest list {:.2} to {:.2}, {}; looking {:.0} by {:.0} degrees; {}",
        cam.m[1],
        land.0,
        land.1,
        copies.0,
        copies.1,
        full.0,
        full.1,
        d.full().1,
        eye.yaw.to_degrees(),
        eye.pitch.to_degrees(),
        if rig.check().is_ok() {
            "picture good"
        } else {
            "BAD PICTURE"
        }
    );
    println!(
        "  {d:?}; streamer full {:.2?}; pages {}",
        rig.brain.stats.full, rig.brain.stats.pages_needed
    );
    by_kind(&mut page.counter, &rig.brain, &files, &eye);
}

/// Clusters and triangles by file and by step, in thousands.
fn by_kind(counter: &mut Counter, brain: &stream::Brain, files: &[PageFile], eye: &Eye) {
    const RINGS: [f32; 6] = [400.0, 700.0, 1000.0, 2000.0, 4000.0, f32::MAX];
    let mut by = vec![[[0u32; 2]; 14]; files.len()];
    let mut copies = vec![[[0u32; 2]; 6]; files.len()];
    counter.count(brain, files, eye, &mut |i: Item| {
        let b = &mut by[i.file as usize][i.step];
        *b = [b[0] + i.clusters, b[1] + i.triangles];
        if i.step == Item::COPIES {
            let c =
                &mut copies[i.file as usize][RINGS.iter().position(|&r| i.away < r).unwrap_or(5)];
            *c = [c[0] + i.clusters, c[1] + i.triangles];
        }
    });
    for (f, steps) in by.iter().enumerate() {
        let sum =
            |k: usize, of: std::ops::Range<usize>| steps[of].iter().map(|s| s[k]).sum::<u32>();
        print!(
            "  file {f}: land {} clusters, {:.2} M triangles; copies {}, {:.2} M;",
            sum(0, 0..13),
            sum(1, 0..13) as f32 / 1e6,
            sum(0, 13..14),
            sum(1, 13..14) as f32 / 1e6
        );
        for (t, s) in steps[..13].iter().enumerate().filter(|(_, s)| s[0] > 0) {
            print!(" T{t} {:.1}/{:.0}", s[0] as f32 / 1e3, s[1] as f32 / 1e3);
        }
        let near = copies[f].map(|c| format!("{:.1}/{:.0}", c[0] as f32 / 1e3, c[1] as f32 / 1e3));
        print!(
            "; copies by zone's distance, under 0.4, 0.7, 1, 2, 4 km, more: {}",
            near.join("  ")
        );
        println!();
    }
}

/// For each mip of the ground pictures: in how many files it is loaded, of those with one.
fn pictures(world: &World, brain: &stream::Brain) -> [[u32; 2]; 3] {
    let mut out = [[0; 2]; 3];
    for (content, z) in world.zones.iter().enumerate() {
        let Some(blocks) = z.real.and_then(|r| world.real[r as usize].picture) else {
            continue;
        };
        for (o, block) in out.iter_mut().zip(blocks) {
            *o = [
                o[0] + u32::from(brain.tile_block(content as u32, block).is_some()),
                o[1] + 1,
            ];
        }
    }
    out
}

/// Clusters in the worst view, by file, by step and by distance.
fn costs(world: &World, brain: &stream::Brain) {
    const RINGS: [f32; 5] = [1e3, 3e3, 8e3, 20e3, f32::MAX];
    let list = check::costs(brain);
    let mut views = [0.0; stream::view::VIEWS];
    list.iter()
        .for_each(|c| stream::view::add(&mut views, &c.seen));
    let v = (0..views.len())
        .max_by(|&a, &b| views[a].total_cmp(&views[b]))
        .expect("views");
    println!(
        "  land, clusters in the worst direction: {:.0}; all round: {:.0}",
        views[v],
        list.iter().map(|c| c.all).sum::<f32>()
    );
    let files = world.real.len() as u32;
    for content in (0..files).chain([u32::MAX]) {
        let mut sum = [[0.0f32; 5]; 13];
        for c in list.iter().filter(|c| c.content == content) {
            sum[c.step][RINGS.iter().position(|&r| c.away < r).unwrap_or(4)] += c.seen[v];
        }
        let total: f32 = sum.iter().flatten().sum();
        println!("  file {content}: {total:.0} clusters   0-1, 1-3, 3-8, 8-20, 20+ km");
        for (step, row) in sum
            .iter()
            .enumerate()
            .filter(|(_, r)| r.iter().sum::<f32>() > 0.5)
        {
            println!(
                "    step {step:2}: {:8.0} = {}",
                row.iter().sum::<f32>(),
                row.map(|n| format!("{n:8.0}")).join("")
            );
        }
    }
}

/// How soon quality finds its level, after a cold start, a jump across the world, an
/// instant turn at full speed and a dive out of the sky, and whether it swings on the way.
fn probe(world: &World, net: Net, cfg: Config, args: &Args) {
    let mut rig = Rig::new(cfg, net, world, 7);
    let far = args.num("--half", 40) - 1;
    let at = |cell: i32, high: f32| WorldPos::new(cell, cell, [20.0, high, 20.0]);
    let steps = [
        ("cold start", at(0, 60.0), 0.0, true),
        ("jump across the world", at(far, 60.0), 0.0, true),
        ("fly at 100 m/s", at(far, 60.0), -100.0, false),
        ("turn round at once", at(far, 60.0), 100.0, false),
        ("jump to 4 km up", at(0, 4000.0), 0.0, true),
        ("jump back down", at(0, 60.0), 0.0, true),
    ];
    let seconds = args.num("--seconds", 10.0);
    let mut pos = steps[0].1;
    for (name, start, speed, jump) in steps {
        if jump {
            pos = start;
        }
        let vel = [speed, 0.0, 0.0];
        let (mut q, mut worst, mut cpu, mut holes) = (Vec::new(), 0.0f32, 0u64, 0);
        for i in 0..(seconds / FRAME) as usize {
            pos = pos.moved([speed * FRAME as f32, 0.0, 0.0]);
            let mut ns = 0;
            rig.frame(pos, vel, jump && i == 0, &mut |work| {
                let t = cpu_ns();
                work();
                ns = cpu_ns() - t;
            });
            cpu = cpu.max(ns);
            let s = rig.brain.stats;
            q.push(s.quality);
            worst = worst.max(s.full[6]);
            if i % 30 == 0 {
                holes += u32::from(rig.check().is_err());
                if args.has("--trace") {
                    let f = s.full.map(|f| (f * 100.0) as u32);
                    println!(
                        "    {:5.2} s quality {:.3} margin {:.2} full {f:?} waiting {} drawn {:.1} M",
                        i as f64 * FRAME,
                        s.quality,
                        s.margin,
                        s.queued + s.in_flight,
                        s.view_tris / 1e6
                    );
                }
            }
        }
        let end = *q.last().expect("some frames");
        let settled = q
            .iter()
            .rposition(|&v| (v / end - 1.0).abs() > 0.1)
            .map_or(0, |i| i + 1);
        // A swing: turning back by more than a twentieth.
        let (mut swings, mut turn, mut up) = (0, q[0], None);
        for &v in &q {
            let ahead = if up == Some(true) { v > turn } else { v < turn };
            if up.is_some() && ahead {
                turn = v;
            } else if (v / turn - 1.0).abs() > 0.05 {
                swings += u32::from(up.is_some());
                (up, turn) = (Some(v > turn), v);
            }
        }
        println!(
            "  {name:22} level {end:.3} after {:.2} s, lowest {:.3}, {swings} swings, triangles at most {worst:.2}, worst CPU {:.1} ms, {holes} bad pictures",
            settled as f64 * FRAME,
            q.iter().copied().fold(1.0, f32::min),
            cpu as f64 / 1e6
        );
    }
}

fn fly(f: &Flight, world: &World, net: Net, cfg: Config, every: u32, args: &Args) -> bool {
    let mut rig = told(cfg, net, world, args);
    rig.pose_bytes = args.num("--poses", 24_000);
    let mut cam = Camera::new(f);
    let warm = rig.settle(cam.pos, 60.0);
    if f.name.starts_with("long") {
        println!(
            "  brain's own memory {:.1} MiB; better far shapes {} pages",
            rig.brain.bytes() as f64 / 1048576.0,
            rig.brain.far_shape_pages()
        );
    }
    rig.brain.forget_history();
    let wire0 = rig.host.wire_bytes;
    let seg0 = rig.host.segment_pages;
    let compiled0 = rig.host.compiled;
    let mut p = Peaks::default();
    let mut windows = [
        Window::new(1),
        Window::new(2),
        Window::new(16),
        Window::new(120),
    ];
    let mut wire = Window::new(120);
    let mut times: Vec<u32> = Vec::with_capacity(200_000);
    let mut holes = 0;
    let mut checked = 0;
    let mut laps = Vec::new();
    let (mut lap_peak, mut lap, mut frames) = (0, 0, 0u32);
    let mut fault = None;
    let (mut split_at, mut split) = (0, None);
    // The page's own lists, if asked for, looking where the flight goes.
    let files = if args.has("--fit") {
        page_files(args)
    } else {
        Vec::new()
    };
    let mut page = Loop::default();
    let mut eye = Eye {
        at: cam.pos,
        yaw: 0.0,
        pitch: -0.3,
        aspect: 3456.0 / 2234.0,
    };
    let (mut overfull, mut least, mut under, mut binds) = (
        0u32,
        (1.0f32, 1.0f32),
        [0u32; 2],
        std::collections::BTreeMap::new(),
    );
    while !cam.done {
        let surface = world.surface(&cam.pos);
        cam.step(surface);
        let before = rig.host.wire_bytes;
        let mut ns = 0;
        rig.frame(cam.pos, cam.vel, cam.jumped, &mut |work| {
            let t = cpu_ns();
            work();
            ns = cpu_ns() - t;
        });
        times.push(ns as u32);
        if !files.is_empty() {
            let flat = cam.vel[0].hypot(cam.vel[2]);
            if flat.max(cam.vel[1].abs()) > 1.0 {
                eye.pitch = cam.vel[1].atan2(flat).clamp(-1.4, 0.3);
                if flat > 1.0 {
                    eye.yaw = (-cam.vel[0]).atan2(-cam.vel[2]);
                }
            }
            eye.at = cam.pos;
            page.frame(&mut rig.brain, &files, &eye, u64::from(frames), 4);
            let (full, list) = page.last.full();
            overfull += u32::from(full > 1.0);
            least = (
                least.0.min(rig.brain.stats.quality),
                least.1.min(rig.brain.quality_of_models()),
            );
            under[0] += u32::from(rig.brain.stats.quality < 0.98);
            under[1] += u32::from(rig.brain.quality_of_models() < 0.98);
            if full > 0.85 {
                *binds.entry(list).or_insert(0u32) += 1;
            }
        }
        frames += 1;
        let s = rig.brain.stats;
        if s.pages_needed > split_at + 200 {
            split_at = s.pages_needed;
            split = Some((
                check::by_step(&rig.brain),
                check::by_kind(&rig.brain, world),
                f64::from(frames) * FRAME,
                surface,
            ));
        }
        p.pages = p.pages.max(s.pages_needed);
        p.resident = p.resident.max(s.pages_needed + s.pages_spare);
        p.tiles = p.tiles.max(s.tiles_needed);
        p.nodes = p.nodes.max(s.nodes);
        p.entries = p.entries.max(s.entries);
        p.easing = p.easing.max(s.easing);
        p.tris = p.tris.max(s.view_tris);
        p.queued = p.queued.max(s.queued);
        p.entry_bytes = p.entry_bytes.max(s.entry_bytes);
        let total = s.copied_bytes + s.entry_bytes + rig.pose_bytes;
        p.total = p.total.max(total);
        p.over += u32::from(total > rig.brain.cfg.frame_bytes);
        (0..7).for_each(|k| p.full[k] = p.full[k].max(s.full[k]));
        p.left = p.left.max(s.cut_left + s.want_left);
        windows
            .iter_mut()
            .for_each(|w| w.add(f64::from(s.copied_bytes) / 1024.0));
        wire.add(rig.host.wire_bytes - before);
        lap_peak = lap_peak.max(s.pages_needed);
        if cam.lap != lap {
            lap = cam.lap;
            laps.push(std::mem::take(&mut lap_peak));
        }
        if frames.is_multiple_of(every) {
            checked += 1;
            if let Err(e) = rig.check().and_then(|()| check::books(&rig.brain)) {
                holes += 1;
                fault.get_or_insert(e);
            }
        }
        if args.has("--timeline") && frames.is_multiple_of(120) {
            println!(
                "    {:5.0} s  high {:6.0}  pages {:6}  tiles {:5}  copied/s {:6.1} MB  late {:4}  quality {:.2}  view {:.2}M  cuts {:5}  entry KB {:4}  full {:.2?}",
                f64::from(frames) * FRAME,
                surface,
                s.pages_needed,
                s.tiles_needed,
                windows[3].sum / 1024.0,
                s.late_pages,
                s.quality,
                s.view_tris / 1e6,
                s.cut_checks,
                s.entry_bytes / 1024,
                s.full
            );
        }
    }
    times.sort_unstable();
    let at = |q: f64| f64::from(times[((times.len() - 1) as f64 * q) as usize]) / 1000.0;
    let mean = times.iter().map(|&t| f64::from(t)).sum::<f64>() / times.len() as f64 / 1000.0;
    let s = rig.brain.stats;
    let sh = rig.brain.shaders.stats;
    let secs = f64::from(frames) * FRAME;
    // Two separate measures of the same thing: a page copied after its deadline, and a group
    // that came on late. If only the first ever fires, the second is broken.
    if s.overdue_pages > 200 && s.late_pages == 0 {
        println!(
            "  WARNING: {} pages were overdue but no group counted as late; don't trust the late count",
            s.overdue_pages
        );
    }
    let ok = holes == 0
        && s.late_pages == 0
        && s.quality_frames == 0
        && sh.late + sh.refused == 0
        && p.pages <= 41_779;
    println!("\n{} — {}", f.name, if ok { "PASS" } else { "FAIL" });
    println!("  {secs:.0} s, {frames} frames; first fill {warm:.1} s");
    println!(
        "  pages needed {} ({:.0}% of 41,779), resident {}; nodes {}, entries {}",
        p.pages,
        f64::from(p.pages) / 417.79,
        p.resident,
        p.nodes,
        p.entries
    );
    if let Some((steps, kinds, when, high)) = split {
        print!("    at {when:.0} s, {high:.0} m from a surface, wanted/drawn:");
        steps
            .iter()
            .enumerate()
            .for_each(|(t, [a, b])| print!(" T{t} {a}/{b}"));
        println!("\n    by kind: {kinds:?}");
    }
    println!(
        "  most full (pages, tiles, nodes, entries, finer lists, texture lists, triangles): {:.2?}",
        p.full
    );
    println!(
        "  tiles {} ({:.0}% of 16,384); triangles in the worst view {:.2}M",
        p.tiles,
        f64::from(p.tiles) / 163.84,
        p.tris / 1e6
    );
    println!(
        "  copied KB a frame: peak {:.0}, over 2 {:.0}, over 16 {:.0}, over 120 {:.0}; entries peak {} KB; with poses {} KB, over the limit in {} frames",
        windows[0].peak,
        windows[1].peak / 2.0,
        windows[2].peak / 16.0,
        windows[3].peak / 120.0,
        p.entry_bytes / 1024,
        p.total / 1024,
        p.over
    );
    println!(
        "  wire {:.1} MB/s, peak second {:.1}; unpacked {:.2}x what was used; asked-to-copied mean {:.0} ms, worst {:.0} ms; least slack {:.2} s; queue {}",
        (rig.host.wire_bytes - wire0) / 1e6 / secs,
        wire.peak / 1e6,
        (rig.host.segment_pages - seg0) as f64
            / f64::from((s.copied_pages + s.copied_tiles).max(1)),
        s.delay_sum * 1000.0 / f64::from((s.copied_pages + s.copied_tiles).max(1)),
        s.delay_max * 1000.0,
        s.slack_min,
        p.queued
    );
    println!(
        "  late: {} pages copied overdue; {} groups for want of pages, {} behind others, {} tiles; worst {:.1} px; margin down to {:.2}; quality down to {:.2} for {} frames; textures down to {:.2}",
        s.overdue_pages,
        s.late_pages,
        s.late_after,
        s.late_tiles,
        s.late_px,
        s.margin_min,
        s.quality_min,
        s.quality_frames,
        s.sharp_min
    );
    println!(
        "  shaders: {} compiled, {} late, {} refused, {} kept, {} live, {} waiting, {} no room",
        rig.host.compiled - compiled0,
        sh.late,
        sh.refused,
        sh.peak_kept,
        sh.peak_live,
        sh.peak_waiting,
        sh.full
    );
    if !files.is_empty() {
        let share = |n: u32| 100.0 * f64::from(n) / f64::from(frames);
        println!(
            "  page: land down to {:.2} ({:.0}% of the time below 1), copies down to {:.2} ({:.0}%); a list too full in {:.1}% of frames; what is over the goal: {binds:?}",
            least.0,
            share(under[0]),
            least.1,
            share(under[1]),
            share(overfull)
        );
    }
    println!(
        "  missing land: {holes} of {checked} frames checked{}",
        fault.map_or(String::new(), |e| format!(" — {e}"))
    );
    println!(
        "  CPU us a frame: mean {mean:.0}, p99 {:.0}, p99.9 {:.0}, worst {:.0}; most work put off {}",
        at(0.99),
        at(0.999),
        at(1.0),
        p.left
    );
    if laps.len() > 1 {
        println!("  peak pages by lap: {laps:?}");
    }
    ok
}

/// A rig that knows what copies cost, if the page's own files are there.
fn told<'w>(cfg: Config, net: Net, world: &'w World, args: &Args) -> Rig<'w> {
    let mut rig = Rig::new(cfg, net, world, args.num("--seed", 7));
    if let Some(path) = args.text("--layout").map(std::path::Path::new) {
        let (shards, _) = layout(&std::fs::read_to_string(path).expect("the layout"));
        for (content, s) in shards.iter().enumerate() {
            let file = std::fs::read(path.with_file_name(s)).expect("a shard");
            let costs = stream::Costs::read(&file).expect("its costs");
            if cfg.seats[stream::seats::MODELS] > 0 {
                rig.host.costs.push(costs); // they come with its tables
            } else {
                rig.brain.set_costs(content as u32, costs);
            }
            let shard = format::Shard::parse(&file).expect("a good shard");
            rig.host
                .near_pages
                .push(shard.tables.pages.iter().map(|e| e.near_page).collect());
        }
    }
    rig
}

/// One pose of a ride: seconds, cell, place, yaw and pitch.
type Pose = [f64; 8];

/// Flies along a scenario of `tools/flight`, with the page's own lists, and tells how detail
/// moves: per second and leg by leg.
/// Stands still with everything there, and says what each page in the pool is there for, at each
/// of the ride's seconds in `--holds a,b,c`.
fn holds(
    world: &World,
    net: Net,
    cfg: Config,
    files: &[PageFile],
    args: &Args,
    at: &dyn Fn(f64) -> (WorldPos, f32, f32),
) {
    for t in args
        .text("--holds")
        .expect("seconds")
        .split(',')
        .map(|t| t.parse().expect("a number"))
    {
        let place = at(t);
        let eye = Eye {
            at: place.0,
            yaw: place.1,
            pitch: place.2,
            aspect: args.num("--picture", 3456.0 / 2234.0),
        };
        let mut rig = told(cfg, net, world, args);
        rig.brain.look(eye.dir());
        let took = rig.settle(eye.at, 90.0);
        let ((h, d), s) = (Counter::holds(&rig.brain, files, &eye), rig.brain.stats);
        let all = h.seen.iter().sum::<u32>() + h.around + h.covered + h.ahead + h.fixed;
        println!(
            "{t:5.1} s, {:.0} m up, {} rows, lead {:.1} s: detail {:.2} and {:.2}, margin {:.2}, {took:.0} s to settle; {h:?}, {all} counted, {} needed; {} clusters and {:.1} M triangles seen",
            place.0.m[1],
            cfg.rows,
            cfg.lead_s,
            s.quality,
            s.models,
            s.margin,
            s.pages_needed,
            d.seen,
            d.triangles as f32 / 1.0e6
        );
    }
}

/// Stands still from the first frame on with nothing loaded, as when the page has just opened, and
/// says when what is near stops being wrong.
fn from_empty(mut rig: Rig, files: &[PageFile], eye: &Eye, step: f32, args: &Args) {
    let mut page = Loop::default();
    rig.step = step.into();
    let every: u64 = args.num("--count", 4);
    let (mut pages, mut near, mut told) = (0, [None; 4], 0.0);
    let mut list = String::new();
    for n in 0..(args.num("--seconds", 40.0) / step) as u64 {
        let t = n as f32 * step;
        page.frame(&mut rig.brain, files, eye, n, every);
        rig.frame(eye.at, [0.0; 3], false, &mut |work| work());
        for a in rig.brain.asks() {
            let kind = if a.tiles {
                "tiles"
            } else if a.near {
                "near"
            } else {
                "pages"
            };
            let first = if a.tiles { a.what } else { a.first_page };
            list += &format!(
                "{t:.3} {kind} {} {} {first} {}\n",
                a.content, a.what, a.pages
            );
        }
        let s = rig.brain.stats;
        pages += s.copied_pages + s.copied_tiles;
        rig.brain.forget_history();
        for (first, px) in near.iter_mut().zip(
            s.near_px
                .into_iter()
                .chain(s.seen_px)
                .zip([4.0, 4.0, 16.0, 16.0]),
        ) {
            // It has to stay so.
            let (px, most) = px;
            *first = if px < most {
                first.or(Some((t, pages)))
            } else {
                None
            };
        }
        let done = s.queued + s.in_flight + s.want_left == 0 && t > 0.5;
        if t >= told || done {
            told += 1.0;
            println!(
                "  {t:5.1} s  {pages} pages and tiles in, {} needed, {} waiting; off by {:.1} px near by, textures {:.1}, {:.1} anywhere; quality {:.2}",
                s.pages_needed + s.tiles_needed,
                s.queued + s.in_flight,
                s.near_px[0],
                s.near_px[1],
                s.seen_px[0],
                s.quality
            );
        }
        if done {
            break;
        }
    }
    for (what, at) in [
        "near shapes less than 4",
        "near textures less than 4",
        "all shapes less than 16",
        "all textures less than 16",
    ]
    .into_iter()
    .zip(near)
    {
        match at {
            Some((t, pages)) => println!("{what} px off after {t:.2} s and {pages} pages"),
            None => println!("{what} px off: never"),
        }
    }
    println!("{:.0} MB over the line", rig.host.wire_bytes / 1.0e6);
    // What was asked for, in order: seconds, kind, file, group, first page (for near pages the
    // bits of `Ask::first_page`), how many.
    if let Some(path) = args.text("--list") {
        std::fs::write(path, list).expect("the list");
    }
}

/// Does the brain know every copy that thins out for one? Stands at many places in one zone of each kind.
fn thinning(world: &World, net: Net, cfg: Config, args: &Args) {
    let files = page_files(args);
    let (shards, _) = layout(
        &std::fs::read_to_string(args.text("--layout").expect("--layout world.json"))
            .expect("the layout"),
    );
    let all = stream::sim::parting::thinning(&files);
    let mut rig = told(cfg, net, world, args);
    println!(
        "zone, batches that thin and their copies, batches with others too, linked, linked and known, others taken for such"
    );
    for (f, name) in shards.iter().enumerate() {
        let own: Vec<_> = all.iter().filter(|(k, _)| k.0 == f as u32).collect();
        let Some(place) = world.places.iter().find(|p| p.content == f as u32) else {
            continue;
        };
        let (mut linked, mut grow) = (
            std::collections::HashSet::new(),
            std::collections::HashSet::new(),
        );
        for k in (0..25).filter(|_| !own.is_empty()) {
            rig.settle(
                place
                    .origin
                    .moved([(k % 5 - 2) as f32 * 100.0, 20.0, (k / 5 - 2) as f32 * 100.0]),
                20.0,
            );
            linked.extend(stream::sim::parting::linked(&rig.brain));
            grow.extend(stream::sim::parting::growing(&rig.brain));
        }
        let count = |of: &std::collections::HashSet<_>| {
            own.iter()
                .filter(|(k, _)| of.contains(*k))
                .fold([0, 0], |[n, c], (_, v)| [n + 1, c + v.0])
        };
        let mixed = own.iter().filter(|(_, v)| !v.1).count();
        let wrong = grow
            .iter()
            .filter(|k| k.0 == f as u32 && !all.contains_key(*k))
            .count();
        println!(
            "THIN {name} {:?} {mixed} {:?} {:?} {wrong}",
            [own.len(), own.iter().map(|(_, v)| v.0).sum()],
            count(&linked),
            count(&grow)
        );
    }
}

/// What changed at once along a ride, by kind of copy, and the worst of it one by one.
fn parted(p: &Parting, files: &[PageFile], args: &Args) {
    let (shards, _) = layout(
        &std::fs::read_to_string(args.text("--layout").expect("--layout world.json"))
            .expect("the layout"),
    );
    let mut kinds: Vec<_> = p.kinds.iter().filter(|k| k.1.1 > 0).collect();
    kinds.sort_unstable_by_key(|k| *k.0);
    println!(
        "zone, model, metres round, way, changes over {} px, worst px, at s, far m, part",
        p.least_px
    );
    for (&(file, model), &(way, _)) in kinds {
        let own = p
            .changes
            .iter()
            .filter(|c| (c.file, c.model) == (file, model));
        let count = own.clone().count();
        if let Some(c) = own.max_by(|a, b| a.px.total_cmp(&b.px)) {
            println!(
                "KIND {} {model} {:.1} {way:?} {count} {:.1} {:.2} {:.0} {:.2} {:?}",
                shards[file as usize],
                Parting::size_of(files, file, model),
                c.px,
                c.t,
                c.far,
                c.part,
                c.leaves
            );
        }
    }
    let mut worst: Vec<_> = p.changes.iter().collect();
    worst.sort_unstable_by(|a, b| b.px.total_cmp(&a.px));
    for c in worst.iter().take(args.num("--most", 40)) {
        println!(
            "CHANGE {:.3} {} cell {} group {} copy {} model {} {:?} {:.1} px part {:.2} at {:.3} {:.3} far {:.0} weight {:.3} before {:.3}",
            c.t,
            shards[c.file as usize],
            c.cell,
            c.group,
            c.copy,
            c.model,
            c.way,
            c.px,
            c.part,
            c.at[0],
            c.at[1],
            c.far,
            c.weight[0],
            c.weight[1]
        );
    }
}

fn ride(world: &World, net: Net, cfg: Config, args: &Args) {
    let text = std::fs::read_to_string(args.text("--ride").expect("--ride scenario.json"))
        .expect("the scenario");
    let rows = text.split("\"poses\":").nth(1).expect("poses");
    let mut poses: Vec<Pose> = Vec::new();
    for row in rows.split('[').skip(2) {
        let row = row.split(']').next().unwrap_or("");
        let v: Vec<f64> = row
            .split(',')
            .filter_map(|n| n.trim().parse().ok())
            .collect();
        poses.push(v.try_into().expect("eight numbers"));
    }
    let files = page_files(args);
    let mut rig = told(cfg, net, world, args);
    let turn = |a: f64, b: f64| {
        (b - a + std::f64::consts::PI).rem_euclid(std::f64::consts::TAU) - std::f64::consts::PI
    };
    let at = |t: f64| {
        let k = poses
            .partition_point(|p| p[0] <= t)
            .clamp(1, poses.len() - 1);
        let (a, b) = (&poses[k - 1], &poses[k]);
        let part = ((t - a[0]) / (b[0] - a[0]).max(1.0e-9)).clamp(0.0, 1.0);
        let pos = |p: &Pose| {
            WorldPos::new(
                p[1] as i32,
                p[2] as i32,
                [p[3] as f32, p[4] as f32, p[5] as f32],
            )
        };
        let way = pos(b).rel(&pos(a));
        (
            pos(a).moved(way.map(|w| w * part as f32)),
            (a[6] + turn(a[6], b[6]) * part) as f32,
            (a[7] + (b[7] - a[7]) * part) as f32,
        )
    };
    let aspect = args.num("--picture", 3456.0 / 2234.0);
    let mut page = Loop::default();
    let step = 1.0 / args.num("--fps", 120.0);
    if args.has("--holds") {
        return holds(world, net, cfg, &files, args, &at);
    }
    let (from, end) = (
        args.num("--from", 0.0),
        args.num("--to", poses[poses.len() - 1][0]),
    );
    let first = at(from);
    if args.has("--from-empty") {
        return from_empty(
            rig,
            &files,
            &Eye {
                at: first.0,
                yaw: first.1,
                pitch: first.2,
                aspect,
            },
            step as f32,
            args,
        );
    }
    rig.brain.look(
        Eye {
            at: first.0,
            yaw: first.1,
            pitch: first.2,
            aspect,
        }
        .dir(),
    );
    rig.settle(first.0, 60.0);
    rig.brain.forget_history();
    rig.step = step;
    rig.pose_bytes = args.num("--poses", 24_000);
    let every: u64 = args.num("--count", 4);
    let mut before = first.0;
    let mut parting = Parting::new(args.num("--least-px", 2.0), args.has("--whole"));
    let picture = args.num("--picture-s", 1.0 / 30.0);
    let mut shot = 0;
    let (line, mut needed) = (rig.host.wire_bytes, 0);
    // Per frame: land, copies, the fullest list, what the brain says it is.
    let mut all: Vec<[f32; 5]> = Vec::new();
    let mut cpu = Vec::new();
    let (mut holes, mut lists) = (0, std::collections::BTreeMap::new());
    // Two seconds at the start, as the page has.
    let mut most = [0u32; 3];
    #[cfg(not(target_os = "macos"))]
    assert!(!args.has("--counters"), "--counters requires macOS");
    #[cfg(target_os = "macos")]
    let meter = args.has("--counters").then(counters::Meter::new);
    #[cfg(target_os = "macos")]
    let mut counts = Vec::new();
    #[cfg(target_os = "macos")]
    if let Some(m) = &meter {
        m.calibration();
        counts.reserve(((end - from + 2.0) / step) as usize);
    }
    for n in 0..((end - from + 2.0) / step) as u64 {
        let t = from + (n as f64 * step - 2.0).max(0.0);
        let (pos, yaw, pitch) = at(t);
        let eye = Eye {
            at: pos,
            yaw,
            pitch,
            aspect,
        };
        page.frame(&mut rig.brain, &files, &eye, n, every);
        let vel = pos.rel(&before).map(|v| v / step as f32);
        before = pos;
        let mut ns = 0;
        #[cfg(target_os = "macos")]
        let mut sample = counters::Sample::default();
        rig.frame(pos, vel, false, &mut |work| {
            let t = cpu_ns();
            #[cfg(target_os = "macos")]
            if let Some(m) = &meter {
                sample = m.measure(work);
            } else {
                work();
            }
            #[cfg(not(target_os = "macos"))]
            work();
            ns = cpu_ns() - t;
        });
        cpu.push(ns);
        if n.is_multiple_of(120) {
            holes += u32::from(rig.check().and_then(|()| check::books(&rig.brain)).is_err());
        }
        if args.has("--parting") && (n as f64 * step - 2.0) >= f64::from(shot) * picture {
            shot += 1;
            parting.look(&rig.brain, &files, &eye, t);
        }
        let s = rig.brain.stats;
        most = [
            most[0].max(s.cut_checks),
            most[1].max(s.cut_left),
            most[2].max(s.want_left),
        ];
        needed = needed.max(s.pages_needed);
        if n as f64 * step < 2.0 {
            continue;
        }
        #[cfg(target_os = "macos")]
        if meter.is_some() {
            counts.push((
                t,
                sample,
                s.cut_checks,
                s.want_checks,
                rig.brain.changed().len(),
                rig.brain.asks().len(),
            ));
        }
        // The limits are nine tenths of the lists.
        let (full, list) = page.last.full_of([
            rig.brain.cfg.view_tris / 96.0 / 0.9,
            rig.brain.cfg.seen_tris / 0.9,
        ]);
        if full > 0.9 {
            *lists.entry(list).or_insert(0u32) += 1;
        }
        all.push([
            s.quality,
            rig.brain.quality_of_models(),
            full,
            s.full[6],
            s.goal,
        ]);
        if args.has("--trace") && all.len().is_multiple_of((0.5 / step) as usize) {
            let d = page.last;
            println!(
                "  {t:5.1} s  {:4.0} m up  land {:.3} goal {:.3} copies {:.3}  real {full:.2} {list}, brain {:.2}, corrected by {:.2?}  land {} copies {} plants {} triangles {:.1} M  pools {:.2?} margin {:.2} waiting {} late {} + {} by {:.1} px  most cuts {}, left {}, wants left {}",
                pos.m[1],
                s.quality,
                s.goal,
                rig.brain.quality_of_models(),
                s.full[6],
                rig.brain.corrected(),
                d.land,
                d.of_copies,
                d.of_plants,
                d.triangles as f32 / 1e6,
                &s.full[..6],
                s.margin,
                s.queued + s.in_flight,
                s.late_pages,
                s.late_after,
                s.late_px,
                most[0],
                most[1],
                most[2]
            );
            most = [0; 3];
            rig.brain.stats.late_px = 0.0;
        }
    }
    if args.has("--parting") {
        return parted(&parting, &files, args);
    }
    #[cfg(target_os = "macos")]
    if meter.is_some() {
        let ride = std::path::Path::new(args.text("--ride").unwrap())
            .file_stem()
            .unwrap()
            .to_string_lossy();
        assert!(
            !ride.contains(char::is_whitespace),
            "use a scenario name without spaces"
        );
        assert!(
            counts.iter().any(|(_, s, ..)| s.instructions != 0),
            "no retired instructions reported"
        );
        for (time, s, cuts, wants, changed, asks) in counts {
            println!(
                "COUNT {ride} {time:.6} {} {} {} {cuts} {wants} {changed} {asks}",
                s.instructions, s.user_ns, s.cycles
            );
        }
        println!("COUNTERS_END {ride} {} {holes}", all.len());
    }
    let second = (1.0 / step) as usize;
    let change = |k: usize| {
        all.windows(second + 1)
            .map(|w| 1.0 - (w[0][k] / w[second][k]).min(w[second][k] / w[0][k]))
            .fold(0.0f32, f32::max)
    };
    let least = |k: usize| all.iter().map(|a| a[k]).fold(f32::MAX, f32::min);
    // A swing: turning back by more than a twentieth.
    let swings = |k: usize| {
        let (mut count, mut turn, mut up) = (0, all[0][k], None);
        for v in all.iter().map(|a| a[k]) {
            if up.is_some() && (if up == Some(true) { v > turn } else { v < turn }) {
                turn = v;
            } else if (v / turn - 1.0).abs() > 0.05 {
                count += u32::from(up.is_some());
                (up, turn) = (Some(v > turn), v);
            }
        }
        count
    };
    let over = all.iter().filter(|a| a[2] > 1.0).count();
    cpu.sort_unstable();
    println!(
        "ride of {:.0} s: land down to {:.3}, at most {:.1}% in a second, {} swings; copies down to {:.3}, at most {:.1}%, {} swings",
        end - from,
        least(0),
        change(0) * 100.0,
        swings(0),
        least(1),
        change(1) * 100.0,
        swings(1)
    );
    println!(
        "  fullest list {:.2}; too full in {:.1}% of frames; over 0.9: {lists:?}; {holes} bad pictures; {} groups late for want of pages, {} behind others; CPU mean {:.2} ms, worst {:.2} ms",
        all.iter().map(|a| a[2]).fold(0.0, f32::max),
        100.0 * over as f64 / all.len() as f64,
        rig.brain.stats.late_pages,
        rig.brain.stats.late_after,
        cpu.iter().sum::<u64>() as f64 / cpu.len() as f64 / 1e6,
        cpu[cpu.len() - 1] as f64 / 1e6
    );
    println!(
        "  line {:.1} MB in flight; {} of the late ones in view, at most {:.1} px wrong; most pages needed {needed}",
        (rig.host.wire_bytes - line) / 1e6,
        rig.brain.stats.late_seen,
        rig.brain.stats.late_px
    );
    if change(0) > 0.0505 || change(1) > 0.0505 || over > 0 || holes > 0 || least(1) < 0.5 {
        println!("  FAIL");
        std::process::exit(1);
    }
    println!("  PASS");
}
