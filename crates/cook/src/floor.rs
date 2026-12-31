//! One picture of a zone's floors, seen from above, for cards that can't draw the ground with the zone's own shader:
//! `name.floor` beside the zone's file, `cook floor <pack> <zone file> <out>`, with the zone's `.traits` beside its file. Only the low graphics load it.
//!
//! In the painted look a ground knows only the colours at its points, which are up to metres apart: a floor of cut wood
//! lost its rings. Its own shader costs an iPhone 13 three quarters of its pictures. This one costs a single read.
//!
//! Materials that lie over each other get a part of the picture each: a giant tree's crown is a floor of its own, 220 m
//! over the forest's. Where one lies over itself, the part holds from a height up. Whatever it can't say for sure it
//! leaves out, and there the points keep their colours.
//!
//! The file itself is written down in [`format::coder::floor`].

use crate::ground::spot_on;
use crate::look::{Look, Looks, Spot};
use crate::scene::{Set, Source, shade, sets, sources};
use crate::texture::{Pictures, to_srgb};
use crate::wspack::{Alpha, Field, Kind, Pack, Result};
use format::coder::floor::{MIPS, PLAIN, Row, SIZE};
use format::zone::ZoneFile;
use glam::{Vec2, Vec3};
use rayon::prelude::*;
use rustc_hash::FxHashMap;

/// Where the parts lie, and their sides, the largest first.
const PARTS: [([usize; 2], usize); 3] = [([0, 0], 1024), ([1024, 0], 512), ([1024, 512], 512)];
/// Texels round each part, so that no mip mixes two of them.
const RIM: usize = 1 << (MIPS - 1);
/// Looks for each texel, each way. The rings of cut wood are thinner than a texel, and two gave them teeth.
const FINE: usize = 4;
/// So many looks at once, for each takes some hundred bytes on its way.
const AT_ONCE: usize = 1 << 21;
/// The lightest are found among one look in so many.
const TRIED: usize = 13;
/// Layers closer than this are one.
const LAYER: f32 = 0.6;
/// Up part of the normal of a face that counts as floor. At 0.5 the picture ended in the middle of a hillside's rock, along the
/// edges of its triangles, and the rock had teeth.
const STEEP: f32 = 0.35;
/// The least floor, in square metres, that gets a part.
const LEAST: f32 = 400.0;
/// Metres of the first, coarse look.
const COARSE: f32 = 0.5;
const ACROSS: usize = 1125;
/// A material joins another's part if they lie over each other on less than this share of it. There the lower one has the upper
/// one's colour. A corral on a cliff has 0.024: under 169 of its 7055 square metres, where its rim hangs over, lie ledges of
/// the cliff. Without a part it had no picture, so low graphics drew it with its own shader and without a grain.
const APART: f32 = 0.03;

/// The shaders that a zone's ground wears, by name, out of its `.traits`: `zone.underfoot` in its TypeScript.
pub fn underfoot(traits: &str) -> Vec<&str> {
    let lines = traits.lines().filter_map(|l| l.strip_prefix("underfoot "));
    lines.flat_map(str::split_whitespace).collect()
}

/// What is highest in a column, and what comes next below it.
#[derive(Clone, Copy)]
pub(crate) struct Hit {
    pub y: f32,
    pub below: f32,
    pub set: u32,
    pub place: u32,
    pub tri: u32,
}
const NOTHING: Hit = Hit { y: f32::NEG_INFINITY, below: f32::NEG_INFINITY, set: 0, place: 0, tri: 0 };

/// A grid of columns.
#[derive(Clone, Copy)]
pub(crate) struct Plan {
    pub from: Vec2,
    pub step: Vec2,
    pub size: [usize; 2],
}
impl Plan {
    pub(crate) fn at(&self, x: usize, z: usize) -> Vec2 {
        self.from + self.step * (Vec2::new(x as f32, z as f32) + 0.5)
    }
}

