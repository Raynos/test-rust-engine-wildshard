//! Walls that come as numbers (`Mesh::panels` of a pack): rectangles on whole steps in the frame of the wall they belong to.
//!
//! They become one group without any coarser form, by the reader's own sum ([`Panels::unfold`]). So `renew` can find each
//! such group of a finished file in the pack, and stores the steps in place of the points.

use crate::cluster::GROUP_BYTES;
use crate::dag::{Dag, GroupOut};
use crate::mesh::{Cluster, Grid, Mesh, Vert, sphere_around};
use crate::wspack::{Pack, Result};
use format::coder::panels::{Panel, Panels, Wall};
use format::group::{Group, put_extra};
use format::zone::half;
use format::{NEVER, NONE};
use glam::{DVec3, Vec3};
use rayon::prelude::*;
use rustc_hash::FxHashMap;

/// Log2 of the metres that places count in: the finest that `round::unit` gives.
const UNIT: i8 = -10;
/// What `Vert::uv` counts in.
const UV_UNIT: i8 = -12;

/// The panels of one mesh, as its pack has them.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Said {
    /// Without a look, material and light.
    pub panels: Panels,
    /// By panel: the author's four values and the shader's four for each corner, as the cook keeps them.
    pub near: Vec<[[u16; 8]; 4]>,
}

impl Said {
    pub fn read(pack: &Pack, mesh: usize) -> Result<Option<Self>> {
        let m = &pack.json.meshes[mesh];
        let Some(p) = &m.panels else { return Ok(None) };
        let what = format!("meshes[{mesh}] ({}).panels", m.name);
        let bad = |why: &str| format!("{what}: {why}");
        let walls = pack.vectors::<5>(p.walls, &format!("{what}.walls"))?;
        let list = pack.vectors::<13>(p.rows, &format!("{what}.rows"))?;
        let points = m.pos.n as usize;
        if list.is_empty() || list.len() > format::coder::panels::MAX_PANELS || points != list.len() * 4 {
            return Err(bad("its rectangles aren't those of the mesh"));
        }
        let whole = |v: &f32| v.fract() == 0.0 && v.abs() < (1 << 24) as f32;
        if !walls.iter().flatten().all(whole) || !list.iter().flatten().all(whole) || p.laws.len() != 3 || p.laws.iter().any(|l| *l > 1000) {
            return Err(bad("its numbers aren't whole, or too large"));
        }
        let col = match m.col {
            Some(c) => pack.vectors::<4>(c, &format!("{what}: colours"))?,
            None => return Err(bad("it needs the colour of each corner")),
        };
        let mut extra = vec![[0f32; 4]; points];
        let mut at = 0;
        for e in m.extra.iter().flatten() {
            let size = e.size as usize;
            let v = pack.floats(e.data, size, &format!("{what}: {}", e.name))?;
            if at + size > 4 || v.len() != points * size {
                return Err(bad("it has more than four extra values"));
            }
            extra.iter_mut().zip(v.chunks(size)).for_each(|(to, v)| to[at..at + size].copy_from_slice(v));
            at += size;
        }
        if col.len() != points {
            return Err(bad("it needs the colour of each corner"));
        }
        let wall = |w: &[f32; 5]| Wall { at: [w[0] as i32, w[1] as i32, w[2] as i32], turn: [w[3], w[4]].map(|v| v.clamp(-16_384.0, 16_384.0) as i16) };
        // As they first come: the pack may number them otherwise.
        let mut order: Vec<usize> = Vec::new();
        let mut out = Self {
            panels: Panels { unit: UNIT, uv_unit: UV_UNIT, laws: std::array::from_fn(|k| p.laws[k] as u16), ..Default::default() },
            near: Vec::with_capacity(list.len()),
        };
        for (n, q) in list.iter().enumerate() {
            let i = q[0] as usize;
            if q[0] < 0.0 || i >= walls.len() {
                return Err(bad("a rectangle has no wall"));
            }
            if order.last() != Some(&i) {
                if order.contains(&i) {
                    return Err(bad("the rectangles of a wall don't follow one another"));
                }
                order.push(i);
                out.panels.walls.push(wall(&walls[i]));
            }
            let near: [[u16; 8]; 4] = std::array::from_fn(|c| {
                let i = n * 4 + c;
                std::array::from_fn(|k| half::encode(if k < 4 { col[i][k] } else { extra[i][k - 4] }))
            });
            let v = near.map(|n| n.map(half::decode));
            if (1..4).any(|c| near[c][..3] != near[0][..3] || near[c][4..7] != near[0][4..7]) || v.iter().any(|v| v[4..].iter().any(|v| v.fract() != 0.0) || v[..4].iter().any(|v| !(0.0..=1.0).contains(v))) {
                return Err(bad("the corners of a rectangle have several colours or values, or some that aren't whole"));
            }
            let author = |v: f32| (v.sqrt() * 255.0).round() as u8;
            out.panels.list.push(Panel {
                wall: order.len() as u16 - 1,
                at: std::array::from_fn(|c| std::array::from_fn(|k| q[1 + c * 3 + k] as i32)),
                paint: [0, 1, 2].map(|k| author(v[0][k])),
                tones: v.map(|v| author(v[3])),
                says: [4, 5, 6].map(|k| v[0][k] as i32),
                outs: v.map(|v| v[7] as i32),
                baked: [0; 4],
            });
            out.near.push(near);
        }
        out.panels.ranges = ranges(out.near.iter().flatten());
        Ok(Some(out))
    }

