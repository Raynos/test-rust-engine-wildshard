//! One new zone from a cooked one. What moves, moves as a function of where it is, so points
//! that lie together stay together and no crack can open.

use crate::pictures::{Curve, vary_tile};
use crate::{Fallible, Rng, mix, shaders, solid};
use bytemuck::{cast_slice, cast_slice_mut};
use format::codec::filter_page;
use format::field::Fields;
use format::point::{COORD_MAX, Point};
use format::write::{PackedSegment, ShardParts};
use format::*;
use rayon::prelude::*;
use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

type V3 = [f64; 3];
fn v3(a: [f32; 3]) -> V3 {
    a.map(f64::from)
}
fn f3(a: V3) -> [f32; 3] {
    a.map(|v| v as f32)
}
fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: V3, b: V3) -> V3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn far(a: V3, b: V3) -> f64 {
    dot(sub(a, b), sub(a, b)).sqrt()
}

/// Moves a point by nought or one step along each axis. How far along one axis depends only on
/// the other two, so two points never land on the same spot: the cook's proof, which knows
/// points by their places, would see one point that comes apart. Nothing steps to a place
/// that `keep` names.
fn shake(seed: u64, mut q: [u32; 3], keep: impl Fn(usize, u32) -> bool) -> [u32; 3] {
    for k in 0..3 {
        if keep(k, q[k] + 1) {
            continue;
        }
        let others = q[(k + 1) % 3] as u64 | (q[(k + 2) % 3] as u64) << 18 | (k as u64) << 36;
        q[k] = (q[k] + (mix(seed, others) >> 20 & 1) as u32).min(COORD_MAX);
    }
    q
}

/// The grid of a model's points, and how each moves: by nought or one step along each axis,
/// drawn from where it is. Two steps are what the cook allows for rounding, so every error
/// stays as promised. A larger bend would break that: long triangles can't follow it.
struct Grid {
    origin: V3,
    step: f64,
    seed: u64,
    /// The zone's own shape stays exactly as it is along its border, where neighbours meet it,
    /// and along the line where its land meets the road ring: the cook's proof only sees what
    /// lies on these lines to the last digit.
    zone: bool,
    /// Where the points near those lines went, and from where. Beside a line that keeps still,
    /// two points could still meet.
    went: Mutex<HashMap<[u32; 3], [u32; 3]>>,
    met: AtomicBool,
}
/// Where the zone's land ends and the road ring begins.
const LAND: f64 = 250.0;
impl Grid {
    fn metres(&self, q: [u32; 3]) -> V3 {
        [0, 1, 2].map(|k| self.origin[k] + q[k] as f64 * self.step)
    }
    fn place(&self, q: [u32; 3]) -> [u32; 3] {
        if !self.zone {
            return shake(self.seed, q, |_, _| false);
        }
        let at = |k: usize, v: u32| (self.origin[k] + v as f64 * self.step).abs();
        let line = |k: usize, v: u32| k != 1 && at(k, v) == LAND;
        let reach = at(0, q[0]).max(at(2, q[2]));
        let to = if reach > 281.24 || line(0, q[0]) || line(2, q[2]) { q } else { shake(self.seed, q, line) };
        let near = |k: usize| (at(k, q[k]) - LAND).abs() < 4.0 * self.step;
        if near(0) || near(2) || (reach - 281.24).abs() < 4.0 * self.step {
            let before = self.went.lock().unwrap().insert(to, q);
            if before.is_some_and(|b| b != q) {
                self.met.store(true, Ordering::Relaxed);
            }
        }
        to
    }
}

