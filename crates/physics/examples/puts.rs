//! Where whoever falls past all ground is put back to, with all the ground there and with ground that comes late:
//! `cargo run --release -p physics --example puts -- zone.wshard`. One line for each start, `PUT`.
//!
//! SEED=hex COUNT=n: starts drawn at random, each one at a place of its own. It begins with the fall itself: a place in the air, a
//! speed and a key that is held until they are put back all come from the seed, and so does how long ground has been arriving by
//! then. A start whose fall ends on ground is drawn again. LATE=fall: what the walker needs on its way down is always there, so
//! that it falls to the same spot as with all the ground there. All else comes as over a far line, six pages every third of a second.
//! LIST=file: these instead, a line `x,y,z wx,wz how` each, how: air, run or jump, for 40 s or until they are put back.
//! LATE=all: nothing is there when they begin, not even what they need, and they wait for it.
//! After that nobody presses a key for AFTER seconds, 30 without it. STEPS=1: what the walker's own steps take, in
//! processor time, on a Mac only (THREADS=1 then, 4 without it).
//! TRACE=1: each half second, and each time that they are put back.

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Wish};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

#[path = "zone/beside.rs"]
mod beside;
#[allow(dead_code)] // Nothing moves here.
mod zone;

const DT: f32 = 1.0 / 60.0;
/// How far round somebody the page loads the ground.
const AROUND: f32 = 150.0;
/// So many steps lie between two loads that arrive late: a third of a second.
const LOAD: u32 = 20;

#[derive(Clone, Copy, PartialEq)]
enum Late {
    /// All the ground is there.
    No,
    /// What the fall itself needs is there, the rest comes late.
    Fall,
    /// All comes late.
    All,
}

#[derive(Clone, Copy)]
struct Start {
    n: usize,
    at: Vec3,
    velocity: Vec3,
    way: Vec3,
    how: &'static str,
    /// For so many seconds ground has been arriving when they begin.
    head: f32,
}

struct Eye<'a> {
    near: &'a [Near],
    touch: Touch,
    pages: &'a [Box<[u32; SLOT]>],
    tables: &'a [u8],
}
impl Eye<'_> {
    fn give(&mut self, asks: &[Ask]) {
        for a in asks {
            match *a {
                Ask::Tables { zone } => self.touch.put_tables(zone, self.tables),
                Ask::Page { zone, page } => self.touch.put_page(zone, page, Some(&self.pages[page as usize][..])),
            }
        }
    }
    /// Only what a box so wide may touch on its way.
    fn bring(&mut self, from: Vec3, way: Vec3, wide: Vec3) {
        let mut asks = [Ask::Tables { zone: 0 }; 16];
        while !self.touch.has(self.near, from, way, wide) {
            let n = match self.touch.plan_tables(self.near, from, &mut asks) {
                0 => self.touch.plan_way(self.near, [from, way, wide], &mut asks),
                n => n,
            };
            if n == 0 {
                // A piece of it is under way, and nobody asks twice. It comes now, and what comes later is laid aside.
                self.touch.forget_asked();
            }
            self.give(&asks[..n]);
        }
    }
    /// All round, as far as the page does it.
    fn load(&mut self, at: Vec3, velocity: Vec3) {
        let (mut asks, mut quiet) = ([Ask::Tables { zone: 0 }; 16], 0);
        for _ in 0..2000 {
            let n = self.touch.plan_round(self.near, at, velocity, AROUND, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            self.give(&asks[..n]);
            if quiet == self.near.len() {
                return;
            }
        }
        println!("NEVER ENDS: the ground round {at}");
    }
    /// What the walker's next step touches.
    fn needs(&mut self, w: &Walker) {
        let (at, wide, down) = w.needs();
        self.bring(w.feet(), Vec3::Y * -4.5, Vec3::new(2.5, 3.0, 2.5));
        self.bring(at, Vec3::Y * -down, Vec3::splat(wide + 1.0));
    }
    /// The six pages the page would ask for next: what they wait for, what lies below whoever falls, then all round.
    fn asks(&mut self, w: &Walker) -> Vec<Ask> {
        let (at, wide, down) = w.needs();
        let mut asks = [Ask::Tables { zone: 0 }; 6];
        let mut n = self.touch.plan_tables(self.near, at, &mut asks);
        n += self.touch.plan_here(self.near, at, wide, down, &mut asks[n..]);
        if let Some(needs) = w.looks_for() {
            n += self.touch.plan_way(self.near, needs, &mut asks[n..]);
        }
        if w.stands_on().is_none() {
            n += self.touch.plan_here(self.near, at, wide, 300.0, &mut asks[n..]);
        }
        // The page asks every frame and so comes to each of its nine places.
        for _ in 0..9 {
            if n < 6 {
                n += self.touch.plan_round(self.near, w.feet(), w.velocity(), AROUND, &mut asks[n..]);
            }
        }
        asks[..n].to_vec()
    }
    /// The highest floor of a column on which a person has room.
    fn floor(&mut self, x: f32, z: f32) -> Option<f32> {
        let mut y = 160.0;
        while y > -160.0 {
            let at = Vec3::new(x, y, z);
            self.bring(at, Vec3::Y * -4.5, Vec3::new(2.5, 3.0, 2.5));
            let Some(h) = self.touch.sweep(self.near, &Body::ball(0.05), at, Vec3::Y * -4.0) else {
                y -= 4.0;
                continue;
            };
            let feet = at - Vec3::Y * (4.0 * h.part + 0.05);
            if h.part > 0.0 && h.normal.y > 0.6 {
                self.bring(feet, Vec3::Y * -4.5, Vec3::new(2.5, 3.0, 2.5));
                let mid = feet + Vec3::Y * (TALL * 0.5 + 0.03);
                if self.touch.out_of(self.near, &Body::capsule(0.29, TALL), mid).length() < 0.02 {
                    return Some(feet.y);
                }
            }
            y = feet.y - 0.3;
        }
        None
    }
}

