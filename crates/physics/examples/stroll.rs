//! Walks about in a cooked zone, 15 s at a time, each from a random place on top of whatever
//! is there: `cargo run --release -p physics --example stroll -- zone.wshard [walks] [places]`
//!
//! A walk starts only where somebody can get to: under the open sky, or where a ball as wide as
//! a body finds a way through the air to it. Other starts, such as the space in the rock round a
//! hall, are told in a list of their own and not walked. A hall that is reached only by a closed
//! lift needs help: `places` is a file with a place in it on each line, `x y z`, at the feet.
//!
//! From each of those places it also goes everywhere on foot, up to 30 m off, a metre at a time
//! to eight sides, and tells each step that falls out of the world. So list what one can walk
//! on round every opening in the ground: a chance walk seldom tries just that edge.
//!
//! Every other walk never jumps. It counts falls out of the world, ending inside something, and
//! traps. Whoever hasn't got 0.7 m away in 3 s tries 16 ways from there for 5 s each: a trap
//! is where none leads out, first without a jump and then with jumps too. Whoever fell before they
//! ever stood on something should come to the nearest ground. If they hang in the air instead, that
//! is no trap, and is counted by itself.
//!
//! SEED=n walks from other starts, each with numbers of its own: the same try is the same walk in two versions of the
//! walker until they differ. TRACE=n,n tells each picture of those tries and walks no others.

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Touch, Walker, Wish};
use std::collections::{BinaryHeap, HashMap, HashSet};

#[allow(dead_code)]
mod zone;

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
}

/// Half metres round the zone, which meets itself on every side, and up.
type Spot = [i32; 3];
const STEP: f32 = 0.5;
const ROUND: i32 = (CELL / STEP) as i32;
/// So many spots are looked at from one start before it counts as closed.
const MOST: usize = 400_000;

/// The air that has been looked through. Most shapes stop a body from one side only, so a way
/// is always tried in the direction in which somebody would come.
#[derive(Default)]
struct Air {
    open: HashSet<Spot>,
    closed: HashSet<Spot>,
}

/// How far from a listed place it goes on foot.
const AROUND: f32 = 30.0;

/// Goes everywhere on foot from `from`, and gives the steps that fall: from where, and to which
/// of eight sides. `seen` holds where it has been, to half a metre and a metre of height.
fn around(
    touch: &mut Touch,
    near: &[Near],
    fetch: &mut Fetch,
    from: Vec3,
    seen: &mut HashSet<Spot>,
) -> Vec<(Vec3, u32)> {
    let key = |v: Vec3| [(v.x / STEP) as i32, v.y.round() as i32, (v.z / STEP) as i32];
    let (mut falls, mut next) = (Vec::new(), vec![from]);
    while let Some(at) = next.pop() {
        if !seen.insert(key(at)) || (at - from).with_y(0.0).length() > AROUND {
            continue;
        }
        fetch(touch, at, Vec3::ZERO, true);
        for side in 0..8 {
            let turn = side as f32 * std::f32::consts::FRAC_PI_4;
            let way = Vec3::new(turn.cos(), 0.0, turn.sin());
            let mut w = Walker::new(at + Vec3::Y * EYES, Vec3::ZERO);
            for k in 0..1200 {
                let going = k < 72 && (w.feet() - at).with_y(0.0).length() < 1.0;
                let wish = Wish {
                    way: if going { way } else { Vec3::ZERO },
                    run: false,
                    jump: false,
                    ..Default::default()
                };
                fetch(touch, w.feet(), w.velocity(), false);
                w.go(touch, near, wish, DT);
                if w.counts.rescued > 0 {
                    falls.push((at, side * 45));
                    break;
                }
                if !going && w.stands_on().is_some() {
                    next.push(w.feet());
                    break;
                }
            }
        }
    }
    falls
}

type Fetch<'a> = dyn FnMut(&mut Touch, Vec3, Vec3, bool) + 'a;

fn place(s: Spot) -> Vec3 {
    Vec3::from(s.map(|v| v as f32 * STEP))
}

fn wrap([x, y, z]: Spot) -> Spot {
    let half = ROUND / 2;
    let w = |v: i32| (v + half).rem_euclid(ROUND) - half;
    [w(x), y, w(z)]
}

/// The corners of the half metre a point is in, and the six neighbours of a spot.
fn corners(at: Vec3) -> impl Iterator<Item = Spot> {
    let a = (at / STEP).floor().as_ivec3();
    (0..8).map(move |i| [a.x + (i & 1), a.y + (i >> 1 & 1), a.z + (i >> 2)])
}
fn beside(s: Spot) -> impl Iterator<Item = Spot> {
    (0..6).map(move |i| {
        let mut t = s;
        t[i / 2] += i as i32 % 2 * 2 - 1;
        t
    })
}
fn clear(touch: &Touch, near: &[Near], from: Vec3, to: Vec3) -> bool {
    let ball = Body::ball(0.3);
    touch.sweep(near, &ball, from, to - from).is_none()
}

