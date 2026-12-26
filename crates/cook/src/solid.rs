//! What is solid, made from what is drawn: `docs/format.md` section 9 has the layout.
//!
//! Everything that stands still is solid, but for plants, leaves, water, glass, fire,
//! smoke and whatever its own shader bends. Its shapes are made simpler, to within
//! [`ERROR`] metres, and cut into pages. The authors' own solid shapes are used for trunks of
//! trees that are drawn in one piece with their leaves, and where the author says so (a bridge
//! of light): elsewhere they are often plain boxes, and would close open doors.

use crate::evaluate::Evaluator;
use crate::look::Spot;
use crate::mesh::{Grid, Mesh, Surface, Vert, pos_key};
use crate::scene::{Placement, Set, Source, affine};
use crate::simplify::{Goal, plain, simplify};
use crate::wspack::{Alpha, Collider, Kind, Pack, Result, Side};
use format::solid::*;
use format::types::cluster_flags;
use glam::{Affine3A, Vec3, Vec3A, Vec4};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};
use std::collections::BTreeMap;

/// Metres between the solid shape and the drawn one, at most.
pub const ERROR: f32 = 0.08;
/// Metres to which points of land are rounded. Points of models four times finer, since
/// they may stand larger.
const STEP: f32 = 1.0 / 128.0;
/// What is smaller stops nobody: rivets, pebbles, crumbs.
const SMALL: f32 = 0.3;
/// Metres a shader may move something that is solid all the same.
const BENDS: f32 = 0.25;
/// What hangs together and moves no farther than this in any corner stands still, whatever
/// else its shader bends. Bushes sway by less than [`BENDS`] and must let people through.
const STILL: f32 = 0.02;
/// Copies looked at first: a piece that moves in one of them needs no look at the others.
const FIRST: usize = 32;
/// Land is made simpler in squares of so many metres, all cores at once.
const TILE: f64 = 48.0;
const PAGE_TRIANGLES: usize = LEAF * MAX_LEAVES;
/// So that 128 leaves with their boxes fit too.
const PAGE_COPIES: usize = 240;

const NO_WORDS: [&str; 16] = [
    "glass", "water", "river", "waterfall", "foam", "fire", "flame", "smoke", "steam", "mist",
    "fog", "cloud", "clouds", "leaf", "leaves", "foliage",
];
/// What grows holds nobody up and bars nobody's way, though its shader leaves it where it is:
/// moss on a roof, a cushion on a path, a curtain of vines before a door.
const GROWS: [&str; 21] = [
    "plant", "plants", "crown", "crowns", "moss", "mosses", "reed", "reeds", "bough", "boughs",
    "grass", "fern", "ferns", "bush", "bushes", "vine", "vines", "ivy", "frond", "blossom", "flower",
];
const WOOD_WORDS: [&str; 7] = ["bark", "wood", "trunk", "trunks", "branch", "branches", "stem"];

/// The two chunks, and what the report says of them.
#[derive(Default)]
pub struct Solids {
    pub tables: Vec<u8>,
    pub pages: Vec<u8>,
    pub notes: Vec<String>,
}

pub type Tri = [Vec3; 3];

fn words(name: &str) -> impl Iterator<Item = String> + '_ {
    name.split(|c: char| !c.is_ascii_alphabetic()).map(|w| w.to_ascii_lowercase())
}
fn any(name: &str, list: &[&str]) -> bool {
    words(name).any(|w| list.contains(&w.as_str()))
}

fn kind_of(name: &str) -> Option<u8> {
    let at = |k: &str| KINDS.iter().position(|x| *x == k).map(|i| i as u8);
    words(name).find_map(|w| match w.as_str() {
        "earth" | "mud" | "dirt" | "soil" | "ground" | "land" | "floor" => at("ground"),
        "asphalt" | "tarmac" | "road" | "kerb" => at("road"),
        "cliff" | "boulder" => at("rock"),
        "bark" | "plank" | "timber" | "trunk" => at("wood"),
        "steel" | "iron" | "brass" => at("metal"),
        "brick" | "concrete" | "plaster" | "tile" => at("stone"),
        "verge" => at("grass"),
        k => at(k),
    })
}

const BENT: &str = "bent by its shader";

/// Why something isn't solid.
fn soft(pack: &Pack, s: &Set) -> Option<&'static str> {
    let m = &pack.json.materials[s.material];
    let shader = m.surface.as_ref().map(|x| &pack.json.shaders[x.shader]);
    let wood = any(&m.name, &WOOD_WORDS);
    let bends = shader.is_some_and(|x| x.max_offset > BENDS as _);
    if s.mover.is_some() {
        Some("moves")
    } else if s.kind == Kind::Plant {
        Some("a plant")
    } else if m.screen.is_some() {
        Some("water or glass")
    } else if matches!(m.alpha, Alpha::Blend | Alpha::Add) {
        Some("seen through")
    } else if any(&m.name, &NO_WORDS) {
        Some("by its name")
    } else if wood {
        None
    } else if s.kind == Kind::Tree
        && (bends || m.side == Side::Double || pack.json.meshes[s.mesh].leaves.is_some())
    {
        Some("leaves")
    } else if bends {
        Some(BENT)
    } else {
        None
    }
}

/// What to make solid of each set: its triangles, or why none.
type Hard = std::result::Result<Vec<[u32; 3]>, &'static str>;
/// A square of the ground, by its number each way.
type Square = (i32, i32);
/// What is stored once for all its places: its triangles, the set it is, its kind of surface, and the places.
type Model<'a> = (&'a [[u32; 3]], &'a Set, u8, Vec<Affine3A>);