/// Other colours, and other last digits of everything one can't see.
struct Look {
    seed: u64,
    /// What linear colour is multiplied by.
    gain: V3,
    root: [[u8; 256]; 3],
    normal: [[i8; 256]; 2],
    light: [[u8; 256]; 2],
}
impl Look {
    fn new(r: &mut Rng) -> Self {
        let gain = [r.range(0.78, 1.16), r.range(0.82, 1.12), r.range(0.76, 1.18)];
        let seed = r.draw();
        let shake = |k: u64, v: usize, by: i64| (mix(seed ^ k, v as u64) % (2 * by as u64 + 1)) as i64 - by;
        let root = |k: usize| std::array::from_fn(|v| (v as f64 * gain[k].sqrt()).round().min(255.0) as u8);
        let normal = |k: u64| {
            std::array::from_fn(|v| (v as u8 as i8 as i64 + shake(10 + k, v, 1)).clamp(-127, 127) as i8)
        };
        let light = |k: u64| std::array::from_fn(|v| (v as i64 + shake(20 + k, v, 2)).clamp(0, 255) as u8);
        Self {
            seed,
            gain,
            root: [root(0), root(1), root(2)],
            normal: [normal(0), normal(1)],
            light: [light(0), light(1)],
        }
    }
    fn point(&self, p: &mut Point) {
        let c = p.color();
        let c = [0, 1, 2, 3].map(|k| if k < 3 { self.root[k][c[k] as usize] } else { c[k] });
        p.set_color(c);
        let n = p.normal();
        p.set_normal([0, 1].map(|k| self.normal[k][n[k] as u8 as usize]));
        let l = p.light();
        p.set_light([0, 1].map(|k| self.light[k][l[k] as usize]));
        p.set_uv(p.uv().map(|v| {
            let shake = (mix(self.seed, v as u64) % 5) as i32 - 2;
            (v as i32 + shake).clamp(0, 65535) as u16
        }));
    }
    fn gains(&self, c: &mut [f32]) {
        for (v, g) in c.iter_mut().zip(self.gain) {
            *v *= g as f32;
        }
    }
    fn half(&self, v: &mut u16, k: u64) {
        if *v & 0x7fff != 0 && *v & 0x7c00 != 0x7c00 {
            *v ^= 1 + (mix(self.seed ^ k, *v as u64) % 7) as u16;
        }
    }
    fn near(&self, p: &mut NearPoint) {
        for k in 0..4 {
            self.half(&mut p.color[k], k as u64);
            self.half(&mut p.extra[k], 4 + k as u64);
        }
    }
    fn float(&self, v: &mut f32) {
        if *v != 0.0 && v.is_finite() {
            let shake = (mix(self.seed, v.to_bits() as u64) % 199) as f32 / 99.0 - 1.0;
            *v *= 1.0 + 1e-6 * (shake + 1.01);
        }
    }
}

fn half_to_f64(h: u16) -> f64 {
    let (e, m) = ((h >> 10) & 31, (h & 1023) as f64);
    let v = match e {
        0 => m * 2f64.powi(-24),
        _ => (1.0 + m / 1024.0) * 2f64.powi(e as i32 - 15),
    };
    if h >> 15 == 1 { -v } else { v }
}

/// Sphere and facing cone that hold at every morph weight, made as the cook makes them.
fn bounds(own: &[V3], to: &[V3], tris: &[[u8; 4]]) -> ([f64; 4], [i8; 4]) {
    let (mut lo, mut hi) = ([f64::MAX; 3], [f64::MIN; 3]);
    for p in own.iter().chain(to) {
        for k in 0..3 {
            lo[k] = lo[k].min(p[k]);
            hi[k] = hi[k].max(p[k]);
        }
    }
    let c = v3(f3([0, 1, 2].map(|k| (lo[k] + hi[k]) / 2.0)));
    let r = own.iter().chain(to).map(|p| far(*p, c)).fold(0.0, f64::max);
    let sphere = [c[0], c[1], c[2], r * 1.00001 + 1e-4];
    const NEVER_HIDE: [i8; 4] = [0, 0, 0, 127];
    let mut normals: Vec<V3> = Vec::with_capacity(tris.len() * 5);
    let mut sum = [0.0; 3];
    for t in tris {
        for w in [0.0, 0.25, 0.5, 0.75, 1.0] {
            let p = [t[0], t[1], t[2]].map(|v| {
                let (a, b) = (own[v as usize], to[v as usize]);
                [0, 1, 2].map(|k| a[k] + (b[k] - a[k]) * w)
            });
            let n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
            let len = dot(n, n).sqrt();
            if len > 1e-9 {
                let n = n.map(|v| v / len);
                sum = [sum[0] + n[0], sum[1] + n[1], sum[2] + n[2]];
                normals.push(n);
            }
        }
    }
    let len = dot(sum, sum).sqrt();
    if len < 1e-9 {
        return (sphere, NEVER_HIDE);
    }
    let stored = sum.map(|v| (v / len * 127.0).round());
    let long = dot(stored, stored).sqrt();
    let axis = stored.map(|v| v / long);
    let least = normals.iter().map(|n| dot(*n, axis)).fold(1.0, f64::min);
    if least <= 0.15 {
        return (sphere, NEVER_HIDE);
    }
    let cutoff = ((1.0 - least * least).sqrt() + 0.03) * 127.0 / (long / 127.0).min(1.0);
    if cutoff.ceil() >= 127.0 {
        return (sphere, NEVER_HIDE);
    }
    (sphere, [stored[0] as i8, stored[1] as i8, stored[2] as i8, cutoff.ceil() as i8])
}

