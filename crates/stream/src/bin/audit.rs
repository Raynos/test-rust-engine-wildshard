//! Does a cooked zone fit what the streamer needs? `audit [--all | --sides] <file.wshard>...`
//!
//! Prints the pages at each step of detail, the pages one zone costs from far away, and the
//! pages a world would need if every zone were like it. `--all` adds the models, the first
//! groups and a comparison of spheres with tight boxes.

use format::{NEVER, Page, Shard, Tables, group_flags, lod};
use stream::meta::{BAND, MAX_KIDS, MAX_PAGES, MAX_PARENTS};
use stream::pos::{Box3, PITCH, box_dist};
use stream::real::RealZone;

const EMPTY: Box3 = [f32::MAX, f32::MAX, f32::MAX, f32::MIN, f32::MIN, f32::MIN];

fn join(a: &mut Box3, b: &Box3) {
    for k in 0..3 {
        a[k] = a[k].min(b[k]);
        a[k + 3] = a[k + 3].max(b[k + 3]);
    }
}

fn main() {
    let has = |flag: &str| std::env::args().any(|a| a == flag);
    let all = has("--all");
    for path in std::env::args().skip(1).filter(|a| !a.starts_with("--")) {
        if has("--sides") {
            match sides(&path) {
                Ok(line) => println!("{line}"),
                Err(e) => {
                    eprintln!("{path}: {e}");
                    std::process::exit(1);
                }
            }
            continue;
        }
        println!("== {path}");
        if let Err(e) = audit(&path, all) {
            println!("  can't be read: {e}");
        }
    }
}

/// The file, and its length: the records inside must start on a 4-byte boundary.
fn aligned(path: &str) -> Result<(Vec<u32>, usize), String> {
    let file = std::fs::read(path).map_err(|e| e.to_string())?;
    let mut words = vec![0u32; file.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(&file);
    Ok((words, file.len()))
}

/// The colour of the ground along each side of a zone, from its far shape, as a line of JSON.
/// The roads beside it take that colour (`tools/world`).
fn sides(path: &str) -> Result<String, String> {
    let (words, len) = aligned(path)?;
    let shard = Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..len]).map_err(|e| format!("{e:?}"))?;
    let far = shard.far;
    let named = [("north", 2, -1.0), ("east", 0, 1.0), ("south", 2, 1.0), ("west", 0, -1.0)].map(|(name, axis, sign)| {
        let (mut sum, mut all) = ([0f32; 3], 0f32);
        // What glows has its colour scaled up, and isn't bare ground anyway.
        for p in far.points().iter().filter(|p| format::point::decode_glow(p.color()[3]) < 0.02) {
            // Level ground counts most, and so does what is nearest to the side.
            let up = format::point::decode_normal(p.normal())[1].max(0.0);
            let away = (250.0 - far.position(p)[axis] * sign).abs();
            let weight = up * up * (1.0 - away / 120.0).max(0.0);
            (0..3).for_each(|k| sum[k] += weight * format::point::decode_channel(p.color()[k]));
            all += weight;
        }
        if all > 0.0 { format!("\"{name}\":{:.4?}", sum.map(|v| v / all)) } else { format!("\"{name}\":null") }
    });
    Ok(format!("{{{}}}", named.join(",")))
}

