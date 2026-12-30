//! balls FILE.wshard [x,y,z ...]: how large the balls of the zone's own groups are, and how large they could be, step by
//! step. Five ways: as the file has them; nested without what hangs from them; the same with the smallest ball; the
//! smallest ball with what hangs; and only each group's own points (which breaks the rule, so it's only the floor).
//! For each eye: thousand triangles of the zone's own shape with each way, for the share of the full distance given by
//! 1,964 rows at 1.0 and .45 and by a phone's 327.68 rows. Reads only.

use format::Shard;
use format::lod::K_OVER_LIMIT;
use glam::DVec3;

type Ball = (DVec3, f64);

fn around(list: &[Ball], smallest: bool) -> Ball {
    let flat: Vec<[f64; 4]> = list.iter().map(|(c, r)| [c.x, c.y, c.z, *r]).collect();
    let s = cook::mesh::sphere_around(&flat);
    let mut best = (DVec3::new(s[0], s[1], s[2]), s[3]);
    if smallest && list.len() > 1 {
        let mut c = best.0;
        for i in 1..=400 {
            let (at, r, far) = list.iter().map(|b| (b.0, b.1, b.0.distance(c) + b.1)).max_by(|a, b| a.2.total_cmp(&b.2)).unwrap();
            if far < best.1 {
                best = (c, far);
            }
            let d = at.distance(c);
            if d > 1e-9 {
                c += (at - c) * ((d + r) / d).min(1e3) / (i + 1) as f64;
            }
        }
    }
    (best.0, best.1 * 1.00001 + 1e-3)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&args[0]).unwrap();
    let s = Shard::parse(&file).unwrap();
    let t = &s.tables;
    let (levels, _) = cook::levels::read(&file).unwrap();
    let n = t.groups.len();
    let mut points: Vec<Vec<Ball>> = vec![vec![]; n];
    for l in levels.iter().filter(|l| l.model == 0) {
        points[l.group as usize].extend(l.tris.iter().flatten().map(|p| (p.as_dvec3(), 0.0)));
    }
    let groups: Vec<_> = t.groups.iter().copied().collect();
    let edges: Vec<u32> = t.edges.iter().copied().collect();
    let kids = |i: usize| {
        let g = &groups[i];
        let from = g.first_edge as usize + g.parent_count as usize;
        edges[from..from + g.child_count as usize].iter().map(|&c| c as usize).filter(|&c| groups[c].model == 0).collect::<Vec<_>>()
    };
    let as_is = |i: usize| -> Ball {
        let b = groups[i].sphere.map(f64::from);
        (DVec3::new(b[0], b[1], b[2]), b[3])
    };
    // What hangs: lists of copies, which have no points here, and holders, whose points are all in one place.
    let hangs: Vec<bool> = points.iter().map(|p| p.iter().all(|q| q.0.distance(p[0].0) < 0.01)).collect();
    let mut ways: Vec<Vec<Option<Ball>>> = vec![vec![None; n]; 5];
    for i in (0..n).rev().filter(|&i| groups[i].model == 0) {
        ways[0][i] = Some(as_is(i));
        let list = kids(i);
        for (w, small, with) in [(1, false, false), (2, true, false), (3, true, true)] {
            if hangs[i] {
                ways[w][i] = with.then(|| as_is(i));
                continue;
            }
            let all: Vec<Ball> = points[i].iter().copied().chain(list.iter().filter_map(|&k| ways[w][k])).collect();
            ways[w][i] = Some(around(&all, small));
        }
        ways[4][i] = (!hangs[i]).then(|| around(&points[i], true));
    }
    let names = ["as the file has them", "nested, nothing hanging", "the same, smallest ball", "smallest ball, with what hangs", "own points only (floor)"];
    println!("{}: {n} groups, {} hang", args[0].split('/').next_back().unwrap(), (0..n).filter(|&i| groups[i].model == 0 && hangs[i]).count());
    let until = |i: usize| groups[i].error as f64 * K_OVER_LIMIT as f64;
    for (lo, hi) in [(0., 90.), (90., 180.), (180., 350.), (350., 700.), (700., 1400.), (1400., 2800.), (2800., 5600.), (5600., 12000.)] {
        let list: Vec<usize> = (0..n).filter(|&i| groups[i].model == 0 && !hangs[i] && until(i) > lo && until(i) <= hi).collect();
        let all: usize = list.iter().map(|&i| groups[i].triangle_count as usize).sum();
        let told: Vec<String> = ways
            .iter()
            .map(|w| {
                let mut r: Vec<(f64, usize)> = list.iter().map(|&i| (w[i].unwrap().1, groups[i].triangle_count as usize)).collect();
                r.sort_by(|a, b| a.0.total_cmp(&b.0));
                let mut sum = 0;
                let half = r.iter().find(|r| { sum += r.1; sum * 2 >= all }).map_or(0., |r| r.0);
                format!("{half:.0}/{:.0}", r.last().map_or(0., |r| r.0))
            })
            .collect();
        println!("  steps that end at {lo}-{hi} m, {} groups, {} thousand triangles; ball half of the triangles / largest: {}", list.len(), all / 1000, told.join("  "));
    }
    for a in &args[1..] {
        let e: Vec<f64> = a.split(',').map(|v| v.parse().unwrap()).collect();
        let e = DVec3::new(e[0], e[1], e[2]);
        for (who, k) in [("computer 1.0", 1.0), ("computer .45", 0.45), ("phone", 327.68 / 1964.0)] {
            let told: Vec<String> = ways
                .iter()
                .map(|w| {
                    // A step gives way to the coarser one when its group's ball is so far off, or further.
                    let gone = |i: usize| w[i].is_some_and(|b| (b.0.distance(e) - b.1).max(0.0) >= until(i) * k);
                    let sum: usize = levels.iter().filter(|l| l.model == 0 && !hangs[l.group as usize]).filter(|l| !gone(l.group as usize) && (l.source == format::NONE || gone(l.source as usize))).map(|l| l.tris.len()).sum();
                    format!("{}", sum / 1000)
                })
                .collect();
            println!("  eye {a}, {who}: {}", told.join("  "));
        }
    }
    println!("  the ways: {}", names.join("; "));
}
