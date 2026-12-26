//! Who comes in from the road over a zone's edge: `comes zone.wshard edge.txt`, with the land's points on the edge, `x y z` a line.
//! From each of them they walk straight in and 35 degrees to either side, for 12 s. It tells for each side of the zone how
//! many had room to begin, how many got 15 m in, and who ended inside something, with the place.
//! `TURNS=20,25,30`: other degrees than these three. `TELL=1`: also who stops, and where.

#[allow(dead_code)]
mod zone;

use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Wish};
use zone::Zone;

const DT: f32 = 1.0 / 60.0;
const EDGE: f32 = 250.0;

fn fetch(touch: &mut Touch, near: &[Near], zone: &Zone, at: Vec3) {
    let solid = zone.solid();
    let mut page = Box::new([0u32; SLOT]);
    let mut asks = [Ask::Tables { zone: 0 }; 8];
    let mut quiet = 0;
    while quiet < near.len() {
        let n = touch.plan(near, at, Vec3::ZERO, &mut asks);
        quiet = if n == 0 { quiet + 1 } else { 0 };
        for a in &asks[..n] {
            match *a {
                Ask::Tables { zone: z } => touch.put_tables(z, zone.tables()),
                Ask::Page { zone: z, page: p } => {
                    solid.unpack(p as usize, &zone.pages[p as usize], &mut page).expect("a page");
                    touch.put_page(z, p, Some(&page[..]));
                }
            }
        }
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let zone = Zone::open(&args.next().expect("a .wshard"));
    let text = std::fs::read_to_string(args.next().expect("the edge")).expect("the edge");
    let turns: Vec<f32> = std::env::var("TURNS").map_or(vec![-35.0, 0.0, 35.0], |t| t.split(',').map(|d| d.parse().expect("degrees")).collect());
    let near = vec![Near { zone: 0, at: Vec3::ZERO }];
    let mut touch = Touch::new();
    let mut sides = std::collections::BTreeMap::<&str, [u32; 5]>::new();
    for line in text.lines() {
        let n: Vec<f32> = line.split_whitespace().map(|p| p.parse().expect("a number")).collect();
        let p = Vec3::new(n[0], n[1], n[2]);
        if p.x.abs() > EDGE - 1.0 && p.z.abs() > EDGE - 1.0 {
            continue;
        }
        let (name, way) = match (p.x, p.z) {
            (x, _) if x > EDGE - 0.1 => ("east", -Vec3::X),
            (x, _) if x < 0.1 - EDGE => ("west", Vec3::X),
            (_, z) if z > EDGE - 0.1 => ("south", -Vec3::Z),
            _ => ("north", Vec3::Z),
        };
        let from = p + way * 0.4 + Vec3::Y * 0.1;
        fetch(&mut touch, &near, &zone, from);
        let e = sides.entry(name).or_default();
        for &degrees in &turns {
            e[0] += 1;
            let body = Body::capsule(0.3, TALL);
            if touch.out_of(&near, &body, from + Vec3::Y * TALL * 0.5).length() > 0.15 || touch.inside(&near, from + Vec3::Y * 0.9) {
                e[1] += 1;
                println!("    NO ROOM {name} at {p:.1}");
                break;
            }
            let way = glam::Quat::from_rotation_y(degrees.to_radians()) * way;
            let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::ZERO);
            let mut deepest = 0.0f32;
            for _ in 0..720 {
                fetch(&mut touch, &near, &zone, w.feet());
                w.go(&touch, &near, Wish { way, ..Default::default() }, DT);
                deepest = deepest.max((w.feet() - p).dot(match name { "east" => -Vec3::X, "west" => Vec3::X, "south" => -Vec3::Z, _ => Vec3::Z }));
            }
            e[2] += (deepest > 15.0) as u32;
            if std::env::var("TELL").is_ok() && deepest <= 15.0 {
                println!("    STOPS {name} from {p:.1}, {degrees} degrees, {deepest:.1} m in, at {:.1}", w.feet());
            }
            if touch.inside(&near, w.feet() + Vec3::Y * 0.9) {
                e[3] += 1;
                println!("    INSIDE {name} from {p:.1}, {degrees} degrees, at {:.1}", w.feet());
            }
            e[4] += (w.feet().y < p.y - 60.0) as u32;
        }
    }
    for (name, [tries, none, deep, inside, lost]) in sides {
        println!("SIDE {name}: {tries} tries, {none} places without room, {deep} got 15 m in, {inside} ended inside something, {lost} fell out");
    }
}
