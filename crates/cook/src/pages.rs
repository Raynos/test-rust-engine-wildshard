//! Turns groups of clusters into the file's groups, edges, pages and segments.

use crate::dag::{Dag, GroupOut, PAGE_ROOM, Surfaces, tier_of};
use crate::mesh::{Cluster, Grid, UV_LOG2, Vert, morton};
use format::codec::filter_page;
use format::types::{
    Group, Instance, InstanceRun, NearPoint, PageEntry, PageHeader, cluster_flags, codec_id,
    group_flags, page_flags, page_kind,
};
use format::write::{PackedSegment, segment_runs};
use format::{BAKED, NEVER, NONE, PAGE_SIZE, Point};
use glam::{DVec3, Vec3};
use rayon::prelude::*;
use rustc_hash::FxHashMap;

/// Placements that are drawn, or not, together.
#[derive(Clone, Debug, Default)]
pub struct Batch {
    pub runs: Vec<InstanceRun>,
    pub instances: Vec<Instance>,
    pub mover: i32,
    pub fades: bool,
}
/// Most placements in one page, leaving room for 64 runs.
pub const BATCH_INSTANCES: usize = (PAGE_ROOM - 64 * 16) / 32;
pub const BATCH_RUNS: usize = 64;

#[derive(Default)]
pub struct Packed {
    pub groups: Vec<Group>,
    pub edges: Vec<u32>,
    pub far_edges: u32,
    /// First root edge and root count of each model.
    pub roots: Vec<(u32, u32)>,
    pub pages: Vec<PageEntry>,
    /// Decoded pages, 16 KiB each.
    pub bytes: Vec<u8>,
    /// What each batch places.
    pub runs: Vec<Vec<InstanceRun>>,
    /// File number of each model's groups, in `Dag` order.
    pub numbers: Vec<Vec<u32>>,
}

/// A group to be placed: whose it is and what it looks like on pages.
struct Item<'a> {
    model: usize,
    index: usize,
    group: &'a GroupOut,
    grid: Grid,
    tier: u8,
    place: u64,
    parts: Vec<Part>,
}
impl Item<'_> {
    /// Only the zone's own shape stays loaded: models come with the batches that place them.
    fn pinned(&self) -> bool {
        self.model == 0 && self.group.pinned()
    }
}

/// The clusters of one group that share one page.
#[derive(Default)]
struct Part {
    clusters: Vec<usize>,
    bytes: usize,
}

/// The look of a point: what must match for it to serve as a target.
type Look = (u64, [u8; 4], [i8; 2], [u8; 2], [i32; 2]);
fn look(v: &Vert) -> Look {
    (v.key(), v.color, v.normal, v.light, v.uv)
}

/// Finds or adds the points that a set of clusters needs as targets.
struct Targets<'a> {
    group: &'a GroupOut,
    /// Points by exact match, then by look alone.
    exact: FxHashMap<Vert, u32>,
    looks: FxHashMap<Look, u32>,
    points: usize,
    ghosts: Vec<Vert>,
}

impl<'a> Targets<'a> {
    fn new(group: &'a GroupOut) -> Self {
        Self {
            group,
            exact: FxHashMap::default(),
            looks: FxHashMap::default(),
            points: 0,
            ghosts: Vec::new(),
        }
    }
    fn add_cluster(&mut self, c: usize) {
        for v in &self.group.clusters[c].verts {
            let n = self.points as u32;
            self.exact.entry(*v).or_insert(n);
            self.looks.entry(look(v)).or_insert(n);
            self.points += 1;
        }
    }
    fn find(&self, target: &Vert, surfaces: &Surfaces) -> Option<u32> {
        if surfaces.list[target.surface as usize].material == BAKED {
            // Out there a point's UV is how much it is ground and how much it is of a look that keeps its
            // picture, the same numbers for every surface. So any point that looks the same and has that number will do.
            self.looks.get(&look(target)).copied()
        } else {
            self.exact.get(target).copied()
        }
    }
    /// Adds targets that aren't among the points. Call after all clusters are in.
    fn add_ghosts(&mut self, clusters: &[usize], surfaces: &Surfaces) {
        for &c in clusters {
            for t in &self.group.targets[c] {
                if self.find(t, surfaces).is_none() {
                    let n = (self.points + self.ghosts.len()) as u32;
                    self.exact.insert(*t, n);
                    self.looks.entry(look(t)).or_insert(n);
                    self.ghosts.push(*t);
                }
            }
        }
    }
}

