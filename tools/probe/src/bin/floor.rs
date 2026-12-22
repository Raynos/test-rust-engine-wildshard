//! `floor files..`: what an all-round coarse version costs, seen or not, by how wrong it may be.
use probe::*;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let zones: Vec<Z> = a.iter().map(|p| read(p)).collect();
    // Bytes of its own clusters, by group.
    let own: Vec<(Vec<f64>, Vec<f64>)> = a
        .iter()
        .map(|p| {
            let f = draw::read(p);
            let mut o = vec![0.0; f.g.len()];
            let mut l = o.clone();
            for (pg, s) in f.sizes.iter().enumerate() {
                let all: f64 = s.iter().map(|&b| f64::from(b)).sum();
                for k in 0..64 {
                    if s[k] > 0 {
                        let g = f.group_of[pg][k] as usize;
                        o[g] += f64::from(s[k]);
                        l[g] += f64::from(f.wire[pg]) * f64::from(s[k]) / all;
                    }
                }
            }
            (o, l)
        })
        .collect();
    println!(
        "the ten files: {:.0} MB of clusters in {:.0} MB of pages",
        own.iter().flat_map(|o| &o.0).sum::<f64>() / 1e6,
        zones.iter().map(|z| f64::from(z.pages)).sum::<f64>() * 0.016384
    );
    let mut w = Walker::new(&zones);
    println!(
        "px wrong | height | groups, all round | MB on the card | MB on the line | of it within 1 km, card"
    );
    for q in [1.0f32 / 16.0, 0.125, 0.25, 0.5, 1.0] {
        for h in [2.0, 30.0, 400.0, 1667.0, 6000.0] {
            let (mut n, mut card, mut line, mut near) = (0, 0.0, 0.0, 0.0);
            for (x, z) in [(40.0, 25.0), (1700.0, -1100.0), (-2240.0, 2820.0)] {
                w.wanted(&zones, [x, h, z], 40, q, |_, k, i, d, _| {
                    n += 1;
                    card += own[k].0[i as usize];
                    line += own[k].1[i as usize];
                    if d < 1000.0 {
                        near += own[k].0[i as usize];
                    }
                });
            }
            println!(
                "{:5.1} | {h:5.0} | {:6} | {:7.1} | {:7.1} | {:6.1}",
                1.7 / q,
                n / 3,
                card / 3e6,
                line / 3e6,
                near / 3e6
            );
        }
    }
}
