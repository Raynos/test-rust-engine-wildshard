//! What one whole zone costs when all of it is drawn at one step of detail, and why.
//!
//! `cost <file.wshard>...` prints, for each allowed error, the clusters of the zone's own
//! shape, how full they are, what keeps them apart, and which finer steps are stuck there
//! because their coarser form is too far off. Then the copies that still stand.
//!
//! `cost --limits <file.wshard>...` prints only what each costs with its copies, and whether a
//! grid of zones like it fits the page.
//!
//! `cost --grid <file.wshard>...` prints what one zone of each costs with its copies, by
//! distance, and what an 81 x 81 grid of them in equal numbers asks of the page's lists.

use format::point::decode_glow;
use format::{
    BAKED, NEVER, NONE, PAGE_SIZE, Page, Shard, cluster_flags as cf, group_flags, lod, page_kind,
};
use std::collections::{BTreeMap, HashMap};
use stream::real::half_to_f32;
use stream::sim::page::{Costs, PageFile, against_limits};

fn main() {
    let paths: Vec<String> = std::env::args()
        .skip(1)
        .filter(|a| !a.starts_with("--"))
        .collect();
    if std::env::args().any(|a| a == "--grid") {
        grid(&paths);
        return;
    }
    for path in paths {
        println!("== {path}");
        match std::fs::read(&path)
            .map_err(|e| e.to_string())
            .and_then(|f| against_limits(&f))
        {
            Ok((lines, _)) => lines.iter().for_each(|l| println!("  {l}")),
            Err(e) => println!("  can't be read: {e}"),
        }
        if std::env::args().any(|a| a == "--limits") {
            continue;
        }
        if let Err(e) = cost(&path) {
            println!("  can't be read: {e}");
        }
    }
}

/// A grid of these files in equal numbers.
fn grid(paths: &[String]) {
    let read = |path: &String| {
        let file = std::fs::read(path).expect("a file");
        Costs::of(&PageFile::read(&file).unwrap_or_else(|e| panic!("{path}: {e}")))
    };
    let all: Vec<Costs> = paths.iter().map(read).collect();
    let mean = Costs::mean(&all);
    println!("an 81 x 81 grid of these in equal numbers, of 262,144 clusters and 11 M triangles:");
    for (high, quality) in [
        (2.0f32, 1.0f32),
        (2.0, 0.8),
        (60.0, 1.0),
        (60.0, 0.8),
        (400.0, 1.0),
        (2000.0, 1.0),
        (8000.0, 1.0),
    ] {
        let [clusters, triangles] = mean.grid(high, quality);
        println!(
            "  {high:6} m up, quality {quality}: clusters {clusters:.2}, triangles {triangles:.2}"
        );
    }
}

#[derive(Clone)]
struct Tri {
    group: usize,
    source: Option<usize>,
    /// Corners in quarter centimetres.
    at: [[i32; 3]; 3],
    area: f32,
}

#[derive(Clone, Default)]
struct Bit {
    group: usize,
    source: Option<usize>,
    tris: u32,
    kind: String,
    lights: bool,
}

struct Joined(Vec<u32>);

impl Joined {
    fn root(&mut self, mut i: u32) -> u32 {
        while self.0[i as usize] != i {
            self.0[i as usize] = self.0[self.0[i as usize] as usize];
            i = self.0[i as usize];
        }
        i
    }
    fn join(&mut self, a: u32, b: u32) {
        let (a, b) = (self.root(a), self.root(b));
        self.0[a as usize] = b;
    }
}

