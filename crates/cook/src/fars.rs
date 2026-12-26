//! Far trees as pictures: how much there is to win, and the pictures themselves.

use gpu::far_trees;
use crate::sheet::{Zone, bounds};
use format::lod::K_OVER_LIMIT;
use format::{NONE, lod::distance};
use glam::{Vec3, vec3};
use std::collections::BTreeMap;

/// Where somebody stands and looks.
pub struct Eye {
    pub at: Vec3,
    pub yaw: f32,
    pub pitch: f32,
    pub rows: f32,
    pub wide: f32,
}

impl Eye {
    /// Pixels of a metre that is one metre away, at 60 degrees from top to bottom.
    pub fn focal(&self) -> f32 {
        self.rows * 0.5 / 30f32.to_radians().tan()
    }
    fn axes(&self) -> [Vec3; 3] {
        let (sy, cy) = self.yaw.sin_cos();
        let (sp, cp) = self.pitch.sin_cos();
        let forward = vec3(-sy * cp, sp, -cy * cp);
        let right = vec3(cy, 0.0, -sy);
        [right, right.cross(forward), forward]
    }
    pub fn sees(&self, at: Vec3, ball: f32) -> bool {
        let [r, u, f] = self.axes();
        let v = at - self.at;
        let (x, y, z) = (v.dot(r).abs(), v.dot(u).abs(), v.dot(f));
        let (ty, tx) = (30f32.to_radians().tan(), 30f32.to_radians().tan() * self.wide / self.rows);
        z > -ball && (x - z * tx) / (1.0 + tx * tx).sqrt() < ball && (y - z * ty) / (1.0 + ty * ty).sqrt() < ball
    }
}

/// What a view draws, without anything that hides: by height on the screen in pixels, copies, clusters and triangles.
pub fn count(z: &Zone, eye: &Eye) {
    let near = eye.rows / 1964.0;
    let drawn = |group: u32, from: Vec3| {
        let g = &z.groups[group as usize];
        distance(g.sphere, from.to_array()) < g.error * K_OVER_LIMIT * near
    };
    let edges = [20.0, 30.0, 40.0, 60.0, 80.0, 120.0, 200.0, 1e9];
    let ways = [120.0, 160.0, 240.0, 300.0, 360.0, 450.0, 1e9];
    // [copies, clusters, triangles, share of the picture covered by their boxes]
    let mut by_high = [[0f64; 4]; 8];
    let mut by_way = [[0f64; 4]; 7];
    let mut by_model = BTreeMap::<u32, [f64; 6]>::new();
    let mut others = [[0f64; 4]; 7];
    let boxes: Vec<(Vec3, Vec3)> = z.models.iter().map(|m| m.iter().fold((Vec3::MAX, Vec3::MIN), |b, p| (b.0.min(p.lo), b.1.max(p.hi)))).collect();
    let mut merged = 0;
    for c in &z.copies {
        let parts = &z.models[c.model as usize];
        let (lo, hi) = boxes[c.model as usize];
        let middle = c.to.transform_point3((lo + hi) / 2.0);
        let ball = (hi - lo).length() / 2.0 * c.size;
        if !drawn(c.batch, eye.at) {
            merged += 1;
            continue;
        }
        let away = middle.distance(eye.at);
        if (c.gone > 0.0 && away > c.gone) || !eye.sees(middle, ball) {
            continue;
        }
        let here = c.to.inverse().transform_point3(eye.at);
        let (mut clusters, mut tris) = (0, 0);
        for p in parts {
            if drawn(p.group, here) && (p.source == NONE || !drawn(p.source, here)) {
                clusters += 1;
                tris += p.tris.len();
            }
        }
        let high = (hi.y - lo.y) * c.size * eye.focal() / away;
        let wide = (hi.x - lo.x).max(hi.z - lo.z) * c.size * eye.focal() / away;
        let add = [1.0, clusters as f64, tris as f64, (high * wide) as f64 / (eye.rows * eye.wide) as f64];
        let tree = parts.iter().any(|p| p.leaves);
        let w = ways.iter().position(|&e| away < e).unwrap();
        let list = if tree { &mut by_way[w] } else { &mut others[w] };
        (0..4).for_each(|k| list[k] += add[k]);
        if tree {
            let h = edges.iter().position(|&e| high < e).unwrap();
            (0..4).for_each(|k| by_high[h][k] += add[k]);
        }
        let m = by_model.entry(c.model).or_default();
        m[0] += 1.0;
        m[1] += tris as f64;
        if away > 240.0 {
            m[2] += 1.0;
            m[3] += tris as f64;
        }
        if high < 60.0 {
            m[4] += 1.0;
            m[5] += tris as f64;
        }
    }
    println!("{merged} of {} copies are part of the land from here", z.copies.len());
    let table = |name: &str, ends: &[f32], rows: &[[f64; 4]]| {
        println!("{name:>12} {:>8} {:>9} {:>11} {:>8} {:>8}", "copies", "clusters", "triangles", "each", "screens");
        for (e, r) in ends.iter().zip(rows) {
            println!("{:>12} {:>8} {:>9} {:>11} {:>8.0} {:>8.2}", format!("< {e:.0}"), r[0], r[1], r[2], r[2] / r[0].max(1.0), r[3]);
        }
    };
    table("trees, px", &edges, &by_high);
    table("trees, m", &ways, &by_way);
    table("rest, m", &ways, &others);
    // The land's own shape.
    let mut land = [[0f64; 4]; 7];
    for p in &z.models[0] {
        if !drawn(p.group, eye.at) || !(p.source == NONE || !drawn(p.source, eye.at)) {
            continue;
        }
        for t in p.tris.iter() {
            let (lo, hi) = bounds(std::slice::from_ref(t));
            let middle = (lo + hi) / 2.0;
            if eye.sees(middle, (hi - lo).length() / 2.0) {
                let w = ways.iter().position(|&e| middle.distance(eye.at) < e).unwrap();
                land[w][2] += 1.0;
                land[w][0] += p.leaves as u32 as f64;
            }
        }
    }
    println!("the land's own (copies: triangles of leaves)");
    table("land, m", &ways, &land);
    let mut list: Vec<_> = by_model.into_iter().collect();
    list.sort_by(|a, b| b.1[3].total_cmp(&a.1[3]));
    println!("{:>6} {:>7} {:>9} | {:>7} {:>9} | {:>7} {:>9} | m high, all steps' triangles, leaves", "model", "copies", "triangles", "> 240 m", "triangles", "< 60 px", "triangles");
    for (m, v) in list.iter().take(40) {
        let (lo, hi) = boxes[*m as usize];
        let finest: usize = z.models[*m as usize].iter().filter(|p| p.source == NONE).map(|p| p.tris.len()).sum();
        println!("{m:>6} {:>7} {:>9} | {:>7} {:>9} | {:>7} {:>9} | {:.1} {finest} {}", v[0], v[1], v[2], v[3], v[4], v[5], hi.y - lo.y, z.models[*m as usize].iter().any(|p| p.leaves));
    }
}

