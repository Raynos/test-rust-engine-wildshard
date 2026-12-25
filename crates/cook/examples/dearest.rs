//! `dearest <file.wshard>`: what each model adds to `cook compare`'s two sums, a full grid of such zones from 400 m up and
//! from the ground. A line each: number, name, copies, size, triangles at its finest, triangles then clusters in both
//! views in % of the page's limit, and triangles, then clusters, of all copies from 125, 250, 500, 1000 and 2000 m above the zone.
//! Model 0 is the zone's own shape. Which way the eye looks is chosen for each distance alone, then the sums are
//! scaled to what the whole file asks for; the last line says by how much.
use cook::levels::read_ends;
use format::Shard;
use glam::Vec3;
use std::collections::HashMap;
use stream::sim::page::{AFFORDABLE, Costs, PLANTS, PLACED, PageFile, over_grid};

/// The distances `Costs` works out: each 1.41 times the last.
const FIRST: f32 = 125.0;
const STEPS: usize = 15;

fn main() -> Result<(), String> {
    let file = std::fs::read(std::env::args().nth(1).ok_or("a file")?).map_err(|e| e.to_string())?;
    let zone = PageFile::read(&file)?;
    let names: Vec<u32> = Shard::parse(&file).map_err(|e| e.to_string())?.tables.models.iter().map(|m| m.name).collect();
    let far = |i: usize| FIRST * (i as f32 * 0.5).exp2();
    // [clusters, triangles] of each model at each distance; the zone's own shape is what's left.
    let mut sums = HashMap::<u32, [[f32; 2]; STEPS]>::new();
    for i in 0..STEPS {
        let all = zone.cost(far(i));
        let mut left = [all.clusters(), all.triangles];
        for (m, (c, t)) in zone.drawn_from(far(i)).1 {
            sums.entry(m).or_default()[i] = [c as f32, t as f32];
            left = [left[0] - c as f32, left[1] - t as f32];
        }
        sums.entry(0).or_default()[i] = left;
    }
    for i in [2, 4, 6] {
        let c = zone.cost(far(i));
        eprintln!("alone {:.0} {:.0} {:.0}", far(i), c.clusters(), c.triangles);
    }
    let costs = Costs::of(&zone);
    // How much a zone at each of those distances counts, clusters or triangles alike.
    let share = |i: usize, d: f32| if d > 16_000.0 { 0.0 } else { (1.0 - ((d / FIRST).max(1.0).log2() * 2.0 - i as f32).abs()).max(0.0) };
    let mut weights = [[[0.0f32; STEPS]; 2]; 2];
    for (v, (high, quality)) in [(400.0, 1.0), (2.0, 0.8)].into_iter().enumerate() {
        let raw: [f32; STEPS] = std::array::from_fn(|i| over_grid(high, 3456.0 / 2234.0, &|d| share(i, d / quality)));
        for k in 0..2 {
            let room = [PLACED, AFFORDABLE][k];
            let plants = if v == 1 { PLANTS[k] / room } else { 0.0 };
            let whole = costs.grid(high, quality)[k] - plants;
            let mine: f32 = (0..STEPS).map(|i| raw[i] * sums.values().map(|s| s[i][k]).sum::<f32>()).sum();
            weights[v][k] = raw.map(|w| w * whole / mine);
            eprintln!("view {v} {}: {:.1} %, scaled by {:.2}", ["clusters", "triangles"][k], (whole + plants) * 100.0, whole / mine * room);
        }
    }
    let (levels, copies, _) = read_ends(&file)?;
    let mut shapes = HashMap::<u32, (usize, Vec3, Vec3)>::new();
    for l in levels.iter().filter(|l| l.from <= 0.0 && l.model > 0) {
        let s = shapes.entry(l.model).or_insert((0, Vec3::MAX, Vec3::MIN));
        s.0 += l.tris.len();
        for p in l.tris.iter().flatten() {
            *s = (s.0, s.1.min(*p), s.2.max(*p));
        }
    }
    for (m, s) in &sums {
        let (n, lo, hi) = shapes.get(m).copied().unwrap_or((0, Vec3::ZERO, Vec3::ZERO));
        let of = |v: usize, k: usize| (0..STEPS).map(|i| s[i][k] * weights[v][k][i]).sum::<f32>() * 100.0;
        println!("{m} {} {} {:.2} {n} {:.3} {:.3} {:.3} {:.3} {}", if *m == 0 { 0 } else { names[*m as usize] }, copies.get(m).copied().unwrap_or(0), (hi - lo).length(), of(0, 1), of(1, 1), of(0, 0), of(1, 0),
            [1, 0].map(|k| [0, 2, 4, 6, 8].map(|i| format!("{:.0}", s[i][k])).join(" ")).join(" "));
    }
    Ok(())
}