/// A shader that bends cloth may be told by a deck's corners not to bend them. So where a
/// shader is the only reason, the pieces that it moves nowhere in any copy are solid. Of what
/// [`GROWS`] only what lies on a floor of the author's.
fn hard(pack: &Pack, src: &[Source], sets: &[Set], shaders: Option<&Evaluator>) -> Result<Vec<Hard>> {
    let mut out = vec![];
    let mut floors: Option<Floors> = None;
    for s in sets {
        let mesh = &src[s.mesh];
        let shaders = match (soft(pack, s), shaders) {
            (None, _) => {
                out.push(Ok(mesh.tris.clone()));
                continue;
            }
            (Some(BENT), Some(e)) => e,
            (Some(reason), _) => {
                out.push(Err(reason));
                continue;
            }
        };
        let tris: Vec<Tri> = mesh.tris.iter().map(|t| t.map(|v| mesh.pos[v as usize])).collect();
        let mut still = pieces(&tris);
        let (first, others) = s.list.split_at(FIRST.min(s.list.len()));
        for copies in std::iter::once(first).chain(others.chunks(FIRST * 32)) {
            let mut corners: Vec<u32> =
                still.iter().flatten().flat_map(|&t| mesh.tris[t as usize]).collect();
            corners.sort_unstable();
            corners.dedup();
            if corners.is_empty() {
                break;
            }
            let spots: Vec<(u32, Spot)> =
                copies.iter().flat_map(|p| corners.iter().map(|&v| corner(s, mesh, p, v))).collect();
            let mut most: FxHashMap<u32, f32> = FxHashMap::default();
            for (m, v) in shaders.moves(pack, &spots)?.into_iter().zip(corners.iter().cycle()) {
                let far = most.entry(*v).or_default();
                *far = far.max(m);
            }
            still.retain(|p| p.iter().flat_map(|&t| mesh.tris[t as usize]).all(|v| most[&v] <= STILL));
        }
        if !still.is_empty() && any(&pack.json.materials[s.material].name, &GROWS) {
            let floors = match &floors {
                Some(f) => f,
                None => floors.insert(meant(pack, src)?),
            };
            // Triangle by triangle: a sheet of moss may run from a floor on over open air.
            let on = |t: u32| {
                s.list.iter().all(|c| {
                    let [a, b, d] = tris[t as usize].map(|v| c.to.transform_point3(v));
                    let (n, m) = ((b - a).cross(d - a), (a + b + d) / 3.0);
                    let at = ((m.x / GRID).round() as i32, (m.z / GRID).round() as i32);
                    n.y.abs() > 0.64 * n.length() && lies(floors, at, m.y)
                })
            };
            for p in &mut still {
                p.retain(|&t| on(t));
            }
        }
        let mut keep: Vec<u32> = still.into_iter().flatten().collect();
        keep.sort_unstable();
        let keep: Vec<_> = keep.into_iter().map(|t| mesh.tris[t as usize]).collect();
        out.push(if keep.is_empty() { Err(BENT) } else { Ok(keep) });
    }
    Ok(out)
}

/// A corner of a copy, as the engine gives it to the zone's shader.
fn corner(s: &Set, mesh: &Source, p: &Placement, v: u32) -> (u32, Spot) {
    let v = v as usize;
    let normal = mesh.nrm.get(v).copied().unwrap_or(Vec3::Y);
    let spot = Spot {
        pos: p.to.transform_point3(mesh.pos[v]),
        normal: (p.to.matrix3.inverse().transpose() * Vec3A::from(normal)).into(),
        uv: mesh.uv.get(v).copied().unwrap_or_default(),
        uv_size: 0.0,
        color: mesh.col.get(v).copied().unwrap_or(Vec4::ONE) * p.tint,
        extra: mesh.extra.get(v).copied().unwrap_or_default(),
        light: [1.0, 1.0],
        space: s.space,
        size: 1.0,
        origin: p.to.translation.into(),
    };
    (s.material as u32, spot)
}

/// The least any direction is stretched, and the most.
fn stretch(a: &Affine3A) -> (f32, f32) {
    let m = a.matrix3;
    let l = [m.x_axis.length(), m.y_axis.length(), m.z_axis.length()];
    (l[0].min(l[1]).min(l[2]), l[0].max(l[1]).max(l[2]))
}

/// A shape made simpler: its triangles, each with its kind.
struct Shape {
    tris: Vec<(Tri, u8)>,
}

