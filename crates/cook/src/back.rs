//! Zone files and pages of 16 KiB: writes what `format::zone::today` needs, makes a shard from a zone file again, and
//! compares such a shard with the one that the zone file came from.

use crate::half;
use crate::pages::segments;
use crate::renew::{Old, Source, aligned};
use format::point::{decode_channel, decode_glow, decode_normal};
use format::zone::today::{HAS_NEAR, Of, PAGE_WORDS, Row, Today, write_part};
use format::types::{cluster_flags, codec_id, page_kind};
use format::write::{PackedSegment, ShardParts};
use format::{BAKED, NONE, PAGE_SIZE, Shard};
use glam::Vec3;
use rayon::prelude::*;
use std::fmt::Write;

fn text(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn reader(file: &[u8]) -> impl FnMut(u64, &mut [u8]) -> Result<(), String> + '_ {
    |at, out| {
        let from = file.get(at as usize..).and_then(|b| b.get(..out.len()));
        out.copy_from_slice(from.ok_or("the file ends too early")?);
        Ok(())
    }
}

/// The part `PAGE` for the pages that a shard has. Its counts of points and triangles are the shard's own.
pub(crate) fn part(src: &Source<'_>) -> (u32, Vec<u8>) {
    let mut before = NONE;
    let rows: Vec<Row> = src
        .s
        .tables
        .pages
        .iter()
        .filter(|e| e.kind != page_kind::NEAR)
        .map(|e| Row {
            groups: if e.first_group == before { 0 } else { e.group_count },
            clusters: e.cluster_count,
            points: e.point_count,
            triangles: e.triangle_count,
            space: { before = e.first_group; e.space },
            flags: if e.near_page != NONE { HAS_NEAR } else { 0 },
        })
        .collect();
    let balls: Vec<[f32; 4]> = src.groups.iter().map(|g| g.sphere).collect();
    (rows.len() as u32, write_part(&rows, &balls, &tints(src)))
}

/// For each material the baked colour as a multiple of the author's, on the mean, and its glow.
fn tints(src: &Source<'_>) -> Vec<[u16; 4]> {
    let mut sums = vec![[[0f64; 4]; 2]; src.s.materials.len()];
    for o in src.by_group.iter().flatten().filter(|o| o.c.material != BAKED) {
        let [up, down] = &mut sums[o.c.material as usize];
        for i in 0..o.own().len() {
            let p = o.c.first_point as usize + i;
            let (color, author) = (o.points[p].color(), o.near(p));
            for k in 0..3 {
                up[k] += decode_channel(color[k]) as f64;
                down[k] += author[k].max(0.0) as f64;
            }
            up[3] += decode_glow(color[3]) as f64;
            down[3] += 1.0;
        }
    }
    let share = |a: f64, b: f64| if b > 0.0 { half::encode((a / b) as f32) } else { half::encode(1.0) };
    sums.iter().map(|[a, b]| std::array::from_fn(|k| share(a[k], b[k]))).collect()
}

/// Puts the right counts into the rows of a zone file's part `PAGE`: those of the pages that a reader makes.
/// Returns the rows of pages that would be too full.
pub(crate) fn count(file: &[u8], part: &mut (u32, Vec<u8>)) -> Result<Vec<usize>, String> {
    let (_, today) = Today::open(&mut reader(file), file.len() as u64).map_err(text)?;
    let table = today.pages();
    let pages: Vec<u32> = (0..table.len() as u32).filter(|&p| table.get(p).is_some_and(|e| e.kind != page_kind::NEAR)).collect();
    let counts: Vec<Vec<Option<[u16; 3]>>> = pages
        .par_chunks(256)
        .map(|list| {
            let (_, mut today) = Today::open(&mut reader(file), file.len() as u64).map_err(text)?;
            list.iter().map(|&p| today.count(p, &mut reader(file)).map_err(|e| format!("page {p}: {e}"))).collect()
        })
        .collect::<Result<_, String>>()?;
    let rows = part.0 as usize * size_of::<Row>();
    let rows: &mut [Row] = bytemuck::cast_slice_mut(&mut part.1[..rows]);
    let mut full = Vec::new();
    for (i, (r, counts)) in rows.iter_mut().zip(counts.into_iter().flatten()).enumerate() {
        match counts {
            Some([clusters, points, triangles]) => *r = Row { clusters, points, triangles, ..*r },
            None => full.push(i),
        }
    }
    Ok(full)
}

