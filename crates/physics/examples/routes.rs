//! Walks given ways in a cooked zone, there and back, and says where somebody gets stuck:
//! `cargo run --release -p physics --example routes -- zone.wshard ways.txt`
//!
//! Each line of the file is a way: its name, then its points as `x,y,z`, on the floor, in the
//! zone's own metres. The walker heads for one point after the other and never jumps. Where it
//! doesn't get on it tries round the left and round the right, as people do round a post, and
//! goes for the point after. Anyone who is 12 s without getting 0.4 m closer is stuck, and
//! whoever ends up more than 2.5 m above or below the way has fallen off it. Doors and lifts
//! that move aren't there. With `zone.water` beside the zone's file they swim, as players do. `RIDE=1`: on the horse, at a trot, and where it is tight at a walk.

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, HORSE, Near, Rider, Touch, Walker, Wish};

#[allow(dead_code)] // Nothing moves here.
mod zone;
#[path = "zone/beside.rs"]
mod beside;

/// Who goes: on foot or on the horse.
enum Goes {
    Walks(Box<Walker>),
    Rides(Box<Rider>),
}
impl Goes {
    fn feet(&self) -> Vec3 {
        match self {
            Goes::Walks(w) => w.feet(),
            Goes::Rides(r) => r.feet(),
        }
    }
    fn velocity(&self) -> Vec3 {
        match self {
            Goes::Walks(w) => w.velocity(),
            Goes::Rides(r) => r.velocity(),
        }
    }
    fn swims(&self) -> bool {
        matches!(self, Goes::Walks(w) if w.swims().is_some())
    }
    fn go(&mut self, touch: &Touch, near: &[Near], wish: Wish) {
        match self {
            Goes::Walks(w) => w.go(touch, near, wish, DT),
            Goes::Rides(r) => r.go(touch, near, wish, None, DT),
        }
    }
}

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;

/// Goes along the points. Who went, the point they were heading for last, what went wrong, and for how many seconds they swam.
fn walk(
    touch: &mut Touch,
    near: &[Near],
    fetch: &mut dyn FnMut(&mut Touch, Vec3, Vec3),
    points: &[Vec3],
    ride: bool,
    trace: bool,
    took: &mut Vec<f32>,
) -> (Goes, usize, Option<&'static str>, f32) {
    let start = points[0] + Vec3::Y * (EYES + 0.3);
    let mut w = if ride {
        let to = points[1] - points[0];
        Goes::Rides(Box::new(Rider::on(
            &HORSE,
            points[0] + Vec3::Y * 0.3,
            Vec3::ZERO,
            to.x.atan2(to.z),
        )))
    } else {
        Goes::Walks(Box::new(Walker::new(start, Vec3::ZERO)))
    };
    let (mut to, mut best, mut since) = (1, f32::MAX, 0.0f32);
    let (mut fault, mut wet) = (None, 0.0);
    while to < points.len() {
        fetch(touch, w.feet(), w.velocity());
        let mut left = points[to] - w.feet();
        let high = left.y;
        left.y = 0.0;
        let far = left.length();
        let last = to + 1 == points.len();
        if far < 0.35 || (since > 1.0 && far < 1.3 && !last) {
            if high.abs() > 2.5 {
                fault = Some("fell off");
                break;
            }
            (to, best, since) = (to + 1, f32::MAX, 0.0);
            continue;
        }
        if far < best - 0.4 {
            (best, since) = (far, 0.0);
        }
        since += DT;
        if trace {
            println!("    {to} {since:.2} at {:.2}, {far:.2} m to go", w.feet());
        }
        if since > 12.0 {
            fault = Some("stuck");
            break;
        }
        // Straight on for a second, then in turns 0.8 s aside and 0.7 s straight on.
        let ahead = left / far;
        let side = Vec3::new(ahead.z, 0.0, -ahead.x);
        let turn = ((since - 1.0) / 1.5).max(0.0);
        let way = if since > 1.0 && turn.fract() < 0.53 {
            let sign = if (turn as u32).is_multiple_of(2) {
                1.0
            } else {
                -1.0
            };
            (side * sign + ahead * 0.3).normalize()
        } else {
            ahead
        };
        let wish = Wish {
            way,
            run: false,
            jump: false,
            ..Default::default()
        };
        let at = std::time::Instant::now();
        w.go(touch, near, wish);
        wet += if w.swims() { DT } else { 0.0 };
        took.push(at.elapsed().as_secs_f32() * 1e3);
    }
    (w, to, fault, wet)
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let ways = std::fs::read_to_string(args.next().expect("a list of ways")).expect("the list");
    let zone = zone::Zone::open(&path);
    let solid = zone.solid();
    // The zone with itself all round, so nobody comes to an end of the world.
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    beside::put(&mut touch, 0, &path);
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3, velocity: Vec3| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        loop {
            let n = touch.plan(&near, at, velocity, &mut asks);
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone: z } => touch.put_tables(z, zone.tables()),
                    Ask::Page { zone: z, page: p } => {
                        solid
                            .unpack(p as usize, &zone.pages[p as usize], &mut page)
                            .expect("a page");
                        touch.put_page(z, p, Some(&page[..]));
                    }
                }
            }
            if n == 0 {
                break;
            }
        }
    };
    let (mut done, mut stuck, mut metres) = (0, 0, 0.0);
    // Those that swam for a second or more: how many, how many of them arrived, and the metres of their ways.
    let mut swims = (0, 0, 0.0);
    // Milliseconds of each step.
    let mut took: Vec<f32> = vec![];
    for line in ways.lines().filter(|l| !l.trim().is_empty()) {
        let mut parts = line.split_whitespace();
        let name = parts.next().expect("a name");
        let mut points: Vec<Vec3> = parts
            .map(|p| {
                let n: Vec<f32> = p.split(',').map(|n| n.parse().expect("a number")).collect();
                Vec3::new(n[0], n[1], n[2])
            })
            .collect();
        // TRACE=1 writes down every step.
        let trace = std::env::var_os("TRACE").is_some();
        let ride = std::env::var_os("RIDE").is_some();
        for way in ["there", "back"] {
            if way == "back" {
                points.reverse();
            }
            for _ in 0..9 {
                fetch(&mut touch, points[0], Vec3::ZERO);
            }
            let (w, to, fault, wet) = walk(
                &mut touch, &near, &mut fetch, &points, ride, trace, &mut took,
            );
            let whole: f32 = points.windows(2).map(|p| p[0].distance(p[1])).sum();
            done += 1;
            metres += whole;
            if wet >= 1.0 {
                swims = (
                    swims.0 + 1,
                    swims.1 + u32::from(fault.is_none()),
                    swims.2 + whole,
                );
            }
            if let Some(why) = fault {
                stuck += 1;
                let at = w.feet() + Vec3::Y * 0.9;
                for k in 0..8 {
                    let a = k as f32 * std::f32::consts::FRAC_PI_4;
                    let out = Vec3::new(a.cos(), 0.0, a.sin());
                    let person = Body::capsule(0.3, physics::TALL);
                    if let Some(h) = touch.sweep(&near, &person, at, out) {
                        let kind = format::solid::KINDS[h.kind as usize & 63];
                        println!(
                            "    {kind} {:.2} m off to {out:.1}, facing {:.2}",
                            h.part, h.normal
                        );
                    }
                }
                let (f, p) = (w.feet(), points[to]);
                println!(
                    "  {name} {way}: {why} at {:.1} {:.1} {:.1}, on the way to point {to} of {} at {:.1} {:.1} {:.1}",
                    f.x,
                    f.y,
                    f.z,
                    points.len() - 1,
                    p.x,
                    p.y,
                    p.z
                );
            }
        }
    }
    println!("{done} walks, {metres:.0} m: {stuck} did not get to the end");
    println!(
        "{} of them swam on their way, {:.0} m with the land: {} arrived",
        swims.0, swims.2, swims.1
    );
    took.sort_by(f32::total_cmp);
    let part = |p: f32| {
        took.get((took.len() as f32 * p) as usize)
            .copied()
            .unwrap_or_default()
    };
    println!(
        "ms a step: middle {:.3}, 99 of 100 under {:.3}, 999 of 1000 under {:.3}, most {:.3}",
        part(0.5),
        part(0.99),
        part(0.999),
        part(0.99999)
    );
    std::process::exit(i32::from(stuck > 0));
}

