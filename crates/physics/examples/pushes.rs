//! Puts people in the way of everything that moves in a zone, and counts who is pushed through something solid:
//! `cargo run --release -p physics --example pushes -- zone.wshard zone.carries [tries of each, 500; 0 is the cases only]`
//!
//! They stand, walk or jump where it comes to, or run into its way at the last moment, and in three of five tries the
//! page stands still for a while just before it comes. The ball that looks for what they went through is 5 cm thick
//! and meets a surface from both sides: a line slips through the gaps of a track bed. First come the cases of
//! `CURED`, which nobody may go through again, and of `KNOWN`, which still do. It fails if anybody else does.

mod zone;

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, Carries, EYES, Near, TALL, Touch, Walker, Wish};
use std::f32::consts::TAU;
use zone::Zone;

const DT: f32 = 1.0 / 60.0;
const HERE: Near = Near {
    zone: 0,
    at: Vec3::ZERO,
};
/// How they come into its way, and for how many seconds the page stands still before.
const PAUSES: [(&str, f64); 5] = [
    ("no pause", 0.0),
    ("runs into its way", 0.0),
    ("0.3 s", 0.3),
    ("2 s", 2.0),
    ("60 s", 60.0),
];
const LATE: usize = 1;
const HOWS: [&str; 3] = ["stands", "walks", "jumps"];

/// A mover, when it comes, one of `PAUSES`, one of `HOWS`, where they start, and which way they look in radians.
type Case = (&'static str, f64, usize, usize, [f32; 3], f32);

/// In a town with trains. Without a pause they dropped 0.6 to 2.1 m through the track bed in one step.
const CURED: &[Case] = &[
    (
        "train-5-coach",
        1056.3513983665216,
        0,
        1,
        [-155.26944, -229.38063, 171.11356],
        2.2355793,
    ),
    (
        "train-5-coach",
        1054.4162575169294,
        0,
        1,
        [-154.85945, -229.38454, 144.54378],
        2.2348278,
    ),
    (
        "train-4-flatcar",
        1059.2485373032732,
        0,
        0,
        [-123.74198, -229.53062, 205.4422],
        4.0213766,
    ),
    (
        "train-2-tender",
        1028.7129517919884,
        1,
        1,
        [31.818943, -229.23062, -47.098415],
        3.9204745,
    ),
    (
        "train-7-flatcar",
        1017.2560810138912,
        0,
        1,
        [207.3657, -229.38454, -46.783493],
        4.3879557,
    ),
    (
        "train-6-boxcar",
        1055.7849371758903,
        0,
        1,
        [-154.1165, -229.38454, 142.77742],
        4.7258906,
    ),
    (
        "train-7-flatcar",
        1086.6138616796934,
        0,
        1,
        [181.32156, -229.38454, 197.45522],
        4.593597,
    ),
    (
        "train-7-flatcar",
        1020.2335408731569,
        0,
        0,
        [180.64006, -229.38063, -71.943146],
        4.5658307,
    ),
    (
        "train-4-flatcar",
        1076.984433808012,
        0,
        1,
        [99.44557, -229.53062, 224.90207],
        0.23822168,
    ),
    (
        "train-4-flatcar",
        1016.3047777448583,
        0,
        0,
        [193.1664, -229.53062, -64.19457],
        2.9773474,
    ),
    (
        "train-6-boxcar",
        1011.6314796164525,
        0,
        2,
        [227.07079, -229.38454, 12.53316],
        2.9355147,
    ),
    (
        "train-6-boxcar",
        1022.0737350875143,
        0,
        0,
        [147.9678, -229.38063, -83.56692],
        2.505566,
    ),
    (
        "train-6-boxcar",
        1066.496153666455,
        0,
        1,
        [-60.346523, -229.53062, 225.45868],
        0.19612896,
    ),
    (
        "train-7-flatcar",
        1004.229642583472,
        0,
        1,
        [225.36584, -229.38454, 117.22404],
        3.613737,
    ),
    (
        "train-8-caboose",
        1012.8860776451029,
        0,
        0,
        [227.6718, -229.38454, 18.923042],
        5.32488,
    ),
    (
        "train-7-flatcar",
        1012.4028668038836,
        1,
        0,
        [227.55641, -229.23062, 13.30419],
        1.3027849,
    ),
    (
        "train-5-coach",
        1088.301843515087,
        0,
        1,
        [206.97896, -229.38454, 169.13614],
        6.2239227,
    ),
    (
        "train-8-caboose",
        1079.0745129566612,
        0,
        1,
        [77.89157, -229.38454, 226.64685],
        2.8932807,
    ),
    (
        "train-5-coach",
        1006.9398337429784,
        0,
        2,
        [229.92145, -229.38454, 64.898796],
        5.772062,
    ),
    (
        "train-8-caboose",
        1067.9679255882775,
        0,
        0,
        [-61.23247, -229.38454, 224.35553],
        4.904156,
    ),
    (
        "train-7-flatcar",
        1019.6037248009852,
        0,
        1,
        [189.05904, -229.38063, -66.89342],
        1.293147,
    ),
    (
        "train-8-caboose",
        1082.0801210202699,
        1,
        1,
        [115.34334, -229.23062, 222.56343],
        6.11493,
    ),
    (
        "train-7-flatcar",
        1035.9007478654994,
        0,
        1,
        [2.9132743, -229.38454, -20.20935],
        3.1085317,
    ),
];
/// In the same town. Nobody has cured these yet.
const KNOWN: &[Case] = &[
    (
        "train-8-caboose",
        1080.9354434433199,
        1,
        1,
        [103.22425, -229.23062, 228.49295],
        4.2788115,
    ),
    (
        "train-8-caboose",
        1002.6231545124401,
        4,
        0,
        [218.50703, -229.38454, 148.325],
        4.5164275,
    ),
    (
        "train-7-flatcar",
        1068.4528715927781,
        1,
        2,
        [-52.46668, -229.08453, 229.40834],
        5.4020166,
    ),
];

struct Try {
    mover: usize,
    seconds: f64,
    pause: usize,
    how: usize,
    feet: Vec3,
    looks: f32,
}

struct World<'a> {
    touch: Touch,
    /// The same without what moves.
    still: Touch,
    solid: Solid<'a>,
    zone: &'a Zone,
    page: Box<[u32; SLOT]>,
}

