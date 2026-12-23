//! From a scene pack to working shapes: what is one of a kind goes into the zone's own
//! shape, what is repeated becomes a model with placements. Points get their baked light
//! and look here.

use crate::bvh::Bvh;
use crate::half;
use crate::light::{Caster, Shade, Thing};
use crate::look::{Looks, Spot};
use crate::dag::Surfaces;
use crate::mesh::{Grid, Leaf, Mesh, Piece, Plan, Surface, UV_LOG2, Vert, grid_vec, pack_normal, pos_key};
use crate::wspack::{Alpha, Far, Kind, Pack, Result, Side};
use format::point::{decode_channel, encode_channel, encode_glow};
use format::types::{NearPoint, cluster_flags};
use format::NONE;
use glam::{Affine3A, DVec3, Mat3, Vec2, Vec3, Vec4};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

/// A pack mesh, unpacked.
pub struct Source {
    pub pos: Vec<Vec3>,
    pub nrm: Vec<Vec3>,
    pub uv: Vec<Vec2>,
    pub col: Vec<Vec4>,
    pub extra: Vec<Vec4>,
    pub tris: Vec<[u32; 3]>,
    /// Every triangle has its own flat normal, as low-poly art does.
    pub flat: bool,
    /// Triangles in each loose leaf, if it is a crown of them.
    pub leaf: Option<usize>,
    pub min: Vec3,
    pub max: Vec3,
}

pub fn sources(pack: &Pack) -> Result<Vec<Source>> {
    pack.json
        .meshes
        .par_iter()
        .map(|m| {
            let name = &m.name;
            let v3 = |r| -> Result<Vec<Vec3>> {
                Ok(pack.vectors::<3>(r, name)?.into_iter().map(Vec3::from).collect())
            };
            let pos = v3(m.pos)?;
            let n = pos.len();
            let nrm = m.nrm.map(v3).transpose()?.unwrap_or_default();
            let uv = match m.uv {
                Some(r) => pack.vectors::<2>(r, name)?.into_iter().map(Vec2::from).collect(),
                None => vec![],
            };
            let col = match m.col {
                Some(r) => pack.vectors::<4>(r, name)?.into_iter().map(Vec4::from).collect(),
                None => vec![],
            };
            let mut extra = vec![];
            let mut at = 0;
            for e in m.extra.iter().flatten() {
                extra.resize(n, Vec4::ZERO);
                let size = e.size as usize;
                let list = pack.floats(e.data, size, name)?;
                for (v, x) in extra.iter_mut().zip(list.chunks_exact(size)) {
                    for (k, x) in x.iter().enumerate() {
                        v[at + k] = *x;
                    }
                }
                at += size;
            }
            let tris: Vec<[u32; 3]> =
                pack.indices(m.idx, name)?.as_chunks::<3>().0.to_vec();
            let face = |t: &[u32; 3]| {
                let p = t.map(|v| pos[v as usize]);
                (p[1] - p[0]).cross(p[2] - p[0]).normalize_or_zero()
            };
            let flat = nrm.is_empty()
                || tris.iter().all(|t| {
                    let f = face(t);
                    f == Vec3::ZERO
                        || t.iter().all(|&v| nrm[v as usize].normalize_or_zero().dot(f) > 0.9995)
                });
            let min = pos.iter().copied().fold(Vec3::INFINITY, Vec3::min);
            let max = pos.iter().copied().fold(Vec3::NEG_INFINITY, Vec3::max);
            let leaf = m.leaves.as_ref().filter(|l| l.each != 0 && l.each <= 14).map(|l| l.each as usize);
            Ok(Source { pos, nrm, uv, col, extra, tris, flat, leaf, min, max })
        })
        .collect()
}

pub fn affine(x: &[f32; 12]) -> Affine3A {
    Affine3A::from_mat3_translation(
        Mat3::from_cols_array(&[x[0], x[4], x[8], x[1], x[5], x[9], x[2], x[6], x[10]]),
        Vec3::new(x[3], x[7], x[11]),
    )
}

/// One placement of a pack mesh.
#[derive(Clone, Debug)]
pub struct Placement {
    pub to: Affine3A,
    pub tint: Vec4,
}

