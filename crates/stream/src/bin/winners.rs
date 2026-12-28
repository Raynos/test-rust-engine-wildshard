//! Flies over many different kinds of zone, made of a few real files, with a stand-in for the graphics
//! card's answer: see `sim/eye.rs`. Prints what the pool must hold, what comes late, and how much of the
//! picture is how wrong.
//!
//! winners --files a.wshard,b.wshard --kinds 1000 --slots 26000 --high 30 --speed 100 [--off]

use stream::sim::eye::{Look, WRONG_PX};
use stream::sim::flight::Rig;
use stream::sim::host::Net;
use stream::sim::model::World;
use stream::sim::page::{Eye, PageFile};
use stream::real::RealZone;
use stream::{Config, WorldPos};
use std::collections::VecDeque;
use std::f32::consts::PI;

/// Processor time of this thread, so other work on a shared Mac doesn't count.
fn cpu_ns() -> u64 {
    unsafe extern "C" {
        fn clock_gettime(clock: i32, out: *mut [i64; 2]) -> i32;
    }
    // CLOCK_THREAD_CPUTIME_ID has another number on each system.
    const THREAD_CPUTIME: i32 = if cfg!(target_os = "macos") { 16 } else { 3 };
    let mut t = [0i64; 2];
    // SAFETY: a POSIX call that writes one timespec, two 64-bit numbers on 64-bit macOS and Linux.
    assert_eq!(unsafe { clock_gettime(THREAD_CPUTIME, &mut t) }, 0, "no processor clock");
    t[0] as u64 * 1_000_000_000 + t[1] as u64
}

struct Args(Vec<String>);
impl Args {
    fn text(&self, name: &str) -> Option<&str> {
        self.0.iter().position(|a| a == name).and_then(|i| self.0.get(i + 1)).map(String::as_str)
    }
    fn num<T: std::str::FromStr>(&self, name: &str, or: T) -> T {
        self.text(name).map_or(or, |t| t.parse().ok().unwrap_or_else(|| panic!("{name} needs a number")))
    }
    fn has(&self, name: &str) -> bool {
        self.0.iter().any(|a| a == name)
    }
}

/// Due in this frame, of that picture, and what won.
type Answer = (u32, u32, Vec<(u32, u32)>);

/// The card, its answers on their way, and what was seen of the picture.
struct Card<'a> {
    look: Look,
    files: &'a [PageFile],
    world: &'a World,
    late: VecDeque<Answer>,
    every: u32,
    delay: u32,
    aspect: f32,
    /// Without a card: everything in the view counts as seen, and a margin round it.
    in_view: bool,
    n: u32,
}

impl Card<'_> {
    /// Before the brain's frame: shows the last one's picture, and gives the answers that are due.
    fn frame(&mut self, rig: &mut Rig, at: WorldPos, yaw: f32, pitch: f32) -> bool {
        let eye = Eye { at, yaw, pitch, aspect: self.aspect };
        rig.brain.look(eye.dir());
        self.n += 1;
        let looks = self.n.is_multiple_of(self.every);
        if looks {
            self.look.look(&rig.brain, self.world, self.files, &eye);
            self.late.push_back((self.n + self.delay, rig.brain.frame, self.look.hits.clone()));
        }
        while self.late.front().is_some_and(|l| l.0 <= self.n) {
            let Some((_, frame, hits)) = self.late.pop_front() else { break };
            if self.in_view {
                let edges = stream::sim::page::edges(&eye);
                let sees = |cell: u32, b: &stream::pos::Box3| {
                    let o = self.world.places[cell as usize].origin.rel(&at);
                    let c: [f32; 3] = std::array::from_fn(|k| (b[k] + b[k + 3]) * 0.5 + o[k]);
                    let r = 0.5 * stream::pos::len(std::array::from_fn(|k| b[k + 3] - b[k]));
                    stream::view::sees(&edges, c, r + 0.15 * stream::pos::len(c))
                };
                let all = stream::check::answer(&rig.brain, &sees);
                rig.brain.won(rig.brain.frame, &all);
            } else {
                rig.brain.won(frame, &hits);
            }
            for _ in 0..self.every {
                rig.brain.drawn(self.look.drawn.looked_at() as f32, self.look.drawn.triangles as f32, false);
            }
        }
        looks
    }
}

/// A flight of `tools/flight`: seconds, cell, place, yaw and pitch.
struct Ride(Vec<[f64; 8]>);