/// Spreads each of the pages `full` over two: its groups, or the clusters of the one group on it.
pub(crate) fn split(part: &mut (u32, Vec<u8>), full: &[usize], groups: &[format::Group]) -> Result<(), String> {
    let end = part.0 as usize * size_of::<Row>();
    let rows: Vec<Row> = bytemuck::cast_slice(&part.1[..end]).to_vec();
    let mut out: Vec<Row> = Vec::with_capacity(rows.len() + full.len());
    let mut next = 0;
    for (i, r) in rows.into_iter().enumerate() {
        let here = &groups[next..next + r.groups as usize];
        next += r.groups as usize;
        if full.binary_search(&i).is_err() {
            out.push(r);
            continue;
        }
        let half = r.clusters.div_ceil(2);
        let [a, b] = if r.groups > 1 {
            let (mut n, mut clusters) = (1, here[0].cluster_count);
            while n + 1 < r.groups && clusters < half {
                clusters += here[n as usize].cluster_count;
                n += 1;
            }
            [Row { groups: n, clusters, ..r }, Row { groups: r.groups - n, clusters: r.clusters - clusters, ..r }]
        } else {
            [Row { clusters: half, ..r }, Row { groups: 0, clusters: r.clusters - half, ..r }]
        };
        if b.clusters == 0 {
            return Err(format!("a cluster of group {} doesn't fit on a page", next.saturating_sub(1)));
        }
        out.extend([a, b]);
    }
    let rest = part.1.split_off(end);
    *part = (out.len() as u32, [bytemuck::cast_slice(&out), &rest].concat());
    Ok(())
}
/// The first page of a group and how many it has, as a reader numbers them. No group may have more than the
/// streamer takes at once.
pub(crate) fn pages_of(file: &[u8], group: u32) -> Result<[u32; 2], String> {
    let (front, _) = Today::open(&mut reader(file), file.len() as u64).map_err(text)?;
    let shard = Shard::parse_front(bytemuck::cast_slice(&front)).map_err(text)?;
    if let Some((g, r)) = shard.tables.groups.iter().enumerate().find(|(_, g)| g.page_count as usize > stream::meta::MAX_PAGES) {
        return Err(format!("group {g} needs {} pages, and {} are the most", r.page_count, stream::meta::MAX_PAGES));
    }
    let g = shard.tables.groups.get(group).ok_or("no top group")?;
    Ok([g.first_page, g.page_count as u32])
}
/// How many pages the shapes of parts of models take.
pub(crate) fn model_pages(part: &(u32, Vec<u8>), groups: &[format::Group]) -> u32 {
    let rows: &[Row] = bytemuck::cast_slice(&part.1[..part.0 as usize * size_of::<Row>()]);
    let (mut next, mut pages) = (0, 0);
    for r in rows {
        let first = if r.groups == 0 { next - 1 } else { next };
        next = first + r.groups.max(1) as usize;
        let shape = |g: &&format::Group| g.model > 0 && g.flags & format::group_flags::BATCH == 0;
        pages += groups[first..next].iter().filter(shape).count() as u32;
    }
    pages
}

/// The shard that a zone file stands for, with pages as `format::zone::today` makes them.
pub fn back(file: &[u8]) -> Result<Vec<u8>, String> {
    let open = || Today::open(&mut reader(file), file.len() as u64).map_err(text);
    let (front, today) = open()?;
    let shard = Shard::parse_front(bytemuck::cast_slice(&front)).map_err(text)?;
    let table: Vec<_> = shard.tables.pages.iter().copied().collect();
    let all: Vec<u32> = (0..table.len() as u32).collect();
    let mut bytes = vec![0u8; table.len() * PAGE_SIZE];
    let each = |(list, out): (&[u32], &mut [u8])| {
        let (_, mut today) = open()?;
        for (&p, to) in list.iter().zip(out.chunks_mut(PAGE_SIZE)) {
            let mut page = Box::new([0; PAGE_WORDS]);
            today.page(p, &mut reader(file), &mut page).map_err(|e| format!("page {p}: {e}"))?;
            to.copy_from_slice(bytemuck::cast_slice(&page[..]));
        }
        Ok::<_, String>(())
    };
    all.par_chunks(256).zip(bytes.par_chunks_mut(256 * PAGE_SIZE)).try_for_each(each)?;
    let mut parts = ShardParts::of_tables(&shard).map_err(text)?;
    parts.segments = segments(&table, &bytes);
    let tiles: Vec<u32> = (0..today.head.tiles).collect();
    let tile = |list: &[u32]| {
        let (_, mut today) = open()?;
        let mut raw = vec![0; list.len() * PAGE_SIZE];
        for (&t, to) in list.iter().zip(raw.chunks_mut(PAGE_SIZE)) {
            today.tile(t, &mut reader(file), to).map_err(text)?;
        }
        let stored = zstd::bulk::compress(&raw, 17).map_err(text)?;
        Ok::<_, String>(PackedSegment { stored, codec: codec_id::ZSTD, page_count: list.len() as u16, tier: 0 })
    };
    parts.tile_segments = tiles.par_chunks(4).map(tile).collect::<Result<_, _>>()?;
    for p in today.pieces().filter(|p| matches!(p.of, Of::Solid(_))) {
        parts.solid_pages.extend_from_slice(&file[p.entry.offset as usize..][..p.entry.len as usize]);
    }
    parts.write().map_err(text)
}

/// How far the looks of two shards are apart, at both ends of every change.
#[derive(Clone, Copy, Debug, Default)]
struct Apart {
    points: usize,
    triangles: usize,
    /// Sums, then largest: normal in degrees, light in 255ths, colour in 255ths, texture place in its step.
    worst: [f32; 7],
    sum: [f64; 7],
    count: [usize; 7],
    /// The group with the worst of each.
    group: [usize; 7],
    /// What the zone's shaders read. Of an end nobody ever reads it.
    read: [Read; 8],
}

/// How well one of the author's values has come through: his four colours, then the four extra ones.
#[derive(Clone, Copy, Debug, Default)]
struct Read {
    count: usize,
    /// Those off by more than `OFF` of themselves and `FLOOR`.
    off: usize,
    /// The one that is off the most, in units of that: by how much, what it was, what it is.
    worst: [f32; 3],
    largest: f32,
}
/// What nobody would miss: 2% of a value, and a floor for those near zero.
const OFF: f32 = 0.02;
const FLOOR: f32 = 0.002;
fn off(was: f32, is: f32) -> f32 {
    (was - is).abs() / (was.abs() * OFF + FLOOR)
}
impl Read {
    fn add(&mut self, was: f32, is: f32) {
        let by = off(was, is);
        self.count += 1;
        self.off += (by > 1.0) as usize;
        self.largest = self.largest.max(was.abs());
        if by > self.worst[0] {
            self.worst = [by, was, is];
        }
    }
    fn join(&mut self, o: &Self) {
        self.count += o.count;
        self.off += o.off;
        self.largest = self.largest.max(o.largest);
        if o.worst[0] > self.worst[0] {
            self.worst = o.worst;
        }
    }
}