/// All placements of one mesh with one material that are treated alike.
#[derive(Clone, Debug)]
pub struct Set {
    pub mesh: usize,
    pub material: usize,
    pub space: usize,
    pub kind: Kind,
    pub far: Far,
    /// Where its copies begin to thin out and where the last is gone, if the author said so.
    pub leave: Option<[f32; 2]>,
    pub diameter: f32,
    pub mover: Option<usize>,
    /// Whether it throws shade.
    pub shade: bool,
    pub list: Vec<Placement>,
}

/// Share of the distance at which copies are gone from which they thin out.
pub const THIN_FROM: f32 = 0.35;

pub fn sets(pack: &Pack) -> Result<Vec<Set>> {
    let mut out: Vec<Set> = Vec::new();
    let mut index: FxHashMap<_, usize> = FxHashMap::default();
    for i in &pack.json.instances {
        let far = i.far.unwrap_or(Far::Auto);
        let shade = i.shade.unwrap_or(true);
        let leave = i.gone.map(|gone| [i.thin.unwrap_or(gone * THIN_FROM), gone]);
        let key = (i.mesh, i.material, i.space, i.kind, far, leave.map(|l| l.map(f32::to_bits)), i.mover, shade);
        let at = *index.entry(key).or_insert_with(|| {
            out.push(Set {
                mesh: i.mesh,
                material: i.material,
                space: i.space,
                kind: i.kind,
                far,
                leave,
                diameter: 0.,
                mover: i.mover,
                shade,
                list: vec![],
            });
            out.len() - 1
        });
        let xf = pack.vectors::<12>(i.xf, "instances.xf")?;
        let tint = i.tint.map(|t| pack.vectors::<4>(t, "instances.tint")).transpose()?;
        out[at].list.extend(xf.iter().enumerate().map(|(k, x)| Placement {
            to: affine(x),
            tint: tint.as_ref().map_or(Vec4::ONE, |t| Vec4::from(t[k])),
        }));
    }
    out.retain(|s| !s.list.is_empty() && !pack.json.meshes[s.mesh].idx.n.eq(&0));
    Ok(out)
}

/// A point before it is rounded.
#[derive(Clone, Copy)]
struct Raw {
    pos: [u32; 3],
    nrm: Vec3,
    uv: Vec2,
    col: Vec4,
    extra: Vec4,
    surface: u32,
    material: u32,
    tint: Vec4,
    /// Not compared: points that are otherwise equal are in one place.
    origin: Vec3,
    /// Whose light it has, if it isn't its own.
    light_of: Option<LightOf>,
}

impl Raw {
    fn bits(&self) -> [u32; 21] {
        let mut b = [0; 21];
        b[..3].copy_from_slice(&self.pos);
        let floats = self
            .nrm
            .to_array()
            .into_iter()
            .chain(self.uv.to_array())
            .chain(self.col.to_array())
            .chain(self.extra.to_array())
            .chain(self.tint.to_array());
        for (b, f) in b[3..].iter_mut().zip(floats) {
            *b = f.to_bits();
        }
        b[20] = self.surface << 8 ^ self.material;
        b
    }
    fn middle(&self, o: &Self) -> Self {
        // The same whichever end comes first.
        let pos = [0, 1, 2].map(|i| (self.pos[i] + o.pos[i]) / 2);
        Self {
            pos,
            nrm: (self.nrm + o.nrm).normalize_or(self.nrm),
            uv: (self.uv + o.uv) / 2.0,
            col: (self.col + o.col) / 2.0,
            extra: (self.extra + o.extra) / 2.0,
            ..*self
        }
    }
}

/// Everything shape building needs to know about the zone.
pub struct Baker<'a> {
    pub pack: &'a Pack,
    pub sources: &'a [Source],
    pub looks: &'a Looks<'a>,
    pub shade: &'a Shade,
    pub stand_ins: &'a StandIns,
    pub surfaces: Surfaces,
    pub near: Vec<NearPoint>,
    pub crown_at: Option<Affine3A>,
    near_index: FxHashMap<NearKey, u32>,
}
type NearKey = [u16; 8];

/// Edges longer than this are cut where light or colour changes along them.
const LONG_EDGE: f32 = 3.0;
const EDGE_ROUNDS: usize = 5;