fn part_bytes(group: &GroupOut, clusters: &[usize], surfaces: &Surfaces) -> usize {
    let mut t = Targets::new(group);
    for &c in clusters {
        t.add_cluster(c);
    }
    t.add_ghosts(clusters, surfaces);
    clusters.iter().map(|&c| group.clusters[c].bytes()).sum::<usize>() + t.ghosts.len() * 20
}

/// Splits a group over as few pages as its clusters and targets need.
fn split(group: &GroupOut, surfaces: &Surfaces) -> Vec<Part> {
    let all: Vec<usize> = (0..group.clusters.len()).collect();
    let bytes = part_bytes(group, &all, surfaces);
    if bytes <= PAGE_ROOM {
        return vec![Part { clusters: all, bytes }];
    }
    let mut order = all;
    order.sort_by_cached_key(|&c| (morton(group.clusters[c].center()), c));
    let mut parts: Vec<Part> = Vec::new();
    let mut now = Part::default();
    for c in order {
        let mut with = now.clusters.clone();
        with.push(c);
        let bytes = part_bytes(group, &with, surfaces);
        if bytes > PAGE_ROOM {
            parts.push(std::mem::replace(&mut now, Part {
                clusters: vec![c],
                bytes: part_bytes(group, &[c], surfaces),
            }));
        } else {
            now = Part { clusters: with, bytes };
        }
    }
    parts.push(now);
    parts
}