/// A kind of tree: models that stand together in the same places. The picture is taken of the finest wood and the finest
/// crown among them; the one that is drawn furthest away carries it, and the others stay away while it stands there.
pub struct Kind {
    pub carrier: u32,
    pub others: Vec<u32>,
    pub seen: Vec<u32>,
    /// How much of the carrier's own colour each of those has. Copies are tinted, and the picture gets the carrier's tint.
    pub tints: Vec<Vec3>,
    pub copies: usize,
}

pub fn kinds(z: &Zone, least: usize) -> Vec<Kind> {
    let mut places = BTreeMap::<[i32; 3], Vec<u32>>::new();
    let at = |c: &crate::sheet::Copy| [c.to.translation.x, c.to.translation.y, c.to.translation.z].map(|v| (v * 100.0).round() as i32);
    let mut tints = std::collections::HashMap::<([i32; 3], u32), Vec3>::new();
    for c in &z.copies {
        places.entry(at(c)).or_default().push(c.model);
        tints.insert((at(c), c.model), c.tint);
    }
    // The mean over all places where both stand, and how far a single one is from it at most.
    let against = |m: u32, carrier: u32| {
        let all: Vec<Vec3> = z.copies.iter().filter(|c| c.model == carrier).filter_map(|c| Some(*tints.get(&(at(c), m))? / c.tint.max(Vec3::splat(1e-3)))).collect();
        let mean = all.iter().sum::<Vec3>() / all.len().max(1) as f32;
        (mean, all.iter().map(|t| (*t - mean).abs().max_element()).fold(0.0, f32::max))
    };
    let mut sets = BTreeMap::<Vec<u32>, usize>::new();
    for mut list in places.into_values() {
        list.sort_unstable();
        list.dedup();
        *sets.entry(list).or_default() += 1;
    }
    let gone = |m: u32| z.copies.iter().find(|c| c.model == m).map_or(0.0, |c| if c.gone > 0.0 { c.gone } else { 1e9 });
    let leaves = |m: u32| z.models[m as usize].iter().any(|p| p.leaves);
    let finest = |m: u32| z.models[m as usize].iter().filter(|p| p.source == NONE).map(|p| p.tris.len()).sum::<usize>();
    let mut out = Vec::new();
    for (list, copies) in sets.into_iter().filter(|s| s.1 >= least) {
        let (crowns, wood): (Vec<u32>, Vec<u32>) = list.iter().partition(|&&m| leaves(m));
        let high = list.iter().flat_map(|&m| &z.models[m as usize]).fold(0f32, |h, p| h.max(p.hi.y));
        println!("{copies} places: crowns {:?}, rest {:?}, {high:.1} m high", crowns.iter().map(|&m| (m, finest(m), gone(m))).collect::<Vec<_>>(), wood.iter().map(|&m| (m, finest(m), gone(m))).collect::<Vec<_>>());
        if high < 6.0 || crowns.is_empty() || wood.len() < 2 {
            continue;
        }
        let carrier = *list.iter().max_by(|a, b| gone(**a).total_cmp(&gone(**b)).then(finest(**b).cmp(&finest(**a)))).unwrap();
        let most = |of: &[u32]| *of.iter().max_by_key(|&&m| finest(m)).unwrap();
        // The crown for far away has no leaves either. The wood is what reaches the ground.
        let foot = |m: u32| z.models[m as usize].iter().fold(f32::MAX, |l, p| l.min(p.lo.y));
        let ground = wood.iter().map(|&m| foot(m)).fold(f32::MAX, f32::min);
        let wood: Vec<u32> = wood.into_iter().filter(|&m| foot(m) < ground + 0.3).collect();
        let seen = vec![most(&crowns), most(&wood)];
        let tints: Vec<_> = seen.iter().map(|&m| against(m, carrier)).collect();
        println!("  tints of {seen:?} against {carrier}'s, and the furthest from that: {tints:.2?}");
        out.push(Kind { carrier, others: list.iter().copied().filter(|&m| m != carrier).collect(), seen, tints: tints.iter().map(|t| t.0).collect(), copies });
    }
    out
}

