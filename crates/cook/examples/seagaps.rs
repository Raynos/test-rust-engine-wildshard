//! How far a wave tears neighbouring groups apart, because each keeps its points' extra values in steps of its own range:
//!   cargo run --release -p cook --example seagaps -- <zone.wshard>
//! Looks at level sheets with extra values, in their finest form. For every place that several groups share: how far their extra values differ.
use format::{
    group::{Group, extra, parts},
    zone::{Unpacker, ZoneFile},
};
use std::collections::BTreeMap;

fn main() {
    let old = std::fs::read(std::env::args().nth(1).expect("a zone")).expect("reads it");
    let mut room = vec![0u128; old.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..old.len()].copy_from_slice(&old);
    let file =
        ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&room)[..old.len()]).expect("a zone file");
    let (mut u, mut base, mut near) = (Unpacker::default(), Group::default(), Group::default());
    // By material and place in 1/64 m: the group and the four values as it reads them.
    let mut all: BTreeMap<(u16, [i64; 3]), Vec<(u32, [f32; 4])>> = BTreeMap::new();
    let mut g = 0;
    let many = file.parts().expect("its parts").groups.len() as u32;
    let mut unread = 0;
    while g < many {
        if let Err(e) = file.read_group(g, None, &mut u, &mut base) {
            if unread == 0 {
                println!("group {g}: {e}");
            }
            unread += 1;
            g += 1;
            continue;
        }
        if file.read_group(g, Some(&base), &mut u, &mut near).is_ok() {
            for (c, n) in base.clusters.iter().zip(&near.clusters) {
                if n.parts & parts::EXTRA == 0 || c.source != u16::MAX {
                    continue;
                }
                for i in 0..c.points as usize {
                    let (p, q) = (
                        &base.points[c.first_point as usize + i],
                        &near.points[n.first_point as usize + i],
                    );
                    let at = p.at(c.unit).map(|v| (v * 64.0).round() as i64);
                    let e = std::array::from_fn(|k| extra(q.extra[k], near.ranges[4 + k]));
                    all.entry((c.material, at)).or_default().push((g, e));
                }
            }
        }
        g += 1;
    }
    let mut by: BTreeMap<u16, (usize, usize, [f32; 4], Vec<f32>, i64, i64)> = BTreeMap::new();
    for ((m, at), list) in &all {
        let s = by
            .entry(*m)
            .or_insert((0, 0, [0.0; 4], vec![], i64::MAX, i64::MIN));
        s.0 += 1;
        s.4 = s.4.min(at[1]);
        s.5 = s.5.max(at[1]);
        if list.iter().any(|l| l.0 != list[0].0) {
            s.1 += 1;
            let off: [f32; 4] = std::array::from_fn(|k| {
                list.iter()
                    .map(|l| (l.1[k] - list[0].1[k]).abs())
                    .fold(0.0, f32::max)
            });
            for k in 0..4 {
                s.2[k] = s.2[k].max(off[k]);
            }
            s.3.push(off.iter().sum());
        }
    }
    println!("{g} groups, {unread} unread");
    for (m, (n, shared, most, mut sums, lo, hi)) in by {
        sums.sort_by(f32::total_cmp);
        let at = |q: f32| {
            sums.get((sums.len() as f32 * q) as usize)
                .copied()
                .unwrap_or(0.0)
        };
        println!(
            "material {m}: {n} places, y {:.1} to {:.1}, {shared} shared by groups; most apart {most:.5?}; the four together: middle {:.5}, 9 of 10 under {:.5}; exactly alike {}",
            lo as f32 / 64.0,
            hi as f32 / 64.0,
            at(0.5),
            at(0.9),
            sums.iter().filter(|v| **v == 0.0).count()
        );
    }
}