pub fn pack(
    dags: &[Dag],
    batches: &[Batch],
    surfaces: &Surfaces,
    near_points: &[NearPoint],
) -> Packed {
    // Groups without a coarser form still need a tier: one more than anything below them.
    let mut items: Vec<Item> = dags
        .par_iter()
        .enumerate()
        .flat_map_iter(|(model, dag)| {
            let mut tiers: Vec<u8> = dag.groups.iter().map(|g| tier_of(g.error * dag.scale)).collect();
            for (i, g) in dag.groups.iter().enumerate() {
                if g.error == NEVER {
                    // What vanished hangs from it too, and may be coarser than its own shape.
                    let below = g.clusters.iter().filter(|c| c.source != NONE).map(|c| c.source as usize);
                    let below = below.chain(g.vanished.iter().copied());
                    tiers[i] = below.map(|b| tiers[b] + 1).max().unwrap_or(0);
                }
            }
            dag.groups.iter().enumerate().map(move |(index, group)| {
                let (grid, s) = (dag.grid, group.sphere);
                let place = morton(DVec3::from_array(
                    [0, 1, 2].map(|i| (s[i] - grid.origin[i] as f64) / grid.step()),
                ));
                Item {
                    model,
                    index,
                    group,
                    grid,
                    tier: tiers[index].min(11),
                    place,
                    parts: Vec::new(),
                }
            })
        })
        .collect();
    items.par_iter_mut().filter(|i| i.group.batch.is_none()).for_each(|i| {
        i.parts = split(i.group, surfaces);
    });
    // Coarse first. The zone's own groups before the models', so that they don't mix.
    items.sort_by(|a, b| {
        let key = |i: &Item| {
            let past = i.pinned();
            (!past, std::cmp::Reverse(i.tier), i.group.batch.is_some(), i.model > 0)
        };
        key(a)
            .cmp(&key(b))
            // Beyond the last tier only the error tells parents from children.
            .then_with(|| {
                if a.tier >= 11 { b.group.error.total_cmp(&a.group.error) } else { 0.cmp(&0) }
            })
            .then(a.place.cmp(&b.place))
            .then((a.model, a.index).cmp(&(b.model, b.index)))
    });

    // Which items share which page. Small groups are put with others of their kind.
    struct Sheet {
        items: Vec<usize>,
        /// Which part of its only item, if that item spans pages.
        part: usize,
        bytes: usize,
    }
    let mut sheets: Vec<Sheet> = Vec::new();
    let mut open: Vec<usize> = Vec::new();
    let mut kind = None;
    for (n, i) in items.iter().enumerate() {
        let k = (i.tier, i.pinned(), i.model > 0, i.group.batch.is_some());
        if kind != Some(k) {
            open.clear();
            kind = Some(k);
        }
        if i.group.batch.is_some() {
            sheets.push(Sheet { items: vec![n], part: 0, bytes: PAGE_ROOM });
            continue;
        }
        if i.parts.len() > 1 {
            for part in 0..i.parts.len() {
                sheets.push(Sheet { items: vec![n], part, bytes: PAGE_ROOM });
            }
            continue;
        }
        let bytes = i.parts[0].bytes;
        let fits = open
            .iter()
            .copied()
            .filter(|&s| sheets[s].bytes + bytes <= PAGE_ROOM && sheets[s].items.len() < 200)
            .max_by_key(|&s| (sheets[s].bytes, std::cmp::Reverse(s)));
        match fits {
            Some(s) => {
                sheets[s].items.push(n);
                sheets[s].bytes += bytes;
            }
            None => {
                open.push(sheets.len());
                sheets.push(Sheet { items: vec![n], part: 0, bytes });
                // Pages further back are too far away to share with.
                if open.len() > 48 {
                    open.remove(0);
                }
            }
        }
    }

    // Final numbers.
    let mut numbers: Vec<Vec<u32>> = dags.iter().map(|d| vec![NONE; d.groups.len()]).collect();
    let mut order: Vec<usize> = Vec::new();
    for s in &sheets {
        if s.part == 0 {
            for &n in &s.items {
                numbers[items[n].model][items[n].index] = order.len() as u32;
                order.push(n);
            }
        }
    }

    let (mut edges, mut roots) = (Vec::new(), Vec::new());
    let mut parents: Vec<Vec<u32>> = vec![Vec::new(); order.len()];
    let mut children: Vec<Vec<u32>> = vec![Vec::new(); order.len()];
    for (g, &n) in order.iter().enumerate() {
        let i = &items[n];
        for c in i.group.clusters.iter().filter(|c| c.source != NONE) {
            let child = numbers[i.model][c.source as usize];
            children[g].push(child);
            parents[child as usize].push(g as u32);
        }
        for &v in &i.group.vanished {
            let child = numbers[i.model][v];
            children[g].push(child);
            parents[child as usize].push(g as u32);
        }
    }
    for l in parents.iter_mut().chain(&mut children) {
        l.sort_unstable();
        l.dedup();
    }
    for (m, _) in dags.iter().enumerate() {
        let first = edges.len() as u32;
        let mut list: Vec<u32> =
            numbers[m].iter().copied().filter(|&g| parents[g as usize].is_empty()).collect();
        list.sort_unstable();
        edges.extend(list);
        roots.push((first, edges.len() as u32 - first));
    }

    let mut groups: Vec<Group> = Vec::with_capacity(order.len());
    let mut far_edges = edges.len() as u32;
    for (g, &n) in order.iter().enumerate() {
        let i = &items[n];
        let first_edge = edges.len() as u32;
        edges.extend(&parents[g]);
        edges.extend(&children[g]);
        if i.tier >= format::FAR_TIER {
            far_edges = edges.len() as u32;
        }
        let batch = i.group.batch.map(|b| &batches[b]);
        let mut flags = 0;
        if let Some(b) = batch {
            flags |= group_flags::BATCH;
            if b.fades {
                flags |= group_flags::FADES;
            }
        }
        if i.pinned() {
            flags |= group_flags::PINNED;
        }
        if !i.group.clusters.is_empty() && i.group.clusters.iter().all(|c| c.crown) {
            flags |= group_flags::LEAVES;
        }
        groups.push(Group {
            sphere: i.group.sphere.map(|v| v as f32),
            error: i.group.error,
            own_error: i.group.own_error,
            first_page: NONE,
            page_count: 0,
            cluster_count: i.group.clusters.len() as u16,
            first_edge,
            parent_count: parents[g].len() as u16,
            child_count: children[g].len() as u16,
            triangle_count: i.group.triangles() as u32,
            model: i.model as u16,
            tier: i.tier,
            flags,
            reserved: [0; 4],
        });
    }

    // Write the pages.
    let writer = Writer { surfaces, near_points, numbers: &numbers, batches };
    let written: Vec<_> = sheets
        .par_iter()
        .map(|s| {
            let list: Vec<&Item> = s.items.iter().map(|&n| &items[n]).collect();
            if list[0].group.batch.is_some() {
                writer.batch(list[0])
            } else {
                writer.geometry(&list, s.part)
            }
        })
        .collect();
    let runs = batches.iter().map(|b| b.runs.clone()).collect();
    let mut out = Packed { edges, far_edges, roots, numbers, runs, ..Default::default() };
    // Near pages go right behind the pages they belong to, tier by tier.
    let mut at = 0;
    while at < written.len() {
        let kind = |w: &Written| (w.entry.tier, w.entry.flags);
        let end = at + written[at..].iter().take_while(|w| kind(w) == kind(&written[at])).count();
        let first = out.pages.len() as u32;
        let mut next_near = first + (end - at) as u32;
        for w in &written[at..end] {
            let page = out.pages.len() as u32;
            let mut e = w.entry;
            for g in e.first_group..e.first_group + e.group_count as u32 {
                let g = &mut groups[g as usize];
                if g.page_count == 0 {
                    g.first_page = page;
                }
                g.page_count += 1;
            }
            if w.near.is_some() {
                e.near_page = next_near;
                next_near += 1;
            }
            out.pages.push(e);
            let start = out.bytes.len();
            out.bytes.extend_from_slice(&w.bytes);
            set_page_number(&mut out.bytes[start..], page);
        }
        for (k, w) in written[at..end].iter().enumerate() {
            let Some(near) = &w.near else { continue };
            let page = out.pages.len() as u32;
            let owner = out.pages[first as usize + k];
            out.pages.push(PageEntry {
                sphere: owner.sphere,
                near_page: NONE,
                first_group: first + k as u32,
                point_count: owner.point_count,
                kind: page_kind::NEAR,
                tier: owner.tier,
                flags: owner.flags,
                space: owner.space,
                error: owner.error,
                ..Default::default()
            });
            let start = out.bytes.len();
            out.bytes.extend_from_slice(near);
            set_page_number(&mut out.bytes[start..], page);
        }
        at = end;
    }
    out.groups = groups;
    number_segments(&mut out.pages);
    out
}

