//! `turn files.. [metres..]`: what a sudden turn and a step from behind a wall ask of the inner loop. With heights in
//! metres: only the turn, at those heights.
use probe::draw::*;
use std::collections::{HashMap, HashSet};
type Set = HashMap<(usize, u32), u32>;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let own: Vec<f32> = std::env::args().skip(1).filter_map(|x| x.parse().ok()).collect();
    let heights = if own.is_empty() { vec![2.0, 30.0, 100.0, 400.0, 1667.0] } else { own.clone() };
    let w = World::new(&a);
    let ground = |x: f32, z: f32| {
        w.files[w.cells
            [((z / 562.5).round() as i32 + 40) as usize * 81 + ((x / 562.5).round() as i32 + 40) as usize]
            .2]
            .ground
    };
    let see = |c: Cam, q: f32| -> Set {
        w.draw(c, q);
        w.groups()
    };
    let mb = |s: &mut dyn Iterator<Item = (usize, u32)>| {
        let (mut n, mut a, mut b) = (0, 0.0, 0.0);
        for g in s {
            let z = w.size(g);
            n += 1;
            a += z.0;
            b += z.1;
        }
        (n, a / 1e6, b / 1e6)
    };
    println!(
        "TURN of 180 degrees, full detail (1.7 px): groups that the new view sees and the old one didn't, coarse first"
    );
    println!(
        "height | new view: groups, MB on the card | of it new: groups MB | MB to be within 27 px, 14 px, 6.8 px, 3.4 px, 1.7 px"
    );
    let spots =
        [(40.0f32, 25.0f32, 0.3f32), (1700.0, -1100.0, 2.4), (-2240.0, 2820.0, 4.0), (900.0, 1500.0, 1.1)];
    for high in heights {
        for &(x, z, yaw) in &spots[..if high > 200.0 { 1 } else { 3 }] {
            let at = [x, ground(x, z) + high, z];
            let pitch = if high < 10.0 {
                0.0
            } else if high < 200.0 {
                -0.15
            } else {
                -0.4
            };
            let old = see(Cam { at, yaw, pitch }, 1.0);
            let back = Cam { at, yaw: yaw + std::f32::consts::PI, pitch };
            // Coarse to fine: everything seen at each step, on top of what came before.
            let mut have: HashSet<(usize, u32)> = old.keys().copied().collect();
            let mut row = String::new();
            let (mut total, mut full) = (0.0, (0, 0.0, 0.0));
            let mut fresh = (0, 0.0);
            for q in [1.0 / 16.0, 0.125, 0.25, 0.5, 1.0f32] {
                let new = see(back, q);
                if q == 1.0 {
                    full = mb(&mut new.keys().copied());
                }
                let more: Vec<_> = new.keys().copied().filter(|g| !have.contains(g)).collect();
                let m = mb(&mut more.iter().copied());
                total += m.1;
                fresh = (fresh.0 + m.0, fresh.1 + m.1);
                have.extend(more);
                row += &format!(" {total:.1}");
            }
            println!("{high:5.0} | {} {:.1} MB | {} {:.1} MB |{row}", full.0, full.1, fresh.0, fresh.1);
        }
    }
    if !own.is_empty() {
        return;
    }
    println!(
        "\nOUT FROM BEHIND A WALL: share of the picture's pixels whose group hadn't been seen, after so many frames of 1/120 s"
    );
    println!(
        "height speed | 1 frame: pixels, groups, MB | 5 frames | 20 frames | the same when what is seen 0.25 s ahead on the path is loaded too"
    );
    for (high, v) in
        [(2.0f32, 10.0f32), (2.0, 100.0), (10.0, 100.0), (30.0, 100.0), (60.0, 500.0), (400.0, 500.0)]
    {
        let mut sum = [[0.0f64; 3]; 6];
        let mut worst = [0.0f64; 6];
        let n = 4;
        for &(x, z, yaw) in &spots[..n] {
            let dir = [-yaw.sin(), -yaw.cos()];
            let base = ground(x, z) + high;
            let cam = |t: f32| Cam { at: [x + dir[0] * v * t, base, z + dir[1] * v * t], yaw, pitch: -0.05 };
            let start = see(cam(0.0), 1.0);
            let ahead = see(cam(0.25), 1.0);
            for (k, f) in [1.0f32, 5.0, 20.0].into_iter().enumerate() {
                let now = see(cam(f / 120.0), 1.0);
                let all: f64 = now.values().map(|&p| f64::from(p)).sum();
                for (m, second) in [None, Some(&ahead)].into_iter().enumerate() {
                    let miss: Vec<_> = now
                        .iter()
                        .filter(|(g, _)| !start.contains_key(g) && second.is_none_or(|s| !s.contains_key(g)))
                        .collect();
                    let share = miss.iter().map(|(_, p)| f64::from(**p)).sum::<f64>() / all;
                    let i = m * 3 + k;
                    sum[i][0] += share / n as f64;
                    sum[i][1] += miss.len() as f64 / n as f64;
                    sum[i][2] += mb(&mut miss.iter().map(|(g, _)| **g)).1 / n as f64;
                    worst[i] = worst[i].max(share);
                }
            }
        }
        let show = |i: usize| {
            format!(
                "{:.2}% (worst {:.2}%) {:.0} {:.2}",
                sum[i][0] * 100.0,
                worst[i] * 100.0,
                sum[i][1],
                sum[i][2]
            )
        };
        println!(
            "{high:4.0} {v:4.0} | {} | {} | {} || {} | {} | {}",
            show(0),
            show(1),
            show(2),
            show(3),
            show(4),
            show(5)
        );
    }
}