/// A sphere about a given middle that grows until it holds all it is shown.
#[derive(Clone, Copy)]
struct Ball {
    c: V3,
    r: f64,
}
impl Ball {
    fn about(c: V3) -> Self {
        Self { c: v3(f3(c)), r: 0.0 }
    }
    fn hold(&mut self, c: V3, r: f64) {
        self.r = self.r.max(far(self.c, c) + r);
    }
    fn hold_ball(&mut self, s: [f32; 4]) {
        let (c, r) = ball(s);
        self.hold(c, r);
    }
    fn stored(self) -> [f32; 4] {
        let c = f3(self.c);
        [c[0], c[1], c[2], (self.r * 1.00001 + 1e-4) as f32]
    }
}
fn ball(s: [f32; 4]) -> (V3, f64) {
    (v3([s[0], s[1], s[2]]), s[3] as f64)
}

/// A group, and a sphere that it has to hold.
type Hold = (u32, V3, f64);

/// Everything the workers need to change one page.
struct Pages<'a> {
    look: &'a Look,
    grids: &'a [Grid],
    /// The model of each group.
    model_of: &'a [u16],
    /// How far each model reaches from its origin.
    reach: &'a [f64],
    /// For each geometry page, which old point each new one is.
    orders: &'a [Vec<u16>],
}