fn simpler(list: &[(Tri, u8)], error: f64, tiles: bool) -> Vec<(Tri, u8)> {
    let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
    for p in list.iter().flat_map(|t| t.0) {
        (min, max) = (min.min(p), max.max(p));
    }
    if list.is_empty() {
        return vec![];
    }
    let grid = Grid::fit(min, max);
    let flags = cluster_flags::FLAT;
    let surfaces = vec![Surface { material: 0, space: 0, flags }; 256];
    let vert = |p: Vec3, k: u8| Vert { surface: k as u32, ..plain(grid.encode(p.as_dvec3())) };
    let whole = Mesh::build(list.iter().map(|(t, k)| t.map(|p| vert(p, *k))));
    // Twice, with the squares' borders in other places, so that none is left as it was.
    let rounds = if tiles { 2 } else { 1 };
    let mut mesh = whole;
    for round in 0..rounds {
        let mut groups: BTreeMap<(i64, i64), Vec<[u32; 3]>> = BTreeMap::new();
        let mut home: FxHashMap<u64, (i64, i64)> = FxHashMap::default();
        let mut shared: FxHashSet<u64> = FxHashSet::default();
        for t in &mesh.tris {
            let p = t.map(|v| grid.decode(mesh.verts[v as usize].pos));
            let middle = (p[0] + p[1] + p[2]) / 3.0;
            let shift = round as f64 * TILE * 0.5;
            let square = |v: f64| if tiles { ((v + shift) / TILE).floor() as i64 } else { 0 };
            let at = (square(middle.x), square(middle.z));
            groups.entry(at).or_default().push(*t);
            for v in t {
                let key = mesh.verts[*v as usize].key();
                if *home.entry(key).or_insert(at) != at {
                    shared.insert(key);
                }
            }
        }
        let goal = Goal {
            budget: error / rounds as f64 / grid.step(),
            color_tolerance: 1.0,
            target: None,
            enough: 0,
            reach: 0.0,
            aim: 0,
            fair: 0,
            stretch: 1.0,
            squares: [None; 2],
            whole: false,
            carry: false,
            rough: true,
            parts: false, faint: 0.0, stays: false, near: false, tells: false, strip: 0.0, own: 0.0, least: 0.0, seen: 0.0, beads: 0.0, together: false,
        };
        let groups: Vec<_> = groups.into_values().collect();
        let done: Vec<Vec<[Vert; 3]>> = groups
            .par_iter()
            .map(|tris| {
                let corners = tris.iter().map(|t| t.map(|v| mesh.verts[v as usize]));
                let part = Mesh::build(corners);
                let locked = |k: u64| shared.contains(&k);
                match simplify(&part, &surfaces, &locked, &|_| false, goal, &Default::default()) {
                    Some(s) => {
                        let at = |v: u32| {
                            Vert { pos: s.pos[v as usize], ..part.verts[v as usize] }
                        };
                        s.tris.iter().map(|t| t.map(at)).collect()
                    }
                    None => part.tris.iter().map(|t| t.map(|v| part.verts[v as usize])).collect(),
                }
            })
            .collect();
        mesh = Mesh::build(done.into_iter().flatten());
    }
    let place = |v: u32| grid.decode(mesh.verts[v as usize].pos).as_vec3();
    mesh.tris
        .iter()
        .map(|t| (t.map(place), mesh.verts[t[0] as usize].surface as u8))
        .filter(|(t, _)| (t[1] - t[0]).cross(t[2] - t[0]).length_squared() > 1e-10)
        .collect()
}

fn bounds(tris: &[(Tri, u8)]) -> (Vec3, Vec3) {
    tris.iter()
        .flat_map(|t| t.0)
        .fold((Vec3::INFINITY, Vec3::NEG_INFINITY), |(a, b), p| (a.min(p), b.max(p)))
}

/// Puts the first `left` of the list on one side of the rest.
fn halve<T>(list: &mut [T], left: usize, middle: &dyn Fn(&T) -> Vec3) {
    let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
    for t in list.iter() {
        let m = middle(t);
        (min, max) = (min.min(m), max.max(m));
    }
    let size = max - min;
    let axis = if size.x >= size.y && size.x >= size.z {
        0
    } else if size.y >= size.z {
        1
    } else {
        2
    };
    if left > 0 && left < list.len() {
        list.select_nth_unstable_by(left, |a, b| middle(a)[axis].total_cmp(&middle(b)[axis]));
    }
}

/// Orders a list so that its leaves of `leaf` make a good tree.
fn order<T>(list: &mut [T], leaf: usize, middle: &dyn Fn(&T) -> Vec3) {
    let leaves = list.len().div_ceil(leaf);
    if leaves <= 1 {
        return;
    }
    let left = leaves.next_power_of_two() / 2 * leaf;
    halve(list, left, middle);
    let (a, b) = list.split_at_mut(left);
    order(a, leaf, middle);
    order(b, leaf, middle);
}

/// Cuts a list into parts of at most `most` that `fits` accepts, neighbours together.
fn cut<T: Clone>(
    list: &mut [T],
    most: usize,
    fits: &dyn Fn(&[T]) -> bool,
    middle: &dyn Fn(&T) -> Vec3,
    out: &mut Vec<Vec<T>>,
) {
    let n = list.len();
    if n == 0 {
        return;
    }
    if n <= most && (fits(list) || n == 1) {
        out.push(list.to_vec());
        return;
    }
    let parts = n.div_ceil(most);
    let left = if parts > 1 { parts / 2 * most } else { n / 2 };
    halve(list, left, middle);
    let (a, b) = list.split_at_mut(left);
    cut(a, most, fits, middle, out);
    cut(b, most, fits, middle, out);
}

fn bits(p: Vec3) -> [u32; 3] {
    (p + 0.0).to_array().map(f32::to_bits)
}
fn points(tris: &[(Tri, u8)]) -> usize {
    tris.iter().flat_map(|t| t.0).map(bits).collect::<FxHashSet<_>>().len()
}
fn tri_middle(t: &(Tri, u8)) -> Vec3 {
    let (min, max) = (t.0[0].min(t.0[1]).min(t.0[2]), t.0[0].max(t.0[1]).max(t.0[2]));
    (min + max) * 0.5
}
/// Bytes of the page's body and boxes, without its head.
fn weight(points: usize, tris: usize) -> usize {
    let leaves = tris.div_ceil(LEAF);
    points * 6 + leaves * LEAF * 7 + 4 + boxes(leaves) * size_of::<Box16>()
}
const ROOM: usize = 4 * SLOT - size_of::<PageHead>();

