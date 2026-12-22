//! `seats files..`: how far out each part of a zone matters: its far record's error, its coarse groups, its copies.
use probe::*;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    println!(
        "zone | far record wrong, m | that in px at 1.2, 5.1, 8, 14.4 km | groups, of them with error over 0.5, 1, 2, 4 m | copies' groups: MB of pages, reach of the furthest, m | copies: gone by, m (half, 90%, last); shown further than 1.2 km (share), 0.6 km"
    );
    let zones: Vec<Z> = a.iter().map(|p| read(p)).collect();
    for (p, z) in a.iter().zip(&zones) {
        let f = draw::read(p);
        let e = z.g[z.top as usize].error;
        let px = |km: f32| 1.7 * e * K / (km * 1000.0);
        let over = |m: f32| z.g.iter().filter(|g| !g.model && g.error > m).count();
        // A batch is drawn within its error x K, each copy until it is gone.
        let mut out: Vec<f32> = vec![];
        let mut far = 0f32;
        let mut mb = 0.0;
        for (i, g) in f.g.iter().enumerate().filter(|(_, g)| g.batch) {
            let reach = z.g[i].error.min(g.e) * K;
            if g.e < format::NEVER {
                far = far.max(reach);
            }
            mb += f64::from(g.n) * 0.016384;
            for c in &g.copies {
                out.push(if c.gone > 0.0 { reach.min(c.gone) } else { reach });
            }
        }
        out.sort_by(f32::total_cmp);
        let at = |s: f64| out.get(((out.len().max(1) - 1) as f64 * s) as usize).copied().unwrap_or(0.0);
        let past = |m: f32| 100.0 * out.iter().filter(|&&d| d > m).count() as f64 / out.len().max(1) as f64;
        println!(
            "{:12} | {e:5.1} | {:4.1} {:4.1} {:4.1} {:4.1} | {:5} {:4} {:4} {:4} {:4} | {mb:5.1} {far:6.0} | {:6} copies: {:5.0} {:5.0} {:5.0}; {:4.1}% {:4.1}%",
            p.rsplit('/').next().unwrap(),
            px(1.2),
            px(5.1),
            px(8.0),
            px(14.4),
            z.g.len(),
            over(0.5),
            over(1.0),
            over(2.0),
            over(4.0),
            out.len(),
            at(0.5),
            at(0.9),
            at(1.0),
            past(1200.0),
            past(600.0)
        );
    }
    let cost: Vec<Vec<f64>> = a.iter().map(|p| {
        let raw = std::fs::read(p).unwrap(); let mut words = vec![0u32; raw.len().div_ceil(4)]; bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
        let s = format::Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..raw.len()]).unwrap();
        let words = s.textures.iter().count() * 4 + s.texture_mips.iter().count() * 4 + s.root.header.tile_count as usize + 4;
        let c = vec![s.materials.iter().count() as f64, s.tables.models.len() as f64, s.lights.iter().count() as f64, words as f64];
        println!("{:12} materials {}, models {}, lamps {}, words about textures {}, shader groups {}, bytes of fields {:.1} MB", p.rsplit('/').next().unwrap(), c[0], c[1], c[2], c[3], s.shader_groups.len(), s.fields.len() as f64 / 1e6); c
    }).collect();
    let names = ["materials", "models", "lamps", "words"];
    println!("budgets of the draft");
    line(&cost, &[8192.0, 16384.0, 4096.0, 65536.0], &names);
    println!("models and words twice, lamps twice");
    line(&cost, &[8192.0, 32768.0, 8192.0, 131072.0], &names);
    // How many zones still want more than their far record, all of them different.
    for px in [1.7f32, 3.4, 6.8, 14.0, 27.0] {
        let q = 1.7 / px;
        let n = (-90..=90i32)
            .flat_map(|z| (-90..=90i32).map(move |x| (x, z)))
            .filter(|&(x, z)| {
                let k = &zones[kind(x, z, zones.len())];
                stream::pos::box_dist([-x as f32 * 562.5, 400.0, -z as f32 * 562.5], &k.g[k.top as usize].bx)
                    < k.far * q
            })
            .count();
        let blocks = std::f32::consts::PI * (48.0 * K * q / PITCH).powi(2);
        println!(
            "{px:4.1} px: {n:6} zones within reach of their own files (of 32,761); a block that is 48 m wrong may stand in from {:.1} km on: {blocks:.0} zones nearer than that",
            48.0 * K * q / 1000.0
        );
    }
}

/// Seats by the draft's rule in a world where neighbours differ: how many kinds sit, how near the first one without is.
fn line(cost: &[Vec<f64>], room: &[f64], names: &[&str]) {
    let mut s = 99u32;
    let mut r = || {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        (s >> 8) as f64 / 16_777_216.0
    };
    let (mut sat, mut skip, mut edge, mut edge_skip, mut why) =
        (vec![], vec![], vec![], vec![], vec![0; names.len() + 1]);
    for _ in 0..4000 {
        let p = [(r() - 0.5) * 30000.0, (r() - 0.5) * 30000.0];
        let c = [(p[0] / 562.5).round() as i32, (p[1] / 562.5).round() as i32];
        let mut near: Vec<(f64, usize)> = (-6..=6i32)
            .flat_map(|z| (-6..=6i32).map(move |x| (c[0] + x, c[1] + z)))
            .map(|(x, z)| {
                let d = [
                    (p[0] - f64::from(x) * 562.5).abs() - 281.25,
                    (p[1] - f64::from(z) * 562.5).abs() - 281.25,
                ]
                .map(|d| d.max(0.0));
                (d[0].hypot(d[1]), kind(x, z, cost.len()))
            })
            .collect();
        near.sort_by(|a, b| a.0.total_cmp(&b.0));
        for (first_fit, n_out, e_out) in [(false, &mut sat, &mut edge), (true, &mut skip, &mut edge_skip)] {
            let (mut n, mut used, mut first) = (0, vec![0.0; room.len()], f64::MAX);
            for &(d, k) in &near {
                if n == 22 {
                    if !first_fit {
                        why[names.len()] += 1;
                    }
                    first = first.min(d);
                    break;
                }
                let broken = (0..room.len()).find(|&b| used[b] + cost[k][b] > room[b]);
                if let Some(b) = broken {
                    first = first.min(d);
                    if first_fit {
                        continue;
                    }
                    why[b] += 1;
                    break;
                }
                n += 1;
                for b in 0..room.len() {
                    used[b] += cost[k][b];
                }
            }
            n_out.push(n as f64);
            e_out.push(first);
        }
    }
    let q = |v: &mut Vec<f64>| {
        v.sort_by(f64::total_cmp);
        format!("worst {:.0}, 5% {:.0}, half {:.0}", v[0], v[v.len() / 20], v[v.len() / 2])
    };
    println!(
        "  stop at the first: seats {}; the first without a seat is at m {} | first fit: seats {}, first without {}",
        q(&mut sat),
        q(&mut edge),
        q(&mut skip),
        q(&mut edge_skip)
    );
    println!(
        "  what stopped it: {}",
        names
            .iter()
            .chain([&"22 seats"])
            .zip(&why)
            .map(|(n, w)| format!("{n} {:.0}%", *w as f64 / 40.0))
            .collect::<Vec<_>>()
            .join(", ")
    );
}
