//! Runs at every railing, thin wall and post from both sides, and says who is held, who goes through and who gets over it.
//! `rails zone.wshard|zone.solid boxes.txt [least metres of it over the floor, 0.7]`
//!
//! `boxes.txt` is from `cook --example boxes`. A railing is a box up to 0.16 m thin across its way, at least 0.5 m long, and
//! its top is 0.7 to 1.6 m over a floor that somebody can stand on 0.9 m before it.
use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, Near, Touch};
use physics::{EYES, Walker, Wish};
use std::collections::BTreeMap;
#[allow(dead_code)] // Nothing moves here.
mod zone;

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let zone = zone::Zone::open(&args[0]);
    let solid = zone.solid();
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3, v: Vec3| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        loop {
            let n = touch.plan(&near, at, v, &mut asks);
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
    let person = Body::capsule(0.3, physics::TALL);
    let text = std::fs::read_to_string(&args[1]).expect("the boxes");
    let mut list: Vec<[Vec3; 4]> = text
        .lines()
        .map(|l| {
            let n: Vec<f32> = l.split(' ').map(|n| n.parse().expect("a number")).collect();
            [0, 3, 6, 9].map(|i| Vec3::new(n[i], n[i + 1], n[i + 2]))
        })
        .collect();
    // Neighbours after each other, or every one would ask for all its pages anew.
    list.sort_by_key(|b| [b[0].x, b[0].z, b[0].y].map(|v| (v / 16.0).floor() as i32));
    let mut told: BTreeMap<String, [u32; 5]> = BTreeMap::new();
    let mut lines = vec![];
    let mut skipped: BTreeMap<String, u32> = BTreeMap::new();
    for [mid, a, b, c] in list {
        if mid.x.abs() > 245.0 || mid.z.abs() > 245.0 {
            continue;
        }
        let axes = [a, b, c];
        let long = *axes
            .iter()
            .max_by(|a, b| a.with_y(0.0).length().total_cmp(&b.with_y(0.0).length()))
            .expect("three");
        let way = long.with_y(0.0).normalize_or_zero();
        let across = Vec3::new(-way.z, 0.0, way.x);
        let thick: f32 = 2.0 * axes.iter().map(|v| v.dot(across).abs()).sum::<f32>();
        let length = 2.0 * long.length();
        if thick > 0.16 || length < 0.5 {
            continue;
        }
        let slope = long.y.abs() / long.length();
        // At the box's own middle: what stands up of it there.
        let high: f32 = axes.iter().filter(|v| **v != long).map(|v| v.y.abs()).sum();
        let top = mid.y + high;
        let sort = if slope > 0.2 { "on stairs" } else { "level" };
        let form = if high * 2.0 < 0.2 { "bar" } else { "panel" };
        for (side, slant) in [
            (1.0f32, 0.0f32),
            (-1.0, 0.0),
            (1.0, 1.0),
            (1.0, -1.0),
            (-1.0, 1.0),
            (-1.0, -1.0),
        ] {
            // As far before it as there is room, up to 0.9 m.
            let mut why = "no floor";
            for off in [0.9f32, 0.65, 0.45] {
                let from = mid + across * side * off - way * slant * off * 0.5;
                for _ in 0..3 {
                    fetch(&mut touch, from, Vec3::ZERO);
                }
                // The floor: 0.7 to 1.6 m under the top of it.
                let start = from.with_y(top + 0.25);
                let Some(h) = touch.sweep(&near, &Body::ball(0.05), start, Vec3::Y * -1.9) else {
                    continue;
                };
                let floor = start.y - 1.9 * h.part - 0.05;
                if h.normal.y < 0.75 || !(0.7..=1.6).contains(&(top - floor)) {
                    continue;
                }
                let base = from.with_y(floor + 0.03);
                if touch.out_of(&near, &person, base + Vec3::Y * 0.93).length() > 0.02 {
                    why = "no room";
                    continue;
                }
                let mut w = Walker::new(base + Vec3::Y * EYES, Vec3::ZERO);
                for _ in 0..10 {
                    w.go(&touch, &near, Wish::default(), DT);
                }
                if (w.feet() - base).length() > 0.3 {
                    continue;
                }
                let to = (across * -side + way * slant).normalize();
                let wish = Wish {
                    way: to,
                    run: true,
                    look: to,
                    ..Default::default()
                };
                let (mut end, mut top_feet) = ("held", f32::MIN);
                for _ in 0..90 {
                    fetch(&mut touch, w.feet(), w.velocity());
                    w.go(&touch, &near, wish, DT);
                    let off = (w.feet() - mid).dot(across) * side;
                    if off > -0.15 {
                        top_feet = top_feet.max(w.feet().y);
                    }
                    if (w.feet() - mid).dot(way).abs()
                        > length * 0.5 * way.dot(long.normalize()).abs() + 0.2
                    {
                        end = "went round";
                        break;
                    }
                    if off < -0.45 {
                        end = if top_feet > top - 0.25 {
                            "over"
                        } else {
                            "through"
                        };
                        break;
                    }
                }
                why = "";
                let n = told
                    .entry(format!(
                        "{sort}, {form}, {}",
                        if slant == 0.0 { "straight" } else { "aslant" }
                    ))
                    .or_default();
                n[0] += 1;
                n[match end {
                    "held" => 1,
                    "through" => 2,
                    "over" => 3,
                    _ => 4,
                }] += 1;
                if end == "through" || end == "over" {
                    lines.push(format!("{end} slant {slant} {sort} {form} at {:.2},{:.2},{:.2} from {:.2},{:.2},{:.2} thick {thick:.3} top {:.2} over the floor", mid.x, mid.y, mid.z, base.x, base.y, base.z, top - floor));
                }
                break;
            }
            if !why.is_empty() {
                *skipped
                    .entry(format!("{sort}, {form}: {why}"))
                    .or_insert(0u32) += 1;
            }
        }
    }
    println!("| railing | tries | held | through | over | round |\n|---|---|---|---|---|---|");
    for (k, n) in &told {
        println!(
            "| {k} | {} | {} | {} | {} | {} |",
            n[0], n[1], n[2], n[3], n[4]
        );
    }
    println!("not tried: {skipped:?}");
    lines.sort();
    for l in lines {
        println!("{l}");
    }
}
