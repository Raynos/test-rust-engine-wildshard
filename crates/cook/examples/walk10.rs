//! Trial: a walk from a zone's start.
use format::solid::{SLOT, Solid};
use glam::Vec3;
use touch::{Ask, Body, EYES, Near, Touch, Walker, Wish};

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let bytes = cook::back::back(&std::fs::read(&path).expect("the file")).expect("its large form");
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let shard = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()]);
    let shard = shard.expect("a shard");
    if shard.solid.is_empty() {
        println!("{path}: no solid shapes");
        std::process::exit(1);
    }
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("its shapes");
    println!("{path}: {} solid pages", solid.pages.len());
    // The zone with itself all round, so nobody comes to an end of the world.
    let mut near: Vec<Near> = (-1..=1)
        .flat_map(|x| (-1..=1).map(move |z| Vec3::new(x as f32, 0.0, z as f32) * CELL))
        .map(|at| Near { zone: 0, at })
        .collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let mut touch = Touch::new();
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3, velocity: Vec3, whole: bool| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < if whole { near.len() } else { 1 } {
            let n = touch.plan(&near, at, velocity, &mut asks);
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
    };

    // From the zone's start, ten seconds in each of 24 directions at a walk; the one that gets farthest is told, 30 places a second.
    let spawn = shard.spawns.first().copied().expect("a start");
    let at = Vec3::from(spawn.pos);
    eprintln!("start {at:?}, facing {}", spawn.facing);
    let mut best: (f32, f32, Vec<Vec3>) = (0.0, 0.0, Vec::new());
    let only: Option<u32> = args.next().map(|n| n.parse().expect("degrees"));
    for n in (0..24).filter(|n| only.is_none_or(|o| o == n * 15)) {
        let yaw = n as f32 / 24.0 * std::f32::consts::TAU;
        let way = Vec3::new(-yaw.sin(), 0.0, -yaw.cos());
        fetch(&mut touch, at, Vec3::ZERO, true);
        let mut w = Walker::new(at + Vec3::Y * EYES, Vec3::ZERO);
        let mut all = vec![w.feet() + Vec3::Y * EYES];
        let mut dry = true;
        for i in 0..600 {
            fetch(&mut touch, w.feet(), w.velocity(), false);
            w.go(
                &touch,
                &near,
                Wish {
                    way,
                    run: false,
                    jump: false,
                },
                DT,
            );
            dry &= (w.feet().y - at.y).abs() < 6.0;
            if i % 2 == 1 {
                all.push(w.feet() + Vec3::Y * EYES);
            }
        }
        let far = w.feet().distance(at);
        eprintln!(
            "  {:3.0} degrees: {far:.1} m, y {:.1}",
            yaw.to_degrees(),
            w.feet().y
        );
        if dry && far > best.0 {
            best = (far, yaw, all);
        }
    }
    println!(
        "{{\"yaw\":{},\"start\":[{},{},{}],\"facing\":{},\"eyes\":[{}]}}",
        best.1,
        at.x,
        at.y,
        at.z,
        spawn.facing,
        best.2
            .iter()
            .map(|p| format!("[{:.3},{:.3},{:.3}]", p.x, p.y, p.z))
            .collect::<Vec<_>>()
            .join(",")
    );
}