#[cfg(test)]
#[allow(dead_code)]
#[path = "../tests/made/mod.rs"]
mod made;

#[cfg(test)]
mod tests {
    use super::*;
    use made::{HERE, block, land};

    /// Two quays with 40 m of water between them, 12 m deep. The water comes out of a file beside the zone's, as for a real one.
    #[test]
    fn a_way_through_water_is_swum_with_the_zones_water_and_not_without_it() {
        let mut quays = block(Vec3::new(-20.0, -13.0, -10.0), Vec3::new(0.0, -0.2, 10.0));
        quays.extend(block(
            Vec3::new(40.0, -13.0, -10.0),
            Vec3::new(60.0, -0.2, 10.0),
        ));
        quays.extend(block(
            Vec3::new(-20.0, -14.0, -20.0),
            Vec3::new(60.0, -12.0, 20.0),
        ));
        let way = [-5.0, 0.0, 20.0, 40.0, 45.0].map(|x| Vec3::new(x, -0.2, 0.0));
        let folder = std::env::temp_dir().join(format!("routes-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let rows: String = (-10..10)
            .map(|z| format!("row 0 {z} -12.5 0*20\n"))
            .collect();
        std::fs::write(
            folder.join("wet.water"),
            format!("water 1\ncell 2\nlater 1 2\n{rows}"),
        )
        .unwrap();
        let ends = ["dry", "wet"].map(|name| {
            let mut touch = land(&quays, false);
            beside::put(
                &mut touch,
                HERE[0].zone,
                folder.join(name).with_extension("wshard").to_str().unwrap(),
            );
            let (w, _, fault, wet) = walk(
                &mut touch,
                &HERE,
                &mut |_, _, _| {},
                &way,
                false,
                false,
                &mut vec![],
            );
            println!("{name}: {fault:?} at {:.2}, swam {wet:.1} s", w.feet());
            (fault, wet)
        });
        std::fs::remove_dir_all(&folder).unwrap();
        assert!(
            ends[0].0.is_some() && ends[0].1 == 0.0,
            "without water: {:?}",
            ends[0]
        );
        assert!(
            ends[1].0.is_none() && ends[1].1 > 5.0,
            "with it: {:?}",
            ends[1]
        );
    }
}