impl<'a> Baker<'a> {
    pub fn new(
        pack: &'a Pack,
        sources: &'a [Source],
        looks: &'a Looks<'a>,
        shade: &'a Shade,
        stand_ins: &'a StandIns,
    ) -> Self {
        Self {
            pack,
            sources,
            looks,
            shade,
            stand_ins,
            surfaces: Surfaces::default(),
            near: Vec::new(),
            crown_at: None,
            near_index: FxHashMap::default(),
        }
    }

    fn surface(
        &mut self,
        material: usize,
        space: usize,
        flat: bool,
        has_uv: bool,
        loose: bool,
    ) -> u32 {
        use cluster_flags::*;
        let m = &self.pack.json.materials[material];
        let mut flags = match m.alpha {
            Alpha::Opaque => 0,
            Alpha::Mask => MASK,
            Alpha::Blend => BLEND,
            Alpha::Add => ADD,
        };
        if m.side == Side::Double {
            flags |= DOUBLE_SIDED;
        }
        if flat {
            flags |= FLAT;
        }
        if loose {
            flags |= LOOSE;
        }
        if has_uv {
            flags |= HAS_UV;
        }
        if self.looks.is_unlit(material) {
            flags |= UNLIT;
        }
        self.surfaces.add(Surface { material: material as u16, space: space as u8, flags })
    }

    /// Builds one shape out of placed meshes. `in_zone` is false for models, whose points
    /// only shade themselves.
    pub fn shape(&mut self, parts: &[(&Set, &[Placement])], grid: Grid, in_zone: bool) -> Result<(Mesh, Vec<Piece>)> {
        let mut raws: Vec<Raw> = Vec::new();
        let mut index: FxHashMap<[u32; 21], u32> = FxHashMap::default();
        let mut tris: Vec<[u32; 3]> = Vec::new();
        // Triangles of loose leaves, with the plan and number of their leaf.
        let mut loose: Vec<[u32; 3]> = Vec::new();
        let mut leaf_of: Vec<(u32, u32)> = Vec::new();
        for (set, list) in parts {
            let src = &self.sources[set.mesh];
            let plan = self.plan(set.mesh);
            let uses_uv = !src.uv.is_empty() && self.looks.needs_uv(set.material);
            let surface = self.surface(set.material, set.space, src.flat, uses_uv, plan.is_some());
            for p in *list {
                let turn = Mat3::from(p.to.matrix3).inverse().transpose();
                let light_of = self.stand_ins.of(set, &self.crown_at.unwrap_or(p.to));
                let ids: Vec<u32> = (0..src.pos.len())
                    .map(|i| {
                        let at = p.to.transform_point3(src.pos[i]);
                        let nrm = if src.flat {
                            Vec3::ZERO
                        } else {
                            (turn * src.nrm[i]).normalize_or(Vec3::Y)
                        };
                        let raw = Raw {
                            pos: grid.encode(at.as_dvec3()),
                            nrm,
                            uv: if uses_uv { src.uv[i] } else { Vec2::ZERO },
                            col: src.col.get(i).copied().unwrap_or(Vec4::ONE),
                            extra: src.extra.get(i).copied().unwrap_or(Vec4::ZERO),
                            surface,
                            material: set.material as u32,
                            tint: p.tint,
                            origin: p.to.translation.into(),
                            light_of,
                        };
                        *index.entry(raw.bits()).or_insert_with(|| {
                            raws.push(raw);
                            raws.len() as u32 - 1
                        })
                    })
                    .collect();
                for (k, t) in src.tris.iter().enumerate() {
                    let t = t.map(|v| ids[v as usize]);
                    let p = t.map(|v| raws[v as usize].pos);
                    if p[0] != p[1] && p[1] != p[2] && p[2] != p[0] {
                        match (plan, src.leaf) {
                            (Some(plan), Some(each)) => {
                                loose.push(t);
                                leaf_of.push((plan, (k / each) as u32));
                            }
                            _ => tris.push(t),
                        }
                    }
                }
            }
        }
        drop(index);

        let mut done: Vec<([u8; 4], [u8; 2])> = Vec::new();
        for round in 0..=EDGE_ROUNDS {
            let all: Vec<_> = tris.iter().chain(&loose).copied().collect();
            self.bake(&mut raws, &all, grid, in_zone, &mut done)?;
            if std::env::var_os("COOK_TRACE").is_some() && in_zone {
                eprintln!("round {round}: {} triangles, {} points", tris.len(), raws.len());
            }
            if round == EDGE_ROUNDS || !self.cut_edges(&mut raws, &mut tris, grid, in_zone, &done)? {
                break;
            }
        }

        let needs_near: Vec<bool> =
            (0..self.pack.json.materials.len()).map(|m| self.looks.needs_near(m)).collect();
        let verts: Vec<Vert> = raws
            .iter()
            .zip(&done)
            .map(|(r, (color, light))| {
                let near = if needs_near[r.material as usize] {
                    let c = r.col * r.tint;
                    let key: NearKey = std::array::from_fn(|i| {
                        half::encode(if i < 4 { c[i] } else { r.extra[i - 4] })
                    });
                    *self.near_index.entry(key).or_insert_with(|| {
                        self.near.push(NearPoint {
                            color: [key[0], key[1], key[2], key[3]],
                            extra: [key[4], key[5], key[6], key[7]],
                        });
                        self.near.len() as u32 - 1
                    })
                } else {
                    NONE
                };
                let uv = r.uv.to_array().map(|v| {
                    (v as f64 * 2f64.powi(UV_LOG2)).round().clamp(-1e9, 1e9) as i32
                });
                Vert {
                    pos: r.pos,
                    uv,
                    color: *color,
                    normal: pack_normal(r.nrm),
                    light: *light,
                    near,
                    surface: r.surface,
                }
            })
            .collect();
        let mut pieces: Vec<Piece> = Vec::new();
        let mut last = None;
        for (t, &(plan, index)) in loose.iter().zip(&leaf_of) {
            // Copies of one crown follow each other, so a leaf's triangles are together.
            if last != Some((plan, index)) {
                last = Some((plan, index));
                pieces.push(Piece {
                    leaf: Leaf { plan, index, step: 0, verts: 0, tris: 0 },
                    verts: vec![],
                    tris: vec![],
                });
            }
            let Some(p) = pieces.last_mut() else { continue };
            let ids = t.map(|v| {
                let v = verts[v as usize];
                p.verts.iter().position(|o| *o == v).unwrap_or_else(|| {
                    p.verts.push(v);
                    p.verts.len() - 1
                }) as u8
            });
            p.tris.push(ids);
            (p.leaf.verts, p.leaf.tris) = (p.verts.len() as u8, p.tris.len() as u8);
        }
        Ok((Mesh::build(tris.iter().map(|t| t.map(|v| verts[v as usize]))), pieces))
    }

