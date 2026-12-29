//! What a pack from outside would make the cook take of this computer's memory, added up before any of it is taken. A pack only names
//! where its lists lie, and many may name the same bytes: a small file can ask for more than any computer has.
//! And whether it stays in its cell, by its own points. What a pack says of its size is only said.
//!
//! `cook <in.wspack> <out.wshard> outside` asks this first. Our own zones aren't asked, so nothing changes for them.
//! Sums stop at the largest number there is, which is more than anything allows. So none can come out small by running over.

use crate::records::pose;
use crate::steps::MAKES;
use crate::wspack::{Ease, Instances, Json, MoverKind, Ref, Result, halves, within};
use format::types::GROUND_CELL;
use glam::{Affine3A, Quat, Vec3};
use rayon::prelude::*;
use std::collections::{BTreeMap, btree_map::Entry};

/// Metres from a zone's middle to where its neighbour begins. `CELL` in packages/sdk/src/fits-world.ts is the same.
const CELL: f64 = GROUND_CELL as f64 / 2.0;
/// Metres that two ways of adding up the same places may differ by. Ours differ by 0.00001 at most.
const OFF: f64 = 0.01;
/// A mover is looked at so many times on its way, as the kit does it, and at each of its keys.
const MOMENTS: u64 = 96;
/// More names than this help nobody.
const NAMES: usize = 5;

/// The lowest corner and the highest.
type Bounds = [[f64; 3]; 2];
const NOTHING: Bounds = [[f64::INFINITY; 3], [f64::NEG_INFINITY; 3]];

/// Whether the cook may begin with it. The sentences are for whoever made the pack.
pub fn may_cook(file: &[u8]) -> Result<()> {
    let (text, data) = halves(file)?;
    fits("The pack's list of what is in it, in bytes", text.len() as u64, MAKES.list, "Place copies of one shape together, in one call")?;
    let json: Json = serde_json::from_slice(text).map_err(|e| format!("scene pack: {e}"))?;
    let looked = Looked { json: &json, data };
    looked.lists()?;
    let boxes = looked.boxes()?;
    // First where things are: no face is wider than a cell after this.
    looked.stays(&boxes)?;
    looked.copies(&boxes)?;
    looked.wide()
}

fn fits(what: &str, has: u64, most: u64, fix: &str) -> Result<()> {
    if has <= most { Ok(()) } else { Err(format!("{what}: {has}, and {most} is the most. {fix}")) }
}

fn sum(list: impl IntoIterator<Item = u64>) -> u64 {
    list.into_iter().fold(0, u64::saturating_add)
}

struct Looked<'a> {
    json: &'a Json,
    data: &'a [u8],
}

