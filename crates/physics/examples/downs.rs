//! Goes straight down from many places of a zone's water, to see where that leads out of it below:
//! `cargo run --release -p physics --example downs -- zone.wshard zone.water top bottom [step] [her]`
//!
//! `top` is the depth where each begins and `bottom` the one that it has to get below, where they must come to rest on
//! ground. With `her` they ride a manta down to where she lets them go. It says of how many places in open water one gets
//! there, how fast they fall at the most, and what stops the others.

#[allow(dead_code)]
mod zone;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, MANTA, Near, Rider, Touch, Walker, Water, Wish};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let n = |i: usize| args.get(i).and_then(|a| a.parse::<f32>().ok());
    let (file, near) = (Zone::open(&args[0]), [Near { zone: 0, at: Vec3::ZERO }]);
    let (solid, mut touch, mut page) = (file.solid(), Touch::new(), Box::new([0u32; SLOT]));
    let text = std::fs::read_to_string(&args[1]).expect("its water");
    touch.put_water(0, Water::read(&text).expect("water"));
    let (top, bottom, step) = (n(2).expect("top"), n(3).expect("bottom"), n(4).unwrap_or(20.0));
    let on_her = args.iter().any(|a| a == "her");
    let (mut all, mut through, mut rests, mut fastest) = (0, 0, 0, 0f32);
    let mut fetch = |touch: &mut Touch, at: Vec3, velocity: Vec3| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        loop {
            let count = touch.plan(&near, at, velocity, &mut asks);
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
    };
    let down = Wish { up: -1.0, ..Default::default() };
    let line = || (0..).map(|i| i as f32 * step - 240.0).take_while(|v| *v < 240.0);
    for (x, z) in line().flat_map(|x| line().map(move |z| (x, z))) {
        let from = Vec3::new(x, top, z);
        fetch(&mut touch, from, Vec3::ZERO);
        if touch.inside(&near, from) || touch.under_water(&near, from).is_none() {
            continue;
        }
        let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::ZERO);
        if on_her {
            // Where there is no room for her, nobody rides down.
            let Some(mut r) = Rider::called(&MANTA, &touch, &near, (from, Vec3::ZERO), 0.0) else {
                continue;
            };
            all += 1;
            let mut let_go = None;
            for _ in 0..60 * 20 {
                fetch(&mut touch, r.feet(), r.velocity());
                r.go(&touch, &near, down, None, DT);
                let_go = r.lets_through(&touch, &near, &down);
                if let_go.is_some() {
                    break;
                }
            }
            let Some((eyes, velocity)) = let_go else {
                println!("{x} {z}: she stops at {:.1}", r.feet().y);
                continue;
            };
            w = Walker::new(eyes, velocity).glides_alone();
        } else {
            all += 1;
        }
        let mut below = false;
        for _ in 0..60 * 60 {
            fetch(&mut touch, w.feet(), w.velocity());
            let wish = if w.feet().y < bottom { Wish::default() } else { down };
            w.go(&touch, &near, wish, DT);
            below |= w.feet().y < bottom;
            if below {
                fastest = fastest.max(-w.velocity().y);
            }
            if w.stands_on().is_some() {
                break;
            }
        }
        through += u32::from(below);
        rests += u32::from(below && w.stands_on().is_some());
        if !below {
            let hit = touch.sweep(&near, &Body::ball(0.2), w.feet() + Vec3::Y, Vec3::Y * -4.0);
            let on = hit.map(|h| (h.kind, h.normal));
            println!("{x} {z}: stops at {:.1}, stands {}, on {on:?}", w.feet().y, w.stands_on().is_some());
        } else if w.stands_on().is_none() {
            println!("{x} {z}: gets below and to no ground, now at {:.1}", w.feet());
        }
    }
    println!("{through} of {all} get below {bottom}, {rests} of them come to rest on ground, {fastest:.1} m/s down at the most");
}