/// Checks that everything beside the shapes is the same to the last bit: spaces, openings, lamps, materials, shaders,
/// textures, movers, rides, fields and the ground's picture. Nothing here may be rounded. The solid shapes are held
/// against each other by `renew::same_from`, since their pages may be packed anew.
fn same_things(s: &Shard<'_>, t: &Shard<'_>) -> Result<String, String> {
    fn b<T: bytemuck::NoUninit>(all: &[T]) -> &[u8] {
        bytemuck::cast_slice(all)
    }
    // Taken apart, so that a new table can't be forgotten here.
    let each = |s: &Shard<'_>| {
        let format::read::Things {
            spaces, grades, openings, materials, shader_groups, shader_functions, wgsl, textures, texture_mips, placed, tile_boxes, ground,
            movers, clip_keys, lights, live, spawns, rides, routes, route_points, fields, solid,
        } = s.things;
        let ground = ground.map(bytemuck::bytes_of).unwrap_or_default();
        let list: [(&str, Vec<u8>); 22] = [
            ("spaces", b(spaces).to_vec()),
            ("grades", b(grades).to_vec()),
            ("openings", b(openings).to_vec()),
            ("materials", b(materials).to_vec()),
            ("shader groups", b(shader_groups).to_vec()),
            ("shader functions", b(shader_functions).to_vec()),
            ("shaders", wgsl.as_bytes().to_vec()),
            ("textures", b(textures).to_vec()),
            ("texture steps", b(texture_mips).to_vec()),
            ("pictures read by place", b(placed).to_vec()),
            ("places of tiles", b(tile_boxes).to_vec()),
            ("picture of the ground", ground.to_vec()),
            ("movers", b(movers).to_vec()),
            ("clips", b(clip_keys).to_vec()),
            ("lamps", b(lights).to_vec()),
            ("live values", b(live).to_vec()),
            ("spawns", b(spawns).to_vec()),
            ("rides", b(rides).to_vec()),
            ("routes", b(routes).to_vec()),
            ("route points", b(route_points).to_vec()),
            ("fields", fields.to_vec()),
            ("far record", bytemuck::bytes_of(s.far).to_vec()),
        ];
        (list, solid.is_empty())
    };
    // The head too, but for what follows from the number of pages and from how they are packed.
    let (p, q) = (s.root.header, t.root.header);
    let like = format::Header {
        root_len: p.root_len,
        file_len: p.file_len,
        page_count: p.page_count,
        segment_count: p.segment_count,
        far_pages: p.far_pages,
        far_segments: p.far_segments,
        pinned_pages: p.pinned_pages,
        tile_segment_count: p.tile_segment_count,
        tier_pages: p.tier_pages,
        root_hash: p.root_hash,
        ..*q
    };
    if bytemuck::bytes_of(p) != bytemuck::bytes_of(&like) {
        return Err(format!("another head: {p:?} and {q:?}"));
    }
    let ((p, no_solid), (q, none)) = (each(s), each(t));
    if no_solid != none {
        return Err("solid shapes only in one of them".into());
    }
    for ((name, p), (_, q)) in p.iter().zip(&q) {
        if p != q {
            let at = p.iter().zip(q).position(|(a, b)| a != b).unwrap_or(p.len().min(q.len()));
            return Err(format!("other {name}: {} and {} bytes, apart from byte {at} on", p.len(), q.len()));
        }
    }
    Ok(format!(
        "The same to the last bit: {} spaces, {} openings, {} lamps, {} materials, {} movers and all else beside the shapes.\n",
        s.spaces.len(), s.openings.len(), s.lights.len(), s.materials.len(), s.movers.len()
    ))
}

