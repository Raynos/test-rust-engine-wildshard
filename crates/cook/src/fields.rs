//! Fields of plants: grass, flowers and ferns that a zone gives as maps, not one by one.
//! The rule for where each plant stands is `format::field`.

use crate::blades;
use crate::cards;
use crate::cluster::clusterize_leaves;
use crate::dag::{Builder, Dag, GroupOut, Options};
use crate::heads;
use crate::hull;
use crate::light::Shade;
use crate::look::Looks;
use crate::mesh::{Cluster, Grid, Mesh, sphere_around};
use crate::outline;
use crate::pages::pack as pack_pages;
use crate::scene::{Baker, Placement, Set, Source};
use crate::wspack::{Far, Field, Kind, Pack, Result};
use format::field::{FieldRow, MAX_FIELDS, MAX_PAGES, MAX_SIDE, Sample, ShapeRow, TALL, WHOLE, write};
use format::types::PageHeader;
use format::types::cluster_flags;
use format::{NEVER, NONE, PAGE_SIZE, Page};
use glam::{Affine3A, DVec3, Vec3, Vec4};
use rayon::prelude::*;

/// Steps of detail: whole, about a third of the triangles, and a few that stand for all.
const STEPS: usize = 3;
const LAST_TRIANGLES: usize = 4;
/// Of a tuft of loose blades so many broad ones are left at the last step.
const BROAD: usize = 3;
/// The last step comes at least so many times as far away as the one before.
const SOONEST: f32 = 1.25;
/// Of its outline a body keeps at least this at every step, from the sides and from above.
const KEEPS: f64 = 0.5;
/// Surfaces of cards: seen from both sides, with a picture that has holes.
const CARD: u32 = cluster_flags::DOUBLE_SIDED | cluster_flags::MASK | cluster_flags::HAS_UV;
/// Metres away for each metre of error at which a plant changes to a coarser step, in a window 800 pixels high.
const CHANGES: f32 = 115.0;
/// How far above the ground light is measured. The ground's own triangles cut its bumps.
const LIFT: f32 = 0.15;