    /// Its only step. `mesh` is what the cook made of its triangles: from it come its surface, its light, and one baked
    /// colour for all that has a paint and looks the same way.
    pub fn dag(&mut self, mesh: &Mesh, from: Grid, mut number: impl FnMut([u16; 8]) -> u32) -> Result<Dag> {
        let p = &mut self.panels;
        let first = mesh.verts.first().ok_or("panels without a triangle")?;
        let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        let mut sums: FxHashMap<([u8; 3], usize), [f64; 5]> = FxHashMap::default();
        let mut group = Group::default();
        let text = |e: format::Error| e.to_string();
        p.unfold(&mut group).map_err(text)?;
        let metres = |q: &format::group::Point| DVec3::from(q.at(UNIT));
        for q in &group.points {
            (min, max) = (min.min(metres(q).as_vec3()), max.max(metres(q).as_vec3()));
        }
        let grid = Grid::fit(min, max);
        // What the cook lit, by the paint and the way it looks. A shape's points are the author's, so by where they are.
        let key = |at: DVec3| (at * 128.0).round().as_ivec3().to_array();
        let mut there: FxHashMap<[i32; 3], Vec<(&Vert, DVec3)>> = FxHashMap::default();
        for v in &mesh.verts {
            let at = from.decode(v.pos);
            there.entry(key(at)).or_default().push((v, at));
        }
        let mut light = [0f64; 3];
        for (n, q) in p.list.iter().enumerate() {
            for c in 0..4 {
                let point = &group.points[n * 4 + c];
                let at = metres(point);
                let normal = Vec3::from(format::point::decode_normal(point.normal.map(|v| (v as f32 * 127.0 / 63.0).round() as i8)));
                let k = key(at);
                let around = (0..27).map(|i| [k[0] + i % 3 - 1, k[1] + i / 3 % 3 - 1, k[2] + i / 9 - 1]);
                let near = around.filter_map(|k| there.get(&k)).flatten();
                let off = |(v, p): &(&Vert, DVec3)| p.distance(at) as f32 * 100.0 - Vec3::from(format::point::decode_normal(v.normal)).dot(normal);
                let Some((v, _)) = near.min_by(|a, b| off(a).total_cmp(&off(b))) else { continue };
                let s = sums.entry((q.paint, q.look())).or_default();
                (0..4).for_each(|k| s[k] += v.color[k] as f64);
                s[4] += 1.0;
                (0..2).for_each(|k| light[k] += v.light[k] as f64);
                light[2] += 1.0;
            }
        }
        for q in &mut p.list {
            let s = sums.get(&(q.paint, q.look())).ok_or("a rectangle that the cook made nothing of")?;
            q.baked = [0, 1, 2, 3].map(|k| (s[k] / s[4]).round() as u8);
        }
        let light = [0, 1].map(|k| (light[k] / light[2]).round() as u8);
        let mut clusters = Vec::with_capacity(group.clusters.len());
        let mut n = 0;
        for c in &group.clusters {
            let mut verts = Vec::with_capacity(c.points as usize);
            for q in group.points_of(c) {
                let at = metres(q);
                let pos = grid.encode(at);
                if grid.decode(pos) != at {
                    return Err(format!("a corner at {at:?} has no place on its mesh's grid"));
                }
                verts.push(Vert {
                    pos,
                    uv: q.uv,
                    color: p.list[n / 4].baked,
                    normal: q.normal.map(|v| (v as f32 * 127.0 / 63.0).round() as i8),
                    light,
                    near: number(self.near[n / 4][n % 4]),
                    surface: first.surface,
                });
                n += 1;
            }
            clusters.push(Cluster {
                verts,
                tris: group.corners_of(c).as_chunks::<3>().0.to_vec(),
                surface: first.surface,
                source: NONE,
                source_error: 0.0,
                source_sphere: [0.0; 4],
                own_error: 0.0,
                leaves: vec![],
                crown: false,
                fine: false,
            });
        }
        if clusters.iter().map(Cluster::room).sum::<usize>() > GROUP_BYTES {
            return Err("more rectangles in a mesh than a group can hold".into());
        }
        let points: Vec<[f64; 4]> = group.points.iter().map(|q| { let [x, y, z] = q.at(UNIT); [x, y, z, 0.0] }).collect();
        let mut sphere = sphere_around(&points);
        sphere[3] = sphere[3] * 1.00001 + 1e-3;
        let targets = clusters.iter().map(|c: &Cluster| c.verts.clone()).collect();
        let one = GroupOut { clusters, targets, error: NEVER, own_error: 0.0, sphere, batch: None, vanished: vec![] };
        Ok(Dag { grid, top_group: Some(0), groups: vec![one], top: vec![], scale: 1.0, ball: None, note: String::new(), holes: vec![], far_left: None })
    }
}