/// What a point has besides its place.
#[derive(Clone, Copy, Default)]
struct Look {
    color: [f32; 3],
    glow: f32,
    nrm: Vec3,
    light: [f32; 2],
    /// 1 for what has its light in its colour already, as crowns do.
    done: f32,
}

type Seen = ([Vec3; 3], [Look; 3]);

fn read(file: &[u8], wanted: &[u32]) -> Result<BTreeMap<u32, Vec<Seen>>, String> {
    use format::{Page, Shard, page_kind, point};
    let say = |e| format!("{e:?}");
    let s = Shard::parse(file).map_err(say)?;
    let raw = s.decode_all_pages().map_err(say)?;
    let mut words = vec![0u128; raw.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let mut out = BTreeMap::<u32, Vec<Seen>>::new();
    let mut unlit = BTreeMap::<u32, [usize; 2]>::new();
    for (i, _) in s.tables.pages.iter().enumerate().filter(|e| e.1.kind == page_kind::GEOMETRY) {
        let p = Page::parse(&bytes[i * format::PAGE_SIZE..][..format::PAGE_SIZE]).map_err(say)?;
        for c in p.clusters.iter().filter(|c| c.source == NONE) {
            let Some(g) = s.tables.groups.get(c.group) else { continue };
            if !wanted.contains(&(g.model as u32)) {
                continue;
            }
            unlit.entry(g.model as u32).or_default()[(c.flags & 4 != 0) as usize] += 1;
            let scale = 2f32.powi(-(c.grid_log2 as i32));
            let point = |v: u8| &p.points[c.first_point as usize + v as usize];
            let at = |v: u8| Vec3::from(c.origin) + Vec3::from(point(v).pos().map(|v| v as f32)) * scale;
            let look = |v: u8| {
                let [r, g, b, a] = point(v).color();
                Look {
                    color: [r, g, b].map(point::decode_channel),
                    glow: point::decode_glow(a),
                    nrm: point::decode_normal(point(v).normal()).into(),
                    light: point(v).light().map(|l| l as f32 / 255.0),
                    done: (c.flags & 4 != 0) as u32 as f32,
                }
            };
            for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                let t = [t[0], t[1], t[2]];
                out.entry(g.model as u32).or_default().push((t.map(at), t.map(look)));
            }
        }
    }
    println!("lit and finished clusters: {unlit:?}");
    Ok(out)
}