/// Shapes, each already in the order of its leaves, on one page, in steps of `fine` metres
/// or as fine as it can hold.
fn triangle_page(kind: u32, shapes: &[&[(Tri, u8)]], fine: f32) -> (Vec<u8>, Vec3, Vec3, f32) {
    let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
    for s in shapes {
        let b = bounds(s);
        (min, max) = (min.min(b.0), max.max(b.1));
    }
    let step = ((max - min).max_element() / 65_000.0).max(fine);
    // Land is counted from the same marks on every page. A point then lies at the same place whatever else is on its page, and
    // two pages meet without a gap: a few millimetres decide whether somebody slides out of a corner or stays in it. Only a page
    // of more than 507 m has steps of its own.
    let marks = kind == LAND && step == fine;
    if marks {
        min = (min / step).floor() * step;
    }
    // From the zone's middle and not from the page's corner: that difference would lose digits, and a point between two marks
    // would fall to this one or that one by where its page begins. A mark is a power of two, so nothing else is rounded here.
    let count = |p: Vec3| if marks { (p / step).round() - min / step } else { ((p - min) / step).round() };
    let mut list: Vec<[u16; 3]> = vec![];
    let (mut tris, mut kinds) = (vec![], vec![]);
    let mut index: FxHashMap<[u16; 3], u16> = FxHashMap::default();
    for s in shapes {
        for (t, k) in s.iter() {
            let t = t.map(|p| {
                let q = count(p).to_array().map(|v| v as u16);
                *index.entry(q).or_insert_with(|| {
                    list.push(q);
                    list.len() as u16 - 1
                })
            });
            // The reader takes two equal corners for no triangle.
            tris.push(t);
            kinds.push(*k);
        }
        tris.resize(tris.len().next_multiple_of(LEAF), [0; 3]);
        kinds.resize(tris.len(), 0);
    }
    (write_triangles(kind, min.to_array(), step, &list, &tris, &kinds), min, max, step)
}

#[derive(Default)]
struct Out {
    pages: Vec<SolidPage>,
    raw: Vec<Vec<u8>>,
    shapes: Vec<SolidShape>,
    needs: Vec<u32>,
}

impl Out {
    fn add(&mut self, kind: u32, raw: Vec<u8>, min: Vec3, max: Vec3) -> u32 {
        let (min, max) = (min.to_array(), max.to_array());
        self.pages.push(SolidPage { min, max, kind, ..Default::default() });
        self.raw.push(raw);
        self.pages.len() as u32 - 1
    }

    fn land(&mut self, mut tris: Vec<(Tri, u8)>) {
        let mut parts = vec![];
        let fits = |t: &[(Tri, u8)]| weight(points(t), t.len()) <= ROOM;
        cut(&mut tris, PAGE_TRIANGLES, &fits, &tri_middle, &mut parts);
        for mut p in parts {
            order(&mut p, LEAF, &tri_middle);
            let (raw, min, max, step) = triangle_page(LAND, &[&p], STEP);
            self.add(LAND, raw, min - step, max + step);
        }
    }

    /// Puts the models' shapes on pages and says which shapes each model has.
    fn models(&mut self, models: Vec<Vec<(Tri, u8)>>) -> Vec<Vec<u32>> {
        let mut parts = vec![];
        for (m, mut tris) in models.into_iter().enumerate() {
            let mut list = vec![];
            let fits = |t: &[(Tri, u8)]| weight(points(t), t.len()) <= ROOM;
            cut(&mut tris, PAGE_TRIANGLES, &fits, &tri_middle, &mut list);
            for mut p in list {
                order(&mut p, LEAF, &tri_middle);
                let (min, max) = bounds(&p);
                // Small and large ones apart, so that small ones keep their exact shape.
                let class = min.abs().max(max.abs()).max_element().max(1.0).log2().ceil() as u32;
                parts.push((class.max(5), m, p));
            }
        }
        parts.sort_by_key(|p| (p.0, p.1));
        let mut of = vec![vec![]; parts.iter().map(|p| p.1 + 1).max().unwrap_or(0)];
        let mut at = 0;
        while at < parts.len() {
            let (mut used, mut leaves, mut end) = (0, 0, at);
            while end < parts.len() && parts[end].0 == parts[at].0 {
                let p = &parts[end].2;
                let more = weight(points(p), p.len());
                let l = p.len().div_ceil(LEAF);
                if end > at && (used + more > ROOM || leaves + l > MAX_LEAVES) {
                    break;
                }
                (used, leaves, end) = (used + more, leaves + l, end + 1);
            }
            let page: Vec<&[(Tri, u8)]> = parts[at..end].iter().map(|p| &p.2[..]).collect();
            let (raw, .., step) = triangle_page(SHAPES, &page, STEP / 4.0);
            let number = self.add(SHAPES, raw, Vec3::ZERO, Vec3::ZERO);
            let (mut first_leaf, mut first_box) = (0, 0);
            for (_, m, tris) in &parts[at..end] {
                let (min, max) = bounds(tris);
                let leaves = tris.len().div_ceil(LEAF) as u32;
                of[*m].push(self.shapes.len() as u32);
                self.shapes.push(SolidShape {
                    min: (min - step).to_array(),
                    max: (max + step).to_array(),
                    page: number,
                    first_leaf,
                    leaves,
                    first_box,
                });
                first_leaf += leaves;
                first_box += boxes(leaves as usize) as u32;
            }
            at = end;
        }
        of
    }

    fn copies(&mut self, mut list: Vec<Copy>) {
        let shapes = std::mem::take(&mut self.shapes);
        let place = |c: &Copy| {
            let (a, b) = shape_box(&shapes[c.shape as usize], &c.m);
            (Vec3::from(a), Vec3::from(b))
        };
        let middle = |c: &Copy| {
            let (a, b) = place(c);
            (a + b) * 0.5
        };
        let needs = |list: &[Copy]| {
            let mut n: Vec<u32> = list.iter().map(|c| shapes[c.shape as usize].page).collect();
            n.sort_unstable();
            n.dedup();
            n
        };
        let mut parts = vec![];
        let fits = |c: &[Copy]| needs(c).len() <= MAX_NEEDS;
        cut(&mut list, PAGE_COPIES, &fits, &middle, &mut parts);
        for mut p in parts {
            order(&mut p, COPY_LEAF, &middle);
            let (min, max) = p.iter().map(place).fold(
                (Vec3::INFINITY, Vec3::NEG_INFINITY),
                |(a, b), (c, d)| (a.min(c), b.max(d)),
            );
            let step = ((max - min).max_element() / 65_000.0).max(1e-4);
            let raw = write_copies((min - 3.0 * step).to_array(), step, &p);
            let n = self.add(COPIES, raw, min - step, max + step) as usize;
            self.pages[n].first_need = self.needs.len() as u32;
            let needs = needs(&p);
            self.pages[n].need_count = needs.len() as u32;
            self.needs.extend(needs);
        }
        self.shapes = shapes;
    }