    /// The plan of a crown of loose leaves.
    fn plan(&mut self, mesh: usize) -> Option<u32> {
        let l = self.pack.json.meshes[mesh].leaves.as_ref()?;
        // Bigger boughs keep their geometry. The leaf schedule is for small cards only.
        if l.each == 0 || l.each > 14 { return None; }
        let plan = Plan::new(&l.steps);
        let plans = &mut self.surfaces.plans;
        let at = plans.iter().position(|p| *p == plan).unwrap_or_else(|| {
            plans.push(plan);
            plans.len() - 1
        });
        Some(at as u32)
    }

    /// Fills in light and look for points that don't have them yet, and one normal for
    /// all points of a flat-shaded surface that share a place.
    fn bake(
        &self,
        raws: &mut [Raw],
        tris: &[[u32; 3]],
        grid: Grid,
        in_zone: bool,
        done: &mut Vec<([u8; 4], [u8; 2])>,
    ) -> Result<()> {
        let first = done.len();
        let new = raws.len() - first;
        // Up to six triangles around each new point.
        let mut around: Vec<Vec<u32>> = vec![Vec::new(); new];
        for (i, t) in tris.iter().enumerate() {
            for &v in t {
                if let Some(l) = (v as usize).checked_sub(first).map(|v| &mut around[v])
                    && l.len() < 6
                {
                    l.push(i as u32);
                }
            }
        }
        let place = |v: u32| grid.decode(raws[v as usize].pos).as_vec3();
        let face = |t: &[u32; 3]| {
            let p = t.map(|v| grid_vec(raws[v as usize].pos));
            (p[1] - p[0]).cross(p[2] - p[0])
        };
        let mut flat: FxHashMap<(u64, u32), DVec3> = FxHashMap::default();
        for t in tris {
            let r = &raws[t[0] as usize];
            if self.surfaces.list[r.surface as usize].is_flat() {
                let n = face(t);
                for &v in t {
                    if v as usize >= first {
                        *flat.entry((pos_key(raws[v as usize].pos), r.surface)).or_default() += n;
                    }
                }
            }
        }
        let normals: Vec<Vec3> = raws[first..]
            .iter()
            .map(|r| match flat.get(&(pos_key(r.pos), r.surface)) {
                Some(n) => n.normalize_or(DVec3::Y).as_vec3(),
                None => r.nrm,
            })
            .collect();
        let spots: Vec<(u32, Spot)> = (0..new)
            .into_par_iter()
            .map(|i| {
                let r = &raws[first + i];
                let p = place((first + i) as u32);
                let (mut spots, mut size, mut uv_size) = (vec![], 0f32, 0f32);
                for &t in &around[i] {
                    let t = &tris[t as usize];
                    let c = (place(t[0]) + place(t[1]) + place(t[2])) / 3.0;
                    // A fifth of the way in, but no more than a metre.
                    let d = (c - p) * 0.2;
                    spots.push(p + d.clamp_length_max(1.0));
                    size = size.max(p.distance(c));
                    let uv = (raws[t[0] as usize].uv + raws[t[1] as usize].uv
                        + raws[t[2] as usize].uv)
                        / 3.0;
                    uv_size = uv_size.max(uv.distance(r.uv));
                }
                let surface = &self.surfaces.list[r.surface as usize];
                let light = if let Some(LightOf::Copy(light)) = r.light_of {
                    light
                } else if in_zone || self.crown_at.is_some() {
                    // A single static crown has one known place. Sample the world there,
                    // retaining the light of each leaf instead of the shadow at one height.
                    let mut normal = normals[i];
                    if let Some(to) = self.crown_at {
                        for p in &mut spots { *p = to.transform_point3(*p); }
                        normal = (Mat3::from(to.matrix3).inverse().transpose() * normal).normalize_or(Vec3::Y);
                    }
                    let s = &self.pack.json.spaces[surface.space as usize];
                    let sun = s.sun.as_ref().map(|s| Vec3::from(s.dir));
                    let but = r.light_of.as_ref().and_then(LightOf::without);
                    let l = self.shade.without(but, surface.space as usize, &spots, normal, sun);
                    if surface.flags & cluster_flags::DOUBLE_SIDED != 0 {
                        // Thin things are lit from whichever side is brighter.
                        let b = self.shade.without(but, surface.space as usize, &spots, -normal, sun);
                        [l[0].max(b[0]), l[1].max(b[1])]
                    } else {
                        l
                    }
                } else {
                    [1.0, 1.0]
                };
                // A block that stands once is looked at where it stands, as it is lit there: a
                // shader may go by its place in the zone.
                let (at, facing, stands) = self.stood(p, normals[i], r.origin);
                (r.material, Spot {
                    pos: at,
                    normal: facing,
                    uv: r.uv,
                    uv_size,
                    color: r.col * r.tint,
                    extra: r.extra,
                    light,
                    space: surface.space as usize,
                    size,
                    origin: stands,
                })
            })
            .collect();
        let looks = self.looks.many(&spots)?;
        for ((r, n), (look, (_, spot))) in
            raws[first..].iter_mut().zip(normals).zip(looks.iter().zip(&spots))
        {
            r.nrm = n;
            let c = look.color.map(encode_channel);
            let light = spot.light.map(|v| (v * 255.0).round() as u8);
            done.push(([c[0], c[1], c[2], encode_glow(look.glow)], light));
        }
        Ok(())
    }