/// Pixels of one picture, how many go round a tree, and how many times as fine they are drawn first.
pub const TILE: [usize; 2] = [64, 128];
pub const ROUND: usize = 8;
/// A kind of tree that stands in fewer places than that isn't worth pictures.
pub const LEAST: usize = 20;
const FINE: usize = 4;
/// From so far above the ground they are taken.
pub const ABOVE: f32 = 0.10;
const LEVELS: usize = 5;

/// One pixel of a picture: how much of it is tree, and the sums of what is there. Leaves have their light painted on already
/// and are stored bright, wood gets its light when it is drawn. Leaf colour with light on top would be a yellow dot, so the
/// colours of the two are never mixed.
#[derive(Clone, Copy, Default)]
struct Texel {
    cover: f32,
    /// Of the leaves alone, as their glow.
    color: [f32; 3],
    glow: f32,
    nrm: Vec3,
    light: [f32; 2],
    /// How much of it is leaves, or whatever else has its light already.
    done: f32,
    wood: [f32; 3],
}
impl Texel {
    fn mean(of: &[Texel]) -> Texel {
        let k = 1.0 / of.len() as f32;
        let mut out = Texel::default();
        for t in of {
            out.cover += t.cover * k;
            (0..3).for_each(|i| out.color[i] += t.color[i] * k);
            (0..3).for_each(|i| out.wood[i] += t.wood[i] * k);
            out.glow += t.glow * k;
            out.nrm += t.nrm * k;
            out.done += t.done * k;
            (0..2).for_each(|i| out.light[i] += t.light[i] * k);
        }
        out
    }
}