/// Another order for a page's points: neighbours in a cluster change places here and there.
/// Without this, what each point morphs to would be numbered the same in every variant.
fn order(page: &[u8], seed: u64) -> Result<Vec<u16>, Error> {
    let p = Page::parse(page)?;
    let mut out: Vec<u16> = (0..p.header.point_count).collect();
    let mut r = Rng(mix(seed, p.header.page as u64));
    // After the clusters' own points come those that others only morph to.
    let tail = p.clusters.iter().map(|c| c.first_point as usize + c.point_count as usize).max().unwrap_or(0);
    let own = p.clusters.iter().map(|c| {
        // Leaves that all scale alike are counted off: this many points to a leaf.
        let leaf = if c.flags & cluster_flags::LOOSE != 0 { (c.flags >> 8 & 127) as usize } else { 0 };
        (c.first_point as usize, c.first_point as usize + c.point_count as usize, leaf)
    });
    for (start, end, leaf) in own.chain([(tail, out.len(), 0)]) {
        let mut i = start;
        while i + 1 < end {
            let apart = leaf > 0 && (i - start) / leaf != (i + 1 - start) / leaf;
            if !apart && r.below(3) == 0 {
                out.swap(i, i + 1);
                i += 1;
            }
            i += 1;
        }
    }
    Ok(out)
}
impl Pages<'_> {
    fn geometry(&self, page: &mut [u8]) -> Result<Vec<Hold>, Error> {
        let p = Page::parse(page)?;
        let head = *p.header;
        let (mut clusters, mut tris) = (p.clusters.to_vec(), p.triangles.to_vec());
        let order = &self.orders[head.page as usize];
        let old: Vec<Point> = order.iter().map(|&i| p.points[i as usize]).collect();
        let mut points = old.clone();
        let mut now = vec![0u16; order.len()];
        order.iter().enumerate().for_each(|(new, &i)| now[i as usize] = new as u16);
        let mut out = Vec::new();
        // Points in no cluster are there for others to morph to, and move with the model of those.
        const OWN: u32 = u32::MAX;
        let mut spare: Vec<Option<u32>> = vec![None; points.len()];
        for c in &clusters {
            let model = self.model_of[c.group as usize] as u32;
            let own = c.first_point as usize..c.first_point as usize + c.point_count as usize;
            for q in &old[own.clone()] {
                let target = &mut spare[now[q.target() as usize] as usize];
                if target.is_some_and(|m| m != OWN && m != model) {
                    return Err(Error::Bad("a morph target of two models"));
                }
                target.get_or_insert(model);
            }
            spare[own].fill(Some(OWN));
        }
        for c in &mut clusters {
            let g = &self.grids[self.model_of[c.group as usize] as usize];
            let own = c.first_point as usize..c.first_point as usize + c.point_count as usize;
            let to: Vec<V3> = old[own.clone()]
                .iter()
                .map(|q| g.metres(g.place(p.points[q.target() as usize].pos())))
                .collect();
            for q in &mut points[own.clone()] {
                q.set_pos(g.place(q.pos()));
                q.set_target(now[q.target() as usize] as u32);
                self.look.point(q);
            }
            let at: Vec<V3> = points[own].iter().map(|q| g.metres(q.pos())).collect();
            // Another corner first: the same triangle, facing the same way.
            let first = c.first_triangle as usize;
            let mine = &mut tris[first..first + c.triangle_count as usize];
            for (i, t) in mine.iter_mut().enumerate() {
                let turn = mix(self.look.seed ^ (head.page as u64) << 20, (first + i) as u64) % 3;
                t[..3]
                    .iter_mut()
                    .for_each(|v| *v = (now[c.first_point as usize + *v as usize] - c.first_point) as u8);
                t[..3].rotate_left(turn as usize);
            }
            let (sphere, cone) = bounds(&at, &to, mine);
            c.center = f3([sphere[0], sphere[1], sphere[2]]);
            c.radius = sphere[3] as f32;
            if c.cone[3] != 127 {
                c.cone = cone;
            }
            for (k, v) in c.uv_offset.iter_mut().enumerate() {
                self.look.float(v);
                // Without this, a cluster with no shift and no cone would keep 48 bytes in a row.
                if *v == 0.0 {
                    let draw = mix(self.look.seed ^ head.page as u64, (first * 2 + k) as u64) % 1000;
                    *v = 1e-9 * (draw + 1) as f32;
                }
            }
            out.push((c.group, v3(c.center), sphere[3]));
        }
        for (q, model) in points.iter_mut().zip(spare) {
            let Some(model) = model.filter(|m| *m != OWN) else {
                continue;
            };
            let g = &self.grids[model as usize];
            q.set_pos(g.place(q.pos()));
            q.set_target(now[q.target() as usize] as u32);
            self.look.point(q);
        }
        let mut put = |at: u16, bytes: &[u8]| {
            page[at as usize..at as usize + bytes.len()].copy_from_slice(bytes);
        };
        put(head.cluster_offset, cast_slice(&clusters));
        put(head.point_offset, cast_slice(&points));
        put(head.triangle_offset, cast_slice(&tris));
        Ok(out)
    }

    /// `of` is the geometry page it belongs to.
    fn near(&self, page: &mut [u8], of: u32) -> Result<(), Error> {
        let h = *Page::header(page)?;
        let at = h.point_offset as usize;
        let list: &mut [NearPoint] = cast_slice_mut(&mut page[at..at + h.point_count as usize * 16]);
        let old = list.to_vec();
        for (p, &from) in list.iter_mut().zip(&self.orders[of as usize]) {
            *p = old[from as usize];
            self.look.near(p);
        }
        Ok(())
    }

    fn placements(&self, page: &mut [u8]) -> Result<Vec<Hold>, Error> {
        let (runs, list) = Page::parse_instances(page)?;
        let (runs, mut list) = (runs.to_vec(), list.to_vec());
        let h = *Page::header(page)?;
        if h.group_count != 1 {
            return Err(Error::Bad("a page of placements with several groups"));
        }
        let mut out = Vec::new();
        for run in &runs {
            for i in &mut list[run.first as usize..run.first as usize + run.count as usize] {
                i.pos.iter_mut().for_each(|v| self.look.float(v));
                for k in 0..3 {
                    self.look.half(&mut i.scale[k], 30 + k as u64);
                    let shake = (mix(self.look.seed, i.rot[k] as u16 as u64) % 5) as i16 - 2;
                    i.rot[k] = i.rot[k].clamp(-32700, 32700) + shake;
                }
                i.light = [0, 1].map(|k| self.look.light[k][i.light[k] as usize]);
                let most = i.scale.map(|v| half_to_f64(v).abs()).into_iter().fold(0.0, f64::max);
                if h.mover < 0 {
                    let reach = self.reach[run.model as usize] * most;
                    out.push((h.first_group, v3(i.pos), reach));
                }
            }
        }
        let at = h.point_offset as usize;
        page[at..at + list.len() * 32].copy_from_slice(cast_slice(&list));
        Ok(out)
    }
}