    /// Where a point of a shape stands in the zone, which way it faces there and where its
    /// copy stands. Only a block with one known place is moved.
    fn stood(&self, pos: Vec3, normal: Vec3, origin: Vec3) -> (Vec3, Vec3, Vec3) {
        let Some(to) = self.crown_at else {
            return (pos, normal, origin);
        };
        let turn = Mat3::from(to.matrix3).inverse().transpose();
        (
            to.transform_point3(pos),
            (turn * normal).normalize_or(Vec3::Y),
            to.transform_point3(origin),
        )
    }
    /// Splits long edges whose middle looks different from its ends. Both triangles at an
    /// edge see the same split, since it depends on nothing but the edge's two places.
    fn cut_edges(
        &self,
        raws: &mut Vec<Raw>,
        tris: &mut Vec<[u32; 3]>,
        grid: Grid,
        in_zone: bool,
        done: &[([u8; 4], [u8; 2])],
    ) -> Result<bool> {
        let long = (LONG_EDGE as f64 / grid.step()).powi(2);
        type Edge = (u64, u64);
        let edge = |raws: &[Raw], a: u32, b: u32| -> Edge {
            let (a, b) = (pos_key(raws[a as usize].pos), pos_key(raws[b as usize].pos));
            (a.min(b), a.max(b))
        };
        let mut list: Vec<(Edge, u32, u32)> = Vec::new();
        for t in tris.iter() {
            for k in 0..3 {
                let (a, b) = (t[k], t[(k + 1) % 3]);
                let d = grid_vec(raws[a as usize].pos) - grid_vec(raws[b as usize].pos);
                if d.length_squared() > long {
                    list.push((edge(raws, a, b), a.min(b), a.max(b)));
                }
            }
        }
        list.sort_unstable();
        list.dedup();
        let spots: Vec<(u32, Spot)> = list
            .par_iter()
            .map(|&(_, a, b)| {
                let (ra, rb) = (&raws[a as usize], &raws[b as usize]);
                let m = ra.middle(rb);
                let p = grid.decode(m.pos).as_vec3();
                let s = &self.surfaces.list[m.surface as usize];
                let (at, facing, stands) = self.stood(p, m.nrm, m.origin);
                let light = if let Some(LightOf::Copy(light)) = m.light_of {
                    light
                } else if in_zone || self.crown_at.is_some() {
                    let sun = self.pack.json.spaces[s.space as usize].sun.as_ref();
                    let but = m.light_of.as_ref().and_then(LightOf::without);
                    self.shade.without(but, s.space as usize, &[at], facing, sun.map(|s| Vec3::from(s.dir)))
                } else {
                    [1.0; 2]
                };
                (m.material, Spot {
                    pos: at,
                    normal: facing,
                    uv: m.uv,
                    uv_size: ra.uv.distance(rb.uv) / 4.0,
                    color: m.col * m.tint,
                    extra: m.extra,
                    light,
                    space: s.space as usize,
                    size: grid.decode(ra.pos).distance(grid.decode(rb.pos)) as f32 / 4.0,
                    origin: stands,
                })
            })
            .collect();
        let looks = self.looks.many(&spots)?;
        let cut: Vec<Option<Edge>> = list
            .iter()
            .zip(spots.iter().zip(&looks))
            .map(|(&(e, a, b), ((_, spot), look))| {
                let (along, light) = (spot.size * 4.0, spot.light);
                let (da, db) = (&done[a as usize], &done[b as usize]);
                let mut off = 0f32;
                for k in 0..2 {
                    let ends = (da.1[k] as f32 + db.1[k] as f32) / 510.0;
                    off = off.max((light[k] - ends).abs() * 0.7);
                }
                for k in 0..3 {
                    let ends = (decode_channel(da.0[k]) + decode_channel(db.0[k])) / 2.0;
                    off = off.max((look.color[k].clamp(0.0, 1.0).sqrt() - ends.sqrt()).abs());
                }
                // The longer the edge, the smaller a difference is worth a point.
                (off > 0.22 / (along / LONG_EDGE).sqrt()).then_some(e)
            })
            .collect();
        if std::env::var_os("COOK_TRACE").is_some() && in_zone {
            // What the cuts are for: light alone, colour alone, or both.
            let mut why = [0usize; 4];
            for (&(_, a, b), ((_, spot), look)) in list.iter().zip(spots.iter().zip(&looks)) {
                let limit = 0.22 / (spot.size * 4.0 / LONG_EDGE).sqrt();
                let (da, db) = (&done[a as usize], &done[b as usize]);
                let light = (0..2).any(|k| {
                    (spot.light[k] - (da.1[k] as f32 + db.1[k] as f32) / 510.0).abs() * 0.7 > limit
                });
                let color = (0..3).any(|k| {
                    let ends = (decode_channel(da.0[k]) + decode_channel(db.0[k])) / 2.0;
                    (look.color[k].clamp(0.0, 1.0).sqrt() - ends.sqrt()).abs() > limit
                });
                why[light as usize + 2 * color as usize] += 1;
            }
            eprintln!(
                "cut_edges: {} triangles, {} long edges: {} stay, cut for light {}, colour {}, both {}",
                tris.len(), list.len(), why[0], why[1], why[2], why[3]
            );
        }
        let mut cut: Vec<Edge> = cut.into_iter().flatten().collect();
        cut.sort_unstable();
        cut.dedup();
        if cut.is_empty() {
            return Ok(false);
        }
        let is_cut = |raws: &[Raw], a: u32, b: u32| cut.binary_search(&edge(raws, a, b)).is_ok();
        let mut middles: FxHashMap<(u32, u32), u32> = FxHashMap::default();
        let mut out = Vec::with_capacity(tris.len() + cut.len() * 2);
        for t in tris.iter() {
            let m = [0, 1, 2].map(|k| {
                let (a, b) = (t[k], t[(k + 1) % 3]);
                is_cut(raws, a, b).then(|| {
                    *middles.entry((a.min(b), a.max(b))).or_insert_with(|| {
                        let m = raws[a.min(b) as usize].middle(&raws[a.max(b) as usize]);
                        raws.push(m);
                        raws.len() as u32 - 1
                    })
                })
            });
            split(*t, m, |a, b| {
                let d = |v: u32| grid_vec(raws[v as usize].pos);
                d(a).distance_squared(d(b))
            }, &mut out);
        }
        out.retain(|t| {
            let p = t.map(|v| raws[v as usize].pos);
            p[0] != p[1] && p[1] != p[2] && p[2] != p[0]
        });
        *tris = out;
        Ok(true)
    }
}