/// The `FELD` chunk of a pack, empty if it has no fields, and what its author should know.
pub fn fields(
    pack: &Pack,
    sources: &[Source],
    looks: &Looks,
    shade: &Shade,
    options: &Options,
) -> Result<(Vec<u8>, Vec<String>)> {
    let list = &pack.json.fields;
    if list.is_empty() {
        return Ok((vec![], vec![]));
    }
    if list.len() > MAX_FIELDS {
        return Err(format!("{} fields; at most {MAX_FIELDS} allowed", list.len()));
    }
    let none = crate::stand_ins::StandIns::default();
    let mut baker = Baker::new(pack, sources, looks, shade, &none);
    let mut meshes = Vec::new();
    for f in list {
        for &mesh in &f.meshes {
            let m = &sources[mesh];
            let grid = Grid::fit(m.min, m.max);
            let set = Set {
                mesh,
                material: f.material,
                space: f.space,
                kind: Kind::Plant,
                far: Far::Auto,
                leave: None,
                diameter: 0.,
                mover: None,
                shade: false,
                casts: f.casts.unwrap_or(true),
                full_sun: false,
                hidden: false,
                small: false,
                hangs: false,
                cards: false,
                list: vec![],
            };
            let one = [Placement { to: Affine3A::IDENTITY, tint: Vec4::ONE }];
            meshes.push((grid, baker.shape(&[(&set, &one[..])], grid, false)?));
        }
    }
    let Baker { mut surfaces, mut near, .. } = baker;
    // Which of them are flowers: the stalk, and each head with its one colour from far away.
    let mut flowers = Vec::new();
    for (grid, (mesh, leaves)) in &meshes {
        let parts = if leaves.is_empty() { heads::parts(*grid, mesh) } else { None };
        flowers.push(parts.map(|(stalk, list)| {
            let paint = |head: Vec<_>| (heads::Paint::of(*grid, &head, &mut near), head);
            (stalk, list.into_iter().map(paint).collect::<Vec<_>>())
        }));
    }
    surfaces.more.resize(near.len(), [0; 3]);
    surfaces.bright.resize(near.len(), false);

    // Each shape at each step is a model of one group. The page writer thinks the first is
    // the zone.
    let mut dags: Vec<Dag> = Vec::new();
    let mut errors: Vec<f32> = Vec::new();
    let names = list.iter().flat_map(|f| f.meshes.iter().map(move |&m| (f, m)));
    // By plant how little it keeps at a step, and from how many metres on.
    let mut bare: Vec<(f64, f32, String)> = Vec::new();
    for (((grid, (mesh, leaves)), flower), (field, number)) in meshes.iter().zip(&flowers).zip(names) {
        let build = |mesh: &Mesh, source_error: f32| {
            let options = Options { source_error, ..options.clone() };
            let b = Builder { grid: *grid, surfaces: &surfaces, options: &options, scale: 1.0, squares: [None; 2], rim: Default::default(), ground: None, few: false, hidden: false, plant: true, small: false, hangs: false, cards: false, lamps: None };
            let mut c = b.finest(mesh);
            c.extend(clusterize_leaves(leaves.clone()));
            c
        };
        let first = build(mesh, 0.0);
        if let Some((stalk, heads)) = flower {
            // Ever coarser stalks that still hold them up, and from which error on.
            let mut stalks = vec![(build(stalk, 0.0), 0.0)];
            let mut error = 0.002;
            while error < 0.2 {
                let next = build(stalk, error);
                let had = stalks.last().map_or(0, |s| count(&s.0));
                if (1..had).contains(&count(&next)) && heads::is_stalk(*grid, stalk, &next) {
                    stalks.push((next, error));
                }
                error *= 1.5;
            }
            dags.push(one_group(*grid, first));
            errors.push(0.0);
            let mut lost = 0.0f32;
            for most in heads::steps(heads.len()) {
                let made: Vec<_> = heads.iter().map(|(p, h)| heads::simple(*grid, h, most, *p)).collect();
                for ((_, f), m) in heads.iter().zip(&made) {
                    lost = lost.max(heads::error(*grid, f, m));
                }
                // The whole step never waits for a stalk.
                let thin = stalks.iter().rev().find(|s| s.1 <= lost).map_or(&stalks[0].0, |s| &s.0);
                // Where a head is one triangle, a stalk is far thinner than a pixel, and it would cost as much as the heads.
                let thin = if most == 1 { &[][..] } else { &thin[..] };
                dags.push(one_group(*grid, heads::joined(thin, made.into_iter().flatten(), lost)));
                errors.push(lost);
            }
            continue;
        }
        let most = count(&first);
        let whole = outline::triangles(&first, *grid);
        let both = first.iter().any(|c| surfaces.list[c.surface as usize].flags & cluster_flags::DOUBLE_SIDED != 0);
        let share = |now: &[Cluster]| outline::share(&whole, &outline::triangles(now, *grid), both);
        // What is folded up covers nothing, and the field has a hole there. Loose blades take each other's place.
        let body = !both && outline::is_body(&first, *grid);
        let keeps = |now: &[Cluster]| {
            let s = share(now);
            !body || (s.sides >= KEEPS && s.above >= KEEPS)
        };
        let mut less = first.clone();
        let (mut error, mut lost) = (0.002, 0.0);
        // Up to a fifth of a metre: more than that and a plant is only a smear.
        while count(&less) * 3 > most && error < 0.2 {
            let next = build(mesh, error);
            if (1..count(&less)).contains(&count(&next)) && keeps(&next) {
                (less, lost) = (next, error);
            }
            error *= 1.5;
        }
        let few = Builder { grid: *grid, surfaces: &surfaces, options, scale: 1.0, squares: [None; 2], rim: Default::default(), ground: None, few: false, hidden: false, plant: true, small: false, hangs: false, cards: false, lamps: None };
        let mut last = one_group(*grid, less.clone());
        few.trim(&mut last, LAST_TRIANGLES, f32::INFINITY);
        let last = last.groups.pop().map(|g| g.clusters).unwrap_or_default();
        let most = last.iter().map(|c| c.own_error).fold(lost, f32::max);
        let (last, most) = if keeps(&last) {
            (last, most)
        } else {
            // It takes `trim`'s error, though it is made another way: its real distance from the plant may be larger.
            let painted = |s: u32| (surfaces.list[s as usize].flags & cluster_flags::HAS_UV != 0).then(|| surfaces.baked[s as usize]);
            let skin = hull::around(mesh, *grid, KEEPS, painted).map(|m| build(&m, 0.0)).filter(|c| count(c) < count(&less));
            skin.map_or((less.clone(), lost), |s| (s, most))
        };
        // Cards keep their picture and their own shader, and change where they always did. If no fewer do, the step before
        // stays, never the painted one: that would be a black shard.
        let masked = first.iter().all(|c| surfaces.list[c.surface as usize].flags & CARD == CARD);
        let few_cards = if masked && leaves.is_empty() { cards::fewer(mesh, *grid, KEEPS) } else { None };
        let (last, most) = match few_cards.map(|m| build(&m, 0.0)) {
            Some(c) if count(&c) < count(&less) => (c, most),
            Some(_) => (less.clone(), lost),
            None => (last, most),
        };
        // Of loose blades folded together almost nothing is left. A few broad ones cover more, in their own look, and they are
        // as true as the step before, so they may come as soon as that one's error is seen.
        let (last, most) = if both && !body && leaves.is_empty() && share(&last).sides < KEEPS {
            let few = blades::broad(mesh, *grid, BROAD).map(|(m, bend)| (build(&m, 0.0), bend.max(lost * SOONEST)));
            few.filter(|(c, _)| count(c) < count(&less) && share(c).sides > share(&last).sides).unwrap_or((last, most))
        } else {
            (last, most)
        };
        let little = [(&less, lost), (&last, most)].map(|(c, error)| (share(c).sides, error)).into_iter().filter(|s| s.0 < KEEPS);
        if let Some((share, error)) = little.min_by(|a, b| a.0.total_cmp(&b.0)) {
            let name = format!("'{}' of field '{}'", pack.json.meshes[number].name, field.name);
            bare.push((share, error * field.size[1] * CHANGES, name));
        }
        for (step, error) in [(first, 0.0), (less, lost), (last, most)] {
            dags.push(one_group(*grid, step));
            errors.push(error);
        }
    }

    let packed = pack_pages(&dags, &[], &surfaces, &near);
    let (pages, moved) = paired(&packed.pages, &packed.bytes);
    if pages.len() / PAGE_SIZE > MAX_PAGES {
        return Err(format!("the plants of all fields need {} pages", pages.len() / PAGE_SIZE));
    }
    let mut shapes = Vec::new();
    for (m, dag) in dags.iter().enumerate() {
        let number = packed.numbers[m][0];
        let group = &packed.groups[number as usize];
        if group.page_count != 1 {
            return Err(format!("a plant of {} triangles is too big", group.triangle_count));
        }
        let page = moved[group.first_page as usize];
        let bytes = &pages[page * PAGE_SIZE..][..PAGE_SIZE];
        let own = Page::parse(bytes).map_err(|e| e.to_string())?;
        let first = own.clusters.iter().position(|c| c.group == number);
        let verts = dag.groups[0].clusters.iter().flat_map(|c| &c.verts);
        let radius = verts.clone().map(|v| dag.grid.decode(v.pos).length()).fold(0.0, f64::max);
        shapes.push(ShapeRow {
            page: page as u32,
            first_cluster: first.ok_or("a plant without clusters")? as u16,
            clusters: group.cluster_count,
            error: errors[m],
            radius: (radius * 1.001 + 0.001) as f32,
            lean: lean(verts.map(|v| dag.grid.decode(v.pos))),
        });
    }

    let (mut rows, mut maps, mut first_shape) = (Vec::new(), Vec::new(), 0);
    for (i, f) in list.iter().enumerate() {
        let what = format!("fields[{i}] ({})", f.name);
        if f.w > MAX_SIDE || f.h > MAX_SIDE {
            return Err(format!("{what}: a map of {} x {}; {MAX_SIDE} is the most", f.w, f.h));
        }
        let (map, height) = map(pack, f, shade, &what)?;
        let mut reserved = [0; 12];
        reserved[WHOLE] = f.whole.map_or(0, f32::to_bits);
        rows.push(FieldRow {
            material: f.material as u32,
            space: f.space as u32,
            first_shape,
            shapes: f.meshes.len() as u32,
            steps: STEPS as u32,
            seed: (pack.json.zone.seed as i64 as u32).wrapping_add(i as u32),
            flags: if f.tall.is_some() { TALL } else { 0 },
            origin: f.origin,
            step: f.step,
            reach: f.reach,
            w: f.w,
            h: f.h,
            per_m2: f.per_m2,
            upright: f.upright,
            size: f.size,
            height,
            reserved,
            ..Default::default()
        });
        maps.push(map);
        first_shape += (f.meshes.len() * STEPS) as u32;
    }
    let zstd = |b: &[u8]| zstd::bulk::compress(b, 17).expect("zstd into memory");
    let bytes = write(&rows, &shapes, &pages, &maps, zstd);
    // Read back, as a client would.
    let (materials, spaces) = (pack.json.materials.len() as u32, pack.json.spaces.len() as u32);
    let read = format::field::Fields::parse(&bytes, materials, spaces);
    let same = read.and_then(|r| {
        let mut same = r.unpack_pages(materials, spaces)? == pages;
        for (i, m) in maps.iter().enumerate() {
            same &= r.unpack_map(i)? == *m;
        }
        Ok(same)
    });
    match same {
        Ok(true) => Ok((bytes, warnings(bare, meshes.len()))),
        Ok(false) => Err("fields changed on the way through the file".into()),
        Err(e) => Err(format!("the cook made fields it can't read: {e}")),
    }
}