/// Fields of plants: every plant stands elsewhere, on a map whose numbers are a little off.
fn fields(s: &Shard, look: &Look, r: &mut Rng, level: i32) -> Result<Vec<u8>, Error> {
    let (materials, spaces) = (s.materials.len() as u32, s.spaces.len() as u32);
    let f = Fields::parse(s.fields, materials, spaces)?;
    if f.rows.is_empty() {
        return Ok(Vec::new());
    }
    let mut pages = f.unpack_pages(materials, spaces)?;
    for page in pages.as_chunks_mut::<PAGE_SIZE>().0 {
        let h = *Page::header(page)?;
        let at = h.point_offset as usize;
        if h.kind == page_kind::NEAR {
            let list: &mut [NearPoint] = cast_slice_mut(&mut page[at..at + h.point_count as usize * 16]);
            list.iter_mut().for_each(|p| look.near(p));
            continue;
        }
        let list: &mut [Point] = cast_slice_mut(&mut page[at..at + h.point_count as usize * 20]);
        for p in list {
            let q = p.pos();
            p.set_pos(shake(look.seed, q, |_, _| false));
            look.point(p);
        }
        let at = h.cluster_offset as usize;
        let list: &mut [Cluster] = cast_slice_mut(&mut page[at..at + h.cluster_count as usize * 64]);
        list.iter_mut().for_each(|c| c.radius += 2.0 * 2f32.powi(-c.grid_log2 as i32));
    }
    let mut rows = f.rows.to_vec();
    let mut shapes = f.shapes.to_vec();
    shapes.iter_mut().for_each(|s| s.radius *= 1.001);
    let mut maps = Vec::new();
    for (i, row) in rows.iter_mut().enumerate() {
        let mut map = f.unpack_map(i)?;
        let seed = r.draw();
        for (k, v) in map.iter_mut().enumerate() {
            let h = mix(seed, k as u64);
            v.height = v.height.saturating_add((h & 3) as u16);
            // Bare ground stays bare.
            if v.density > 0 {
                v.density = (v.density as i32 + (h >> 8) as i32 % 5 - 2).clamp(1, 255) as u8;
            }
            v.tall = (v.tall as i32 + (h >> 16 & 7) as i32 - 3).clamp(0, 255) as u8;
            v.tint = [0, 1, 2]
                .map(|c| (v.tint[c] as i32 + (h >> (24 + 4 * c) & 3) as i32 - 1).clamp(0, 255) as u8);
        }
        row.seed = r.draw() as u32;
        maps.push(map);
    }
    let zstd = |b: &[u8]| zstd::bulk::compress(b, level).expect("zstd into memory");
    let out = format::field::write(&rows, &shapes, &pages, &maps, zstd);
    Fields::parse(&out, materials, spaces)?.unpack_pages(materials, spaces)?;
    Ok(out)
}

