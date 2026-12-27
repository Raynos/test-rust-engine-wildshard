//! The camera at places of a cooked zone: `cargo run --release -p hero --example place -- zone.wshard x,y,z,yaw,pitch ...`
//! Somebody falls there from y, stands, and the picture they get is told, looking all round. With a sixth number they
//! then run for so many seconds, backwards, or ahead if it is below 0, and each tenth of a second is told.
use format::solid::{SLOT, Solid};
use glam::{Quat, Vec3};
use hero::{Follow, LENS, Look};
use physics::{Ask, Body, EYES, Near, Touch, Walker, Wish};

const DT: f32 = 1.0 / 60.0;

fn main() {
    let mut args = std::env::args().skip(1);
    let bytes = std::fs::read(args.next().expect("a .wshard")).expect("the file");
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(&bytes);
    let shard = format::Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()])
        .expect("a shard");
    let solid = Solid::parse(shard.solid, shard.solid_pages.len() as u64).expect("its shapes");
    let near = [Near {
        zone: 0,
        at: Vec3::ZERO,
    }];
    let mut page = Box::new([0u32; SLOT]);
    for place in args {
        let n: Vec<f32> = place.split(',').map(|n| n.parse().unwrap()).collect();
        let mut touch = Touch::new();
        let mut fetch = |touch: &mut Touch, at: Vec3| {
            let mut asks = [Ask::Tables { zone: 0 }; 8];
            let mut quiet = 0;
            while quiet < 3 {
                let n = touch.plan(&near, at, Vec3::ZERO, &mut asks);
                quiet = if n == 0 { quiet + 1 } else { 0 };
                for a in &asks[..n] {
                    match *a {
                        Ask::Tables { zone } => touch.put_tables(zone, shard.solid),
                        Ask::Page { zone, page: p } => {
                            let e = &solid.pages[p as usize];
                            let stored =
                                &shard.solid_pages[e.offset as usize..][..e.stored as usize];
                            solid.unpack(p as usize, stored, &mut page).expect("a page");
                            touch.put_page(zone, p, Some(&page[..]));
                        }
                    }
                }
            }
        };
        let mut w = Walker::new(Vec3::new(n[0], n[1], n[2]), Vec3::ZERO);
        let runs = n.get(5).copied().unwrap_or(0.0);
        for turned in 0..if runs == 0.0 { 12 } else { 1 } {
            let yaw = n[3] + turned as f32 * std::f32::consts::TAU / 12.0;
            let mut follow = Follow::new();
            let (mut shot, mut asked, mut took, mut n_) = (None, 0, 0.0, 0);
            let stands = if turned == 0 { 900 } else { 180 };
            let back = Quat::from_rotation_y(yaw) * Vec3::Z * runs.signum();
            for i in 0..stands + (runs.abs() / DT) as i32 {
                let runs = i >= stands;
                fetch(&mut touch, w.eyes());
                w.go(
                    &touch,
                    &near,
                    Wish {
                        way: if runs { back } else { Vec3::ZERO },
                        run: runs,
                        jump: false,
                        ..Default::default()
                    },
                    DT,
                );
                let look = Look {
                    feet: w.eyes() - Vec3::Y * EYES,
                    velocity: w.velocity(),
                    turn: Quat::from_rotation_y(yaw) * Quat::from_rotation_x(n[4]),
                    aspect: 16.0 / 9.0,
                    water: None,
                    within: None,
                    fast: 0.0,
                };
                let start = std::time::Instant::now();
                shot = Some(follow.go(look, DT, |from, way| {
                    asked += 1;
                    touch
                        .sweep(&near, &Body::ball(LENS), from, way)
                        .map_or(1.0, |h| h.part)
                }));
                let us = start.elapsed().as_secs_f64() * 1e6;
                took += us;
                if let (true, true, Some(s)) = (runs, (i - stands) % 6 == 0, shot) {
                    let (far, down) = (
                        s.eye.distance(look.feet + Vec3::Y * 1.2),
                        -(s.turn * Vec3::NEG_Z).y.asin(),
                    );
                    println!(
                        "{:.1} s at {:.2}: {far:.2} m, looks down {down:.2}, shows {:.2}, {us:.0} us",
                        (i - stands) as f32 * DT,
                        look.feet,
                        s.shows,
                    );
                }
                n_ += 1;
            }
            let (shot, feet) = (shot.unwrap(), w.eyes() - Vec3::Y * EYES);
            let aim = shot.turn.inverse() * (feet + Vec3::Y * 1.2 - shot.eye);
            println!(
                "{feet} yaw {yaw:.2}: eye {:.2} from the chest, off {:.2}, looks down {:.2}, shows {:.2}; chest in the picture {:.2} right {:.2} up (1 is the edge); asks {} times, {:.0} us",
                shot.eye.distance(feet + Vec3::Y * 1.2),
                shot.eye - feet,
                -(shot.turn * Vec3::NEG_Z).y.asin(),
                shot.shows,
                aim.x / -aim.z / (shot.fov * 0.5).tan() / 1.78,
                aim.y / -aim.z / (shot.fov * 0.5).tan(),
                asked / n_,
                took / n_ as f64,
            );
        }
    }
}