/// Cuts a triangle at the given edge middles (of edges 01, 12 and 20).
fn split(
    t: [u32; 3],
    m: [Option<u32>; 3],
    length: impl Fn(u32, u32) -> f64,
    out: &mut Vec<[u32; 3]>,
) {
    let [a, b, c] = t;
    match m {
        [None, None, None] => out.push(t),
        [Some(x), None, None] => out.extend([[a, x, c], [x, b, c]]),
        [None, Some(_), None] => split([b, c, a], [m[1], m[2], m[0]], length, out),
        [None, None, Some(_)] => split([c, a, b], [m[2], m[0], m[1]], length, out),
        [Some(x), Some(y), None] => {
            out.push([x, b, y]);
            if length(a, y) <= length(x, c) {
                out.extend([[a, x, y], [a, y, c]]);
            } else {
                out.extend([[a, x, c], [x, y, c]]);
            }
        }
        [None, Some(_), Some(_)] => split([b, c, a], [m[1], m[2], m[0]], length, out),
        [Some(_), None, Some(_)] => split([c, a, b], [m[2], m[0], m[1]], length, out),
        [Some(x), Some(y), Some(z)] => {
            out.extend([[a, x, z], [x, b, y], [z, y, c], [x, y, z]]);
        }
    }
}

/// Where a copy that stands in for another one from afar has its light from.
#[derive(Clone, Copy, Debug)]
pub enum LightOf {
    /// The other one is lit as a copy: this is its light.
    Copy([f32; 2]),
    /// The other one is lit point by point. So is this one, as if the other weren't there.
    Without(Thing),
}