/// One line for all plants that lose most of their outline: how many, and the worst.
fn warnings(mut bare: Vec<(f64, f32, String)>, all: usize) -> Vec<String> {
    if bare.is_empty() {
        return vec![];
    }
    bare.sort_by(|a, b| a.0.total_cmp(&b.0));
    let worst: Vec<String> = bare.iter().take(3).map(|(share, from, name)| format!("{name} keeps {:.0}% from about {from:.0} m on", share * 100.0)).collect();
    vec![format!(
        "{} of {all} plants of fields lose more than half of their outline far away, so the ground shows through there. {}{}. A plant of \
         up to {LAST_TRIANGLES} triangles is never made coarser: try a few broad blades that are seen from both sides",
        bare.len(),
        if bare.len() > 3 { "The worst: " } else { "" },
        worst.join(", ")
    )]
}

fn count(clusters: &[Cluster]) -> usize {
    clusters.iter().map(|c| c.tris.len()).sum()
}

/// Which way a plant leans, as long as all of its points agree about it.
fn lean(points: impl Iterator<Item = DVec3>) -> [f32; 2] {
    let (mut sum, mut all) = (DVec3::ZERO, 0.0);
    for p in points {
        let flat = DVec3::new(p.x, 0.0, p.z);
        sum += flat;
        all += flat.length();
    }
    // Half of it is chance: only what goes beyond that is a lean.
    let share = (2.0 * sum.length() / all.max(1e-9) - 1.0).max(0.0);
    let way = sum.normalize_or_zero() * share;
    [way.x as f32, way.z as f32]
}