/// Looks down on all copies of these materials.
pub(crate) fn look_down(plan: Plan, src: &[Source], sets: &[Set], materials: &[usize]) -> Vec<Hit> {
    let mut out = vec![NOTHING; plan.size[0] * plan.size[1]];
    for (s, set) in sets.iter().enumerate().filter(|(_, s)| materials.contains(&s.material) && s.mover.is_none()) {
        let mesh = &src[set.mesh];
        for (k, place) in set.list.iter().enumerate() {
            for (n, t) in mesh.tris.iter().enumerate() {
                let p = t.map(|v| place.to.transform_point3(mesh.pos[v as usize]));
                let face = (p[1] - p[0]).cross(p[2] - p[0]);
                if face.y.abs() <= STEEP * face.length() {
                    continue;
                }
                let at = p.map(|p| (Vec2::new(p.x, p.z) - plan.from) / plan.step - 0.5);
                let (low, high) = (at[0].min(at[1]).min(at[2]).ceil().max(Vec2::ZERO), at[0].max(at[1]).max(at[2]).floor());
                for z in low.y as usize..plan.size[1].min((high.y + 1.0).max(0.0) as usize) {
                    for x in low.x as usize..plan.size[0].min((high.x + 1.0).max(0.0) as usize) {
                        let Some(w) = crate::ground::shares(p, plan.at(x, z).x, plan.at(x, z).y) else { continue };
                        let y = p[0].y * w[0] + p[1].y * w[1] + p[2].y * w[2];
                        let h = &mut out[z * plan.size[0] + x];
                        if y > h.y {
                            let below = if y - h.y > LAYER { h.y } else { h.below };
                            *h = Hit { y, below, set: s as u32, place: k as u32, tri: n as u32 };
                        } else if h.y - y > LAYER {
                            h.below = h.below.max(y);
                        }
                    }
                }
            }
        }
    }
    out
}

/// The height from which up most columns show their one top floor.
fn cut_at(hits: &[Hit]) -> f32 {
    let seen: Vec<&Hit> = hits.iter().filter(|h| h.y.is_finite()).collect();
    let mut tries: Vec<f32> = seen.iter().filter(|h| h.below.is_finite()).map(|h| h.below + LAYER / 2.0).collect();
    tries.sort_by(f32::total_cmp);
    let picked = (0..=64).filter_map(|k| tries.get(k * tries.len().saturating_sub(1) / 64)).copied();
    let good = |cut: f32| seen.iter().filter(|h| h.y >= cut && h.below < cut).count();
    // The lowest of those that are as good, so that nothing is left out for nothing.
    [f32::MIN].into_iter().chain(picked).map(|c| (good(c), c)).fold((0, f32::MIN), |a, b| if b.0 > a.0 { b } else { a }).1
}

struct Part {
    materials: Vec<usize>,
    hits: Vec<Hit>,
}

/// Can a floor be in the same picture as those of a part?
fn fits(part: &[Hit], floor: &[Hit]) -> bool {
    let over = part.iter().zip(floor).filter(|(a, b)| a.y.is_finite() && b.y.is_finite() && (a.y - b.y).abs() > LAYER).count();
    over as f32 <= floor.iter().filter(|h| h.y.is_finite()).count() as f32 * APART
}

/// Which materials share a part, the largest floors first.
fn parts(pack: &Pack, src: &[Source], sets: &[Set], underfoot: &[&str]) -> Vec<Part> {
    let plan = Plan { from: Vec2::splat(-COARSE * ACROSS as f32 / 2.0), step: Vec2::splat(COARSE), size: [ACROSS; 2] };
    let json = &pack.json;
    let wears = |m: &usize| {
        let m = &json.materials[*m];
        m.alpha == Alpha::Opaque && m.surface.as_ref().is_some_and(|s| underfoot.contains(&&json.shaders[s.shader].name[..]))
    };
    let mut floors: Vec<(usize, Vec<Hit>, usize)> = (0..json.materials.len())
        .into_par_iter()
        .filter(wears)
        .map(|m| {
            let hits = look_down(plan, src, sets, &[m]);
            let seen = hits.iter().filter(|h| h.y.is_finite()).count();
            (m, hits, seen)
        })
        .filter(|f| f.2 as f32 * COARSE * COARSE >= LEAST)
        .collect();
    floors.sort_by_key(|f| std::cmp::Reverse(f.2));
    let mut out: Vec<Part> = Vec::new();
    for (m, hits, _) in floors {
        match out.iter().position(|p| fits(&p.hits, &hits)) {
            Some(p) => {
                let p = &mut out[p];
                p.materials.push(m);
                for (to, h) in p.hits.iter_mut().zip(hits).filter(|(to, h)| h.y > to.y) {
                    *to = Hit { below: to.below.max(h.below), ..h };
                }
            }
            None if out.len() < PARTS.len() => out.push(Part { materials: vec![m], hits }),
            None => eprintln!("cook: no part is left for the floor of {}", json.materials[m].name),
        }
    }
    out
}