    fn finish(mut self) -> Result<Solids> {
        let packed: Vec<Vec<u8>> = self
            .raw
            .par_iter()
            .map(|r| {
                let r = filter(r).map_err(|e| format!("a solid page: {e}"))?;
                zstd::bulk::compress(&r, 19).map_err(|e| e.to_string())
            })
            .collect::<Result<_>>()?;
        let mut data = vec![];
        for (p, bytes) in self.pages.iter_mut().zip(&packed) {
            p.offset = data.len() as u32;
            p.stored = bytes.len() as u32;
            p.hash = hash8(bytes);
            data.extend_from_slice(bytes);
        }
        let tables = write_tables(ERROR, &self.pages, &self.shapes, &self.needs);
        let mut out = Solids { tables, pages: data, notes: vec![] };
        if out.tables.len() > MAX_TABLES || self.pages.len() > MAX_PAGES {
            out.notes.push(format!(
                "WARNING: nothing is solid: {} pages and {} KB of tables are too many",
                self.pages.len(),
                out.tables.len() / 1024
            ));
            (out.tables, out.pages) = (vec![], vec![]);
            return Ok(out);
        }
        // Read back at once: nothing leaves the cook that the page can't use.
        let words: Vec<u32> =
            out.tables.as_chunks::<4>().0.iter().map(|b| u32::from_le_bytes(*b)).collect();
        let solid = Solid::parse(bytemuck::cast_slice(&words), out.pages.len() as u64)
            .map_err(|e| format!("solid shapes: {e}"))?;
        packed.par_iter().enumerate().try_for_each(|(i, bytes)| {
            let mut page = Box::new([0; SLOT]);
            solid.unpack(i, bytes, &mut page).map_err(|e| format!("solid page {i}: {e}"))
        })?;
        let count = |k: u32| self.pages.iter().filter(|p| p.kind == k).count();
        out.notes.push(format!(
            "solid: {} pages ({} of land, {} of shapes, {} of copies), {:.0} KB",
            self.pages.len(),
            count(LAND),
            count(SHAPES),
            count(COPIES),
            (out.tables.len() + out.pages.len()) as f64 / 1024.0
        ));
        Ok(out)
    }
}

/// Leaves out loose pieces that are too small to stop anybody.
fn large<T: Clone>(list: &[T], tri: impl Fn(&T) -> Tri) -> Vec<T> {
    let tris: Vec<Tri> = list.iter().map(&tri).collect();
    let size = |p: &[u32]| {
        let all = || p.iter().flat_map(|&t| tris[t as usize]);
        let (min, max) = (all().reduce(Vec3::min), all().reduce(Vec3::max));
        (max.unwrap_or_default() - min.unwrap_or_default()).max_element()
    };
    let mut keep: Vec<u32> = pieces(&tris).into_iter().filter(|p| size(p) >= SMALL).flatten().collect();
    keep.sort_unstable();
    keep.into_iter().map(|t| list[t as usize].clone()).collect()
}

/// Pieces of a shape that hang together, as numbers of triangles.
fn pieces(tris: &[Tri]) -> Vec<Vec<u32>> {
    let mut number: FxHashMap<u64, u32> = FxHashMap::default();
    let mut up: Vec<u32> = vec![];
    fn top(up: &mut [u32], mut i: u32) -> u32 {
        while up[i as usize] != i {
            up[i as usize] = up[up[i as usize] as usize];
            i = up[i as usize];
        }
        i
    }
    let key = |p: Vec3| pos_key(((p + 4096.0) * 16.0).to_array().map(|v| v.round() as u32));
    let at: Vec<u32> = tris
        .iter()
        .map(|t| {
            let n = t.map(|p| {
                *number.entry(key(p)).or_insert_with(|| {
                    up.push(up.len() as u32);
                    up.len() as u32 - 1
                })
            });
            for v in &n[1..] {
                let (a, b) = (top(&mut up, n[0]), top(&mut up, *v));
                up[a.max(b) as usize] = a.min(b);
            }
            n[0]
        })
        .collect();
    let mut out: BTreeMap<u32, Vec<u32>> = BTreeMap::new();
    for (t, a) in at.into_iter().enumerate() {
        out.entry(top(&mut up, a)).or_default().push(t as u32);
    }
    out.into_values().collect()
}