impl LightOf {
    pub fn without(&self) -> Option<&Thing> {
        match self {
            Self::Copy(_) => None,
            Self::Without(t) => Some(t),
        }
    }
}

/// A shape that leaves often has a plainer one in the same place, which stays longer and throws no shade. That one
/// lies inside the first, whose shade would make it dark, and it would show as soon as the first is gone.
#[derive(Default)]
pub struct StandIns(FxHashMap<(usize, usize, [u32; 12]), LightOf>);

fn place_key(to: &Affine3A) -> [u32; 12] {
    to.to_cols_array().map(f32::to_bits)
}

const STAND_INS: bool = false;

impl StandIns {
    /// `light`: that of a copy of the set with this number, or None if the set is lit point by point.
    pub fn find(sources: &[Source], sets: &[Set], light: impl Fn(usize, &Placement) -> Option<[f32; 2]> + Sync) -> Self {
        // Off for now: of a tree's crown and trunk it may pick the trunk, which stands in the crown's shade.
        let quiet: Vec<&Set> = sets.iter().filter(|s| STAND_INS && !s.shade && s.mover.is_none()).collect();
        let wanted: FxHashSet<_> = quiet.iter().flat_map(|s| s.list.iter().map(|p| (s.space, place_key(&p.to)))).collect();
        let mut there: FxHashMap<_, Vec<(usize, usize)>> = FxHashMap::default();
        for (i, s) in sets.iter().enumerate() {
            if s.shade && s.mover.is_none() && (s.leave.is_some() || s.far == Far::None) {
                for (k, p) in s.list.iter().enumerate() {
                    let key = (s.space, place_key(&p.to));
                    if wanted.contains(&key) {
                        there.entry(key).or_default().push((i, k));
                    }
                }
            }
        }
        // How far two boxes are from being the same, as a share of the larger one. Whole layers of a zone also
        // stand in one place, and have nothing to do with each other.
        let apart = |a: &Source, b: &Source| {
            let size = (a.max - a.min).max(b.max - b.min).max(Vec3::splat(1e-3));
            ((a.min - b.min).abs().max((a.max - b.max).abs()) / size).max_element()
        };
        let list: Vec<_> = quiet
            .par_iter()
            .flat_map_iter(|s| s.list.iter().map(move |p| (*s, p)))
            .filter_map(|(s, p)| {
                let to = place_key(&p.to);
                let near = |i: usize| apart(&sources[s.mesh], &sources[sets[i].mesh]);
                let (i, k) = *there.get(&(s.space, to))?.iter().min_by(|a, b| near(a.0).total_cmp(&near(b.0)).then(a.cmp(b)))?;
                if near(i) > 0.4 {
                    return None;
                }
                let other = &sets[i];
                let light = match light(i, &other.list[k]) {
                    Some(l) => LightOf::Copy(l),
                    None => LightOf::Without(Thing::new(other.mesh, p.to)),
                };
                Some(((s.space, s.mesh, to), light))
            })
            .collect();
        Self(list.into_iter().collect())
    }
    pub fn len(&self) -> usize {
        self.0.len()
    }
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
    pub fn of(&self, set: &Set, to: &Affine3A) -> Option<LightOf> {
        if set.shade || set.mover.is_some() || self.is_empty() {
            return None;
        }
        self.0.get(&(set.space, set.mesh, place_key(to))).copied()
    }
}

