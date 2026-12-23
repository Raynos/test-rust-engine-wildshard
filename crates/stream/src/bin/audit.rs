//! Does a cooked zone fit what the streamer needs? `audit [--all | --sides | --world] <file.wshard>...`
//!
//! Prints the pages at each step of detail, the pages one zone costs from far away, and the
//! pages a world would need if every zone were like it. `--all` adds the models, the first
//! groups and a comparison of spheres with tight boxes. `--world` counts what 81 x 81 such
//! zones put in view at full quality.

use format::{NEVER, Page, Shard, Tables, group_flags, lod, page_kind};
use stream::meta::{BAND, MAX_KIDS, MAX_PAGES, MAX_PARENTS};
use stream::pos::{Box3, PITCH, box_dist, len};
use stream::real::{RealZone, half_to_f32};
use stream::view::{PerView, VIEWS, Views, add, worst};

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

/// The colour of the ground along each side of a zone, as a line of JSON: `lit` where the zone's
/// sun lights it, `own` where a zone draws its own light and the file holds what the ground gives
/// off. Each is red, green, blue and its share. The roads beside it take that colour (`tools/world`).
fn sides(path: &str) -> Result<String, String> {
    use format::point::{decode_channel, decode_glow};
    use format::types::cluster_flags;
    use format::{NONE, PAGE_SIZE, Page, page_kind};
    let (words, len) = aligned(path)?;
    let shard = Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..len])
        .map_err(|e| format!("{e:?}"))?;
    let groups: Vec<_> = shard.tables.groups.iter().collect();
    let raw = shard.decode_all_pages().map_err(|e| format!("{e:?}"))?;
    let mut whole = vec![0u32; raw.len() / 4];
    bytemuck::cast_slice_mut::<u32, u8>(&mut whole).copy_from_slice(&raw);
    let mut sums = [[[0f64; 4]; 2]; 4];
    for (page, e) in bytemuck::cast_slice::<u32, u8>(&whole)
        .as_chunks::<PAGE_SIZE>()
        .0
        .iter()
        .zip(shard.tables.pages.iter())
    {
        if e.kind != page_kind::GEOMETRY {
            continue;
        }
        let page = Page::parse(page).map_err(|e| format!("{e:?}"))?;
        // The finest shape of what stands once: the land, not the copies on it.
        for c in page
            .clusters
            .iter()
            .filter(|c| c.source == NONE && groups[c.group as usize].model == 0)
        {
            let grid = 2f32.powi(-i32::from(c.grid_log2));
            let points = &page.points[usize::from(c.first_point)..][..usize::from(c.point_count)];
            for t in
                &page.triangles[usize::from(c.first_triangle)..][..usize::from(c.triangle_count)]
            {
                let corner = [t[0], t[1], t[2]].map(|k| &points[usize::from(k)]);
                // What gives off light has its colour scaled up, and how strong it is beside it.
                let glow = corner
                    .iter()
                    .map(|p| decode_glow(p.color()[3]))
                    .sum::<f32>()
                    / 3.0;
                let at = corner.map(|p| {
                    std::array::from_fn::<f32, 3, _>(|a| c.origin[a] + p.pos()[a] as f32 * grid)
                });
                // The zone's own land, not the road ring it may have already: that takes its colour from
                // here, and reaches a metre in under the land.
                if at.iter().all(|p| p[0].abs().max(p[2].abs()) > 248.9)
                    || at.iter().any(|p| p[0].abs().max(p[2].abs()) > 250.001)
                {
                    continue;
                }
                let (u, v) = (
                    [0, 1, 2].map(|k| at[1][k] - at[0][k]),
                    [0, 1, 2].map(|k| at[2][k] - at[0][k]),
                );
                let n = [
                    u[1] * v[2] - u[2] * v[1],
                    u[2] * v[0] - u[0] * v[2],
                    u[0] * v[1] - u[1] * v[0],
                ];
                let area = n.iter().map(|v| v * v).sum::<f32>().sqrt() / 2.0;
                let up = if area > 0.0 { n[1] / 2.0 / area } else { 0.0 };
                if up < 0.7 {
                    continue;
                }
                for (side, (axis, sign)) in [(2, -1.0), (0, 1.0), (2, 1.0), (0, -1.0)]
                    .into_iter()
                    .enumerate()
                {
                    let away = 250.0 - at.iter().map(|p| p[axis]).sum::<f32>() / 3.0 * sign;
                    let weight = f64::from(area * up * (1.0 - away / 20.0).max(0.0));
                    let (own, scale) = if c.flags & cluster_flags::UNLIT != 0 {
                        (1, glow)
                    } else {
                        (0, 1.0)
                    };
                    let sum = &mut sums[side][own];
                    (0..3).for_each(|k| {
                        sum[k] += weight
                            * f64::from(
                                scale
                                    * corner
                                        .iter()
                                        .map(|p| decode_channel(p.color()[k]))
                                        .sum::<f32>()
                                    / 3.0,
                            )
                    });
                    sum[3] += weight;
                }
            }
        }
    }
    let named: Vec<String> = ["north", "east", "south", "west"]
        .iter()
        .zip(sums)
        .map(|(name, sums)| {
            let all = sums[0][3] + sums[1][3];
            let [lit, own] = sums.map(|s| {
                [
                    s[0] / s[3].max(1e-9),
                    s[1] / s[3].max(1e-9),
                    s[2] / s[3].max(1e-9),
                    s[3] / all.max(1e-9),
                ]
            });
            // Less than this is a stone or two, not the side of a land.
            if all > 100.0 {
                format!("\"{name}\":{{\"lit\":{lit:.4?},\"own\":{own:.4?}}}")
            } else {
                format!("\"{name}\":null")
            }
        })
        .collect();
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
        h.page_count,
        h.pinned_pages,
        h.group_count,
        h.pinned_groups,
        h.edge_count,
        h.model_count,
        h.instance_count,
        h.tile_count
    );
    let far = h.root_len
        + (h.far_groups * 64)
        + (h.far_pages * 48)
        + (h.far_edges * 4)
        + (h.far_segments * 48);
    let all = h.root_len
        + (h.group_count * 64)
        + (h.page_count * 48)
        + (h.edge_count * 4)
        + (h.segment_count * 48);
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
    println!(
        "  most finer groups {most_kids}, most coarser {most_parents}, most pages {most_pages}; {spanning} groups span pages"
    );
    println!(
        "  over my limits: {} finer, {} coarser, {} pages, {} error ratio (worst {worst_ratio:.3}), {} not nested",
        over[0], over[1], over[2], over[3], over[4]
    );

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
    if std::env::args().any(|a| a == "--world") {
        in_view(&shard, t, bytes)?;
    }
    if !everything {
        return Ok(());
    }

    let zone = &t.models[0];
    println!("  zone: {} roots, top {}", zone.root_count, zone.top);
    for (i, g) in groups
        .iter()
        .enumerate()
        .filter(|(i, g)| *i < 12 || g.error == NEVER)
    {
        println!(
            "    group {i}: model {}, T{}, error {:.2}, {} pages, {} coarser, {} finer, flags {:#x}, radius {:.0}",
            g.model,
            g.tier,
            g.error,
            g.page_count,
            g.parent_count,
            g.child_count,
            g.flags,
            g.sphere[3]
        );
    }
    let batches = groups
        .iter()
        .filter(|g| g.flags & group_flags::BATCH != 0)
        .count();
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
        println!(
            "    model {i}: kind {}, top {}, roots {:?}, {} triangles",
            m.kind,
            m.top as i32,
            t.roots(m),
            m.triangle_count
        );
    }
    let near: u32 = t
        .pages
        .iter()
        .map(|p| u32::from(p.near_page != format::NONE))
        .sum();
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
    for page in bytemuck::cast_slice::<u32, u8>(&words)
        .as_chunks::<{ format::PAGE_SIZE }>()
        .0
        .iter()
    {
        let Ok(p) = Page::parse(page) else { continue };
        for c in p.clusters {
            let b = std::array::from_fn(|k| {
                if k < 3 {
                    c.center[k] - c.radius
                } else {
                    c.center[k - 3] + c.radius
                }
            });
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
            let reach = if g.error == NEVER {
                f32::MAX
            } else {
                g.error * lod::K_OVER_LIMIT
            };
            round += if lod::distance(g.sphere, at) < reach {
                u32::from(g.page_count)
            } else {
                0
            };
            square += if boxes[i][0] <= boxes[i][3] && box_dist(at, &boxes[i]) < reach {
                u32::from(g.page_count)
            } else {
                0
            };
        }
        println!("    {name:18} {round:5} / {square:5}");
    }
}

