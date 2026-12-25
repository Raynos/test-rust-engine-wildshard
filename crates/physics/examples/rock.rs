//! How people get into rock: `rock -- zone.wshard places.txt`. Each line has two places at the feet, `x,y,z x,y,z`: one
//! where somebody was inside something, and one before it where they were free.
//!
//! ROUND=1 starts from free, firm ground round the first place instead and tells how many get into something.
//!
//! From the second it walks to 32 sides, and from the first time that somebody is inside it tells which surface lies
//! between there and the last free place, seen from its front (it should have stopped them) or from behind.
use format::solid::{KINDS, SLOT};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Wish};
#[allow(dead_code)]
mod zone;
const CELL: f32 = format::GROUND_CELL;
const DT: f32 = 1.0 / 120.0;
fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let places = std::fs::read_to_string(args.next().expect("the places")).expect("the places");
    let file = zone::Zone::open(&path);
    let solid = file.solid();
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
                    Ask::Tables { zone } => touch.put_tables(zone, file.tables()),
                    Ask::Page { zone, page: p } => {
                        let stored = &file.pages[p as usize];
                        solid.unpack(p as usize, stored, &mut page).expect("a page");
                        touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
    };
    let thin = Body::ball(0.02);
    let name = |k: u8| KINDS.get(usize::from(k & 63)).copied().unwrap_or("?");
    for line in places.lines() {
        let p: Vec<Vec3> = line.split_whitespace().map(|p| Vec3::from_slice(&p.split(',').map(|n| n.parse().unwrap()).collect::<Vec<f32>>())).collect();
        println!("{line}");
        let up = Vec3::Y * 0.9;
        for (what, at) in [("in", p[0]), ("before", p[1])] {
            fetch(&mut touch, at, Vec3::ZERO, true);
            // How far it is to the outside: the nearest surface that is seen from behind.
            let (mut deep, mut from, mut kind) = (f32::MAX, Vec3::ZERO, 0);
            for i in 0..64 {
                let y = 1.0 - (i as f32 + 0.5) / 32.0;
                let (s, c) = (i as f32 * 2.399_963).sin_cos();
                let way = Vec3::new(c * (1.0 - y * y).sqrt(), y, s * (1.0 - y * y).sqrt());
                for far in [0.1f32, 0.2, 0.4, 0.8, 1.6, 3.2] {
                    if far >= deep { break; }
                    if let Some(h) = touch.sweep(&near, &thin, at + up + way * far, way * -far) {
                        let d = h.point.distance(at + up);
                        if d < deep { (deep, from, kind) = (d, h.normal, h.kind); }
                        break;
                    }
                }
            }
            let out = touch.out_of(&near, &Body::capsule(0.3, TALL), at + up).length();
            println!("  {what}: inside {}, {deep:.2} m to its outside ({}, facing {from:.2}), body {out:.2} m in something", touch.inside(&near, at + up), name(kind));
        }
        println!("  F: the eye is inside something: in {}, before {}", touch.inside(&near, p[0] + Vec3::Y * EYES), touch.inside(&near, p[1] + Vec3::Y * EYES));
        if std::env::var("ROUND").is_ok() {
            // From free, firm ground round about, towards the place: whoever is inside something for a whole second got in.
            let (mut from, mut got, mut first) = (0, 0, None);
            for i in 0..72 {
                let (far, high) = ([3.0f32, 5.0, 8.0][i / 24], [9.0f32, 5.0, 2.0][i % 3]);
                let (s, c) = ((i % 24 / 3) as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
                let top = p[0] + Vec3::new(c * far, high, s * far);
                fetch(&mut touch, top, Vec3::ZERO, true);
                if touch.inside(&near, top) { continue; }
                let mut w = Walker::new(top + Vec3::Y * EYES, Vec3::ZERO);
                for _ in 0..240 {
                    fetch(&mut touch, w.feet(), w.velocity(), false);
                    w.go(&touch, &near, Wish::default(), DT);
                }
                if w.stands_on().is_none() || w.counts.rescued > 0 || touch.inside(&near, w.feet() + up) { continue; }
                from += 1;
                let start = w.feet();
                let mut long = 0;
                for k in 0..600u32 {
                    let way = (p[0] - w.feet()).with_y(0.0);
                    // At the place it goes on the way it went.
                    let way = if way.length() > 0.5 { way.normalize() } else { w.velocity().with_y(0.0).normalize_or(Vec3::X) };
                    fetch(&mut touch, w.feet(), w.velocity(), false);
                    w.go(&touch, &near, Wish { way, run: i % 2 == 0, jump: k % 120 == 60, ..Default::default() }, DT);
                    if k % 12 == 0 { long = if touch.inside(&near, w.feet() + up) { long + 1 } else { 0 }; }
                    if long >= 10 {
                        got += 1;
                        first.get_or_insert((start, w.feet()));
                        break;
                    }
                }
            }
            println!("  ROUND: {got} of {from} get in from free ground round about{}", first.map_or(String::new(), |(a, b)| format!(", as from {a:.2} to {b:.2}")));
            continue;
        }
        if std::env::var("SLICE").is_ok() {
            // Seen from above at the middle of the body, and from the side along the way in. `#` is inside; `|` a surface
            // between a cell and the next to the right, `!` one that is seen from behind on the way to the right.
            let way = (p[0] - p[1]).with_y(0.0).normalize_or(Vec3::X);
            for (name, right, down) in [("from above", Vec3::X, Vec3::Z), ("from the side", way, Vec3::NEG_Y)] {
                println!("  {name}: 0.25 m a sign, right is {right:.2}, O where they were in, o before");
                for j in -14..=14 {
                    let mut row = String::from("    ");
                    for i in -20..=20 {
                        let at = p[0] + up + right * (i as f32 * 0.25) + down * (j as f32 * 0.25);
                        fetch(&mut touch, at, Vec3::ZERO, true);
                        let is = |q: Vec3| (q + up - at).abs().dot(right.abs()) < 0.126 && (q + up - at).dot(down).abs() < 0.126;
                        row.push(if is(p[0]) { 'O' } else if is(p[1]) { 'o' } else if touch.inside(&near, at) { '#' } else { '.' });
                        let leg = right * 0.25;
                        row.push(match (touch.sweep(&near, &thin, at, leg), touch.sweep(&near, &thin, at + leg, -leg)) {
                            (Some(_), Some(_)) => 'X', (Some(_), None) => '|', (None, Some(_)) => '!', _ => ' ' });
                    }
                    println!("{}", row.trim_end());
                }
            }
        }
        let (mut in_all, mut stay) = (0, 0);
        let (mut passes, mut told_front) = ([0; 4], 0);
        let mut ways: Vec<(String, u32)> = vec![];
        for side in 0..32 {
            let (s, c) = (side as f32 * std::f32::consts::TAU / 32.0).sin_cos();
            fetch(&mut touch, p[1], Vec3::ZERO, true);
            let mut w = Walker::new(p[1] + Vec3::Y * EYES, Vec3::ZERO);
            let (mut free, mut went) = (p[1], None);
            let mut counts_were = [0, 0];
            let mut trail: Vec<(u32, Vec3, Vec3, bool)> = vec![];
            for k in 0..360 {
                fetch(&mut touch, w.feet(), w.velocity(), false);
                w.go(&touch, &near, Wish { way: Vec3::new(c, 0.0, s), ..Default::default() }, DT);
                let inside = touch.inside(&near, w.feet() + up);
                if let Some(b) = trail.last().map(|t| t.1).filter(|_| std::env::var("FRONT").is_ok()) {
                    let now = [w.counts.rescued, w.counts.freed];
                    for (part, high) in [(0usize, 0.3f32), (1, 0.9), (2, 1.5)] {
                        let Some(h) = touch.sweep(&near, &thin, b + Vec3::Y * high, w.feet() - b) else { continue };
                        if now != counts_were { passes[3] += 1; continue; }
                        // Which side of it the whole body was on last, lower and upper middle.
                        let side_of = |f: Vec3| {
                            let d = [0.3f32, 1.5].map(|y| (f + Vec3::Y * y - h.point).dot(h.normal));
                            if d.iter().all(|d| *d > 0.27) { 1 } else if d.iter().all(|d| *d < -0.0) { -1 } else { 0 }
                        };
                        let came = trail.iter().rev().map(|t| side_of(t.1)).find(|s| *s != 0).unwrap_or(0);
                        passes[(came + 1) as usize] += 1;
                        if came >= 0 && told_front < 6 {
                            told_front += 1;
                            println!("  side {side}, step {k}: the body's {} passes the front of {}{} at {:.3} facing {:.2}, and it came from {}; jumped by itself {}", ["lower middle", "middle", "upper middle"][part], name(h.kind), if h.kind & 128 != 0 { " (double)" } else { "" }, h.point, h.normal, ["neither side", "the FRONT"][came as usize], w.counts.hopped);
                            for (n, at, v, stands) in trail.iter().rev().take(20).rev().chain([&(k, w.feet(), w.velocity(), w.stands_on().is_some())]) {
                                let d = [0.3f32, 0.9, 1.5].map(|y| (*at + Vec3::Y * y - h.point).dot(h.normal));
                                println!("    step {n} feet {at:.3} v {v:.1} stands {stands}: {:.2} {:.2} {:.2} m before it", d[0], d[1], d[2]);
                            }
                        }
                    }
                }
                counts_were = [w.counts.rescued, w.counts.freed];
                trail.push((k, w.feet(), w.velocity(), w.stands_on().is_some()));
                if !inside && went.is_none() { free = w.feet(); }
                if inside && went.is_none() {
                    went = Some(k);
                    in_all += 1;
                    let mut told = vec![];
                    for high in [0.3, 0.9, 1.5] {
                        let (a, b) = (free + Vec3::Y * high, w.feet() + Vec3::Y * high);
                        if let Some(h) = touch.sweep(&near, &thin, a, b - a) { told.push(format!("THROUGH THE FRONT of {} at {high}, {:.2} m in one step, put back out of a hole {} times, rescued {}", name(h.kind), (b - a).length(), w.counts.freed, w.counts.rescued)); }
                        if let Some(h) = touch.sweep(&near, &thin, b, a - b) { told.push(format!("from behind through {} at {high} facing {:.1}", name(h.kind), h.normal)); }
                    }
                    if told.is_empty() { told.push("through no surface".into()); }
                    let told = told.join("; ");
                    match ways.iter_mut().find(|w| w.0 == told) { Some(w) => w.1 += 1, None => ways.push((told, 1)) }
                }
            }
            stay += u32::from(went.is_some() && touch.inside(&near, w.feet() + up));
        }
        println!("  walks to 32 sides for 3 s: {in_all} get in, {stay} are in at the end");
        if passes != [0; 4] {
            println!("  fronts passed by a part of the body: {} times by who came from behind, {} from neither side, {} FROM THE FRONT, {} put back", passes[0], passes[1], passes[2], passes[3]);
        }
        for (w, n) in ways { println!("    {n} times {w}"); }
    }
}
