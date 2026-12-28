//! `copies <zone file as players get it> <x> <y> <z> <to x> <to y> <to z> <pack, for the names>`: how many copies of models the card
//! has to look at from a place, and which models they are.
use format::batch::Batch;
use format::zone::{Unpacker, ZoneFile};
use format::{group_flags, lod};
use glam::Vec3;
use std::collections::HashMap;

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let n: Vec<f32> = a[1..7].iter().map(|v| v.parse().expect("a number")).collect();
    let (eye, to) = (Vec3::new(n[0], n[1], n[2]), Vec3::new(n[3], n[4], n[5]));
    let bytes = std::fs::read(&a[0]).expect("reads the zone");
    let mut room = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..bytes.len()].copy_from_slice(&bytes);
    let z = ZoneFile::read(&bytemuck::cast_slice(&room)[..bytes.len()]).expect("a zone file");
    let pack = a.get(7).map(|p| cook::wspack::Pack::read(&std::fs::read(p).expect("the pack")).expect("a pack"));
    let names: HashMap<u32, String> = pack.iter().flat_map(|p| &p.json.meshes).map(|m| (format::name_hash(&m.name), m.name.clone())).collect();
    let models = z.models().expect("models");
    let ball = |m: usize| models[m].sphere[..3].iter().map(|v| v * v).sum::<f32>().sqrt() + models[m].sphere[3];
    let ahead = (to - eye).normalize();
    // The page's own view: 60 degrees high, twice as wide as high.
    let right = ahead.cross(Vec3::Y).normalize();
    let up = right.cross(ahead);
    let (high, wide) = (0.57735f32, 0.57735 * 2.0154);
    let sees = |c: Vec3, r: f32| {
        let at = c - eye;
        let (d, x, y) = (at.dot(ahead), at.dot(right).abs(), at.dot(up).abs());
        d > -r && (x - wide * d) / (1.0 + wide * wide).sqrt() < r && (y - high * d) / (1.0 + high * high).sqrt() < r
    };
    let mut u = Unpacker::default();
    let mut sums = [0usize; 5];
    let mut by: HashMap<u16, [f32; 6]> = HashMap::new();
    for (g, r) in z.groups.records.iter().enumerate().filter(|(_, r)| r.flags & group_flags::BATCH != 0) {
        let mut b = Batch::default();
        b.read_line(z.group(g as u32, false, &mut u).expect("a pack")).expect("placements");
        let all = || b.list.iter().map(|i| Vec3::from(i.pos));
        let (low, high) = (all().reduce(Vec3::min).unwrap_or_default(), all().reduce(Vec3::max).unwrap_or_default());
        let s = (low + high) / 2.0;
        let own = b.runs.iter().map(|r| ball(r.model as usize)).fold(0.0, f32::max);
        let size = high.distance(s) + own;
        let away = (s.distance(eye) - size).max(0.0);
        let near = away < r.error * lod::K_OVER_LIMIT;
        let seen = near && sees(s, size + 2.0);
        for run in &b.runs {
            let list = &b.list[run.first as usize..][..run.count as usize];
            let alive = list.iter().filter(|i| run.gone_at == 0.0 || Vec3::from(i.pos).distance(eye) < run.gone_at).count();
            let count = list.len();
            let of = by.entry(run.model).or_default();
            of[0] += count as f32;
            (of[3], of[4]) = (run.gone_at, of[4].max(size));
            sums[0] += count;
            if near { sums[1] += count; of[1] += count as f32; }
            if seen {
                sums[2] += count;
                of[2] += count as f32;
                sums[3] += alive;
                sums[4] += list.iter().filter(|i| sees(Vec3::from(i.pos), 4.0)).count();
            }
        }
    }
    println!("{} copies of {} models; in batches that are near enough {}; in view of the eye {}; of those not yet gone {}, and in view themselves {}", sums[0], by.len(), sums[1], sums[2], sums[3], sums[4]);
    let mut by: Vec<_> = by.into_iter().collect();
    by.sort_by(|a, b| b.1[2].total_cmp(&a.1[2]));
    let few = by.iter().filter(|b| b.1[0] < 4.0).count();
    println!("{few} models stand fewer than 4 times");
    for (m, v) in by.iter().take(40) {
        let name = &models[*m as usize].name;
        println!("{:>8} {:>8} {:>8}  gone at {:>4}, batches to {:>5.1} m, ball {:.1} m  {}", v[0], v[1], v[2], v[3], v[4], ball(*m as usize), names.get(name).cloned().unwrap_or(name.to_string()));
    }
}
