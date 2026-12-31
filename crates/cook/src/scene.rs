//! From a scene pack to working shapes: what is one of a kind goes into the zone's own
//! shape, what is repeated becomes a model with placements. Points get their baked light
//! and look here.

use crate::bvh::Bvh;
use crate::half;
use crate::light::{Caster, Shade};
use crate::look::{Looks, Spot};
use crate::dag::{Calm, Surfaces};
use crate::stand_ins::{LightOf, StandIns};
use crate::mesh::{Grid, Leaf, Mesh, Piece, Plan, Surface, UV_LOG2, Vert, grid_vec, pack_normal, pos_key};
use crate::wspack::{Alpha, Far, Kind, Pack, Result, Side};
use format::point::{decode_channel, encode_channel, encode_glow};
use format::types::{NearPoint, cluster_flags};
use format::NONE;
use glam::{Affine3A, DVec3, Mat3, Vec2, Vec3, Vec4};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

/// A pack mesh, unpacked.
#[derive(Clone)]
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
            let closed = tris.iter().all(|t| face(t) == Vec3::ZERO);
            let flat = nrm.is_empty()
                || !closed && tris.iter().all(|t| {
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
    /// So many times later do its coarser steps come, see `Instances::rounder`.
    pub rounder: f32,
    /// Up to where it is loaded at full detail, if the author wants it further than it is drawn.
    pub loads: Option<f32>,
    /// It stands in from afar for something that leaves, and isn't drawn nearer than this. See `stand_ins::starts`.
    pub starts: Option<f32>,
    pub diameter: f32,
    pub mover: Option<usize>,
    /// Whether it throws shade.
    pub shade: bool,
    /// Whether the room lets it throw a shadow, see `Instances::casts`. Unlike `shade` this is no matter of the cook's alone.
    pub casts: bool,
    /// People go through it, as its author says.
    pub soft: bool,
    /// Its material's name has a word for something soft, and its author says that it holds people all the same.
    pub firm: bool,
    /// Whether nothing throws shade on it, its own parts included. Never in a space without a sun.
    pub full_sun: bool,
    /// No light is stored for it: its shader has its own. See `Material::own_light`.
    pub own_light: bool,
    /// The wood of a tree: it stands wherever loose leaves stand, and is hidden among them.
    pub hidden: bool,
    /// Its author calls it undergrowth: `Instances::undergrowth`.
    pub low: bool,
    /// A small plant of a crowd, see `mark_small`.
    pub small: bool,
    /// Strands, `Instances::strands`, of a crowd that is too tall to be a small one, see `mark_small`.
    pub hangs: bool,
    /// A bush of loose cards, see `mark_cards`.
    pub cards: bool,
    pub list: Vec<Placement>,
}

/// Share of the distance at which copies are gone from which they thin out.
pub const THIN_FROM: f32 = 0.35;

/// Whatever stands in the same places as a crown of loose leaves is a tree's wood. A thing that stands only once doesn't
/// count: a whole town may be one mesh at zero, and its leaves another.
pub fn mark_wood(sets: &mut [Set], leaves: impl Fn(&Set) -> bool) {
    let places = |s: &Set| s.list.iter().map(|p| p.to.translation.to_array().map(f32::to_bits)).collect::<Vec<_>>();
    let crowns: FxHashSet<[u32; 3]> = sets.iter().filter(|s| leaves(s) && s.list.len() > 1).flat_map(places).collect();
    for s in sets.iter_mut().filter(|s| s.list.len() > 1 && s.mover.is_none()) {
        s.hidden = !leaves(s) && places(s).iter().filter(|p| crowns.contains(*p)).count() * 10 >= s.list.len() * 9;
    }
}

/// So many copies of a shape are a crowd.
const CROWD: usize = 500;
/// How tall a small plant is at most, in metres, the mean of its copies.
const SMALL: f32 = 2.0;

/// Small plants that stand one by one in a crowd: what its author calls a plant or undergrowth, `CROWD` times
/// or more in all its shapes together, and `SMALL` tall at most. They cover one another like those of a field, and get its rule from 62 m on.
/// Shrubs aren't among them: there are fewer, and each is seen alone.
/// Nor are strands, as their author calls them: thousands of them, but metres long. They only lose their beads.
pub fn mark_small(sets: &mut [Set], src: &[Source], pack: &Pack) {
    let mut crowds: FxHashMap<&str, usize> = FxHashMap::default();
    for s in sets.iter().filter(|s| s.mover.is_none()) {
        *crowds.entry(&pack.json.meshes[s.mesh].name).or_default() += s.list.len();
    }
    for s in sets.iter_mut() {
        if s.mover.is_some() || crowds[pack.json.meshes[s.mesh].name.as_str()] < CROWD {
            s.hangs = false;
            continue;
        }
        let tall = s.list.iter().map(|p| p.to.matrix3.y_axis.length()).sum::<f32>() / s.list.len() as f32;
        s.small = (s.kind == Kind::Plant || s.low) && (src[s.mesh].max.y - src[s.mesh].min.y) * tall <= SMALL;
        s.hangs &= !s.small;
    }
}

/// Bushes that are nothing but loose cards with pictures of twigs: `FEW` cards or more of up to four triangles, most of
/// what one sees, a hundred copies or more, and no author who said how its leaves get fewer. No card can get simpler, so
/// a bush kept them all until it went at once: see `Builder::thin_cards`.
pub fn mark_cards(sets: &mut [Set], src: &[Source], pack: &Pack) {
    const FEW: usize = 100;
    for s in sets.iter_mut().filter(|s| s.list.len() >= 100 && s.mover.is_none() && !s.hidden) {
        let (m, shape) = (&pack.json.meshes[s.mesh], &src[s.mesh]);
        if pack.json.materials[s.material].alpha != Alpha::Mask || m.leaves.is_some() || m.uv.is_none() {
            continue;
        }
        let mut at: FxHashMap<[u32; 3], u64> = FxHashMap::default();
        let ids: Vec<[u64; 3]> = shape.tris.iter().map(|t| t.map(|v| *at.entry(shape.pos[v as usize].to_array().map(f32::to_bits)).or_insert(u64::from(v)))).collect();
        let (mut few, mut on, mut all) = (0, 0.0, 0.0);
        for list in crate::mesh::hanging(&ids) {
            let area = |t: &usize| {
                let [a, b, c] = shape.tris[*t].map(|v| shape.pos[v as usize]);
                (b - a).cross(c - a).length()
            };
            let area: f32 = list.iter().map(area).sum();
            all += area;
            if list.len() <= CARD_TRIANGLES {
                (few, on) = (few + 1, on + area);
            }
        }
        s.cards = few >= FEW && on > 0.8 * all;
    }
}
/// A card has no more triangles than this.
pub const CARD_TRIANGLES: usize = 4;

pub fn sets(pack: &Pack) -> Result<Vec<Set>> {
    let mut out: Vec<Set> = Vec::new();
    let mut index: FxHashMap<_, usize> = FxHashMap::default();
    let marked: rustc_hash::FxHashSet<usize> = pack.json.colliders.iter().filter_map(|c| c.instances).collect();
    for (n, i) in pack.json.instances.iter().enumerate() {
        let far = i.far.unwrap_or(Far::Auto);
        let shade = i.shade.unwrap_or(true);
        let casts = i.casts.unwrap_or(true);
        let soft = i.solid == Some(false);
        // Only where the word would count: whatever else is marked solid stays together with what isn't. In a tree it is about the trunk.
        let firm = !soft && i.kind != Kind::Tree && marked.contains(&n) && crate::solid::sounds_soft(&pack.json.materials[i.material].name);
        let full_sun = pack.json.materials[i.material].takes_shade == Some(false) && pack.json.spaces[i.space].sun.is_some();
        let own_light = pack.json.materials[i.material].own_light == Some(true);
        let full_sun = full_sun || own_light;
        let leave = i.gone.map(|gone| [i.thin.unwrap_or(gone * THIN_FROM), gone]);
        let loads = i.loads.filter(|l| i.gone.is_some_and(|gone| *l > gone));
        let hangs = i.strands == Some(true) && i.kind == Kind::Plant;
        let low = i.undergrowth == Some(true);
        // (no more than twelve parts: a longer tuple can't be a key)
        let key = (i.mesh, i.material, i.space, i.kind, hangs, low, far, (leave.map(|l| l.map(f32::to_bits)), [loads, i.starts].map(|v| v.map(f32::to_bits)), i.rounder), i.mover, shade, casts, (soft, firm));
        let at = *index.entry(key).or_insert_with(|| {
            out.push(Set {
                mesh: i.mesh,
                material: i.material,
                space: i.space,
                kind: i.kind,
                far,
                leave,
                rounder: i.rounder.unwrap_or(1) as f32,
                loads,
                starts: i.starts,
                diameter: 0.,
                mover: i.mover,
                shade,
                casts,
                soft,
                firm,
                full_sun,
                own_light,
                hidden: false,
                small: false,
                hangs,
                low,
                cards: false,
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
struct Raw<'a> {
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
    light_of: Option<&'a LightOf>,
    /// Whether it has the whole sun: so does all of its material.
    full_sun: bool,
    /// And the whole sky: no light is stored for it.
    own_light: bool,
    /// Its long edges stay: see `GONE_BEFORE_BAKED`.
    uncut: bool,
    /// The number of its shape, from 1 on, if that one is a [`Calm`] and has the point for itself. 0 for all others.
    calm: u32,
}

impl Raw<'_> {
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

/// By material: which of its shader's extra numbers name a kind. A mesh says in what order it has them.
fn named(pack: &Pack) -> Vec<[bool; 4]> {
    let mut out = vec![[false; 4]; pack.json.materials.len()];
    for i in &pack.json.instances {
        let shader = pack.json.materials[i.material].surface.as_ref().map(|s| &pack.json.shaders[s.shader]);
        let Some(kinds) = shader.and_then(|s| s.kinds.as_ref()) else { continue };
        let mut at = 0;
        for e in pack.json.meshes[i.mesh].extra.iter().flatten() {
            let size = e.size as usize;
            if kinds.contains(&e.name) {
                out[i.material].iter_mut().skip(at).take(size).for_each(|k| *k = true);
            }
            at += size;
        }
    }
    out
}

/// Everything shape building needs to know about the zone.
pub struct Baker<'a> {
    pub pack: &'a Pack,
    pub sources: &'a [Source],
    pub looks: &'a Looks<'a>,
    pub shade: &'a Shade,
    /// How well corners give the light of their faces, over all shapes so far.
    pub faces: Faces,
    pub stand_ins: &'a StandIns,
    pub surfaces: Surfaces,
    /// Triangles of puffs that no shader can open, by material: two of their corners agree in everything.
    pub stuck: std::collections::BTreeMap<u16, usize>,
    pub near: Vec<NearPoint>,
    pub crown_at: Option<Affine3A>,
    pub calm: &'a [Calm],
    near_index: FxHashMap<NearKey, u32>,
}
/// What the bake gives each point: its colour, its light, and its [`Surfaces::more`].
type Baked<'a> = (&'a mut Vec<([u8; 4], [u8; 2])>, &'a mut Vec<[i8; 3]>);
/// What makes a point's own values, and how much more it shows from near: see `Surfaces::more`.
type NearKey = ([u16; 8], [i8; 3]);

/// Below this, of 255, in sun and sky no light comes to a place at all: mostly it lies inside something.
pub const NO_LIGHT: u8 = 5;
/// Edges longer than this are cut where light or colour changes along them.
pub const LONG_EDGE: f32 = 3.0;
/// Metres. What has its own light and is gone by here is never cut for the baked look, which begins at 160 m: hardly a tenth of
/// it is mixed in by then.
const GONE_BEFORE_BAKED: f32 = 175.0;
/// Metres across, from its longest side to the corner over it, from which a face isn't thin.
const WIDE_FACE: f32 = 1.0;
const EDGE_ROUNDS: usize = 5;

impl<'a> Baker<'a> {
    pub fn new(
        pack: &'a Pack,
        sources: &'a [Source],
        looks: &'a Looks<'a>,
        shade: &'a Shade,
        stand_ins: &'a StandIns,
    ) -> Self {
        let mut surfaces = Surfaces::new(crate::marks::puffs(pack, sources), pack.far_looks().unwrap_or_default());
        surfaces.named = named(pack);
        Self {
            pack,
            sources,
            looks,
            shade,
            stand_ins,
            faces: Faces::default(),
            surfaces,
            stuck: Default::default(),
            near: Vec::new(),
            crown_at: None,
            calm: &[],
            near_index: FxHashMap::default(),
        }
    }

    fn calm_of(&self, mesh: usize) -> Option<&'a Calm> {
        self.calm.iter().find(|c| self.pack.json.meshes[mesh].name.starts_with(&c.name))
    }

    fn surface(
        &mut self,
        set: &Set,
        flat: bool,
        has_uv: bool,
        loose: bool,
    ) -> u32 {
        use cluster_flags::*;
        let (material, space) = (set.material, set.space);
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
        flags |= self.looks.finish(material) << format::far::FINISH_AT;
        if !set.casts {
            flags |= NO_SHADOW;
        }
        self.surfaces.add(Surface { material: material as u16, space: space as u8, flags })
    }

    /// Builds one shape out of placed meshes. `in_zone` is false for models, whose points
    /// only shade themselves.
    pub fn shape(&mut self, parts: &[(&Set, &[Placement])], grid: Grid, in_zone: bool) -> Result<(Mesh, Vec<Piece>)> {
        let mut raws: Vec<Raw<'_>> = Vec::new();
        let mut index: FxHashMap<[u32; 21], u32> = FxHashMap::default();
        let mut tris: Vec<[u32; 3]> = Vec::new();
        // Triangles of loose leaves, with the plan and number of their leaf.
        let mut loose: Vec<[u32; 3]> = Vec::new();
        let mut leaf_of: Vec<(u32, u32)> = Vec::new();
        for (set, list) in parts {
            let src = &self.sources[set.mesh];
            let plan = self.plan(set.mesh);
            let leaves = plan.is_some() || self.pack.json.materials[set.material].alpha == Alpha::Mask;
            if leaves && !matches!(self.looks.finish(set.material), 0 | format::far::MATT) {
                let m = &self.pack.json.materials[set.material];
                return Err(format!("materials[{}] ({}): loose leaves and what is cut out are matt or not; their shader's `matt` can't say how rough they are far away", set.material, m.name));
            }
            let uses_uv = !src.uv.is_empty() && self.looks.needs_uv(set.material);
            let surface = self.surface(set, src.flat, uses_uv, plan.is_some());
            let calm = if in_zone && self.calm_of(set.mesh).is_some() { set.mesh as u32 + 1 } else { 0 };
            for p in *list {
                let turn = Mat3::from(p.to.matrix3).inverse().transpose();
                let light_of = self.stand_ins.of(set, &self.crown_at.map_or(p.to, |to| to * p.to));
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
                            full_sun: set.full_sun,
                            own_light: set.own_light,
                            uncut: set.own_light && set.leave.is_some_and(|l| l[1] <= GONE_BEFORE_BAKED),
                            calm,
                        };
                        let at = *index.entry(raw.bits()).or_insert_with(|| {
                            raws.push(raw);
                            raws.len() as u32 - 1
                        });
                        // A point that another shape has too belongs to none.
                        if raws[at as usize].calm != calm {
                            raws[at as usize].calm = 0;
                        }
                        at
                    })
                    .collect();
                for (k, t) in src.tris.iter().enumerate() {
                    let t = t.map(|v| ids[v as usize]);
                    let p = t.map(|v| raws[v as usize].pos);
                    let puff = self.surfaces.is_puff(surface);
                    if puff || p[0] != p[1] && p[1] != p[2] && p[2] != p[0] {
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
        // What throws no shade is mostly small or thin, and light that changes along it isn't worth points. But some of it is a
        // cliff: there a face without points in it took the shade of one corner all over, 25 m2 of it.
        let mut whole: FxHashSet<u64> = FxHashSet::default();
        if in_zone {
            for shade in [false, true] {
                for (set, list) in parts.iter().filter(|p| p.0.shade == shade) {
                    let places = list.iter().flat_map(|p| {
                        self.sources[set.mesh]
                            .pos
                            .iter()
                            .map(|&v| p.to.transform_point3(v))
                    });
                    for key in places.map(|v| pos_key(grid.encode(v.as_dvec3()))) {
                        if shade {
                            whole.remove(&key)
                        } else {
                            whole.insert(key)
                        };
                    }
                }
            }
            for (set, list) in parts.iter().filter(|p| !p.0.shade) {
                let src = &self.sources[set.mesh];
                for (p, t) in list.iter().flat_map(|p| src.tris.iter().map(move |t| (p, t))) {
                    let [a, b, c] = t.map(|v| p.to.transform_point3(src.pos[v as usize]));
                    let longest = a.distance(b).max(b.distance(c)).max(c.distance(a));
                    if (b - a).cross(c - a).length() > WIDE_FACE * longest {
                        [a, b, c].iter().for_each(|v| _ = whole.remove(&pos_key(grid.encode(v.as_dvec3()))));
                    }
                }
            }
        }

        let mut done: Vec<([u8; 4], [u8; 2])> = Vec::new();
        let mut more: Vec<[i8; 3]> = Vec::new();
        for round in 0..=EDGE_ROUNDS {
            let all: Vec<_> = tris.iter().chain(&loose).copied().collect();
            self.bake(&mut raws, &all, grid, in_zone, (&mut done, &mut more), &[])?;
            if std::env::var_os("COOK_TRACE").is_some() && in_zone {
                eprintln!("round {round}: {} triangles, {} points", tris.len(), raws.len());
            }
            if round == EDGE_ROUNDS || !self.cut_edges(&mut raws, &mut tris, grid, in_zone, &done, &whole)? {
                break;
            }
        }

        if (in_zone || self.crown_at.is_some()) && self.pack.json.spaces.iter().any(|s| s.face_light == Some(true)) {
            let fit = self.fit_light(&raws, &tris, grid, &mut done);
            // Shaders that go by the light painted these corners as dark as they were.
            let reads: Vec<bool> = (0..self.pack.json.materials.len()).map(|m| self.looks.reads_light(m)).collect();
            let again: Vec<u32> = fit.moved.into_iter().filter(|&v| reads[raws[v as usize].material as usize]).collect();
            if !again.is_empty() {
                let all: Vec<_> = tris.iter().chain(&loose).copied().collect();
                self.bake(&mut raws, &all, grid, in_zone, (&mut done, &mut more), &again)?;
            }
            self.faces.add(fit.faces);
        }
        let needs_near: Vec<bool> =
            (0..self.pack.json.materials.len()).map(|m| self.looks.needs_near(m)).collect();
        let verts: Vec<Vert> = raws
            .iter()
            .zip(done.iter().zip(&more))
            .map(|(r, ((color, light), more))| {
                let near = if needs_near[r.material as usize] {
                    let c = r.col * r.tint;
                    let key: [u16; 8] = std::array::from_fn(|i| {
                        half::encode(if i < 4 { c[i] } else { r.extra[i - 4] })
                    });
                    self.near_of(key, *more)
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
        for t in &tris {
            let t = t.map(|v| &verts[v as usize]);
            if self.surfaces.is_puff(t[0].surface) && (t[0] == t[1] || t[1] == t[2] || t[2] == t[0]) {
                *self.stuck.entry(self.surfaces.list[t[0].surface as usize].material).or_default() += 1;
            }
        }
        Ok((Mesh::build_with(tris.iter().map(|t| t.map(|v| verts[v as usize])), |s| self.surfaces.is_puff(s)), pieces))
    }

    /// The steps of a mesh of leaves that came as numbers. `mesh` is what [`Self::shape`] made of its triangles: from them
    /// come its surface and what the picture leaves of the author's colours.
    pub fn plant(&mut self, plant: &crate::foliage::Plant, mesh: &Mesh) -> Result<crate::dag::Dag> {
        let first = mesh.verts.first().filter(|v| v.near != NONE).ok_or("leaves as numbers need a shader of the zone's that reads their colour")?;
        let more = self.surfaces.more[first.near as usize];
        let unlit = self.looks.is_unlit(self.surfaces.list[first.surface as usize].material as usize);
        let seen = mesh.verts.iter().filter(|v| v.near != NONE).map(|v| {
            let c = self.near[v.near as usize].color.map(half::decode);
            let glow = if unlit { format::point::decode_glow(v.color[3]) } else { 1.0 };
            (v.uv, [0, 1, 2].map(|k| format::point::decode_channel(v.color[k]) * glow), [c[0], c[1], c[2]])
        });
        let dyes = plant.dyes(seen, unlit);
        let all = plant.bunches();
        let (min, max) = plant.bounds(&all);
        plant.dag(&all, &dyes, Grid::fit(min, max), first.surface, |c| self.near_of([c[0], c[1], c[2], c[3], 0.0, 0.0, 0.0, 0.0].map(half::encode), more))
    }

    /// The one step of a mesh of rectangles that came as numbers: see [`crate::panels`].
    pub fn panels(&mut self, said: &mut crate::panels::Said, mesh: &Mesh, grid: Grid) -> Result<crate::dag::Dag> {
        let first = mesh.verts.first().filter(|v| v.near != NONE).ok_or("panels need a shader of the zone's that reads their colour")?;
        let more = self.surfaces.more[first.near as usize];
        said.dag(mesh, grid, |key| self.near_of(key, more))
    }

    /// The number of a point's own values among all.
    fn near_of(&mut self, key: [u16; 8], more: [i8; 3]) -> u32 {
        *self.near_index.entry((key, more)).or_insert_with(|| {
            self.surfaces.more.push(more);
            self.surfaces.extra.push([key[4], key[5], key[6], key[7]]);
            self.surfaces.bright.push(key[..3].iter().any(|&c| half::decode(c) > crate::dag::BRIGHT));
            self.near.push(NearPoint { color: [key[0], key[1], key[2], key[3]], extra: [key[4], key[5], key[6], key[7]] });
            self.near.len() as u32 - 1
        })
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
    /// all points of a flat-shaded surface that share a place. With `again` only these points get a new look, from
    /// the light they have by now.
    fn bake(
        &self,
        raws: &mut [Raw],
        tris: &[[u32; 3]],
        grid: Grid,
        in_zone: bool,
        (done, more): Baked,
        again: &[u32],
    ) -> Result<()> {
        let first = done.len();
        let list: Vec<u32> = if again.is_empty() { (first as u32..raws.len() as u32).collect() } else { again.to_vec() };
        let new = list.len();
        let mut slot = vec![u32::MAX; raws.len()];
        for (i, &v) in list.iter().enumerate() {
            slot[v as usize] = i as u32;
        }
        // Up to six triangles around each new point.
        let mut around: Vec<Vec<u32>> = vec![Vec::new(); new];
        for (i, t) in tris.iter().enumerate() {
            for &v in t {
                if let Some(l) = around.get_mut(slot[v as usize] as usize)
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
        let normals: Vec<Vec3> = list
            .iter()
            .map(|&v| &raws[v as usize])
            .map(|r| match flat.get(&(pos_key(r.pos), r.surface)) {
                Some(n) => n.normalize_or(DVec3::Y).as_vec3(),
                None => r.nrm,
            })
            .collect();
        let has: &[([u8; 4], [u8; 2])] = done;
        let spots: Vec<(u32, Spot)> = (0..new)
            .into_par_iter()
            .map(|i| {
                let v = list[i];
                let r = &raws[v as usize];
                let p = place(v);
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
                let light = if !again.is_empty() {
                    has[v as usize].1.map(|l| l as f32 / 255.0)
                } else if r.own_light {
                    [1.0; 2]
                } else if let Some(&LightOf::Copy(light)) = r.light_of {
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
                    let but = r.light_of.and_then(LightOf::without);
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
                let light = [if r.full_sun { 1.0 } else { light[0] }, light[1]];
                // A block that stands once is looked at where it stands, as it is lit there: a
                // shader may go by its place in the zone.
                let (at, facing, stands) = self.stood(p, normals[i], r.origin);
                let light = self.in_own_light(r, &spots, facing, in_zone).unwrap_or(light);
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
        let (looks, seen) = self.looks.with_near(&spots, |m| self.looks.needs_near(m as usize))?;
        for (((&v, n), seen), (look, (_, spot))) in list.iter().zip(normals).zip(seen).zip(looks.iter().zip(&spots)) {
            let c = look.color.map(encode_channel);
            // A shader with its own light has the shade in its colour, so none is stored beside it.
            let light = if raws[v as usize].own_light { [255; 2] } else { spot.light.map(|v| (v * 255.0).round() as u8) };
            let one = ([c[0], c[1], c[2], encode_glow(look.glow)], light);
            if again.is_empty() {
                raws[v as usize].nrm = n;
                done.push(one);
                more.push(seen);
            } else {
                more[v as usize] = seen;
                done[v as usize].0 = one.0;
            }
        }
        Ok(())
    }

    /// What the shader of a thing with its own light is told of the sun, for its painted look: close by, the page's own
    /// shadows tell it. Without them walls in the shade of others would turn pale where the painted look begins.
    fn in_own_light(&self, r: &Raw<'_>, spots: &[Vec3], facing: Vec3, in_zone: bool) -> Option<[f32; 2]> {
        if spots.is_empty() || !r.own_light || self.pack.json.materials[r.material as usize].takes_shade == Some(false) || !in_zone && self.crown_at.is_none() {
            return None;
        }
        let surface = &self.surfaces.list[r.surface as usize];
        let sun = Vec3::from(self.pack.json.spaces[surface.space as usize].sun.as_ref()?.dir);
        let spots: Vec<Vec3> = spots.iter().map(|&p| self.stood(p, Vec3::Y, Vec3::ZERO).0).collect();
        let but = r.light_of.and_then(LightOf::without);
        let one = |n: Vec3| self.shade.sun(but, surface.space as usize, &spots, n, sun);
        let lit = one(facing);
        Some([if surface.flags & cluster_flags::DOUBLE_SIDED != 0 { lit.max(one(-facing)) } else { lit }, 1.0])
    }

    /// The light at a place of a triangle, `w` between its corners, seen from the triangle itself.
    fn light_on(&self, raws: &[Raw<'_>], t: &[u32; 3], grid: Grid, w: [f32; 3]) -> [f32; 2] {
        let r = t.map(|v| &raws[v as usize]);
        if r[0].own_light {
            return [1.0; 2];
        }
        let p = r.map(|r| self.stood(grid.decode(r.pos).as_vec3(), Vec3::Y, Vec3::ZERO).0);
        let surface = &self.surfaces.list[r[0].surface as usize];
        let flat = (p[1] - p[0]).cross(p[2] - p[0]).normalize_or(Vec3::Y);
        let n = if surface.is_flat() {
            flat
        } else {
            // Once a mesh is baked its points have their normals. They may bend, but not to the other side.
            let n = r[0].nrm * w[0] + r[1].nrm * w[1] + r[2].nrm * w[2];
            self.stood(Vec3::ZERO, n, Vec3::ZERO).1.normalize_or(flat)
        };
        let sun = self.pack.json.spaces[surface.space as usize].sun.as_ref().map(|s| Vec3::from(s.dir));
        let at = [p[0] * w[0] + p[1] * w[1] + p[2] * w[2]];
        let but = r[0].light_of.and_then(LightOf::without);
        let mut l = self.shade.without(but, surface.space as usize, &at, n, sun);
        if surface.flags & cluster_flags::DOUBLE_SIDED != 0 {
            let b = self.shade.without(but, surface.space as usize, &at, -n, sun);
            l = [l[0].max(b[0]), l[1].max(b[1])];
        }
        [if r[0].full_sun { 1.0 } else { l[0] }, l[1]]
    }

    /// Corners often lie inside a post or under a rib, where no light comes, and would darken the whole face between
    /// them. So wherever the middle of a face isn't as its corners say, they get the light that fits the places on
    /// the faces around them best, as least squares have it. Points stay as they are, and so does the size. Only in
    /// spaces that ask for it: where large faces have the edge of a shadow on them, it blurs that edge further.
    fn fit_light(&self, raws: &[Raw<'_>], tris: &[[u32; 3]], grid: Grid, done: &mut [([u8; 4], [u8; 2])]) -> Fit {
        /// Square metres from which a face is looked at.
        const SMALL: f32 = 0.02;
        /// How far apart, of 1, the light in the middle and between the corners may be.
        const NEAR: f32 = 8.0 / 255.0;
        /// Metres between places on a face.
        const APART: f32 = 0.3;
        /// How much a corner's own light counts against that of its faces.
        const OWN: f32 = 0.05;
        let area = |t: &[u32; 3]| {
            let p = t.map(|v| grid.decode(raws[v as usize].pos).as_vec3());
            (p[1] - p[0]).cross(p[2] - p[0]).length() / 2.0
        };
        let given = |t: &[u32; 3], c: usize| t.map(|v| done[v as usize].1[c] as f32 / 255.0);
        let middle = [1.0 / 3.0; 3];
        // The light in the middle of each face, where it's worth a look.
        let middles: Vec<Option<[f32; 2]>> = tris
            .par_iter()
            .map(|t| {
                let r = &raws[t[0] as usize];
                let copied = matches!(r.light_of, Some(LightOf::Copy(_)));
                let asked = self.pack.json.spaces[self.surfaces.list[r.surface as usize].space as usize].face_light == Some(true);
                (asked && !copied && area(t) > SMALL).then(|| self.light_on(raws, t, grid, middle))
            })
            .collect();
        let mut moves = vec![false; raws.len()];
        let off: Vec<bool> = tris
            .iter()
            .zip(&middles)
            .map(|(t, m)| m.is_some_and(|m| (0..2).any(|c| (given(t, c).iter().sum::<f32>() / 3.0 - m[c]).abs() > NEAR)))
            .collect();
        for (t, _) in tris.iter().zip(&off).filter(|o| *o.1) {
            t.iter().for_each(|&v| moves[v as usize] = true);
        }
        // Places on all faces that share a corner with such a one: face, weight, corners, shares and light.
        type Place = (u32, f32, [u32; 3], [f32; 3], [f32; 2]);
        let places: Vec<Place> = tris
            .par_iter()
            .enumerate()
            .filter(|(_, t)| t.iter().any(|&v| moves[v as usize]))
            .flat_map_iter(|(i, t)| {
                let area = area(t);
                let rows = if off[i] { ((area * 2.0).sqrt() / APART).ceil().clamp(2.0, 8.0) as usize } else { 1 };
                let n = (rows * (rows + 1) / 2) as f32;
                let mut out: Vec<Place> = Vec::new();
                for a in 0..rows {
                    for b in 0..rows - a {
                        let (a, b) = ((a as f32 + 1.0 / 3.0) / rows as f32, (b as f32 + 1.0 / 3.0) / rows as f32);
                        let w = [1.0 - a - b, a, b];
                        // A small face has no look of its own: its corners say what it should keep.
                        let l = match middles[i] {
                            Some(l) if rows == 1 => l,
                            Some(_) => self.light_on(raws, t, grid, w),
                            None => [0, 1].map(|c| given(t, c).iter().sum::<f32>() / 3.0),
                        };
                        out.push((i as u32, area / n, *t, w, l));
                    }
                }
                out
            })
            .collect();
        // By corner: its places.
        let mut first = vec![0u32; raws.len() + 1];
        for p in &places {
            p.2.iter().for_each(|&v| first[v as usize + 1] += 1);
        }
        for v in 0..raws.len() {
            first[v + 1] += first[v];
        }
        let mut next = first.clone();
        let mut of = vec![(0u32, 0u8); places.len() * 3];
        for (i, p) in places.iter().enumerate() {
            for (k, &v) in p.2.iter().enumerate() {
                of[next[v as usize] as usize] = (i as u32, k as u8);
                next[v as usize] += 1;
            }
        }
        let corners: Vec<usize> = (0..raws.len()).filter(|&v| moves[v]).collect();
        let before: Vec<[u8; 2]> = done.iter().map(|d| d.1).collect();
        for c in 0..2 {
            let own: Vec<f32> = done.iter().map(|d| d.1[c] as f32 / 255.0).collect();
            let mut x = own.clone();
            // One corner after the other gets what fits best with the others as they are. Ends well before 40 rounds.
            for _ in 0..40 {
                let mut most = 0.0f32;
                for &v in &corners {
                    let list = &of[first[v] as usize..first[v + 1] as usize];
                    let (mut up, mut down, mut mean, mut all) = (0.0, 0.0, 0.0, 0.0);
                    for &(i, k) in list {
                        let (_, weight, t, w, l) = &places[i as usize];
                        let k = k as usize;
                        let others: f32 = (0..3).filter(|o| *o != k).map(|o| w[o] * x[t[o] as usize]).sum();
                        up += weight * w[k] * (l[c] - others);
                        down += weight * w[k] * w[k];
                        mean += weight * w[k] * l[c];
                        all += weight * w[k];
                    }
                    if all <= 0.0 {
                        continue;
                    }
                    // A corner in the dark says nothing about its faces.
                    let toward = if own[v] < 0.02 { mean / all } else { own[v] };
                    let to = ((up + OWN * all * toward) / (down + OWN * all)).clamp(0.0, 1.0);
                    most = most.max((to - x[v]).abs());
                    x[v] = to;
                }
                if most < 0.002 {
                    break;
                }
            }
            for &v in &corners {
                done[v].1[c] = (x[v] * 255.0).round() as u8;
            }
        }
        let moved: Vec<u32> = corners.iter().filter(|&&v| done[v].1 != before[v]).map(|&v| v as u32).collect();
        // What is left between the corners and the faces, by the same places.
        let mut faces = Faces { seen: tris.iter().filter(|t| area(t) > 1.0).count(), moved: moved.len(), ..Faces::default() };
        for t in tris {
            let area = area(t);
            faces.area += area;
            for (c, sum) in faces.added.iter_mut().enumerate() {
                *sum += area * t.iter().map(|&v| done[v as usize].1[c] as f32 - before[v as usize][c] as f32).sum::<f32>() / 3.0;
            }
        }
        let shows: Vec<[bool; 2]> = (0..self.pack.json.materials.len()).map(|m| self.looks.shows(m)).collect();
        for run in places.chunk_by(|a, b| a.0 == b.0) {
            let t = run[0].2;
            if run.len() == 1 || run[0].1 * run.len() as f32 <= 1.0 {
                continue;
            }
            let shown = shows[self.surfaces.list[raws[t[0] as usize].surface as usize].material as usize];
            let (mut off, mut spread) = (0.0f32, 0.0f32);
            // Light that its shader doesn't read is never off.
            for c in (0..2).filter(|&c| shown[c]) {
                let x = t.map(|v| done[v as usize].1[c] as f32);
                let miss: f32 = run.iter().map(|(.., w, l)| l[c] * 255.0 - (0..3).map(|k| x[k] * w[k]).sum::<f32>()).sum();
                off = off.max((miss / run.len() as f32).abs());
                // From the darkest to the brightest place on it: a face with the edge of a shadow has both.
                let (dark, bright) = run.iter().fold((1.0f32, 0.0f32), |a, p| (a.0.min(p.4[c]), a.1.max(p.4[c])));
                spread = spread.max((bright - dark) * 255.0);
            }
            faces.note(off, spread < EVEN, grid.decode(raws[t[0] as usize].pos).as_vec3());
        }
        Fit { faces, moved }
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
    /// edge see the same split, since it depends on nothing but the edge's two places. Edges that end at a
    /// place in `whole` stay.
    fn cut_edges(
        &self,
        raws: &mut Vec<Raw<'_>>,
        tris: &mut Vec<[u32; 3]>,
        grid: Grid,
        in_zone: bool,
        done: &[([u8; 4], [u8; 2])],
        whole: &FxHashSet<u64>,
    ) -> Result<bool> {
        let long = (LONG_EDGE as f64 / grid.step()).powi(2);
        type Edge = (u64, u64);
        let edge = |raws: &[Raw<'_>], a: u32, b: u32| -> Edge {
            let (a, b) = (pos_key(raws[a as usize].pos), pos_key(raws[b as usize].pos));
            (a.min(b), a.max(b))
        };
        let mut list: Vec<(Edge, u32, u32)> = Vec::new();
        let puff = |raws: &[Raw<'_>], t: &[u32; 3]| self.surfaces.is_puff(raws[t[0] as usize].surface);
        // Edges inside one calm shape: two of its faces meet there and no other does. Where it ends, or meets something
        // else, both sides are cut as ever, or there would be slits.
        let mut inside: FxHashMap<Edge, (u32, u32)> = FxHashMap::default();
        if !self.calm.is_empty() {
            for t in tris.iter() {
                let [a, b, c] = t.map(|v| raws[v as usize].calm);
                let shape = if a == b && b == c { a } else { 0 };
                for k in 0..3 {
                    let e = inside.entry(edge(raws, t[k], t[(k + 1) % 3])).or_insert((shape, 0));
                    *e = (if e.0 == shape { shape } else { 0 }, e.1 + 1);
                }
            }
        }
        let calm = |raws: &[Raw<'_>], a: u32, b: u32, long2: f64| {
            let Some(&(shape @ 1.., 2)) = inside.get(&edge(raws, a, b)) else { return false };
            let c = self.calm_of(shape as usize - 1).expect("a calm shape");
            let top = [a, b].map(|v| grid.decode(raws[v as usize].pos).y as f32);
            long2.sqrt() * grid.step() <= c.metres as f64 && top.iter().all(|&y| y < c.below)
        };
        for t in tris.iter().filter(|t| !puff(raws, t)) {
            for k in 0..3 {
                let (a, b) = (t[k], t[(k + 1) % 3]);
                let d = grid_vec(raws[a as usize].pos) - grid_vec(raws[b as usize].pos);
                if d.length_squared() > long {
                    let e = edge(raws, a, b);
                    // (one that a face beside it needs is cut for both)
                    let uncut = raws[a as usize].uncut && raws[b as usize].uncut;
                    if !uncut && !calm(raws, a, b, d.length_squared()) && !whole.contains(&e.0) && !whole.contains(&e.1) {
                        list.push((e, a.min(b), a.max(b)));
                    }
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
                let light = if m.own_light {
                    [1.0; 2]
                } else if let Some(&LightOf::Copy(light)) = m.light_of {
                    light
                } else if in_zone || self.crown_at.is_some() {
                    let sun = self.pack.json.spaces[s.space as usize].sun.as_ref();
                    let but = m.light_of.and_then(LightOf::without);
                    self.shade.without(but, s.space as usize, &[at], facing, sun.map(|s| Vec3::from(s.dir)))
                } else {
                    [1.0; 2]
                };
                let light = [if m.full_sun { 1.0 } else { light[0] }, light[1]];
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
        let is_cut = |raws: &[Raw<'_>], a: u32, b: u32| cut.binary_search(&edge(raws, a, b)).is_ok();
        let mut middles: FxHashMap<(u32, u32), u32> = FxHashMap::default();
        let mut out = Vec::with_capacity(tris.len() + cut.len() * 2);
        for t in tris.iter() {
            if puff(raws, t) {
                out.push(*t);
                continue;
            }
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
            puff(raws, t) || p[0] != p[1] && p[1] != p[2] && p[2] != p[0]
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

/// How well the corners of faces over 1 m2 give the light that reaches the faces.
#[derive(Default, Clone, Copy, Debug)]
pub struct Faces {
    pub seen: usize,
    /// Off by over `FACE_OFF` of 255.
    pub off: usize,
    /// Those of them with even light. There it shows, while in the others the edge of a shadow is only washed out.
    pub plain: usize,
    /// How much such a one is off at worst, and where that is.
    pub worst: f32,
    pub at: Vec3,
    /// Square metres of all faces, and the sun and sky that the fit added over them: of 255 times square metres.
    pub area: f32,
    pub added: [f32; 2],
    /// Corners that got another light.
    pub moved: usize,
}
pub const FACE_OFF: f32 = 20.0;
/// Of 255: how far the light on a face may go up and down and still be even.
const EVEN: f32 = 40.0;

/// The faces after a fit.
struct Fit {
    faces: Faces,
    /// Corners that have another light now.
    moved: Vec<u32>,
}

impl Faces {
    fn note(&mut self, off: f32, even: bool, at: Vec3) {
        self.off += (off > FACE_OFF) as usize;
        self.plain += (even && off > FACE_OFF) as usize;
        if even && off > self.worst {
            (self.worst, self.at) = (off, at);
        }
    }
    fn add(&mut self, o: Self) {
        (self.seen, self.off, self.plain) = (self.seen + o.seen, self.off + o.off, self.plain + o.plain);
        (self.area, self.moved) = (self.area + o.area, self.moved + o.moved);
        self.added = [0, 1].map(|c| self.added[c] + o.added[c]);
        if o.worst > self.worst {
            (self.worst, self.at) = (o.worst, o.at);
        }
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
            casters[s.space].push(Caster { mesh: s.mesh, to_zone: p.to, casts: s.casts, min, max });
        }
    }
    let offset = |s: &crate::wspack::Space| s.sun.as_ref()?.offset.as_ref().map(|o| [o.normal, o.along]);
    Shade::with_book(trees, &casters, pack.json.spaces.iter().map(|s| offset(s).unwrap_or_default()).collect(), &pack.json.zone.slug)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wspack::PackBuilder;

    /// A crowd of so many plants, 5 m or 1 m tall: is it small, and does it hang?
    fn crowd(name: &str, many: usize, tall: f32, strands: bool) -> [bool; 2] {
        planted(name, many, tall, Kind::Plant, |i| i.strands = strands.then_some(true))
    }

    fn planted(name: &str, many: usize, tall: f32, kind: Kind, mark: impl Fn(&mut crate::wspack::Instances)) -> [bool; 2] {
        let mut b = PackBuilder::new("made-up", [-50., -1., -50., 50., 9., 50.]);
        let mesh = b.mesh(name, &[[0., 0., 0.], [0.1, 0., 0.], [0., tall, 0.]], &[[0, 1, 2]], &[[1.; 4]; 3]);
        let one = |i: usize| [1., 0., 0., i as f32 * 0.1, 0., 1., 0., 0., 0., 0., 1., 0.];
        let row = b.place(mesh, 0, kind, &(0..many).map(one).collect::<Vec<_>>());
        mark(&mut b.json.instances[row]);
        let file = b.finish();
        let pack = Pack::read(&file).unwrap();
        let mut sets = sets(&pack).unwrap();
        mark_small(&mut sets, &sources(&pack).unwrap(), &pack);
        [sets[0].small, sets[0].hangs]
    }

    #[test]
    fn strands_are_what_their_author_calls_so_and_not_what_sounds_like_it() {
        assert_eq!(crowd("curtain", CROWD, 5., true), [false, true]);
        assert_eq!(crowd("hangVine", CROWD, 5., false), [false, false]);
        assert_eq!(crowd("curtain", CROWD, 1., true), [true, false], "a small plant goes by the rule for those");
        assert_eq!(crowd("curtain", CROWD - 1, 5., true), [false, false], "a few are no crowd");
    }

    #[test]
    fn undergrowth_is_what_its_author_calls_so_and_not_what_sounds_like_it() {
        let low = |name, many, tall, marked: bool| planted(name, many, tall, Kind::Static, |i| i.undergrowth = marked.then_some(true))[0];
        assert!(low("clover", CROWD, 1., true));
        assert!(!low("grass-roof", CROWD, 1., false), "the name says nothing");
        assert!(!low("clover", CROWD - 1, 1., true) && !low("clover", CROWD, 5., true), "a few, or tall ones");
    }
}