fn audit(path: &str, everything: bool) -> Result<(), String> {
    let (words, len) = aligned(path)?;
    let bytes = &bytemuck::cast_slice::<u32, u8>(&words)[..len];
    let shard = Shard::parse(bytes).map_err(|e| format!("{e:?}"))?;
    let t = &shard.tables;
    let h = shard.root.header;
    let groups: Vec<_> = t.groups.iter().collect();
    println!(
        "  {} pages ({} pinned), {} groups ({} pinned), {} edges, {} models, {} placements, {} tiles",
        h.page_count, h.pinned_pages, h.group_count, h.pinned_groups, h.edge_count, h.model_count, h.instance_count, h.tile_count
    );
    let far = h.root_len + (h.far_groups * 64) + (h.far_pages * 48) + (h.far_edges * 4) + (h.far_segments * 48);
    let all = h.root_len + (h.group_count * 64) + (h.page_count * 48) + (h.edge_count * 4) + (h.segment_count * 48);
    println!("  tables: {far} bytes for a far cell, {all} for a near one");

    let mut over = [0u32; 5];
    let (mut most_kids, mut most_parents, mut most_pages) = (0, 0, 0);
    let mut worst_ratio = 0f32;
    let mut spanning = 0;
    for g in &groups {
        let (p, k) = (t.parents(g), t.children(g));
        most_kids = most_kids.max(k.len());
        most_parents = most_parents.max(p.len());
        most_pages = most_pages.max(usize::from(g.page_count));
        spanning += u32::from(g.page_count > 1);
        over[0] += u32::from(k.len() > MAX_KIDS);
        over[1] += u32::from(p.len() > MAX_PARENTS);
        over[2] += u32::from(usize::from(g.page_count) > MAX_PAGES);
        for &c in k {
            let c = groups[c as usize];
            if g.error != NEVER {
                worst_ratio = worst_ratio.max(c.error / g.error);
                over[3] += u32::from(c.error > BAND * g.error);
            }
            over[4] += u32::from(!format::read::encloses(g.sphere, c.sphere));
        }
    }
    println!("  most finer groups {most_kids}, most coarser {most_parents}, most pages {most_pages}; {spanning} groups span pages");
    println!("  over my limits: {} finer, {} coarser, {} pages, {} error ratio (worst {worst_ratio:.3}), {} not nested", over[0], over[1], over[2], over[3], over[4]);

    match RealZone::read(bytes) {
        Err(e) => println!("  THE STREAMER REFUSES IT: {e}"),
        Ok(z) => {
            let lists: Vec<usize> = (0..h.group_count).map(|g| z.tex(g).len()).collect();
            println!(
                "  textures: {} tiles, listed {} times in {} groups, at most {} in one; {} blocks found no room",
                z.tiles,
                lists.iter().sum::<usize>(),
                lists.iter().filter(|&&n| n > 0).count(),
                lists.iter().max().unwrap_or(&0),
                z.unlisted
            );
        }
    }
    far_cost(t);
    if !everything {
        return Ok(());
    }

    let zone = &t.models[0];
    println!("  zone: {} roots, top {}", zone.root_count, zone.top);
    for (i, g) in groups.iter().enumerate().filter(|(i, g)| *i < 12 || g.error == NEVER) {
        println!(
            "    group {i}: model {}, T{}, error {:.2}, {} pages, {} coarser, {} finer, flags {:#x}, radius {:.0}",
            g.model, g.tier, g.error, g.page_count, g.parent_count, g.child_count, g.flags, g.sphere[3]
        );
    }
    let batches = groups.iter().filter(|g| g.flags & group_flags::BATCH != 0).count();
    let shared: u32 = t.pages.iter().map(|p| u32::from(p.group_count > 1)).sum();
    println!("  {batches} batches; {shared} pages hold several groups");
    let mut by_model = vec![(0u32, 0u32); t.models.len()];
    for g in &groups {
        let m = &mut by_model[usize::from(g.model)];
        m.0 += 1;
        m.1 += u32::from(g.page_count);
    }
    println!("  groups and pages by model: {by_model:?}");
    for (i, m) in t.models.iter().enumerate() {
        println!("    model {i}: kind {}, top {}, roots {:?}, {} triangles", m.kind, m.top as i32, t.roots(m), m.triangle_count);
    }
    let near: u32 = t.pages.iter().map(|p| u32::from(p.near_page != format::NONE)).sum();
    println!("  {near} geometry pages have a near page");

    let boxes = tight(&shard, t, groups.len())?;
    compare(t, &boxes);
    Ok(())
}