/// What came of a try: the step in which they went through something, if they weren't carried then, whether they came
/// at its front, and whether they were put back.
struct Went {
    through: Option<([Vec3; 2], bool)>,
    put: bool,
}

impl World<'_> {
    fn fetch(&mut self, at: Vec3) {
        for touch in [&mut self.touch, &mut self.still] {
            let mut asks = [Ask::Tables { zone: 0 }; 8];
            loop {
                let n = touch.plan(&[HERE], at, Vec3::ZERO, &mut asks);
                if n == 0 {
                    break;
                }
                for a in &asks[..n] {
                    match *a {
                        Ask::Tables { zone } => touch.put_tables(zone, self.zone.tables()),
                        Ask::Page { zone, page: p } => {
                            let stored = &self.zone.pages[p as usize];
                            let page = self.solid.unpack(p as usize, stored, &mut self.page);
                            page.expect("a page");
                            touch.put_page(zone, p, Some(&self.page[..]));
                        }
                    }
                }
            }
        }
    }

    fn runs(&mut self, t: &Try) -> Went {
        let pause = PAUSES[t.pause].1;
        let mut now = t.seconds - pause - if pause > 0.0 { 0.2 } else { 1.5 };
        let way = Vec3::new(t.looks.cos(), 0.0, t.looks.sin());
        let slim = Body::ball(0.05);
        let mut w = Walker::new(t.feet + Vec3::Y * EYES, Vec3::ZERO);
        let (mut through, mut n) = (None, 0);
        while now < t.seconds + 3.0 {
            let step = if pause > 0.0 && n == 12 {
                pause
            } else {
                DT as f64
            };
            (now, n) = (now + step, n + 1);
            self.touch.set_time(now);
            self.fetch(w.feet());
            let (was, rode, put) = (w.feet(), w.rides_along(), w.counts);
            let (goes, run, jump) = match (t.pause == LATE, HOWS[t.how]) {
                (true, _) => (n > 50, true, n == 75),
                (_, how) => (how == "walks", false, how == "jumps" && n % 50 == 5),
            };
            let wish = Wish {
                way: if goes { way } else { Vec3::ZERO },
                run,
                jump,
                ..Default::default()
            };
            w.go(&self.touch, &[HERE], wish, step as f32);
            if w.counts.rescued + w.counts.freed != put.rescued + put.freed {
                continue;
            }
            let [a, b] = [was, w.feet()].map(|p| p + Vec3::Y * 0.9);
            if through.is_none() && a.distance(b) > 0.01 {
                let meets = |a: Vec3, b: Vec3| self.still.sweep(&[HERE], &slim, a, b - a).is_some();
                let front = meets(a, b);
                if front || meets(b, a) {
                    through = Some((rode, [was, w.feet()], front));
                }
            }
        }
        Went {
            through: through.filter(|t| !t.0).map(|t| (t.1, t.2)),
            put: w.counts.rescued + w.counts.freed > 0,
        }
    }
}

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
}

/// A place on solid ground in the volume that it comes to, or beside its way for who is late.
fn start(world: &mut World, rng: &mut Rng, mover: usize, pause: usize) -> Option<Try> {
    let (_, period, _, [min, max]) = world.touch.carries(0)?.list(0.0)[mover].clone();
    let seconds = 1000.0 + period as f64 * rng.next() as f64;
    let how = (rng.next() * 3.0) as usize % 3;
    let pose = world.touch.carries(0)?.list(seconds)[mover].2;
    let x = min.x + (max.x - min.x) * rng.next();
    let from = Vec3::new(x, max.y, min.z + (max.z - min.z) * rng.next());
    let from = pose.pos + pose.turn * from;
    let stops = PAUSES[pause].1;
    let begins = seconds - stops - if stops > 0.0 { 0.2 } else { 1.5 };
    world.touch.set_time(begins);
    world.fetch(from);
    let down = Vec3::Y * -(max.y - min.y + 2.0);
    let h = (world.still).sweep(&[HERE], &Body::ball(0.25), from, down)?;
    let mut feet = Vec3::new(from.x, h.point.y + 0.01, from.z);
    let looks = rng.next() * TAU;
    if pause == LATE {
        feet -= Vec3::new(looks.cos(), 0.0, looks.sin()) * 3.0;
        feet.y += 0.3;
    }
    world.fetch(feet);
    let middle = feet + Vec3::Y * (TALL * 0.5);
    let out = world
        .touch
        .out_of(&[HERE], &Body::capsule(0.3, TALL), middle);
    let inside = world.touch.inside(&[HERE], feet + Vec3::Y * 0.9);
    (h.normal.y >= 0.8 && out.length() <= 0.02 && !inside).then_some(Try {
        mover,
        seconds,
        pause,
        how,
        feet,
        looks,
    })
}