/// The authors' own trunks of trees that have no solid part of their own.
fn trunks(pack: &Pack, src: &[Source], bare: &[Vec3]) -> Result<Vec<(Tri, u8)>> {
    let drawn: FxHashSet<usize> = pack.json.instances.iter().map(|i| i.mesh).collect();
    let wood = kind_of("wood").unwrap_or(0);
    let mut near: FxHashMap<(i32, i32), Vec<Vec3>> = FxHashMap::default();
    let square = |p: Vec3| ((p.x / 4.0).floor() as i32, (p.z / 4.0).floor() as i32);
    for p in bare {
        near.entry(square(*p)).or_default().push(*p);
    }
    let mut out = vec![];
    for c in &pack.json.colliders {
        if c.mover.is_some() || drawn.contains(&c.mesh) {
            continue;
        }
        let places = match c.instances {
            Some(i) => pack.vectors::<12>(pack.json.instances[i].xf, "colliders")?,
            None => vec![[1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0.]],
        };
        let s = &src[c.mesh];
        for x in &places {
            let to = affine(x);
            let place = |t: &[u32; 3]| t.map(|v| to.transform_point3(s.pos[v as usize]));
            let tris: Vec<Tri> = s.tris.iter().map(place).collect();
            for p in pieces(&tris) {
                let mut p: Vec<Tri> = p.iter().map(|&t| tris[t as usize]).collect();
                let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
                for v in p.iter().flatten() {
                    (min, max) = (min.min(*v), max.max(*v));
                }
                let (size, middle) = (max - min, (min + max) * 0.5);
                let (x, z) = square(middle);
                let stands = |t: &Vec3| {
                    (t.x - middle.x).hypot(t.z - middle.z) < 1.5
                        && t.y > min.y - 3.0
                        && t.y < max.y + 1.0
                };
                let tree = (x - 1..=x + 1)
                    .flat_map(|x| (z - 1..=z + 1).map(move |z| (x, z)))
                    .filter_map(|k| near.get(&k))
                    .flatten()
                    .any(stands);
                if !tree || size.x.max(size.z) > 3.0 || size.y < size.x.max(size.z) {
                    continue;
                }
                // Its front has to be outside.
                let volume: f32 = p
                    .iter()
                    .map(|t| (t[0] - middle).dot((t[1] - middle).cross(t[2] - middle)))
                    .sum();
                if volume < 0.0 {
                    p.iter_mut().for_each(|t| t.swap(1, 2));
                }
                out.extend(p.into_iter().map(|t| (t, wood)));
            }
        }
    }
    Ok(out)
}

/// The author's shapes that hold people whatever is drawn there, each with its mesh.
fn always(pack: &Pack, src: &[Source]) -> Result<Vec<(Tri, u8, usize)>> {
    let mut out = vec![];
    for c in pack.json.colliders.iter().filter(|c| c.always) {
        for a in stands(pack, c)? {
            let place = |t: &[u32; 3]| t.map(|v| a.transform_point3(src[c.mesh].pos[v as usize]));
            let kind = kind_of(&c.surface).unwrap_or(0);
            out.extend(src[c.mesh].tris.iter().map(|t| (place(t), kind, c.mesh)));
        }
    }
    Ok(out)
}

/// Where a solid shape of the author's stands: nowhere if it moves.
fn stands(pack: &Pack, c: &Collider) -> Result<Vec<Affine3A>> {
    let i = c.instances.map(|i| &pack.json.instances[i]);
    if c.mover.or(i.and_then(|i| i.mover)).is_some() {
        return Ok(vec![]);
    }
    match i {
        Some(i) => Ok(pack.vectors::<12>(i.xf, "solid shapes")?.iter().map(affine).collect()),
        None => Ok(vec![Affine3A::IDENTITY]),
    }
}

/// Metres between the points at which [`through`] looks.
const GRID: f32 = 0.5;
/// Square metres from which it says so.
const HOLE: usize = 4;

/// The points of a grid on a triangle that somebody could stand on, and whether it faces up.
fn footing(t: &Tri, mut each: impl FnMut((i32, i32), f32, bool)) {
    let [a, b, c] = *t;
    let (u, v) = (b - a, c - a);
    let n = u.cross(v);
    if n.y.abs() <= 0.64 * n.length() {
        return;
    }
    let (low, high) = (a.min(b).min(c) / GRID, a.max(b).max(c) / GRID);
    for x in low.x.ceil() as i32..=high.x.floor() as i32 {
        for z in low.z.ceil() as i32..=high.z.floor() as i32 {
            let (px, pz) = (x as f32 * GRID - a.x, z as f32 * GRID - a.z);
            let (s, t) = ((pz * v.x - px * v.z) / n.y, (px * u.z - pz * u.x) / n.y);
            if s >= 0.0 && t >= 0.0 && s + t <= 1.0 {
                each((x, z), a.y + s * u.y + t * v.y, n.y > 0.0);
            }
        }
    }
}

/// The heights of the author's floors at each point of the grid.
type Floors = FxHashMap<(i32, i32), Vec<f32>>;

/// Where the author's own solid shapes give somebody to stand on.
fn meant(pack: &Pack, src: &[Source]) -> Result<Floors> {
    let mut out = Floors::default();
    for c in pack.json.colliders.iter().filter(|c| !c.always) {
        for a in stands(pack, c)? {
            let mesh = &src[c.mesh];
            for t in &mesh.tris {
                let t = t.map(|v| a.transform_point3(mesh.pos[v as usize]));
                footing(&t, |at, y, _| out.entry(at).or_default().push(y));
            }
        }
    }
    Ok(out)
}
fn lies(floors: &Floors, at: (i32, i32), y: f32) -> bool {
    floors.get(&at).is_some_and(|m| m.iter().any(|h| (h - y).abs() < 0.25))
}

