//! Rides a manta out over the edge of a zone into each kind of neighbour, and has her rider get off there:
//! `cargo run --release -p physics --example edges -- world.water zone.wshard neighbour.wshard...`
//!
//! The neighbour stands on all four sides. It says where the rides end, whether she was ever in the air or in the ground,
//! and what becomes of the rider who gets off at the edge and swims on.

#[allow(dead_code)]
mod zone;

use format::GROUND_CELL;
use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, MANTA, Near, Rider, Touch, Walker, Water, Wish};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;

fn name(path: &str) -> &str {
    let file = path.rsplit('/').next().unwrap_or(path);
    file.split('.').next().unwrap_or(file)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let text = std::fs::read_to_string(&args[0]).expect("the water of the world");
    let waters = Water::read_all(&text).expect("water");
    let home = Zone::open(&args[1]);
    for other in &args[2..] {
        let files = [&home, &Zone::open(other)];
        let mut touch = Touch::new();
        for (i, path) in [&args[1], other].into_iter().enumerate() {
            let water = waters.iter().find(|w| w.0 == name(path)).map(|w| w.1.clone());
            touch.put_water(i as u32, water.unwrap_or_default());
        }
        rides(name(other), files, &mut touch);
    }
}

fn rides(name: &str, files: [&Zone; 2], touch: &mut Touch) {
    let sides = [Vec3::X, Vec3::Z, Vec3::NEG_X, Vec3::NEG_Z];
    let mut near = vec![Near { zone: 0, at: Vec3::ZERO }];
    near.extend(sides.map(|s| Near { zone: 1, at: s * GROUND_CELL }));
    let solid = files.map(|f| f.solid());
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3, velocity: Vec3| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        // Each call looks at one zone: done once all of them in turn miss nothing.
        let mut none = 0;
        while none < near.len() {
            let count = touch.plan(&near, at, velocity, &mut asks);
            none = if count == 0 { none + 1 } else { 0 };
            for a in &asks[..count] {
                match *a {
                    Ask::Tables { zone } => touch.put_tables(zone, files[zone as usize].tables()),
                    Ask::Page { zone, page: p } => {
                        let i = zone as usize;
                        solid[i].unpack(p as usize, &files[i].pages[p as usize], &mut page).expect("a page");
                        touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
    };
    let half = GROUND_CELL * 0.5;
    // What stands at the end of the water: the ground and the water every five metres outwards.
    for (s, side) in sides.into_iter().enumerate() {
        let along = Vec3::new(side.z, 0.0, side.x);
        for i in [-5, 0, 5] {
            let mut line = String::new();
            for out in (0..14).map(|n| half - 50.0 + n as f32 * 5.0) {
                let at = side * out + along * (i as f32 * 28.0);
                fetch(touch, at, Vec3::ZERO);
                let from = at + Vec3::Y * 60.0;
                let ball = physics::Body::ball(0.2);
                let ground = touch.sweep(&near, &ball, from, Vec3::Y * -200.0).map(|h| 60.0 - 200.0 * h.part);
                let water = touch.water_at(&near, at - Vec3::Y * 3.0).map(|w| w[1]);
                line += &format!(" {:.0}:{}/{}", out - half, ground.map_or("-".into(), |g| format!("{g:.0}")), water.map_or("-".into(), |w| format!("{w:.0}")));
            }
            println!("  {name} side {s} at {i}: ground/water{line}");
        }
    }
    let (mut starts, mut over, mut beached, mut stands, mut elsewhere) = (0, 0, 0, 0, 0);
    let (mut dry, mut inside, mut jumps, mut no_off) = (0, 0, 0, 0);
    let (mut fell, mut deepest_fall) = (0, 0f32);
    for (s, side) in sides.into_iter().enumerate() {
        let along = Vec3::new(side.z, 0.0, side.x);
        for (i, deep) in (-7..=7).flat_map(|i| [(i, -5.0f32), (i, -40.0)]) {
            let from = side * (half - 70.0) + along * (i as f32 * 28.0) + Vec3::Y * deep;
            fetch(touch, from, Vec3::ZERO);
            // In open water: nothing is between it and the air over it, seen from either.
            let ball = physics::Body::ball(0.2);
            let (top, down) = (from.with_y(8.0), Vec3::Y * (deep - 8.0));
            fetch(touch, top, Vec3::ZERO);
            let shut = [(from, -down), (top, down)].iter().any(|(p, way)| touch.sweep(&near, &ball, *p, *way).is_some());
            if shut || touch.inside(&near, from) || touch.inside(&near, top) {
                continue;
            }
            let Some(mut r) = Rider::called(&MANTA, touch, &near, (from, Vec3::ZERO), 0.0) else {
                continue;
            };
            starts += 1;
            // A start can still be in rock, if that is open below: seen from the sides then.
            let faces = (0..8).filter(|i| {
                let t = *i as f32 * std::f32::consts::TAU / 8.0;
                touch.sweep(&near, &ball, from, Vec3::new(t.sin(), 0.0, t.cos()) * 60.0).is_some()
            });
            let (start, count, first) = (from, faces.count(), r.feet());
            let start_in = [0.0, 0.5, 1.0].iter().any(|h| touch.inside(&near, first + Vec3::Y * *h));
            let wish = Wish { way: side, look: side, run: true, ..Default::default() };
            let (mut waits, mut bad, mut far) = (0.0, [false; 3], f32::MIN);
            for _ in 0..60 * 20 {
                fetch(touch, r.feet(), r.velocity());
                let was = r.feet();
                r.go(touch, &near, wish, None, DT);
                far = far.max(r.feet().dot(side) - half);
                bad[0] |= touch.water_at(&near, r.feet()).is_none_or(|[l, h]| r.feet().y < l || r.feet().y > h);
                bad[1] |= touch.inside(&near, r.feet() + Vec3::Y * 0.5);
                bad[2] |= (r.feet() - was).length() > 1.0;
                waits = if r.is_beached(touch, &near, &wish) { waits + DT } else { 0.0 };
                if waits > 0.5 {
                    break;
                }
            }
            dry += u32::from(bad[0]);
            inside += u32::from(bad[1]);
            jumps += u32::from(bad[2]);
            let at = r.feet();
            if at.dot(side) > half {
                over += 1;
            } else if waits > 0.5 {
                beached += 1;
            } else if at.dot(side) > half - 50.0 {
                stands += 1;
            } else {
                elsewhere += 1;
            }
            let Some((eyes, velocity)) = r.gets_off(touch, &near) else {
                no_off += 1;
                let now_in = touch.inside(&near, at + Vec3::Y);
                println!("  {name}: no way off at {at:.1}; from {start:.0}, {count} of 8 sides shut, in rock at the start {start_in}, now {now_in}");
                continue;
            };
            // On alone the same way, and up.
            let (mut w, mut lowest) = (Walker::new(eyes, velocity), f32::MAX);
            for _ in 0..60 * 15 {
                fetch(touch, w.feet(), w.velocity());
                w.go(touch, &near, Wish { up: 0.5, ..wish }, DT);
                lowest = lowest.min(w.feet().y);
            }
            let falls = eyes.y - lowest;
            if falls > 8.0 {
                fell += 1;
                deepest_fall = deepest_fall.max(falls);
            }
            println!(
                "  {name} side {s} from {from:.0}: she ends at {at:.1} ({:.1} m over the edge, at most {far:.1}), {:.1} m/s, beached {}, dry {} inside {} jump {}; the rider then at {:.1}, lowest {lowest:.1}, on ground {}, in water {:.1?}",
                at.dot(side) - half,
                r.velocity().length(),
                waits > 0.5,
                bad[0],
                bad[1],
                bad[2],
                w.feet(),
                w.stands_on().is_some(),
                touch.under_water(&near, w.feet()),
            );
        }
    }
    println!(
        "{name}: {starts} rides: {over} go over the edge, {beached} let go, {stands} stand at the edge, {elsewhere} elsewhere; she in the air {dry}, in the ground {inside}, jumps {jumps}, no way off {no_off}; riders who then fall more than 8 m {fell}, at most {deepest_fall:.0} m"
    );
}