impl Air {
    /// Marks the air somebody gets to from `from`, a body's middle.
    fn known(&mut self, touch: &mut Touch, near: &[Near], fetch: &mut Fetch, from: Vec3) {
        fetch(touch, from, Vec3::ZERO, true);
        let (mut here, mut looked) = (from, 0);
        let mut next: Vec<Spot> = corners(from)
            .filter(|&s| clear(touch, near, from, place(s)))
            .map(wrap)
            .collect();
        while let Some(s) = next.pop().filter(|_| looked < MOST) {
            if !self.open.insert(s) {
                continue;
            }
            looked += 1;
            let p = place(s);
            if p.distance(here) > 20.0 {
                here = p;
                fetch(touch, here, Vec3::ZERO, true);
            }
            next.extend(
                beside(s)
                    .filter(|&t| clear(touch, near, p, place(t)))
                    .map(wrap),
            );
        }
    }

    /// Whether somebody gets to `to`, a body's middle, from the open sky above `top` or from
    /// air that is known to be open.
    fn reaches(
        &mut self,
        touch: &mut Touch,
        near: &[Near],
        fetch: &mut Fetch,
        to: Vec3,
        top: f32,
    ) -> bool {
        // Straight down, a few metres at a time: a long way meets more pages than fit.
        let mut y = to.y;
        while y < top {
            let above = Vec3::new(to.x, y + 4.0, to.z);
            fetch(touch, above, Vec3::ZERO, true);
            if !clear(touch, near, above, Vec3::new(to.x, y, to.z)) {
                break;
            }
            y += 4.0;
        }
        if y >= top {
            return true;
        }
        fetch(touch, to, Vec3::ZERO, true);
        let mut here = to;
        // Back along the way they would have come, the highest first: the way out is up. With
        // each spot goes whether one could also go there from `to`, and where it leads.
        let mut from: HashMap<Spot, Option<Spot>> = HashMap::new();
        let mut next: BinaryHeap<(i32, bool, Spot, Option<Spot>)> = corners(to)
            .filter(|&s| clear(touch, near, place(s), to))
            .map(|s| (s[1], clear(touch, near, to, place(s)), wrap(s), None))
            .collect();
        while let Some((_, back, s, leads)) = next.pop() {
            if from.contains_key(&s) {
                continue;
            }
            from.insert(s, leads);
            let p = place(s);
            if p.y >= top || self.open.contains(&s) {
                let mut way = Some(s);
                while let Some(s) = way {
                    self.open.insert(s);
                    way = from[&s];
                }
                return true;
            }
            // Both ways to air that was closed: this is the same air.
            if from.len() == MOST || back && self.closed.contains(&s) {
                break;
            }
            if p.distance(here) > 20.0 {
                here = p;
                fetch(touch, here, Vec3::ZERO, true);
            }
            for t in beside(s) {
                if clear(touch, near, place(t), p) {
                    let back = back && clear(touch, near, p, place(t));
                    next.push((t[1], back, wrap(t), Some(s)));
                }
            }
        }
        self.closed.extend(from.into_keys());
        false
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let count: u32 = args
        .next()
        .map_or(400, |n| n.parse().expect("a number of walks"));
    let places = args
        .next()
        .map(|p| std::fs::read_to_string(p).expect("the places"))
        .unwrap_or_default();
    let file = zone::Zone::open(&path);
    if file.pages.is_empty() {
        println!("{path}: no solid shapes");
        std::process::exit(1);
    }
    let solid = file.solid();
    println!("{path}: {} solid pages", solid.pages.len());
    // The zone with itself all round, so nobody comes to an end of the world.
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3, velocity: Vec3, whole: bool| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < if whole { near.len() } else { 1 } {
            let n = touch.plan(&near, at, velocity, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => touch.put_tables(zone, file.tables()),
                    Ask::Page { zone, page: p } => {
                        let stored = &file.pages[p as usize];
                        solid.unpack(p as usize, stored, &mut page).expect("a page");
                        touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
    };
    // Other walks with another SEED. With one, each try has numbers of its own, so that a walk that goes differently
    // changes none of those after it.
    let seed: Option<u32> = std::env::var("SEED").ok().map(|s| s.parse().expect("a number"));
    let mut rng = Rng(seed.unwrap_or(5));
    let (mut walks, mut tries, mut fell, mut sank, mut held, mut waited) = (0, 0, 0, 0, 0, 0);
    let (mut metres, mut spent, mut climbed) = (0.0f64, 0.0f64, 0.0f64);
    let (mut lost, mut freed, mut overlaps, mut deepest) = (0, 0, 0, 0.0f32);
    let (mut through, mut groundless) = (0, 0);
    let mut times: Vec<f32> = Vec::new();
    let (top, low) = (solid.pages.iter()).fold((f32::MIN, f32::MAX), |(t, l), p| {
        (t.max(p.max[1]), l.min(p.min[1]))
    });
    let mut air = Air::default();
    let mut closed: Vec<Vec3> = Vec::new();
    let mut seen: HashSet<Spot> = HashSet::new();
    for line in places.lines() {
        let v: Vec<f32> = (line.split_whitespace().take(3))
            .map(|n| n.parse().expect("x y z"))
            .collect();
        let feet = Vec3::from_slice(&v);
        air.known(&mut touch, &near, &mut fetch, feet + Vec3::Y * 0.9);
        let before = seen.len();
        let falls = around(&mut touch, &near, &mut fetch, feet, &mut seen);
        println!(
            "  on foot from {line}: {} spots, {} steps fall out of the world",
            seen.len() - before,
            falls.len()
        );
        for (at, side) in falls.iter().take(12) {
            println!(
                "    falls from {:.2} {:.2} {:.2}, {side} degrees from x to z",
                at.x, at.y, at.z
            );
        }
    }
    while walks < count && tries < count * 50 {
        tries += 1;
        if let Some(s) = seed {
            rng = Rng((s * 1_000_003 + tries).wrapping_mul(2_654_435_761));
            rng.next();
        }
        let half = CELL * 0.5;
        let place = Vec3::new(rng.next() * CELL - half, 0.0, rng.next() * CELL - half);
        fetch(&mut touch, place, Vec3::ZERO, true);
        // From the top, or from below something that is on top.
        let from = place + Vec3::Y * (low + (top + 2.0 - low) * (1.0 - rng.next().powi(3)));
        let down = Vec3::Y * (low - from.y - 1.0);
        let Some(hit) = touch.sweep(&near, &Body::ball(0.3), from, down) else {
            continue;
        };
        let feet = from + down * hit.part - Vec3::Y * 0.28;
        fetch(&mut touch, feet, Vec3::ZERO, true);
        if hit.normal.y < 0.75 || touch.inside(&near, feet + Vec3::Y * 0.9) {
            continue;
        }
        let middle = feet + Vec3::Y * 0.9;
        if !air.reaches(&mut touch, &near, &mut fetch, middle, top + 2.0) {
            closed.push(feet);
            continue;
        }
        fetch(&mut touch, feet, Vec3::ZERO, true);
        let jumps = walks % 2 == 0;
        walks += 1;
        if std::env::var("TRACE").is_ok() && !std::env::var("TRACE").is_ok_and(|t| t.split(',').any(|n| n == tries.to_string())) {
            continue;
        }
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        let (mut turn, mut run, mut next, mut jump) = (0.0f32, false, 0.0f32, false);
        let (mut anchor, mut since, mut tried, mut told) = (feet, 0.0f32, 0.0f32, false);
        // Where it stood last before its first fall, counted from the zone's middle.
        let (mut stood, mut has_stood) = (feet, false);
        let trace = std::env::var("TRACE").is_ok_and(|t| t.split(',').any(|n| n == tries.to_string()));
        for picture in 0..(15.0 / DT) as u32 {
            fetch(&mut touch, w.feet(), w.velocity(), false);
            next -= DT;
            if next <= 0.0 {
                next = 1.0 + rng.next() * 4.0;
                turn = rng.next() * std::f32::consts::TAU;
                (run, jump) = (rng.next() < 0.5, jumps && rng.next() < 0.4);
            }
            let (before, counts) = (w.feet(), w.counts);
            let way = Vec3::new(turn.cos(), 0.0, turn.sin());
            let start = std::time::Instant::now();
            w.go(&touch, &near, Wish { way, run, jump, ..Default::default() }, DT);
            let ms = start.elapsed().as_secs_f64() * 1e3;
            spent += ms;
            times.push(ms as f32);
            jump = false;
            if trace {
                let inside = touch.inside(&near, w.feet() + Vec3::Y * 0.9);
                println!("TRACE {tries} {:.2} at {:.2} v {:.1} stands {} inside {inside} counts {:?}", picture as f32 * DT, w.feet(), w.velocity(), w.stands_on().is_some(), w.counts);
            }
            // With its middle through a surface from the side that stops people.
            let leg = w.feet() - before;
            let thin = Body::ball(0.02);
            if [counts.rescued, counts.freed] == [w.counts.rescued, w.counts.freed]
                && let Some(h) = touch.sweep(&near, &thin, before + Vec3::Y * 0.9, leg)
            {
                through += 1;
                if through <= 12 {
                    println!("    through something at {:.2}, facing {:.2}", h.point, h.normal);
                }
            }
            let person = Body::capsule(0.3, physics::TALL);
            let out = touch
                .out_of(&near, &person, w.feet() + Vec3::Y * 0.9)
                .length();
            if out > 0.01 {
                overlaps += 1;
                deepest = deepest.max(out);
            }
            has_stood |= w.stands_on().is_some();
            if w.counts.rescued == 0 && w.stands_on().is_some() {
                stood = w.feet();
            }
            let leg = w.feet() - before;
            metres += leg.length() as f64;
            climbed += if w.stands_on().is_some() {
                leg.y.max(0.0) as f64
            } else {
                0.0
            };
            (since, tried) = (since + DT, tried + DT);
            if w.feet().distance(anchor) > 0.7 {
                (anchor, since, tried, told) = (w.feet(), 0.0, 0.0, false);
            } else if tried > 0.8 {
                (tried, next) = (0.0, 1.0);
                turn += 1.8 + rng.next() * 2.7;
                jump = jumps && rng.next() < 0.5;
            }
            if since > 3.0 && !told && !has_stood && w.is_lost() {
                told = true;
                groundless += 1;
            }
            if since > 3.0 && !told {
                told = true;
                let out = |jumps: bool| {
                    let far = |k: &u32| {
                        let a = *k as f32 * std::f32::consts::TAU / 16.0;
                        let way = Vec3::new(a.cos(), 0.0, a.sin());
                        let (mut w, from) = (w, w.feet());
                        (0..300).any(|i| {
                            let jump = jumps && i % 40 == 30;
                            w.go(
                                &touch,
                                &near,
                                Wish {
                                    way,
                                    run: false,
                                    jump,
                                    ..Default::default()
                                },
                                DT,
                            );
                            w.feet().distance(from) > 1.8
                        })
                    };
                    (0..16).filter(far).count()
                };
                let ways = [out(false), out(true)];
                if ways[0] == 0 {
                    held += 1;
                    lost += u32::from(ways[1] == 0);
                    if held <= 12 {
                        let f = w.feet();
                        println!(
                            "    trap {:.3} {:.3} {:.3}, ways out with jumps {}",
                            f.x, f.y, f.z, ways[1]
                        );
                    }
                }
            }
            for i in [0, 2] {
                let by = (w.feet()[i] / CELL).round() * CELL;
                if by != 0.0 {
                    let mut v = Vec3::ZERO;
                    v[i] = by;
                    w.shift(v);
                    anchor -= v;
                }
            }
        }
        fell += w.counts.rescued;
        if w.counts.rescued > 0 {
            println!(
                "    fell {} times, start {:.2} {:.2} {:.2}, first from {:.2} {:.2} {:.2}",
                w.counts.rescued, feet.x, feet.y, feet.z, stood.x, stood.y, stood.z
            );
        }
        waited += w.counts.held;
        freed += w.counts.freed;
        if w.counts.hopped > 0 {
            println!("    try {tries}: jumped by itself {} times, ends at {:.1}", w.counts.hopped, w.feet());
        }
        if touch.inside(&near, w.feet() + Vec3::Y * 0.9) {
            sank += 1;
            println!("    try {tries}: ended inside something at {}", w.feet());
        }
    }
    if !closed.is_empty() {
        println!(
            "  {} starts in closed space, not walked and not counted:",
            closed.len()
        );
        for c in &closed {
            println!("    closed {:.2} {:.2} {:.2}", c.x, c.y, c.z);
        }
    }
    times.sort_by(f32::total_cmp);
    let at = |p: f64| times[((times.len() - 1) as f64 * p) as usize];
    println!(
        "  {walks} walks of 15 s, {:.1} km, {:.0} m climbed: fell out of the world {fell}, ended \
         inside {sank}, traps {held}, of them for good \
         {lost}, put back out of a hole {freed}, \
         over 1 cm in something in {overlaps} pictures, {deepest:.3} m at most, through something {through} times, never had ground {groundless}, waited for ground {waited} steps; ms a picture: \
         mean {:.3}, median {:.3}, 99% {:.3}, 99.9% {:.3}",
        metres / 1000.0,
        climbed,
        spent / times.len().max(1) as f64,
        at(0.5),
        at(0.99),
        at(0.999),
    );
}