/// Pictures of these kinds of tree, and how large their finest ones are: r, g, b as roots with the cover, then the normal with the share
/// of leaves and the sky, then the glow and the sun. `far_trees::File` reads them, docs/format.md has the layout.
/// `file` is the zone with its shapes as `back` makes them. `tile`: pixels of one picture, `TILE` but for a trial.
pub fn bake(zone: &str, file: &[u8], kinds: &[Kind], tile: [usize; 2]) -> Result<Vec<u8>, String> {
    if kinds.is_empty() || kinds.len() > far_trees::KINDS || zone.len() > 32 {
        return Err(format!("{} kinds of tree in {zone}, and there can be 1 to {}", kinds.len(), far_trees::KINDS));
    }
    let levels = LEVELS + (tile[0] / TILE[0]).ilog2() as usize;
    let wanted: Vec<u32> = kinds.iter().flat_map(|k| k.seen.iter().copied()).collect();
    let models = read(file, &wanted)?;
    let mut out = b"PIC3".to_vec();
    let put = |out: &mut Vec<u8>, v: u32| out.extend(v.to_le_bytes());
    for n in [kinds.len(), tile[0], tile[1], ROUND, levels] {
        put(&mut out, n as u32);
    }
    put(&mut out, ABOVE.to_bits());
    let mut name = zone.as_bytes().to_vec();
    name.resize(32, 0);
    out.extend(name);
    let keys = keys(file)?;
    let mut rows = Vec::new();
    for k in kinds {
        let tinted = |t: &Seen, tint: Vec3| (t.0, t.1.map(|l| Look { color: (Vec3::from(l.color) * tint).to_array(), ..l }));
        let tris: Vec<Seen> = k.seen.iter().zip(&k.tints).flat_map(|(m, tint)| models[m].iter().map(|t| tinted(t, *tint))).collect();
        let points = || tris.iter().flat_map(|t| t.0);
        let wide = points().map(|p| p.x.hypot(p.z)).fold(0.0, f32::max) * 1.02;
        let (lo, hi) = points().fold((f32::MAX, f32::MIN), |b, p| (b.0.min(p.y), b.1.max(p.y)));
        let middle = (lo + hi) / 2.0;
        // Seen from a little above, its foot and its tip reach out by its width as well.
        let half = ((hi - lo) / 2.0 * ABOVE.cos() + wide * ABOVE.sin()) * 1.01;
        println!("carrier {}: {} copies, {} triangles, {:.1} m wide, {lo:.1} to {hi:.1} m high", k.carrier, k.copies, tris.len(), 2.0 * wide);
        if k.others.len() >= far_trees::MODELS {
            return Err(format!("the tree of model {} has more than {} models", k.carrier, far_trees::MODELS));
        }
        let mut row = vec![Texel::default(); tile[0] * ROUND * tile[1]];
        for view in 0..ROUND {
            for (y, line) in one(&tris, view, [middle, wide, half], tile).chunks(tile[0]).enumerate() {
                row[(y * ROUND + view) * tile[0]..][..tile[0]].copy_from_slice(line);
            }
        }
        let all = Texel::mean(&row);
        if all.done < 0.5 * all.cover {
            return Err(format!("less than half of the tree of model {} has its light painted on: a picture can't hold its colours", k.carrier));
        }
        let wood = all.wood.map(|v| point_root(v / (all.cover - all.done).max(1e-6)));
        for v in [middle.to_bits(), wide.to_bits(), half.to_bits(), 1 + k.others.len() as u32, u32::from_le_bytes([wood[0], wood[1], wood[2], 0]), 0] {
            put(&mut out, v);
        }
        let all: Vec<u32> = std::iter::once(k.carrier).chain(k.others.iter().copied()).collect();
        for i in 0..far_trees::MODELS {
            out.extend(all.get(i).map_or(0, |&m| keys[m as usize]).to_le_bytes());
        }
        rows.push(row);
    }
    // Every level, each from the finest. A level's cover is raised until as much of it is over a half as there is tree.
    let mut maps = [Vec::new(), Vec::new(), Vec::new()];
    for level in 0..levels {
        let step = 1 << level;
        let [w, h] = [tile[0] * ROUND / step, tile[1] / step];
        for row in &rows {
            let full = tile[0] * ROUND;
            let mut now: Vec<Texel> = Vec::with_capacity(w * h);
            for y in 0..h {
                for x in 0..w {
                    let of: Vec<Texel> = (0..step * step).map(|i| row[(y * step + i / step) * full + x * step + i % step]).collect();
                    now.push(Texel::mean(&of));
                }
            }
            let up: Vec<f32> = (0..ROUND)
                .map(|v| {
                    let tile = w / ROUND; // at this level
                    let mut list: Vec<f32> = (0..h).flat_map(|y| (0..tile).map(move |x| (x, y))).map(|(x, y)| now[y * w + v * tile + x].cover).collect();
                    let there = list.iter().sum::<f32>().round() as usize;
                    list.sort_by(|a, b| b.total_cmp(a));
                    0.5 / list.get(there).copied().unwrap_or(0.5).clamp(0.12, 0.88)
                })
                .collect();
            // Holes next to leaves take their colours, or the filter would blend in black.
            let filled = filled(now.clone(), w);
            let leaves = self::filled(now.iter().map(|t| Texel { cover: t.done, ..*t }).collect(), w);
            let mut texels = [vec![[0f32; 4]; w * h], vec![[0f32; 4]; w * h], vec![[0f32; 4]; w * h]];
            for (i, ((t, own), leaf)) in filled.iter().zip(&now).zip(&leaves).enumerate() {
                let k = 1.0 / t.cover.max(1e-6);
                let cover = (own.cover * up[i % w / (w / ROUND)]).min(1.0);
                let l = 1.0 / leaf.cover.max(1e-6);
                let [r, g, b] = leaf.color.map(|v| point_root(v * l) as f32);
                texels[0][i] = [r, g, b, cover * 255.0];
                let [x, y] = format::point::encode_normal(t.nrm.normalize_or(Vec3::Y).to_array()).map(|v| (v as i32 + 127) as f32);
                texels[1][i] = [x, y, (t.done * k * 255.0).min(255.0), (t.light[1] * k * 255.0).min(255.0)];
                texels[2][i] = [format::point::encode_glow(leaf.glow / bright(leaf.color).max(1e-6)) as f32, (t.light[0] * k * 255.0).min(255.0), 0.0, 255.0];
            }
            for (map, texels) in texels.iter().enumerate().filter(|m| level >= far_trees::MAPS[m.0] as usize) {
                maps[map].extend(blocks(texels, w, WEIGH[map]));
            }
        }
    }
    out.extend(maps.concat());
    Ok(out)
}
/// Where nothing is, up to four pixels from what is there, it becomes like its neighbours of the same side.
fn filled(mut all: Vec<Texel>, w: usize) -> Vec<Texel> {
    let (h, tile) = (all.len() / w, w / ROUND);
    for _ in 0..4 {
        let from = all.clone();
        for (i, to) in all.iter_mut().enumerate().filter(|t| t.1.cover == 0.0) {
            let (x, y) = (i % w, i / w);
            let near: Vec<Texel> = (y.max(1) - 1..(y + 2).min(h))
                .flat_map(|ny| (x.max(1) - 1..(x + 2).min(w)).map(move |nx| (nx, ny)))
                .filter(|n| n.0 / tile == x / tile)
                .map(|(nx, ny)| from[ny * w + nx])
                .filter(|t| t.cover > 0.0)
                .collect();
            if !near.is_empty() {
                *to = Texel::mean(&near);
            }
        }
    }
    all
}
/// What a channel's error counts. Where a tree ends is a line that one sees.
const WEIGH: [[f32; 4]; 3] = [[1.0, 1.0, 1.0, 3.0], [1.0; 4], [1.0; 4]];

