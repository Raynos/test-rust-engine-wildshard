//! Which drawn shapes show their back to somebody: `shell -- zone.wspack places.txt`. Each line begins with a place at
//! the feet, `x,y,z`. From 0.9 m over it 400 lines go to all sides; a shape that is drawn from one side only and is met
//! from behind is an open shell there, in the drawn rock and so in the solid one too.
use cook::{bvh::Bvh, evaluate::Evaluator, scene, solid, texture::Pictures, wspack::Pack};
use glam::Vec3;
use std::collections::BTreeMap;

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a pack");
    let places = std::fs::read_to_string(args.next().expect("the places")).expect("the places");
    let bytes = std::fs::read(&path).expect("a pack");
    let pack = Pack::read(&bytes).expect("a good pack");
    let src = scene::sources(&pack).expect("shapes");
    let sets = scene::sets(&pack).expect("placements");
    let pictures = Pictures::new(&pack).expect("pictures");
    let shaders = Evaluator::new(&pack, &pictures).expect("shaders");
    let drawn = solid::drawn(&pack, &src, &sets, shaders.as_ref()).expect("drawn shapes");
    let tris: Vec<[Vec3; 3]> = drawn.iter().map(|t| t.0).collect();
    let truth = Bvh::new(&tris);
    println!("{path}: {} drawn triangles that stop people", tris.len());
    // The ways that people went: every drawn triangle that a part of the body passed.
    let mut last: Option<Vec3> = None;
    let mut told = std::collections::BTreeSet::new();
    for line in places.lines().filter(|_| std::env::var("PATHS").is_ok()) {
        let Some(p) = line.strip_prefix("P ") else {
            last = None;
            told.clear();
            if line.starts_with("PATH") || line.as_bytes().first().is_some_and(|c| c.is_ascii_digit() || *c == b'-') { println!("{line}"); }
            continue;
        };
        let at = Vec3::from_slice(&p.split(',').map(|n| n.parse().unwrap()).collect::<Vec<f32>>());
        if let Some(from) = last.replace(at) {
            for high in [0.3f32, 0.9, 1.5] {
                let up = Vec3::Y * high;
                let way = at - from;
                if way.length() < 1e-5 { continue; }
                let Some((d, n)) = truth.hit(from + up, way.normalize(), way.length()) else { continue };
                let (t, double, mesh) = &drawn[n as usize];
                let normal = (t[1] - t[0]).cross(t[2] - t[0]);
                if told.insert((n, (high * 10.0) as u32)) {
                    println!("  part {high} passes {} {}{} at {:.3}, {:.3} m2, {:.2} {:.2} {:.2}", if normal.dot(way) > 0.0 { "the back of" } else { "THE FRONT of" }, pack.json.meshes[*mesh].name, if *double { " (two-sided)" } else { "" }, from + up + way.normalize() * d, normal.length() / 2.0, t[0], t[1], t[2]);
                }
            }
        }
    }
    if std::env::var("PATHS").is_ok() { return; }
    for line in places.lines() {
        let at: Vec<f32> = line.split(' ').next().unwrap_or("").split(',').filter_map(|n| n.parse().ok()).collect();
        let [x, y, z] = at[..] else { continue };
        let eye = Vec3::new(x, y + 0.9, z);
        let (mut front, mut back, mut none) = (0, 0, 0);
        let mut by: BTreeMap<&str, u32> = BTreeMap::new();
        let mut twos: BTreeMap<&str, u32> = BTreeMap::new();
        for i in 0..400 {
            let y = 1.0 - (i as f32 + 0.5) / 200.0;
            let (s, c) = (i as f32 * 2.399_963).sin_cos();
            let r = (1.0 - y * y).sqrt();
            let way = Vec3::new(c * r, y, s * r);
            let Some((_, n)) = truth.hit(eye, way, 300.0) else {
                none += 1;
                continue;
            };
            let (t, double, mesh) = &drawn[n as usize];
            if *double { *twos.entry(&pack.json.meshes[*mesh].name).or_default() += 1; }
            if !double && (t[1] - t[0]).cross(t[2] - t[0]).dot(way) > 0.0 {
                back += 1;
                *by.entry(&pack.json.meshes[*mesh].name).or_default() += 1;
            } else {
                front += 1;
            }
        }
        println!("  two-sided: {twos:?}");
        if std::env::var("WIND").is_ok() {
            // Whole lines: how many more backs than fronts each meets. 0 is in the open, 1 and more in so many closed shapes.
            let mut nets: Vec<i32> = (0..60).map(|i| {
                let y = 1.0 - (i as f32 + 0.5) / 30.0;
                let (s, c) = (i as f32 * 2.399_963).sin_cos();
                let r = (1.0 - y * y).sqrt();
                let way = Vec3::new(c * r, y, s * r);
                let (mut from, mut net) = (eye, 0);
                for _ in 0..2000 {
                    let Some((d, n)) = truth.hit(from, way, 700.0) else { break };
                    let (t, double, mesh) = &drawn[n as usize];
                    // ROCKS: the land is a sheet without an underside, so whoever counts rocks leaves it out.
                    let name = &pack.json.meshes[*mesh].name;
                    let counts = std::env::var("ROCKS").is_err() || name.starts_with("thing ") || name.contains("rock");
                    if !double && counts { net += if (t[1] - t[0]).cross(t[2] - t[0]).dot(way) > 0.0 { 1 } else { -1 }; }
                    from += way * (d + 0.0005);
                }
                net
            }).collect();
            nets.sort_unstable();
            let mut most = (0, 0);
            for n in &nets { let k = nets.iter().filter(|m| *m == n).count(); if k > most.0 { most = (k, *n); } }
            println!("  SAME at {x} {y} {z}: {} of 60 lines say it is inside of {}; least {}, most {}", most.0, most.1, nets[0], nets[59]);
            println!("  WIND at {x} {y} {z}: lines with more backs than fronts {} of 60, the middle one {}", nets.iter().filter(|n| **n > 0).count(), nets[30]);
        }
        let mut by: Vec<_> = by.into_iter().collect();
        by.sort_by_key(|b| std::cmp::Reverse(b.1));
        println!("{x} {y} {z}: of 400 lines {back} meet a back, {front} a front, {none} nothing: {:?}", &by[..by.len().min(4)]);
    }
}