/// Checks that shard `new`, made by [`back`], shows what shard `old` does: the same tables, the same triangles
/// in the same places at both ends of every change, looks that differ by no more than the coarser steps, and no
/// new edge between two clusters on the screen.
pub fn same_pages(old: &[u8], new: &[u8]) -> Result<String, String> {
    let (shown, rounded) = pages_as(old, new)?;
    Ok(shown + &rounded? + &crate::sheen::screens(old, new)?)
}
/// The same for a file with finished light: what isn't only rounding is told and lets it pass, as long as no edge
/// shows on the screen where a cluster with its highlights meets one that lost them.
pub fn same_but_light(old: &[u8], new: &[u8]) -> Result<String, String> {
    let (shown, rounded) = pages_as(old, new)?;
    let screens = crate::sheen::screens(old, new)?;
    Ok(shown + &rounded.unwrap_or_else(|e| format!("Finished light, so not held to rounding alone: {e}\n")) + &screens)
}
/// What the pages show, and whether they differ by rounding alone.
fn pages_as(old: &[u8], new: &[u8]) -> Result<(String, Result<String, String>), String> {
    let (a, b) = (aligned(old), aligned(new));
    let old = &bytemuck::cast_slice::<u128, u8>(&a)[..old.len()];
    let new = &bytemuck::cast_slice::<u128, u8>(&b)[..new.len()];
    let pages = |f: &[u8]| Shard::parse(f).and_then(|s| s.decode_all_pages()).map(|p| aligned(&p)).map_err(text);
    let (pa, pb) = (pages(old)?, pages(new)?);
    let (a, b) = (Source::new(old, bytemuck::cast_slice(&pa))?, Source::new(new, bytemuck::cast_slice(&pb))?);
    let (s, t) = (&a.s, &b.s);
    if a.groups.len() != b.groups.len() {
        return Err("another number of groups".into());
    }
    for (g, (p, q)) in s.tables.groups.iter().zip(t.tables.groups.iter()).enumerate() {
        let one = |g: &format::Group| (g.sphere, g.error, g.first_edge, g.parent_count, g.child_count, g.model, g.tier, g.flags);
        if one(p) != one(q) || p.page_count > q.page_count {
            return Err(format!("group {g} has another row: {p:?} and {q:?}"));
        }
    }
    if s.tables.edges.iter().ne(t.tables.edges.iter()) || s.tables.models != t.tables.models {
        return Err("other edges or models".into());
    }
    let things = same_things(s, t)?;
    // A page may have become several, one after another, with the same clusters in the same order.
    let whole = |s: &Shard<'_>| s.tables.pages.iter().copied().enumerate().filter(|(_, e)| e.kind != page_kind::NEAR).collect::<Vec<_>>();
    let mut new_pages = whole(t).into_iter();
    let mut more = 0;
    for (i, p) in whole(s) {
        let (mut clusters, mut parts) = (0, 0);
        while parts == 0 || clusters < p.cluster_count {
            let (j, q) = new_pages.next().ok_or("a page is missing")?;
            let one = |e: &format::PageEntry| (e.near_page != NONE, e.kind, e.tier, e.flags, e.space);
            let last = p.first_group + p.group_count as u32;
            if one(&p) != one(&q) || q.error > p.error || !(p.first_group..last).contains(&q.first_group) || q.first_group + q.group_count as u32 > last {
                return Err(format!("page {i} has another row: {p:?} and {q:?}"));
            }
            clusters += q.cluster_count;
            parts += 1;
            let of = |all: &[u128], i: usize| bytemuck::cast_slice::<u128, u8>(all)[i * PAGE_SIZE..][size_of::<format::PageHeader>()..PAGE_SIZE - size_of::<format::PageHeader>()].to_vec();
            if p.kind == page_kind::INSTANCES && of(&pa, i) != of(&pb, j) {
                return Err(format!("page {i} has other placements"));
            }
        }
        if clusters != p.cluster_count {
            return Err(format!("page {i} has other clusters"));
        }
        more += parts - 1;
    }
    if new_pages.next().is_some() {
        return Err("a page too many".into());
    }
    let limits = format::PageLimits {
        groups: b.groups.len() as u32,
        materials: t.materials.len() as u32,
        spaces: t.spaces.len() as u32,
        models: t.tables.models.len() as u32,
        movers: t.movers.len() as u32,
    };
    for (i, q) in t.tables.pages.iter().enumerate() {
        let page = &bytemuck::cast_slice::<u128, u8>(&pb)[i * PAGE_SIZE..][..PAGE_SIZE];
        format::check_page(page, i as u32, q, &limits).map_err(|e| format!("page {i}: {e}"))?;
    }
    let sums: Vec<Apart> = (0..a.groups.len())
        .into_par_iter()
        .map(|g| {
            let mut sum = Apart::default();
            if a.by_group[g].len() != b.by_group[g].len() {
                return Err(format!("group {g} has another number of clusters"));
            }
            for (i, (p, q)) in a.by_group[g].iter().zip(&b.by_group[g]).enumerate() {
                one(&a, &b, p, q, &mut sum).map_err(|e| format!("cluster {i} of group {g}: {e}"))?;
            }
            Ok(sum)
        })
        .collect::<Result<_, String>>()?;
    let mut all = Apart::default();
    for (g, s) in sums.into_iter().enumerate() {
        all.points += s.points;
        all.triangles += s.triangles;
        all.read.iter_mut().zip(&s.read).for_each(|(a, b)| a.join(b));
        for k in 0..7 {
            if s.worst[k] > all.worst[k] {
                (all.worst[k], all.group[k]) = (s.worst[k], g);
            }
            all.sum[k] += s.sum[k];
            all.count[k] += s.count[k];
        }
    }
    let mut out = format!(
        "The pages made from the zone file show the same: {} triangles, {} points at both ends, all in their places, on {more} pages more. \
         Looks differ by, on the mean and at most:\n",
        all.triangles, all.points
    );
    let names = ["normal, degrees", "sun and sky, 255ths", "colour, 255ths", "finished light on the screen, 255ths", "author's colour, 255ths", "the same in steps 0 to 2, without the zone's own shader", "extra values, 1 being 2% and 0.002"];
    for (k, name) in names.iter().enumerate() {
        let _ = writeln!(out, "  {name}: {:.3} and {:.2}, over {} points; the worst in group {}", all.sum[k] / all.count[k].max(1) as f64, all.worst[k], all.count[k], all.group[k]);
    }
    for (name, v) in ["red", "green", "blue", "alpha", "extra 1", "extra 2", "extra 3", "extra 4"].iter().zip(&all.read) {
        if v.count > 0 && v.largest > 0.0 {
            let [_, was, is] = v.worst;
            let _ = writeln!(
                out,
                "  {name} before a change: {} of {} are off by more than 2% and {FLOOR} ({:.3}%), the worst from {was} to {is}; the largest is {}",
                v.off, v.count, 100.0 * v.off as f64 / v.count as f64, v.largest
            );
        }
    }
    out.push_str(&things);
    Ok((out, crate::rounds::compare(&a, &b)))
}

/// For each of the author's eight values the largest step between two that a zone file can hold in one group,
/// and how many groups hold it as 16-bit floats.
pub fn steps(file: &[u8]) -> Result<String, String> {
    let z = format::zone::ZoneFile::read(file).map_err(text)?;
    let mut u = format::zone::Unpacker::default();
    let (mut base, mut live) = (format::group::Group::default(), format::group::Group::default());
    let (mut worst, mut fine, mut all) = ([(0f32, 0u32); 8], [0usize; 8], [0usize; 8]);
    for (n, r) in z.groups.records.iter().enumerate().filter(|(_, r)| r.flags & format::group_flags::BATCH == 0) {
        let n = n as u32;
        z.read_group(n, None, &mut u, &mut base).map_err(text)?;
        let near = r.near != format::zone::NO_NEAR;
        if near {
            z.read_group(n, Some(&base), &mut u, &mut live).map_err(text)?;
        }
        for g in [Some(&base), near.then_some(&live)].into_iter().flatten() {
            for (k, [lo, hi]) in g.ranges.into_iter().enumerate().filter(|(_, r)| *r != [0.0; 2]) {
                all[k] += 1;
                if lo > hi {
                    fine[k] += 1;
                    continue;
                }
                // The colours go by square roots, so their steps are largest at the bright end.
                let step = if k < 4 { (hi - lo) * (1.0 - (254.0f32 / 255.0).powi(2)) } else { (hi - lo) / 1023.0 };
                if step > worst[k].0 {
                    worst[k] = (step, n);
                }
            }
        }
    }
    let mut out = String::new();
    for (k, name) in ["red", "green", "blue", "alpha", "extra 1", "extra 2", "extra 3", "extra 4"].iter().enumerate().filter(|(k, _)| all[*k] > 0) {
        let _ = writeln!(out, "  {name}: the largest even step is {} (group {}); {} of {} groups and near parts hold it as floats", worst[k].0, worst[k].1, fine[k], all[k]);
    }
    Ok(out)
}

