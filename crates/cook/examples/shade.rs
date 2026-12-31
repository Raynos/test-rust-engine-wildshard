//! How much light the copies of a zone lose where no sun comes: the `<zone>.shade` that `tables` reads.
//!
//!   cargo run --release -p cook --example shade -- out/driftwood.ringed.wspack driftwood.wshard driftwood.shade
//!
//! A shader that hands back finished light is painted once for its copies, in full sun, so from afar those in shade would glow.
//! Each look is asked here twice at points of its own meshes, with the sun and without. What is left without it goes into the
//! file, a line for each model and then for each field: red, green and blue, and in the highest byte the part of that loss which
//! a face turned away from the sun has too. Made anew after every cook, since models get other numbers each time. It doesn't go online.
use cook::look::{Looks, Spot};
use cook::scene::{self, Placement, Set};
use cook::texture::Pictures;
use cook::wspack::{Far, Kind, Pack};
use format::field::Fields;
use format::types::{cluster_flags, page_kind};
use format::{BAKED, PAGE_SIZE, Page, Shard};
use glam::{Affine3A, Mat3, Vec3, Vec4};
use std::collections::{BTreeMap, BTreeSet};

/// So many points of each mesh, spread evenly over its area.
const POINTS: f32 = 60.0;
/// A copy counts as standing in shade below this much sun, of 255.
const SHADE: u8 = 200;

/// What is lost without sun, by channel, on a face that looks at it, and the part of that on a face turned away.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Loss {
    full: [f64; 3],
    away: f64,
}

impl Loss {
    /// As `tables` reads it. A look that loses nothing is 0, whatever its faces do.
    fn packed(&self) -> u32 {
        let byte = |v: f64| (v.clamp(0.0, 1.0) * 255.0).round() as u32;
        let [r, g, b] = self.full.map(byte);
        let rgb = r | g << 8 | b << 16;
        if rgb == 0 { 0 } else { rgb | byte(self.away) << 24 }
    }
}

/// One point: its colour with the sun and without, how directly it faces the sun (the root of the cosine), and its area.
struct Seen {
    sunny: [f64; 3],
    dark: [f64; 3],
    facing: f64,
    area: f64,
}

/// Least squares for `dark = sunny (1 - p - q facing)`, channel by channel.
fn loss(seen: &[&Seen]) -> Loss {
    let (mut full, mut away) = ([0.0; 3], 0.0);
    for c in 0..3 {
        let (mut a, mut b, mut d, mut x, mut y) = (1e-12, 0.0, 0.0, 0.0, 0.0);
        for s in seen {
            let (sunny, lost, g) = (s.sunny[c], s.sunny[c] - s.dark[c], s.facing);
            let w = s.area * sunny;
            a += w * sunny;
            b += w * sunny * g;
            d += w * sunny * g * g;
            x += w * lost;
            y += w * g * lost;
        }
        let det = a * d - b * b;
        // Faces that all look one way can't tell the two apart.
        let (p, q) = if det < 1e-4 * a * a { (x / a, 0.0) } else { ((x * d - y * b) / det, (y * a - x * b) / det) };
        full[c] = (p + q).clamp(0.0, 1.0);
        away += p.clamp(0.0, 1.0);
    }
    let sum: f64 = full.iter().sum();
    Loss { full, away: if sum > 1e-3 { (away / sum).min(1.0) } else { 0.0 } }
}

/// To 2 cm: a model of the finished file is found by where a copy of it stands.
fn spot(p: [f32; 3]) -> [i32; 3] {
    p.map(|v| (v * 50.0).round() as i32)
}

/// Some copies that stand at a place and wear a look, and what they lose.
struct Placed {
    material: u32,
    /// The first copy. Where another set of the same look starts there too, one more that stands elsewhere.
    at: Vec<[i32; 3]>,
    loss: Loss,
}

