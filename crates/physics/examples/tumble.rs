//! Pushes every loose thing of a zone from eight sides, and says what became of it:
//! `cargo run --release -p physics --example tumble -- zone.wshard zone.loose [thing side]`
//!
//! With a thing and a side, only that trip, and all that happens on it. Somebody walks against it for two seconds and then stands still for ten. It fails if a thing flies off, falls
//! through the ground, never comes to rest or is still solid where it no longer is, or if somebody is stuck in it.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Loose, Near, Pusher, Shown, TALL, Touch, Tumble, Walker, Wish};
use std::time::Instant;

const DT: f32 = 1.0 / 60.0;

struct World<'a> {
    touch: Touch,
    near: Vec<Near>,
    solid: Solid<'a>,
    tables: &'a [u8],
    pages: &'a [u8],
    page: Box<[u32; SLOT]>,
}
impl World<'_> {
    fn fetch(&mut self, at: Vec3) {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        loop {
            let n = self.touch.plan(&self.near, at, Vec3::ZERO, &mut asks);
            if n == 0 {
                return;
            }
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => self.touch.put_tables(zone, self.tables),
                    Ask::Page { zone, page: p } => {
                        let e = &self.solid.pages[p as usize];
                        let stored = &self.pages[e.offset as usize..][..e.stored as usize];
                        self.solid.unpack(p as usize, stored, &mut self.page).expect("a page");
                        self.touch.put_page(zone, p, Some(&self.page[..]));
                    }
                }
            }
        }
    }
    /// The height of what is solid below `at`, looking from a metre above it.
    fn below(&self, at: Vec3) -> Option<f32> {
        let hit = self.touch.sweep(&self.near, &Body::ball(0.05), at + Vec3::Y, Vec3::Y * -6.0);
        hit.map(|h| h.point.y)
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let bytes = std::fs::read(&args[0]).expect("a .wshard");
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let shard = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()]);
    let shard = shard.expect("a shard");
    let loose = Loose::read(&std::fs::read_to_string(&args[1]).expect("a list")).expect("a list");
    let mut touch = Touch::new();
    touch.put_loose(0, loose.clone());
    let mut w = World {
        touch,
        near: vec![Near { zone: 0, at: Vec3::ZERO }],
        solid: Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("its shapes"),
        tables: shard.solid,
        pages: shard.solid_pages,
        page: Box::new([0; SLOT]),
    };
    let me = Body::capsule(0.3, TALL);
    let only = args.get(2).zip(args.get(3)).map(|(a, b)| (a.parse().expect("a thing"), b.parse().expect("a side")));
    let (mut trips, mut wrong, mut moved) = (0, 0, 0);
    let (mut took, mut longest) = (Vec::new(), Vec::new());
    for thing in 0..loose.len() {
        let home = loose.place(thing);
        for side in 0..8 {
            if only.is_some_and(|o| o != (thing, side)) {
                continue;
            }
            let a = side as f32 * std::f32::consts::TAU / 8.0;
            let out = Vec3::new(a.cos(), 0.0, a.sin());
            w.fetch(home);
            let start = home + out * 1.6;
            let Some(y) = w.below(start) else { continue };
            let feet = start.with_y(y + 0.03);
            let is_free = w.touch.out_of(&w.near, &me, feet + Vec3::Y * 0.95).length() < 0.02;
            if (y - home.y).abs() > 0.6 || !is_free {
                continue;
            }
            trips += 1;
            let mut who = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
            let mut tumble = Tumble::new();
            let tops: Vec<_> = (0..loose.len()).map(|i| w.below(loose.place(i) + Vec3::Y * 0.3)).collect();
            let (mut fastest, mut last, mut rested) = (0.0f32, Vec::<Shown>::new(), 0);
            let (mut stood, mut old) = (Vec::new(), Vec::new());
            for i in 0..720 {
                let way = if i < 120 { -out } else { Vec3::ZERO };
                w.fetch(who.feet());
                who.go(&w.touch, &w.near, Wish { way, ..Default::default() }, DT);
                let from = Instant::now();
                tumble.step(&mut w.touch, &w.near, Some(Pusher::new(who.feet(), way * 4.0, &me)), None, DT);
                let ms = from.elapsed().as_secs_f64() * 1e3;
                took.push(ms);
                longest.push((ms, tumble.gathered(), thing, side, i));
                let now: Vec<Shown> = tumble.all_shown(&w.touch).collect();
                for s in &now {
                    if let Some(b) = last.iter().find(|b| b.thing == s.thing) {
                        fastest = fastest.max(s.at.distance(b.at) / DT);
                    }
                }
                last = now;
                if let Some((t, d)) = only.filter(|_| i % 10 == 0 || ms > 3.0) {
                    let at: Vec<_> = last.iter().map(|s| (s.thing, s.at, s.turn * Vec3::Y)).collect();
                    println!("{t}/{d} {i} {ms:.2} ms, feet {:.2}, {:?} {at:.2?}", who.feet(), tumble.counts());
                }
                if i == 600 {
                    old = last.clone();
                }
                let same = |s: &Shown| stood.iter().any(|b: &Shown| b.thing == s.thing && b.at.distance(s.at) < 0.003);
                if last.len() != stood.len() || !last.iter().all(same) {
                    (stood, rested) = (last.clone(), i);
                }
            }
            let mut faults = Vec::new();
            let falls = last.iter().any(|s| s.at.y < loose.place(s.thing).y - 4.0);
            if fastest > 9.0 && !falls {
                faults.push(format!("{fastest:.1} m/s"));
            }
            // A barrel may roll down a slope for a while.
            let rolls = last.iter().any(|s| old.iter().any(|o: &Shown| o.thing == s.thing && o.at.distance(s.at) > 0.1));
            if rested > 600 && !falls && !rolls {
                faults.push("no rest".into());
            }
            let stuck = w.touch.out_of(&w.near, &me, who.feet() + Vec3::Y * 0.95).length();
            if stuck > 0.05 {
                faults.push(format!("somebody is {stuck:.2} m inside something"));
            }
            for s in &last {
                let from = loose.place(s.thing);
                let gone = s.at.distance(from);
                if s.thing == thing && gone > 0.05 {
                    moved += 1;
                }
                if falls && w.below(s.at.with_y(from.y)).is_some_and(|y| y > s.at.y + 2.0) {
                    faults.push(format!("{} went through the ground", s.thing));
                }
                let others = last.iter().any(|o| o.at.distance(from) < 1.3);
                if gone > 1.3 && !others && w.below(from + Vec3::Y * 0.3).zip(tops[s.thing]).is_some_and(|(y, top)| (0.3..1.1).contains(&(top - from.y)) && (y - top).abs() < 0.02) {
                    faults.push(format!("{} is still solid at home", s.thing));
                }
            }
            if only.is_some() {
                println!("the ground round its home, each 0.1 m:");
                for z in -8..=8 {
                    let row: Vec<_> = (-8..=8).map(|x| w.below(home + Vec3::new(x as f32, 7.0, z as f32) * 0.1)).collect();
                    let row = row.iter().map(|y| y.map_or("  -  ".into(), |y| format!("{:5.2}", y - home.y)));
                    println!("{}", row.collect::<Vec<_>>().join(" "));
                }
            }
            if !faults.is_empty() {
                wrong += 1;
                println!("{thing} from side {side} at {home:.1}: {}", faults.join(", "));
            }
            let far = Pusher::new(home + Vec3::Y * 1000.0, Vec3::ZERO, &me);
            for _ in 0..3 {
                tumble.step(&mut w.touch, &w.near, Some(far), None, DT);
            }
            // Those that still moved are put away with their world.
            w.touch.put_loose(0, loose.clone());
        }
    }
    println!("{} things, {trips} trips, {moved} moved, {wrong} wrong", loose.len());
    took.push(0.0);
    took.sort_by(f64::total_cmp);
    longest.sort_by(|a, b| b.0.total_cmp(&a.0));
    for (ms, gathered, thing, side, i) in longest.iter().take(8) {
        println!("{ms:.2} ms with the ground of {gathered}, thing {thing} from side {side}, frame {i}");
    }
    let part = |p: f64| took[((took.len() - 1) as f64 * p) as usize];
    let mean = took.iter().sum::<f64>() / took.len() as f64;
    println!("a frame: {mean:.3} ms in the mean, {:.2} at p99, {:.2} at p99.9, {:.2} at most", part(0.99), part(0.999), part(1.0));
}
