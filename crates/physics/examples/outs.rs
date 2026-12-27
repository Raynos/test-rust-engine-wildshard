//! Whether one gets out of a hollow on foot, in a straight line to every side:
//! `cargo run --release -p physics --example outs -- zone.wshard x y z radius [ways, 72]`
//!
//! From the ground under `x y z` it runs that many ways round, 5 degrees apart with 72, until it is `radius` metres off.
//! First without a jump, then with one whenever it stands still. It tells the ways that lead out, and how far the others
//! come.

#[allow(dead_code)]
mod zone;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, EYES, Near, Touch, Walker, Wish};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let n = |i: usize| args.get(i).and_then(|a| a.parse::<f32>().ok());
    let (file, near) = (Zone::open(&args[0]), [Near { zone: 0, at: Vec3::ZERO }]);
    let (solid, mut touch, mut page) = (file.solid(), Touch::new(), Box::new([0u32; SLOT]));
    let from = Vec3::new(n(1).expect("x"), n(2).expect("y"), n(3).expect("z"));
    let (radius, ways) = (n(4).expect("radius"), n(5).unwrap_or(72.0) as usize);
    let mut go = |w: &mut Walker, wish: Wish| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        loop {
            let count = touch.plan(&near, w.feet(), w.velocity(), &mut asks);
            if count == 0 {
                break;
            }
            for a in &asks[..count] {
                match *a {
                    Ask::Tables { zone } => touch.put_tables(zone, file.tables()),
                    Ask::Page { zone, page: p } => {
                        solid.unpack(p as usize, &file.pages[p as usize], &mut page).expect("a page");
                        touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
        w.go(&touch, &near, wish, DT);
    };
    for jumps in [false, true] {
        let mut out = Vec::new();
        for i in 0..ways {
            let turn = i as f32 / ways as f32 * std::f32::consts::TAU;
            let way = Vec3::new(turn.sin(), 0.0, turn.cos());
            let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::ZERO);
            for _ in 0..180 {
                go(&mut w, Wish::default());
            }
            let start = w.feet();
            let (mut held, mut far) = (0, 0f32);
            for t in 0..60 * 40 {
                let slow = w.velocity().with_y(0.0).length() < 0.5;
                let jump = jumps && slow && t % 30 == 0;
                go(&mut w, Wish { way, look: way, run: true, jump, holds: jump, ..Default::default() });
                far = far.max((w.feet() - start).dot(way));
                held = if slow { held + 1 } else { 0 };
                if far > radius || held > 240 {
                    break;
                }
            }
            if far > radius {
                out.push((turn.to_degrees().round(), w.feet().y - start.y));
            } else {
                println!("{} {:.0} degrees: {far:.0} m, ends {:.1} m higher", if jumps { "jumping" } else { "walking" }, turn.to_degrees(), w.feet().y - start.y);
            }
        }
        println!("{}: {} of {ways} ways lead out: {out:?}", if jumps { "with jumps" } else { "on foot" }, out.len());
    }
}