impl<'a> Looked<'a> {
    fn mesh(&self, i: usize) -> Result<&'a crate::wspack::Mesh> {
        self.json.meshes.get(i).ok_or_else(|| format!("something uses mesh {i}, and there are only {}", self.json.meshes.len()))
    }

    fn instances(&self, i: usize) -> Result<&'a Instances> {
        self.json.instances.get(i).ok_or_else(|| format!("a solid shape uses instances {i}, and there are only {}", self.json.instances.len()))
    }

    /// The elements of a list, each of `N` words, where they lie.
    fn list<const N: usize>(&self, r: Ref, what: &str) -> Result<&'a [[[u8; 4]; N]]> {
        Ok(within(self.data, r, N * 4, what)?.as_chunks::<4>().0.as_chunks::<N>().0)
    }

    /// Of a solid shape that stands still: its mesh and its places. No list: it stands once, where its points say.
    fn solids(&self) -> Result<Vec<(usize, Option<Ref>)>> {
        let mut out = vec![];
        for c in &self.json.colliders {
            let i = c.instances.map(|i| self.instances(i)).transpose()?;
            if c.mover.or(i.and_then(|i| i.mover)).is_none() {
                out.push((c.mesh, i.map(|i| i.xf)));
            }
        }
        Ok(out)
    }

    /// Keys on the way of each mover and of those that carry it.
    fn keys(&self) -> Result<Vec<u64>> {
        let mut keys: Vec<u64> = vec![];
        for (i, m) in self.json.movers.iter().enumerate() {
            let carried = match usize::try_from(m.parent) {
                Ok(p) => *keys.get(p).ok_or_else(|| format!("movers[{i}] ({}).parent is {p}: whoever carries it has to come before it", m.name))?,
                Err(_) => 0,
            };
            keys.push(m.keys.n.saturating_add(carried));
        }
        Ok(keys)
    }

    /// All that follows from the pack's list alone, so nothing of the data is read yet.
    fn lists(&self) -> Result<()> {
        let j = self.json;
        let of = |r: Option<Ref>, each: u64| r.map_or(0, |r| r.n.saturating_mul(each));

        // As `scene::Source` has them.
        let shapes = sum(j.meshes.iter().flat_map(|m| {
            let extra = m.extra.iter().flatten().next().map(|_| m.pos);
            [of(Some(m.pos), 12), of(m.nrm, 12), of(m.uv, 8), of(m.col, 16), of(extra, 16), of(Some(m.idx), 4)]
        }));
        fits("Its shapes, in bytes, each counted as often as something names it", shapes, MAKES.shapes, "Place copies of one shape instead of new shapes")?;

        // As `texture::Pictures` has them: four numbers a texel, and a third more for the smaller sizes.
        let pictures = sum(j.textures.iter().map(|t| {
            let bytes = [t.w, t.h, t.layers, 16].into_iter().fold(1u64, |all, n| all.saturating_mul(n.into()));
            if t.whole || t.placed.is_some() { bytes } else { bytes.saturating_add(bytes / 3) }
        }));
        fits("Its pictures, in bytes as the cook unpacks them", pictures, MAKES.pictures, "Make them smaller, or let materials share one")?;

        let leaves = j.meshes.iter().filter_map(|m| m.foliage.as_ref()).flat_map(|f| [of(Some(f.rows), 80), of(Some(f.fine.corners), 24), of(Some(f.plain.corners), 24)]);
        let walls = j.meshes.iter().filter_map(|m| m.panels.as_ref()).flat_map(|p| [of(Some(p.walls), 20), of(Some(p.rows), 52)]);
        let maps = j.fields.iter().flat_map(|f| [of(Some(f.height), 4), of(Some(f.density), 1), of(f.tint, 4), of(f.tall, 1)]);
        let squares = j.textures.iter().map(|t| of(t.placed.as_ref().map(|p| p.squares), 40));
        let ways = j.movers.iter().map(|m| of(Some(m.keys), 32)).chain(j.routes.iter().map(|r| of(Some(r.pts), 12)));
        let rest = sum(leaves.chain(walls).chain(maps).chain(squares).chain(ways).chain(j.spaces.iter().map(|s| of(s.grade, 4))));
        fits("Its leaves, fields, ways and other lists, in bytes, each counted as often as something names it", rest, MAKES.rest, "Give them fewer rows, or let things share a list")?;

        let (mut copies, mut placed, mut moments) = (0u64, 0u64, 0u64);
        let keys = self.keys()?;
        for i in &j.instances {
            copies = copies.saturating_add(i.xf.n);
            placed = placed.saturating_add(i.xf.n.saturating_mul(self.mesh(i.mesh)?.idx.n / 3));
            if let Some(m) = i.mover {
                let keys = keys.get(m).ok_or_else(|| format!("something hangs on mover {m}, and there are only {}", keys.len()))?;
                moments = moments.saturating_add(i.xf.n.saturating_mul(keys.saturating_add(MOMENTS)));
            }
        }
        fits("Its copies", copies, MAKES.copies, "Place fewer, or make a field of plants of them")?;
        fits("The triangles of all its copies", placed, MAKES.placed, "Give what stands most often fewer triangles")?;
        fits("Its movers", j.movers.len() as u64, MAKES.movers, "Let things that move together hang on one mover")?;
        fits("The places that its movers carry things to", moments, MAKES.moments, "Give movers fewer keys, or fewer things to carry")?;

        let mut solid = 0u64;
        for (mesh, xf) in self.solids()? {
            let m = self.mesh(mesh)?;
            solid = solid.saturating_add((m.idx.n / 3).saturating_add(m.pos.n).saturating_mul(xf.map_or(1, |r| r.n)));
        }
        fits("Points and triangles of its solid shapes, with all their copies", solid, MAKES.solid, "Give solid shapes fewer triangles: a box does for a crate")
    }

    fn boxes(&self) -> Result<Vec<Bounds>> {
        let of = |m: &crate::wspack::Mesh| {
            let points = self.list::<3>(m.pos, &m.name)?;
            Ok(points.iter().map(|p| p.map(number)).fold(NOTHING, |b, p| joined(b, [p, p])))
        };
        self.json.meshes.par_iter().map(of).collect()
    }

    /// Refuses what reaches into a neighbour's cell, and a pack that says something else of its size than its points do.
    fn stays(&self, boxes: &[Bounds]) -> Result<()> {
        let j = self.json;
        // Of each side: what reaches too far, by name.
        let mut far: [BTreeMap<&str, f64>; 4] = Default::default();
        let mut reaches = |name: &'a str, b: &Bounds| {
            for (far, (_, axis, out)) in far.iter_mut().zip(SIDES) {
                let at = if out > 0.0 { b[1][axis] } else { -b[0][axis] };
                if at > CELL + OFF {
                    let most = far.entry(name).or_insert(at);
                    *most = most.max(at);
                }
            }
        };
        let (mut still, mut moves) = (NOTHING, false);
        let mut ways: BTreeMap<usize, Vec<Affine3A>> = BTreeMap::new();
        for i in &j.instances {
            let (mesh, bounds) = (self.mesh(i.mesh)?, &boxes[i.mesh]);
            let places = self.list::<12>(i.xf, "instances.xf")?;
            if bounds[0][0] > bounds[1][0] || places.is_empty() {
                continue;
            }
            let Some(m) = i.mover else {
                for x in places {
                    let b = placed(&x.map(number), bounds);
                    still = joined(still, b);
                    reaches(&mesh.name, &b);
                }
                continue;
            };
            moves = true;
            let way = match ways.entry(m) {
                Entry::Occupied(known) => known.into_mut(),
                Entry::Vacant(new) => new.insert(self.way(m)?),
            };
            for to in way.iter() {
                for x in places {
                    reaches(&mesh.name, &placed(&rows(*to * crate::scene::affine(&x.map(f32::from_le_bytes))), bounds));
                }
            }
        }
        for (mesh, xf) in self.solids()? {
            let (name, bounds) = (&self.mesh(mesh)?.name, &boxes[mesh]);
            if bounds[0][0] > bounds[1][0] {
                continue;
            }
            match xf {
                Some(r) => self.list::<12>(r, "colliders")?.iter().for_each(|x| reaches(name, &placed(&x.map(number), bounds))),
                None => reaches(name, bounds),
            }
        }
        for f in &j.fields {
            let [x, z] = [(0, f.w), (1, f.h)].map(|(k, n)| [f64::from(f.origin[k]), f64::from(f.origin[k]) + (f64::from(n) - 1.0) * f64::from(f.step)]);
            reaches(&f.name, &[[x[0], 0.0, z[0]], [x[1], 0.0, z[1]]]);
        }

        let mut faults = vec![];
        for (far, (side, ..)) in far.iter().zip(SIDES) {
            let mut who: Vec<(&str, f64)> = far.iter().map(|(n, at)| (*n, *at)).collect();
            who.sort_by(|a, b| b.1.total_cmp(&a.1));
            let Some(&(_, at)) = who.first() else { continue };
            let more = if who.len() > NAMES { format!(" and {} more", who.len() - NAMES) } else { String::new() };
            let told: Vec<String> = who.iter().take(NAMES).map(|(n, at)| format!("{} ({at:.1} m)", if n.is_empty() { "something without a name" } else { n })).collect();
            // The same sentence as in packages/sdk/src/fits-world.ts.
            faults.push(format!(
                "in the {side} it reaches {at:.1} m from its middle, {:.1} m too far: past {CELL} m its neighbour begins. What reaches out there: {}{more}. Keep it within {CELL} m",
                at - CELL,
                told.join(", ")
            ));
        }
        // What moves is in what a pack says of itself, but only as the kit saw it on its way. So then it may say more than stands there.
        if still[0][0] <= still[1][0] {
            for (k, what) in ["in the west it reaches", "at the bottom it reaches", "in the north it reaches", "in the east it reaches", "at the top it reaches", "in the south it reaches"].iter().enumerate() {
                let (real, says) = (still[k / 3][k % 3], f64::from(j.zone.bounds[k]));
                let short = if k < 3 { says - real } else { real - says };
                if short > OFF || !moves && short < -OFF {
                    faults.push(format!("{what} {real:.2} m, and its pack says {says:.2} m. `wshard build` measures it: build the pack again"));
                }
            }
        }
        if faults.is_empty() { Ok(()) } else { Err(faults.join("\n")) }
    }

    /// Where a mover has been on its way, and whatever carries it: at even moments and at each key.
    fn way(&self, i: usize) -> Result<Vec<Affine3A>> {
        let movers = &self.json.movers;
        // `keys` has looked that each comes after whatever carries it.
        let chain: Vec<usize> = std::iter::successors(Some(i), |&c| usize::try_from(movers[c].parent).ok()).collect();
        let mut keys: Vec<Vec<[f32; 8]>> = vec![];
        for &c in &chain {
            keys.push(self.list::<8>(movers[c].keys, &movers[c].name)?.iter().map(|k| k.map(f32::from_le_bytes)).collect());
        }
        let track = |c: usize| movers[c].kind == MoverKind::Track && movers[c].period > 0.0;
        let longest = chain.iter().filter(|c| track(**c)).map(|&c| f64::from(movers[c].period)).fold(0.0, f64::max);
        // Seconds, or one of them at a key while the others wait: a lift has stops, and no hours.
        let mut moments: Vec<(f64, Option<(usize, f32)>)> = (0..MOMENTS).map(|k| (k as f64 / MOMENTS as f64 * longest, None)).collect();
        for (&c, keys) in chain.iter().zip(&keys) {
            let m = &movers[c];
            let at = |k: &[f32; 8]| if track(c) { ((f64::from(k[0]) - f64::from(m.phase)) * f64::from(m.period), Some((c, k[0]))) } else { (0.0, Some((c, k[0]))) };
            moments.extend(keys.iter().map(at));
        }
        let own = |c: usize, keys: &[[f32; 8]], (seconds, at): (f64, Option<(usize, f32)>)| {
            let m = &movers[c];
            let u = match at {
                Some((of, u)) if of == c => u,
                _ if track(c) => (seconds / f64::from(m.period) + f64::from(m.phase)).rem_euclid(1.0) as f32,
                _ => 0.0,
            };
            let (mut to, mut turn) = pose(keys, m.ease == Ease::Smooth, u);
            if let Some(w) = m.wave.as_ref().filter(|_| track(c)) {
                to += Vec3::from(w.axis).normalize_or_zero() * w.metres * (std::f32::consts::TAU * w.times * u).sin();
            }
            if let Some(s) = m.spin.as_ref().filter(|_| track(c)) {
                turn *= Quat::from_axis_angle(Vec3::from(s.axis).normalize_or(Vec3::Y), std::f32::consts::TAU * s.turns_per_period * u);
            }
            Affine3A::from_rotation_translation(turn, to)
        };
        Ok(moments.iter().map(|&at| chain.iter().zip(&keys).rev().fold(Affine3A::IDENTITY, |to, (&c, keys)| to * own(c, keys, at))).collect())
    }

    /// Copies that aren't kept as copies: `cook::belongs_to_body` and `solid::solid` unfold what stands a few times or is light.
    fn copies(&self, boxes: &[Bounds]) -> Result<()> {
        let mut all = 0u64;
        for i in &self.json.instances {
            let (m, [low, high]) = (self.mesh(i.mesh)?, &boxes[i.mesh]);
            let (n, tris) = (i.xf.n, m.idx.n / 3);
            let radius = (0..3).map(|k| (high[k] - low[k]).powi(2)).sum::<f64>().sqrt() / 2.0;
            if n < 3 || tris < 8 || n.saturating_mul(tris) < 20_000 || radius > 20.0 && n <= 8 {
                all = all.saturating_add(n.saturating_mul(tris.saturating_add(m.pos.n)));
            }
        }
        fits("Points and triangles of what stands once or a few times, with its copies", all, MAKES.unfolded, "Place more copies of fewer shapes, and give each fewer triangles")
    }

    /// For each place under a level face, `ground::layers_of` and `solid::footing` keep a number: for each copy anew.
    fn wide(&self) -> Result<()> {
        let still = self.json.instances.iter().filter(|i| i.mover.is_none()).map(|i| (i.mesh, Some(i.xf)));
        let all: Vec<(usize, Option<Ref>)> = still.chain(self.solids()?).collect();
        let under = all.par_iter().map(|&(mesh, xf)| self.under(mesh, xf)).try_reduce(|| 0, |a, b| Ok(a.saturating_add(b)))?;
        fits("Places under its level faces, one every half metre, for each copy anew", under, MAKES.under, "Lay fewer wide faces over one another")
    }

    fn under(&self, mesh: usize, xf: Option<Ref>) -> Result<u64> {
        let m = self.mesh(mesh)?;
        let points = self.list::<3>(m.pos, &m.name)?;
        let tris = self.list::<1>(m.idx, &m.name)?.as_flattened().as_chunks::<3>().0;
        let once = [crate::wspack::IDENTITY.map(f32::to_le_bytes)];
        let places = xf.map_or(Ok(&once[..]), |r| self.list::<12>(r, "instances.xf"))?;
        let mut all = 0u64;
        for x in places {
            let x = x.map(number);
            for t in tris {
                let [Some(a), Some(b), Some(c)] = t.map(|i| points.get(u32::from_le_bytes(i) as usize)) else {
                    return Err(format!("{}: a triangle has a point past the end", m.name));
                };
                all = all.saturating_add(level([a, b, c].map(|p| {
                    let p = p.map(number);
                    [0, 1, 2].map(|r| (0..3).map(|k| x[r * 4 + k] * p[k]).sum::<f64>() + x[r * 4 + 3])
                })));
            }
        }
        Ok(all)
    }
}

