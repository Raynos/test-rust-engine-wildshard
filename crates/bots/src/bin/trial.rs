//! Plays the inhabitants of a page without a page, on real zone files: a camera arrives in one zone after the other,
//! and it is measured when it first has company, whether anybody appears or vanishes in view, and what it all costs.
//!
//! `trial [--data out] [--ways out] [--stamps file] [--people 20] [--every 50] [--minutes 5] [--seed 7] [--cells -1,0;0,1;1,0]`

use bots::bot::Bot;
use bots::data::{World, texts};
use bots::life::{Eyes, Life, Zone};
use bots::ways::Ways;
use client::camera::WorldPos;
use client::who::Who;
use format::zone::ZoneFile;
use glam::Vec3;
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::Instant;

fn aligned(bytes: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<_, u8>(&mut words)[..bytes.len()].copy_from_slice(bytes);
    words
}

fn main() {
    let (mut data, mut ways) = (PathBuf::from("out"), None);
    let (mut people, mut every, mut minutes) = (20, 50.0, 5.0);
    let mut seed = 7;
    let mut cells = vec![[-1, 0], [0, 1], [1, 0]];
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        let v = args.next().expect("a value");
        match a.as_str() {
            "--data" => data = v.into(),
            "--ways" => ways = Some(PathBuf::from(v)),
            "--people" => people = v.parse().expect("a number"),
            "--seed" => seed = v.parse().expect("a number"),
            "--every" => every = v.parse().expect("a number"),
            "--minutes" => minutes = v.parse().expect("a number"),
            "--cells" => {
                let one = |c: &str| {
                    let (x, z) = c.split_once(',').expect("two numbers");
                    [x, z].map(|n| n.parse().expect("a number"))
                };
                cells = v.split(';').map(one).collect();
            }
            _ => panic!("unknown option {a}"),
        }
    }
    let ways = ways.unwrap_or_else(|| data.clone());
    let file = std::fs::read(data.join("world.wsworld")).expect("a world");
    let (names, kinds) = server::yards::plan(&file).expect("a world");
    let names: Vec<String> = names
        .iter()
        .map(|n| n.trim_end_matches(".wshard").to_string())
        .collect();
    let files = World::open(&data, "world", [0, 0], 1).expect("zones");
    let texts = texts(&data, "world");
    let mut life = Life::new(&names, kinds, 1.7e12, seed);
    life.meet(&bots::data::text(&data, "world", "traits"));
    for (number, name) in names.iter().enumerate() {
        let shard = std::fs::read(data.join(format!("{name}.wshard")));
        let own = std::fs::read(ways.join(format!("{name}.wsways")));
        let (Ok(shard), Ok(own)) = (shard, own) else {
            println!("{name}: no file here");
            continue;
        };
        let words = aligned(&shard);
        let z = ZoneFile::read(&bytemuck::cast_slice::<_, u8>(&words)[..shard.len()]);
        let z = z.expect("a zone file");
        let things = z.things().expect("its things");
        // The files here may be cut ones, whose stamp is another.
        let Some(stamp) = Ways::read(&own).map(|w| w.stamp) else {
            println!("{name}: its ways can't be read");
            continue;
        };
        let is_open = life.open(&Zone {
            number,
            root: stamp.0,
            texts: [&texts[0], &texts[1], &texts[2]],
            movers: things.movers,
            keys: things.clip_keys,
            ways: &own,
        });
        println!("{name}: {}", if is_open { "open" } else { "shut" });
    }
    life.should_be(people);
    let (mut now, mut asked) = (0.0, 0);
    let mut to = [0; bots::line::ROOM];
    // Before the player arrives there is a while in which nobody is seen.
    for cell in cells {
        let (arrived, end) = (now, now + minutes * 60_000.0);
        let kind = files.kind(cell).map_or("?", |k| &files.kinds[k].name);
        // Where one comes down: on the first way that leads through the middle of the zone.
        let place = std::fs::read(ways.join(format!("{kind}.wsways")));
        let place = place.ok().and_then(|b| Ways::read(&b));
        let mid = place.and_then(|w| {
            let all: Vec<Vec3> = w.ways.iter().flat_map(|w| w.points.clone()).collect();
            let far = |p: &Vec3| (p.length() - 60.0).abs();
            all.into_iter().min_by(|a, b| far(a).total_cmp(&far(b)))
        });
        let stands = mid.unwrap_or(Vec3::Y * 20.0) + Vec3::Y * 1.7;
        let (mut first, mut jumps) = (None, Vec::new());
        let mut was: HashMap<usize, (Vec3, bool)> = HashMap::new();
        let (mut ticks, mut spent, mut longest) = (0u32, 0.0f64, 0.0f64);
        let (mut company, mut near) = (0u32, 0usize);
        // As the page does it: there are three bodies, and whoever has none is drawn as the spirit.
        let own = files.kind(cell).and_then(|k| files.kinds[k].hero).unwrap_or(Who::SPIRIT);
        let mut seated = vec![own];
        if own != Who::SPIRIT {
            seated.push(Who::SPIRIT);
        }
        let fixed = seated.len();
        let mut met: Vec<(Who, f64)> = Vec::new();
        while now < end {
            now += every;
            ticks += 1;
            // One looks round slowly.
            let turn = ((now - arrived) / 1000.0 * 0.2) as f32;
            let eyes = Eyes {
                at: WorldPos::new(cell, stands),
                ahead: Vec3::new(turn.sin(), 0.0, turn.cos()),
            };
            let began = Instant::now();
            life.go(now, Some(eyes));
            while life.tell(&mut to).is_ok_and(|l| l.is_some()) {}
            let took = began.elapsed().as_secs_f64() * 1000.0;
            (spent, longest) = (spent + took, longest.max(took));
            while let Some(ask) = life.wants() {
                asked += 1;
                life.bring(ask, files.answer(ask).as_deref());
            }
            let mut is = HashMap::new();
            for b in &life.crowd().bots {
                let at = WorldPos::new(b.body.cell, b.body.feet()).from(eyes.at);
                let ahead = at.with_y(0.0).normalize_or_zero().dot(eyes.ahead);
                // In the picture, and near enough to be made out.
                let sees = ahead > 0.6 && at.length() < 400.0;
                is.insert(b.number, (at, sees));
                if at.length() < 70.0 && sees {
                    first.get_or_insert((now - arrived) / 1000.0);
                }
                if at.length() < 170.0 {
                    near += 1;
                }
                match was.get(&b.number) {
                    // Whoever is there already when one arrives doesn't appear.
                    None if sees && ticks > 1 => {
                        jumps.push(format!("appears {:.0} m away", at.length()))
                    }
                    Some(w) if w.0.distance(at) > 4.0 && (sees || w.1) => jumps.push(format!(
                        "{} at {:.1} leaps from {:.0} to {:.0} m away",
                        b.number,
                        (now - arrived) / 1000.0,
                        w.0.length(),
                        at.length()
                    )),
                    _ => {}
                }
            }
            let far = |b: &Bot| {
                WorldPos::new(b.body.cell, b.body.feet())
                    .from(eyes.at)
                    .length()
            };
            let figure = |b: &Bot| b.figure(&files);
            let bots = &life.crowd().bots;
            let is_near = |w: &Who| bots.iter().any(|b| figure(b) == *w && far(b) < 150.0);
            let stay: Vec<Who> = seated[fixed..].iter().copied().filter(is_near).collect();
            seated.truncate(fixed);
            seated.extend(stay);
            while seated.len() < 3 {
                let new = bots
                    .iter()
                    .filter(|b| far(b) < 150.0 && !seated.contains(&figure(b)));
                let Some(b) = new.min_by(|a, b| far(a).total_cmp(&far(b))) else {
                    break;
                };
                seated.push(figure(b));
            }
            for b in bots.iter().filter(|b| far(b) < 45.0) {
                let who = if seated.contains(&figure(b)) {
                    figure(b)
                } else {
                    Who::SPIRIT
                };
                if !met.iter().any(|m| m.0 == who) {
                    met.push((who, (now - arrived) / 1000.0));
                }
            }
            company += u32::from(is.values().any(|b| b.0.length() < 70.0));
            was = is;
        }
        let met: Vec<String> = met
            .iter()
            .map(|(w, t)| format!("{} {t:.0} s", w.name()))
            .collect();
        println!(
            "{kind}: {} figures within 45 m: {}",
            met.len(),
            met.join(", ")
        );
        println!(
            "{kind}: company in view after {} s, within 70 m for {:.0} % of the time, {:.1} within 170 m; {} seen to leap or appear {:?}; \
             a tick {:.2} ms, the longest {:.1}, {:.1} % of a processor; {asked} solid shapes asked for; {} there, {} pages",
            first.map_or("no".into(), |s: f64| format!("{s:.0}")),
            f64::from(company) / f64::from(ticks) * 100.0,
            near as f64 / f64::from(ticks),
            jumps.len(),
            &jumps[..jumps.len().min(6)],
            spent / f64::from(ticks),
            longest,
            spent / (minutes * 60_000.0) * 100.0,
            life.people(),
            life.crowd().touch.stats().pages,
        );
    }
    for n in &life.notes {
        println!("note: {n}");
    }
}
