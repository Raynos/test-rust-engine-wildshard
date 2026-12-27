//! Swims straight down from many places of a zone's water, to see where that leads out of it below:
//! `cargo run --release -p physics --example downs -- zone.wshard zone.water top bottom [step]`
//!
//! `top` is the depth where each begins and `bottom` the one that it has to get below. It says of how many places in
//! open water that one gets there, and what stops the others.

#[allow(dead_code)]
mod zone;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Touch, Walker, Water, Wish};
use zone::Zone;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let n = |i: usize| args.get(i).and_then(|a| a.parse::<f32>().ok());
    let (file, near) = (Zone::open(&args[0]), [Near { zone: 0, at: Vec3::ZERO }]);
    let (solid, mut touch, mut page) = (file.solid(), Touch::new(), Box::new([0u32; SLOT]));
    let text = std::fs::read_to_string(&args[1]).expect("its water");
    touch.put_water(0, Water::read(&text).expect("water"));
    let (top, bottom, step) = (n(2).expect("top"), n(3).expect("bottom"), n(4).unwrap_or(20.0));
    let (mut all, mut through) = (0, 0);
    let line = || (0..).map(|i| i as f32 * step - 240.0).take_while(|v| *v < 240.0);
    for (x, z) in line().flat_map(|x| line().map(move |z| (x, z))) {
        let mut w = Walker::new(Vec3::new(x, top + EYES, z), Vec3::ZERO);
        let down = Wish { up: -1.0, ..Default::default() };
        let mut dry = true;
        for i in 0..60 * 20 {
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
            if i == 0 && (touch.inside(&near, w.feet()) || touch.under_water(&near, w.feet()).is_none()) {
                break;
            }
            dry = false;
            w.go(&touch, &near, down, 1.0 / 60.0);
            if w.feet().y < bottom {
                through += 1;
                break;
            }
        }
        all += u32::from(!dry);
        if !dry && w.feet().y >= bottom {
            let ball = Body::ball(0.2);
            let hit = touch.sweep(&near, &ball, w.feet() + Vec3::Y, Vec3::Y * -4.0);
            println!("{x} {z}: stops at {:.1}, stands {}, on {hit:?}", w.feet().y, w.stands_on().is_some());
        }
    }
    println!("{through} of {all} get below {bottom}");
}