/// A model that is always drawn whole.
fn one_group(grid: Grid, mut clusters: Vec<Cluster>) -> Dag {
    for c in &mut clusters {
        (c.source, c.source_error, c.source_sphere) = (NONE, 0.0, [0.0; 4]);
    }
    let points = clusters.iter().flat_map(|c| &c.verts).map(|v| grid.decode(v.pos));
    let points: Vec<[f64; 4]> = points.map(|p: DVec3| [p.x, p.y, p.z, 0.0]).collect();
    let group = GroupOut {
        targets: clusters.iter().map(|c| c.verts.clone()).collect(),
        own_error: clusters.iter().map(|c| c.own_error).fold(0.0, f32::max),
        sphere: sphere_around(&points),
        clusters,
        error: NEVER,
        batch: None,
        vanished: vec![],
    };
    Dag { grid, groups: vec![group], top: vec![], top_group: Some(0), scale: 1.0, ball: None, note: String::new() }
}

/// Puts every page's near page right behind it, or a plain one. Also gives the new number
/// of each page.
fn paired(entries: &[format::PageEntry], bytes: &[u8]) -> (Vec<u8>, Vec<usize>) {
    let page = |i: usize| &bytes[i * PAGE_SIZE..][..PAGE_SIZE];
    let (mut out, mut moved) = (Vec::new(), vec![usize::MAX; entries.len()]);
    for (i, e) in entries.iter().enumerate() {
        if e.kind != format::page_kind::GEOMETRY {
            continue;
        }
        let number = out.len() / PAGE_SIZE;
        moved[i] = number;
        out.extend_from_slice(page(i));
        if e.near_page == NONE {
            // White points without extra values.
            let head = size_of::<PageHeader>();
            let mut h: PageHeader = bytemuck::pod_read_unaligned(&page(i)[..head]);
            h.kind = format::page_kind::NEAR;
            (h.cluster_count, h.cluster_offset) = (0, 0);
            (h.triangle_offset, h.triangle_count) = (0, 0);
            h.point_offset = head as u16;
            let color = [crate::half::encode(1.0); 4];
            let point = format::NearPoint { color, extra: [0; 4] };
            let mut near = bytemuck::bytes_of(&h).to_vec();
            near.extend_from_slice(bytemuck::cast_slice(&vec![point; h.point_count as usize]));
            near.resize(PAGE_SIZE, 0);
            out.extend(near);
        } else {
            out.extend_from_slice(page(e.near_page as usize));
        }
        for n in [number, number + 1] {
            let at = n * PAGE_SIZE + std::mem::offset_of!(PageHeader, page);
            out[at..at + 4].copy_from_slice(&(n as u32).to_le_bytes());
        }
    }
    (out, moved)
}