/// How far the finished light of groups that have changed all the way is from that of their coarser forms: what
/// jumps when one takes the place of the other. In 255ths of the screen, at each corner of each triangle.
pub struct Meet {
    pub corners: usize,
    pub mean: f64,
    /// Corners that jump by more than 4, 8, 16 and 32.
    pub over: [usize; 4],
    pub worst: f32,
    /// The group with the worst corner.
    pub group: u32,
    /// Clusters that don't light themselves and that any lamp reaches, and those that as many reach as the renderer adds up: without these nothing can jump.
    pub lit: [usize; 2],
    /// From how near the nearest jump of more than `MUCH` can be seen, in metres.
    pub much: f32,
}
/// What stands out at once, of 255.
const MUCH: f32 = 40.0;
impl std::fmt::Display for Meet {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let [a, b, c, d] = self.over;
        writeln!(
            f,
            "Where a group gives way to its coarser form the light jumps by {:.3} of 255 on the mean over {} corners; by more than 4 at {a}, \
             8 at {b}, 16 at {c}, 32 at {d}. The worst is {:.1}, in group {}. Lamps reach {} clusters, {} of them {} or more",
            self.mean, self.corners, self.worst, self.group, self.lit[0], self.lit[1], format::zone::light::SHOWN
        )?;
        if self.much < f32::MAX {
            writeln!(f, "The nearest jump over {MUCH} is at {:.0} m", self.much)?;
        }
        Ok(())
    }
}
pub fn ends_meet(file: &[u8]) -> Result<Meet, String> {
    let pages = aligned(&Shard::parse(file).and_then(|s| s.decode_all_pages()).map_err(text)?);
    let s = Source::new(file, bytemuck::cast_slice(&pages))?;
    let mut above: Vec<Vec<&Old<'_>>> = vec![Vec::new(); s.groups.len()];
    for o in s.by_group.iter().flatten().filter(|o| o.c.source != format::NONE) {
        above[o.c.source as usize].push(o);
    }
    type Corner = ([i64; 3], [u8; 4]);
    let list = |all: &[&Old<'_>], ends: bool| {
        let mut l: Vec<[Corner; 3]> = Vec::new();
        for o in all {
            let lamps = s.lamps_shown(o);
            let zero = o.c.origin.map(|v| (v as f64 * 2f64.powi(o.c.grid_log2 as i32)).round() as i64);
            let corner = |v: u8| -> Corner {
                let i = if ends { o.target(v as usize) } else { o.c.first_point as usize + v as usize };
                let at = o.points[i].pos();
                (std::array::from_fn(|k| zero[k] + at[k] as i64), s.finished(o, i, &lamps))
            };
            l.extend(o.tris.iter().map(|t| [t[0], t[1], t[2]].map(corner)).filter(|t| t[0].0 != t[1].0 && t[1].0 != t[2].0 && t[0].0 != t[2].0).map(|t| {
                let k = (0..3).min_by_key(|&k| t[k].0).unwrap_or(0);
                [t[k], t[(k + 1) % 3], t[(k + 2) % 3]]
            }));
        }
        l.sort_unstable_by_key(|t| t.map(|c| c.0));
        l
    };
    let jump = |x: &[Corner; 3], y: &[Corner; 3]| -> [f32; 3] {
        std::array::from_fn(|i| (0..3).map(|k| (x[i].1[k] as f32 - y[i].1[k] as f32).abs() * 255.0 / 63.0).fold(0.0, f32::max))
    };
    let all: Vec<(Vec<f32>, u32)> = (0..s.groups.len())
        .into_par_iter()
        .map(|g| {
            let fine: Vec<&Old<'_>> = s.by_group[g].iter().collect();
            if fine.is_empty() || above[g].is_empty() || s.groups[g].error == format::NEVER {
                return Ok((vec![], g as u32));
            }
            let (x, y) = (list(&fine, true), list(&above[g], false));
            let key = |t: &[Corner; 3]| t.map(|c| c.0);
            if x.len() != y.len() || x.iter().zip(&y).any(|(x, y)| key(x) != key(y)) {
                return Err(format!("group {g} ends in other places than its coarser form has"));
            }
            let (mut out, mut at) = (Vec::with_capacity(x.len() * 3), 0);
            for run in y.chunk_by(|a, b| key(a) == key(b)) {
                let mut left = x[at..at + run.len()].to_vec();
                at += run.len();
                for t in run {
                    let most = |a: &[Corner; 3]| jump(a, t).into_iter().fold(0.0, f32::max);
                    let i = (0..left.len()).min_by(|&a, &b| most(&left[a]).total_cmp(&most(&left[b]))).unwrap_or(0);
                    out.extend(jump(&left.swap_remove(i), t));
                }
            }
            Ok((out, g as u32))
        })
        .collect::<Result<_, String>>()?;
    let mut m = Meet { corners: 0, mean: 0.0, over: [0; 4], worst: 0.0, group: 0, lit: [0; 2], much: f32::MAX };
    let takes_lamps = |o: &&Old<'_>| o.c.flags & cluster_flags::UNLIT == 0;
    for n in s.by_group.iter().flatten().filter(takes_lamps).map(|o| s.lamps_shown(o).len()) {
        m.lit[0] += (n > 0) as usize;
        m.lit[1] += (n >= format::zone::light::SHOWN) as usize;
    }
    for (list, g) in all {
        m.corners += list.len();
        for v in list {
            m.mean += v as f64;
            m.over.iter_mut().zip([4.1, 8.2, 16.2, 32.4]).for_each(|(n, by)| *n += (v > by) as usize);
            if v > MUCH {
                m.much = m.much.min(s.groups[g as usize].error * format::lod::K_OVER_LIMIT);
            }
            if v > m.worst {
                (m.worst, m.group) = (v, g);
            }
        }
    }
    m.mean /= m.corners.max(1) as f64;
    Ok(m)
}