/// Floors that the author gave a solid shape, and through which people fall all the same
/// because what is drawn there isn't solid.
fn through(pack: &Pack, src: &[Source], sets: &[Set], hard: &[Hard]) -> Result<Vec<String>> {
    let floors = meant(pack, src)?;
    let look = |set: usize, tris: &[[u32; 3]], each: &mut dyn FnMut((i32, i32), f32)| {
        let (s, mesh) = (&sets[set], &src[sets[set].mesh]);
        let double = pack.json.materials[s.material].side == Side::Double;
        for a in s.list.iter().map(|p| p.to) {
            let mirrored = a.matrix3.determinant() < 0.0;
            for t in tris {
                let t = t.map(|v| a.transform_point3(mesh.pos[v as usize]));
                footing(&t, |at, y, up| {
                    if double || up != mirrored {
                        each(at, y);
                    }
                });
            }
        }
    };
    let mut open: FxHashMap<Square, Vec<(f32, &str, &str)>> = FxHashMap::default();
    for (i, h) in hard.iter().enumerate().filter(|h| sets[h.0].mover.is_none()) {
        let all = &src[sets[i].mesh].tris;
        // Of a set that is solid in part, the rest is what moves.
        let (reason, tris): (_, Vec<_>) = match h {
            Err(reason) => (*reason, all.clone()),
            Ok(t) if t.len() < all.len() => {
                let kept: FxHashSet<_> = t.iter().collect();
                (BENT, all.iter().filter(|t| !kept.contains(t)).copied().collect())
            }
            _ => continue,
        };
        let name = pack.json.meshes[sets[i].mesh].name.as_str();
        look(i, &tris, &mut |at, y| {
            if lies(&floors, at, y) {
                open.entry(at).or_default().push((y, name, reason));
            }
        });
    }
    // Something else that holds, from a step below to a step above.
    let mut held = |at: (i32, i32), y: f32| {
        if let Some(o) = open.get_mut(&at) {
            o.retain(|o| y <= o.0 - 0.5 || y >= o.0 + 0.6);
        }
    };
    for (t, ..) in always(pack, src)? {
        footing(&t, |at, y, _| held(at, y));
    }
    for (i, h) in hard.iter().enumerate() {
        if let (Ok(tris), None) = (h, sets[i].mover) {
            look(i, tris, &mut held);
        }
    }
    let mut sums: BTreeMap<(&str, &str), BTreeMap<Square, f32>> = BTreeMap::new();
    for (at, o) in open {
        for (y, name, reason) in o {
            let to = sums.entry((name, reason)).or_default().entry(at).or_insert(y);
            *to = to.max(y);
        }
    }
    let mut out: Vec<_> = sums
        .into_iter()
        .map(|(k, p)| ((p.len() as f32 * GRID * GRID) as usize, k, p))
        .filter(|s| s.0 >= HOLE)
        .collect();
    out.sort_by_key(|s| (std::cmp::Reverse(s.0), s.1));
    let told = out
        .iter()
        .filter_map(|(m2, (name, reason), p)| {
            let ((x, z), y) = p.iter().nth(p.len() / 2)?;
            let (x, z) = (*x as f32 * GRID, *z as f32 * GRID);
            Some(format!(
                "WARNING: people fall through {m2} m2 of '{name}' that the author made solid ({reason}), \
                 for one at {x:.0}, {y:.1}, {z:.0}"
            ))
        })
        .collect();
    Ok(told)
}

/// Every drawn triangle that ought to stop somebody, where it stands, and whether from both
/// sides, and the number of its mesh: what a test compares the cooked shapes with.
pub fn drawn(
    pack: &Pack,
    src: &[Source],
    sets: &[Set],
    shaders: Option<&Evaluator>,
) -> Result<Vec<(Tri, bool, usize)>> {
    let mut out = vec![];
    for (s, tris) in sets.iter().zip(hard(pack, src, sets, shaders)?) {
        let Ok(tris) = tris else { continue };
        let mesh = &src[s.mesh];
        let double = pack.json.materials[s.material].side == Side::Double;
        let size = (mesh.max - mesh.min).max_element();
        for a in s.list.iter().map(|p| p.to).filter(|a| size * stretch(a).1 >= SMALL) {
            let place = |t: &[u32; 3]| t.map(|v| a.transform_point3(mesh.pos[v as usize]));
            out.extend(tris.iter().map(|t| (place(t), double, s.mesh)));
        }
    }
    out.extend(always(pack, src)?.into_iter().map(|(t, _, mesh)| (t, false, mesh)));
    Ok(large(&out, |t| t.0))
}