/// Tells each page which segment it will be in.
pub fn number_segments(pages: &mut [PageEntry]) {
    for (s, run) in segment_runs(pages).into_iter().enumerate() {
        for p in &mut pages[run] {
            p.segment = s as u32;
        }
    }
}

fn set_page_number(page: &mut [u8], number: u32) {
    let at = std::mem::offset_of!(PageHeader, page);
    page[at..at + 4].copy_from_slice(&number.to_le_bytes());
}

/// Compresses pages into segments.
pub fn segments(pages: &[PageEntry], bytes: &[u8]) -> Vec<PackedSegment> {
    segment_runs(pages)
        .into_par_iter()
        .map(|run| {
            let raw = &bytes[run.start * PAGE_SIZE..run.end * PAGE_SIZE];
            let mut filtered = Vec::new();
            for p in raw.as_chunks::<PAGE_SIZE>().0 {
                filter_page(p, &mut filtered);
            }
            PackedSegment {
                stored: zstd::bulk::compress(&filtered, 17).expect("zstd into memory"),
                codec: codec_id::FILTER_ZSTD,
                page_count: run.len() as u16,
                tier: pages[run.start].tier,
            }
        })
        .collect()
}

struct Written {
    entry: PageEntry,
    bytes: Vec<u8>,
    near: Option<Vec<u8>>,
}

struct Writer<'a> {
    surfaces: &'a Surfaces,
    near_points: &'a [NearPoint],
    numbers: &'a [Vec<u32>],
    batches: &'a [Batch],
}