/// A texel on its way: colour, glow as part of the strongest, and how much of it is floor.
#[derive(Clone, Copy, Default)]
struct Texel {
    color: Vec3,
    glow: f32,
    there: f32,
}

/// Where plants of a field stand. From near a zone's shader shows the soil under them, and from afar their colour.
struct Meadow<'a> {
    field: &'a Field,
    height: Vec<f32>,
    density: &'a [u8],
    /// Square metres of leaf over each of ground, where the map says 255.
    leaves: f32,
}

impl<'a> Meadow<'a> {
    fn all(pack: &'a Pack, src: &[Source]) -> Result<Vec<Self>> {
        let one = |f: &'a Field| {
            let all: f32 = f.meshes.iter().map(|&m| src[m].tris.iter().map(|t| leaf(t, &src[m])).sum::<f32>()).sum();
            let size = (f.size[0] + f.size[1]) / 2.0;
            Ok(Meadow {
                field: f,
                height: pack.floats(f.height, 1, &f.name)?,
                density: pack.bytes(f.density, &f.name)?,
                leaves: all / f.meshes.len().max(1) as f32 * size * size * f.per_m2,
            })
        };
        pack.json.fields.iter().map(one).collect()
    }

    /// How much of the ground shows between its plants.
    fn open(&self, pos: Vec3) -> f32 {
        let f = self.field;
        let on = (Vec2::new(pos.x, pos.z) - Vec2::from(f.origin)) / f.step + 0.5;
        if on.x < 0.0 || on.y < 0.0 || on.x >= f.w as f32 || on.y >= f.h as f32 {
            return 1.0;
        }
        let i = on.y as usize * f.w as usize + on.x as usize;
        // It may be the map of another floor over or under this one.
        if (self.height[i] - pos.y).abs() > 2.0 { 1.0 } else { (-LEAVES_SEEN * self.leaves * f32::from(self.density[i]) / 255.0).exp() }
    }
}

/// The same for small plants that are placed one by one, such as the vegetables of a bed: what they cover of each
/// square of `BED`. Without it a bed was bare soil up to where the picture ends, and green behind.
struct Beds(FxHashMap<[i32; 2], Bed>);

#[derive(Clone, Copy, Default)]
struct Bed {
    /// Square metres of leaf.
    leaves: f32,
    /// Of its plants' feet, the sum and how many.
    height: f32,
    plants: f32,
}

/// Metres. As wide as the rows of a bed are apart, so that what lies between two rows is still the bed.
const BED: f32 = 1.5;
/// A plant that is taller stands over the ground and not on it.
const TALL: f32 = 2.0;

impl Beds {
    fn all(src: &[Source], sets: &[Set]) -> Self {
        let small = sets.iter().filter(|s| s.kind == Kind::Plant && s.mover.is_none());
        Self::of(small.flat_map(|s| {
            let m = &src[s.mesh];
            let area: f32 = m.tris.iter().map(|t| leaf(t, m)).sum();
            let tall = m.max.y - m.min.y;
            s.list.iter().filter_map(move |p| {
                let size = p.to.matrix3.y_axis.length();
                (tall * size <= TALL).then(|| (Vec3::from(p.to.translation), area * size * size))
            })
        }))
    }

    /// From where each plant stands, and its leaves in square metres.
    fn of(plants: impl Iterator<Item = (Vec3, f32)>) -> Self {
        let mut all: FxHashMap<[i32; 2], Bed> = FxHashMap::default();
        for (at, leaves) in plants {
            let bed = all.entry(Self::square(at)).or_default();
            bed.leaves += leaves;
            bed.height += at.y;
            bed.plants += 1.0;
        }
        Beds(all)
    }

    fn square(at: Vec3) -> [i32; 2] {
        [(at.x / BED).floor() as i32, (at.z / BED).floor() as i32]
    }