/// `sets` as `scene::sets` gives them. Without `shaders` all that one may bend is left out.
pub fn solid(
    pack: &Pack,
    src: &[Source],
    sets: &[Set],
    shaders: Option<&Evaluator>,
) -> Result<Solids> {
    let hard = hard(pack, src, sets, shaders)?;
    // What the authors call the surface of each drawn thing.
    let mut said: FxHashMap<(usize, usize), u8> = FxHashMap::default();
    for c in &pack.json.colliders {
        if let (Some(i), Some(k)) = (c.instances, kind_of(&c.surface)) {
            let i = &pack.json.instances[i];
            said.insert((i.mesh, i.material), k);
        }
    }
    let mut why: BTreeMap<&str, (usize, BTreeMap<&str, usize>)> = BTreeMap::new();
    let mut land: Vec<(Tri, u8)> = vec![];
    let mut models: Vec<Model> = vec![];
    let (mut trees, mut wood) = (vec![], FxHashSet::default());
    let spot = |a: &Affine3A| (a.translation * 2.0).round().as_ivec3();
    let mut drawn = 0;
    let mut kept: BTreeMap<&str, usize> = BTreeMap::new();
    for (s, tris) in sets.iter().zip(&hard) {
        let m = &pack.json.materials[s.material];
        if s.kind == Kind::Tree && s.mover.is_none() {
            trees.extend(s.list.iter().map(|p| p.to));
        }
        let tris = match tris {
            Ok(tris) => tris,
            Err(reason) => {
                let w = why.entry(*reason).or_default();
                w.0 += s.list.len();
                *w.1.entry(&m.name).or_default() += s.list.len();
                continue;
            }
        };
        if soft(pack, s).is_some() {
            *kept.entry(&m.name).or_default() += tris.len() * s.list.len();
        }
        let mesh = &src[s.mesh];
        if tris.is_empty() {
            continue;
        }
        if s.kind == Kind::Tree {
            wood.extend(s.list.iter().map(|p| spot(&p.to)));
        }
        let by_kind = match s.kind {
            Kind::Tree => kind_of("wood"),
            Kind::Rock => kind_of("rock"),
            _ => None,
        };
        let kind = said
            .get(&(s.mesh, s.material))
            .copied()
            .or(by_kind)
            .or_else(|| kind_of(&m.name))
            .or_else(|| kind_of(&pack.json.meshes[s.mesh].name))
            .unwrap_or(0);
        let kind = if m.side == Side::Double { kind | DOUBLE } else { kind };
        let size = (mesh.max - mesh.min).max_element();
        let list: Vec<Affine3A> =
            s.list.iter().map(|p| p.to).filter(|a| size * stretch(a).1 >= SMALL).collect();
        drawn += list.len() * tris.len();
        if list.len() < s.list.len() {
            why.entry("too small").or_default().0 += s.list.len() - list.len();
        }
        if list.len() >= 3 && tris.len() >= 8 {
            models.push((tris, s, kind, list));
            continue;
        }
        for a in &list {
            let mirrored = a.matrix3.determinant() < 0.0;
            land.extend(tris.iter().map(|t| {
                let mut t = t.map(|v| a.transform_point3(mesh.pos[v as usize]));
                if mirrored {
                    t.swap(1, 2);
                }
                (t, kind)
            }));
        }
    }
    let bare: Vec<Vec3> =
        trees.iter().filter(|a| !wood.contains(&spot(a))).map(|a| a.translation.into()).collect();
    let trunks = trunks(pack, src, &bare)?;
    let own = trunks.len();
    land.extend(trunks);
    land.extend(always(pack, src)?.into_iter().map(|(t, kind, _)| (t, kind)));

    let land = simpler(&large(&land, |t| t.0), ERROR as f64, true);
    let shapes: Vec<Shape> = models
        .par_iter()
        .map(|(tris, s, kind, list)| {
            let most = list.iter().map(|a| stretch(a).1).fold(0.0, f32::max);
            let mesh = &src[s.mesh];
            let tris: Vec<(Tri, u8)> =
                tris.iter().map(|t| (t.map(|v| mesh.pos[v as usize]), *kind)).collect();
            // Small ones among its pieces are found by their size where it is largest.
            let grown = |t: &(Tri, u8)| t.0.map(|p| p * most);
            Shape { tris: simpler(&large(&tris, grown), (ERROR / most) as f64, false) }
        })
        .collect();
    let mut out = Out::default();
    let made = land.len() + shapes.iter().map(|s| s.tris.len()).sum::<usize>();
    if made == 0 {
        return Ok(Solids::default());
    }
    out.land(land);
    let of = out.models(shapes.into_iter().map(|s| s.tris).collect());
    let mut copies = vec![];
    for ((_, _, _, list), shapes) in models.iter().zip(&of) {
        for a in list {
            let (r, t) = (a.matrix3.transpose(), a.translation);
            let row = |v: glam::Vec3A, t: f32| [v.x, v.y, v.z, t];
            let m = [row(r.x_axis, t.x), row(r.y_axis, t.y), row(r.z_axis, t.z)];
            copies.extend(shapes.iter().map(|&shape| Copy { m: bytemuck::cast(m), shape }));
        }
    }
    out.copies(copies);
    let mut out = out.finish()?;
    out.notes.push(format!("solid: {drawn} drawn triangles became {made}"));
    if !bare.is_empty() {
        out.notes.push(format!(
            "solid: {} trees have no trunk of their own; {own} triangles of the author's trunks",
            bare.len()
        ));
    }
    for (name, n) in kept {
        out.notes.push(format!("solid: {n} triangles of '{name}' that its shader doesn't bend"));
    }
    out.notes.extend(through(pack, src, sets, &hard)?);
    for (reason, (n, names)) in why {
        let mut names: Vec<_> = names.into_iter().collect();
        names.sort_by_key(|n| std::cmp::Reverse(n.1));
        let names: Vec<_> = names.iter().take(8).map(|n| n.0).collect();
        out.notes.push(format!("not solid, {reason}: {n} ({})", names.join(", ")));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A point almost in the middle between two marks. Counted from its page's corner it lost its last digit, and fell to this
    /// mark or the next by where the page begins.
    #[test]
    fn a_point_between_two_marks_always_falls_to_the_same_one() {
        for near in [-3e-6f32, 3e-6] {
            let p = Vec3::splat(12.0 * STEP + STEP / 2.0 + near);
            let place = |corner: f32| {
                let own = ([p, p + Vec3::X, p + Vec3::Z], 0);
                let far = Vec3::splat(corner);
                let list = [own, ([far, far + Vec3::X, far + Vec3::Z], 0)];
                let (raw, ..) = triangle_page(LAND, &[&list], STEP);
                let words: Vec<u32> = raw.chunks_exact(4).map(|b| u32::from_le_bytes(b.try_into().unwrap())).collect();
                let page = format::coder::solid::triangles(&words).expect("triangles");
                assert_eq!(page.step, STEP);
                let q = page.points[page.tris[0][0] as usize];
                [0, 1, 2].map(|c| ((page.origin[c] + f32::from(q[c]) * page.step) / STEP) as i32)
            };
            let mark = if near < 0.0 { 12 } else { 13 };
            for corner in [0.05, -20.3, -100.7, -200.1, -240.3] {
                assert_eq!(place(corner), [mark; 3], "{near} from the middle, on a page from {corner}");
            }
        }
    }
}