/// Of so many tries: through something from its front, from behind, and put back.
type Sums = [[u32; 4]; PAUSES.len()];

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let zone = Zone::open(&args[0]);
    let text = std::fs::read_to_string(&args[1]).expect("its .carries");
    let most: usize = args
        .get(2)
        .map_or(500, |n| n.parse().expect("a number of tries"));
    let world = || {
        let mut carries = Carries::read(&text).expect("what carries people");
        carries.tie(&zone.movers, &zone.clip_keys);
        let (mut touch, still) = (Touch::new(), Touch::new());
        touch.put_carries(0, carries);
        World {
            touch,
            still,
            solid: zone.solid(),
            zone: &zone,
            page: Box::new([0; SLOT]),
        }
    };
    let first = world();
    let list = first.touch.carries(0).expect("its movers").list(0.0);
    let names: Vec<&str> = list.iter().map(|m| m.0.as_str()).collect();
    let tell = |t: &Try, [a, b]: [Vec3; 2], front: bool| {
        let side = if front { "its front" } else { "behind" };
        println!("  through something from {side}, {a:.2} -> {b:.2}:");
        println!(
            "    ({:?}, {:?}, {}, {}, {:?}, {:?}),",
            names[t.mover],
            t.seconds,
            t.pause,
            t.how,
            t.feet.to_array(),
            t.looks
        );
    };
    let mut bad = 0;
    for (cases, cured) in [(CURED, true), (KNOWN, false)] {
        let mut world = world();
        let (mut tried, mut left) = (0, 0);
        for &(name, seconds, pause, how, feet, looks) in cases {
            let Some(mover) = names.iter().position(|n| *n == name) else {
                continue;
            };
            let t = Try {
                mover,
                seconds,
                pause,
                how,
                feet: feet.into(),
                looks,
            };
            tried += 1;
            if let Some((step, front)) = world.runs(&t).through {
                left += 1;
                if cured {
                    tell(&t, step, front);
                }
            }
        }
        let what = if cured { "cured" } else { "known" };
        println!("{tried} {what} cases: {left} go through something");
        bad += if cured { left } else { 0 };
    }
    let is_known =
        |t: &Try| (KNOWN.iter()).any(|k| k.0 == names[t.mover] && (k.1 - t.seconds).abs() < 1e-3);
    // Each takes every fourth mover.
    let parts: Vec<Vec<(usize, Sums, u32)>> = std::thread::scope(|scope| {
        let part = |part: usize| {
            let (mut world, mut rng, mut all) = (world(), Rng(7), Vec::new());
            for mover in (part..names.len()).step_by(4) {
                let (mut sums, mut new) = (Sums::default(), 0);
                let (mut done, mut looked) = (0, 0);
                while done < most && looked < most * 60 {
                    looked += 1;
                    let pause = done % PAUSES.len();
                    let Some(t) = start(&mut world, &mut rng, mover, pause) else {
                        continue;
                    };
                    done += 1;
                    let went = world.runs(&t);
                    sums[pause][0] += 1;
                    if let Some((step, front)) = went.through {
                        sums[pause][if front { 1 } else { 2 }] += 1;
                        if !is_known(&t) {
                            new += 1;
                            tell(&t, step, front);
                        }
                    }
                    sums[pause][3] += went.put as u32;
                }
                all.push((mover, sums, new));
            }
            all
        };
        let threads: Vec<_> = (0..4).map(|k| scope.spawn(move || part(k))).collect();
        (threads.into_iter())
            .map(|t| t.join().expect("its part"))
            .collect()
    });
    let mut parts: Vec<_> = parts.into_iter().flatten().collect();
    parts.sort_by_key(|p| p.0);
    println!(
        "{:26} {:18} {:>5} {:>6} {:>6} {:>5}",
        "mover", "the page", "tries", "front", "behind", "put"
    );
    for (mover, sums, new) in parts {
        bad += new;
        for ((pause, _), [tries, front, behind, put]) in PAUSES.iter().zip(sums) {
            let name = names[mover];
            println!("{name:26} {pause:18} {tries:5} {front:6} {behind:6} {put:5}");
        }
    }
    if bad > 0 {
        println!("{bad} go through something and shouldn't  <--");
        std::process::exit(1);
    }
}