fn cost(path: &str) -> Result<(), String> {
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    let mut words = vec![0u32; file.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(&file);
    let bad = |e: format::Error| format!("{e:?}");
    let shard =
        Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..file.len()]).map_err(bad)?;
    let t = &shard.tables;
    let groups: Vec<_> = t.groups.iter().collect();
    let raw = shard.decode_all_pages().map_err(bad)?;
    let mut words = vec![0u32; raw.len() / 4];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&raw);

    let (mut bits, mut tris): (Vec<Bit>, Vec<Tri>) = (Vec::new(), Vec::new());
    // For each batch: model, scale, and the distance it thins out at.
    let mut copies: BTreeMap<usize, Vec<(usize, f32)>> = BTreeMap::new();
    for (page, e) in bytemuck::cast_slice::<u32, u8>(&words)
        .as_chunks::<PAGE_SIZE>()
        .0
        .iter()
        .zip(t.pages.iter())
    {
        if e.kind == page_kind::INSTANCES {
            let (runs, placed) = Page::parse_instances(page).map_err(bad)?;
            for r in runs {
                for i in &placed[usize::from(r.first)..usize::from(r.first) + usize::from(r.count)]
                {
                    let big = i
                        .scale
                        .map(|s| half_to_f32(s).abs())
                        .into_iter()
                        .fold(0.0, f32::max);
                    copies
                        .entry(e.first_group as usize)
                        .or_default()
                        .push((usize::from(r.model), big));
                }
            }
        }
        if e.kind != page_kind::GEOMETRY {
            continue;
        }
        let p = Page::parse(page).map_err(bad)?;
        for c in p.clusters {
            let group = c.group as usize;
            let source = (c.source != NONE).then_some(c.source as usize);
            let points = &p.points[usize::from(c.first_point)..][..usize::from(c.point_count)];
            let look = if c.material == BAKED {
                "baked"
            } else {
                "own material"
            };
            let mut kind = format!("{look}, space {}", c.space);
            for (flag, name) in [
                (cf::DOUBLE_SIDED, "both sides"),
                (cf::FLAT, "flat"),
                (cf::UNLIT, "unlit"),
                (cf::MASK, "cut out"),
                (cf::BLEND, "see-through"),
                (cf::ADD, "added"),
                (cf::LOOSE, "loose leaves"),
            ] {
                if c.flags & flag != 0 {
                    kind += ", ";
                    kind += name;
                }
            }
            if groups[group].model == 0 {
                let grid = 2f32.powi(-i32::from(c.grid_log2));
                let place = |k: u8| -> [f32; 3] {
                    let q = points[usize::from(k)].pos();
                    std::array::from_fn(|a| c.origin[a] + q[a] as f32 * grid)
                };
                for t in
                    &p.triangles[usize::from(c.first_triangle)..][..usize::from(c.triangle_count)]
                {
                    let v = [place(t[0]), place(t[1]), place(t[2])];
                    let (u, w): ([f32; 3], [f32; 3]) = (
                        std::array::from_fn(|k| v[1][k] - v[0][k]),
                        std::array::from_fn(|k| v[2][k] - v[0][k]),
                    );
                    let n = [
                        u[1] * w[2] - u[2] * w[1],
                        u[2] * w[0] - u[0] * w[2],
                        u[0] * w[1] - u[1] * w[0],
                    ];
                    let area = 0.5 * (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt();
                    tris.push(Tri {
                        group,
                        source,
                        at: v.map(|p| p.map(|x| (x * 400.0).round() as i32)),
                        area,
                    });
                }
            }
            let lights = points.iter().any(|p| decode_glow(p.color()[3]) > 0.02);
            bits.push(Bit {
                group,
                source,
                tris: u32::from(c.triangle_count),
                kind,
                lights,
            });
        }
    }

    let own = |g: usize| groups[g].model == 0 && groups[g].flags & group_flags::BATCH == 0;
    println!(
        "  far record: {} triangles in {} points",
        shard.far.header.triangle_count, shard.far.header.point_count
    );
    // Where the triangles of the coarse steps come from: which step each was made from, and
    // whether that was copies folding into the zone's own shape.
    for tier in 7..12u8 {
        let mut from: BTreeMap<(bool, u8), (u32, u32)> = BTreeMap::new();
        for b in bits
            .iter()
            .filter(|b| own(b.group) && groups[b.group].tier == tier)
        {
            let key = b.source.map_or((false, 99), |g| {
                (groups[g].flags & group_flags::BATCH != 0, groups[g].tier)
            });
            let f = from.entry(key).or_default();
            *f = (f.0 + 1, f.1 + b.tris);
        }
        if from.is_empty() {
            continue;
        }
        let line: String = from
            .iter()
            .map(|((batch, t), (n, tris))| {
                format!(
                    "  {}T{t}: {n} clusters, {tris} tris;",
                    if *batch { "COPIES of " } else { "" }
                )
            })
            .collect();
        println!("  T{tier} is made from{line}");
    }
    println!(
        "  allowed error  from  clusters  tris each  pieces  tris a piece  tiny pieces' tris  tier of the clusters drawn"
    );
    for allowed in [20.0f32, 16.0, 8.0, 4.0, 2.0, 1.0, 0.5, 0.25] {
        // The cut when every part of the zone is this far away: a group is drawn when its
        // coarser form would be wrong by more than is allowed.
        let on = |g: usize| groups[g].error == NEVER || groups[g].error > allowed;
        let drawn = |b: &Bit| own(b.group) && on(b.group) && !b.source.is_some_and(on);
        let list: Vec<usize> = (0..bits.len()).filter(|&i| drawn(&bits[i])).collect();
        let sum: u32 = list.iter().map(|&i| bits[i].tris).sum();
        let mut tiers = [0u32; 12];
        let mut kinds: BTreeMap<&str, (u32, u32)> = BTreeMap::new();
        for &i in &list {
            tiers[usize::from(groups[bits[i].group].tier.min(11))] += 1;
            let k = kinds.entry(&bits[i].kind).or_default();
            *k = (k.0 + 1, k.1 + bits[i].tris);
        }
        // Pieces: triangles that share a corner, whatever material they have.
        let some: Vec<&Tri> = tris
            .iter()
            .filter(|t| on(t.group) && !t.source.is_some_and(on))
            .collect();
        let mut ids: HashMap<[i32; 3], u32> = HashMap::new();
        let mut joined = Joined(Vec::new());
        let corners: Vec<[u32; 3]> = some
            .iter()
            .map(|t| {
                t.at.map(|p| {
                    *ids.entry(p).or_insert_with(|| {
                        joined.0.push(joined.0.len() as u32);
                        joined.0.len() as u32 - 1
                    })
                })
            })
            .collect();
        corners.iter().for_each(|c| {
            joined.join(c[0], c[1]);
            joined.join(c[1], c[2]);
        });
        let mut pieces: HashMap<u32, (u32, f32)> = HashMap::new();
        for (t, c) in some.iter().zip(&corners) {
            let p = pieces.entry(joined.root(c[0])).or_default();
            *p = (p.0 + 1, p.1 + t.area);
        }
        if (2.0..=8.0).contains(&allowed) {
            let mut sizes: Vec<f32> = pieces.values().map(|p| p.1).collect();
            sizes.sort_by(f32::total_cmp);
            let at = |q: usize| sizes.get(sizes.len() * q / 100).copied().unwrap_or(0.0);
            println!(
                "             pieces' area, m2: 10% {:.1}, half {:.1}, 90% {:.1}; all {:.0}",
                at(10),
                at(50),
                at(90),
                sizes.iter().sum::<f32>()
            );
        }
        // Too small to be seen well at that distance: under 3 x 3 pixels, seen flat on.
        let pixel = allowed / 1.7;
        let tiny: u32 = pieces
            .values()
            .filter(|p| p.1 * 0.5 < 9.0 * pixel * pixel)
            .map(|p| p.0)
            .sum();
        if (8.0..=16.0).contains(&allowed) {
            let few: Vec<_> = pieces
                .values()
                .filter(|p| p.1 * 0.5 < 9.0 * pixel * pixel)
                .collect();
            let n = few.len().max(1) as f32;
            println!(
                "             {} tiny pieces, {:.0} triangles and {:.0} m2 each",
                few.len(),
                tiny as f32 / n,
                few.iter().map(|p| p.1).sum::<f32>() / n
            );
        }
        let part: String = tiers
            .iter()
            .enumerate()
            .filter(|(_, n)| **n > 0)
            .map(|(t, n)| format!(" T{t}:{n}"))
            .collect();
        println!(
            "  {allowed:8.2} m {:6.1} km {:8} {:9.0} {:8} {:12.1} {:12.0}%     {part}",
            allowed * lod::K_OVER_LIMIT / 1e3,
            list.len(),
            sum as f32 / list.len().max(1) as f32,
            pieces.len(),
            sum as f32 / pieces.len().max(1) as f32,
            100.0 * tiny as f32 / sum.max(1) as f32
        );
        if (2.0..=8.0).contains(&allowed) {
            let mut kinds: Vec<_> = kinds.into_iter().collect();
            kinds.sort_by_key(|k| std::cmp::Reverse(k.1.0));
            for (k, (n, tris)) in kinds.iter().take(6) {
                println!(
                    "             {n:5} clusters of {:3.0} triangles: {k}",
                    *tris as f32 / *n as f32
                );
            }
            let glow = list.iter().filter(|&&i| bits[i].lights).count();
            println!("             {glow} of them hold something that glows");
            // How little a step takes away, group by group.
            let mut shrink: BTreeMap<u8, (u32, u32)> = BTreeMap::new();
            for (g, row) in groups.iter().enumerate().filter(|(g, _)| own(*g) && on(*g)) {
                let s = shrink.entry(row.tier).or_default();
                let to = bits
                    .iter()
                    .filter(|b| b.source == Some(g))
                    .map(|b| b.tris)
                    .sum::<u32>();
                *s = (s.0 + row.triangle_count, s.1 + to);
            }
            let line: String = shrink
                .iter()
                .rev()
                .take(5)
                .map(|(t, (a, b))| format!("  T{t}: {a} -> {b}"))
                .collect();
            println!("             triangles of a step, and of what replaces it:{line}");
        }
        // Of the steps still drawn: what has no finer form in the file, how high it reaches,
        // and how far off the coarser form is.
        if allowed == 8.0 || allowed == 4.0 {
            let mut by: BTreeMap<u8, (u32, u32, f32, f32, f32, f32)> = BTreeMap::new();
            for (g, row) in groups.iter().enumerate().filter(|(g, _)| own(*g) && on(*g)) {
                let s = by
                    .entry(row.tier)
                    .or_insert((0, 0, f32::MAX, 0.0, f32::MAX, f32::MIN));
                for b in bits.iter().filter(|b| b.group == g) {
                    if b.source.is_none() {
                        s.0 += b.tris
                    } else {
                        s.1 += b.tris
                    }
                }
                if row.error != NEVER {
                    (s.2, s.3) = (s.2.min(row.error), s.3.max(row.error));
                }
                for t in tris.iter().filter(|t| t.group == g) {
                    for v in t.at {
                        (s.4, s.5) = (s.4.min(v[1] as f32 / 400.0), s.5.max(v[1] as f32 / 400.0));
                    }
                }
            }
            for (t, s) in by.iter().rev() {
                println!(
                    "             T{t}: {} triangles with no finer form, {} with; coarser form {:.1} to {:.1} m off; from {:.0} to {:.0} m high",
                    s.0, s.1, s.2, s.3, s.4, s.5
                );
            }
        }
        // Copies that aren't folded into the zone's own shape yet.
        let mut standing: BTreeMap<usize, (u32, u32)> = BTreeMap::new();
        for (&b, list) in copies.iter().filter(|(b, _)| on(**b)) {
            let _ = b;
            for &(m, big) in list {
                let wants = |g: usize| {
                    usize::from(groups[g].model) == m
                        && (groups[g].error == NEVER || groups[g].error * big > allowed)
                };
                let n = bits
                    .iter()
                    .filter(|b| wants(b.group) && !b.source.is_some_and(wants))
                    .count() as u32;
                let s = standing.entry(m).or_default();
                *s = (s.0 + 1, s.1 + n);
            }
        }
        if !standing.is_empty() && allowed >= 1.0 {
            let (n, c) = standing
                .values()
                .fold((0, 0), |a, s| (a.0 + s.0, a.1 + s.1));
            println!(
                "             and {n} copies of {} models still stand: {c} clusters",
                standing.len()
            );
            let mut worst: Vec<_> = standing.iter().collect();
            worst.sort_by_key(|w| std::cmp::Reverse(w.1.1));
            for (m, (n, c)) in worst.iter().take(3) {
                let row = t.models.get(**m).expect("model");
                let most = groups
                    .iter()
                    .filter(|g| usize::from(g.model) == **m && g.error != NEVER)
                    .map(|g| g.error)
                    .fold(0.0, f32::max);
                println!(
                    "               model {m} (kind {}, {:.0} m wide): {n} copies, {c} clusters; its last step is {most:.2} m off",
                    row.kind,
                    2.0 * row.sphere[3]
                );
            }
        }
    }
    Ok(())
}