impl Ride {
    fn read(path: &str) -> Self {
        let text = std::fs::read_to_string(path).expect("the ride");
        let rows = text.split("\"poses\":").nth(1).expect("poses");
        let pose = |row: &str| -> Vec<f64> { row.split(']').next().unwrap_or("").split(',').filter_map(|n| n.trim().parse().ok()).collect() };
        Self(rows.split('[').skip(2).map(|r| pose(r).try_into().expect("eight numbers")).collect())
    }
    fn at(&self, t: f64) -> (WorldPos, f32, f32) {
        let k = self.0.partition_point(|p| p[0] <= t).clamp(1, self.0.len() - 1);
        let (a, b) = (&self.0[k - 1], &self.0[k]);
        let part = ((t - a[0]) / (b[0] - a[0]).max(1.0e-9)).clamp(0.0, 1.0);
        let pos = |p: &[f64; 8]| WorldPos::new(p[1] as i32, p[2] as i32, [p[3] as f32, p[4] as f32, p[5] as f32]);
        let way = pos(b).rel(&pos(a));
        let turn = (b[6] - a[6] + std::f64::consts::PI).rem_euclid(std::f64::consts::TAU) - std::f64::consts::PI;
        (pos(a).moved(way.map(|w| w * part as f32)), (a[6] + turn * part) as f32, (a[7] + (b[7] - a[7]) * part) as f32)
    }
}

/// Flies it, and tells every so many seconds how it went: detail at least and at the end, the worst pixel,
/// how much of the picture was wrong, and how full everything got.
fn fly(rig: &mut Rig, card: &mut Card, ride: &Ride, each: f64) {
    let end = ride.0[ride.0.len() - 1][0];
    let (second, limit) = ((1.0 / rig.step).round() as usize, rig.brain.cfg.limit_px);
    // Pixels that land and copies are wrong by at their distances, frame by frame.
    let mut times: Vec<(f64, String)> = Vec::new();
    let (mut all, mut first, mut line) = (Vec::<[f32; 2]>::new(), 0, rig.host.wire_bytes);
    let (mut before, mut told) = (ride.at(0.0).0, 0.0);
    let mut pace = stream::check::Pace::default();
    let mut came = std::collections::HashMap::<(u32, u32), [f64; 2]>::new();
    let (mut low, mut wrong, mut looks, mut worst, mut full, mut slow) = ([1.0f32; 2], [0.0f32; 4], 0.0f32, 0.0f32, [0.0f32; 7], 0.0f64);
    for n in 1..=(end / rig.step) as u64 {
        let t = n as f64 * rig.step;
        let (at, yaw, pitch) = ride.at(t);
        if card.frame(rig, at, yaw, pitch) {
            looks += 1.0;
            (0..4).for_each(|k| wrong[k] += card.look.wrong[k]);
            worst = worst.max(card.look.worst);
        }
        let vel = at.rel(&before).map(|v| v / rig.step as f32);
        before = at;
        let mut took = 0.0;
        rig.frame(at, vel, false, &mut |work| {
            let t = cpu_ns();
            work();
            took = (cpu_ns() - t) as f64 / 1e6;
        });
        slow = slow.max(took);
        pace.look(&rig.brain, rig.step as f32);
        for (which, d, px, w) in pace.which.drain(..) {
            println!("STEP {t:.2} s: {which:?}, {d:.0} m away, {px:.0} px in all, weight {w:.3?}");
        }
        if std::env::var_os("BATCHES").is_some() {
            for b in stream::check::batches(&rig.brain) {
                let h = came.entry(b.which).or_insert([f64::NAN; 2]);
                if let (Some(px), true) = (b.step_px, b.seen) {
                    println!(
                        "BATCH {t:.2} s: {:?}, {:.0} m away, takes over at {:.0} m, due {:.2} s ago, loaded {:.2} s ago, its copies differ by {px:.1} px",
                        b.which, b.away, b.due_at, t - h[0], t - h[1]
                    );
                }
                h[0] = if b.away >= b.due_at || b.on { f64::NAN } else { t.min(h[0]) };
                h[1] = if b.loaded { t.min(h[1]) } else { f64::NAN };
            }
        }
        let s = rig.brain.stats;
        if std::env::var_os("FRAMES").is_some() {
            println!("FRAME {took:.3} {} {} {} {} {} {} {} {} {}", s.work[0], s.work[1], s.work[2], s.work[3], rig.brain.changed().len(), rig.brain.copies().len(), s.easing, s.queued, s.work[4]);
        }
        times.push((took, format!("{took:.1} ms at {t:.2} s: {} cuts, {} wants, {} looked at, {} counted, {} changed, {} copied in", s.work[0], s.work[1], s.work[2], s.work[3], rig.brain.changed().len(), rig.brain.copies().len())));
        low = [low[0].min(s.quality), low[1].min(s.models)];
        all.push([limit / s.quality, limit / s.models]);
        (0..7).for_each(|k| full[k] = full[k].max(s.full[k]));
        if n.is_multiple_of(60) && let Err(e) = rig.check() {
            println!("  BAD PICTURE: {e}");
        }
        if t - told >= each || t + rig.step > end {
            let speed = stream::pos::len(vel);
            let change = [0, 1].map(|k| (first.max(second)..all.len()).map(|i| (all[i][k] - all[i - second][k]).abs()).fold(0.0, f32::max));
            let mb = (rig.host.wire_bytes - line) / 1e6;
            (first, line) = (all.len(), rig.host.wire_bytes);
            println!(
                "RIDE {t:4.0} s, {:4.0} m, {speed:3.0} m/s: goal {:.2}, land {:.2} (least {:.2}), copies {:.2} ({:.2}), margin {:.2}, under way {} of {}, waiting {}, outside -{:.1}, changed by {change:.2?} px in a second, {mb:.0} MB, wrong {}, worst {worst:.0} px, full {:.0?}, slowest {slow:.1} ms",
                at.m[1], s.goal, s.quality, low[0], s.models, low[1], s.margin, s.in_flight, s.under_way_most, s.queued, s.behind, percent(wrong.map(|w| w / looks.max(1.0))), full.map(|f| f * 100.0)
            );
            told = t;
            (low, wrong, looks, worst, full, slow) = ([1.0; 2], [0.0; 4], 0.0, 0.0, [0.0; 7], 0.0);
        }
    }
    // A swing: turning back by more than a twentieth.
    let swings = [0, 1].map(|k| {
        let (mut count, mut turn, mut up) = (0, all[0][k], None);
        for v in all.iter().map(|a| a[k]) {
            if up.is_some_and(|up| up == (v > turn)) {
                turn = v;
            } else if (v / turn - 1.0).abs() > 0.05 {
                count += u32::from(up.is_some());
                (up, turn) = (Some(v > turn), v);
            }
        }
        count
    });
    println!("RIDE late: groups changed by at most {:.1} px a second, batches of copies by {:.1}; {} of {} batches came or went with a step, {} at once; crowns grew by {:.1} times what is allowed, {} slides came into view half way, detail of copies went by at most {:.4?} halvings in a frame on the card and in the cut", pace.most[0], pace.most[1], pace.steps[0], pace.steps[1], rig.brain.stats.parted_at_once, pace.growth, pace.half, pace.shift);
    println!("RIDE over: land and copies turned back {swings:?} times");
    times.sort_by(|a, b| b.0.total_cmp(&a.0));
    let part = |p: f64| times[(times.len() as f64 * p) as usize].0;
    println!("RIDE frames: middle {:.2} ms, one in 100 over {:.1}, one in 1000 over {:.1}; the longest:", part(0.5), part(0.01), part(0.001));
    times.iter().take(8).for_each(|t| println!("RIDE   {}", t.1));
}

