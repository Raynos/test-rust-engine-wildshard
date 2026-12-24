//! Walks single legs in a cooked zone, straight on and never aside, and says how long each took or
//! where it stopped: `cargo run --release -p physics --example legs -- zone.wshard x.legs [run]`
//!
//! Each line of the file is a leg: its name, `|`, where the eyes start as `x,y,z`, and where it
//! goes as `x,z`, in the zone's own metres. It never jumps. Whoever gets no nearer for a second
//! has stopped. `examples/routes` goes aside where it doesn't get on, so there a stop only costs
//! time; here it shows.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Near, Touch, Walker, Wish};

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let legs = std::fs::read_to_string(args.next().expect("a list of legs")).expect("the list");
    let bytes = std::fs::read(&path).expect("the file");
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let shard = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()]);
    let shard = shard.expect("a shard");
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("its shapes");
    // The zone with itself all round, so nobody comes to an end of the world.
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3, velocity: Vec3| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        loop {
            let n = touch.plan(&near, at, velocity, &mut asks);
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => touch.put_tables(zone, shard.solid),
                    Ask::Page { zone, page: p } => {
                        let e = &solid.pages[p as usize];
                        let stored = &shard.solid_pages[e.offset as usize..][..e.stored as usize];
                        solid.unpack(p as usize, stored, &mut page).expect("a page");
                        touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
            if n == 0 {
                break;
            }
        }
    };
    let run = args.next().is_some_and(|a| a == "run");
    let (mut done, mut stopped) = (0, 0);
    for line in legs.lines().filter(|l| l.contains('|')) {
        let (name, places) = line.split_once('|').expect("a name");
        let numbers =
            |p: &str| -> Vec<f32> { p.split(',').map(|n| n.parse().expect("a number")).collect() };
        let mut places = places.split_whitespace().map(numbers);
        let (from, to) = (
            places.next().expect("a start"),
            places.next().expect("an end"),
        );
        let (from, to) = (
            Vec3::new(from[0], from[1], from[2]),
            Vec3::new(to[0], 0.0, to[1]),
        );
        for _ in 0..9 {
            fetch(&mut touch, from, Vec3::ZERO);
        }
        let mut w = Walker::new(from, Vec3::ZERO);
        for _ in 0..60 {
            fetch(&mut touch, w.feet(), w.velocity());
            w.go(&touch, &near, Wish::default(), DT);
        }
        let (start, mut best, mut since, mut time) = (w.feet(), f32::MAX, 0.0f32, 0.0f32);
        let (mut jerk, mut last) = (0.0f32, w.eyes().y);
        let far = loop {
            fetch(&mut touch, w.feet(), w.velocity());
            let left = (to - w.feet()).with_y(0.0);
            let far = left.length();
            if far < 0.35 || since > 1.0 {
                break far;
            }
            if far < best - 0.02 {
                (best, since) = (far, 0.0);
            }
            (since, time) = (since + DT, time + DT);
            let way = left / far;
            w.go(
                &touch,
                &near,
                Wish {
                    way,
                    run,
                    jump: false,
                    ..Default::default()
                },
                DT,
            );
            (jerk, last) = (jerk.max((w.eyes().y - last).abs()), w.eyes().y);
        };
        done += 1;
        let at = w.feet();
        let long = (at - start).with_y(0.0).length();
        if far < 0.35 {
            println!(
                "{name}: arrived after {time:.2} s, {long:.1} m, {:.2} m up, eyes at most {jerk:.3} m a picture",
                at.y - start.y
            );
        } else {
            stopped += 1;
            println!(
                "{name}: STOPPED at {:.3} {:.3} {:.3}, {far:.2} m to go",
                at.x, at.y, at.z
            );
        }
    }
    println!("{done} legs, {stopped} stopped");
    std::process::exit(i32::from(stopped > 0));
}