/// A box round each group and everything finer below it, from the clusters themselves.
fn tight(shard: &Shard<'_>, t: &Tables<'_>, n: usize) -> Result<Vec<Box3>, String> {
    let raw = shard.decode_all_pages().map_err(|e| format!("{e:?}"))?;
    let mut words = vec![0u32; raw.len() / 4];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&raw);
    let mut boxes = vec![EMPTY; n];
    for page in bytemuck::cast_slice::<u32, u8>(&words).as_chunks::<{ format::PAGE_SIZE }>().0.iter() {
        let Ok(p) = Page::parse(page) else { continue };
        for c in p.clusters {
            let b = std::array::from_fn(|k| if k < 3 { c.center[k] - c.radius } else { c.center[k - 3] + c.radius });
            join(&mut boxes[c.group as usize], &b);
        }
    }
    // Finer groups have higher numbers.
    for i in (0..n).rev() {
        let g = t.groups.get(i as u32).ok_or("group number")?;
        for &k in t.children(g) {
            let b = boxes[k as usize];
            join(&mut boxes[i], &b);
        }
    }
    Ok(boxes)
}

/// Pages wanted around one zone, with the format's spheres and with tight boxes.
fn compare(t: &Tables<'_>, boxes: &[Box3]) {
    println!("  zone's own pages wanted, by camera (spheres / boxes round the same groups):");
    for (name, at) in [
        ("middle, 20 m up", [0.0, 20.0, 0.0]),
        ("edge, 20 m up", [281.0, 20.0, 0.0]),
        ("one zone away", [562.0, 20.0, 0.0]),
        ("three zones away", [1687.0, 100.0, 0.0]),
        ("ten zones away", [5625.0, 300.0, 0.0]),
        ("1 km above", [0.0, 1000.0, 0.0]),
        ("8 km above", [0.0, 8000.0, 0.0]),
    ] {
        let (mut round, mut square) = (0u32, 0u32);
        for (i, g) in t.groups.iter().enumerate().filter(|(_, g)| g.model == 0) {
            let reach = if g.error == NEVER { f32::MAX } else { g.error * lod::K_OVER_LIMIT };
            round += if lod::distance(g.sphere, at) < reach { u32::from(g.page_count) } else { 0 };
            square += if boxes[i][0] <= boxes[i][3] && box_dist(at, &boxes[i]) < reach { u32::from(g.page_count) } else { 0 };
        }
        println!("    {name:18} {round:5} / {square:5}");
    }
}

/// Pages of the zone's own shape wanted from `at`, with no margin for loading ahead.
fn wanted(t: &Tables<'_>, at: [f32; 3]) -> u32 {
    let near = |g: &format::Group| g.error == NEVER || lod::distance(g.sphere, at) < g.error * lod::K_OVER_LIMIT;
    t.groups.iter().filter(|g| g.model == 0 && near(g)).map(|g| u32::from(g.page_count)).sum()
}

fn far_cost(t: &Tables<'_>) {
    println!("  step   error up to    pages  triangles   (the zone's own shape)");
    for tier in (0..12u8).rev() {
        let of = t.groups.iter().filter(|g| g.model == 0 && g.tier == tier);
        let (pages, tris) = of.fold((0, 0), |a, g| (a.0 + u32::from(g.page_count), a.1 + g.triangle_count));
        println!("   T{tier:<3} {:8.3} m    {pages:6}  {tris:9}", lod::tier_error(tier + 1));
    }
    print!("  pages for the whole zone, by distance in km:");
    for km in [1.0, 2.0, 4.0, 8.0, 12.0, 15.0] {
        print!("  {km} km: {}", wanted(t, [km * 1000.0, 100.0, 0.0]));
    }
    println!();
    for (name, high) in [("on the ground", 25.0), ("1 km up", 1000.0), ("8 km up", 8000.0)] {
        let cells = (-40..=40).flat_map(|z| (-40..=40).map(move |x| (x, z)));
        let sum: u32 = cells.map(|(x, z)| wanted(t, [x as f32 * PITCH, high, z as f32 * PITCH])).sum();
        println!("  81 x 81 zones like this, {name}: {sum} pages, {:.0}% of the 41,779 there are", f64::from(sum) / 417.79);
    }
}