/// What the pack's looks lose: for each set of copies, and for each material as a whole.
fn painted(pack: &Pack) -> Result<(Vec<Placed>, BTreeMap<u32, Loss>), String> {
    let meshes = scene::sources(pack)?;
    let mut sets = scene::sets(pack)?;
    let pictures = Pictures::new(pack)?;
    let looks = Looks::new(pack, &pictures)?;
    // What grows in a field is worn by its plants and by nothing else, so two of them stand in for it.
    let mut fields = BTreeSet::new();
    for f in pack.json.fields.iter().filter(|f| looks.is_unlit(f.material)) {
        fields.insert(f.material);
        let one = |x: f32| Placement { to: Affine3A::from_translation(Vec3::new(x, 0.0, 0.0)), tint: Vec4::ONE };
        sets.extend(f.meshes.iter().map(|&mesh| Set {
            mesh,
            material: f.material,
            space: f.space,
            kind: Kind::Plant,
            far: Far::Auto,
            leave: None,
            loads: None,
            starts: None,
            diameter: 0.0,
            mover: None,
            shade: false,
            casts: true,
            soft: false,
            full_sun: false,
            hidden: false,
            low: false,
            small: false,
            hangs: false,
            cards: false,
            rounder: 1.0,
            own_light: false,
            firm: false,
            list: vec![one(0.0), one(1.0)],
        }));
    }
    sets.retain(|s| looks.is_unlit(s.material) && (s.list.len() > 1 || s.mover.is_some()));

    let (mut asked, mut of) = (Vec::new(), Vec::new());
    for s in &sets {
        let m = &meshes[s.mesh];
        let corners = |t: &[u32; 3]| t.map(|v| m.pos[v as usize]);
        let areas: Vec<f32> = m.tris.iter().map(corners).map(|p| (p[1] - p[0]).cross(p[2] - p[0]).length() / 2.0).collect();
        let whole: f32 = areas.iter().sum();
        if whole <= 0.0 {
            continue;
        }
        let copies: f32 = s.list.iter().map(|p| p.to.matrix3.determinant().abs().powf(2.0 / 3.0)).sum();
        let sun = pack.json.spaces[s.space].sun.as_ref().map(|s| Vec3::from(s.dir).normalize());
        let copy = &s.list[s.list.len() / 2];
        let turn = Mat3::from(copy.to.matrix3).inverse().transpose();
        let (mut done, mut next) = (0.0, whole / POINTS / 2.0);
        for (t, area) in m.tris.iter().zip(&areas) {
            done += area;
            while next < done {
                next += whole / POINTS;
                let (at, v) = (corners(t), t[0] as usize);
                let flat = (at[1] - at[0]).cross(at[2] - at[0]).normalize_or(Vec3::Y);
                let uvs = t.map(|v| m.uv.get(v as usize).copied().unwrap_or_default());
                let normal = (turn * m.nrm.get(v).copied().unwrap_or(flat)).normalize_or(Vec3::Y);
                asked.push((
                    s.material as u32,
                    Spot {
                        pos: copy.to.transform_point3(at[0]),
                        normal,
                        uv: uvs[0],
                        uv_size: ((uvs[0] + uvs[1] + uvs[2]) / 3.0).distance(uvs[0]),
                        color: m.col.get(v).copied().unwrap_or(Vec4::ONE) * copy.tint,
                        extra: m.extra.get(v).copied().unwrap_or_default(),
                        light: [1.0, 1.0],
                        space: s.space,
                        size: at[0].distance((at[0] + at[1] + at[2]) / 3.0),
                        origin: copy.to.translation.into(),
                    },
                ));
                let facing = sun.map_or(1.0, |sun| normal.dot(sun).max(0.0).sqrt());
                of.push(((s.material, s.mesh, s.space), f64::from(facing), f64::from(whole * copies / POINTS)));
            }
        }
    }
    let ask = |sun: f32| looks.many(&asked.iter().map(|(m, s)| (*m, Spot { light: [sun, 1.0], ..*s })).collect::<Vec<_>>());
    let (sunny, dark) = (ask(1.0)?, ask(0.0)?);
    let mut seen: BTreeMap<(usize, usize, usize), Vec<Seen>> = BTreeMap::new();
    for ((key, facing, area), (sunny, dark)) in of.into_iter().zip(sunny.iter().zip(&dark)) {
        let light = |s: &cook::look::Look| [0, 1, 2].map(|c| f64::from(s.color[c] * s.glow));
        seen.entry(key).or_default().push(Seen { sunny: light(sunny), dark: light(dark), facing, area });
    }

    let mut all: BTreeMap<u32, Vec<&Seen>> = BTreeMap::new();
    for (key, points) in &seen {
        all.entry(key.0 as u32).or_default().extend(points);
    }
    let all = all.into_iter().map(|(m, points)| (m, loss(&points))).collect();
    sets.retain(|s| !fields.contains(&s.material));
    let place = |p: &Placement| spot(p.to.translation.into());
    let mut starts: BTreeMap<_, usize> = BTreeMap::new();
    for s in &sets {
        *starts.entry((s.material, place(&s.list[0]))).or_default() += 1;
    }
    let mut placed = Vec::new();
    for s in &sets {
        let Some(points) = seen.get(&(s.material, s.mesh, s.space)) else { continue };
        let first = place(&s.list[0]);
        let mut at = vec![first];
        if starts[&(s.material, first)] > 1 {
            at.extend(s.list.iter().map(place).find(|p| *p != first));
        }
        placed.push(Placed { material: s.material as u32, at, loss: loss(&points.iter().collect::<Vec<_>>()) });
    }
    Ok((placed, all))
}