fn put<T: bytemuck::Pod>(page: &mut [u8], at: usize, list: &[T]) {
    let b: &[u8] = bytemuck::cast_slice(list);
    page[at..at + b.len()].copy_from_slice(b);
}

impl Writer<'_> {
    fn batch(&self, i: &Item) -> Written {
        let b = &self.batches[i.group.batch.unwrap_or_default()];
        let head = size_of::<PageHeader>();
        let at = head + b.runs.len() * size_of::<InstanceRun>();
        let mut bytes = vec![0; PAGE_SIZE];
        let first_group = self.numbers[i.model][i.index];
        put(&mut bytes, 0, &[PageHeader {
            kind: page_kind::INSTANCES,
            version: 1,
            tier: i.tier,
            first_group,
            group_count: 1,
            cluster_count: b.runs.len() as u16,
            cluster_offset: head as u16,
            point_offset: at as u16,
            point_count: b.instances.len() as u16,
            mover: b.mover,
            ..Default::default()
        }]);
        put(&mut bytes, head, &b.runs);
        put(&mut bytes, at, &b.instances);
        Written {
            entry: PageEntry {
                sphere: i.group.sphere.map(|v| v as f32),
                near_page: NONE,
                first_group,
                group_count: 1,
                cluster_count: b.runs.len() as u16,
                point_count: b.instances.len() as u16,
                kind: page_kind::INSTANCES,
                tier: i.tier,
                space: b.runs.first().map_or(0, |r| r.space),
                error: i.group.error,
                ..Default::default()
            },
            bytes,
            near: None,
        }
    }

    fn geometry(&self, list: &[&Item], part: usize) -> Written {
        let mut clusters: Vec<format::Cluster> = Vec::new();
        let mut points: Vec<(Vert, u32)> = Vec::new();
        let mut ghosts: Vec<Vert> = Vec::new();
        let mut triangles: Vec<[u8; 4]> = Vec::new();
        // Points of clusters come first and targets last, so a group's targets move by the
        // number of points on the page before them.
        let total: usize = list
            .iter()
            .flat_map(|i| i.parts[part].clusters.iter().map(|&c| i.group.clusters[c].verts.len()))
            .sum();
        let mut frames = Frames::new(self.surfaces);
        for i in list {
            for &c in &i.parts[part].clusters {
                for v in i.group.clusters[c].verts.iter().chain(&i.group.targets[c]) {
                    frames.add(v);
                }
            }
        }
        for i in list {
            let chosen = &i.parts[part].clusters;
            let mut t = Targets::new(i.group);
            for &c in chosen {
                t.add_cluster(c);
            }
            t.add_ghosts(chosen, self.surfaces);
            let (base, own) = (points.len() as u32, t.points as u32);
            let place = |n: u32| {
                if n < own { base + n } else { (total + ghosts.len()) as u32 + n - own }
            };
            for &c in chosen {
                let cl = &i.group.clusters[c];
                clusters.push(self.cluster(i, c, &frames, points.len(), triangles.len()));
                for (v, to) in cl.verts.iter().zip(&i.group.targets[c]) {
                    let n = t.find(to, self.surfaces).expect("every target was added");
                    points.push((*v, place(n)));
                }
                triangles.extend(cl.tris.iter().map(|t| [t[0], t[1], t[2], 0]));
            }
            ghosts.append(&mut t.ghosts);
        }
        for (k, g) in ghosts.into_iter().enumerate() {
            points.push((g, (total + k) as u32));
        }
        let stored: Vec<Point> = points
            .iter()
            .map(|(v, to)| {
                let mut p = v.point();
                p.set_target(*to);
                p.set_uv(frames.uv(v));
                p
            })
            .collect();
        let head = size_of::<PageHeader>();
        let at_points = head + clusters.len() * size_of::<format::Cluster>();
        let at_tris = at_points + stored.len() * size_of::<Point>();
        let end = at_tris + triangles.len() * 4;
        assert!(end <= PAGE_SIZE, "page of {end} bytes");
        let first = list[0];
        let first_group = self.numbers[first.model][first.index];
        let flags = if first.pinned() { page_flags::PINNED } else { 0 };
        let header = PageHeader {
            kind: page_kind::GEOMETRY,
            version: 1,
            tier: first.tier,
            flags,
            first_group,
            group_count: list.len() as u16,
            cluster_count: clusters.len() as u16,
            cluster_offset: head as u16,
            point_offset: at_points as u16,
            triangle_offset: at_tris as u16,
            point_count: stored.len() as u16,
            triangle_count: triangles.len() as u16,
            mover: -1,
            ..Default::default()
        };
        let mut bytes = vec![0; PAGE_SIZE];
        put(&mut bytes, 0, &[header]);
        put(&mut bytes, head, &clusters);
        put(&mut bytes, at_points, &stored);
        put(&mut bytes, at_tris, &triangles);
        let near = points.iter().any(|p| p.0.near != NONE).then(|| {
            let list: Vec<NearPoint> = points
                .iter()
                .map(|p| match p.0.near {
                    NONE => NearPoint::default(),
                    n => self.near_points[n as usize],
                })
                .collect();
            let mut bytes = vec![0; PAGE_SIZE];
            put(&mut bytes, 0, &[PageHeader {
                kind: page_kind::NEAR,
                cluster_count: 0,
                cluster_offset: 0,
                point_offset: head as u16,
                triangle_offset: 0,
                triangle_count: 0,
                ..header
            }]);
            put(&mut bytes, head, &list);
            bytes
        });
        let spheres: Vec<_> = list.iter().map(|i| i.group.sphere).collect();
        // Models have their own space, so a page of several has no place in the zone.
        let sphere = if first.model == 0 || list.len() == 1 {
            crate::mesh::sphere_around(&spheres)
        } else {
            [0.0; 4]
        };
        Written {
            entry: PageEntry {
                sphere: sphere.map(|v| v as f32),
                near_page: NONE,
                first_group,
                group_count: list.len() as u16,
                cluster_count: clusters.len() as u16,
                point_count: stored.len() as u16,
                triangle_count: triangles.len() as u16,
                kind: page_kind::GEOMETRY,
                tier: first.tier,
                flags,
                space: clusters[0].space,
                error: list.iter().map(|i| i.group.error).fold(0.0, f32::max),
                ..Default::default()
            },
            bytes,
            near,
        }
    }

    fn cluster(
        &self,
        i: &Item,
        c: usize,
        frames: &Frames<'_>,
        first_point: usize,
        first_triangle: usize,
    ) -> format::Cluster {
        let cl = &i.group.clusters[c];
        let s = self.surfaces.list[cl.surface as usize];
        let (sphere, cone) = bounds(cl, &i.group.targets[c], i.grid);
        let numbers = &self.numbers[i.model];
        let frame = frames.get(cl.surface);
        format::Cluster {
            center: [sphere[0], sphere[1], sphere[2]],
            radius: sphere[3],
            origin: i.grid.origin,
            grid_log2: i.grid.log2 as i8,
            uv_log2: [(UV_LOG2 - frame.shift as i32) as i8; 2],
            space: s.space,
            uv_offset: frame.min.map(|v| v as f32 * 2f32.powi(-UV_LOG2)),
            cone: if s.flags & cluster_flags::DOUBLE_SIDED != 0 { [0, 0, 0, 127] } else { cone },
            first_point: first_point as u16,
            first_triangle: first_triangle as u16,
            point_count: cl.verts.len() as u8,
            triangle_count: cl.tris.len() as u8,
            material: s.material,
            group: numbers[i.index],
            source: if cl.source == NONE { NONE } else { numbers[cl.source as usize] },
            flags: s.flags | leaf_slide(cl, &i.group.targets[c], i.group.error) | keeps(&s, cl, &i.group.targets[c]),
        }
    }
}