    /// How much of the ground shows between its plants.
    fn open(&self, pos: Vec3) -> f32 {
        let Some(bed) = self.0.get(&Self::square(pos)) else { return 1.0 };
        // It may be the bed of another floor over or under this one.
        if (bed.height / bed.plants - pos.y).abs() > 2.0 { 1.0 } else { (-LEAVES_SEEN * bed.leaves / (BED * BED)).exp() }
    }
}

fn leaf(t: &[u32; 3], m: &Source) -> f32 {
    let p = t.map(|v| m.pos[v as usize]);
    (p[1] - p[0]).cross(p[2] - p[0]).length() / 2.0
}

/// Nobody looks straight down, and at a slant each leaf hides more of the ground.
const LEAVES_SEEN: f32 = 4.0;

/// The `root_hash` of a zone file, if it has the pack's `floors` under the same numbers: the page goes by those.
pub(crate) fn sum_of(pack: &Pack, floors: &[usize], zone: &[u8]) -> Result<[u8; 32]> {
    let zone = ZoneFile::read(zone).map_err(|e| format!("not a zone file as pages load it: {e}"))?;
    let there = zone.things().map_err(|e| e.to_string())?.materials;
    let ours = &pack.json.materials;
    let is_other = |m: usize| there.get(m).is_none_or(|t| t.name != format::name_hash(&ours[m].name));
    if let Some(&m) = floors.iter().find(|m| is_other(**m)) {
        return Err(format!("its material {m} isn't the pack's {}, so it was cooked from another pack", ours[m].name));
    }
    if let Some(m) = (0..ours.len()).find(|m| is_other(*m)) {
        eprintln!("cook: the floors are the zone's, but {} isn't, so this pack isn't quite the one it was cooked from", ours[m].name);
    }
    Ok(zone.front.head.root_hash)
}