/// Pages of the zone's own shape wanted from `at`, with no margin for loading ahead.
fn wanted(t: &Tables<'_>, at: [f32; 3]) -> u32 {
    let near = |g: &format::Group| {
        g.error == NEVER || lod::distance(g.sphere, at) < g.error * lod::K_OVER_LIMIT
    };
    t.groups
        .iter()
        .filter(|g| g.model == 0 && near(g))
        .map(|g| u32::from(g.page_count))
        .sum()
}

fn far_cost(t: &Tables<'_>) {
    println!("  step   error up to    pages  triangles   (the zone's own shape)");
    for tier in (0..12u8).rev() {
        let of = t.groups.iter().filter(|g| g.model == 0 && g.tier == tier);
        let (pages, tris) = of.fold((0, 0), |a, g| {
            (a.0 + u32::from(g.page_count), a.1 + g.triangle_count)
        });
        println!(
            "   T{tier:<3} {:8.3} m    {pages:6}  {tris:9}",
            lod::tier_error(tier + 1)
        );
    }
    print!("  pages for the whole zone, by distance in km:");
    for km in [1.0, 2.0, 4.0, 8.0, 12.0, 15.0] {
        print!("  {km} km: {}", wanted(t, [km * 1000.0, 100.0, 0.0]));
    }
    println!();
    for (name, high) in [
        ("on the ground", 25.0),
        ("1 km up", 1000.0),
        ("8 km up", 8000.0),
    ] {
        let cells = (-40..=40).flat_map(|z| (-40..=40).map(move |x| (x, z)));
        let sum: u32 = cells
            .map(|(x, z)| wanted(t, [x as f32 * PITCH, high, z as f32 * PITCH]))
            .sum();
        println!(
            "  81 x 81 zones like this, {name}: {sum} pages, {:.0}% of the 41,779 there are",
            f64::from(sum) / 417.79
        );
    }
}