/// The card's blocks of 4 x 4 pixels, the nearest that there are.
fn blocks(texels: &[[f32; 4]], w: usize, weigh: [f32; 4]) -> Vec<u8> {
    use rayon::prelude::*;
    let maker = format::coder::astc::Careful::new();
    let one = |i: usize| {
        let (x, y) = (i % (w / 4) * 4, i / (w / 4) * 4);
        maker.block(&std::array::from_fn(|channel| std::array::from_fn(|r| std::array::from_fn(|c| texels[(y + r) * w + x + c][channel]))), weigh).0
    };
    (0..texels.len() / 16).into_par_iter().map(one).collect::<Vec<_>>().concat()
}

/// All of it for a finished zone file: `cook trees`. None if no kind of tree stands there in `least` places or more. An error
/// too if a picture doesn't fit its own trees.
pub fn trees(zone: &str, file: &[u8], least: usize, tile: [usize; 2]) -> Result<Option<Vec<u8>>, String> {
    let large = crate::back::back(file)?;
    let z = Zone::read(&large)?;
    let kinds = kinds(&z, least);
    if kinds.is_empty() {
        return Ok(None);
    }
    let out = bake(zone, &large, &kinds, tile)?;
    match &fits(&z, &large, out.clone(), None)?[..] {
        [] => Ok(Some(out)),
        wrong => Err(format!("the pictures of kinds {wrong:?} don't fit their trees")),
    }
}

/// What each model of a zone file is known by.
pub fn keys(file: &[u8]) -> Result<Vec<u64>, String> {
    let s = format::Shard::parse(file).map_err(|e| format!("{e:?}"))?;
    let mut groups = vec![Vec::new(); s.tables.models.len()];
    s.tables.groups.iter().for_each(|g| groups[g.model as usize].push((g.sphere, g.error)));
    // As the streamer lays them. Model 0 is the zone itself, which is no model there.
    groups[0].clear();
    groups.iter_mut().for_each(|g| g.sort_by(|a, b| b.1.total_cmp(&a.1)));
    Ok(s.tables.models.iter().zip(groups).map(|(m, g)| far_trees::key(m.sphere, g.into_iter())).collect())
}