/// Which axis a side is on, and which way out.
const SIDES: [(&str, usize, f64); 4] = [("west", 0, -1.0), ("north", 2, -1.0), ("east", 0, 1.0), ("south", 2, 1.0)];

fn number(word: [u8; 4]) -> f64 {
    f32::from_le_bytes(word).into()
}

fn joined(a: Bounds, b: Bounds) -> Bounds {
    [[0, 1, 2].map(|k| a[0][k].min(b[0][k])), [0, 1, 2].map(|k| a[1][k].max(b[1][k]))]
}

/// Three rows of four, as a pack has them.
fn rows(a: Affine3A) -> [f64; 12] {
    let (x, y, z, t) = (a.matrix3.x_axis, a.matrix3.y_axis, a.matrix3.z_axis, a.translation);
    [x.x, y.x, z.x, t.x, x.y, y.y, z.y, t.y, x.z, y.z, z.z, t.z].map(f64::from)
}

/// The box round a shape's own box where a copy stands, as the kit works it out in packages/sdk/src/lower.ts.
fn placed(x: &[f64; 12], [low, high]: &Bounds) -> Bounds {
    let mut out = NOTHING;
    for r in 0..3 {
        let ends = (0..3).map(|k| (x[r * 4 + k] * low[k], x[r * 4 + k] * high[k]));
        let (a, b) = ends.fold((x[r * 4 + 3], x[r * 4 + 3]), |(a, b), (p, q)| (a + p.min(q), b + p.max(q)));
        (out[0][r], out[1][r]) = (a, b);
    }
    out
}