/// How far two finished lights are apart, in 255ths of the screen.
fn between(l: [u8; 4], r: [u8; 4]) -> f32 {
    (0..3).map(|k| (l[k] as f32 - r[k] as f32).abs() * 255.0 / 63.0).fold(0.0, f32::max)
}

fn one(a: &Source<'_>, b: &Source<'_>, p: &Old<'_>, q: &Old<'_>, sum: &mut Apart) -> Result<(), String> {
    type Corner = ([u32; 3], [u32; 3], usize);
    let list = |o: &Old<'_>| {
        let end = |v: u8| -> Corner {
            let i = v as usize;
            (o.own()[i].pos(), o.points[o.target(i)].pos(), i)
        };
        let mut l: Vec<[Corner; 3]> = o
            .tris
            .iter()
            .map(|t| [t[0], t[1], t[2]].map(end))
            .filter(|t| {
                let e = t.map(|c| (c.0, c.1));
                e[0] != e[1] && e[1] != e[2] && e[0] != e[2]
            })
            .map(|t| {
                let least = (0..3).min_by_key(|&k| (t[k].0, t[k].1)).unwrap_or(0);
                [t[least], t[(least + 1) % 3], t[(least + 2) % 3]]
            })
            .collect();
        l.sort_by_key(|t| t.map(|c| (c.0, c.1)));
        l
    };
    let (c, d) = (p.c, q.c);
    if (c.origin, c.grid_log2, c.space, c.source, c.group) != (d.origin, d.grid_log2, d.space, d.source, d.group) {
        return Err("another place, space or source".into());
    }
    let finished = d.flags & cluster_flags::UNLIT != 0;
    // From further away than any zone's shader runs, a cluster may come in the baked look.
    let far = d.material == BAKED && c.material != BAKED;
    let shown = c.flags & !(cluster_flags::HAS_UV | cluster_flags::MASK);
    if far && a.from(c) < crate::renew::LIVE_REACH {
        return Err("the baked look where its own can be seen".into());
    }
    if !finished && if far { shown != d.flags } else { (c.material, c.flags) != (d.material, d.flags) } {
        return Err("another material or other flags".into());
    }
    let (x, y) = (list(p), list(q));
    if x.len() != y.len() || x.iter().zip(&y).any(|(x, y)| x.map(|c| (c.0, c.1)) != y.map(|c| (c.0, c.1))) {
        return Err(format!("other triangles ({} and {})", x.len(), y.len()));
    }
    let lamps = a.lamps_off(p, [d.center[0], d.center[1], d.center[2], d.radius]);
    if lamps > crate::renew::LAMPS_OFF {
        return Err(format!("other lamps, {lamps:.0} of 255 brighter or darker"));
    }
    // Everything it draws has to be in its ball.
    let step = 2f32.powi(-(d.grid_log2 as i32));
    for i in 0..q.own().len() {
        for v in [&q.own()[i], &q.points[q.target(i)]] {
            let at = Vec3::from(d.origin) + Vec3::from(v.pos().map(|v| v as f32)) * step;
            if at.distance(Vec3::from(d.center)) > d.radius + 1e-4 {
                return Err("a point outside its ball".into());
            }
        }
    }
    sum.triangles += y.len();
    let (la, shown, lb) = (a.lamps(p), a.lamps_shown(p), b.lamps_shown(q));
    // How far a corner's looks are apart: the five kinds, those that say nothing here as None.
    // In fine steps the baked colour only shows where the zone's own shader can't. A file may leave it out, and
    // then it is made up from the author's.
    let known = a.groups[c.group as usize].tier >= 3 || c.material == BAKED || p.near.is_none();
    let author = c.material != BAKED && !far && !finished && p.near.is_some() && q.near.is_some() && a.from(c) < crate::renew::LIVE_REACH;
    let corner = |x: &Corner, y: &Corner| -> [[Option<f32>; 7]; 2] {
        let ends = [(c.first_point as usize + x.2, d.first_point as usize + y.2), (p.target(x.2), q.target(y.2))];
        std::array::from_fn(|end| {
            let (u, v) = ends[end];
            let (m, n) = (&p.points[u], &q.points[v]);
            // The end of a change: what the coarser form lacks of its own light is made up in `format::zone::today`, so
            // only the light that it gives counts.
            if finished || end == 1 {
                let (l, r) = (a.finished(p, u, &la), b.finished(q, v, &lb));
                let by = |l: [u8; 4]| between(l, r);
                // The coarser form may be in the baked look, which knows no metal. The old end showed the metal to the
                // last and then jumped; the new one arrives at what comes next. A few old ends also have a look that no
                // coarser point has, most of them the other side of a thin thing: there the new one arrives too.
                let by = if end == 1 { by(l).min(by(a.finished_as(p, BAKED, u, &la))) } else { by(l) };
                // With many lamps about the old page showed only some of them, and so does a new one that has a
                // colour of its own. One with finished light shows them all.
                let by = by.min(between(a.finished(p, u, &shown), r));
                let extra = (author && end == 0).then(|| (4..8).map(|k| off(p.near(u)[k], q.near(v)[k])).fold(0.0, f32::max));
                return if known { [None, None, None, Some(by), None, None, extra] } else { [None, None, None, None, None, Some(by), extra] };
            }
            let turned = Vec3::from(decode_normal(m.normal())).dot(Vec3::from(decode_normal(n.normal()))).clamp(-1.0, 1.0);
            let most = |a: &[u8], b: &[u8]| a.iter().zip(b).map(|(a, b)| a.abs_diff(*b)).max().unwrap_or(0) as f32;
            let root = |v: f32| v.max(0.0).sqrt();
            let (l, r) = (p.near(u), q.near(v));
            [
                Some(turned.acos().to_degrees()),
                Some(most(&m.light(), &n.light())),
                (!author).then(|| most(&m.color(), &n.color())),
                None,
                author.then(|| (0..4).map(|k| (root(l[k]) - root(r[k])).abs() * 255.0).fold(0.0, f32::max)),
                None,
                author.then(|| (4..8).map(|k| off(l[k], r[k])).fold(0.0, f32::max)),
            ]
        })
    };
    let pictured = p.has_uv() && c.material != BAKED && !finished && !far;
    let uv_apart = |x: &Corner, y: &Corner| -> f32 {
        if !pictured {
            return 0.0;
        }
        let (l, r) = (p.uv(c.first_point as usize + x.2), q.uv(d.first_point as usize + y.2));
        (l[0] - r[0]).hypot(l[1] - r[1]) as f32
    };
    let key = |t: &[Corner; 3]| t.map(|c| (c.0, c.1));
    let mut at = 0;
    for run in y.chunk_by(|a, b| key(a) == key(b)) {
        // Of several triangles in the same place each goes with the one that looks most like it.
        let mut left: Vec<&[Corner; 3]> = x[at..at + run.len()].iter().collect();
        at += run.len();
        for t in run {
            let looks = |o: &[Corner; 3]| -> Vec<[Option<f32>; 7]> { o.iter().zip(t).flat_map(|(x, y)| corner(x, y)).collect() };
            let worst = |l: &[[Option<f32>; 7]]| l.iter().flatten().flatten().copied().fold(0.0, f32::max);
            // A sheet with two sides may have both in one place and in one light, with other parts of the picture.
            let slid = |o: &[Corner; 3]| o.iter().zip(t).map(|(x, y)| uv_apart(x, y)).fold(0.0, f32::max);
            let far = |o: &[Corner; 3]| (slid(o) > 0.1, worst(&looks(o)), slid(o));
            let less = |a: &(bool, f32, f32), b: &(bool, f32, f32)| a.0.cmp(&b.0).then(a.1.total_cmp(&b.1)).then(a.2.total_cmp(&b.2));
            let best = (0..left.len()).map(|i| (far(left[i]), i)).min_by(|a, b| less(&a.0, &b.0));
            let old = left.swap_remove(best.map_or(0, |b| b.1));
            // Where a triangle ends without area nobody sees how it looks then.
            let e = t.map(|c| c.1);
            let gone = e[0] == e[1] || e[1] == e[2] || e[0] == e[2];
            for (i, by) in looks(old).into_iter().enumerate() {
                sum.points += 1;
                if gone && i % 2 == 1 {
                    continue;
                }
                for (k, by) in by.iter().enumerate() {
                    if let Some(by) = by {
                        sum.sum[k] += *by as f64;
                        sum.count[k] += 1;
                        sum.worst[k] = sum.worst[k].max(*by);
                    }
                }
            }
            for (x, y) in old.iter().zip(t).filter(|_| author) {
                let (was, is) = (p.near(c.first_point as usize + x.2), q.near(d.first_point as usize + y.2));
                (0..8).for_each(|k| sum.read[k].add(was[k], is[k]));
            }
            for (x, y) in old.iter().zip(t) {
                let by = uv_apart(x, y);
                // No more than the step that `renew` chose, by the error it is seen with.
                if by > 0.1 {
                    return Err(format!("a texture place moved by {by}"));
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(part: &(u32, Vec<u8>)) -> Vec<(u16, u16)> {
        let end = part.0 as usize * size_of::<Row>();
        bytemuck::pod_collect_to_vec::<u8, Row>(&part.1[..end]).iter().map(|r| (r.groups, r.clusters)).collect()
    }

    #[test]
    fn a_full_page_becomes_two() {
        let group = |clusters: u16, model: u16| format::Group { cluster_count: clusters, model, ..bytemuck::Zeroable::zeroed() };
        let groups = [group(9, 0), group(2, 1), group(6, 1), group(3, 1), group(1, 0)];
        let row = |groups, clusters| Row { groups, clusters, flags: HAS_NEAR, ..Default::default() };
        // The first group lies on two pages, the next three on one.
        let mut part = (4, write_part(&[row(1, 5), row(0, 4), row(3, 11), row(1, 1)], &[[1.0; 4]; 5], &[]));
        let balls = part.1.len() - 4 * size_of::<Row>();
        assert_eq!(model_pages(&part, &groups), 3);
        split(&mut part, &[1, 2], &groups).expect("room");
        assert_eq!(rows(&part), [(1, 5), (0, 2), (0, 2), (2, 8), (1, 3), (1, 1)]);
        assert_eq!(part.1.len() - 6 * size_of::<Row>(), balls, "what follows the rows stays");
        assert_eq!(model_pages(&part, &groups), 3, "each group is still whole on a page");
        split(&mut part, &[4], &groups).expect("room");
        assert_eq!(rows(&part)[4..], [(1, 2), (0, 1), (1, 1)]);
        assert_eq!(model_pages(&part, &groups), 4);
        assert!(split(&mut part, &[6], &groups).is_err(), "one cluster can't be spread");
    }
}

/// One cluster as the page shows it from each of two files. Without its zone's own shader, which nobody can run here.
#[derive(Clone, Debug)]
pub struct Shown {
    pub group: u32,
    pub step: u8,
    /// How often it stands there: 0 is once, without a model.
    pub model: u16,
    pub at: [f32; 3],
    pub radius: f32,
    /// Metres from the eye between which it is there.
    pub from: f32,
    pub until: f32,
    /// Old and new.
    pub material: [u16; 2],
    pub unlit: [bool; 2],
    /// Lamps that the page adds up, and all that reach it.
    pub lamps: [usize; 2],
    pub reach: usize,
    /// The mean colour on the screen, in 255ths.
    pub mean: [[f32; 3]; 2],
    /// The most that one point is off, by channel, and which way it is worst.
    pub most: f32,
    /// The mean of normal, sun, sky, and the painted colour, in their own units.
    pub raw: [[f32; 9]; 2],
    /// Sun, sky, normal and painted colour where its points end when the coarser form comes: how far they are off
    /// on the mean. The sun and sky in 255ths, the normal in degrees. A zone's own shader reads them all the way.
    pub ends: [f32; 3],
}

/// Every cluster of two files with the same clusters. Each file is taken as the page takes it: the first lamps that
/// reach its own ball, its own colour, normal, sun and sky.
pub fn shown(old: &[u8], new: &[u8]) -> Result<Vec<Shown>, String> {
    let (a, b) = (aligned(old), aligned(new));
    let old = &bytemuck::cast_slice::<u128, u8>(&a)[..old.len()];
    let new = &bytemuck::cast_slice::<u128, u8>(&b)[..new.len()];
    let pages = |f: &[u8]| Shard::parse(f).and_then(|s| s.decode_all_pages()).map(|p| aligned(&p)).map_err(text);
    let (pa, pb) = (pages(old)?, pages(new)?);
    let (a, b) = (Source::new(old, bytemuck::cast_slice(&pa))?, Source::new(new, bytemuck::cast_slice(&pb))?);
    if a.groups.len() != b.groups.len() {
        return Err("another number of groups".into());
    }
    let look = |s: &Source<'_>, o: &Old<'_>| {
        let lamps = s.lamps_shown(o);
        let (mut mean, mut raw, mut by) = ([0f32; 3], [0f32; 9], std::collections::HashMap::new());
        let n = o.own().len() as f32;
        for i in 0..o.own().len() {
            let p = o.c.first_point as usize + i;
            let v = s.finished(o, p, &lamps);
            let q = &o.points[p];
            (0..3).for_each(|k| mean[k] += v[k] as f32 * 255.0 / 63.0 / n);
            let (m, l, c) = (decode_normal(q.normal()), q.light(), q.color());
            let all = [m[0], m[1], m[2], l[0] as f32, l[1] as f32, c[0] as f32, c[1] as f32, c[2] as f32, c[3] as f32];
            (0..9).for_each(|k| raw[k] += all[k] / n);
            by.entry(q.pos()).or_insert_with(Vec::new).push(v);
        }
        (mean, raw, by, lamps.len())
    };
    let rows: Vec<Vec<Shown>> = (0..a.groups.len())
        .into_par_iter()
        .map(|g| {
            a.by_group[g]
                .iter()
                .zip(&b.by_group[g])
                .map(|(p, q)| {
                    let (x, y) = (look(&a, p), look(&b, q));
                    let most = x.2.iter().filter_map(|(at, l)| y.2.get(at).map(|r| (l, r))).map(|(l, r)| {
                        l.iter().map(|l| r.iter().map(|r| between(*l, *r)).fold(f32::MAX, f32::min)).fold(0.0, f32::max)
                    });
                    let mut end = std::collections::HashMap::new();
                    for i in 0..q.own().len() {
                        end.entry((q.own()[i].pos(), q.points[q.target(i)].pos())).or_insert_with(Vec::new).push(q.target(i));
                    }
                    let mut ends = [0f32; 3];
                    for i in 0..p.own().len() {
                        let t = &p.points[p.target(i)];
                        let Some(l) = end.get(&(p.own()[i].pos(), t.pos())) else { continue };
                        let by = |v: usize| {
                            let v = &q.points[v];
                            let turned: f32 = decode_normal(t.normal()).iter().zip(decode_normal(v.normal())).map(|(a, b)| a * b).sum();
                            [t.light()[0].abs_diff(v.light()[0]) as f32, t.light()[1].abs_diff(v.light()[1]) as f32, turned.clamp(-1.0, 1.0).acos().to_degrees()]
                        };
                        let best = l.iter().map(|v| by(*v)).min_by(|a, b| (a[0] + a[1] + a[2]).total_cmp(&(b[0] + b[1] + b[2])));
                        best.iter().for_each(|b| (0..3).for_each(|k| ends[k] += b[k] / p.own().len() as f32));
                    }
                    Shown {
                        ends,
                        group: g as u32,
                        step: a.groups[g].tier,
                        model: a.groups[g].model,
                        at: p.c.center,
                        radius: p.c.radius,
                        from: a.from(p.c),
                        until: a.until(p.c.group),
                        material: [p.c.material, q.c.material],
                        unlit: [p.c.flags, q.c.flags].map(|f| f & cluster_flags::UNLIT != 0),
                        lamps: [x.3, y.3],
                        reach: a.lamps(p).len(),
                        mean: [x.0, y.0],
                        most: most.fold(0.0, f32::max),
                        raw: [x.1, y.1],
                    }
                })
                .collect()
        })
        .collect();
    Ok(rows.into_iter().flatten().collect())
}