/// What each value goes from and to: the author's all of 0 to 1, the shader's as 16-bit floats, which hold its whole numbers.
fn ranges<'a>(all: impl Iterator<Item = &'a [u16; 8]> + Clone) -> [[f32; 2]; 8] {
    std::array::from_fn(|k| {
        if k < 4 {
            return [0.0, 1.0];
        }
        let least = all.clone().map(|v| format::group::half_order(half::decode(v[k]))).min().unwrap_or(0);
        let r = format::group::halves(0, least);
        debug_assert!(all.clone().all(|v| format::group::extra(put_extra(half::decode(v[k]), r), r) == half::decode(v[k])));
        r
    })
}

/// The panels of a finished file, found by where their corners are.
#[derive(Default)]
pub struct Table {
    pub said: Vec<Panels>,
    /// By the first corners of a cluster and how many it has: which mesh.
    by: FxHashMap<Key, Vec<u32>>,
}
/// Places in steps of 1/1024 m.
type Key = ([[i32; 3]; 3], usize);

impl Table {
    pub fn of(pack: &Pack) -> Result<Self> {
        let read = |i| Said::read(pack, i).map(|s| s.map(|s| s.panels));
        let all: Vec<Option<Panels>> = (0..pack.json.meshes.len()).into_par_iter().map(read).collect::<Result<_>>()?;
        let said: Vec<Panels> = all.into_iter().flatten().collect();
        let keys = |p: &Panels| -> Result<Vec<Key>> {
            let mut g = Group::default();
            p.unfold(&mut g).map_err(|e| e.to_string())?;
            Ok(g.clusters.iter().map(|c| ([0, 1, 2].map(|k| g.points_of(c)[k].place), c.points as usize)).collect())
        };
        let made: Vec<Vec<Key>> = said.par_iter().map(keys).collect::<Result<_>>()?;
        let mut by: FxHashMap<Key, Vec<u32>> = FxHashMap::default();
        for (n, list) in made.iter().enumerate() {
            for k in list {
                by.entry(*k).or_default().push(n as u32);
            }
        }
        Ok(Self { said, by })
    }
    pub fn find(&self, first: [[i32; 3]; 3], points: usize) -> &[u32] {
        self.by.get(&(first, points)).map_or(&[], |l| l)
    }
}
