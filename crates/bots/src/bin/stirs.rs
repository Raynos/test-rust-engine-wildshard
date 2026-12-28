//! Does somebody really walk in each zone of a laid-out world? The inhabitants of a page without a page: all zones are opened as the
//! page opens them, a camera stands in each for a while, and whoever goes on their own is counted. It ends with 1 if a zone's
//! ways aren't taken, or if nobody gets anywhere there.
//!
//! `stirs DATA [minutes]`: DATA has the world's files under their plain names, the world file plain or packed.
//!
//! That they are there says little: with the ways of another file they stand about, and the page looks alive.

use bots::data::{World, text};
use bots::life::{Eyes, Life, Zone};
use bots::ways::{Ways, one};
use client::camera::WorldPos;
use format::zone::ZoneFile;
use glam::Vec3;
use std::collections::HashMap;
use std::path::PathBuf;

/// Somebody walks who gets so many metres from where they were first seen.
const GOES: f32 = 8.0;
/// Steps longer than this are no steps: one has been put somewhere else.
const LEAPS: f32 = 4.0;

fn aligned(bytes: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<_, u8>(&mut words)[..bytes.len()].copy_from_slice(bytes);
    words
}

fn main() {
    let mut args = std::env::args().skip(1);
    let data = PathBuf::from(args.next().expect("the folder with the world"));
    let minutes: f64 = args.next().map_or(2.0, |m| m.parse().expect("minutes"));
    let file = std::fs::read(data.join("world.wsworld")).expect("a world");
    let (names, cells) = server::yards::plan(&file).expect("a world");
    let names: Vec<String> = names
        .iter()
        .map(|n| n.trim_end_matches(".wshard").to_string())
        .collect();
    let files = World::open(&data, "world", [0, 0], 1).expect("zones");
    let texts = ["winds", "water", "carries"].map(|e| text(&data, "world", e));
    let all = std::fs::read(data.join("world.ways")).expect("the ways");
    let mut life = Life::new(&names, cells, 1.7e12, 7);
    life.meet(&text(&data, "world", "traits"));
    let mut wrong = 0;
    for (number, name) in names.iter().enumerate() {
        let shard = std::fs::read(data.join(format!("{name}.wshard"))).expect("a zone");
        let words = aligned(&shard);
        let z = ZoneFile::read(&bytemuck::cast_slice::<_, u8>(&words)[..shard.len()]);
        let z = z.expect("a zone file");
        let things = z.things().expect("its things");
        // As the page has it from the zone's head, and not from the ways themselves.
        let root: [u8; 16] = shard[224..240].try_into().expect("16 bytes");
        let ways = one(&all, name).unwrap_or(&[]);
        let is_open = life.open(&Zone {
            number,
            root,
            texts: [&texts[0], &texts[1], &texts[2]],
            movers: things.movers,
            keys: things.clip_keys,
            ways,
        });
        if !is_open {
            wrong += 1;
            println!("WRONG {name}: nobody goes there");
        }
    }
    life.should_be(20);
    let mut now = 0.0;
    for name in &names {
        let is_there = |c: &[i32; 2]| files.kind(*c).is_some_and(|k| files.kinds[k].name == *name);
        let near = (-12..=12).flat_map(|x| (-12..=12).map(move |z| [x, z]));
        let Some(cell) = near.filter(is_there).min_by_key(|c| c[0].abs().max(c[1].abs())) else {
            println!("{name}: it lies nowhere near the middle");
            continue;
        };
        let own = one(&all, name).and_then(Ways::read);
        let far = |p: &Vec3| (p.length() - 60.0).abs();
        let stands = own.and_then(|w| {
            let all = w.ways.iter().flat_map(|w| w.points.iter().copied());
            all.min_by(|a, b| far(a).total_cmp(&far(b)))
        });
        let eyes = Eyes {
            at: WorldPos::new(cell, stands.unwrap_or(Vec3::Y * 20.0) + Vec3::Y * 1.7),
            ahead: Vec3::Z,
        };
        let mut to = [0; bots::line::ROOM];
        // Where each was first, where last, and how far they got from the first.
        let mut seen: HashMap<usize, (Vec3, Vec3, f32)> = HashMap::new();
        let end = now + minutes * 60_000.0;
        while now < end {
            now += 50.0;
            life.go(now, Some(eyes));
            while life.tell(&mut to).is_ok_and(|l| l.is_some()) {}
            while let Some(ask) = life.wants() {
                life.bring(ask, files.answer(ask).as_deref());
            }
            for b in &life.crowd().bots {
                let at = WorldPos::new(b.body.cell, b.body.feet()).from(eyes.at);
                if files.kind(b.body.cell).is_none_or(|k| files.kinds[k].name != *name) {
                    seen.remove(&b.number);
                    continue;
                }
                let s = seen.entry(b.number).or_insert((at, at, 0.0));
                if s.1.distance(at) > LEAPS {
                    s.0 = at;
                }
                s.1 = at;
                s.2 = s.2.max(s.0.distance(at));
            }
        }
        let go = seen.values().filter(|s| s.2 > GOES).count();
        let most = seen.values().map(|s| s.2).fold(0.0, f32::max);
        wrong += u32::from(go == 0);
        let word = if go == 0 { "WRONG" } else { "right" };
        println!("{word} {name}: {go} of {} go somewhere, the farthest {most:.0} m", seen.len());
    }
    for n in &life.notes {
        println!("note: {n}");
    }
    println!("{}", if wrong == 0 { "somebody walks in every zone" } else { "not everywhere" });
    std::process::exit(i32::from(wrong > 0));
}