/// How the UVs of each surface on a page are stored.
struct Frames<'a>(FxHashMap<u32, Frame>, &'a Surfaces);
#[derive(Clone, Copy)]
struct Frame {
    min: [i32; 2],
    max: [i32; 2],
    shift: u32,
}
impl<'a> Frames<'a> {
    fn new(surfaces: &'a Surfaces) -> Self {
        Self(FxHashMap::default(), surfaces)
    }
    fn add(&mut self, v: &Vert) {
        // All baked surfaces share one frame that never changes, since they share targets too.
        if self.1.list[v.surface as usize].material == BAKED {
            return;
        }
        let f = self.0.entry(v.surface).or_insert(Frame { min: v.uv, max: v.uv, shift: 0 });
        for k in 0..2 {
            f.min[k] = f.min[k].min(v.uv[k]);
            f.max[k] = f.max[k].max(v.uv[k]);
            while (f.max[k] as i64 - f.min[k] as i64) >> f.shift > u16::MAX as i64 {
                f.shift += 1;
            }
        }
    }
    fn get(&self, surface: u32) -> Frame {
        self.0.get(&surface).copied().unwrap_or(Frame { min: [0; 2], max: [0; 2], shift: 0 })
    }
    fn uv(&self, v: &Vert) -> [u16; 2] {
        let f = self.get(v.surface);
        [0, 1].map(|k| {
            let d = v.uv[k] as i64 - f.min[k] as i64;
            // Round, but never past the end.
            (((d + ((1 << f.shift) >> 1)) >> f.shift).clamp(0, u16::MAX as i64)) as u16
        })
    }
}

