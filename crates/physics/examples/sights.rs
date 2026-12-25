//! Places to look at a name over a head: open ones with 46 m of sight, and ones with a wall between two people.
//! `sights zone.wshard [zone.water]`. Prints them as lines of JSON, places as the eyes of whoever stands there.

#[allow(dead_code)]
mod zone;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, Near, Touch, Water};
use zone::Zone;

const HERE: [Near; 1] = [Near {
    zone: 0,
    at: Vec3::ZERO,
}];

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = Zone::open(&args[0]);
    let solid = file.solid();
    let water = args
        .get(1)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|t| Water::read(&t).ok());
    let mut touch = Touch::new();
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3| {
        let (mut asks, mut quiet) = ([Ask::Tables { zone: 0 }; 8], 0);
        while quiet < 2 {
            let n = touch.plan(&HERE, at, Vec3::ZERO, &mut asks);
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
    let ball = Body::ball(0.12);
    let foot = Body::ball(0.3);
    // The highest ground at a place, if one can stand there.
    let mut stands = |touch: &mut Touch, x: f32, z: f32, y: Option<f32>| -> Option<Vec3> {
        let (from, down) = match y {
            Some(y) => (y + 3.0, 6.0),
            None => (120.0, 200.0),
        };
        let mut high = from;
        let mut hit = None;
        while high > from - down && hit.is_none() {
            let at = Vec3::new(x, high, z);
            fetch(touch, at);
            fetch(touch, at - Vec3::Y * 10.0);
            hit = touch.sweep(&HERE, &foot, at, Vec3::Y * -20.0);
            high -= 20.0;
        }
        let hit = hit?;
        let feet = Vec3::new(x, hit.point.y, z);
        let wet = water
            .as_ref()
            .and_then(|w| w.level(feet))
            .is_some_and(|h| h > feet.y);
        let body = feet + Vec3::Y * 0.45;
        let free = hit.normal.y > 0.9
            && hit.part > 0.0
            && !wet
            && touch.sweep(&HERE, &foot, body, Vec3::Y * 2.4).is_none();
        (free && feet.y > -60.0).then_some(feet)
    };
    let sees = |touch: &Touch, a: Vec3, b: Vec3, up: f32, side: f32| -> Option<f32> {
        let from = a + Vec3::Y * 1.7;
        let flat = (b - a).with_y(0.0).normalize_or_zero();
        let to = b + Vec3::Y * up + Vec3::new(-flat.z, 0.0, flat.x) * side;
        touch.sweep(&HERE, &ball, from, to - from).map(|h| h.part)
    };
    let (mut open, mut walls) = (0, 0);
    let mut seed = 7u32;
    let mut any = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 8) as f32 / 16_777_216.0
    };
    let p = |v: Vec3| format!("[{:.2}, {:.2}, {:.2}]", v.x, v.y + 1.7, v.z);
    for _ in 0..6000 {
        if open >= 4 && walls >= 4 {
            break;
        }
        let (x, z, turn) = (
            any() * 360.0 - 180.0,
            any() * 360.0 - 180.0,
            any() * std::f32::consts::TAU,
        );
        let Some(a) = stands(&mut touch, x, z, None) else {
            continue;
        };
        let way = Vec3::new(turn.cos(), 0.0, turn.sin());
        let mut put = |touch: &mut Touch, far: f32, aside: f32| {
            let to = a + way * far + Vec3::new(-way.z, 0.0, way.x) * aside;
            stands(touch, to.x, to.z, Some(a.y))
        };
        if open < 4 {
            let all: Vec<Vec3> = [5.0, 40.0, 46.0]
                .iter()
                .filter_map(|d| put(&mut touch, *d, 0.0))
                .collect();
            if all.len() == 3 && all.iter().all(|b| (b.y - a.y).abs() < 2.5) {
                let clear = all.iter().all(|b| {
                    [1.0, 2.2, 2.7]
                        .iter()
                        .all(|up| sees(&touch, a, *b, *up, 0.0).is_none())
                        && sees(&touch, a, *b, 2.3, 1.0).is_none()
                        && sees(&touch, a, *b, 2.3, -1.0).is_none()
                });
                if clear {
                    open += 1;
                    println!(
                        "{{\"open\": {}, \"at\": [{}, {}, {}]}}",
                        p(a),
                        p(all[0]),
                        p(all[1]),
                        p(all[2])
                    );
                }
            }
        }
        if walls < 4 {
            let far = 8.0 + any() * 6.0;
            let Some(b) = put(&mut touch, far, 0.0) else {
                continue;
            };
            let hides = |touch: &Touch, up: f32, side: f32| {
                sees(touch, a, b, up, side).is_some_and(|part| part > 0.2 && part < 0.85)
            };
            let hidden = [0.3, 1.0, 1.7, 2.3, 2.9].iter().all(|up| {
                [-1.3, -0.6, 0.0, 0.6, 1.3]
                    .iter()
                    .all(|side| hides(&touch, *up, *side))
            });
            if !hidden || (b.y - a.y).abs() > 1.5 {
                continue;
            }
            let steps = [3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 10.0]
                .iter()
                .flat_map(|s| [*s, -*s]);
            for aside in steps {
                let Some(c) = put(&mut touch, far, aside) else {
                    continue;
                };
                if (c.y - a.y).abs() < 2.0
                    && [0.6, 1.7, 2.3, 2.8]
                        .iter()
                        .all(|up| sees(&touch, a, c, *up, 0.0).is_none())
                    && [1.0, -1.0]
                        .iter()
                        .all(|side| sees(&touch, a, c, 2.3, *side).is_none())
                {
                    walls += 1;
                    println!(
                        "{{\"wall\": {}, \"behind\": {}, \"out\": {}}}",
                        p(a),
                        p(b),
                        p(c)
                    );
                    break;
                }
            }
        }
    }
    println!("{{\"open\": {open}, \"walls\": {walls}}}");
}