/// What a zone's floors look like, or None if it has none. `zone`: the file that was cooked from it, as pages load it.
pub fn floor(pack: &[u8], zone: &[u8], underfoot: &[&str]) -> Result<Option<Vec<u8>>> {
    // For a trial 1 is enough, and takes seconds.
    let fine = std::env::var("FLOOR_LOOKS").ok().and_then(|n| n.parse().ok()).unwrap_or(FINE);
    let pack = &Pack::read(pack)?;
    let pictures = Pictures::new(pack)?;
    let looks = Looks::new(pack, &pictures)?;
    let (src, sets) = (sources(pack)?, sets(pack)?);
    let parts = parts(pack, &src, &sets, underfoot);
    if parts.is_empty() {
        return Ok(None);
    }
    let floors: Vec<usize> = parts.iter().flat_map(|p| p.materials.iter().copied()).collect();
    let of = sum_of(pack, &floors, zone)?;
    let dark = shade(pack, &src, &sets);
    let (meadows, beds) = (Meadow::all(pack, &src)?, Beds::all(&src, &sets));
    let mut picture = vec![Texel::default(); SIZE[0] * SIZE[1]];
    let mut rows = Vec::new();
    for (part, (corner, side)) in parts.iter().zip(PARTS) {
        let cut = cut_at(&part.hits);
        let is_top = |h: &Hit| h.y >= cut && h.below < cut;
        let (mut low, mut high) = (Vec2::INFINITY, Vec2::NEG_INFINITY);
        for (i, _) in part.hits.iter().enumerate().filter(|(_, h)| is_top(h)) {
            let at = Vec2::new((i % ACROSS) as f32, (i / ACROSS) as f32) * COARSE - COARSE * ACROSS as f32 / 2.0;
            (low, high) = (low.min(at), high.max(at + COARSE));
        }
        let inner = side - 2 * RIM;
        let texel = (high - low) / inner as f32;
        let plan = Plan { from: low, step: texel / fine as f32, size: [inner * fine; 2] };
        let hits = look_down(plan, &src, &sets, &part.materials);
        let good = hits.iter().filter(|h| is_top(h)).count();
        println!(
            "part of {side}: {:?}, {:.0} x {:.0} m, {:.2} x {:.2} m a texel, from {cut:.1} m up, {:.0}% of it floor",
            part.materials.iter().map(|&m| &pack.json.materials[m].name[..]).collect::<Vec<_>>(),
            high.x - low.x, high.y - low.y, texel.x, texel.y, good as f32 * 100.0 / hits.len() as f32,
        );
        // A look counts for its own share of the texel and no more: a shader makes no line thinner than that.
        let spot = |i: usize| -> Option<(u32, Spot)> {
            let h = Some(&hits[i]).filter(|h| is_top(h))?;
            let at = plan.at(i % plan.size[0], i / plan.size[0]);
            let set = &sets[h.set as usize];
            spot_on(&src[set.mesh], set, h.place as usize, h.tri as usize, at, plan.step.max_element())
        };
        // Light is worked out once for each texel, at its first floor: it takes far longer than all of the texel's looks.
        let texel_of = |i: usize| i / plan.size[0] / fine * inner + i % plan.size[0] / fine;
        let light_of = |t: usize| -> Option<[f32; 2]> {
            let first = t / inner * fine * plan.size[0] + t % inner * fine;
            let mut own = (0..fine * fine).map(|k| first + k / fine * plan.size[0] + k % fine);
            let (material, spot) = own.find_map(&spot)?;
            let sun = pack.json.spaces[spot.space].sun.as_ref().map(|s| Vec3::from(s.dir));
            looks.reads_light(material as usize).then(|| dark.at(spot.space, &[spot.pos], spot.normal, sun))
        };
        let lights: Vec<Option<[f32; 2]>> = (0..inner * inner).into_par_iter().map(light_of).collect();
        let spot = |i: usize| {
            let (material, spot) = spot(i)?;
            Some((material, Spot { light: lights[texel_of(i)].unwrap_or(spot.light), ..spot }))
        };
        // Finished light over the brightest there is: `whole`.
        let unlit = |m: u32| looks.is_unlit(m as usize);
        let bright = |l: &Look| Vec3::from(l.color) * l.glow;
        let list: Vec<(u32, Spot)> = (0..hits.len() / TRIED).into_par_iter().filter_map(|i| spot(i * TRIED)).collect();
        let seen = looks.from_near(&list)?;
        let mut over: Vec<f32> = seen.iter().zip(&list).filter(|(_, s)| unlit(s.0)).map(|(l, _)| bright(l).max_element()).collect();
        let light = whole(&mut over);
        if let Some(most) = over.last() {
            println!("finished light: 1 stands for {light:.3}, the brightest look has {most:.3}");
        }
        let mut glows: Vec<f32> = seen.iter().zip(&list).filter(|(l, s)| !unlit(s.0) && l.glow > 0.0).map(|(l, _)| l.glow).collect();
        glows.sort_unstable_by(f32::total_cmp);
        let glow = glows.get(glows.len() * 199 / 200).copied().unwrap_or(0.0);
        for first in (0..hits.len()).step_by(AT_ONCE) {
            let some = first..hits.len().min(first + AT_ONCE);
            let (at, list): (Vec<usize>, Vec<(u32, Spot)>) = some.into_par_iter().filter_map(|i| Some((i, spot(i)?))).unzip();
            let near = looks.from_near(&list)?;
            let afar = if meadows.is_empty() && beds.0.is_empty() { near.clone() } else { looks.from_afar(&list)? };
            for (((i, (m, spot)), l), far) in at.iter().zip(&list).zip(&near).zip(&afar) {
                let (x, z) = (i % plan.size[0] / fine, i / plan.size[0] / fine);
                let to = &mut picture[(corner[1] + RIM + z) * SIZE[0] + corner[0] + RIM + x];
                let share = 1.0 / (fine * fine) as f32;
                let open: f32 = meadows.iter().map(|f| f.open(spot.pos)).product::<f32>() * beds.open(spot.pos);
                let color = |l: &Look| if unlit(*m) { bright(l) / light } else { Vec3::from(l.color) };
                let color = color(far).lerp(color(l), open);
                to.color += color.clamp(Vec3::ZERO, Vec3::ONE) * share;
                to.glow += if unlit(*m) || glow == 0.0 { 0.0 } else { (l.glow / glow).min(1.0) * share };
                to.there += share;
            }
        }
        let size = Vec2::new(SIZE[0] as f32, SIZE[1] as f32);
        let scale = 1.0 / texel / size;
        let from = Vec2::new((corner[0] + RIM) as f32, (corner[1] + RIM) as f32) / size - low * scale;
        // Half the rim, so that no mip that is looked at has another part in it.
        let own = [corner.map(|c| c + RIM / 2), corner.map(|c| c + side - RIM / 2)];
        let [[a, b], [c, d]] = own.map(|c| [c[0] as f32 / size.x, c[1] as f32 / size.y]);
        rows.extend(part.materials.iter().map(|&m| Row {
            material: m as u32,
            low: cut.max(-1e6),
            glow,
            light,
            scale: scale.to_array(),
            from: from.to_array(),
            part: [a, b, c, d],
        }));
    }
    let all: Vec<u8> = mips(picture).into_iter().flat_map(|(size, texels)| blocks(size, &texels)).collect();
    Ok(Some(format::coder::floor::write(&of, &rows, &all)))
}

