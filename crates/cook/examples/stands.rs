//! Do people stand right on a cooked zone? `cargo run --release -p cook --example stands -- <zone.wshard> <places.txt>`
//! A line of the places is a name and x, y, z of somebody's feet. A line comes back for each: how far the ground is above
//! those feet in metres (`none` within 50 cm below and 30 above), how far something solid is above them between knee and
//! chest (or `-`), and whether a body of 15 cm there, 1 m up, touches something.

use format::GROUND_CELL as CELL;
use format::solid::{SLOT, Solid};
use glam::Vec3;
use touch::{Ask, Body, Near, Touch};

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let places = std::fs::read_to_string(args.next().expect("places")).expect("places");
    let bytes = std::fs::read(&path).expect("the file");
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let shard = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()]);
    let shard = shard.expect("a shard");
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("its shapes");
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    let mut page = Box::new([0u32; SLOT]);
    let mut there = Vec3::splat(f32::MAX);
    for line in places.lines() {
        let mut parts = line.split_whitespace();
        let name = parts.next().expect("a name");
        let mut number = || parts.next().expect("a number").parse::<f32>().expect("a number");
        let feet = Vec3::new(number(), number(), number());
        if feet.distance(there) > 1.0 {
            there = feet;
            let mut asks = [Ask::Tables { zone: 0 }; 8];
            let mut quiet = 0;
            while quiet < near.len() {
                let n = touch.plan(&near, feet, Vec3::ZERO, &mut asks);
                quiet = if n == 0 { quiet + 1 } else { 0 };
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
            }
        }
        let below = |from: f32, far: f32, round: f32| {
            let hit = touch.sweep(&near, &Body::ball(round), feet + Vec3::Y * from, Vec3::Y * -far)?;
            Some(from - far * hit.part - round)
        };
        let ground = below(0.3, 0.8, 0.02).map_or("none".into(), |h| format!("{h:.3}"));
        let high = below(1.3, 0.95, 0.02).map_or("-".into(), |h| format!("{h:.3}"));
        let wall = touch.sweep(&near, &Body::ball(0.15), feet + Vec3::Y, Vec3::Y * 0.02).is_some();
        println!("{name} {:.3} {:.3} {:.3} {ground} {high} {wall}", feet.x, feet.y, feet.z);
    }
}
