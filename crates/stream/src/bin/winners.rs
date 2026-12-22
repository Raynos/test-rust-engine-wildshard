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

fn percent(w: [f32; 4]) -> String {
    let all: Vec<String> = w.iter().map(|w| format!("{:.1}", w * 100.0)).collect();
    all.join("/")
}

fn main() {
    let args = Args(std::env::args().skip(1).collect());
    let names: Vec<&str> = args.text("--files").expect("--files a.wshard,b.wshard").split(',').collect();
    let raw: Vec<Vec<u8>> = names.iter().map(|p| std::fs::read(p).unwrap_or_else(|e| panic!("{p}: {e}"))).collect();
    let files: Vec<PageFile> = raw.iter().map(|f| PageFile::read_with(f, true).expect("a good file")).collect();
    let zones = raw.iter().map(|f| RealZone::read(f).expect("a good file")).collect();
    drop(raw);
    let mut world = World::from_files(40, 81, zones, false);
    let kinds: usize = args.num("--kinds", 1000);
    if kinds < world.zones.len() {
        world.zones.truncate(kinds);
        // Scattered, so that the same kind never stands near itself.
        world.places.iter_mut().for_each(|p| p.content = (p.content * 31) % kinds as u32);
    }
    let file_of: Vec<u32> = world.zones.iter().map(|z| z.real.expect("a real file")).collect();
    let mut cfg = Config::laptop();
    cfg.page_slots = args.num("--slots", 26_000);
    cfg.page_limit = args.num("--pages", cfg.page_slots / 100 * 85);
    cfg.rows = args.num("--rows", 1117.0);
    cfg.aspect = args.num("--aspect", 1.5397);
    cfg.view_tris = args.num("--view-tris", 33_973_862.0);
    cfg.seen_tris = args.num("--seen-tris", 20.2e6);
    cfg.entries = args.num("--entries", 196_608);
    cfg.tex_chunks = args.num("--tex-chunks", 131_072);
    cfg.kid_chunks = args.num("--kid-chunks", cfg.kid_chunks);
    cfg.lead_s = args.num("--lead", cfg.lead_s);
    cfg.lists_drop = true;
    cfg.winners = !args.has("--off");
    let mut net = Net::local();
    net.bytes_per_s = args.num("--mb-s", net.bytes_per_s / 1.0e6) * 1.0e6;
    net.latency_s = args.num("--answer", net.latency_s);
    // 16 for today's files; 1 for the new ones, where each group is packed by itself.
    net.segment = args.num("--segment", net.segment);
    let (high, speed): (f32, f32) = (args.num("--high", 30.0), args.num("--speed", 100.0));
    println!("{} kinds from {} files, {} slots, {} rows, {high} m up, {speed} m/s, winners {}", world.zones.len(), names.len(), cfg.page_slots, cfg.rows, if args.has("--off") { "OFF" } else { "on" });

    let mut rig = Rig::new(cfg, net, &world, 7);
    rig.step = 1.0 / args.num("--fps", 60.0);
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
    let (yaw, pitch) = (args.num("--yaw", -1.4f32), args.num("--pitch", -0.1f32));
    let say = |rig: &Rig, card: &Card| {
        let s = &rig.brain.stats;
        format!(
            "want {:.1} px{}, rough {:.1} %, near {:.0?} seen {:.0?}; pages {:5} ({:.0}%), tiles {:5}, spare {:?}, detail {:.2} and {:.2}, sharp {:.2}, waiting {:4}, cancelled {:5}, nodes {:5}; wrong by over {WRONG_PX:?} px: {} %, worst {:.0} px",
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
            s.sharp,
            s.queued + s.in_flight,
            s.cancelled,
            s.nodes,
            percent(card.look.wrong),
            card.look.worst
        )
    };
    if args.has("--follow") {
        rig.brain.line_brings(net.bytes_per_s as f32, (net.latency_s + net.jitter_s) as f32);
    }
    let trace = args.has("--trace");
    let settle = |rig: &mut Rig, card: &mut Card, yaw: f32, most: f64| {
        let (from, mut quiet, mut looked) = (rig.now, 0, 0);
        // The megabytes after which the picture never got worse than so again.
        let mut good = [f64::INFINITY; 5];
        let mut fit = None;
        while rig.now - from < most && quiet < 90 {
            looked += u32::from(card.frame(rig, at, yaw, pitch));
            if looked > 1 {
                let [missing, _] = stream::check::tiles_of_winners(&rig.brain);
                for (k, g) in good.iter_mut().enumerate() {
                    let fine = if k < 4 { card.look.wrong[k] < 0.01 } else { missing == 0 };
                    *g = if fine { g.min(rig.host.wire_bytes / 1e6) } else { f64::INFINITY };
                }
            }
            if fit.is_none() && rig.brain.fit_to_fly() {
                let look = &card.look;
                fit = Some(format!("fit to fly after {:.1} s and {:.0} MB, with {} % wrong, worst {:.0} px", rig.now - from, rig.host.wire_bytes / 1e6, percent(look.wrong), look.worst));
            }
            rig.frame(at, [0.0; 3], looked == 0 && quiet == 0 && rig.now == from, &mut |f| f());
            let s = &rig.brain.stats;
            if trace && (((rig.now - from) / rig.step) as u32).is_multiple_of(args.num("--each", 60)) {
                println!("  {:4.1} s, frame: {}", rig.now - from, say(rig, card));
                if args.has("--wanting") {
                    let [cell, group] = card.look.missing;
                    stream::check::why_not(&rig.brain, cell, group).iter().for_each(|l| println!("    frame: {l}"));
                }
                println!("    frame: {:.1} MB so far; pages of winners, other seen, ladder, near, spare; tiles of pictures, skies, winners, other seen, ladder, spare: {:?}", rig.host.wire_bytes / 1e6, stream::check::held_for(&rig.brain));
            }
            quiet = if s.queued + s.in_flight + s.easing + s.cut_left + s.want_left == 0 { quiet + 1 } else { 0 };
        }
        println!("  frame: {}", fit.unwrap_or_default());
        println!("  frame: less than 1% of the picture over {WRONG_PX:?} px wrong after {:.0?} MB, and all its textures there after {:.0}", &good[..4], good[4]);
        rig.now - from
    };
    let took = settle(&mut rig, &mut card, yaw, args.num("--settle", 30.0));
    println!("still for {took:.1} s: {}; {:.1} MB came, {:.1} of it tiles, for {} pages; {} hits", say(&rig, &card), rig.host.wire_bytes / 1e6, rig.host.tile_bytes / 1e6, rig.brain.stats.copied_pages, card.look.hits.len());
    if let Err(e) = rig.check() {
        println!("  BAD PICTURE: {e}");
    }
    if args.has("--tiles") {
        for (z, name) in world.real.iter().zip(&names) {
            let mut by: std::collections::BTreeMap<u32, u32> = std::collections::BTreeMap::new();
            z.tex(z.info.top.group).iter().for_each(|t| *by.entry(t.reach.min(1.0e9) as u32).or_default() += t.count());
            println!("  frame: tiles that hang on the first group of {}, by reach: {by:?}; its own reach {:.0}", name.rsplit('/').next().unwrap_or(name), z.info.top.error * cfg.reach());
        }
        println!("  frame: tiles by step: pictures, seen, unseen: {:?}", stream::check::tiles_by_step(&rig.brain));
    }
    if args.has("--turn") {
        for (name, yaw, frames) in [("turned round", yaw + std::f32::consts::PI, 180), ("and back", yaw, 120)] {
            let before = rig.host.wire_bytes;
            for f in 1..=frames {
                card.every = 1;
                card.frame(&mut rig, at, yaw, pitch);
                rig.frame(at, [0.0; 3], false, &mut |f| f());
                if [1, 2, 3, 5, 10, 20, 40, 80, 120, 180].contains(&f) {
                    println!("  {name}, frame {f:3}: {}; {:.1} MB", say(&rig, &card), (rig.host.wire_bytes - before) / 1e6);
                }
                if let Err(e) = rig.check() {
                    println!("  BAD PICTURE: {e}");
                    break;
                }
            }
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
            let t = std::time::Instant::now();
            work();
            took = t.elapsed().as_secs_f64();
        });
        (cpu, cpu_most, frames) = (cpu + took, cpu_most.max(took), frames + 1);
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
