//! Is there a way up out of Driftwood's Deep, and does everybody who looks for it get up to dry land on foot?
//!
//! `cargo run --release -p physics --example deepway -- zone.wshard zone.water zone.winds places.txt mouths|people [from to] [still]`
//!
//! Who looks for a way up goes the way that the map of the floors gives them, and jumps where it is steep. `people` ends with
//! the ground on which somebody was held, for `zones/driftwood/src/pits.ts`.
//!
//! `places.txt` is from `zones/driftwood/tools/deep-places.ts`. `still`: no air blows, so nobody may get out.

mod floors;
#[allow(dead_code)]
mod zone;

use floors::Floors;
use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Water, Winds, Wish};
use std::collections::BTreeSet;
use zone::Zone;

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;
/// The Deep's ceiling, and what counts as dry land.
const CEIL: f32 = -80.0;
const DRY: f32 = -0.9;
/// Seconds that somebody looks for a way up.
const LOOKS: f32 = 900.0;

struct Rng(u32);
impl Rng {
    fn roll(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
}
fn level(v: Vec3) -> Vec3 {
    v.with_y(0.0)
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let water = args.next().expect("its .water");
    let water = std::fs::read_to_string(water).expect("the water");
    let water = Water::read(&water).expect("water");
    let file = Zone::open(&path);
    let solid = file.solid();
    // The zone with itself all round, so nobody comes to an end of the world.
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    touch.put_water(0, water.clone());
    let winds = args.next().expect("its .winds, or none");
    let read = |p: &str| std::fs::read_to_string(p).expect("a list");
    // The ways up: a name, the foot, and where each lets go.
    let mut rises: Vec<(String, Vec3, Vec3)> = Vec::new();
    for l in read(&winds).lines().filter(|l| l.starts_with("stream ")) {
        let mut w = l.split(' ').skip(1);
        let name = w.next().unwrap().rsplit_once('-').unwrap().0.to_string();
        let n: Vec<f32> = w.map(|n| n.parse().unwrap()).collect();
        let p: Vec<Vec3> = n[6..].chunks(3).map(Vec3::from_slice).collect();
        if rises.iter().all(|r| r.0 != name) {
            rises.push((name, p[2] - Vec3::Y * 5.0, p[p.len() - 1]));
        }
    }
    let places = read(&args.next().expect("its places"));
    let numbers = |l: &str| {
        l.split(' ')
            .filter_map(|n| n.parse().ok())
            .collect::<Vec<f32>>()
    };
    let shores: Vec<Vec3> = places
        .lines()
        .filter(|l| l.starts_with("shore "))
        .map(|l| Vec3::from_slice(&numbers(l)))
        .collect();
    let what = args.next().expect("mouths or people");
    let rest: Vec<String> = args.collect();
    let number = |i: usize, d: usize| rest.get(i).and_then(|n| n.parse().ok()).unwrap_or(d);
    let (first, last) = (number(0, 0), number(1, 144));
    // While they roam there is no way up yet, but the ground that nobody gets away from is.
    let list = read(&winds);
    let lost: Vec<&str> = list.lines().filter(|l| l.starts_with("lost ")).collect();
    let quiet = Winds::read(&format!("winds 1\n{}", lost.join("\n"))).expect("lost ground");
    let still = rest.iter().any(|a| a == "still");
    let none = Winds::read("winds 1\n").expect("no winds");
    let (quiet, blows) = if still {
        (none.clone(), none)
    } else {
        (quiet, Winds::read(&list).expect("winds"))
    };
    touch.put_winds(0, blows.clone());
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
    let mid = Vec3::new(140.0, 0.0, -145.0);
    let body = Body::capsule(0.3, TALL);
    // From where the air let go: up to the surface, and then to the nearest low land, till they stand on it.
    macro_rules! ashore {
        ($w:expr, $rng:expr, $most:expr) => {{
            let (mut secs, mut way, mut left, mut dry, mut best) =
                (0.0f32, Vec3::X, 0.0f32, None, f32::MAX);
            let mut to = None::<Vec3>;
            while secs < $most {
                secs += DT;
                left -= DT;
                let f = $w.feet();
                fetch(&mut touch, f, $w.velocity(), false);
                if $w.stands_on().is_some() && f.y > DRY {
                    dry = Some(secs);
                    break;
                }
                let under = $w.swims() == Some(true);
                if left <= 0.0 {
                    // A new look round: the nearest, or another one if they got no nearer.
                    let mut near: Vec<Vec3> = shores.clone();
                    near.sort_by(|a, b| {
                        level(*a - f)
                            .length_squared()
                            .total_cmp(&level(*b - f).length_squared())
                    });
                    let d = to.map_or(f32::MAX, |t: Vec3| level(t - f).length());
                    if to.is_none() || d > best - 2.0 {
                        to = Some(
                            near[($rng.roll() * if to.is_none() { 1.0 } else { 40.0 }) as usize],
                        );
                        best = f32::MAX;
                    } else {
                        best = d;
                    }
                    left = 6.0;
                }
                way = to.map_or(way, |t| level(t - f).normalize_or(way));
                // Straight up first, and only on top of the water to land.
                if under {
                    way = Vec3::ZERO;
                    to = None;
                    left = 0.0;
                }
                // Out of the ring of air round the throat one goes outwards.
                if $w.swims().is_none() && f.y < -20.0 {
                    way = level(f - mid).normalize_or(way);
                }
                let jump = $rng.roll() < 0.02;
                let go = Wish {
                    way,
                    look: way.normalize_or(Vec3::X),
                    run: true,
                    jump,
                    holds: under,
                    up: if under { 1.0 } else { 0.0 },
                };
                $w.go(&touch, &near, go, DT);
            }
            dry
        }};
    }

    if what == "mouths" {
        // Every way up from eight sides, walking and running, with the key held all the way and let go once the air has them.
        let (mut asked, mut good) = (0, 0);
        for (name, foot, top) in &rises {
            let mut line = Vec::new();
            let (mut long, mut dark) = (0.0f32, 0.0f32);
            for (side, l) in places
                .lines()
                .filter(|l| l.split(' ').nth(1) == Some(name))
                .enumerate()
            {
                let n = numbers(l);
                let start = Vec3::from_slice(&n);
                let out = level(start - *foot).normalize();
                for run in [false, true] {
                    for holds in [true, false] {
                        fetch(&mut touch, start, Vec3::ZERO, true);
                        let mut w = Walker::new(start + Vec3::Y * EYES, Vec3::ZERO);
                        if touch.out_of(&near, &body, start + Vec3::Y * TALL * 0.5) != Vec3::ZERO {
                            line.push("in rock".to_string());
                            continue;
                        }
                        // The floor there is much higher or lower: a wall, from where nobody walks in.
                        if n[3].abs() > 6.0 {
                            line.push("in rock".to_string());
                            continue;
                        }
                        asked += 1;
                        let (mut taken, mut secs, mut high, mut black) =
                            (None, 0.0f32, f32::MIN, 0.0f32);
                        while secs < taken.map_or(60.0, |t| t + 60.0) {
                            secs += DT;
                            let f = w.feet();
                            fetch(&mut touch, f, w.velocity(), false);
                            if w.is_carried() {
                                taken = taken.or(Some(secs));
                                if touch.is_dark(&near, w.eyes()) {
                                    black += DT;
                                }
                            } else if taken.is_some() {
                                break;
                            }
                            let way = if taken.is_some() {
                                if holds { -out } else { Vec3::ZERO }
                            } else {
                                level(*foot - f).normalize_or(-out)
                            };
                            // Whoever has gone past it without being taken turns round.
                            w.go(
                                &touch,
                                &near,
                                Wish {
                                    way,
                                    look: -out,
                                    run,
                                    jump: taken.is_none() && secs % 4.0 < DT,
                                    ..Default::default()
                                },
                                DT,
                            );
                            high = high.max(w.feet().y);
                        }
                        dark = dark.max(black);
                        long = long.max(secs - taken.unwrap_or(0.0));
                        let f = w.feet();
                        let free =
                            touch.out_of(&near, &body, f + Vec3::Y * TALL * 0.5) == Vec3::ZERO;
                        let by = f.distance(*top);
                        if taken.is_some() && by < 8.0 && free {
                            good += 1;
                        } else {
                            line.push(format!("side {side} {} {}: {} ends at {f:.1}, {by:.0} m from its end, highest {high:.1}{}", if run { "runs" } else { "walks" }, if holds { "holds" } else { "lets go" }, taken.map_or("never taken,".into(), |t| format!("taken after {t:.1} s,")), if free { "" } else { ", in something" }));
                        }
                    }
                }
            }
            let bad = line.iter().filter(|l| *l != "in rock").count();
            println!(
                "{name}: foot {foot:.1}, lets go at {top:.1}, up in {long:.1} s, {dark:.1} s of it dark; {bad} wrong, {} starts at a wall",
                line.len() - bad
            );
            for l in line.iter().filter(|l| *l != "in rock").take(4) {
                println!("    {l}");
            }
        }
        println!("MOUTHS: {good} of {asked} got up and stand free where it lets go");
        return;
    }

    let mut floors = Floors::of(&file, CEIL - 4.0, -250.0);
    let circles: Vec<Vec<f32>> = if still {
        Vec::new()
    } else {
        lost.iter().map(|l| numbers(l)).collect()
    };
    for f in &mut floors.all {
        f.lost = circles.iter().any(|c| {
            let by = f.at - Vec3::from_slice(c);
            level(by).length() < c[3] && by.y.abs() < c[4]
        });
    }
    let mouths = list.lines().filter(|l| l.starts_with("stream "));
    floors.lead_to(
        &mouths
            .map(|l| Vec3::from_slice(&numbers(l)[6..]) - Vec3::Y)
            .collect::<Vec<_>>(),
    );
    let ways = floors.all.iter().filter(|f| f.cost < f32::INFINITY).count();
    println!(
        "{ways} of {} square metres of floor lead to a way up",
        floors.all.len()
    );
    // Whoever comes in by the throat stood on the island last.
    let by_throat = |p: &&Vec3| level(**p - mid).length_squared();
    let isle = shores
        .iter()
        .min_by(|a, b| by_throat(a).total_cmp(&by_throat(b)))
        .copied();
    let (mut held, mut freed) = (BTreeSet::new(), BTreeSet::new());
    // 120 who roam the Deep for ten minutes and then look for a way up, and 24 who come in by the throat and look at once.
    let mut sums: std::collections::BTreeMap<String, u32> = Default::default();
    for n in first..last {
        let mut rng = Rng(7919 * (n as u32 + 1));
        let nth = n % 144;
        let throat = nth >= 120;
        let a = if throat {
            (nth - 120) as f32 / 12.0
        } else {
            nth as f32 / 60.0
        } * std::f32::consts::PI;
        let side = Vec3::new(a.cos(), 0.0, a.sin());
        let feet = if throat {
            mid + side * 40.0 + Vec3::Y * -25.0
        } else {
            mid + side * 17.0 + Vec3::Y * -112.0
        };
        fetch(&mut touch, feet, Vec3::ZERO, true);
        if touch.out_of(&near, &body, feet + Vec3::Y * TALL * 0.5) != Vec3::ZERO {
            *sums.entry("began inside something".into()).or_default() += 1;
            continue;
        }
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO).with_home(isle);
        let (mut way, mut left, mut secs) = (-side, 0.0f32, 0.0f32);
        // They come to all corners of the Deep, and only then look for a way up.
        touch.put_winds(0, quiet.clone());
        if throat {
            while secs < 60.0 && !(w.feet().y < CEIL - 10.0 && w.stands_on().is_some()) {
                secs += DT;
                fetch(&mut touch, w.feet(), w.velocity(), false);
                w.go(
                    &touch,
                    &near,
                    Wish {
                        way: -side,
                        look: -side,
                        ..Default::default()
                    },
                    DT,
                );
            }
        } else {
            while secs < 600.0 && w.feet().y < CEIL {
                secs += DT;
                left -= DT;
                if left <= 0.0 {
                    let t = rng.roll() * std::f32::consts::TAU;
                    way = Vec3::new(t.cos(), 0.0, t.sin());
                    left = 3.0 + rng.roll() * 15.0;
                }
                fetch(&mut touch, w.feet(), w.velocity(), false);
                let jump = rng.roll() < 0.02;
                w.go(
                    &touch,
                    &near,
                    Wish {
                        way,
                        look: way,
                        run: true,
                        jump,
                        ..Default::default()
                    },
                    DT,
                );
            }
        }
        touch.put_winds(0, blows.clone());
        let from = w.feet();
        // The nearest way up.
        let (mut target, mut least, mut stale, mut halfway, mut tried) =
            (usize::MAX, f32::MAX, 0.0f32, 0, Vec::new());
        let (mut looks, mut air, mut flew) = (0.0f32, false, false);
        let (mut best, mut slow) = (f32::MAX, 0.0f32);
        let (mut stood, mut fails) = (from, 0.0f32);
        let (mut walked, mut late) = (BTreeSet::new(), BTreeSet::new());
        left = 0.0;
        while looks < LOOKS && w.feet().y < CEIL {
            looks += DT;
            stale += DT;
            left -= DT;
            let f = w.feet();
            // The nearest; who gets no nearer for a minute walks about for half of one, and looks again. Every third time it is the next one.
            if target == usize::MAX || stale > 60.0 {
                let mut order: Vec<usize> = (0..rises.len()).collect();
                order.sort_by(|a, b| rises[*a].1.distance(f).total_cmp(&rises[*b].1.distance(f)));
                target = order[usize::from(tried.len() % 3 == 2)];
                tried.push(target);
                (least, stale) = (f32::MAX, if tried.len() > 1 { -30.0 } else { 0.0 });
            }
            let to = level(rises[target].1 - f);
            if stale >= 0.0 && to.length() < least - 3.0 {
                (least, stale) = (to.length(), 0.0);
            }
            if left <= 0.0 || to.length() < 8.0 && !air {
                let straight = stale >= 0.0 && (to.length() < 8.0 || rng.roll() < 0.6);
                let t = if straight {
                    (rng.roll() - 0.5) * 0.4
                } else {
                    (rng.roll() - 0.5) * 5.0
                };
                way = glam::Quat::from_rotation_y(t) * to.normalize_or(Vec3::X);
                left = if straight {
                    1.0 + rng.roll() * 3.0
                } else {
                    1.0 + rng.roll() * 5.0
                };
            }
            // Along the way that leads up, and with a jump where that is steep.
            let mut hop = false;
            if stale >= 0.0
                && !air
                && let Some(i) = floors.under(f)
            {
                let cost = floors.all[i].cost;
                if cost < best - 0.5 {
                    (best, slow) = (cost, 0.0);
                }
                slow += DT;
                let next = floors.all[i].next.unwrap_or(i);
                let to = floors.all[floors.all[next].next.unwrap_or(next)].at;
                hop =
                    to.y - f.y > 0.9 && w.stands_on().is_some() || slow > 2.0 && rng.roll() < 0.05;
                way = level(to - f).normalize_or(way);
                // Stuck on it for 10 s: a few steps anywhere, and longer each time.
                if slow > 10.0 {
                    fails += 1.0;
                    (slow, best, stale, left) = (5.0, f32::MAX, -(3.0 * fails).min(45.0), 0.0);
                }
            }
            // Where they were before they were put back says nothing of a way out.
            if f.distance(stood) > 2.5 {
                walked.clear();
            }
            stood = f;
            if w.stands_on().is_some() {
                let here = [f.x.round() as i32, f.y.round() as i32, f.z.round() as i32];
                walked.insert(here);
                if looks > LOOKS - 100.0 {
                    late.insert(here);
                }
            }
            fetch(&mut touch, f, w.velocity(), false);
            let was = air;
            air = w.is_carried();
            flew |= air;
            // It let go before the Deep's ceiling.
            if was && !air {
                halfway += 1;
            }
            let jump = hop || rng.roll() < 0.02;
            w.go(
                &touch,
                &near,
                Wish {
                    way,
                    look: way,
                    run: true,
                    jump,
                    ..Default::default()
                },
                DT,
            );
        }
        let who = if throat { "from the throat" } else { "roamed" };
        if halfway > 0 {
            *sums
                .entry(format!("{who}: let go halfway, times"))
                .or_default() += halfway;
        }
        if w.feet().y < CEIL {
            held.extend(late);
            *sums.entry(format!("{who}: STILL IN THE DEEP")).or_default() += 1;
            println!(
                "walker {n} ({who}) from {from:.1}: still in the Deep at {:.1} after {looks:.0} s, nearest way up {} at {:.0} m, tried {}",
                w.feet(),
                rises[target].0,
                level(rises[target].1 - w.feet()).length(),
                tried.len()
            );
            continue;
        }
        if flew {
            freed.extend(walked);
        } else {
            *sums
                .entry(format!("{who}: put back on the island"))
                .or_default() += 1;
        }
        // Up with the air to its end, and on.
        let mut rides = 0.0f32;
        while w.is_carried() && rides < 60.0 {
            rides += DT;
            fetch(&mut touch, w.feet(), w.velocity(), false);
            w.go(
                &touch,
                &near,
                Wish {
                    way,
                    look: way,
                    run: true,
                    ..Default::default()
                },
                DT,
            );
        }
        let end = w.feet();
        let dry = ashore!(w, rng, 420.0);
        let name = rises
            .iter()
            .min_by(|a, b| a.2.distance(end).total_cmp(&b.2.distance(end)))
            .unwrap()
            .0
            .clone();
        match dry {
            Some(t) => {
                *sums
                    .entry(format!("{who}: on dry land, by {name}"))
                    .or_default() += 1;
                *sums.entry(format!("{who}: ON DRY LAND")).or_default() += 1;
                println!(
                    "walker {n} ({who}): from {from:.0}, {looks:.0} s to {name}, let go at {end:.1}, on land after {t:.0} s at {:.1}",
                    w.feet()
                );
            }
            None => {
                *sums
                    .entry(format!("{who}: NOT ON LAND, by {name}"))
                    .or_default() += 1;
                println!(
                    "walker {n} ({who}): by {name}, let go at {end:.1}, NOT on land after 420 s: {:.1}, swims {:?}, carried {}",
                    w.feet(),
                    w.swims(),
                    w.is_carried()
                );
            }
        }
    }
    println!("PEOPLE {first}..{last}");
    for (k, n) in &sums {
        println!("SUM {n} x {k}");
    }
    let held: Vec<_> = held.difference(&freed).collect();
    println!(
        "{} square metres where somebody was held and nobody got away from",
        held.len()
    );
    for [x, y, z] in held {
        println!("held {x} {y} {z}");
    }
}