/// `FAR_LOOK`, if any point says so, here or where it ends.
fn keeps(s: &crate::mesh::Surface, c: &Cluster, targets: &[Vert]) -> u32 {
    let bare = s.material == BAKED && s.flags & (cluster_flags::HAS_UV | cluster_flags::LOOSE) == 0;
    if bare && c.verts.iter().chain(targets).any(|v| v.uv[1] != 0) { cluster_flags::FAR_LOOK } else { 0 }
}

/// Only independent leaves scaling about their centres. A crown fitted
/// from the same points is a different kind of morph. Leave it alone.
fn leaf_slide(c: &Cluster, targets: &[Vert], error: f32) -> u32 {
    let Some(first) = c.leaves.first() else { return 0 };
    let n = usize::from(first.verts);
    if !(3..128).contains(&n) || c.source_error * 2.0 > error || c.leaves.iter().any(|l| l.verts != first.verts) {
        return 0;
    }
    let pos = |v: &Vert| DVec3::from_array(v.pos.map(f64::from));
    let mut growth = 0.0f64;
    let mut changed = false;
    for (a, b) in c.verts.chunks_exact(n).zip(targets.chunks_exact(n)) {
        let mid = a.iter().map(pos).sum::<DVec3>() / n as f64;
        if b.iter().all(|p| p.pos == b[0].pos) {
            if pos(&b[0]).distance_squared(mid) > 1.0 { return 0; }
            changed = true;
            continue;
        }
        let mut xx = 0.;
        let mut xy = 0.;
        for (p, q) in a.iter().zip(b) {
            let d = pos(p) - mid;
            xx += d.length_squared();
            xy += d.dot(pos(q) - mid);
        }
        let ratio = xy / xx;
        if !(0.95..16.0).contains(&ratio) || growth > 0. && (ratio - growth).abs() > 0.04 {
            return 0;
        }
        if a.iter().zip(b).any(|(p, q)| mid.lerp(pos(p), ratio).distance_squared(pos(q)) > 2.) {
            return 0;
        }
        growth = ratio;
        changed |= ratio > 1.05;
    }
    if !changed { return 0; }
    (n as u32) << 8 | ((growth * 4096.).round().min(65535.) as u32) << 16
}