/// How many places of a grid lie under a triangle at most, if somebody could stand on it: of the ground's grid or that of the solid
/// shapes, whichever has more. No convex shape holds more points of a square grid than its area, half its edge and one.
fn level([a, b, c]: [[f64; 3]; 3]) -> u64 {
    let [u, v] = [b, c].map(|p| [0, 1, 2].map(|k| p[k] - a[k]));
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    // `ground::STEEP`, the steeper of the two limits.
    if n[1] * n[1] <= 0.25 * (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) {
        return 0;
    }
    let ends = [0, 2].map(|k| [a[k].min(b[k]).min(c[k]), a[k].max(b[k]).max(c[k])]);
    let on = |step: f64, first: f64| ends.iter().map(|[low, high]| (((high - first) / step).floor() - ((low - first) / step).ceil() + 1.0).max(0.0)).product::<f64>();
    let (grid, step) = (f64::from(crate::solid::GRID), f64::from(crate::ground::STEP));
    let around = u[0].hypot(u[2]) + v[0].hypot(v[2]) + (u[0] - v[0]).hypot(u[2] - v[2]);
    let held = n[1].abs() / 2.0 / (grid * grid) + around / 2.0 / grid + 1.0;
    on(grid, 0.0).max(on(step, step / 2.0 - CELL)).min(held.floor()) as u64
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wspack::{Edge, IDENTITY, Kind, Mover, PackBuilder, Route};

    fn at(x: f32, z: f32) -> [f32; 12] {
        [1., 0., 0., x, 0., 1., 0., 0., 0., 0., 1., z]
    }

    /// A floor of 100 m, and what a test adds to it.
    fn pack(more: impl FnOnce(&mut PackBuilder)) -> Vec<u8> {
        let mut b = PackBuilder::new("mill", [-50.0, 0.0, -50.0, 50.0, 0.0, 50.0]);
        let floor = quad(&mut b, "floor", 50.0);
        b.place(floor, 0, Kind::Static, &[IDENTITY]);
        more(&mut b);
        b.finish()
    }

    fn quad(b: &mut PackBuilder, name: &str, half: f32) -> usize {
        b.mesh(name, &[[-half, 0., -half], [-half, 0., half], [half, 0., half], [half, 0., -half]], &[[0, 1, 2], [0, 2, 3]], &[])
    }

    /// So many points in one place and so many triangles between them, which cost the file 12 bytes each.
    fn heap(b: &mut PackBuilder, name: &str, points: usize, tris: usize) -> usize {
        b.mesh(name, &vec![[0.0; 3]; points], &vec![[0, 1, 2]; tris], &[])
    }

    fn mover(b: &mut PackBuilder, name: &str, keys: &[[f32; 8]]) -> usize {
        let keys = b.floats(keys);
        b.json.movers.push(Mover { name: name.into(), kind: MoverKind::Track, parent: -1, period: 60.0, phase: 0.0, keys, ease: Ease::Linear, spin: None, wave: None });
        b.json.movers.len() - 1
    }

    /// It is refused for this, and by a file that is itself small.
    fn refused(why: &str, more: impl FnOnce(&mut PackBuilder)) {
        let file = pack(more);
        assert!(file.len() < 40_000_000, "{why}: the file has {} bytes", file.len());
        let said = may_cook(&file).expect_err(why);
        assert!(said.contains(why), "{why:?} isn't in {said:?}");
    }

    #[test]
    fn an_honest_pack_may_come() {
        may_cook(&pack(|_| ())).unwrap();
        may_cook(&pack(|b| {
            let crate_ = quad(b, "crate", 1.0);
            let i = b.place(crate_, 0, Kind::Static, &[at(10.0, 10.0), at(-49.0, 49.0)]);
            b.json.colliders.push(collider(crate_, Some(i)));
            // A ferry on its way, which the pack counts in.
            let ferry = quad(b, "ferry", 2.0);
            let i = b.place(ferry, 0, Kind::Static, &[IDENTITY]);
            b.json.instances[i].mover = Some(mover(b, "ferry", &[[0., -80., 0., 0., 0., 0., 0., 1.], [1., 80., 0., 0., 0., 0., 0., 1.]]));
            (b.json.zone.bounds[0], b.json.zone.bounds[3]) = (-82.0, 82.0);
        }))
        .unwrap();
        // Ours end where the neighbour begins, to the last bit.
        let mut b = PackBuilder::new("mill", [-281.25, 0.0, -281.25, 281.25, 0.0, 281.25]);
        let floor = quad(&mut b, "floor", 281.25);
        b.place(floor, 0, Kind::Static, &[IDENTITY]);
        may_cook(&b.finish()).unwrap();
    }

    fn collider(mesh: usize, instances: Option<usize>) -> crate::wspack::Collider {
        crate::wspack::Collider { mesh, instances, mover: None, surface: "stone".into(), always: false, on_foot: false }
    }

    #[test]
    fn many_that_name_the_same_bytes_are_counted_each() {
        refused("Its shapes, in bytes", |b| {
            let m = heap(b, "heap", 200_000, 1);
            let m = b.json.meshes[m].clone();
            b.json.meshes.extend(std::iter::repeat_n(m, 1_200));
        });
        refused("Its pictures, in bytes", |b| {
            let t = b.texture("sky", 1024, 1024, &vec![[0; 4]; 1 << 20]);
            let t = b.json.textures[t].clone();
            b.json.textures.extend(std::iter::repeat_n(t, 150));
        });
        refused("other lists, in bytes", |b| {
            let pts = b.floats(&vec![[0.0f32; 3]; 100_000]);
            let route = Route { name: "road".into(), pts, width: 4.0, from: Edge::North, to: Edge::South };
            b.json.routes.extend(std::iter::repeat_n(route, 400));
        });
        refused("Its copies", |b| {
            let i = b.place(0, 0, Kind::Static, &vec![IDENTITY; 10_000]);
            let i = b.json.instances[i].clone();
            b.json.instances.extend(std::iter::repeat_n(i, 300));
        });
    }

    #[test]
    fn copies_are_counted_with_their_triangles() {
        refused("The triangles of all its copies", |b| {
            let m = heap(b, "heap", 3, 100_000);
            b.place(m, 0, Kind::Static, &vec![IDENTITY; 5_000]);
        });
        // Each stands twice, so each is unfolded.
        refused("Points and triangles of what stands once", |b| {
            let m = heap(b, "heap", 100_000, 1);
            let i = b.place(m, 0, Kind::Static, &[IDENTITY; 2]);
            let i = b.json.instances[i].clone();
            b.json.instances.extend(std::iter::repeat_n(i, 800));
        });
        refused("Points and triangles of its solid shapes", |b| {
            let m = heap(b, "heap", 100_000, 1);
            b.json.colliders.extend(std::iter::repeat_n(collider(m, None), 200));
        });
    }

    #[test]
    fn wide_faces_over_one_another_are_counted_each() {
        refused("Places under its level faces", |b| {
            let sheet = quad(b, "sheet", 250.0);
            b.json.zone.bounds = [-250.0, 0.0, -250.0, 250.0, 0.0, 250.0];
            b.place(sheet, 0, Kind::Static, &vec![IDENTITY; 300]);
        });
        refused("Places under its level faces", |b| {
            let sheet = quad(b, "sheet", 250.0);
            b.json.colliders.extend(std::iter::repeat_n(collider(sheet, None), 300));
        });
        // Nobody stands on a wall.
        may_cook(&pack(|b| {
            let wall = b.mesh("wall", &[[-50., 0., 0.], [50., 0., 0.], [50., 20., 0.]], &[[0, 1, 2]], &[]);
            b.json.zone.bounds[4] = 20.0;
            b.place(wall, 0, Kind::Static, &vec![IDENTITY; 1_000]);
        }))
        .unwrap();
    }

    #[test]
    fn a_face_holds_no_more_places_than_it_is_counted_with() {
        // Against both grids, point by point.
        let mut rng = 7u32;
        let mut next = |most: f64| {
            rng = rng.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            f64::from(rng >> 8) / f64::from(1u32 << 24) * most
        };
        for _ in 0..400 {
            let t = [(); 3].map(|()| [next(12.0), 0.0, next(12.0)]);
            let inside = |x: f64, z: f64| {
                let side = |a: [f64; 3], b: [f64; 3]| (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]);
                let s = [side(t[0], t[1]), side(t[1], t[2]), side(t[2], t[0])];
                s.iter().all(|v| *v > 0.0) || s.iter().all(|v| *v < 0.0)
            };
            let step = f64::from(crate::ground::STEP);
            for (step, first) in [(0.5, 0.0), (step, step / 2.0 - CELL)] {
                let from = ((0.0 - first) / step).floor() as i64;
                let held = (from..from + 30).flat_map(|x| (from..from + 30).map(move |z| (x, z))).filter(|&(x, z)| inside(x as f64 * step + first, z as f64 * step + first)).count();
                assert!(held as u64 <= level(t), "{held} places, counted with {}: {t:?}", level(t));
            }
        }
    }

    #[test]
    fn nothing_reaches_into_a_neighbours_cell() {
        let past = "past 281.25 m its neighbour begins. What reaches out there: ";
        // What the pack says of itself is right here, and still it is too far.
        refused(&format!("in the west it reaches 301.0 m from its middle, 19.8 m too far: {past}shed (301.0 m). Keep it within 281.25 m"), |b| {
            let shed = quad(b, "shed", 1.0);
            b.place(shed, 0, Kind::Static, &[IDENTITY, at(-300.0, 0.0)]);
            b.json.zone.bounds[0] = -301.0;
        });
        refused(&format!("in the south it reaches 100000.0 m from its middle, 99718.8 m too far: {past}wall"), |b| {
            let wall = quad(b, "wall", 100_000.0);
            b.json.colliders.push(collider(wall, None));
        });
        // Out and back between two of the moments at which the kit looks.
        refused(&format!("in the east it reaches 401.0 m from its middle, 119.8 m too far: {past}boat"), |b| {
            let boat = quad(b, "boat", 1.0);
            let i = b.place(boat, 0, Kind::Static, &[IDENTITY]);
            let key = |t: f32, x: f32| [t, x, 0., 0., 0., 0., 0., 1.];
            b.json.instances[i].mover = Some(mover(b, "boat", &[key(0., 0.), key(0.001, 0.), key(0.002, 400.), key(0.003, 0.), key(1., 0.)]));
        });
    }

    #[test]
    fn a_pack_says_how_large_it_is() {
        refused("in the east it reaches 50.00 m, and its pack says 20.00 m", |b| b.json.zone.bounds[3] = 20.0);
        refused("in the north it reaches -50.00 m, and its pack says -200.00 m", |b| b.json.zone.bounds[2] = -200.0);
        refused("at the top it reaches 0.00 m, and its pack says 90.00 m", |b| b.json.zone.bounds[4] = 90.0);
        // As much as two ways of adding up differ by.
        may_cook(&pack(|b| b.json.zone.bounds[3] = 50.004)).unwrap();
    }

    #[test]
    fn movers_are_counted() {
        refused("Its movers", |b| {
            let m = mover(b, "boat", &[[0.0; 8]]);
            let m = b.json.movers[m].clone();
            b.json.movers.extend(std::iter::repeat_n(m, 1_100));
        });
        refused("The places that its movers carry things to", |b| {
            let i = b.place(0, 0, Kind::Static, &vec![IDENTITY; 400]);
            b.json.instances[i].mover = Some(mover(b, "boat", &vec![[0.0; 8]; 10_000]));
        });
        refused("whoever carries it has to come before it", |b| {
            let m = mover(b, "boat", &[[0.0; 8]]);
            b.json.movers[m].parent = m as i32;
        });
    }

    #[test]
    fn a_long_list_is_refused_before_it_is_read() {
        refused("The pack's list of what is in it", |b| b.json.losses.push("x".repeat(MAKES.list as usize)));
    }

    #[test]
    fn numbers_that_run_over_are_too_many_and_not_few() {
        refused("Its shapes, in bytes", |b| b.json.meshes[0].pos.n = u64::MAX);
        // Twice half of all numbers and a little more would come out as a little more.
        refused("Its copies", |b| {
            b.place(0, 0, Kind::Static, &[IDENTITY]);
            b.json.instances.iter_mut().for_each(|i| i.xf.n = (1 << 63) + 1);
        });
        refused("Its pictures, in bytes", |b| {
            let t = b.texture("sky", 1, 1, &[[0; 4]]);
            (b.json.textures[t].w, b.json.textures[t].h, b.json.textures[t].layers) = (u32::MAX, u32::MAX, u32::MAX);
        });
    }

    #[test]
    fn what_lies_past_the_end_is_said_and_stops_nothing() {
        refused("ends outside the file", |b| b.json.meshes[0].pos.n = 1_000_000);
        refused("ends outside the file", |b| b.json.instances[0].xf.at = 1 << 40);
        refused("there are only 1", |b| b.json.instances[0].mesh = 7);
        refused("there are only 1", |b| b.json.colliders.push(collider(0, Some(9))));
        refused("there are only 0", |b| b.json.instances[0].mover = Some(3));
        refused("a point past the end", |b| {
            let m = b.mesh("odd", &[[0.0; 3]; 3], &[[0, 1, 9]], &[]);
            b.place(m, 0, Kind::Static, &[IDENTITY]);
        });
    }
}