/// Lays the outline of every kind's own trees, as they stand near by, over every kind's picture from the same side, and says
/// how much of the two is one: the worst side of eight. The models are found by the picture's keys, as the page finds them.
/// Gives the kinds whose picture fits their own trees badly, or another kind's better. `swap`: these two have each other's keys.
pub fn fits(z: &Zone, file: &[u8], pictures: Vec<u8>, swap: Option<[usize; 2]>) -> Result<Vec<usize>, String> {
    let mut f = far_trees::File::read(pictures)?;
    if let Some([a, b]) = swap {
        f.zones[0].models.swap(a, b);
    }
    let keys = keys(file)?;
    f.zones[0].marks_of(&keys)?;
    let gone = |m: usize| z.copies.iter().find(|c| c.model as usize == m).map_or(0.0, |c| if c.gone > 0.0 { c.gone } else { 1e9 });
    // What stands there near by: of a kind's models those that are gone first.
    let near: Vec<Vec<usize>> = f.zones[0].models.iter().map(|list| {
        let all: Vec<usize> = list.iter().map(|k| keys.iter().position(|o| o == k).expect("found before")).collect();
        let first = all.iter().map(|&m| gone(m)).fold(f32::MAX, f32::min);
        let foot = |m: usize| z.models[m].iter().flat_map(|p| p.tris.iter().flatten()).fold(f32::MAX, |l, p| l.min(p.y));
        let mut near: Vec<usize> = all.iter().copied().filter(|&m| gone(m) == first).collect();
        // A young tree has one trunk for all distances.
        if near.iter().all(|&m| foot(m) > 1.0) {
            near.extend(all.iter().copied().min_by(|a, b| foot(*a).total_cmp(&foot(*b))));
        }
        near
    }).collect();
    let [w, h, round] = [f.tile[0] as usize, f.tile[1] as usize, f.sides as usize];
    let mut rows = Vec::new();
    for (k, &[middle, wide, half]) in f.sizes.iter().enumerate() {
        let mut fit = vec![1f32; near.len()];
        let picture = opened(f.of(0, 0, k), w * round);
        for view in 0..round {
            let there = |x: usize, y: usize| picture[y * w * round + view * w + x][3] >= 128;
            for (own, list) in near.iter().enumerate() {
                let o = outline(z, list, view as f32 / round as f32, f.above, [middle, wide, half], [w, h]);
                let (mut both, mut any) = (0, 0);
                for (i, &o) in o.iter().enumerate() {
                    let p = there(i % w, i / w);
                    both += (o && p) as u32;
                    any += (o || p) as u32;
                }
                fit[own] = fit[own].min(both as f32 / any.max(1) as f32);
            }
        }
        let own = fit[k];
        let (other, best) = fit.iter().enumerate().filter(|e| e.0 != k).map(|e| (e.0, *e.1)).max_by(|a, b| a.1.total_cmp(&b.1)).unwrap_or((k, 0.0));
        let ok = own >= FITS && best < own;
        rows.push((own, (!ok).then_some(k), format!("kind {k}, models {:?} ({:.0} m high, {:.0} m wide): fits its own trees {own:.2}, and best of the others kind {other} {best:.2}{}", near[k], half * 2.0, wide * 2.0, if ok { "" } else { "  WRONG" })));
    }
    rows.sort_by(|a, b| a.0.total_cmp(&b.0));
    rows.iter().for_each(|r| println!("{}", r.2));
    Ok(rows.iter().filter_map(|r| r.1).collect())
}
/// What the card reads out of blocks.
fn opened(blocks: &[u8], w: usize) -> Vec<[u8; 4]> {
    let mut out = vec![[0; 4]; blocks.len()];
    for (i, b) in blocks.chunks_exact(16).enumerate() {
        let at = i / (w / 4) * 4 * w + i % (w / 4) * 4;
        let ok = astc_decode::astc_decode_block(b.try_into().expect("16 bytes"), astc_decode::Footprint::new(4, 4), |x, y, c| out[at + y as usize * w + x as usize] = c);
        assert!(ok, "a block that no card reads");
    }
    out
}
/// So much of a picture's outline and its trees' has to be one.
const FITS: f32 = 0.85;

/// Where one sees these models. It is drawn by lines and not as `one` draws, so that both wouldn't have the same fault.
fn outline(z: &Zone, list: &[usize], turn: f32, above: f32, [middle, wide, half]: [f32; 3], [w, h]: [usize; 2]) -> Vec<bool> {
    const EACH: usize = 3;
    let (sin, cos) = (turn * std::f32::consts::TAU).sin_cos();
    let mut lines = vec![false; w * h * EACH * EACH];
    let across = w * EACH;
    for t in list.iter().flat_map(|&m| &z.models[m]).filter(|p| p.source == NONE).flat_map(|p| p.tris.iter()) {
        let q = t.map(|p| {
            let (right, ahead, high) = (p.x * cos - p.z * sin, p.x * sin + p.z * cos, p.y - middle);
            [(right / wide + 1.0) * 0.5 * across as f32, (1.0 - (high * above.cos() - ahead * above.sin()) / half) * 0.5 * (h * EACH) as f32]
        });
        let (lo, hi) = q.iter().fold((f32::MAX, f32::MIN), |b, p| (b.0.min(p[1]), b.1.max(p[1])));
        for y in (lo - 0.5).ceil().max(0.0) as usize..((hi + 0.5).floor().max(0.0) as usize).min(h * EACH) {
            let at = y as f32 + 0.5;
            let mut from = [f32::MAX, f32::MIN];
            for (a, b) in [(q[0], q[1]), (q[1], q[2]), (q[2], q[0])] {
                if (a[1] <= at) != (b[1] <= at) {
                    let x = a[0] + (b[0] - a[0]) * (at - a[1]) / (b[1] - a[1]);
                    from = [from[0].min(x), from[1].max(x)];
                }
            }
            if from[0] > from[1] {
                continue;
            }
            for x in (from[0] - 0.5).ceil().max(0.0) as usize..((from[1] + 0.5).floor().max(0.0) as usize).min(across) {
                lines[y * across + x] = true;
            }
        }
    }
    let there = |i: usize| (0..EACH * EACH).filter(|s| lines[(i / w * EACH + s / EACH) * across + i % w * EACH + s % EACH]).count();
    (0..w * h).map(|i| there(i) * 2 > EACH * EACH).collect()
}

