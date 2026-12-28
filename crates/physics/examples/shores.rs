//! Rides a manta from open water to every side until she lets her rider go, and swims on from there:
//! `cargo run --release -p physics --example shores -- zone.wshard zone.water [step]`
//!
//! It says how the rides end: in the shallows, along something steep, or still on their way after half a minute. And of
//! those who were let go in the shallows, how many then come ashore by swimming on the same way.

#[allow(dead_code)]
mod zone;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, MANTA, Near, Rider, Touch, Walker, Water, Wish};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;
/// The zone's middle is so far from its sides, and a ride that comes so near to one ends there.
const SIDE: f32 = 244.0;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let step = args.get(2).map_or(60.0, |a| a.parse::<f32>().expect("metres"));
    let (file, near) = (Zone::open(&args[0]), [Near { zone: 0, at: Vec3::ZERO }]);
    let (solid, mut touch, mut page) = (file.solid(), Touch::new(), Box::new([0u32; SLOT]));
    let text = std::fs::read_to_string(&args[1]).expect("its water");
    touch.put_water(0, Water::read(&text).expect("water"));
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
    let (mut rides, mut beached, mut ashore, mut outside, mut held) = (0, 0, 0, 0, 0);
    let mut deepest = 0f32;
    let (mut asks_off, mut gets_off) = (0, 0);
    let line = || (0..).map(|i| i as f32 * step - 200.0).take_while(|v| *v <= 200.0);
    for (x, z) in line().flat_map(|x| line().map(move |z| (x, z))) {
        let from = Vec3::new(x, -4.0, z);
        fetch(&mut touch, from, Vec3::ZERO);
        // Nobody swims in rock, nor under a roof of it.
        let hit = |way: Vec3| touch.sweep(&near, &physics::Body::ball(0.2), from, way);
        if touch.inside(&near, from) || hit(Vec3::Y * 8.0).is_some() {
            continue;
        }
        let Some(first) = Rider::called(&MANTA, &touch, &near, (from, Vec3::ZERO), 0.0) else {
            continue;
        };
        for side in 0..8 {
            let turn = side as f32 * std::f32::consts::TAU / 8.0;
            let way = Vec3::new(turn.sin(), 0.0, turn.cos());
            let wish = Wish { way, look: way, run: true, ..Default::default() };
            let (mut r, mut waits) = (first, 0.0);
            rides += 1;
            for i in 0..60 * 30 {
                fetch(&mut touch, r.feet(), r.velocity());
                // Twice a second they would like to get off.
                if i % 30 == 0 {
                    asks_off += 1;
                    match r.gets_off(&touch, &near) {
                        Some(_) => gets_off += 1,
                        None => println!("no way off at {:.1}", r.feet()),
                    }
                }
                r.go(&touch, &near, wish, None, DT);
                waits = if r.is_beached(&touch, &near, &wish) { waits + DT } else { 0.0 };
                if waits > 0.5 || r.feet().abs().max_element() > SIDE {
                    break;
                }
            }
            if r.feet().abs().max_element() > SIDE {
                outside += 1;
            } else if waits <= 0.5 {
                held += u32::from(r.velocity().length() < 1.0);
                if r.velocity().length() < 1.0 {
                    let deep = |far: f32| touch.water_at(&near, r.feet() + way * far).map(|[l, h]| h - l);
                    let wall = touch.sweep(&near, &physics::Body::ball(0.5), r.feet() + Vec3::Y, way * 6.0);
                    println!("stands at {:.1} looking {way:.1}, deep {:.1?}, solid after {:.1?} m", r.feet(), [0., 1., 2., 3., 4., 6., 8., 12.].map(deep), wall.map(|h| h.part * 6.0));
                }
            } else {
                beached += 1;
                let [low, high] = touch.water_at(&near, r.feet()).expect("water");
                deepest = deepest.max(high - low);
                let Some((eyes, velocity)) = r.gets_off(&touch, &near) else {
                    println!("no room to get off at {:.1}", r.feet());
                    continue;
                };
                let mut w = Walker::new(eyes, velocity);
                let was = ashore;
                for _ in 0..60 * 40 {
                    fetch(&mut touch, w.feet(), w.velocity());
                    w.go(&touch, &near, Wish { up: 0.5, ..wish }, DT);
                    if w.stands_on().is_some() && touch.under_water(&near, w.feet()).is_none_or(|d| d < 1.0) {
                        ashore += 1;
                        break;
                    }
                }
                if ashore == was {
                    let deep = touch.under_water(&near, w.feet());
                    println!("not ashore: from {:.1} looking {way:.1} to {:.1}, {deep:.1?} m under, swims {:?}", r.feet(), w.feet(), w.swims());
                }
            }
        }
    }
    println!("getting off: {gets_off} of {asks_off} times");
    println!("{rides} rides: {beached} let go in the shallows, in water at most {deepest:.1} m deep, {ashore} of them walk ashore; {outside} go out of the zone; {held} stand still somewhere else; the rest still swims");
}