/// SplitMix64: numbers from 0 to 1, each start and each try has its own.
struct Dice(u64);
impl Dice {
    fn of(seed: u64, n: u64, attempt: u64) -> Dice {
        Dice(seed ^ n.wrapping_mul(0xa076_1d64_78bd_642f) ^ attempt.wrapping_mul(0xe703_7ed1_a0b4_28db))
    }
    fn roll(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let z = (self.0 ^ (self.0 >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        let z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        ((z ^ (z >> 31)) >> 40) as f32 / (1u64 << 24) as f32
    }
}

/// Processor time of this thread in milliseconds: what else the Mac does isn't in it.
fn own_ms() -> f64 {
    #[repr(C)]
    struct Time {
        secs: i64,
        nanos: i64,
    }
    unsafe extern "C" {
        fn clock_gettime(clock: i32, to: *mut Time) -> i32;
    }
    let mut t = Time { secs: 0, nanos: 0 };
    // SAFETY: it only writes this one struct. 16 is a thread's processor time on macOS.
    unsafe { clock_gettime(16, &mut t) };
    t.secs as f64 * 1e3 + t.nanos as f64 / 1e6
}

fn spot(p: Vec3) -> String {
    format!("{:.2},{:.2},{:.2}", p.x, p.y, p.z)
}

/// One start from its first step to its last. None: nobody had to put them back, and `only_falls` asks for those who had to be.
fn goes(e: &mut Eye, s: Start, late: Late, after: f32, only_falls: bool, steps: bool, trace: bool) -> Option<String> {
    let mut w = Walker::new(s.at + Vec3::Y * EYES, s.velocity);
    let (mut asked, mut coming): (Vec<Ask>, Vec<Ask>) = (vec![], vec![]);
    if late != Late::No {
        for _ in 0..(s.head / DT / LOAD as f32) as u32 {
            let asks = e.asks(&w);
            e.give(&asks);
        }
    }
    let (mut first, mut stood, mut still, mut hangs) = (None, None, 0u32, 0u32);
    let (mut worst, mut all, mut over) = ((0.0_f64, 0u32, false), 0.0_f64, 0u32);
    let mut say = String::new();
    let (mut keys, mut k) = ((40.0 / DT) as u32, 0u32);
    while k < keys + (after / DT) as u32 {
        let (was, before) = (w, w.counts.rescued + w.counts.freed);
        let falls = first.is_none();
        let wish = if k < keys { s.way } else { Vec3::ZERO };
        let jump = s.how == "jump" && k < keys && k.is_multiple_of(45);
        if late == Late::No {
            let (at, wide, down) = w.needs();
            if k.is_multiple_of(30) || !e.touch.ready(e.near, at, wide, down) {
                e.load(w.feet(), w.velocity());
            }
            e.needs(&w);
            // It may look for ground further down than the page loads all round.
            while let Some([from, way, wide]) = w.looks_for().filter(|l| !e.touch.has(e.near, l[0], l[1], l[2])) {
                e.bring(from, way, wide);
            }
        } else {
            // What was asked for a third of a second ago is there now.
            if k.is_multiple_of(LOAD) {
                e.give(&coming);
                coming = std::mem::take(&mut asked);
                asked = e.asks(&w);
            }
            if late == Late::Fall && falls {
                e.needs(&w);
            }
        }
        let began = own_ms();
        w.go(&e.touch, e.near, Wish { way: wish, run: true, jump, look: wish, ..Default::default() }, DT);
        let took = own_ms() - began;
        let put = w.counts.rescued + w.counts.freed > before;
        k += 1;
        let secs = k as f32 * DT;
        all += took;
        over += (took > 8.0) as u32;
        if took > worst.0 {
            worst = (took, k, put);
        }
        if w.stands_on().is_some() {
            still = 0;
            stood = stood.or(Some(secs));
        } else {
            stood = None;
            still = if w.feet().distance(was.feet()) < 0.0005 { still + 1 } else { 0 };
            hangs = hangs.max(still);
        }
        if trace && (put || k.is_multiple_of(30)) {
            let looks = w.looks_for().map(|l| format!("{} down {:.1}", spot(l[0]), l[1].y));
            say += &format!("TRACE {secs:.2} {} {} {} {} looks {looks:?} {w:?}\n", spot(was.feet()), if put { "PUT BACK TO" } else { "to" }, spot(w.feet()), if w.stands_on().is_some() { "stands" } else { "in the air" });
        }
        if first.is_none() && put {
            let by = if w.counts.freed > 0 { "freed" } else { "rescued" };
            first = Some(format!("{by} at {secs:.2} from {} to {}", spot(was.feet()), spot(w.feet())));
            keys = keys.min(k);
        }
        // They came down on ground, or only on foot would they still get away.
        if only_falls && first.is_none() && (w.stands_on().is_some() || k == keys) {
            return None;
        }
    }
    let end = w.feet();
    e.bring(end, Vec3::Y * -4.5, Vec3::new(2.5, 3.0, 2.5));
    e.load(end, Vec3::ZERO);
    let inside = e.touch.inside(e.near, end + Vec3::Y * TALL * 0.5);
    say += &format!(
        "PUT {} {} way {:.3},{:.3} {} speed {} head {:.2} | {} | back {} stands {} since {} ends {} inside {} lost {} hung {:.2}",
        s.n,
        spot(s.at),
        s.way.x,
        s.way.z,
        s.how,
        spot(s.velocity),
        s.head,
        first.unwrap_or("never".into()),
        w.counts.rescued + w.counts.freed,
        w.stands_on().is_some() as u8,
        stood.map_or("never".into(), |t: f32| format!("{t:.2}")),
        spot(end),
        inside as u8,
        w.is_lost() as u8,
        hangs as f32 * DT
    );
    if steps {
        say += &format!("\nSTEP {} {:.1},{:.1} {} | slowest {:.3} ms in step {} put back {} | over 8 ms {over} | all {all:.1} ms in {k}", spot(s.at), s.way.x, s.way.z, s.how, worst.0, worst.1, worst.2 as u8);
    }
    Some(say)
}

/// A start of the seed: in the air, 20 to 400 m over the highest floor there or over nought, up to 12 m/s to any side and up to
/// 40 m/s down, one in five without a key.
fn draw(e: &mut Eye, seed: u64, n: usize, attempt: u64) -> Start {
    let mut dice = Dice::of(seed, n as u64, attempt);
    let (x, z) = (dice.roll() * 480.0 - 240.0, dice.roll() * 480.0 - 240.0);
    let y = e.floor(x, z).unwrap_or(0.0) + 20.0 + dice.roll() * 380.0;
    let side = |a: f32| Vec3::new((a * std::f32::consts::TAU).cos(), 0.0, (a * std::f32::consts::TAU).sin());
    let velocity = side(dice.roll()) * dice.roll() * 12.0 - Vec3::Y * dice.roll() * 40.0;
    let key = side(dice.roll());
    let way = if dice.roll() < 0.2 { Vec3::ZERO } else { key };
    Start { n, at: Vec3::new(x, y, z), velocity, way, how: "air", head: dice.roll() * 10.0 }
}

/// `x,y,z wx,wz how`. The sides are told with one digit, so 0.7,0.7 is as long as 1,0 again.
fn read(n: usize, line: &str) -> Start {
    let parts: Vec<&str> = line.split_whitespace().collect();
    let numbers = |s: &str| s.split(',').map(|n| n.parse().expect("a number")).collect::<Vec<f32>>();
    let (at, way) = (numbers(parts[0]), numbers(parts[1]));
    let how = match parts[2] {
        "jump" => "jump",
        "run" => "run",
        _ => "air",
    };
    Start { n, at: Vec3::from_slice(&at), velocity: Vec3::ZERO, way: Vec3::new(way[0], 0.0, way[1]).normalize_or_zero(), how, head: 0.0 }
}

fn main() {
    let path = std::env::args().nth(1).expect("a .wshard");
    let set = |name: &str| std::env::var(name).ok();
    let file = zone::Zone::open(&path);
    let solid = file.solid();
    let pages: Vec<Box<[u32; SLOT]>> = (0..file.pages.len())
        .map(|p| {
            let mut page = Box::new([0u32; SLOT]);
            solid.unpack(p, &file.pages[p], &mut page).expect("a page");
            page
        })
        .collect();
    let mut near: Vec<Near> = (-1..=1).flat_map(|x| (-1..=1).map(move |z| Near { zone: 0, at: Vec3::new(x as f32, 0.0, z as f32) * format::GROUND_CELL })).collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let late = match set("LATE").as_deref() {
        None => Late::No,
        Some("fall") => Late::Fall,
        Some("all") => Late::All,
        Some(other) => panic!("LATE is fall or all, not {other}"),
    };
    let after: f32 = set("AFTER").map_or(30.0, |n| n.parse().expect("seconds"));
    let (steps, trace) = (set("STEPS").is_some(), set("TRACE").is_some());
    let list: Option<Vec<Start>> = set("LIST").map(|p| std::fs::read_to_string(p).expect("the starts").lines().enumerate().map(|(n, l)| read(n, l)).collect());
    let seed = set("SEED").map(|s| u64::from_str_radix(&s, 16).expect("a seed"));
    let count = list.as_ref().map_or_else(|| set("COUNT").expect("COUNT or LIST").parse().expect("a number"), |l| l.len());
    let (next, drawn, told) = (AtomicUsize::new(0), AtomicUsize::new(0), Mutex::new(vec![]));
    let threads: usize = set("THREADS").map_or(4, |n| n.parse().expect("a number"));
    std::thread::scope(|t| {
        for _ in 0..threads {
            t.spawn(|| {
                let fresh = || {
                    let mut touch = Touch::new();
                    beside::put(&mut touch, 0, &path);
                    Eye { near: &near, touch, pages: &pages, tables: file.tables() }
                };
                loop {
                    let n = next.fetch_add(1, Ordering::Relaxed);
                    if n >= count {
                        return;
                    }
                    let say = if let Some(l) = &list {
                        goes(&mut fresh(), l[n], late, after, false, steps, trace).expect("all are told")
                    } else {
                        let seed = seed.expect("SEED or LIST");
                        (0..)
                            .find_map(|attempt| {
                                drawn.fetch_add(1, Ordering::Relaxed);
                                let start = draw(&mut fresh(), seed, n, attempt);
                                goes(&mut fresh(), start, late, after, true, steps, trace).map(|s| format!("{s} try {attempt}"))
                            })
                            .expect("a fall")
                    };
                    told.lock().unwrap().push((n, say));
                }
            });
        }
    });
    let mut all = told.into_inner().unwrap();
    all.sort();
    all.iter().for_each(|(_, l)| println!("{l}"));
    println!("ALL {} starts, {} drawn", all.len(), drawn.into_inner());
}