/// The picture that was made for `before`, for a file that came out of it by `cook borrow` and `cook holds`: what they add is no
/// floor. All that the old file draws must be in the new one, under the same numbers and with the same materials.
pub fn still(floor: &[u8], before: &[u8], after: &[u8]) -> Result<Vec<u8>> {
    let read = format::coder::floor::read(floor).ok_or("not a floor")?;
    let (a, b) = (crate::renew::aligned(before), crate::renew::aligned(after));
    let a = ZoneFile::read(&bytemuck::cast_slice(&a)[..before.len()]).map_err(|e| e.to_string())?;
    let b = ZoneFile::read(&bytemuck::cast_slice(&b)[..after.len()]).map_err(|e| e.to_string())?;
    if read.of != a.front.head.root_hash {
        return Err("the floor was made for another file".into());
    }
    let (old, new) = (a.parts().map_err(|e| e.to_string())?, b.parts().map_err(|e| e.to_string())?);
    let mut pairs = old.groups.iter().zip(&new.groups);
    let same = pairs.all(|(p, q)| (p.record, &p.parents, &p.base, &p.near) == (q.record, &q.parents, &q.base, &q.near));
    let (was, now) = (a.things().map_err(|e| e.to_string())?, b.things().map_err(|e| e.to_string())?);
    if !same || new.groups.len() < old.groups.len() || old.tiles != new.tiles || was.materials != now.materials {
        return Err("what the old file draws isn't all in the new one, so its floor has to be made anew".into());
    }
    Ok(format::coder::floor::write(&b.front.head.root_hash, &read.rows, read.blocks))
}

/// The finished light that a texel's 1 stands for: the brightest there is. A few lamps and sparks don't count, for the more it
/// is, the coarser are the steps of all the rest: so it's at most twice what all but one look in 200 stay under. Just that much,
/// and a path in the sun lost its red: it's brighter than its meadow and small. Sorts them.
fn whole(over: &mut [f32]) -> f32 {
    over.sort_unstable_by(f32::total_cmp);
    let most = over.get(over.len() * 199 / 200).map_or(1.0, |usual| over[over.len() - 1].min(2.0 * usual));
    most.max(1e-3)
}

/// All mips as bytes. Texels without floor take the colours round them, for the edge must not get dark.
fn mips(first: Vec<Texel>) -> Vec<([usize; 2], Vec<[u8; 4]>)> {
    // Sums, so that each texel counts for as much of it as is floor.
    let mut levels = vec![(SIZE, first)];
    while let Some(([w, h], list)) = levels.last()
        && w.max(h) > &1
    {
        let half = [w.div_ceil(2), h.div_ceil(2)];
        let mut next = vec![Texel::default(); half[0] * half[1]];
        for (i, t) in list.iter().enumerate() {
            let to = &mut next[i / w / 2 * half[0] + i % w / 2];
            to.color += t.color / 4.0;
            to.glow += t.glow / 4.0;
            to.there += t.there / 4.0;
        }
        levels.push((half, next));
    }
    let mut colors: Vec<Vec3> = Vec::new();
    let mut out = Vec::new();
    let mut above = [1, 1];
    for (size, list) in levels.iter().rev() {
        colors = list
            .iter()
            .enumerate()
            .map(|(i, t)| {
                let [x, z] = [i % size[0] / 2, i / size[0] / 2];
                let round = colors.get(z.min(above[1] - 1) * above[0] + x.min(above[0] - 1)).copied().unwrap_or_default();
                if t.there > 0.0 { t.color / t.there } else { round }
            })
            .collect();
        above = *size;
        let bytes = list.iter().zip(&colors).map(|(t, c)| {
            // A root, so that a weak glow keeps its steps.
            let alpha = if t.there > 0.0 { t.there.min(1.0) * PLAIN + (1.0 - PLAIN) * t.glow.min(1.0).sqrt() } else { 0.0 };
            let [r, g, b] = c.to_array().map(|v| (to_srgb(v) * 255.0).round() as u8);
            [r, g, b, (alpha * 255.0).round() as u8]
        });
        out.push((*size, bytes.collect()));
    }
    out.reverse();
    out.truncate(MIPS);
    out
}

