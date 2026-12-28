//! How many solid pages lie round each place of a list, and so want a slot in the store: rounds FILE.wshard PLACES METRES...
//! PLACES: a file with a place "x,y,z" in each word that has two commas. EACH=1 names every place with its number.
use format::solid::SHAPES;
use glam::Vec3;
use std::collections::HashSet;

#[path = "zone/mod.rs"]
#[allow(dead_code)]
mod zone;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = zone::Zone::open(&args[0]);
    let solid = file.solid();
    let text = std::fs::read_to_string(&args[1]).expect("the places");
    let mut places: Vec<Vec3> = text
        .split_whitespace()
        .filter(|w| w.matches(',').count() == 2)
        .filter_map(|w| Some(Vec3::from_slice(&w.split(',').map(|n| n.parse().ok()).collect::<Option<Vec<f32>>>()?)))
        .collect();
    places.sort_by(|a, b| a.to_array().partial_cmp(&b.to_array()).unwrap());
    places.dedup();
    println!("{}: {} solid pages, {} places", args[0].rsplit('/').next().unwrap(), solid.pages.len(), places.len());
    for round in args[2..].iter().map(|m| m.parse::<f32>().expect("metres")) {
        let mut counts: Vec<(usize, Vec3)> = places
            .iter()
            .map(|&at| {
                let mut all = HashSet::new();
                for (i, p) in solid.pages.iter().enumerate().filter(|(_, p)| p.kind != SHAPES) {
                    if at.distance(at.clamp(p.min.into(), p.max.into())) <= round {
                        all.insert(i as u32);
                        all.extend(solid.needs(p).iter().copied());
                    }
                }
                (all.len(), at)
            })
            .collect();
        if std::env::var("EACH").is_ok() {
            counts.iter().for_each(|(n, p)| println!("EACH {round} {n} {},{},{}", p.x, p.y, p.z));
        }
        counts.sort_by_key(|c| c.0);
        let at = |part: f32| counts[((counts.len() - 1) as f32 * part) as usize].0;
        let over = counts.iter().filter(|c| c.0 > 1696).count();
        println!("  within {round} m: half {}, 90 % {}, most {} at {}; more than 1,696 at {over} places", at(0.5), at(0.9), at(1.0), counts.last().unwrap().1);
    }
}