pub fn vary(file: &[u8], name: &str, variant: u64, level: i32) -> Fallible<Vec<u8>> {
    let say = |e: Error| format!("{e:?}");
    let s = Shard::parse(file).map_err(say)?;
    let h = *s.root.header;
    if s.root.count(tag::COLL, 0) > 0 {
        return Err("it has colliders, which this tool can't change".into());
    }
    let mut start = [0; 8];
    start.copy_from_slice(&h.root_hash[..8]);
    let mut r = Rng(mix(u64::from_le_bytes(start), variant + 1));
    let look = Look::new(&mut r);
    let t = &s.tables;

    // A sphere about a middle some micrometres off, still to grow until it holds everything.
    let nudged = |sphere: [f32; 4]| {
        let mut c = [sphere[0], sphere[1], sphere[2]];
        c.iter_mut().for_each(|v| look.float(v));
        Ball::about(v3(c))
    };
    let mut grids = Vec::new();
    for (i, m) in t.models.iter().enumerate() {
        let step = 2f64.powi(-m.grid_log2);
        grids.push(Grid {
            origin: v3(m.origin),
            step,
            seed: r.draw(),
            zone: i == 0,
            went: Default::default(),
            met: Default::default(),
        });
    }

    // ---- pages ----
    let mut pages = s.decode_all_pages().map_err(say)?;
    let mut groups: Vec<Group> = t.groups.iter().copied().collect();
    let mut table: Vec<PageEntry> = t.pages.iter().copied().collect();
    let model_of: Vec<u16> = groups.iter().map(|g| g.model).collect();
    let reach: Vec<f64> = t
        .models
        .iter()
        .map(|m| {
            let (c, r) = ball(m.sphere);
            far(c, [0.0; 3]) + r
        })
        .collect();
    let seed = r.draw();
    let orders: Vec<Vec<u16>> = pages
        .as_chunks::<PAGE_SIZE>()
        .0
        .iter()
        .zip(&table)
        .map(|(p, e)| if e.kind == page_kind::GEOMETRY { order(p, seed) } else { Ok(Vec::new()) })
        .collect::<Result<_, _>>()
        .map_err(say)?;
    let work = Pages { look: &look, grids: &grids, model_of: &model_of, reach: &reach, orders: &orders };
    let holds: Vec<Result<Vec<Hold>, Error>> = pages
        .as_chunks_mut::<PAGE_SIZE>()
        .0
        .par_iter_mut()
        .zip(&table)
        .map(|(page, entry)| match entry.kind {
            page_kind::GEOMETRY => work.geometry(page),
            page_kind::NEAR => work.near(page, entry.first_group).map(|()| Vec::new()),
            _ => work.placements(page),
        })
        .collect();

    // ---- spheres, from the finest groups up ----
    let mut balls: Vec<Ball> = groups
        .iter()
        .map(|g| {
            let mut b = nudged(g.sphere);
            // What movers carry isn't looked at above, so its sphere never shrinks.
            if g.flags & group_flags::BATCH != 0 {
                b.r = g.sphere[3] as f64;
            }
            b
        })
        .collect();
    for list in holds {
        for (g, c, r) in list.map_err(say)? {
            balls[g as usize].hold(c, r);
        }
    }
    for i in (0..groups.len()).rev() {
        let old = groups[i];
        for &c in t.children(&old) {
            if groups[c as usize].model == old.model {
                let child = balls[c as usize];
                balls[i].hold(child.c, child.r * 1.00001 + 1e-4);
            }
        }
        groups[i].sphere = balls[i].stored();
        groups[i].own_error *= 1.0 + r.range(0.0, 1e-4) as f32;
    }
    for p in table.iter_mut().filter(|p| p.kind != page_kind::NEAR) {
        let first = p.first_group as usize;
        let mut b = nudged(p.sphere);
        groups[first..first + p.group_count as usize].iter().for_each(|g| b.hold_ball(g.sphere));
        p.sphere = b.stored();
    }
    for i in 0..table.len() {
        if table[i].kind == page_kind::NEAR {
            table[i].sphere = table[table[i].first_group as usize].sphere;
        }
    }
    let names = r.draw();
    let rename = |n: &mut u32| *n = mix(names, *n as u64) as u32;
    let mut models = t.models.to_vec();
    for (i, m) in models.iter_mut().enumerate() {
        let mut b = nudged(m.sphere);
        t.roots(&t.models[i]).iter().for_each(|&g| b.hold_ball(groups[g as usize].sphere));
        m.sphere = b.stored();
        rename(&mut m.name);
    }
    let old: Vec<Segment> = t.segments.iter().copied().collect();
    let segments = pack_all(&old, &pages, codec_id::FILTER_ZSTD, level)?;

    // ---- pictures ----
    let mut tiles = s.decode_all_tiles().map_err(say)?;
    let mut curves: Vec<Option<Curve>> = vec![None; tiles.len() / PAGE_SIZE];
    for (i, x) in s.textures.iter().enumerate() {
        // The ground's picture stands for the points' colours, so it has to follow them.
        let curve = if s.ground.is_some_and(|g| g.texture == i as u32) {
            Curve::new(&mut r, look.gain.map(|g| g.powf(1.0 / 2.2)), 1.0)
        } else {
            Curve::new(&mut r, [1.0; 3], if x.flags & 1 == 1 { 6.0 } else { 3.0 })
        };
        let mips = x.layers as usize * x.mips as usize;
        for m in &s.texture_mips[x.first_mip as usize..][..mips] {
            for tile in m.first_tile..m.first_tile + m.tiles_x as u32 * m.tiles_y as u32 {
                curves[tile as usize].get_or_insert(curve);
            }
        }
    }
    let other: usize = tiles
        .as_chunks_mut::<PAGE_SIZE>()
        .0
        .par_iter_mut()
        .zip(&curves)
        .map(|(tile, c)| c.as_ref().map_or(0, |c| vary_tile(tile, c)))
        .sum();
    if other > 0 {
        return Err(format!("{other} picture blocks aren't of the cook's two kinds"));
    }
    let tile_segments = pack_all(s.tile_segments, &tiles, codec_id::ZSTD, level)?;

    // ---- the rest ----
    let code = shaders::vary(s.wgsl, s.shader_groups, s.shader_functions, &mut r, look.gain)?;
    let mut parts = ShardParts {
        header: h,
        far: Some(Box::new(*s.far)),
        models,
        groups,
        edges: t.edges.iter().copied().collect(),
        far_edges: h.far_edges,
        pages: table,
        segments,
        tile_segments,
        spaces: s.spaces.to_vec(),
        grades: s.grades.to_vec(),
        openings: s.openings.to_vec(),
        materials: s.materials.to_vec(),
        shader_groups: code.groups,
        shader_functions: code.functions,
        wgsl: code.text,
        textures: s.textures.to_vec(),
        texture_mips: s.texture_mips.to_vec(),
        ground: s.ground.copied(),
        movers: s.movers.to_vec(),
        clip_keys: s.clip_keys.to_vec(),
        lights: s.lights.to_vec(),
        live: s.live.to_vec(),
        spawns: s.spawns.to_vec(),
        rides: s.rides.to_vec(),
        routes: s.routes.to_vec(),
        route_points: s.route_points.to_vec(),
        fields: fields(&s, &look, &mut r, level).map_err(say)?,
        ..Default::default()
    };
    parts.header.zone_id = hash16(name.as_bytes());
    parts.header.seed = r.draw() as u32;
    if let Some(f) = &mut parts.far {
        // The coarsest group turns into exactly this shape, so both must move alike.
        if f.header.origin != t.models[0].origin || f.header.grid_log2 != t.models[0].grid_log2 {
            return Err("the far record isn't on the zone's own grid".into());
        }
        let g = &grids[0];
        let mut b = nudged(f.header.sphere);
        for p in &mut f.points[..f.header.point_count as usize] {
            p.set_pos(g.place(p.pos()));
            look.point(p);
            b.hold(g.metres(p.pos()), 0.0);
        }
        f.header.sphere = b.stored();
        look.gains(&mut f.header.average);
    }
    for s in &mut parts.spaces {
        // Another sky, haze and sunlight. The sun stays, since its shadows are in the points.
        let list = [
            (&mut s.sun_col, 0.1),
            (&mut s.sky_zenith, 0.3),
            (&mut s.sky_horizon, 0.2),
            (&mut s.sky_ground, 0.2),
            (&mut s.amb_up, 0.12),
            (&mut s.amb_down, 0.12),
            (&mut s.fog, 0.2),
            (&mut s.halo, 0.2),
        ];
        for (c, by) in list {
            c[..3].iter_mut().for_each(|v| *v *= r.range(1.0 - by, 1.0 + by) as f32);
        }
        rename(&mut s.name);
    }
    for c in parts.grades.iter_mut().flat_map(|g| &mut g.0) {
        for (k, v) in c[..3].iter_mut().enumerate() {
            let shake = (mix(look.seed ^ k as u64, *v as u64) % 3) as i32 - 1;
            *v = (*v as i32 + shake).clamp(0, 255) as u8;
        }
    }
    for m in &mut parts.materials {
        if m.kind == 0 {
            look.gains(&mut m.color);
            look.gains(&mut m.emissive);
        } else {
            m.color.iter_mut().chain(&mut m.emissive).for_each(|v| look.float(v));
        }
        m.params.iter_mut().flatten().for_each(|v| look.float(v));
        look.float(&mut m.rough);
        look.float(&mut m.metal);
        rename(&mut m.name);
    }
    for x in &mut parts.textures {
        rename(&mut x.name);
        x.average.iter_mut().for_each(|v| look.float(v));
    }
    if let Some(g) = &mut parts.ground {
        look.gains(&mut g.average);
        look.gains(&mut g.light);
        look.float(&mut g.share);
    }
    parts.openings.iter_mut().flat_map(|o| &mut o.quad).flatten().for_each(|v| look.float(v));
    for m in &mut parts.movers {
        rename(&mut m.name);
        // The keys' last digits change too.
        m.swept_min.iter_mut().for_each(|v| *v -= 0.1);
        m.swept_max.iter_mut().for_each(|v| *v += 0.1);
        let keys = m.first_key as usize..(m.first_key + m.key_count) as usize;
        for k in &mut parts.clip_keys[keys] {
            k.pos.iter_mut().for_each(|v| look.float(v));
        }
    }
    for l in &mut parts.lights {
        l.pos.iter_mut().for_each(|v| look.float(v));
        look.gains(&mut l.color);
    }
    parts.live.iter_mut().for_each(|l| look.float(&mut l.value));
    parts.spawns.iter_mut().flat_map(|p| &mut p.pos).for_each(|v| look.float(v));
    parts.rides.iter_mut().flat_map(|p| &mut p.pos).for_each(|v| look.float(v));
    parts.route_points.iter_mut().flat_map(|p| &mut p.pos).for_each(|v| look.float(v));

    (parts.solid, parts.solid_pages) = solid::vary(s.solid, s.solid_pages, r.draw(), level)?;

    let out = parts.write().map_err(say)?;
    if grids[0].met.load(Ordering::Relaxed) {
        return Err(
            "two points beside a line that keeps still landed on one spot: take another variant number"
                .into(),
        );
    }
    verify(&out)?;
    Ok(out)
}