fn percent(w: [f32; 4]) -> String {
    let all: Vec<String> = w.iter().map(|w| format!("{:.1}", w * 100.0)).collect();
    all.join("/")
}

fn main() {
    let args = Args(std::env::args().skip(1).collect());
    // Either files, scattered, or a world as `tools/world` laid it out.
    let laid = args.text("--layout").map(|p| (std::path::Path::new(p), std::fs::read_to_string(p).expect("the layout")));
    let shards: Vec<String> = match &laid {
        Some((path, text)) => {
            let list = text.split("\"shards\":").nth(1).and_then(|t| t.split(']').next()).expect("a list of shards");
            list.split('"').skip(1).step_by(2).map(|s| path.with_file_name(s).to_string_lossy().into_owned()).collect()
        }
        None => args.text("--files").expect("--files a.wshard,b.wshard").split(',').map(str::to_owned).collect(),
    };
    let names: Vec<&str> = shards.iter().map(String::as_str).collect();
    let raw: Vec<Vec<u8>> = names.iter().map(|p| std::fs::read(p).unwrap_or_else(|e| panic!("{p}: {e}"))).collect();
    let files: Vec<PageFile> = raw.iter().map(|f| PageFile::read_with(f, true).expect("a good file")).collect();
    let zones = raw.iter().map(|f| RealZone::read(f).expect("a good file")).collect();
    let told: Vec<_> = raw
        .iter()
        .map(|f| {
            let costs = stream::Costs::read(f).expect("its costs");
            let stands = stream::nearest::Stands::of(&format::Shard::parse(f).expect("a good shard"), &costs, &|_, _| None);
            if args.has("--owners") {
                let shard = format::Shard::parse(f).expect("a good shard");
                println!("parts, by the nearest copy, movers: {:?}, clumps {}", stands.told(&shard), costs.clumps.len());
                shard.movers.iter().take(6).for_each(|m| println!("  {:?} {:?}", m.swept_min, m.swept_max));
            }
            (costs, stands)
        })
        .collect();
    // Where the near pages lie in each file, or each would cost a whole segment.
    let of = |f: &Vec<u8>| format::Shard::parse(f).expect("a good shard").tables.pages.iter().map(|e| e.near_page).collect();
    let near_pages: Vec<Vec<u32>> = raw.iter().map(of).collect();
    if args.has("--sizes") {
        for (f, name) in raw.iter().zip(&names) {
            let shard = format::Shard::parse(f).expect("a good shard");
            println!("SIZE {}: {} pages in the file", name.rsplit('/').next().unwrap_or(name), shard.tables.pages.len());
        }
    }
    drop(raw);
    let mut world = match &laid {
        Some((_, text)) => {
            let number = |t: &str| t.trim_start().split(|c: char| !c.is_ascii_digit()).next()?.parse().ok();
            let cells: Vec<u32> = text.split("\"shard\":").skip(1).map(|t| number(t).expect("a shard's number")).collect();
            World::from_layout(zones, &cells)
        }
        None => World::from_files(40, 81, zones, false),
    };
    let kinds: usize = args.num("--kinds", 1000);
    if laid.is_none() && kinds < world.zones.len() {
        world.zones.truncate(kinds);
        // Scattered, so that the same kind never stands near itself.
        world.places.iter_mut().for_each(|p| p.content = (p.content * 31) % kinds as u32);
    }
    let file_of: Vec<u32> = world.zones.iter().map(|z| z.real.expect("a real file")).collect();
    let mut cfg = Config::laptop();
    // The page's three sizes, as crates/gpu/src/rows.rs has them: pages, tiles, triangles in view.
    let (slots, tiles, triangles) = match args.text("--size") {
        Some("large") => (49_152, 13_312, 12_150_000.0),
        Some("middle") => (32_000, 12_288, 7_431_782.0),
        Some("small") => (24_000, 8_192, 4_285_848.0),
        _ => (26_000, cfg.tile_slots, 20.2e6),
    };
    (cfg.tile_slots, cfg.tile_limit) = (tiles, tiles / 100 * 85);
    cfg.page_slots = args.num("--slots", slots);
    cfg.page_limit = args.num("--pages", cfg.page_slots / 100 * 85);
    cfg.rows = args.num("--rows", 1117.0);
    cfg.aspect = args.num("--aspect", 1.5397);
    cfg.view_tris = args.num("--view-tris", 33_973_862.0);
    cfg.seen_tris = args.num("--seen-tris", triangles);
    cfg.entries = args.num("--entries", 172_032);
    cfg.tex_chunks = args.num("--tex-chunks", 131_072);
    cfg.kid_chunks = args.num("--kid-chunks", cfg.kid_chunks);
    cfg.lead_s = args.num("--lead", cfg.lead_s);
    cfg.lists_drop = true;
    cfg.view_first = args.has("--view-first");
    cfg.slice_ns = args.num("--slice", 0);
    cfg.back_px_per_s = args.num("--back", 0.0);
    cfg.late_px_per_s = args.num("--late-px", cfg.late_px_per_s);
    cfg.late_most_s[0] = args.num("--late-most", cfg.late_most_s[0]);
    cfg.far_first = args.num("--far-first", cfg.far_first);
    if args.has("--full") {
        cfg.sabotage = stream::Sabotage::BeginAtFull;
    }
    cfg.winners = !args.has("--off") && !cfg.view_first;
    let mut net = Net::local();
    net.bytes_per_s = args.num("--mb-s", net.bytes_per_s / 1.0e6) * 1.0e6;
    net.latency_s = args.num("--answer", net.latency_s);
    // 16 for today's files; 1 for the new ones, where each group is packed by itself.
    net.segment = args.num("--segment", net.segment);
    let (high, speed): (f32, f32) = (args.num("--high", 30.0), args.num("--speed", 100.0));
    println!("{} kinds from {} files, {} slots, {} rows, {high} m up, {speed} m/s, winners {}", world.zones.len(), names.len(), cfg.page_slots, cfg.rows, if cfg.view_first { "by the view" } else if cfg.winners { "on" } else { "OFF" });

    let mut rig = Rig::new(cfg, net, &world, 7);
    rig.host.near_pages = world.zones.iter().map(|z| near_pages[z.real.expect("a real file") as usize].clone()).collect();
    rig.step = 1.0 / args.num("--fps", 60.0);
    for (content, z) in world.zones.iter().enumerate() {
        let (costs, stands) = &told[z.real.expect("a real file") as usize];
        rig.brain.set_costs(content as u32, costs.clone());
        // Without this a part of a model counts by one box round all its copies.
        if args.has("--nearest") {
            rig.brain.set_stands(content as u32, stands.clone());
        }
    }
    let mut card = Card {
        look: Look::new(cfg.rows, cfg.aspect, file_of),
        files: &files,
        world: &world,
        late: VecDeque::new(),
        every: args.num("--every", 2),
        delay: args.num("--delay", 4),
        aspect: cfg.aspect,
        in_view: args.has("--in-view"),
        n: 0,
    };
    let ground = |at: &WorldPos| world.zones[world.places[((at.cell[1] + 40) * 81 + at.cell[0] + 40) as usize].content as usize].kind.base;
    let mut at = WorldPos::new(args.num("--cell-x", 0), args.num("--cell-z", 0), [30.0, 0.0, 20.0]);
    // Or the nearest zone made of this file.
    if let Some(name) = args.text("--zone") {
        let of = |p: &stream::meta::Placement| names[world.zones[p.content as usize].real.expect("a real file") as usize].contains(name);
        let near = world.places.iter().filter(|p| of(p)).min_by_key(|p| p.origin.cell[0].abs().max(p.origin.cell[1].abs())).expect("a file with that name");
        at.cell = near.origin.cell;
        // Three metres from one of its copies of models, by its number of a thousand.
        if let Some(n) = args.text("--beside") {
            let all = files[world.zones[near.content as usize].real.expect("a real file") as usize].stands();
            let s = all[n.parse::<usize>().expect("a number") * all.len() / 1000];
            at.m = [s[0] + 3.0, s[1] + 2.0, s[2]];
        }
    }
    if !args.has("--beside") {
        at.m[1] = ground(&at) + high;
    }
    // Or this place in it, its own metres.
    if let Some(spot) = args.text("--spot") {
        let m: Vec<f32> = spot.split(',').map(|n| n.parse().expect("--spot x,y,z")).collect();
        at.m = [m[0], m[1], m[2]];
    }
    let (mut yaw, mut pitch) = (args.num("--yaw", -1.4f32), args.num("--pitch", -0.1f32));
    let ride = args.text("--ride").map(Ride::read);
    if let Some(r) = &ride {
        (at, yaw, pitch) = r.at(0.0);
    }
    let say = |rig: &Rig, card: &Card| {
        let s = &rig.brain.stats;
        format!(
            "lacks {:?} near {} want {:.1} px{}, rough {:.1} %, near {:.0?} seen {:.0?}; pages {:5} ({:.0}%), tiles {:5}, spare {:?}, detail {:.2} and {:.2}, margin {:.2}, outside -{:.1}, sharp {:.2}, waiting {:4}, cancelled {:5}, full: pages, tiles, nodes, entries, finer, textures, view {:.0?}; wrong by over {WRONG_PX:?} px: {} %, worst {:.0} px",
            stream::check::near_lacks(&rig.brain),
            stream::check::near_held(&rig.brain),
            rig.brain.wanted_px(),
            if rig.brain.fit_to_fly() { ", fit" } else { "" },
            s.rough * 100.0,
            s.near_px,
            s.seen_px,
            s.pages_needed,
            s.pages_needed as f32 / rig.brain.cfg.page_limit as f32 * 100.0,
            s.tiles_needed,
            [s.pages_spare, s.tiles_spare],
            s.quality,
            s.models,
            s.margin,
            s.behind,
            s.sharp,
            s.queued + s.in_flight,
            s.cancelled,
            s.full.map(|f| f * 100.0),
            percent(card.look.wrong),
            card.look.worst
        )
    };
    if args.has("--follow") {
        rig.brain.line_brings(net.bytes_per_s as f32, (net.latency_s + net.jitter_s) as f32);
    }
    let trace = args.has("--trace");
    let slow = args.text("--slow").map(|t| t.parse::<f32>().expect("--slow times"));
    let settle = |rig: &mut Rig, card: &mut Card, yaw: f32, most: f64| {
        let (from, mut quiet, mut looked) = (rig.now, 0, 0);
        // The megabytes after which the picture never got worse than so again.
        let mut good = [f64::INFINITY; 5];
        let (mut fit, mut near) = (None, None);
        // The detail by half seconds, the best so far, and how far it fell from that at most.
        let (mut told, mut best, mut fell, mut sharp) = (Vec::new(), 0.0f32, 1.0f32, None);
        // From when one may go on: pictures looked at, and those with a hole, where neither a group nor anything coarser stands.
        let (mut seen, mut holes, mut why) = (0, 0, String::new());
        while rig.now - from < most && quiet < 90 {
            looked += u32::from(card.frame(rig, at, yaw, pitch));
            if looked > 1 {
                let [missing, _] = stream::check::tiles_of_winners(&rig.brain);
                for (k, g) in good.iter_mut().enumerate() {
                    let fine = if k < 4 { card.look.wrong[k] < 0.01 } else { missing == 0 };
                    *g = if fine { g.min(rig.host.wire_bytes / 1e6) } else { f64::INFINITY };
                }
            }
            if fit.is_none() && rig.now - from > 3.5 * rig.step && rig.brain.fit_to_fly() {
                let look = &card.look;
                fit = Some(format!("fit to fly after {:.2} s, coarsest there {:.1} px, and {:.0} MB, with {} % wrong, worst {:.0} px", rig.now - from, rig.brain.coarsest_near(30.0), rig.host.wire_bytes / 1e6, percent(look.wrong), look.worst));
            }
            let looks = ((rig.now - from) / rig.step) as u64;
            if near.is_none() && rig.now - from > 3.5 * rig.step && rig.brain.stands_near(30.0) {
                let look = &card.look;
                near = Some(format!("stands within 30 m after {:.2} s, coarsest there {:.1} px, and {:.0} MB, with {} % wrong, worst {:.0} px", rig.now - from, rig.brain.coarsest_near(30.0), rig.host.wire_bytes / 1e6, percent(look.wrong), look.worst));
            }
            rig.frame(at, [0.0; 3], rig.now == from, &mut |f| f());
            // A processor so many times slower than a laptop's fast core.
            if let Some(times) = slow {
                let took = rig.brain.reckons_ns() * times;
                rig.brain.took(took);
            }
            if (fit.is_some() || near.is_some()) && looks.is_multiple_of(if rig.now - from < 10.0 { 6 } else { 20 }) {
                seen += 1;
                if let Err(e) = rig.check() {
                    holes += 1;
                    why = e;
                }
            }
            let s = &rig.brain.stats;
            (best, fell) = (best.max(s.quality), fell.min(s.quality / best.max(s.quality)));
            let t = rig.now - from;
            if told.len() as f64 * 0.5 < t {
                told.push(format!("{:.3}/{:.0}/{}/{:.0}", s.quality, card.look.worst, s.queued + s.in_flight, rig.brain.coarsest_near(30.0)));
                if near.is_none() && matches!(told.len(), 3 | 5 | 9 | 17 | 33) {
                    println!("LACKS {t:.1} {}", rig.brain.lacks_near_by(30.0));
                }
            }
            sharp = if card.look.wrong[1] < 0.02 && t > 0.1 { sharp.or(Some(t)) } else { None };
            if trace && (((rig.now - from) / rig.step) as u32).is_multiple_of(args.num("--each", 60)) {
                println!("  {:4.1} s, frame: {}", rig.now - from, say(rig, card));
                if args.has("--wanting") {
                    let [cell, group] = card.look.missing;
                    stream::check::why_not(&rig.brain, cell, group).iter().for_each(|l| println!("    frame: {l}"));
                }
                println!("    frame: {:.1} MB so far; pages of winners, other seen, ladder, near, spare; tiles of pictures, skies, winners, other seen, ladder, spare: {:?}", rig.host.wire_bytes / 1e6, stream::check::held_for(&rig.brain));
            }
            quiet = if s.queued + s.in_flight + s.easing + s.cut_left + s.want_left == 0 && !rig.brain.is_still_low() { quiet + 1 } else { 0 };
        }
        println!("  frame: {}", fit.unwrap_or_default());
        println!("  frame: {}", near.unwrap_or_default());
        println!("HOLES {holes} of {seen} {why}");
        println!("ARRIVED rest after {:.1} s at {:.3}, fell to {fell:.3} of the best, sharp after {:.1} s; detail/worst px/waiting/coarsest within 30 m each half second: {}", rig.now - from, rig.brain.stats.quality, sharp.unwrap_or(f64::NAN), told.join(" "));
        println!("  frame: less than 1% of the picture over {WRONG_PX:?} px wrong after {:.0?} MB, and all its textures there after {:.0}", &good[..4], good[4]);
        rig.now - from
    };
    // Kinds that the page would call too large, by a part of their file's name.
    for (content, z) in world.zones.iter().enumerate() {
        let name = names[z.real.expect("a real file") as usize];
        if args.text("--large").is_some_and(|l| l.split(',').any(|l| name.contains(l))) {
            rig.brain.is_too_large(content as u32, true);
        }
    }
    // Rests in another zone first, and jumps here from there.
    if let Some(name) = args.text("--from") {
        let of = |p: &stream::meta::Placement| names[world.zones[p.content as usize].real.expect("a real file") as usize].contains(name);
        let other = world.places.iter().filter(|p| of(p)).min_by_key(|p| p.origin.cell[0].abs().max(p.origin.cell[1].abs())).expect("a file with that name");
        let mut there = WorldPos::new(other.origin.cell[0], other.origin.cell[1], [30.0, 0.0, 20.0]);
        there.m[1] = ground(&there) + 10.0;
        for f in 0..(12.0 / rig.step) as u32 {
            card.frame(&mut rig, there, yaw, pitch);
            rig.frame(there, [0.0; 3], f == 0, &mut |w| w());
        }
    }
    let took = settle(&mut rig, &mut card, yaw, args.num("--settle", 30.0));
    println!("still for {took:.1} s: {}; {:.1} MB came, {:.1} of it tiles, for {} pages; {} hits", say(&rig, &card), rig.host.wire_bytes / 1e6, rig.host.tile_bytes / 1e6, rig.brain.stats.copied_pages, card.look.hits.len());
    if let Err(e) = rig.check() {
        println!("  BAD PICTURE: {e}");
    }
    if args.has("--idle") {
        let mut sum = [0u32; 3];
        for ([cell, group, pages], finer) in stream::check::standing(&rig.brain) {
            let file = &files[world.zones[world.places[cell as usize].content as usize].real.expect("a real file") as usize];
            let idle = file.idle_pages(group, &finer);
            sum = [sum[0] + pages, sum[1] + idle, sum[2] + if idle == pages { idle } else { 0 }];
        }
        println!("  frame: want {} entries of groups, {} of them draw nothing, {} belong to groups that draw nothing at all", sum[0], sum[1], sum[2]);
    }
    if args.has("--owners") {
        // By zone: pages held, of these in view, and those of shapes that lie wholly below a height.
        let edges = stream::sim::page::edges(&Eye { at, yaw, pitch, aspect: cfg.aspect });
        let deep: f32 = args.num("--below", -5.0);
        let mut by: std::collections::BTreeMap<(i32, i32, u32), [u32; 4]> = std::collections::BTreeMap::new();
        for ([_, _, _], [cell, _, pages], bx) in stream::check::held_by(&rig.brain) {
            let place = &world.places[cell as usize];
            let from = at.rel(&place.origin);
            let c: [f32; 3] = std::array::from_fn(|k| (bx[k] + bx[k + 3]) / 2.0 - from[k]);
            let r = (0..3).map(|k| (bx[k + 3] - bx[k]) / 2.0).fold(0.0f32, |a, h| a + h * h).sqrt();
            let (seen, below) = (stream::view::sees(&edges, c, r), bx[4] < deep);
            let e = by.entry((place.origin.cell[0], place.origin.cell[1], place.content)).or_default();
            for (e, on) in e.iter_mut().zip([true, seen, below, below && seen]) {
                *e += if on { pages } else { 0 };
            }
        }
        let mut by: Vec<_> = by.into_iter().collect();
        by.sort_by_key(|b| std::cmp::Reverse(b.1[0]));
        let all = by.iter().fold([0; 4], |a, b| std::array::from_fn(|k| a[k] + b.1[k]));
        println!("  frame: want {} near pages, shaders to {:.0} m", stream::check::near_held(&rig.brain), rig.brain.live_reach());
        println!("  frame: want pages held, in view, below {deep} m, below and in view: {all:?} in {} zones", by.len());
        by.iter().take(14).for_each(|((x, z, kind), n)| println!("  frame: want kind {kind} at {x},{z}: {n:?}"));
    }
    if args.has("--copies") {
        let edges = stream::sim::page::edges(&Eye { at, yaw, pitch, aspect: cfg.aspect });
        let reach = cfg.reach();
        let mut sums: std::collections::BTreeMap<String, u32> = std::collections::BTreeMap::new();
        for ([_, seen, on], [cell, group, pages], _) in stream::check::held_by(&rig.brain) {
            let place = &world.places[cell as usize];
            let file = &files[world.zones[place.content as usize].real.expect("a real file") as usize];
            let best = file.best_copy(group, at.rel(&place.origin), reach, &|c, r| stream::view::sees(&edges, c, r + 0.15 * stream::pos::len(c)));
            let of = |x: f32| if x >= 1.0 { "needed" } else if x >= 0.6 { "at 0.6 not" } else if x >= 0.36 { "nearly" } else { "far off" };
            let what = best.map_or("land".to_string(), |[all, view]| format!("copies {}, in view {}", of(all), of(view)));
            let clump = file.best_clump(group, at.rel(&place.origin), reach).map_or("", |c| if c >= 1.0 { ", clump needed" } else { ", clump not" });
            // How far the ladder could take it, by the nearest copy and by the nearest clump.
            if let (Some([copy, _]), Some(clump)) = (best, file.best_clump(group, at.rel(&place.origin), reach)) {
                let r = file.error_of(group) * reach;
                let least = if r <= 15.0 { r } else { 15.0 * (r / 15.0).powf(0.415) } / r;
                let of = |x: f32| if 1.0 / x <= least { "0 always" } else if x >= 3.3 { "1 at 0.3" } else if x >= 1.67 { "2 at 0.6" } else if x >= 1.0 { "3 at 1.0" } else { "4 never" };
                *sums.entry(format!("Z by copy {}", of(copy))).or_default() += pages;
                *sums.entry(format!("Z by clump {}", of(clump))).or_default() += pages;
            }
            *sums.entry(format!("{} {} {what}{clump}", if seen { "seen" } else { "unseen" }, if on { "on" } else { "off" })).or_default() += pages;
        }
        sums.iter().for_each(|(k, v)| println!("  frame: want {v:6} pages {k}"));
    }
    if args.has("--tiles") {
        for (z, name) in world.real.iter().zip(&names) {
            let mut by: std::collections::BTreeMap<u32, u32> = std::collections::BTreeMap::new();
            z.tex(z.info.top.group).iter().for_each(|t| *by.entry(t.reach.min(1.0e9) as u32).or_default() += t.count());
            println!("  frame: tiles that hang on the first group of {}, by reach: {by:?}; its own reach {:.0}", name.rsplit('/').next().unwrap_or(name), z.info.top.error * cfg.reach());
        }
        println!("  frame: tiles by step: pictures, seen, unseen: {:?}", stream::check::tiles_by_step(&rig.brain));
    }
    if let Some(r) = ride.as_ref().filter(|_| !args.has("--turn")) {
        rig.brain.forget_history();
        fly(&mut rig, &mut card, r, args.num("--each", 1.0));
        return;
    }
    if args.has("--turn") {
        for (name, yaw, frames) in [("a quarter", yaw + PI * 0.5, 180), ("half round from there", yaw + PI * 1.5, 180), ("and back", yaw + PI * 0.5, 120)] {
            let before = rig.host.wire_bytes;
            let (mut near, flips) = ([0; 2], rig.brain.stats.near_flips);
            for f in 1..=frames {
                card.every = 1;
                card.frame(&mut rig, at, yaw, pitch);
                rig.frame(at, [0.0; 3], false, &mut |f| f());
                let lacks = stream::check::near_lacks(&rig.brain)[0];
                near = [near[0].max(lacks), near[1] + u32::from(lacks > 0)];
                if [1, 3, 6, 12, 18, 30, 60, 120, 180].contains(&f) {
                    println!("  {name}, frame {f:3}: {}; {:.1} MB", say(&rig, &card), (rig.host.wire_bytes - before) / 1e6);
                }
                if let Err(e) = rig.check() {
                    println!("  BAD PICTURE: {e}");
                    break;
                }
            }
            println!("  {name}: at most {} pages in view lacked their near pages, in {} frames; {} changed their look", near[0], near[1], rig.brain.stats.near_flips - flips);
        }
        return;
    }
    rig.brain.forget_history();
    let (seconds, before) = (args.num("--seconds", 8.0), rig.host.wire_bytes);
    // A little aside, so that it doesn't follow an edge between zones.
    let way = [-yaw.sin(), 0.0, -yaw.cos()];
    let (mut sum, mut looks, mut most, mut low, mut bad) = ([0.0f32; 4], 0.0f32, 0, 1.0f32, 0);
    let (mut cpu, mut cpu_most, mut frames) = (0.0f64, 0.0f64, 0);
    let mut second = 0;
    let mut slow: Vec<(f64, String)> = Vec::new();
    for f in 0..(seconds / rig.step) as u32 {
        let by = speed * rig.step as f32;
        at = at.moved(way.map(|w| w * by));
        let want = ground(&at) + high;
        at.m[1] += (want - at.m[1]).clamp(-by * 0.5, by * 0.5);
        if card.frame(&mut rig, at, yaw, pitch) {
            looks += 1.0;
            (0..4).for_each(|k| sum[k] += card.look.wrong[k]);
        }
        let mut took = 0.0;
        rig.frame(at, way.map(|w| w * speed), false, &mut |work| {
            let t = cpu_ns();
            work();
            took = (cpu_ns() - t) as f64 * 1e-9;
        });
        (cpu, cpu_most, frames) = (cpu + took, cpu_most.max(took), frames + 1);
        let b = &rig.brain.stats;
        slow.push((took, format!("frame {f}: {:.1} ms; {} queued, {} on the way, {} sliding, {} to cut, {} to want, {} nodes", took * 1e3, b.queued, b.in_flight, b.easing, b.cut_left, b.want_left, b.nodes)));
        most = most.max(rig.brain.stats.pages_needed);
        low = low.min(rig.brain.stats.quality);
        if f % 30 == 0 && let Err(e) = rig.check() {
            bad += 1;
            println!("  BAD PICTURE: {e}");
        }
        if (f as f64 * rig.step) as u32 != second {
            second += 1;
            println!("  {second:2} s: {}", say(&rig, &card));
        }
    }
    slow.sort_by(|a, b| b.0.total_cmp(&a.0));
    println!("  frame: longest: {:?}; one in a hundred over {:.1} ms", slow.iter().take(4).map(|s| &s.1).collect::<Vec<_>>(), slow[slow.len() / 100].0 * 1e3);
    let s = &rig.brain.stats;
    println!(
        "FLOWN: at most {most} pages ({:.0}% of what may be used), detail down to {low:.2}; {:.1} MB/s; late groups {} and {} after, {} of them in view, at most {:.0} px; overdue pages {}; wrong by over {WRONG_PX:?} px: {} % of the picture on average; bad pictures {bad}; CPU {:.2} ms, at most {:.1}",
        most as f32 / cfg.page_limit as f32 * 100.0,
        (rig.host.wire_bytes - before) / 1e6 / seconds,
        s.late_pages,
        s.late_after,
        s.late_seen,
        s.late_px,
        s.overdue_pages,
        percent(sum.map(|s| s / looks.max(1.0))),
        cpu / f64::from(frames) * 1e3,
        cpu_most * 1e3
    );
}
