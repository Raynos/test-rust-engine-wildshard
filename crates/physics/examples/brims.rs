//! Does any water that one can swim in reach further than what holds it?
//! `cargo run --release -p physics --example brims -- zone.wshard zone.water`
//!
//! Lists the places where it ends in open air: the ground beside the last cell is more than a metre lower than the
//! water, and no wall stands between. Whoever walks there would swim in the air.
//!
//! A zone may say of one circle that its water is meant to end there, by a line `open x z radius` in its `.water`
//! (`zone.water.open`). What is dry inside of it is left out, and told with its number and where it is.

#[allow(dead_code)]
mod zone;

use std::collections::HashSet;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, Near, Touch, Water};
use zone::Zone;

const CELL: f32 = 2.0;
/// Cells from the middle to the zone's edge. What lies beyond is the neighbour's.
const EDGE: i32 = 125;
const OPEN: f32 = 1.0;
/// No circle may be wider: that of the Maelstrom in Driftwood, the one throat that is drawn.
const WIDEST: f32 = 32.0;
/// A cell beside the water, the water's height, and how far below it the ground is.
type Open = ((i32, i32), f32, f32);
const HERE: [Near; 1] = [Near {
    zone: 0,
    at: Vec3::ZERO,
}];

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = Zone::open(&args[0]);
    let solid = file.solid();
    let text = std::fs::read_to_string(&args[1]).expect("the water");
    let water = Water::read(&text).expect("water");
    let throats: Vec<Vec3> = (text.lines())
        .filter_map(|l| l.strip_prefix("open "))
        .map(|l| {
            let n: Vec<f32> = l
                .split(' ')
                .map(|n| n.parse().expect("open x z radius"))
                .collect();
            Vec3::new(n[0], n[2], n[1])
        })
        .collect();
    assert!(
        throats.len() < 2,
        "a zone may have one opening in its water, not {}",
        throats.len()
    );
    assert!(
        throats.iter().all(|t| t.y <= WIDEST),
        "an opening wider than {WIDEST} m"
    );
    let meant = |at: Vec3| throats.iter().any(|t| (at - *t).with_y(0.0).length() < t.y);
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
    let place = |x: i32, z: i32| Vec3::new(x as f32 * CELL, 0.0, z as f32 * CELL);
    let (mut cells, mut open, mut steps, mut left_out) = (0, vec![], 0, vec![]);
    let ball = Body::ball(0.05);
    for z in -EDGE..=EDGE {
        for x in -EDGE..=EDGE {
            let Some(high) = water.level(place(x, z)) else {
                continue;
            };
            cells += 1;
            for (i, j) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                let (x, z) = (x + i, z + j);
                if x.abs() >= EDGE || z.abs() >= EDGE {
                    continue;
                }
                let next = water.level(place(x, z));
                if next.is_some_and(|n| n > high - OPEN) {
                    continue;
                }
                let at = place(x - i, z - j).with_y(high - 0.3);
                fetch(&mut touch, at);
                // From inside a wall or the ground nobody comes there.
                if touch.out_of(&HERE, &ball, at) != Vec3::ZERO {
                    continue;
                }
                let to = Vec3::new(i as f32, 0.0, j as f32) * CELL;
                if touch.sweep(&HERE, &ball, at, to).is_some() {
                    continue;
                }
                // From a little above the water and from higher up: whatever starts under a beach or in a cliff falls through.
                let ground = [2.0f32, 6.0, 20.0]
                    .iter()
                    .filter_map(|up| {
                        let from = at + to + Vec3::Y * *up;
                        let hit = touch.sweep(&HERE, &ball, from, Vec3::Y * (-90.0 - up));
                        hit.map(|h| h.point.y)
                    })
                    .fold(high - 90.0, f32::max);
                if ground > high - OPEN {
                    continue;
                }
                if next.is_some() {
                    steps += 1;
                } else if meant(place(x, z)) {
                    left_out.push(place(x, z));
                } else {
                    open.push(((x, z), high, high - ground));
                }
            }
        }
    }
    println!(
        "{}: {cells} cells of water; it ends in open air at {} places, and falls to lower water at {steps}",
        args[0],
        open.len()
    );
    for t in &throats {
        let side = |v: fn(f32, f32) -> f32, of: fn(&Vec3) -> f32| {
            left_out.iter().map(of).reduce(v).unwrap_or(f32::NAN)
        };
        println!(
            "  left out: {} places in the circle round x {}, z {}, {} m wide to each side, that the zone says is open; they lie at x {}..{}, z {}..{}",
            left_out.len(),
            t.x,
            t.z,
            t.y,
            side(f32::min, |p| p.x),
            side(f32::max, |p| p.x),
            side(f32::min, |p| p.z),
            side(f32::max, |p| p.z)
        );
    }
    // Those within 3 cells of each other are one place.
    let mut left: HashSet<usize> = (0..open.len()).collect();
    while let Some(&first) = left.iter().min() {
        left.remove(&first);
        let (mut group, mut k) = (vec![first], 0);
        while k < group.len() {
            let (a, high, _) = open[group[k]];
            let near = |&&i: &&usize| {
                let (b, other, _) = open[i];
                (a.0 - b.0).abs().max((a.1 - b.1).abs()) <= 3 && (other - high).abs() < 2.0
            };
            let more: Vec<usize> = left.iter().filter(near).copied().collect();
            more.iter().for_each(|i| {
                left.remove(i);
            });
            group.extend(more);
            k += 1;
        }
        let all = || group.iter().map(|&i| open[i]);
        let range = |v: fn(Open) -> i32| {
            let list = || all().map(v);
            (list().min().unwrap_or(0) * 2, list().max().unwrap_or(0) * 2)
        };
        let (xs, zs) = (range(|o| o.0.0), range(|o| o.0.1));
        let most = all().map(|o| o.2).fold(0.0, f32::max);
        println!(
            "  x {}..{}, z {}..{}: {} cells, water at {:.1}, up to {most:.1} m over the ground",
            xs.0,
            xs.1,
            zs.0,
            zs.1,
            group.len(),
            open[first].1
        );
    }
}