/// Everything still in the zone, for shadows, by space: islands don't darken the sea floor
/// below them, which has a light of its own. Plants and see-through things are left out:
/// they are too fine for light on points.
pub fn shade(pack: &Pack, sources: &[Source], sets: &[Set]) -> Shade {
    let trees: Vec<Bvh> = sources
        .par_iter()
        .map(|s| {
            let t: Vec<_> = s.tris.iter().map(|t| t.map(|v| s.pos[v as usize])).collect();
            Bvh::new(&t)
        })
        .collect();
    let mut casters: Vec<Vec<Caster>> = pack.json.spaces.iter().map(|_| Vec::new()).collect();
    for s in sets {
        let m = &pack.json.materials[s.material];
        let clear = matches!(m.alpha, Alpha::Blend | Alpha::Add);
        if !s.shade || s.mover.is_some() || s.kind == Kind::Plant || clear {
            continue;
        }
        let src = &sources[s.mesh];
        for p in &s.list {
            let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
            for k in 0..8 {
                let pick = |i: usize| if k >> i & 1 == 0 { src.min[i] } else { src.max[i] };
                let c = p.to.transform_point3(Vec3::new(pick(0), pick(1), pick(2)));
                min = min.min(c);
                max = max.max(c);
            }
            casters[s.space].push(Caster { mesh: s.mesh, to_zone: p.to, min, max });
        }
    }
    Shade::new(trees, &casters)
}
