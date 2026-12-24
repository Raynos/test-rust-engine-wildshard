//! A server's step: so many walkers in one zone, 30 steps a second, each going its own way.
//! `cargo run --release -p physics --example crowd -- [zone.wshard,...] [walkers] [steps] [threads,...]`
//!
//! First as before, with one scene for all; then each with its own, on every number of threads. All must
//! end at the same places, whatever the number.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, Crowd, EYES, Near, One, Pages, Touch, Walker, Wish};
use std::time::Instant;

const DT: f32 = 1.0 / 30.0;

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
}

fn load(pages: &mut Pages, shard: &format::Shard, near: &[Near]) {
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("its shapes");
    let (mut asks, mut page) = ([Ask::Tables { zone: 0 }; 6], [0; SLOT]);
    // A bit further on each time, until nothing is missing anywhere.
    let mut quiet = 0;
    for k in 0u32.. {
        let at = Vec3::new((k % 5) as f32 - 2.0, 0.0, (k / 5 % 5) as f32 - 2.0) * 120.0;
        let n = pages.plan(near, at, Vec3::ZERO, &mut asks);
        quiet = if n == 0 { quiet + 1 } else { 0 };
        if quiet > 50 {
            break;
        }
        for ask in &asks[..n] {
            match *ask {
                Ask::Tables { zone } => pages.put_tables(zone, shard.solid),
                Ask::Page { zone, page: p } => {
                    let e = &solid.pages[p as usize];
                    let packed = &shard.solid_pages[e.offset as usize..][..e.stored as usize];
                    solid.unpack(p as usize, packed, &mut page).expect("a page");
                    pages.put_page(zone, p, Some(&page));
                }
            }
        }
    }
    println!("  {} of {} pages here, {} found no slot", pages.stats().pages, solid.pages.len(), pages.stats().short);
}

/// What walker `w` wants in step `k`: another way every two seconds, sometimes a jump, a rest now and then.
fn wish(w: usize, k: usize) -> Wish {
    let mut r = Rng((w * 7919 + (k + w % 60) / 60 * 104_729) as u32);
    r.next();
    let (turn, what) = (r.next() * std::f32::consts::TAU, r.next());
    let way = if what < 0.15 { Vec3::ZERO } else { Vec3::new(turn.cos(), 0.0, turn.sin()) };
    Wish { way, run: what > 0.6, jump: what > 0.8 && (k + w % 60) % 60 == 20, ..Default::default() }
}

fn times(name: &str, mut ms: Vec<f64>, places: &[Vec3], cpu: f64) {
    let sum = places.iter().flat_map(|p| p.to_array()).fold(0u64, |h, x| (h ^ u64::from(x.to_bits())).wrapping_mul(0x100_0000_01b3));
    let mean = ms.iter().sum::<f64>() / ms.len() as f64;
    ms.sort_by(f64::total_cmp);
    let at = |p: f64| ms[((ms.len() - 1) as f64 * p) as usize];
    println!("  {name}: ms a step: mean {mean:.2}, middle {:.2}, p99 {:.2}, most {:.2}; {cpu:.2} ms of processor; ends at {sum:016x}", at(0.5), at(0.99), at(1.0));
}

/// Milliseconds of processor time that this program has used.
fn cpu() -> f64 {
    let out = std::process::Command::new("ps").args(["-o", "time=", "-p", &std::process::id().to_string()]).output().expect("ps");
    let text = String::from_utf8_lossy(&out.stdout).into_owned();
    text.trim().split(':').fold(0.0, |s, p| s * 60.0 + p.parse::<f64>().unwrap_or(0.0)) * 1000.0
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let files = args.first().map_or("out/play/village.wshard,out/play/pine-hollow.wshard,out/play/cratefall.wshard", |s| s);
    let number = |k: usize, or: usize| args.get(k).map_or(or, |n| n.parse().expect("a number"));
    let (count, steps) = (number(1, 1000), number(2, 600));
    let threads: Vec<usize> = args.get(3).map_or("1,2,4,8", |s| s).split(',').map(|n| n.parse().expect("a number")).collect();
    for path in files.split(',') {
        println!("{path}: {count} walkers, {steps} steps of {:.0} ms", DT * 1000.0);
        let bytes = std::fs::read(path).expect("the file");
        let mut words = vec![0u128; bytes.len().div_ceil(16)];
        bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
        let shard = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()]).expect("a shard");
        let near = [Near::default()];
        let mut touch = Touch::new();
        load(&mut touch, &shard, &near);
        let (mut r, mut starts) = (Rng(5), Vec::new());
        while starts.len() < count {
            let top = Vec3::new(r.next() * 400.0 - 200.0, 300.0, r.next() * 400.0 - 200.0);
            let down = Vec3::Y * -600.0;
            let Some(h) = touch.sweep(&near, &Body::capsule(0.3, 1.8), top, down) else { continue };
            starts.push(top + down * h.part + Vec3::Y * (EYES - 0.9 + 0.05));
        }
        let mut all: Vec<Walker> = starts.iter().map(|&s| Walker::new(s, Vec3::ZERO)).collect();
        let (mut ms, from) = (Vec::new(), cpu());
        for k in 0..steps {
            let t = Instant::now();
            for (i, w) in all.iter_mut().enumerate() {
                w.go(&touch, &near, wish(i, k), DT);
            }
            ms.push(t.elapsed().as_secs_f64() * 1000.0);
        }
        let places: Vec<Vec3> = all.iter().map(Walker::feet).collect();
        times("one scene for all", ms, &places, (cpu() - from) / steps as f64);
        let held: u32 = all.iter().map(|w| w.counts.held).sum();
        println!("  held {held}, rescued {}, freed {}", all.iter().map(|w| w.counts.rescued).sum::<u32>(), all.iter().map(|w| w.counts.freed).sum::<u32>());
        for &n in &threads {
            let mut pages = Pages::new();
            load(&mut pages, &shard, &near);
            let mut crowd = Crowd::new(pages, n);
            for (i, &s) in starts.iter().enumerate() {
                crowd.put(i, Some(One::new(Walker::new(s, Vec3::ZERO), near.to_vec())));
            }
            let (mut ms, from) = (Vec::new(), cpu());
            for k in 0..steps {
                crowd.each(|i, one| one.wish = wish(i, k));
                let t = Instant::now();
                crowd.step(DT);
                ms.push(t.elapsed().as_secs_f64() * 1000.0);
            }
            let mut places = Vec::new();
            crowd.each(|_, one| places.push(one.walker.feet()));
            times(&format!("a scene each, {n} threads"), ms, &places, (cpu() - from) / steps as f64);
        }
    }
}