fn blocks([w, h]: [usize; 2], texels: &[[u8; 4]]) -> Vec<u8> {
    let one = |b: usize| {
        let (x, z) = (b % (w / 4) * 4, b / (w / 4) * 4);
        crate::astc::encode(&std::array::from_fn(|i| texels[(z + i / 4) * w + x + i % 4]))
    };
    (0..w * h / 16).into_par_iter().flat_map_iter(one).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A land of 1000 columns at 0 m, and a floor on `seen` of them, of which `over` are 78 m higher and the others lie on it.
    fn fit(seen: usize, over: usize) -> bool {
        let at = |y: f32| Hit { y, ..NOTHING };
        let floor: Vec<Hit> = (0..1000).map(|i| if i < over { at(78.0) } else if i < seen { at(LAYER / 2.0) } else { NOTHING }).collect();
        fits(&vec![at(0.0); 1000], &floor)
    }

    /// What a picture gives back of a light, with 1 standing for `whole`.
    fn kept(light: f32, whole: f32) -> f32 {
        let v = (to_srgb((light / whole).min(1.0)) * 255.0).round() / 255.0;
        whole * if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) }
    }

    #[test]
    fn a_path_in_the_sun_keeps_its_light_and_a_lamp_costs_the_rest_little() {
        // A meadow, and a path on 4 looks in 1000. Then a spark beside them.
        let meadow = || (0..996).map(|i| 0.02 + i as f32 / 996.0);
        let mut land: Vec<f32> = meadow().chain([1.2, 1.4, 1.6, 1.8]).collect();
        let sunny = whole(&mut land);
        for light in [1.2, 1.4, 1.6, 1.8] {
            assert!((kept(light, sunny) - light).abs() < 0.01, "{light} came back as {}", kept(light, sunny));
        }
        let usual = land[995];
        land.push(50.0);
        let lamp = whole(&mut land);
        assert!(lamp > 1.8 && lamp <= 2.0 * usual + 0.01, "a spark of 50 made it {lamp}");
        // Dark ground is off by no more than one step of the picture that `usual` would give.
        for light in (1..200).map(|i| i as f32 / 200.0 * usual) {
            let step = (to_srgb(kept(light, lamp) / usual) - to_srgb(light / usual)).abs() * 255.0;
            assert!(step <= 1.0, "{light} is off by {step} steps");
        }
        // Without anything brighter it's as it was, and a zone without finished light has 1.
        assert_eq!(whole(&mut [0.5; 400]), 0.5);
        assert_eq!(whole(&mut []), 1.0);
    }

    #[test]
    fn a_floor_shares_a_picture_if_little_of_it_hangs_over_the_others() {
        assert!(fit(500, 0));
        assert!(fit(500, 12), "a corral on a cliff, 0.024 of it");
        assert!(!fit(500, 20));
        assert!(!fit(20, 20), "a floor that is all over another");
    }

    #[test]
    fn a_bed_covers_its_soil_and_nothing_beside_it() {
        // Two rows of cabbages, half a square metre of leaf each, on a terrace 10 m up.
        let rows = (0..20).flat_map(|i| [0.4, 1.35].map(|z| (Vec3::new(i as f32 * 0.58, 10.0, z), 0.5)));
        let beds = Beds::of(rows);
        assert!(beds.open(Vec3::new(5.0, 10.1, 0.9)) < 0.05, "between two rows");
        assert_eq!(beds.open(Vec3::new(5.0, 10.0, 3.2)), 1.0, "beside the bed");
        assert_eq!(beds.open(Vec3::new(5.0, 6.0, 0.9)), 1.0, "the floor under the terrace");
        let lone = Beds::of([(Vec3::new(0.7, 0.0, 0.7), 0.02)].into_iter());
        assert!(lone.open(Vec3::new(0.7, 0.0, 0.7)) > 0.95, "one flower hides nothing");
    }
}