/// Sphere and facing cone that hold at every morph weight.
fn bounds(c: &Cluster, targets: &[Vert], grid: Grid) -> ([f32; 4], [i8; 4]) {
    let own: Vec<DVec3> = c.verts.iter().map(|v| grid.decode(v.pos)).collect();
    let to: Vec<DVec3> = targets.iter().map(|v| grid.decode(v.pos)).collect();
    let list: Vec<[f64; 4]> = own.iter().chain(&to).map(|p| [p.x, p.y, p.z, 0.0]).collect();
    let mut s = crate::mesh::sphere_around(&list);
    // The zone file writes the middle within the box round a cluster's own points, or gives it one point more where they
    // all slide to one side. A full cluster has no room for that, and would get other lamps there than here.
    if c.verts.len() == format::MAX_CLUSTER_POINTS {
        let (lo, hi) = own.iter().fold((DVec3::MAX, DVec3::MIN), |(lo, hi), p| (lo.min(*p), hi.max(*p)));
        let at = DVec3::new(s[0], s[1], s[2]);
        let inside = at.clamp(lo, hi);
        if inside != at {
            s = [inside.x, inside.y, inside.z, own.iter().chain(&to).map(|p| p.distance(inside)).fold(0.0, f64::max)];
        }
    }
    let sphere = [s[0] as f32, s[1] as f32, s[2] as f32, (s[3] * 1.00001 + 1e-4) as f32];
    let mut normals = Vec::with_capacity(c.tris.len() * 5);
    for t in &c.tris {
        for w in [0.0, 0.25, 0.5, 0.75, 1.0] {
            let p = t.map(|v| own[v as usize].lerp(to[v as usize], w));
            let n = (p[1] - p[0]).cross(p[2] - p[0]);
            if n.length() > 1e-9 {
                normals.push(n.normalize());
            }
        }
    }
    const NEVER_HIDE: [i8; 4] = [0, 0, 0, 127];
    let axis = normals.iter().sum::<DVec3>().normalize_or_zero();
    if axis == DVec3::ZERO {
        return (sphere, NEVER_HIDE);
    }
    // Round the axis first, then measure against what is stored.
    let stored = (axis * 127.0).round();
    let axis = stored.normalize();
    let least = normals.iter().map(|n| n.dot(axis)).fold(1.0, f64::min);
    if least <= 0.15 {
        return (sphere, NEVER_HIDE);
    }
    // Weights in between can lean a little further than the ones looked at.
    let cutoff = ((1.0 - least * least).sqrt() + 0.03) * 127.0 / (stored.length() / 127.0).min(1.0);
    if cutoff.ceil() >= 127.0 {
        return (sphere, NEVER_HIDE);
    }
    let a: Vec3 = stored.as_vec3();
    (sphere, [a.x as i8, a.y as i8, a.z as i8, cutoff.ceil() as i8])
}

pub fn pinned_pages(pages: &[PageEntry]) -> usize {
    pages.iter().filter(|p| p.flags & page_flags::PINNED != 0).count()
}

pub(crate) fn crown_fits(g: &GroupOut, surfaces: &Surfaces) -> bool {
    split(g, surfaces).len() <= stream::meta::MAX_PAGES
}

pub(crate) fn model_pages(g: &GroupOut, surfaces: &Surfaces) -> usize {
    split(g, surfaces).len()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// All points slide 40 m to one side. With 63 of them the ball is the least one, and the zone file adds a point at its
    /// middle. With 64 there is no room for one, so the middle has to lie among the points.
    #[test]
    fn a_full_clusters_ball_has_its_middle_among_its_points() {
        let grid = Grid { origin: [0.0; 3], log2: 4 };
        let vert = |x: u32, y: u32, z: u32| Vert { pos: [x, y, z], uv: [0; 2], color: [0; 4], normal: [0; 2], light: [0; 2], near: NONE, surface: 0 };
        for n in [63, 64] {
            let own: Vec<Vert> = (0..n).map(|i| vert(i % 8 * 16, i / 8 * 16, 0)).collect();
            let to: Vec<Vert> = (0..n).map(|i| vert(i % 8 * 16, i / 8 * 16, 640)).collect();
            let c = Cluster { verts: own.clone(), tris: vec![[0, 1, 8]], surface: 0, source: NONE, source_error: 0.0, source_sphere: [0.0; 4], own_error: 0.0, leaves: vec![], crown: false };
            let ([x, y, z, r], _) = bounds(&c, &to, grid);
            assert_eq!(z == 0.0, n == 64, "{n} points: the middle is {z} m from them");
            for v in own.iter().chain(&to) {
                assert!(grid.decode(v.pos).as_vec3().distance(Vec3::new(x, y, z)) <= r, "{n} points: one is outside");
            }
        }
    }
}