/// Packs pages or tiles into segments cut where they were cut before.
fn pack_all(old: &[Segment], raw: &[u8], codec: u8, level: i32) -> Fallible<Vec<PackedSegment>> {
    let one = |g: &Segment| {
        let from = g.first_page as usize * PAGE_SIZE;
        let raw = &raw[from..from + g.raw as usize];
        let mut filtered = Vec::new();
        if codec == codec_id::FILTER_ZSTD {
            raw.as_chunks::<PAGE_SIZE>().0.iter().for_each(|p| filter_page(p, &mut filtered));
        }
        let from = if filtered.is_empty() { raw } else { &filtered };
        let stored = zstd::bulk::compress(from, level).map_err(|e| e.to_string())?;
        Ok(PackedSegment { stored, codec, page_count: g.page_count, tier: g.tier })
    };
    old.par_iter().map(one).collect()
}

/// Reads the file as the page would, and every page of it.
fn verify(file: &[u8]) -> Fallible<()> {
    let s = Shard::parse(file).map_err(|e| format!("the new file: {e:?}"))?;
    let h = s.root.header;
    let limits = PageLimits {
        groups: h.group_count,
        materials: s.materials.len() as u32,
        spaces: s.spaces.len() as u32,
        models: h.model_count,
        movers: s.movers.len() as u32,
    };
    let pages = s.decode_all_pages().map_err(|e| format!("the new pages: {e:?}"))?;
    let list = pages.as_chunks::<PAGE_SIZE>().0;
    for (i, (page, entry)) in list.iter().zip(s.tables.pages.iter()).enumerate() {
        check_page(page, i as u32, entry, &limits).map_err(|e| format!("new page {i}: {e:?}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_two_points_meet() {
        let mut seen = std::collections::HashSet::new();
        for i in 0..64u32 * 64 * 64 {
            let q = [1000 + i % 64, 2000 + i / 64 % 64, 3000 + i / 4096];
            let to = shake(9, q, |_, _| false);
            assert!((0..3).all(|k| to[k] - q[k] <= 1));
            assert!(seen.insert(to), "{q:?} lands on another point");
        }
    }

    #[test]
    fn the_line_of_the_land_keeps_still() {
        let g = Grid {
            origin: [-512.0; 3],
            step: 1.0 / 256.0,
            seed: 5,
            zone: true,
            went: Default::default(),
            met: Default::default(),
        };
        let line = ((512.0 + LAND) * 256.0) as u32;
        for i in 0..4096 {
            let q = [line, 90_000 + i, 100_000 + 7 * i];
            assert_eq!(g.place(q), q);
            assert!(g.place([line - 1, q[1], q[2]])[0] < line);
            assert_eq!(g.place([q[2], q[1], line]), [q[2], q[1], line]);
        }
    }
}