/// One group or placement: clusters and triangles.
#[derive(Clone, Copy, Default)]
struct Drawn {
    clusters: f32,
    tris: f32,
}

/// A placement: its model, place, scale, and the distance at which it is thinned out.
type Placed = (usize, [f32; 3], f32, f32);

/// Pages, clusters and triangles for 81 x 81 zones like this one, at full quality, before
/// anything is hidden behind a hill or faces away.
fn in_view(shard: &Shard<'_>, t: &Tables<'_>, bytes: &[u8]) -> Result<(), String> {
    let zone = RealZone::read(bytes)?;
    let groups: Vec<_> = t.groups.iter().collect();
    // What each group draws, and what it hides in the coarser ones.
    let (mut own, mut less) = (
        vec![Drawn::default(); groups.len()],
        vec![Drawn::default(); groups.len()],
    );
    let mut batches: Vec<Vec<Placed>> = vec![Vec::new(); groups.len()];
    let raw = shard.decode_all_pages().map_err(|e| format!("{e:?}"))?;
    let mut words = vec![0u32; raw.len() / 4];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&raw);
    for (page, e) in bytemuck::cast_slice::<u32, u8>(&words)
        .as_chunks::<{ format::PAGE_SIZE }>()
        .0
        .iter()
        .zip(t.pages.iter())
    {
        if e.kind == page_kind::GEOMETRY {
            for c in Page::parse(page).map_err(|e| format!("{e:?}"))?.clusters {
                let count = |d: &mut Drawn| {
                    d.clusters += 1.0;
                    d.tris += f32::from(c.triangle_count);
                };
                count(&mut own[c.group as usize]);
                if c.source != format::NONE {
                    count(&mut less[c.source as usize]);
                }
            }
        } else if e.kind == page_kind::INSTANCES {
            let (runs, placed) = Page::parse_instances(page).map_err(|e| format!("{e:?}"))?;
            for r in runs {
                for i in &placed[usize::from(r.first)..usize::from(r.first) + usize::from(r.count)]
                {
                    let big = i
                        .scale
                        .map(|s| half_to_f32(s).abs())
                        .into_iter()
                        .fold(0.0, f32::max);
                    let thin = r.thin_from
                        + (r.gone_at - r.thin_from) * (1.0 - f32::from(i.rank) / 65_535.0);
                    batches[e.first_group as usize].push((
                        usize::from(r.model),
                        i.pos,
                        big,
                        if r.gone_at > 0.0 { thin } else { f32::MAX },
                    ));
                }
            }
        }
    }
    // The streamer's own boxes and errors, which reach further than the file's for some.
    let mut known = vec![None; groups.len()];
    known[zone.info.top.group as usize] = Some((zone.info.top.bounds(), zone.info.top.error));
    for g in 0..groups.len() as u32 {
        for k in zone.kids(g) {
            known[k.group as usize] = Some((k.bounds(), k.error));
        }
    }
    let mut by_model = vec![Vec::new(); t.models.len()];
    for (i, g) in groups.iter().enumerate().filter(|(_, g)| g.model > 0) {
        by_model[usize::from(g.model)].push(i);
    }
    let views = Views::new(3024.0 / 1964.0, 60f32.to_radians());
    println!(
        "  81 x 81 zones like this at full quality, for the worst of {VIEWS} directions, before hiding anything:"
    );
    for (name, high) in [
        ("25 m up", 25.0f32),
        ("1 km up", 1000.0),
        ("2 km up", 2000.0),
        ("8 km up", 8000.0),
    ] {
        let (mut pages, mut shared, mut copies) = (0u32, vec![false; groups.len()], 0u32);
        let mut sums: [PerView; 4] = [[0.0; VIEWS]; 4];
        for cell in 0..81 * 81 {
            let at = [
                -(cell % 81 - 40) as f32 * PITCH,
                high,
                -(cell / 81 - 40) as f32 * PITCH,
            ];
            let ball = |b: &Box3| -> ([f32; 3], f32) {
                (
                    std::array::from_fn(|k| (b[k] + b[k + 3]) * 0.5 - at[k]),
                    0.5 * len(std::array::from_fn(|k| b[k + 3] - b[k])),
                )
            };
            for (i, g) in groups.iter().enumerate() {
                let Some((bx, _)) =
                    known[i].filter(|(bx, error)| box_dist(at, bx) < error * lod::K_OVER_LIMIT)
                else {
                    continue;
                };
                pages += u32::from(g.page_count);
                shared[i] = true;
                for &(m, pos, big, gone) in &batches[i] {
                    let c: [f32; 3] = std::array::from_fn(|k| pos[k] - at[k]);
                    let radius = t.models[m].sphere[3] * big;
                    let near = (len(c) - radius).max(0.0);
                    if len(c) > gone {
                        continue;
                    }
                    let mut sum = Drawn::default();
                    for &k in by_model[m].iter().filter(|&&k| {
                        groups[k].error == NEVER || near < groups[k].error * big * lod::K_OVER_LIMIT
                    }) {
                        sum.clusters += own[k].clusters - less[k].clusters;
                        sum.tris += own[k].tris - less[k].tris;
                    }
                    copies += 1;
                    add(&mut sums[2], &views.of(c, radius, sum.clusters));
                    add(&mut sums[3], &views.of(c, radius, sum.tris));
                }
                if g.model > 0 || g.flags & group_flags::BATCH != 0 {
                    continue;
                }
                let (c, r) = ball(&bx);
                add(&mut sums[0], &views.of(c, r, own[i].clusters));
                add(&mut sums[1], &views.of(c, r, own[i].tris));
                if let Some((up, _)) = t.parents(g).first().and_then(|&p| known[p as usize]) {
                    let (c, r) = ball(&up);
                    add(&mut sums[0], &views.of(c, r, -less[i].clusters));
                    add(&mut sums[1], &views.of(c, r, -less[i].tris));
                }
            }
        }
        let once: u32 = groups
            .iter()
            .zip(&shared)
            .filter(|(_, s)| **s)
            .map(|(g, _)| u32::from(g.page_count))
            .sum();
        let [land, land_tris, trees, tree_tris] = sums.map(|s| worst(&s));
        println!(
            "    {name}: {pages} pages if all differ ({:.0}% of 41,779), {once} if they share a file",
            f64::from(pages) / 417.79
        );
        println!(
            "      clusters: {:.0}k of land, {:.0}k of {copies} copies: {:.0}% of 131,072",
            land / 1e3,
            trees / 1e3,
            (land + trees) / 1310.72
        );
        println!(
            "      triangles: {:.1} M of land, {:.1} M of copies: {:.0}% of 12.6 M",
            land_tris / 1e6,
            tree_tris / 1e6,
            (land_tris + tree_tris) / 125_829.12
        );
    }
    Ok(())
}
