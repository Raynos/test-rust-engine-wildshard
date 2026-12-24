//! Climbs every ladder and wall that a cooked zone marks, up, over the top and down again:
//! `cargo run --release -p physics --example ladders -- zone.wshard zone.winds`
//!
//! Somebody stands 1.2 m before its foot and walks at it until they stand on top. Then they turn round and walk
//! back over the edge, which has to lead down hand over hand and not in a fall. It says what went wrong and where.

use format::solid::{SLOT, Solid};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, Touch, Walker, Winds, Wish};

const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 60.0;

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let text = std::fs::read_to_string(args.next().expect("a .winds")).expect("the marks");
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
    touch.put_winds(0, Winds::read(&text).expect("the marks"));
    let mut page = Box::new([0u32; SLOT]);
    let mut fetch = |touch: &mut Touch, at: Vec3| {
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < near.len() {
            let n = touch.plan(&near, at, Vec3::ZERO, &mut asks);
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
    let ball = Body::ball(0.08);
    let (mut all, mut good) = (0, 0);
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        let (Some(what @ ("ladder" | "wall")), Some(name)) = (parts.next(), parts.next()) else {
            continue;
        };
        let n: Vec<f32> = parts.map(|p| p.parse().expect("a number")).collect();
        let (foot, head) = (Vec3::from_slice(&n[0..3]), Vec3::from_slice(&n[3..6]));
        let out = Vec3::new(n[6], 0.0, n[7]);
        all += 1;
        // On a ladder they make themselves slim.
        let person = Body::capsule(if what == "wall" { 0.3 } else { 0.12 }, physics::TALL);
        fetch(&mut touch, foot);
        let start = foot + out * 1.2 + Vec3::Y * 0.4;
        let mut w = Walker::new(start + Vec3::Y * EYES, Vec3::ZERO);
        w.unstick(&touch, &near);
        let (mut through, mut inside) = (false, 0.0f32);
        let fastest = std::cell::Cell::new(0.0f32);
        let mut go = |w: &mut Walker, touch: &mut Touch, way: Vec3| {
            fetch(touch, w.feet());
            let a = w.feet();
            w.go(
                touch,
                &near,
                Wish {
                    way,
                    ..Default::default()
                },
                DT,
            );
            let b = w.feet();
            if w.climbing().is_some() {
                through |= [0.2, 0.9, 1.6].iter().any(|&h| {
                    let (a, b) = (a + Vec3::Y * h, b + Vec3::Y * h);
                    touch.sweep(&near, &ball, a, b - a).is_some()
                        || touch.sweep(&near, &ball, b, a - b).is_some()
                });
                let deep = touch.out_of(&near, &person, b + Vec3::Y * 0.9);
                inside = inside.max(deep.length());
            }
            fastest.set(fastest.get().max(-w.velocity().y));
        };
        for _ in 0..30 {
            go(&mut w, &mut touch, Vec3::ZERO);
        }
        let begins = w.feet();
        let (mut up, mut held, mut secs) = (false, 0, 0.0);
        for _ in 0..(60.0 * 25.0) as u32 {
            // Straight at it, and on over its top.
            let to = (foot - w.feet()).with_y(0.0);
            let aside = to - out * to.dot(out);
            let way = (-out + aside * 2.0 * f32::from(w.climbing().is_none())).normalize();
            go(&mut w, &mut touch, way);
            secs += DT;
            held += u32::from(w.climbing().is_some());
            if w.climbing().is_none() && w.stands_on().is_some() && w.feet().y > head.y - 0.4 {
                up = true;
                break;
            }
        }
        let on_top = w.feet();
        for _ in 0..30 {
            go(&mut w, &mut touch, Vec3::ZERO);
        }
        let (mut down, mut held_down, mut back) = (false, 0, 0.0);
        fastest.set(0.0);
        for _ in 0..(60.0 * 25.0) as u32 {
            if !up {
                break;
            }
            let to = (head - w.feet()).with_y(0.0);
            let aside = to - out * to.dot(out);
            let beyond = (w.feet() - head).dot(out) > 0.35
                && w.climbing().is_none()
                && w.feet().y > head.y - 0.3;
            let ahead = if beyond { -out } else { out };
            let way = (ahead + aside * 2.0 * f32::from(w.climbing().is_none())).normalize();
            go(&mut w, &mut touch, way);
            back += DT;
            held_down += u32::from(w.climbing().is_some());
            if w.climbing().is_none() && w.stands_on().is_some() && w.feet().y < foot.y + 0.6 {
                down = true;
                break;
            }
        }
        // Hand over hand is no faster than this, and a fall is.
        let fell = fastest.get() > 7.0;
        let fine = up && down && held > 10 && held_down > 10 && !through && !fell && inside < 0.02;
        good += u32::from(fine);
        println!(
            "  {} {what} {name}, {:.1} m: up {up} in {secs:.1} s, down {down} in {back:.1} s, \
             fastest down {:.1} m/s, through {through}, inside {inside:.3} m",
            if fine { "fine " } else { "WRONG" },
            head.y - foot.y,
            fastest.get(),
        );
        if !fine {
            println!(
                "        foot {foot:.2} head {head:.2} out {out:.2}, begins {begins:.2}, on top {on_top:.2}, ends {:.2} {:?}",
                w.feet(),
                w.climbing()
            );
        }
    }
    println!("{path}: {good} of {all} ladders and walls are climbed up and down");
}