/// How bright a colour is. A pixel keeps the mean of what glows, and not of how many times its colour each part does.
fn bright(c: [f32; 3]) -> f32 {
    c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
}

fn point_root(v: f32) -> u8 {
    format::point::encode_channel(v)
}

/// The tree from one side, a row of pixels after the other from the top.
fn one(tris: &[Seen], view: usize, [middle, wide, half]: [f32; 3], tile: [usize; 2]) -> Vec<Texel> {
    let turn = view as f32 / ROUND as f32 * std::f32::consts::TAU;
    let (w, h) = (tile[0] * FINE, tile[1] * FINE);
    let to_eye = vec3(turn.sin() * ABOVE.cos(), ABOVE.sin(), turn.cos() * ABOVE.cos());
    let right = vec3(turn.cos(), 0.0, -turn.sin());
    let up = to_eye.cross(right);
    let mut depth = vec![f32::MIN; w * h];
    let mut fine = vec![Texel::default(); w * h];
    for (t, l) in tris {
        let p = t.map(|p| {
            let p = p - Vec3::Y * middle;
            vec3((p.dot(right) / wide * 0.5 + 0.5) * w as f32, (0.5 - p.dot(up) / half * 0.5) * h as f32, p.dot(to_eye))
        });
        let area = (p[1] - p[0]).truncate().perp_dot((p[2] - p[0]).truncate());
        if area.abs() < 1e-9 {
            continue;
        }
        let face = (t[1] - t[0]).cross(t[2] - t[0]).dot(to_eye);
        let (lo, hi) = p.iter().fold((Vec3::MAX, Vec3::MIN), |b, v| (b.0.min(*v), b.1.max(*v)));
        for y in (lo.y - 0.5).ceil().max(0.0) as usize..((hi.y + 0.5).floor().max(0.0) as usize).min(h) {
            for x in (lo.x - 0.5).ceil().max(0.0) as usize..((hi.x + 0.5).floor().max(0.0) as usize).min(w) {
                let at = glam::vec2(x as f32 + 0.5, y as f32 + 0.5);
                let part = |a: usize, b: usize| (p[b].truncate() - p[a].truncate()).perp_dot(at - p[a].truncate()) / area;
                let k = [part(1, 2), part(2, 0), part(0, 1)];
                if k.iter().any(|v| *v < 0.0) {
                    continue;
                }
                let z = k[0] * p[0].z + k[1] * p[1].z + k[2] * p[2].z;
                let i = y * w + x;
                if z <= depth[i] {
                    continue;
                }
                depth[i] = z;
                let mix = |f: &dyn Fn(&Look) -> f32| (0..3).map(|j| k[j] * f(&l[j])).sum::<f32>();
                let mut nrm = l[0].nrm * k[0] + l[1].nrm * k[1] + l[2].nrm * k[2];
                if face < 0.0 {
                    nrm = -nrm;
                }
                let color = [0, 1, 2].map(|c| mix(&|l| l.color[c]));
                let (leaves, wood) = if l[0].done > 0.0 { (color, [0.0; 3]) } else { ([0.0; 3], color) };
                fine[i] = Texel { cover: 1.0, color: leaves, wood, glow: mix(&|l| l.glow * bright(l.color)) * l[0].done, done: l[0].done, nrm: nrm.normalize_or_zero(), light: [0, 1].map(|c| mix(&|l| l.light[c])) };
            }
        }
    }
    let mut out = Vec::with_capacity(tile[0] * tile[1]);
    for y in 0..tile[1] {
        for x in 0..tile[0] {
            let of: Vec<Texel> = (0..FINE * FINE).map(|i| fine[(y * FINE + i / FINE) * w + x * FINE + i % FINE]).collect();
            out.push(Texel::mean(&of));
        }
    }
    out
}