/// The map of a field, and its lowest height and their range.
fn map(pack: &Pack, f: &Field, shade: &Shade, what: &str) -> Result<(Vec<Sample>, [f32; 2])> {
    let height = pack.floats(f.height, 1, what)?;
    let density = pack.bytes(f.density, what)?;
    let tint = f.tint.map(|t| pack.texels(t, what)).transpose()?;
    let tall = f.tall.map(|t| pack.bytes(t, what)).transpose()?;
    let (w, h) = (f.w as usize, f.h as usize);
    // A sample matters if a plant can stand next to it. The rest is left empty.
    let used: Vec<bool> = (0..height.len())
        .into_par_iter()
        .map(|i| {
            let (x, z) = (i % w, i / w);
            let mut near = (z.saturating_sub(1)..(z + 2).min(h))
                .flat_map(|z| (x.saturating_sub(1)..(x + 2).min(w)).map(move |x| z * w + x));
            near.any(|i| density[i] > 0)
        })
        .collect();
    let (mut low, mut high) = (f32::INFINITY, f32::NEG_INFINITY);
    for (&v, _) in height.iter().zip(&used).filter(|h| *h.1) {
        (low, high) = (low.min(v), high.max(v));
    }
    let (low, range) = if low <= high { (low, high - low) } else { (0.0, 0.0) };
    let sun = pack.json.spaces[f.space].sun.as_ref().map(|s| Vec3::from(s.dir));
    let list = (0..height.len())
        .into_par_iter()
        .map(|i| {
            if !used[i] {
                return Sample::default();
            }
            let (x, z) = ((i % w) as f32, (i / w) as f32);
            let at =
                Vec3::new(f.origin[0] + x * f.step, height[i] + LIFT, f.origin[1] + z * f.step);
            let [sun, sky] = shade.at(f.space, &[at], Vec3::Y, sun).map(|v| (v * 15.0).round() as u8);
            Sample {
                height: ((height[i] - low) / range.max(1e-9) * 65535.0).round() as u16,
                density: density[i],
                tall: tall.map_or(0, |t| t[i]),
                tint: tint.map_or([255; 3], |t| [t[i][0], t[i][1], t[i][2]]),
                light: sun.min(15) | sky.min(15) << 4,
            }
        })
        .collect();
    Ok((list, [low, range]))
}