/// The bytes at a place that the records can be read from.
fn aligned(from: &[u8]) -> Vec<u128> {
    let mut room = vec![0u128; from.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..from.len()].copy_from_slice(from);
    room
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [pack, zone, to] = args.as_slice() else { return Err("shade <zone.wspack> <zone.wshard> <zone.shade>".into()) };
    let pack = Pack::read(&std::fs::read(pack)?)?;
    let file = std::fs::read(zone)?;
    // A packed file has the same models in the same order as its plain form. The first line names the bytes it was made for.
    let plain = cook::back::back(&file).unwrap_or_else(|_| file.clone());
    let room = aligned(&plain);
    let shard = Shard::parse(&bytemuck::cast_slice(&room)[..plain.len()]).map_err(|e| e.to_string())?;
    // Ratios go by a material's number, so the file has to be of this very pack.
    for (i, m) in pack.json.materials.iter().enumerate() {
        if shard.materials.get(i).map(|s| s.name) != Some(format::name_hash(&m.name)) {
            return Err(format!("{zone} isn't of this pack: its material {i} isn't {}", m.name).into());
        }
    }
    let (placed, all) = painted(&pack)?;

    let raw = shard.decode_all_pages().map_err(|e| e.to_string())?;
    let room = aligned(&raw);
    let pages = bytemuck::cast_slice::<u128, u8>(&room)[..raw.len()].as_chunks::<PAGE_SIZE>().0;
    let groups: Vec<_> = shard.tables.groups.iter().collect();
    let count = shard.tables.models.len();
    let (mut stands, mut wears) = (BTreeMap::<[i32; 3], BTreeSet<usize>>::new(), vec![BTreeSet::new(); count]);
    let (mut unlit, mut shaded) = (vec![false; count], vec![0u32; count]);
    for (page, entry) in pages.iter().zip(shard.tables.pages.iter()) {
        if entry.kind == page_kind::INSTANCES {
            let (runs, rows) = Page::parse_instances(page).map_err(|e| e.to_string())?;
            for run in runs {
                let model = run.model as usize;
                for copy in &rows[run.first as usize..][..run.count as usize] {
                    stands.entry(spot(copy.pos)).or_default().insert(model);
                    shaded[model] += u32::from(copy.light[0] < SHADE);
                }
            }
        } else if entry.kind == page_kind::GEOMETRY {
            for c in Page::parse(page).map_err(|e| e.to_string())?.clusters {
                let model = groups[c.group as usize].model as usize;
                if model == 0 || model >= count || c.flags as u32 & cluster_flags::UNLIT as u32 == 0 {
                    continue;
                }
                unlit[model] = true;
                if c.material as u32 != BAKED as u32 {
                    wears[model].insert(c.material as u32);
                }
            }
        }
    }

    // The models that stand where a set of copies does and wear its look. In all its places, if it has two.
    let mut found: Vec<(BTreeSet<usize>, Loss)> = Vec::new();
    for p in &placed {
        let near = |at: &[i32; 3]| -> BTreeSet<usize> {
            let around = (0..27).map(|k| [at[0] + k % 3 - 1, at[1] + k / 3 % 3 - 1, at[2] + k / 9 - 1]);
            around.filter_map(|a| stands.get(&a)).flatten().copied().filter(|m| wears[*m].contains(&p.material)).collect()
        };
        let mut models = near(&p.at[0]);
        for at in &p.at[1..] {
            let both = &models & &near(at);
            if !both.is_empty() {
                models = both;
            }
        }
        found.push((models, p.loss));
    }
    let nowhere = found.iter().filter(|f| f.0.is_empty()).count();
    // Who is sure of its model has the last word.
    found.sort_by_key(|f| std::cmp::Reverse(f.0.len()));
    let own: BTreeMap<usize, Loss> = found.iter().flat_map(|(models, loss)| models.iter().map(move |m| (*m, *loss))).collect();

    let (mut lines, mut darker, mut stay, mut unsaid) = (Vec::new(), 0, 0, 0);
    for m in 0..count {
        let known = wears[m].first().and_then(|k| all.get(k));
        let loss = own.get(&m).or(known).filter(|_| unlit[m] && wears[m].len() == 1);
        let dark = loss.map_or(0, Loss::packed);
        if unlit[m] {
            *(if dark == 0 { &mut stay } else { &mut darker }) += shaded[m];
            unsaid += if loss.is_none() { shaded[m] } else { 0 };
        }
        lines.push(dark);
    }
    let (materials, spaces) = (shard.materials.len() as u32, shard.spaces.len() as u32);
    let fields = Fields::parse(shard.fields, materials, spaces).map_err(|e| e.to_string())?;
    lines.extend(fields.rows.iter().map(|f| all.get(&f.material).map_or(0, Loss::packed)));

    let of: String = format::hash16(&file).iter().map(|b| format!("{b:02x}")).collect();
    std::fs::write(to, [of + "\n"].into_iter().chain(lines.iter().map(|d| format!("{d:x}\n"))).collect::<String>())?;
    println!(
        "{to}: {count} models, {} with finished light, {} found by their place, {nowhere} of {} sets of copies found none; \
         of the copies in shade {darker} get darker, {stay} stay, {unsaid} of those since nobody knows their look",
        unlit.iter().filter(|u| **u).count(),
        own.len(),
        placed.len()
    );
    Ok(())
}
