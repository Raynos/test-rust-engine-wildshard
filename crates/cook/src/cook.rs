//! The whole way from a scene pack to a shard file.

use crate::rim::Rim;
use crate::cluster::{clusterize, clusterize_leaves, width};
use crate::dag::{BAKED_STEP, Builder, Dag, GroupOut, Joining, LAST_TIER, Options, Surfaces};
use crate::ground::Ground;
use crate::light::{Instead, Shade};
use crate::look::Looks;
use crate::mesh::{Cluster, FINEST, Grid, Mesh, Piece, UV_LOG2, Vert, morton, pack_normal, pos_key, sphere_around};
use crate::pages::{BATCH_INSTANCES, Batch, pack, segments};
use crate::report::Report;
use crate::scene::{Baker, FACE_OFF, Placement, Set, Source, THIN_FROM, sets, shade, sources};
use crate::stand_ins::{LightOf, StandIns, over_surface, place_key, swaps};
use crate::texture::Pictures;
use crate::wspack::{Alpha, Far, Kind, Pack, Result, Side};
use crate::{half, records};
use format::lod::{K_OVER_LIMIT, tier_error};
use format::point::{decode_channel, decode_normal, encode_channel};
use format::types::*;
use format::world::{FAR_TRI_FLAT, FAR_TRI_UNLIT, FarHeader, FarRecord, pack_far_triangle};
use format::write::ShardParts;
use format::{NONE, name_hash};
use glam::{Affine3A, DVec3, Mat3, Quat, Vec3, Vec4};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};
use std::collections::BTreeMap;
use std::time::Instant;
use stream::meta::{MAX_KIDS, MAX_PARENTS};

pub struct Cooked {
    pub file: Vec<u8>,
    pub report: Report,
    /// The zone's last shape.
    pub last: Box<FarRecord>,
}

/// Merged copies of one model may add this many triangles to the zone's own shape before
/// they have to wait for a coarser step.
pub const MERGED_TRIANGLES: usize = 60_000;
/// Copies of one model with fewer triangles together are no model at all: they lie in the zone's own shape from the finest step on.
pub const LIGHT_COPIES: usize = 20_000;

/// The commit this cook was built from, and 1 if its source had other changes.
const BUILT: (u32, u32) = (number(env!("COOK_COMMIT")), number(env!("COOK_CHANGED")));

const fn number(s: &str) -> u32 {
    let (s, mut n, mut i) = (s.as_bytes(), 0, 0);
    while i < s.len() {
        n = n * 10 + (s[i] - b'0') as u32;
        i += 1;
    }
    n
}

/// Which cook wrote a file, in words.
pub fn cooked_by(file: &[u8]) -> Result<String> {
    let h = format::Shard::parse(file).map_err(|e| e.to_string())?.root.header;
    Ok(match (h.cook_commit, h.cook_changed) {
        (0, _) => "cooked by an unknown cook, from before files said so".into(),
        (c, bits) => {
            let changed = if bits & 1 == 1 { " with changes that weren't committed" } else { "" };
            let switches = crate::compare::told(bits).map_or(String::new(), |s| format!(", switches: {s}"));
            format!("cooked by {c:08x}{changed}{switches}")
        }
    })
}

pub fn cook(bytes: &[u8], options: &Options) -> Result<Cooked> {
    cook_again(bytes, options, &mut |_| Ok(vec![]))
}

/// Whether every shape of a pack finds a place to hang from, in a few minutes instead of an hour: what leaves with distance
/// stands in it with a few of its triangles, so that hardly anything has to be simplified but the zone's own shape. All
/// the rest is the cook itself, to the finished file and what the streamer says of it, so the error, if there is one, is
/// the cook's own. What it can't know is how many groups and pages the real shapes take.
pub fn places(bytes: &[u8], options: &Options) -> Result<()> {
    cook(bytes, &Options { places: true, ..options.clone() }).map(|_| ())
}

/// The zone's last shape, and nothing else. It has room for few points, and a zone that can't be brought down to them has no
/// file. Without this a cook says so only once all its models are done: 11 minutes in one city, with nearly all shapes from
/// the store. What leaves with distance or moves is never part of the land, so it is left out. All the rest is the cook
/// itself, so the shape is the one that the file gets.
pub fn far(bytes: &[u8], options: &Options) -> Result<Box<FarRecord>> {
    cook(bytes, &Options { far: true, ..options.clone() }).map(|c| c.last)
}

/// The same, but `again` looks at the finished file and may name borders to hold. Then what hangs on them is made anew.
pub fn cook_again(bytes: &[u8], options: &Options, again: &mut dyn FnMut(&[u8]) -> Result<Vec<crate::prove::Gap>>) -> Result<Cooked> {
    let start = Instant::now();
    let mut clock = Vec::new();
    let mut worked = crate::clock::worked();
    // Said as it goes, so that a slow cook can be told from a stuck one.
    let mut lap = |name: &str| {
        let at = start.elapsed().as_secs_f64();
        if options.progress {
            let (jobs, card, last) = crate::evaluate::USED.lock().map_or((0, 0.0, None), |u| *u);
            let last = last.map_or(0.0, |l| l.duration_since(start).as_secs_f64());
            let now = crate::clock::worked();
            eprintln!("cook: {at:>6.1} s  {name} done; graphics card: {jobs} jobs, {card:.1} s, last ended at {last:.1} s; processor: {:.1} s", now - worked);
            worked = now;
            let spans = crate::clock::told();
            if !spans.is_empty() {
                eprintln!("cook:           in it: {spans}");
            }
            let had = crate::store::store().map(|s| s.told()).unwrap_or_default();
            if !had.is_empty() {
                eprintln!("cook:           from the store: {had}");
            }
        }
        clock.push((name.to_string(), at));
    };
    let pack_file = Pack::read(bytes)?;
    // Asked again at the end, where the tables are written: nobody should wait for a whole cook to hear that a shader is too big.
    crate::shader::group_shaders(&pack_file, &mut Default::default())?;
    crate::browsers::take(&pack_file)?;
    let src = sources(&pack_file)?;
    let marked = |pack: &Pack, src: &[crate::scene::Source]| -> Result<Vec<Set>> {
        let mut all = sets(pack)?;
        crate::scene::mark_wood(&mut all, |s| pack.json.meshes[s.mesh].leaves.is_some());
        crate::scene::mark_small(&mut all, src, pack);
        crate::scene::mark_cards(&mut all, src, pack);
        Ok(all)
    };
    let all = marked(&pack_file, &src)?;
    crate::stand_ins::starts(&src, &all, |s| pack_file.json.meshes[s.mesh].name.clone())?;
    if !options.far && !options.places && options.near.is_none() && all.iter().filter(|s| s.leave.is_some()).count() > MANY_SHAPES {
        // Its shapes are in the store then, so the cook doesn't make them again.
        far(bytes, options)?;
        lap("last shape");
    }
    // Of a quick look only the light sees the whole zone.
    let mut shadows = match (&options.light, options.near) {
        (None, Some(_)) => Some(shade(&pack_file, &src, &all).unkept()),
        _ => None,
    };
    let (pack_file, src, all) = match options.near {
        None => (pack_file, src, all),
        Some(near) => {
            let pack = near.cut(&pack_file, &src)?;
            let src = sources(&pack)?;
            let all = marked(&pack, &src)?;
            (pack, src, all)
        }
    };
    let json = &pack_file.json;
    if options.progress {
        for n in [2, 4, 8, 16] {
            let of: Vec<u64> = json.instances.iter().filter(|i| i.rounder == Some(n)).map(|i| i.xf.n).collect();
            if !of.is_empty() {
                eprintln!("cook: `rounder` {n}: {} instances with {} placements", of.len(), of.iter().sum::<u64>());
            }
        }
        for s in all.iter().filter(|s| s.cards || s.small || s.hangs) {
            eprintln!("cook: {} x {}: {}", json.meshes[s.mesh].name, s.list.len(), if s.cards { "a bush of cards" } else if s.hangs { "a hanging plant in a crowd" } else { "a small plant in a crowd" });
        }
    }
    let shadows = match (&options.light, shadows.take()) {
        (_, Some(whole)) => whole,
        (None, _) => shade(&pack_file, &src, &all),
        (Some(was), _) => {
            let was = Pack::read(was)?;
            let old_src = sources(&was)?;
            let old_all = marked(&was, &old_src)?;
            let names = |p: &Pack| p.json.meshes.iter().map(|m| m.name.clone()).collect::<Vec<_>>();
            let place = |s: &Set| (s.mesh, s.space, s.list.iter().map(|p| p.to).collect::<Vec<_>>());
            if names(&was) != names(&pack_file) || all.len() != old_all.len() || all.iter().zip(&old_all).any(|(a, b)| place(a) != place(b)) {
                return Err("light=: that pack has other things, or has them in other places".into());
            }
            shade(&was, &old_src, &old_all)
        }
    };
    let pictures = Pictures::new(&pack_file)?;
    let looks = Looks::new(&pack_file, &pictures)?;
    lap("read");

    // How many triangles each shape really has decides what is joined into blocks, see `Few`.
    let real = if options.places { src.clone() } else { vec![] };
    let src = if options.places { sketched(src, &all) } else { src };
    let real = if options.places { &real } else { &src };

    let all = split_crowds(all);
    let sun = |set: &Set| json.spaces[set.space].sun.as_ref().map(|s| Vec3::from(s.dir));
    let surface_light = |set: &Set, p: &Placement, but: Option<&Instead>| {
        if set.own_light {
            return [1.0; 2];
        }
        let both = json.materials[set.material].side == Side::Double;
        let [lit, open] = over_surface(&src[set.mesh], &p.to, both, set.list.len(), |at, up| shadows.without(but, set.space, &[at], up, sun(set)));
        [if set.full_sun { 1.0 } else { lit }, open]
    };
    let crowns: Vec<bool> = json.meshes.iter().map(|m| m.leaves.is_some()).collect();
    let stand_ins = StandIns::find(&src, &crowns, &all, &shadows, |at, p, crown| {
        let set = &all[at];
        if !lit_in_place(set, crowns[set.mesh]) {
            return Some(copy_light(set, p, &src[set.mesh], &shadows, None, json).0);
        }
        crown.then(|| surface_light(set, p, None))
    });
    if let Some(c) = options.calm.iter().find(|c| !json.meshes.iter().any(|m| m.name.starts_with(&c.name))) {
        return Err(format!("calm={}: no shape's name begins like that", c.name));
    }
    let mut baker = Baker::new(&pack_file, &src, &looks, &shadows, &stand_ins);
    baker.calm = &options.calm;
    let (taken, trees) = trees(&all, &mut baker, options);
    if trees.is_empty() {
        baker = Baker::new(&pack_file, &src, &looks, &shadows, &stand_ins);
        baker.calm = &options.calm;
    }
    let (body, models): (Vec<&Set>, Vec<&Set>) = all
        .iter()
        .enumerate()
        .filter_map(|(i, s)| (!taken[i]).then_some(s))
        .partition(|s| json.meshes[s.mesh].leaves.is_none() && belongs_to_body(s, &src[s.mesh], options.merged[1]));
    // Whatever a rule says, the light before and after one shape takes over from others is looked at here.
    let points: Vec<bool> = all.iter().map(|a| body.iter().any(|s| std::ptr::eq(*s, a))).collect();
    let [lines, jumps] = swaps(
        &src,
        &crowns,
        &all,
        &shadows,
        // What one can see through has no shape to take over from.
        |s| !matches!(json.materials[s.material].alpha, Alpha::Blend | Alpha::Add),
        |i| format!("{} ({})", json.meshes[all[i].mesh].name, json.materials[all[i].material].name),
        |i, p| {
            let (set, src) = (&all[i], &src[all[i].mesh]);
            let but = match stand_ins.of(set, &p.to) {
                Some(LightOf::Copy(light)) => return *light,
                of => of.and_then(LightOf::without),
            };
            if points[i] || lit_in_place(set, crowns[set.mesh]) {
                surface_light(set, p, but)
            } else {
                copy_light(set, p, src, &shadows, but, json).0
            }
        },
    );
    if options.progress {
        eprintln!("cook: {} shapes have the light of what they take over from; {} kinds of them, {} with a jump", stand_ins.len(), lines.len(), jumps.len());
        for l in &lines {
            eprintln!("cook:   {l}");
        }
        dark_tops(&models, &src, &crowns, &shadows, &stand_ins, json);
    }
    let (min, max) = still_bounds(&all, &src);
    let grid = Grid::fit(min, max);
    let parts: Vec<(&Set, &[Placement])> = body.iter().map(|s| (*s, &s.list[..])).collect();
    let (body_mesh, body_leaves) = baker.shape(&parts, grid, true)?;
    let mut ground = Ground::find(&pack_file, &src, &all, &looks);
    lap("ground");
    // What stands on ground that is painted around it stays a model: the paint asks for the foot of each.
    let few = Few::find(&models, real, json, options.single, |s| ground.as_ref().is_some_and(|g| standing_copies(s, g, &src[s.mesh], &pack_file).is_some()));
    if options.progress && few.things > 0 {
        eprintln!("cook: {}", few.told());
    }
    let models: Vec<&Set> = models.into_iter().filter(|s| !few.takes(s)).collect();
    let (mut whole, mut parts) = whole_movers(&models, &src);
    for (set, list) in &few.blocks {
        whole.push(set.clone());
        parts.push(list.iter().map(|&i| &few.single[i]).collect());
    }
    let options = &Options { crowded: whole.iter().filter(|s| s.leave.is_some()).count() > MANY_SHAPES, ..options.clone() };
    if options.far {
        // What stands on painted ground leaves its colour there, and the last shape wears that.
        let paints = |s: &Set| ground.as_ref().is_some_and(|g| standing_copies(s, g, &src[s.mesh], &pack_file).is_some());
        (whole, parts) = whole.into_iter().zip(parts).filter(|(s, _)| s.mover.is_none() && !fades(s) || paints(s)).unzip();
    }
    let mut models: Vec<&Set> = whole.iter().collect();
    let mut shapes = Vec::new();
    // Steps that are there already: leaves that came as numbers.
    let mut grown: Vec<Option<Dag>> = Vec::new();
    let one = [Placement { to: Affine3A::IDENTITY, tint: Vec4::ONE }];
    for (s, parts) in models.iter().zip(&parts) {
        if parts.is_empty() {
            // What stands in from afar is never seen from near by.
            let finest = if s.starts.is_some() { options.far_grid } else { FINEST };
            let grid = Grid::fit_to(src[s.mesh].min, src[s.mesh].max, finest);
            if options.places && s.leave.is_some() && src[s.mesh].leaf.is_none() {
                shapes.push((grid, (bare_shape(&[(s, &one[..])], &src, grid, &body_mesh), vec![])));
                grown.push(None);
                continue;
            }
            if lit_in_place(s, json.meshes[s.mesh].leaves.is_some()) || painted_in_place(s) {
                baker.crown_at = Some(s.list[0].to);
            }
            let shape = baker.shape(&[(s, &one[..])], grid, false)?;
            baker.crown_at = None;
            let plant = if s.leave.is_some() && s.list.len() == 1 && !options.places { crate::foliage::Plant::read(&pack_file, s.mesh)? } else { None };
            let mut dag = plant.map(|p| baker.plant(&p, &shape.0)).transpose()?;
            if in_numbers(s, json) && !options.places {
                let said = crate::panels::Said::read(&pack_file, s.mesh)?;
                dag = said.map(|mut p| baker.panels(&mut p, &shape.0, grid)).transpose().map_err(|e| format!("{}: {e}", json.meshes[s.mesh].name))?;
            }
            shapes.push((grid, shape));
            grown.push(dag);
            continue;
        }
        let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        // A block stands in one known place, so its shape is made there and then counted from its middle.
        let stands = s.mover.is_none().then(|| DVec3::from(Vec3::from(s.list[0].to.translation)));
        for (part, p) in parts.iter().flat_map(|s| s.list.iter().map(move |p| (s, p))) {
            for c in corners(src[part.mesh].min, src[part.mesh].max) {
                let c = p.to.transform_point3(c);
                (min, max) = (min.min(c), max.max(c));
            }
        }
        let grid = Grid::fit(min, max);
        let list: Vec<(&Set, &[Placement])> = parts.iter().map(|s| (*s, &s.list[..])).collect();
        grown.push(None);
        if let Some(at) = stands.filter(|_| options.places) {
            shapes.push((grid.from(at), (bare_shape(&list, &src, grid, &body_mesh), vec![])));
            continue;
        }
        if let Some(at) = stands {
            baker.crown_at = Some(Affine3A::IDENTITY);
            shapes.push((grid.from(at), baker.shape(&list, grid, false)?));
            baker.crown_at = None;
            continue;
        }
        shapes.push((grid, baker.shape(&list, grid, false)?));
    }
    let Baker { surfaces, near, faces, stuck, .. } = baker;
    if options.progress && json.spaces.iter().any(|s| s.face_light == Some(true)) {
        eprintln!("cook: light on {} faces over 1 m2: {} are off by over {FACE_OFF} of 255, {} of them evenly lit, at worst {:.0} at {:.1?}", faces.seen, faces.off, faces.plain, faces.worst, faces.at.to_array());
        let mean = faces.added.map(|v| v / faces.area.max(1.0));
        eprintln!("cook: light fitted at {} corners: over {:.0} m2 on average {:+.2} of 255 sun and {:+.2} sky", faces.moved, faces.area, mean[0], mean[1]);
    }
    lap("light and look");

    let squares = [HALF_CELL, HALF_LAND].map(|half| grid.square(half));
    let mut built = models
        .par_iter()
        .zip(&shapes)
        .zip(grown)
        .map(|((set, (grid, shape)), grown)| {
            let islands = json.meshes[set.mesh].leaves.is_some();
            build_model(set, *grid, shape, &surfaces, options, islands, grown)
        })
        .collect::<Result<Vec<Built>>>()?;
    for (i, b) in trees {
        models.push(&all[i]);
        built.push(b);
    }
    // Rounding moves points once the copies stand, so their balls have room for that.
    built.par_iter_mut().for_each(|b| {
        let room = if options.rounded { crate::round::furthest(&b.dag) } else { 0.0 };
        b.dag.tighten(room);
    });
    let mut crown_notes = vec![];
    for (set, b) in models.iter().zip(&built) {
        let m = &json.meshes[set.mesh];
        if m.leaves.is_none() || b.capped { continue; }
        let count = src[set.mesh].tris.len();
        let reason = if set.mover.is_some() {
            "moves independently"
        } else if set.far == Far::None || set.kind == Kind::Plant {
            "set to thin out instead of merging"
        } else if b.dag.top_group.is_none() {
            "empty after simplification"
        } else if count <= 4 {
            "already as small as the cheapest shell"
        } else {
            "no cheaper whole-crown fit within the morph and page limits, check for separate trees"
        };
        crown_notes.push(format!(
            "{} ({count} triangles, {:.1} m across): no fitted crown, {reason}", m.name, b.radius * 2.
        ));
    }
    // The blocks of `Few` hold nothing that stands on painted ground, and have no foot of their own.
    let block = |i: usize| models[i].mover.is_none() && parts.get(i).is_some_and(|p| !p.is_empty());
    let mut choices = Vec::new();
    let mut ready = Vec::new();
    for (i, (set, b)) in models.iter().zip(built).enumerate() {
        // Keep the normal model and all its simplifications. Only its last
        // handover changes, and only for copies still standing at two pixels.
        if !block(i)
            && let Some(g) = ground.as_mut()
            && let Some((grid, (mesh, _))) = shapes.get(i)
            && let Some((small, rest)) = ground_copies(set, g, &src[set.mesh], &pack_file, &b)
        {
            g.carry(&small, grid, mesh);
            if !rest.list.is_empty() {
                choices.push(rest);
                ready.push(b.clone());
            }
            choices.push(small);
            ready.push(Built { merged: 0, room: usize::MAX, ..b });
        } else {
            if !block(i)
                && let Some(g) = ground.as_mut()
                && let Some((grid, (mesh, _))) = shapes.get(i)
                && let Some(standing) = standing_copies(set, g, &src[set.mesh], &pack_file)
            {
                g.carry_wide(&standing, grid, mesh);
            }
            choices.push((*set).clone());
            ready.push(b);
        }
    }
    // The last settled copy and the incoming batch use the same triangles.
    // Moving ownership needs no extra morph. Keep the packed scale bound,
    // the live-material band, and the original fade distances of small copies.
    for (s, b) in choices.iter().zip(&mut ready) {
        if !large_rock(s, src[s.mesh].tris.len()) || b.capped || src[s.mesh].leaf.is_some() {
            continue;
        }
        let Some(id) = b.dag.top_group else { continue };
        let top = &b.dag.groups[id];
        let below = top.clusters.iter().map(|c| c.source_error)
            .chain(top.vanished.iter().map(|&v| b.dag.groups[v].error)).fold(0., f32::max);
        let scale = b.scale.max(half::decode(half::encode(b.scale)));
        let floor = tier_error(joins_at(b.error).saturating_sub(1).max(BAKED_STEP));
        let earlier = (below * scale).max(floor);
        if earlier >= b.error { continue; }
        let old = b.error;
        let price = rock_cost(b, s, &surfaces);
        b.error = earlier;
        let next = rock_cost(b, s, &surfaces);
        if (0..3).all(|k| next[k] < price[k]) {
            b.room = crate::dag::group_room(joins_at(earlier)) * 3 / 4;
        } else {
            b.error = old;
        }
    }

    let lamps = (!json.lights.is_empty()).then(|| records::lamps(json));
    let rim = |open: &[crate::prove::Gap]| if open.is_empty() { Rim::default() } else { Rim::of(&body_mesh, &squares, grid.step(), open) };
    let zone = |open: &[crate::prove::Gap]| Builder { grid, surfaces: &surfaces, options, scale: 1.0, squares, rim: rim(open), ground: ground.as_ref(), few: false, hidden: false, plant: false, small: false, hangs: false, cards: false, lamps: lamps.as_ref() };
    let leaves = clusterize_leaves(body_leaves);
    let models: Vec<_> = choices.iter().collect();
    let (parted, built) = part_crowds(&models, ready);
    let models: Vec<&Set> = parted.iter().collect();
    lap("models");

    // Placements, in batches that are close together. Batches are groups of the zone.
    let mut groups: Vec<GroupOut> = Vec::new();
    let mut batches: Vec<Batch> = Vec::new();
    let mut joining: Vec<Joining> = Vec::new();
    let swept = records::swept_boxes(&pack_file, &all, &src)?;
    let mut placed: Vec<Placed> = Vec::new();
    for (m, (set, b)) in models.iter().zip(&built).enumerate() {
        let more: Vec<Placed> = set
            .list
            .par_iter()
            .map(|p| place(m, set, p, &src[set.mesh], b, &shadows, &stand_ins, json))
            .collect();
        placed.extend(more);
    }
    let lists = batch_up(placed, &models, &built, options.lists);
    if options.progress {
        eprintln!("cook: {} lists of {} copies, which may reach {} of the way to where they end, and an addition cost {} pages", lists.len(), lists.iter().map(Vec::len).sum::<usize>(), options.lists[0], options.lists[1]);
    }
    let touches = touching(&lists, &models, &src, grid);
    let made: Vec<_> = lists
        .par_iter()
        .enumerate()
        .map(|(id, list)| make_batch(list, &models, &built, id as u32, &swept, grid))
        .collect();
    // Far away copies are part of the land's own shape, and there nothing can leave out a stand-in. Detail gives way before that too.
    for (list, (_, group, _)) in lists.iter().zip(&made) {
        let joins = 0.75 * group.error * K_OVER_LIMIT;
        for p in list {
            let set = models[p.model];
            if let Some(from) = set.starts.filter(|from| joins <= *from) {
                return Err(format!("{} starts at {from} m, but from {joins:.0} m on it is part of the land's shape and always drawn", json.meshes[set.mesh].name));
            }
        }
    }
    for (batch, group, merged) in made {
        groups.push(GroupOut { batch: Some(batches.len()), ..group });
        batches.push(batch);
        joining.extend(merged);
    }
    let seen = seen_leaving(&batches, &models, &src, json);
    let instance_count = batches.iter().map(|b| b.instances.len()).sum::<usize>();
    lap("placements");

    let kept_to = lists.iter().flatten().filter_map(|p| loaded_to(models[p.model])).fold(0.0, f32::max);
    // What a round changes by holding a border is made anew in each, and nothing else.
    let mut open = options.open.clone();
    let mut once = None;
    loop {
        let (joining, groups) = (joining.clone(), groups.clone());
        let zone = zone(&open);
        let mut finest = zone.finest(&body_mesh);
        finest.extend(leaves.iter().cloned());
        let (mut batches, built) = (batches.clone(), built.clone());
        let mut zone_dag = zone.build(finest, joining, groups, LAST_TIER - 1, true)?;
        if options.far {
            lap("last shape");
            return Ok(Cooked { file: vec![], report: Report::default(), last: Box::new(far_record(&zone_dag, &surfaces)) });
        }
        // What ends far away hangs from the zone's last group, together with the models it places,
        // so it has to end well within that group's reach. Larger movers are in the world file.
        if let Some(top) = zone_dag.top_group {
            let share = stream::meta::BAND * stream::meta::BAND * 0.98;
            // The better the last shape is, the nearer it could take over. What an author keeps loaded further than that comes first.
            zone_dag.last_from(kept_to / K_OVER_LIMIT / share);
            let most = zone_dag.groups[top].error * share;
            for g in &mut zone_dag.groups {
                if g.batch.is_some_and(|b| batches[b].fades) {
                    g.error = g.error.min(most);
                }
            }
        }
        let names: Vec<&str> = models.iter().map(|s| &json.meshes[s.mesh].name[..]).collect();
        let early = make_room(&mut zone_dag, &batches, &built, &names)?;
        let mut built = built;
        if options.rounded {
            use crate::round::{Line, round};
            let lines = Line::of(&zone_dag, &[glam::DAffine3::IDENTITY]);
            round(&mut zone_dag, &lines);
            built.par_iter_mut().zip(&models).for_each(|(b, set)| {
                let copies: Vec<_> = set.list.iter().map(|p| glam::Affine3A::as_daffine3(&p.to)).collect();
                let lines = Line::of(&b.dag, &copies);
                round(&mut b.dag, &lines);
            });
        }
        let far = far_record(&zone_dag, &surfaces);
        let mut dags = vec![zone_dag];
        let mut model_records = vec![(name_hash(&json.zone.slug), model_kind::ZONE)];
        for (set, b) in models.iter().zip(built) {
            dags.push(b.dag);
            let kind = match set.kind {
                Kind::Static => model_kind::STATIC,
                Kind::Plant => model_kind::PLANT,
                Kind::Tree => model_kind::TREE,
                Kind::Rock => model_kind::ROCK,
            };
            model_records.push((name_hash(&json.meshes[set.mesh].name), kind));
        }
        let rides: Vec<bool> = std::iter::once(false).chain(models.iter().map(|s| s.mover.is_some())).collect();
        let kept = share_rides(&mut dags, &mut batches, &rides);
        let names: Vec<&str> = kept[1..].iter().map(|&m| names[m - 1]).collect();
        let model_records: Vec<_> = kept.iter().map(|&m| model_records[m]).collect();
        check_groups(&dags, &batches, &names)?;
        lap("detail tree");

        let packed = pack(&dags, &batches, &surfaces, &near);
        if options.progress {
            let own = dags[0].groups.len() - batches.len();
            let of_models = packed.groups.iter().filter(|g| g.model != 0);
            let (n, pages) = of_models.fold((0, 0), |(n, p), g| (n + 1, p + u32::from(g.page_count)));
            eprintln!("cook: {} groups of {MOST_GROUPS}: {own} of the zone, {} lists, {n} of {} models with {pages} pages, each a row of the page's table", packed.groups.len(), batches.len(), dags.len() - 1);
        }
        let mut shard = ShardParts {
            far: Some(Box::new(far)),
            far_edges: packed.far_edges,
            segments: segments(&packed.pages, &packed.bytes),
            ..Default::default()
        };
        lap("pages");

        for (m, d) in dags.iter().enumerate() {
            let (first_root, root_count) = packed.roots[m];
            shard.models.push(Model {
                sphere: d.around().map(|v| v as f32),
                origin: d.grid.origin,
                grid_log2: d.grid.log2,
                first_root,
                root_count,
                name: model_records[m].0,
                kind: model_records[m].1,
                triangle_count: finest_triangles(d) as u32,
                top: d.top_group.map_or(NONE, |g| packed.numbers[m][g]),
                ..Default::default()
            });
        }
        let empty = min.x > max.x;
        let author = &json.zone.bounds;
        let used = |v: Vec3, a: &[f32]| if empty { [a[0], a[1], a[2]] } else { v.to_array() };
        shard.header = Header {
            cook_commit: BUILT.0,
            cook_changed: BUILT.1 | crate::compare::bits(&crate::Options { open: open.clone(), ..options.clone() }),
            flags: 0,
            zone_id: format::hash16(json.zone.slug.as_bytes()),
            bounds_min: used(min, &author[..3]),
            bounds_max: used(max, &author[3..]),
            ground: json.zone.ground,
            instance_count: instance_count as u32,
            seed: json.zone.seed as i64 as u32,
            ..Default::default()
        };
        records::fill(&pack_file, &pictures, &swept, &mut shard)?;
        if let Some(g) = &ground {
            g.paint(&pack_file, &src, &all, &looks)?.add(&mut shard)?;
        }
        lap("picture of the ground");
        if once.is_none() {
            let fields = crate::fields::fields(&pack_file, &src, &looks, &shadows, options)?;
            shadows.keep();
            let sets = crate::scene::sets(&pack_file)?;
            once = Some((fields, crate::solid::solid(&pack_file, &src, &sets, looks.shaders())?));
        }
        let Some((fields, solids)) = &once else { unreachable!() };
        (shard.fields, shard.solid, shard.solid_pages) = (fields.clone(), solids.tables.clone(), solids.pages.clone());
        lap("what is solid");
        let mut report = Report::new(&pack_file, &dags, &packed, &all, &src);
        report.notes.push(format!("switches of this cook: {}", crate::compare::switches(options)));
        report.notes.push(dags[0].note.clone());
        if let Some(b) = &json.zone.budget {
            report.notes.push(format!("the zone's shaders may take {} groups and {} steps: {}", b.groups, b.steps, b.why));
        }
        report.notes.extend(solids.notes.iter().cloned());
        shard.groups = packed.groups;
        shard.edges = packed.edges;
        shard.pages = packed.pages;
        lap("textures and records");
        let file = shard.write().map_err(|e| format!("the cook made a file it can't read: {e}"))?;
        check_all_pages(&file, &packed.bytes)?;
        // What the streamer would refuse must not leave the cook.
        let warnings = streamable(&file).map_err(|e| match keep_refused(&file) {
            Some(to) if !options.places => format!("{e}. The file lies in {to}"),
            _ => e,
        })?;
        lap("write and check");
        let gaps = again(&file)?;
        if !gaps.is_empty() {
            open.extend(gaps);
            continue;
        }
        report.warn(warnings);
        report.warn(holes_told(&json.zone.name, &dags[0].holes));
        report.notes.extend(dags[0].far_left.map(|f| format!("the last shape is at most {:.2} times as far off as allowed", f.times)));
        report.warn(dags[0].far_left.filter(|f| f.times > 1.0).map(|f| far_told(&f, &body, &src, json)).into_iter().collect());
        report.warn(jumps);
        report.warn(stuck.iter().map(|(&m, n)| format!(
            "material '{}': {n} of its folded triangles have two corners that agree in everything, so its shader can't open them, and they are left out. Give the corners different numbers in `uv` or `extra` that the shader reads",
            json.materials[m as usize].name
        )).collect());
        if faces.off > 0 {
            report.warn(vec![format!(
                "{} of {} faces over 1 m2 have corners that give over {FACE_OFF} of 255 more or less light than reaches the face; {} of them are evenly lit, where it shows, at worst {:.0} at {:.1?}",
                faces.off, faces.seen, faces.plain, faces.worst, faces.at.to_array()
            )]);
        }
        report.warn(crate::needs::over(&crate::needs::needs(&format::Shard::parse(&file).map_err(|e| e.to_string())?)?));
        report.warn(crown_notes);
        report.warn(crate::numbers::told(&pack_file));
        report.warn(crate::numbers::too_large(&pack_file)?);
        report.warn(seen);
        report.warn(
            early
                .iter()
                .map(|&(m, was, is)| {
                    let km = |e: f32| e * K_OVER_LIMIT / 1000.0;
                    let name = &json.meshes[models[m].mesh].name;
                    format!("{name} fades at {:.1} km, not {:.1}, for want of room", km(is), km(was))
                })
                .collect(),
        );
        if !touches.is_empty() {
            let worst: Vec<String> = touches
                .iter()
                .take(6)
                .map(|&(m, n)| format!("{} {n}", json.meshes[m].name))
                .collect();
            report.warn(vec![format!(
                "copies of these models share corners with copies of other batches, and a thin slit \
                 can open there: let them overlap a little. Shared corners: {}{}",
                worst.join(", "),
                if touches.len() > 6 { format!(", and {} more models", touches.len() - 6) } else { String::new() }
            )]);
        }
        report.finish(&shard, &file, clock);
        return Ok(Cooked { file, report, last: Box::new(far) });
    }
}

/// One zone alone, or many of it.
struct Alone {
    zone: stream::ZoneInfo,
    places: Vec<stream::meta::Placement>,
}
impl stream::WorldSource for Alone {
    fn placements(&self) -> &[stream::meta::Placement] {
        &self.places
    }
    fn contents(&self) -> u32 {
        1
    }
    fn zone(&self, _: u32) -> stream::ZoneInfo {
        self.zone
    }
}

/// Whether the streamer can use a file, asked of its own code. What comes back are its
/// warnings: things that only small worlds allow.
pub fn streamable(file: &[u8]) -> Result<Vec<String>> {
    let say = |e: String| {
        let which = e.split("group ").nth(1).and_then(|r| r.split(' ').next()?.parse::<usize>().ok());
        let about = which.and_then(|i| {
            let shard = format::Shard::parse(file).ok()?;
            let g = shard.tables.groups.iter().nth(i)?;
            Some(format!(
                " (group {i}: T{}, model {}, error {}, sphere {:?}, {} pages, {} triangles, \
                 {} coarser and {} finer in the file, flags {})",
                g.tier, g.model, g.error, g.sphere, g.page_count, g.triangle_count,
                g.parent_count, g.child_count, g.flags
            ))
        });
        format!("the streamer can't use it: {e}{}", about.unwrap_or_default())
    };
    let zone = stream::real::RealZone::read(file).map_err(say)?.info;
    let origin = stream::WorldPos::new(0, 0, [0.0; 3]);
    let alone = Alone { zone, places: vec![stream::meta::Placement { origin, content: 0 }] };
    let brain = stream::Brain::new(stream::Config::laptop(), &alone).map_err(say)?;
    Ok(brain.warnings().to_vec())
}

pub fn finest_triangles(d: &Dag) -> usize {
    let all = d.groups.iter().flat_map(|g| &g.clusters).chain(&d.top);
    all.filter(|c| c.source == NONE).map(|c| c.tris.len()).sum()
}

/// Reads every page back out of the finished file and scans it.
fn check_all_pages(file: &[u8], pages: &[u8]) -> Result<()> {
    let s = format::Shard::parse(file).map_err(|e| e.to_string())?;
    let limits = page_limits(&s);
    let decoded = s.decode_all_pages().map_err(|e| e.to_string())?;
    if decoded != pages {
        return Err("pages changed on the way through the file".into());
    }
    let list = decoded.as_chunks::<{ format::PAGE_SIZE }>().0;
    for (i, (p, e)) in list.iter().zip(s.tables.pages.iter()).enumerate() {
        format::check_page(p, i as u32, e, &limits).map_err(|e| format!("page {i}: {e}"))?;
    }
    Ok(())
}

pub fn page_limits(s: &format::Shard) -> format::PageLimits {
    format::PageLimits {
        groups: s.root.header.group_count,
        materials: s.materials.len() as u32,
        spaces: s.spaces.len() as u32,
        models: s.root.header.model_count,
        movers: s.movers.len() as u32,
    }
}

/// The packed form counts groups in 16 bits, see `Source::new` in `renew`.
const MOST_GROUPS: usize = u16::MAX as usize - 1;

/// A file that the streamer refuses, beside the finished shapes: an hour's cook can then be looked into.
fn keep_refused(file: &[u8]) -> Option<String> {
    let to = std::path::Path::new(&std::env::var_os("COOK_STORE")?).join("refused.wshard");
    std::fs::write(&to, file).ok()?;
    Some(to.display().to_string())
}

/// Stops a cook that is bound to be refused, before its pages are made.
fn check_groups(dags: &[Dag], batches: &[Batch], names: &[&str]) -> Result<()> {
    let lists = lists_of(batches, dags.len());
    let all = dags.iter().map(|d| d.groups.len()).sum::<usize>();
    if all > MOST_GROUPS {
        return Err(format!("{all} groups, {} of them lists of copies; a zone may have {MOST_GROUPS}. Join small shapes, or let them have fewer steps", batches.len()));
    }
    for (m, d) in dags.iter().enumerate() {
        let last = |i: usize| {
            d.top_group.is_some_and(|t| i == t || (m > 0 && d.groups[t].clusters.iter().any(|c| c.source as usize == i)))
        };
        for (i, g) in d.groups.iter().enumerate() {
            let fine = g.sphere.iter().all(|v| v.is_finite()) && g.sphere[3] >= 0.0;
            if !fine || !g.error.is_finite() || g.error <= 0.0 {
                let of = match g.batch {
                    Some(b) => batches[b].runs.iter().map(|r| r.model as usize).collect(),
                    None => vec![m],
                };
                let of = of.iter().map(|&m| if m == 0 { "the zone" } else { names[m - 1] });
                return Err(format!(
                    "group {i} of model {m} ({}, {} clusters, {}) has error {} and sphere {:?}",
                    if g.batch.is_some() { "a batch" } else { "a shape" },
                    g.clusters.len(),
                    of.collect::<Vec<_>>().join(", "),
                    g.error,
                    g.sphere
                ));
            }
            let leaves = g.clusters.iter().filter(|c| c.crown).count();
            if leaves > 0 && leaves < g.clusters.len() && !last(i) {
                return Err(format!("group {i} of model {m} has both leaves and other things"));
            }
            let placed = if m > 0 && d.top_group == Some(i) { lists[m] } else { 0 };
            if finer(g) + placed > MAX_KIDS {
                let name = if m == 0 { "the zone" } else { names[m - 1] };
                return Err(format!("group {i} of model {m} ({name}) has {} finer groups and {placed} lists of copies; {MAX_KIDS} is the most", finer(g)));
            }
        }
    }
    let zone = &dags[0];
    match zone.top_group.map(|t| zone.groups[t].error) {
        Some(e) if e > 72.0 => Err(format!("the zone's last group is {e} m wrong; 72 m is the most")),
        None if !zone.groups.is_empty() || !batches.is_empty() => Err("the zone has no last group".into()),
        _ => Ok(()),
    }
}

/// Sees to it that the streamer finds a home for every model and for every batch that ends far
/// away: a group of the zone round all of it, coarse enough, with fewer than `MAX_KIDS` finer
/// ones. There are few large groups left far away, so some are made wider. That costs next to
/// nothing, since they are loaded from kilometres away as it is.
///
/// If all that are coarse enough are full, holders are added: groups with nothing to see that
/// take one place and offer many. Only where that can't be done is a finer group kept for
/// longer. That is costly, as all groups above it must then be kept for longer too.
///
/// A small thing that fades goes a little early when there is no room, rather than have a
/// group kept for longer. Those come back: the model, and its errors before and after.
fn make_room(
    dag: &mut Dag,
    batches: &[Batch],
    built: &[Built],
    names: &[&str],
) -> Result<Vec<(usize, f32, f32)>> {
    let before: Vec<_> = dag.groups.iter().map(|g| (g.error, g.sphere)).collect();
    if let Ok((early, 0)) = find_room(dag, batches, built, names, Hold::Not) {
        return Ok(early);
    }
    let kids: Vec<usize> = dag.groups.iter().map(|g| g.vanished.len()).collect();
    let back = |dag: &mut Dag| {
        dag.groups.truncate(before.len());
        for ((g, &(error, sphere)), &kids) in dag.groups.iter_mut().zip(&before).zip(&kids) {
            (g.error, g.sphere) = (error, sphere);
            g.vanished.truncate(kids);
        }
    };
    back(dag);
    let crowded = names.len() > MANY_SHAPES;
    let many = match find_room(dag, batches, built, names, Hold::Once) {
        Ok((early, n)) if n == 0 || !crowded => return Ok(early),
        Ok((_, n)) => n,
        Err(e) if !crowded => return Err(e),
        Err(_) => usize::MAX,
    };
    back(dag);
    match find_room(dag, batches, built, names, Hold::Twice) {
        Ok((early, n)) if n <= many => return Ok(early),
        Err(e) if many == usize::MAX => return Err(e),
        _ => back(dag),
    }
    Ok(find_room(dag, batches, built, names, Hold::Once)?.0)
}

/// Whether models hang from holders, and holders from holders: then one place of a coarse group serves some 500 models
/// instead of 24. Only a city of 15,000 shapes needs the second.
#[derive(Clone, Copy, PartialEq)]
enum Hold {
    Not,
    Once,
    Twice,
}

/// What `make_room` returns, and how many groups had to be kept for longer.
type Room = (Vec<(usize, f32, f32)>, usize);

fn find_room(
    dag: &mut Dag,
    batches: &[Batch],
    built: &[Built],
    names: &[&str],
    hold: Hold,
) -> Result<Room> {
    let with_holders = hold != Hold::Not;
    use stream::meta::BAND;
    let n = dag.groups.len();
    let mut coarser: Vec<Vec<usize>> = vec![vec![]; n];
    let mut taken = vec![0usize; n];
    for (q, g) in dag.groups.iter().enumerate() {
        let from = g.clusters.iter().filter(|c| c.source != NONE).map(|c| c.source as usize);
        let mut from: Vec<usize> = from.chain(g.vanished.iter().copied()).collect();
        from.sort_unstable();
        from.dedup();
        taken[q] = from.len();
        for f in from {
            coarser[f].push(q);
        }
    }
    let of_sphere = |s: &[f64; 4]| {
        let c = DVec3::new(s[0], s[1], s[2]);
        (c - DVec3::splat(s[3]), c + DVec3::splat(s[3]))
    };
    // One place is needed for each model with a last group, and for each batch that fades and
    // places only models without one. Other batches hang from their models.
    struct Want {
        min: DVec3,
        max: DVec3,
        /// Largest error of its batches, and the least it can be brought down to.
        error: f32,
        least: f32,
        fading: Vec<usize>,
        model: Option<usize>,
        scale: f32,
    }
    let mut wanted: Vec<Want> = vec![];
    let mut of_model: Vec<Option<usize>> = vec![None; built.len()];
    for (i, g) in dag.groups.iter().enumerate() {
        let Some(b) = g.batch else { continue };
        let (min, max) = of_sphere(&g.sphere);
        let fades = batches[b].fades;
        let fading = if fades { vec![i] } else { vec![] };
        let least = if fades { 0.0 } else { g.error };
        let new = |model| Want { min, max, error: g.error, least, fading: fading.clone(), model, scale: 0.0 };
        let mut hangs = false;
        for run in &batches[b].runs {
            let m = run.model as usize - 1;
            if built[m].dag.top_group.is_none() {
                continue;
            }
            hangs = true;
            let at = *of_model[m].get_or_insert_with(|| {
                wanted.push(new(Some(m)));
                wanted.len() - 1
            });
            let w = &mut wanted[at];
            (w.min, w.max) = (w.min.min(min), w.max.max(max));
            (w.error, w.least) = (w.error.max(g.error), w.least.max(least));
            if fades && !w.fading.contains(&i) {
                w.fading.push(i);
            }
            let list = &batches[b].instances[run.first as usize..(run.first + run.count) as usize];
            let sizes = list.iter().flat_map(|i| i.scale).map(|h| half::decode(h).abs());
            w.scale = sizes.fold(w.scale, f32::max);
        }
        if fades && !hangs {
            wanted.push(new(None));
        }
    }
    for w in &mut wanted {
        if let Some(m) = w.model {
            let d = &built[m].dag;
            let own = d.groups.iter().map(|g| g.error).filter(|e| *e != format::NEVER);
            let own = own.fold(built[m].sketched, f32::max) * w.scale;
            (w.error, w.least) = (w.error.max(own), w.least.max(own));
        }
    }
    if hold == Hold::Not && std::env::var_os("COOK_TRACE").is_some() {
        let mut errors = std::collections::BTreeMap::<i32, usize>::new();
        for w in &wanted {
            *errors.entry(w.error.max(1e-3).log2().ceil() as i32).or_default() += 1;
        }
        let told: Vec<String> = errors.iter().map(|(e, n)| format!("{n} to {:.3} m", 2f32.powi(*e))).collect();
        eprintln!("cook: a place for errors: {}", told.join(", "));
    }
    // The largest first: the rest have more to choose from.
    wanted.sort_by(|a, b| b.error.total_cmp(&a.error).then(a.model.cmp(&b.model)).then(a.fading.cmp(&b.fading)));
    let top = (0..n).filter(|&q| dag.groups[q].batch.is_none() && coarser[q].is_empty());
    let top = top.max_by(|&a, &b| dag.groups[a].error.total_cmp(&dag.groups[b].error));
    let most = top.map_or(0.0, |t| dag.groups[t].error.max(35.9));
    // What the groups above `q` need, from the bottom up, if it gets this error. A coarser
    // group always comes later in the list, so each is looked at once, with its final need.
    let raise = |groups: &[GroupOut], coarser: &[Vec<usize>], q: usize, error: f32| -> Option<Vec<(usize, f32)>> {
        let mut out = vec![];
        let mut open = std::collections::BTreeMap::from([(q, error)]);
        while let Some((q, error)) = open.pop_first() {
            if error > most {
                return None;
            }
            for &up in &coarser[q] {
                let need = error * 2.0002;
                if groups[up].error < need {
                    let e = open.entry(up).or_insert(need);
                    *e = e.max(need);
                }
            }
            out.push((q, error));
        }
        Some(out)
    };
    let (mut early, mut longer) = (vec![], FxHashSet::<usize>::default());
    let mut points: FxHashSet<u64> = Default::default();
    if with_holders {
        let finest = dag.groups.iter().flat_map(|g| &g.clusters).filter(|c| c.source == NONE);
        points.extend(finest.flat_map(|c| &c.verts).map(|v| pos_key(v.pos)));
    }
    // The holders, and how many each has.
    let mut holders: Vec<(usize, usize)> = vec![];
    // The same for those that hold holders.
    let mut twice: Vec<(usize, usize)> = vec![];
    let asks: Vec<(f32, DVec3, DVec3)> = wanted.iter().filter(|w| w.model.is_some()).map(|w| (w.error, w.min, w.max)).collect();
    let (count, models) = (wanted.len(), wanted.iter().filter(|w| w.model.is_some()).count());
    for w in wanted {
        let (min, max) = (w.min, w.max);
        let wider = |g: &GroupOut| {
            let c = DVec3::new(g.sphere[0], g.sphere[1], g.sphere[2]);
            (max - c).max(c - min).max_element() * 1.0001 + 1e-3
        };
        let widen = |dag: &mut Dag, coarser: &[Vec<usize>], home: usize| {
            dag.groups[home].sphere[3] = dag.groups[home].sphere[3].max(wider(&dag.groups[home]));
            enclose(dag, coarser, home);
        };
        // What a group must have for its finer one, and the streamer's own margin for models.
        let margin = if w.model.is_some() { 1.011 / BAND } else { 1.0 } * 1.0001 / BAND;
        let mut need = w.error * margin;
        let room = (0..n).filter(|&q| dag.groups[q].batch.is_none() && taken[q] + 2 < MAX_KIDS);
        let room = room.chain(holders.iter().filter(|h| h.1 < HOLDER_ROOM).map(|h| h.0));
        let largest = room.map(|q| dag.groups[q].error).fold(0.0, f32::max);
        if largest < need && w.error < LANDMARK {
            let error = largest * 0.999 / margin;
            if error >= w.least && error > w.error * 0.4 {
                for &i in &w.fading {
                    dag.groups[i].error = dag.groups[i].error.min(error);
                }
                if let Some(m) = w.model {
                    early.push((m, w.error, error));
                }
                need = error * margin;
            }
        }
        // Some room is left over, since the streamer may choose another than this one.
        let mut homes: Vec<(f64, f32, usize)> = (0..n)
            .filter(|&q| dag.groups[q].batch.is_none() && taken[q] + 2 < MAX_KIDS)
            .map(|q| {
                let g = &dag.groups[q];
                // How much further away it is loaded from than now, as a share.
                let reach = |e: f32| (e * K_OVER_LIMIT) as f64;
                let far = reach(g.error.max(need)) + wider(g).max(g.sphere[3]);
                (far / (reach(g.error) + g.sphere[3]), g.error, q)
            })
            .collect();
        homes.sort_unstable_by(|a, b| {
            a.0.total_cmp(&b.0).then(a.1.total_cmp(&b.1)).then(a.2.cmp(&b.2))
        });
        // The last places of a group are for holders, or there would be none left to hang them from.
        let direct = homes.iter().find(|h| h.1 >= need && taken[h.2] + HOLDER_PLACES < MAX_KIDS);
        if let Some(&h) = direct.filter(|_| with_holders) {
            homes = vec![h];
        } else if with_holders {
            let has_room = |&&mut (h, n): &&mut (usize, usize)| {
                n < HOLDER_ROOM && (need..need * 1.5).contains(&dag.groups[h].error)
            };
            if let Some((h, n)) = holders.iter_mut().find(has_room) {
                *n += 1;
                widen(dag, &coarser, *h);
                continue;
            }
            let mut add = |dag: &mut Dag, coarser: &mut Vec<Vec<usize>>, above: usize, error: f32| {
                let h = dag.groups.len();
                let middle = (min + max) / 2.0;
                // Its corner must not be a point of the land, since that may move.
                let mut spot = dag.grid.encode(middle);
                while !points.insert(pos_key(spot)) {
                    spot[1] = (spot[1] + 1) % format::point::COORD_MAX;
                }
                let mut holder = holder(&dag.groups[above], error, spot, [middle.x, middle.y, middle.z, 0.0]);
                holder.sphere[3] = wider(&holder);
                dag.groups.push(holder);
                dag.groups[above].vanished.push(h);
                coarser.push(vec![above]);
                widen(dag, coarser, h);
                h
            };
            // The format asks for twice the error of all that hangs from something.
            let above = need * 2.0002;
            if hold == Hold::Twice {
                let has_room = |(h, n): &&mut (usize, usize)| *n < HOLDER_ROOM && (above..above * 1.5).contains(&dag.groups[*h].error);
                let found = twice.iter_mut().find(has_room).map(|(h, n)| {
                    *n += 1;
                    *h
                });
                let far = above * 2.0002;
                let found = found.or_else(|| {
                    // The zone's last group may be kept for a little longer, that costs next to nothing.
                    let last = |h: &&(f64, f32, usize)| far <= most && coarser[h.2].is_empty();
                    let home = homes.iter().find(|h| h.1 >= far).or_else(|| homes.iter().find(last))?.2;
                    if dag.groups[home].error < far {
                        longer.insert(home);
                        dag.groups[home].error = far;
                    }
                    let h = add(dag, &mut coarser, home, above);
                    taken[home] += 1;
                    twice.push((h, 1));
                    Some(h)
                });
                if let Some(q) = found {
                    let h = add(dag, &mut coarser, q, need);
                    holders.push((h, 1));
                    continue;
                }
            }
            let last = |h: &&(f64, f32, usize)| hold == Hold::Twice && above <= most && coarser[h.2].is_empty();
            if let Some(&(_, error, q)) = homes.iter().find(|h| h.1 >= above).or_else(|| homes.iter().find(last)) {
                if error < above {
                    longer.insert(q);
                    dag.groups[q].error = above;
                }
                let h = add(dag, &mut coarser, q, need);
                taken[q] += 1;
                holders.push((h, 1));
                continue;
            }
        }
        // The best one that can be raised: going up from all of them would take too long.
        let home = homes.into_iter().find_map(|(_, error, q)| {
            let up = if error >= need { vec![] } else { raise(&dag.groups, &coarser, q, need)? };
            Some((q, up))
        });
        let Some((home, up)) = home else {
            let last = top.map_or(0.0, |t| dag.groups[t].error);
            return Err(format!(
                "no group of the zone has room for {}, which is drawn up to an error of {} m; \
                 the zone's last group has {last} m. {models} models and {} batches that fade need \
                 a place each: merge small ones into fewer, or let more of them leave early",
                w.model.map_or("a batch".into(), |m| format!("model {m} ({})", names[m])),
                w.error,
                count - models
            ));
        };
        for (q, error) in up {
            longer.insert(q);
            dag.groups[q].error = dag.groups[q].error.max(error);
        }
        taken[home] += 1;
        widen(dag, &coarser, home);
    }
    if with_holders && std::env::var_os("COOK_TRACE").is_some() {
        let left = [false, true].map(|small_first| left_over(dag, &asks, small_first));
        eprintln!("cook: if the streamer goes by itself, {} find no home when the large come first, {} when the small do", left[0], left[1]);
        let free = (0..n).filter(|&q| dag.groups[q].batch.is_none()).map(|q| (MAX_KIDS - HOLDER_PLACES).saturating_sub(taken[q])).sum::<usize>();
        eprintln!("cook: {models} models and {} batches hang from {n} groups of the zone, {} of them by {} holders, and those by {} more; {free} places are left beside those for holders, {} groups are kept for longer", count - models, holders.iter().map(|h| h.1).sum::<usize>(), holders.len(), twice.len(), longer.len());
    }
    Ok((early, longer.len()))
}

/// How many models would find no home if each took the finest group that will do, as `stream::real` lets them.
fn left_over(dag: &Dag, asks: &[(f32, DVec3, DVec3)], small_first: bool) -> usize {
    use stream::meta::BAND;
    let mut homes: Vec<(f32, DVec3, f64, usize)> = dag.groups.iter().filter(|g| g.batch.is_none()).map(|g| {
        let from = g.clusters.iter().filter(|c| c.source != NONE).map(|c| c.source as usize);
        let kids: FxHashSet<usize> = from.chain(g.vanished.iter().copied()).collect();
        (g.error, DVec3::new(g.sphere[0], g.sphere[1], g.sphere[2]), g.sphere[3], kids.len())
    }).collect();
    homes.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut left = 0;
    let mut one = |&(error, min, max): &(f32, DVec3, DVec3)| {
        let from = homes.partition_point(|h| h.0 * BAND < error * 1.01 / BAND);
        let home = homes[from..].iter_mut().find(|h| h.3 < MAX_KIDS && (max - h.1).max(h.1 - min).max_element() <= h.2);
        match home {
            Some(h) => h.3 += 1,
            None => left += 1,
        }
    };
    if small_first { asks.iter().rev().for_each(&mut one) } else { asks.iter().for_each(&mut one) }
    left
}

/// How many a holder takes. The streamer may choose another home than the cook, so some places
/// stay free.
const HOLDER_ROOM: usize = MAX_KIDS * 3 / 4;
/// How many places of each group are kept for holders.
const HOLDER_PLACES: usize = 16;

/// A group that others can hang from: one triangle with all corners in one place. It vanishes
/// into `above`.
fn holder(above: &GroupOut, error: f32, pos: [u32; 3], sphere: [f64; 4]) -> GroupOut {
    let like = above.clusters.iter().find(|c| !c.crown).unwrap_or(&above.clusters[0]);
    let verts = vec![Vert { pos, near: NONE, ..like.verts[0] }];
    let cluster = Cluster {
        verts: verts.clone(),
        tris: vec![[0; 3]],
        source: NONE,
        source_error: 0.0,
        source_sphere: [0.0; 4],
        own_error: 0.0,
        leaves: vec![],
        crown: false,
        fine: false,
        ..like.clone()
    };
    GroupOut {
        clusters: vec![cluster],
        targets: vec![verts],
        error,
        own_error: 0.0,
        sphere,
        batch: None,
        vanished: vec![],
    }
}

/// Makes everything above a group wide enough to be round it again.
fn enclose(dag: &mut Dag, coarser: &[Vec<usize>], group: usize) {
    let mut open = vec![group];
    while let Some(q) = open.pop() {
        let s = dag.groups[q].sphere;
        for &up in &coarser[q] {
            let u = &mut dag.groups[up].sphere;
            let apart = DVec3::new(s[0] - u[0], s[1] - u[1], s[2] - u[2]).length();
            if apart + s[3] > u[3] {
                u[3] = (apart + s[3]) * 1.00001 + 1e-3;
                open.push(up);
            }
        }
    }
}

/// The eight corners of a box.
pub fn corners(min: Vec3, max: Vec3) -> [Vec3; 8] {
    std::array::from_fn(|k| {
        let pick = |i: usize| if (k >> i) & 1 == 0 { min[i] } else { max[i] };
        Vec3::new(pick(0), pick(1), pick(2))
    })
}

/// Box of everything that stands still.
pub(crate) fn still_bounds(all: &[Set], src: &[Source]) -> (Vec3, Vec3) {
    let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
    for s in all.iter().filter(|s| s.mover.is_none()) {
        let m = &src[s.mesh];
        for p in &s.list {
            for c in corners(m.min, m.max) {
                let c = p.to.transform_point3(c);
                min = min.min(c);
                max = max.max(c);
            }
        }
    }
    (min, max)
}

/// Says where a zone's own shape is open at the line round its land. Its last shape may then go without that line, which
/// the proof can't tell from a fault, so whoever cooks it has to see that.
/// Names the place where the last shape is further off than allowed, and the piece of the zone that is there.
fn far_told(left: &crate::dag::FarLeft, body: &[&Set], src: &[Source], json: &crate::wspack::Json) -> String {
    let at = Vec3::from(left.at.map(|v| v as f32));
    let near = |s: &&Set| {
        let mesh = &src[s.mesh];
        let one = |p: &Placement| mesh.pos.iter().map(|v| p.to.transform_point3(*v).distance_squared(at)).fold(f32::MAX, f32::min);
        s.list.iter().map(one).fold(f32::MAX, f32::min)
    };
    let piece = body.par_iter().map(|s| (near(s), s.mesh)).min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    let piece = piece.map_or("nothing", |p| json.meshes[p.1].name.as_str());
    let how = if left.line { format!("its two sides part at the line at {HALF_LAND} m") } else { "that place is left behind".into() };
    format!("THE LAST SHAPE IS TOO FAR OFF: {:.2} times what is allowed, at {:.1?}, piece '{piece}': {how}", left.times, left.at)
}

fn holes_told(zone: &str, holes: &[(&'static str, f64, f64)]) -> Vec<String> {
    if holes.is_empty() {
        return vec![];
    }
    let long: f64 = holes.iter().map(|h| h.2 - h.1).sum();
    let mut list: Vec<String> = holes.iter().take(12).map(|(side, a, b)| format!("{side} from {a:.1} to {b:.1} m ({:.1} m)", b - a)).collect();
    if holes.len() > 12 {
        list.push(format!("and {} more", holes.len() - 12));
    }
    vec![format!(
        "{zone}: the pack's own shape has no edge along {long:.1} m of the line at {HALF_LAND} m, so its last shape may go without that line: {}",
        list.join(", ")
    )]
}

/// Metres from the middle of a zone's cell to its sides.
pub const HALF_CELL: f64 = stream::pos::PITCH as f64 / 2.0;
/// And to where its own land ends and the road ring begins.
pub const HALF_LAND: f64 = 250.0;

/// Metres. What moves and is this large never fades early.
const LANDMARK: f32 = 16.0;

/// Makes one model of all that a mover carries. A ship is made of dozens of parts, and as
/// models of their own each would need a place in the zone's last group, load alone, and
/// fade alone. Comes with the parts of each model, or none if it is a set as it was.
fn whole_movers<'a>(models: &[&'a Set], src: &[Source]) -> (Vec<Set>, Vec<Vec<&'a Set>>) {
    // Many copies of something small stay copies.
    let joins = |s: &Set| {
        let n = s.list.len();
        s.mover.is_some() && s.kind != Kind::Plant && (n <= 4 || n * src[s.mesh].tris.len() <= 20_000)
    };
    let size = |s: &Set| {
        let half = (src[s.mesh].max - src[s.mesh].min).length();
        s.list.iter().map(|p| scales(p).max_element() * half).fold(0.0, f32::max)
    };
    let mut out: Vec<Set> = Vec::new();
    let mut parts: Vec<Vec<&Set>> = Vec::new();
    let mut of: FxHashMap<(Option<usize>, usize), usize> = FxHashMap::default();
    for s in models {
        if joins(s)
            && let Some(&at) = of.get(&(s.mover, s.space))
        {
            parts[at].push(s);
            continue;
        }
        if joins(s) {
            of.insert((s.mover, s.space), out.len());
            parts.push(vec![s]);
        } else {
            parts.push(vec![]);
        }
        out.push((*s).clone());
    }
    for (s, parts) in out.iter_mut().zip(&mut parts) {
        match parts.len() {
            0 => {}
            1 => parts.clear(),
            _ => {
                // Named after its largest part.
                let largest = parts.iter().max_by(|a, b| size(a).total_cmp(&size(b)));
                let of = largest.map_or(&*s, |l| *l).clone();
                let list = vec![Placement { to: Affine3A::IDENTITY, tint: Vec4::ONE }];
                *s = Set { kind: Kind::Static, list, ..of };
            }
        }
    }
    (out, parts)
}

/// Things that leave and stand only once or a few times. Each would be a model with groups, a batch and a page of its own
/// for a handful of triangles. So those that leave at about the same distance and stand in the same block of the zone
/// become one shape with all their materials, which leaves as a whole.
///
/// A block takes the settings of its widest thing. So whatever a finished block still asks for has to be the same in all its
/// things, by the key below, or be worked out from all of them, like where it leaves and `rounder`. Neither is needed for
/// `firm`, `low` and `full_sun`, which are only ever asked of the things themselves, and `starts`, which nothing that leaves has.
struct Few {
    /// Each thing as often as it stands.
    single: Vec<Set>,
    /// The new models, and which things each is made of.
    blocks: Vec<(Set, Vec<usize>)>,
    /// Sets that they came from, by their address.
    taken: FxHashSet<*const Set>,
    things: usize,
    /// Triangles before, and those that copies had saved.
    triangles: [usize; 2],
}

/// Whether its rectangles are stored as numbers: it stands once, where its points say, and leaves before a coarser form
/// would show.
fn in_numbers(s: &Set, json: &crate::wspack::Json) -> bool {
    json.meshes[s.mesh].panels.is_some() && s.leave.is_some() && s.mover.is_none() && s.list.len() == 1
}
impl Few {
    /// What is so many times as wide as its block stays a model of its own.
    const WIDE: f32 = 1.5;
    /// So many triangles of a second or third copy cost about what a model does that nobody else shares: its groups, its
    /// batch, and the room it leaves empty in its page.
    const WORTH: usize = 96;
    /// The same with more than `MANY_SHAPES` of them, where pages are what is short: a model takes two of its own for each
    /// of its steps, and a page holds 400 triangles.
    const WORTH_OF_MANY: usize = 600;
    /// But only what stands so often at most. What stands more often lies in as many blocks of its own as it has places,
    /// if it leaves early and its blocks are small: 5,879 blocks with 26 triangles each in one city.
    const FEW_OF_MANY: usize = 4;
    /// The share of the distance at which they leave that a block is wide, and how wide it is at least and at most.
    const BLOCK: [f32; 3] = [0.4, 16.0, 128.0];
    /// A model ends in one group however far it has to be simplified for that, and then needs a place under one as coarse.
    /// So a block has no more triangles than such a group holds without that.
    const MOST: usize = 6_000;
    /// What is gone this near stays alone, in metres. A block goes whole within half a metre, and so close by that is seen: a
    /// table and its stools stood there from one step to the next. Alone, each takes the way that its author gave it. Only with
    /// `Options::single`: without that each of them would take two pages where one does.
    const NEAR: f32 = 33.0;
    /// Things that leave at distances no further apart than this go together, with the last.
    const STEP: f32 = 1.4;

    /// Which step of distance a thing belongs to that is gone at `gone`, and how wide its blocks are.
    fn block(gone: f32) -> (i32, f32) {
        let step = (gone.max(1.0).ln() / Self::STEP.ln()).ceil() as i32;
        (step, (Self::STEP.powi(step) * Self::BLOCK[0]).clamp(Self::BLOCK[1], Self::BLOCK[2]))
    }

    fn find(models: &[&Set], src: &[Source], json: &crate::wspack::Json, single: bool, stands: impl Fn(&Set) -> bool) -> Self {
        // A shader that asks where its thing stands would get another answer.
        let asks: Vec<bool> = json.materials.iter().map(|m| {
            let code = m.surface.as_ref().map(|s| json.shaders[s.shader].wgsl.as_str());
            code.is_some_and(|c| c.contains(".origin") || c.contains(".seed"))
        }).collect();
        let many = models.iter().filter(|s| s.leave.is_some()).count() > MANY_SHAPES;
        let (worth, often) = if many { (Self::WORTH_OF_MANY, Self::FEW_OF_MANY) } else { (Self::WORTH, usize::MAX) };
        let off = std::env::var_os("COOK_ALONE").is_some(); // (for a test of what it brings)
        // The page pairs a stand-in with what it stands for by their place, and a block stands elsewhere.
        let taken_over: FxHashSet<_> = models.iter().filter(|s| s.starts.is_some()).flat_map(|s| s.list.iter().map(|p| place_key(s.space, &p.to))).collect();
        let alone = |s: &Set| {
            if off {
                return true;
            }
            let half = (src[s.mesh].max - src[s.mesh].min).length() / 2.0;
            let wide = s.list.iter().map(|p| scales(p).max_element() * half * 2.0).fold(0.0, f32::max);
            s.mover.is_some() || s.kind != Kind::Static || s.far != Far::None || s.leave.is_none_or(|l| single && l[1] <= Self::NEAR) || s.diameter > 0.0
                || s.hidden || s.small || s.hangs || s.cards || json.meshes[s.mesh].leaves.is_some()
                // (leaves that came as numbers bring their own steps, which a block made of several things couldn't keep)
                || json.meshes[s.mesh].foliage.is_some()
                || in_numbers(s, json)
                || asks[s.material] || matches!(json.materials[s.material].alpha, Alpha::Blend | Alpha::Add)
                || wide > Self::block(s.leave.map_or(0.0, |l| l[1])).1 * Self::WIDE || s.list.is_empty()
                || (s.list.len() - 1) * src[s.mesh].tris.len() > worth || s.list.len() > often
                || s.list.iter().any(|p| taken_over.contains(&place_key(s.space, &p.to)))
                || stands(s)
        };
        let glows = |s: &Set| json.materials[s.material].standard.as_ref().is_some_and(|m| m.emissive != [0.0; 3]);
        let mut few = Self { single: vec![], blocks: vec![], taken: Default::default(), things: 0, triangles: [0; 2] };
        let mut by: BTreeMap<_, Vec<usize>> = BTreeMap::new();
        let middle = |s: &Set, p: &Placement| p.to.transform_point3((src[s.mesh].min + src[s.mesh].max) / 2.0);
        for s in models.iter().filter(|s| !alone(s)) {
            let leave = s.leave.expect("asked above");
            let (step, wide) = Self::block(leave[1]);
            for p in &s.list {
                let cell = (middle(s, p) / wide).floor().as_ivec3().to_array();
                // The furthest of all `loads` would do too, but everything around it would be loaded as far.
                let loads = s.loads.map_or(0, f32::to_bits);
                let key = (s.space, step, [s.shade, s.casts, s.soft, s.own_light, src[s.mesh].flat, glows(s)], loads, cell);
                by.entry(key).or_default().push(few.single.len());
                few.single.push(Set { list: vec![p.clone()], ..(*s).clone() });
            }
            few.taken.insert(std::ptr::from_ref(*s));
            few.things += 1;
            few.triangles[0] += src[s.mesh].tris.len();
            few.triangles[1] += (s.list.len() - 1) * src[s.mesh].tris.len();
        }
        // Halved along its longest side until it isn't too full.
        let mut left: Vec<Vec<usize>> = by.into_values().rev().collect();
        while let Some(mut list) = left.pop() {
            let tris = |i: &usize| src[few.single[*i].mesh].tris.len();
            if list.len() > 1 && list.iter().map(tris).sum::<usize>() > Self::MOST {
                let at = |i: &usize| middle(&few.single[*i], &few.single[*i].list[0]);
                let low = list.iter().map(at).reduce(Vec3::min).expect("a thing");
                let long = (list.iter().map(at).reduce(Vec3::max).expect("a thing") - low).max_position();
                list.sort_by(|a, b| at(a)[long].total_cmp(&at(b)[long]).then(a.cmp(b)));
                let half = list.iter().map(tris).sum::<usize>() / 2;
                let mut sum = 0;
                let cut = list.iter().position(|i| { sum += tris(i); sum > half }).unwrap_or(0).clamp(1, list.len() - 1);
                left.push(list.split_off(cut));
                left.push(list);
                continue;
            }
            let places = || list.iter().map(|&i| (&few.single[i], &few.single[i].list[0]));
            let all = || places().flat_map(|(s, p)| corners(src[s.mesh].min, src[s.mesh].max).into_iter().map(|c| p.to.transform_point3(c)));
            let (low, high) = (all().reduce(Vec3::min).expect("a thing"), all().reduce(Vec3::max).expect("a thing"));
            let at = ((low + high) / 2.0).round();
            // None goes earlier than it did alone. They go together: shrinking, a block would tear its things apart.
            let far = places().map(|(_, p)| Vec3::from(p.to.translation)).map(|p| p.distance(at)).fold(0.0, f32::max);
            // Named after its widest thing, for `seen_leaving` judges a model by the width of its mesh.
            let wide = |i: usize| (src[few.single[i].mesh].max - src[few.single[i].mesh].min).max_element() * scales(&few.single[i].list[0]).max_element();
            let of = &few.single[*list.iter().max_by(|a, b| wide(**a).total_cmp(&wide(**b))).expect("a thing")];
            let gone = places().map(|(s, _)| s.leave.expect("asked above")[1]).fold(0.0, f32::max) + far;
            let one = Placement { to: Affine3A::from_translation(at), tint: Vec4::ONE };
            // Counted from the edge of the block's box, so each of its things still gets its metres. But `gone` is counted
            // from the middle, and what isn't loaded isn't drawn.
            let loads = of.loads.map(|l| l.max(gone));
            // It gets coarser as late as any of them asks. In the key this made 8% more blocks in one city.
            let rounder = places().map(|(s, _)| s.rounder).fold(1.0, f32::max);
            few.blocks.push((Set { leave: Some([gone - 0.5, gone]), loads, rounder, list: vec![one], ..of.clone() }, list));
        }
        few
    }
    fn takes(&self, s: &Set) -> bool {
        self.taken.contains(&std::ptr::from_ref(s))
    }
    fn told(&self) -> String {
        format!(
            "{} things that leave and stand {} times in all are now {} blocks; {} triangles, {} of them were copies",
            self.things, self.single.len(), self.blocks.len(), self.triangles[0] + self.triangles[1], self.triangles[1]
        )
    }
}

/// How many batches place each model, the zone's own number 0 among them.
fn lists_of(batches: &[Batch], models: usize) -> Vec<usize> {
    let mut lists = vec![0; models];
    for b in batches {
        let of: FxHashSet<usize> = b.runs.iter().map(|r| r.model as usize).collect();
        of.into_iter().for_each(|m| lists[m] += 1);
    }
    lists
}

/// How many finer groups end in this one.
fn finer(g: &GroupOut) -> usize {
    let from: FxHashSet<u32> = g.clusters.iter().map(|c| c.source).filter(|s| *s != NONE).collect();
    from.len() + g.vanished.len()
}

/// Movers that carry the same thing, like the boat of a ride that has one at each gate, place one model.
/// Comes with the old numbers of the models that stay; 0 is the zone. Each list of copies is a finer group of its model, so
/// where one would get too many of them, the next movers place a second model of the same shape.
fn share_rides(dags: &mut Vec<Dag>, batches: &mut [Batch], rides: &[bool]) -> Vec<usize> {
    let mut lists = lists_of(batches, dags.len());
    let mut kept: Vec<usize> = Vec::new();
    let mut now = Vec::with_capacity(dags.len());
    for m in 0..dags.len() {
        let room = |k: usize| lists[k] + lists[m] + dags[k].top_group.map_or(0, |t| finer(&dags[k].groups[t])) <= MAX_KIDS;
        let same = kept.iter().position(|&k| rides[m] && rides[k] && room(k) && dags[m] == dags[k]);
        now.push(same.unwrap_or(kept.len()) as u16);
        match same {
            Some(k) => lists[kept[k]] += lists[m],
            None => kept.push(m),
        }
    }
    batches.iter_mut().flat_map(|b| &mut b.runs).for_each(|r| r.model = now[r.model as usize]);
    let mut m = 0;
    dags.retain(|_| {
        m += 1;
        kept.binary_search(&(m - 1)).is_ok()
    });
    kept
}

/// A placement list identifies a tree only if exactly one solid and one leaf
/// set share it. Never pair the many crowns on a town tree or independent roots.
fn tree_pairs(all: &[Set], src: &[Source], json: &crate::wspack::Json) -> Vec<Option<usize>> {
    let mut places: FxHashMap<_, Vec<usize>> = FxHashMap::default();
    for (i, s) in all.iter().enumerate() {
        if !matches!(s.kind, Kind::Tree | Kind::Static) || s.mover.is_some() || fades(s) || s.list.is_empty() {
            continue;
        }
        let key = (s.space, s.kind, s.list.len(), s.list[0].to.to_cols_array().map(f32::to_bits));
        places.entry(key).or_default().push(i);
    }
    let mut pairs = vec![None; all.len()];
    for group in places.values() {
        let [a, b] = group[..] else { continue };
        let leaves = |i: usize| json.meshes[all[i].mesh].leaves.is_some();
        if leaves(a) == leaves(b) {
            continue;
        }
        let (l, w) = if leaves(a) { (a, b) } else { (b, a) };
        let (c, t) = (&src[all[l].mesh], &src[all[w].mesh]);
        let h = t.max.y - t.min.y;
        if h <= 0.
            || c.min.y <= t.min.y
            || c.min.y >= t.max.y
            || c.max.y < t.max.y - 0.1 * h
            || !all[l].list.iter().zip(&all[w].list).all(|(p, q)| p.to == q.to && p.tint == q.tint)
        {
            continue;
        }
        pairs[l] = Some(w);
        pairs[w] = Some(l);
    }
    pairs
}

/// Cost integrated over distance through the 16 km guide. A cluster
/// is visible between its source's switch and its own group's switch.
/// A model page is shared by all the placements. After a join we can
/// estimate the incoming mesh. Later simplification with the land is unknown.
fn tree_cost(b: &Built, set: &Set, surfaces: &Surfaces) -> (f64, f64) {
    let stops = b.error.min(16.);
    let mut clusters = 0.;
    let mut pages = 0.;
    let n = set.list.len();
    let sizes: Vec<_> = set.list.iter().map(|p| scales(p).max_element()).collect();
    for g in &b.dag.groups {
        let mut from: Vec<_> = g.clusters.iter().map(|c| c.source_error).collect();
        from.sort_by(f32::total_cmp);
        for same in from.chunk_by(|a, b| a == b) {
            for s in &sizes {
                let span = (g.error * s).min(stops) - (same[0] * s).min(stops);
                clusters += span as f64 * same.len() as f64;
            }
        }
        // The nearer pages need their coarser parents too.
        pages += crate::pages::model_pages(g, surfaces) as f64 * (g.error * b.scale).min(stops) as f64;
    }
    pages += n.div_ceil(BATCH_INSTANCES) as f64 * stops as f64;
    if let Some(i) = b.dag.top_group {
        let top = &b.dag.groups[i];
        let verts: usize = top.clusters.iter().map(|c| c.verts.len()).sum();
        let folded = (n * verts)
            .div_ceil(format::MAX_CLUSTER_POINTS)
            .max((n * top.triangles()).div_ceil(format::MAX_CLUSTER_TRIANGLES));
        let span = (16. - stops) as f64;
        clusters += folded as f64 * span;
        pages += (b.merged * n).div_ceil(crate::dag::PAGE_ROOM) as f64 * span;
    }
    (clusters, pages)
}

/// Try a tree before partitioning the body. A failed fit leaves its stem
/// where it was, including the single trunks that belong to the ground.
fn trees(all: &[Set], baker: &mut Baker<'_>, options: &Options) -> (Vec<bool>, Vec<(usize, Built)>) {
    let src = baker.sources;
    let json = &baker.pack.json;
    let pairs = tree_pairs(all, src, json);
    let mut taken = vec![false; all.len()];
    let mut result = Vec::new();
    let one = [Placement { to: Affine3A::IDENTITY, tint: Vec4::ONE }];
    for (i, mate) in pairs.into_iter().enumerate() {
        let Some(j) = mate else { continue };
        let (c, w) = (&all[i], &all[j]);
        if json.meshes[c.mesh].leaves.is_none() {
            continue;
        }
        let (l, t) = (&src[c.mesh], &src[w.mesh]);
        let min = l.min.min(t.min);
        let max = l.max.max(t.max);
        let grid = Grid::fit(min, max);
        let build = |baker: &mut Baker<'_>, s: &Set, grid: Grid, leaf: bool| -> Result<_> {
            baker.crown_at = (s.list.len() == 1).then(|| s.list[0].to);
            let shape = baker.shape(&[(s, &one)], grid, false);
            baker.crown_at = None;
            let shape = shape?;
            let b = build_model(s, grid, &shape, &baker.surfaces, options, leaf, None)?;
            Ok((b, shape.0))
        };
        let Ok((mut crown, _)) = build(baker, c, Grid::fit(l.min, l.max), true) else { continue };
        if !crown.capped {
            continue;
        }
        let Ok((mut wood, mut stem)) = build(baker, w, Grid::fit(t.min, t.max), false) else { continue };
        let a = tree_cost(&crown, c, &baker.surfaces);
        let b = tree_cost(&wood, w, &baker.surfaces);
        // Fit in a common grid only after pricing both independent grids.
        if crown.dag.grid != grid {
            let Ok((new, _)) = build(baker, c, grid, true) else {
                continue;
            };
            if !new.capped {
                continue;
            }
            crown = new;
        }
        if wood.dag.grid != grid {
            let Ok((new, m)) = build(baker, w, grid, false) else {
                continue;
            };
            wood = new;
            stem = m;
        }
        let builder = Builder {
            grid,
            surfaces: &baker.surfaces,
            options,
            scale: crown.scale,
            squares: [None; 2],
            rim: Rim::default(),
            ground: None,
            few: false,
            hidden: true,
            plant: false,
            small: false,
            hangs: false,
            cards: false,
            lamps: None,
        };
        let Some(dag) = builder.tree(crown.dag, wood.dag, &stem, l.min.y as f64) else { continue };
        let g = &dag.groups[dag.top_group.unwrap()];
        let below = g.clusters.iter().map(|c| c.source_error).fold(0., f32::max);
        let scale = crown.scale;
        crown.error = crown.error.max(below * scale.max(half::decode(half::encode(scale))));
        crown.room = crate::dag::group_room(joins_at(crown.error)) * 3 / 4;
        crown.merged = g.clusters.iter().map(Cluster::bytes).sum();
        crown.batches =
            MAX_KIDS - g.clusters.iter().map(|c| c.source).collect::<std::collections::BTreeSet<_>>().len();
        crown.radius = (max - min).length() * 0.5 * scale;
        crown.height = (max - min).y * scale;
        crown.dag = dag;
        let price = tree_cost(&crown, c, &baker.surfaces);

        if price.0 >= a.0 + b.0 || price.1 >= a.1 + b.1 {
            continue;
        }
        taken[i] = true;
        taken[j] = true;
        result.push((i, crown));
    }
    (taken, result)
}

/// One of a kind, or so few and light that copies cost less than a model.
pub(crate) fn belongs_to_body(s: &Set, src: &Source, light: usize) -> bool {
    // Only a copy has a distance.
    if s.mover.is_some() || s.kind == Kind::Plant || s.far == Far::None || s.starts.is_some() {
        return false;
    }
    let (n, tris) = (s.list.len(), src.tris.len());
    let radius = (src.max - src.min).length() / 2.0;
    n < 3 || (n * tris < light && (s.kind == Kind::Static || large_rock(s, tris))) || (radius > 20.0 && n <= 8)
}

#[derive(Clone)]
struct Built {
    /// In a dry run, the error its coarsest real step would have at most, at scale 1. Else 0.
    sketched: f32,
    capped: bool,
    prelit: bool,
    dag: Dag,
    /// Largest scale among its placements.
    scale: f32,
    /// Metres of error, at the largest scale, that the coarsest form stands for.
    error: f32,
    /// Metres, at the largest scale.
    radius: f32,
    height: f32,
    /// Bytes of its coarsest form, and of such forms in one group of the zone.
    merged: usize,
    room: usize,
    /// Batches that may place it.
    batches: usize,
}

/// The step at which copies that merge at this error become part of the zone's shape.
fn joins_at(error: f32) -> u8 {
    (0..=LAST_TIER).find(|&t| tier_error(t + 1) * 1.0001 >= 2.0 * error).unwrap_or(LAST_TIER + 1)
}

/// A model that stands once has one known place, so its points can have the light of that place:
/// a crown of leaves, or a block that ends far away, such as the inside of a mountain.
fn lit_in_place(s: &Set, crown: bool) -> bool {
    s.list.len() == 1 && s.mover.is_none() && (crown || s.kind == Kind::Static && s.far == Far::None)
}

/// A stand-in whose shader makes its own light is asked for its paint where it stands, like the block whose place it takes.
/// Asked at the zone's middle it would have the lamps of another place, or none, and the house would change colour.
fn painted_in_place(s: &Set) -> bool {
    s.list.len() == 1 && s.mover.is_none() && s.kind == Kind::Static && s.starts.is_some() && s.own_light
}

/// Metres from its middle to its corners from which such a block stays whole until it ends.
/// Smaller things thin out one by one, as plants do.
const BLOCK: f32 = 10.0;

fn scales(p: &Placement) -> Vec3 {
    let m = Mat3::from(p.to.matrix3);
    Vec3::new(m.x_axis.length(), m.y_axis.length(), m.z_axis.length())
}

/// A detailed stone or wall, not the handful of triangles in a pebble.
fn large_rock(s: &Set, triangles: usize) -> bool {
    s.kind == Kind::Rock && s.far == Far::Auto && s.mover.is_none()
        && triangles > format::MAX_CLUSTER_TRIANGLES
}

/// Compare the whole approach. The number of zones in a band grows with
/// its area. After the first merged band assume a quarter as many triangles
/// per octave, the zone builder's one-triangle-per-area target.
fn rock_cost(b: &Built, set: &Set, surfaces: &Surfaces) -> [f64; 3] {
    let end = b.error.min(16.) as f64;
    let area = |d: f32| (d as f64).min(end).powi(2);
    let n = set.list.len();
    let mut clusters = 0.;
    let mut triangles = 0.;
    let mut pages = n.div_ceil(BATCH_INSTANCES) as f64 * end.powi(2);
    let sizes: Vec<_> = set.list.iter().map(|p| scales(p).max_element()).collect();
    for g in &b.dag.groups {
        for c in &g.clusters {
            let span: f64 = sizes.iter().map(|s| area(g.error * s) - area(c.source_error * s)).sum();
            clusters += span;
            triangles += span * c.tris.len() as f64;
        }
        pages += crate::pages::model_pages(g, surfaces) as f64 * area(g.error * b.scale);
    }
    if let Some(i) = b.dag.top_group {
        let g = &b.dag.groups[i];
        let verts: usize = g.clusters.iter().map(|c| c.verts.len()).sum();
        let folded = (n * verts).div_ceil(format::MAX_CLUSTER_POINTS)
            .max((n * g.triangles()).div_ceil(format::MAX_CLUSTER_TRIANGLES));
        let mut a = end;
        let mut share = 1.;
        while a > 0. && a < 16. {
            let next = (a * 2.).min(16.);
            let span = (next * next - a * a) * share;
            clusters += folded as f64 * span;
            triangles += (n * g.triangles()) as f64 * span;
            pages += (b.merged * n).div_ceil(crate::dag::PAGE_ROOM) as f64 * span;
            a = next;
            share *= 0.25;
        }
    }
    [clusters, triangles, pages]
}

/// Triangles that all copies of a shape together may have, for it to do without coarser steps, see `Options::single`. (At 20,000
/// a city drew 12 to 20 % more triangles at rest: posts and rails 200 m off, a box each, thousands of them in view.)
const SINGLE_TRIANGLES: usize = 5_000;

/// Whether these clusters take one page and no more. (An eighth is left over, for what the packing adds.)
fn fits_a_page(clusters: &[Cluster]) -> bool {
    clusters.iter().map(Cluster::room).sum::<usize>() <= crate::dag::PAGE_ROOM / 8 * 7
}

fn build_model(
    set: &Set,
    grid: Grid,
    (mesh, leaves): &(Mesh, Vec<Piece>),
    surfaces: &Surfaces,
    options: &Options,
    islands: bool,
    mut grown: Option<Dag>,
) -> Result<Built> {
    let scale = set.list.iter().map(|p| scales(p).max_element()).fold(0.0, f32::max);
    let merges = set.mover.is_none() && !fades(set);
    // Errors are counted at the largest size, so that tiers mean the same as the zone's.
    let builder = Builder { grid, surfaces, options, scale, squares: [None; 2], rim: Default::default(), ground: None, few: fades(set) && set.list.len() <= 16, hidden: set.hidden, plant: false, small: set.small, hangs: set.hangs, cards: set.cards, lamps: None };
    let mut finest = builder.finest(mesh);
    finest.extend(clusterize_leaves(leaves.clone()));
    let points = mesh.verts.iter().chain(leaves.iter().flat_map(|p| &p.verts)).map(|v| grid.decode(v.pos));
    let (min, max) = points.fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), p| (a.min(p), b.max(p)));
    let size = if min.x > max.x { DVec3::ZERO } else { max - min };
    let (radius, height) = ((size.length() / 2.0) as f32 * scale, size.y as f32 * scale);
    let mut last = if merges {
        BAKED_STEP - 1
    } else if fades(set) {
        // Steps that begin where the last copy is gone would never be drawn, and a model needs
        // a place under a group as coarse as its last step. The smallest copy takes each step
        // first. One step is left over, for when the streamer has to save. How far it is loaded
        // doesn't count here: with steps up to there a phone, which takes each step far sooner,
        // showed heaps without half of their planks where it should show them whole.
        let gone = set.leave.map_or_else(|| gone_after(radius, height), |l| l[1]) / K_OVER_LIMIT;
        let least = set.list.iter().map(|p| scales(p).min_element()).fold(scale, f32::min);
        // What step `s` makes is drawn from an error of `tier_error(s + 1)` on.
        let drawn = |s: &u8| tier_error(*s + 1) * set.rounder * least < gone * scale;
        (1..LAST_TIER - 2).find(|s| !drawn(s)).unwrap_or(LAST_TIER - 2)
    } else {
        LAST_TIER - 2
    };
    // Spend the former wait between the final model morph and its handover
    // on one more simplification. Baked corners only appear outside live reach.
    if large_rock(set, mesh.tris.len()) && !islands {
        last = BAKED_STEP;
    }
    let single = options.single && fades(set) && leaves.is_empty() && fits_a_page(&finest) && mesh.tris.len() * set.list.len() <= SINGLE_TRIANGLES;
    if single {
        last = 1;
    }
    let mut capped = false;
    let mut dag = 'fits: loop {
        if let Some(dag) = grown.take() {
            break dag;
        }
        let dag = builder.build(finest.clone(), vec![], vec![], if single { crate::dag::NO_STEP } else { last }, false)?;
        let left: usize = dag.top_group.map_or(0, |g| dag.groups[g].triangles());
        // Never hold a dense cloud until the shell when its own schedule
        // already makes it cheaper near the eye. A wide spray that has not
        // thinned yet can move straight from its original vertices.
        // Oversized models can run past the requested step just to fit a
        // group. Do not count such late reductions as early thinning.
        let thinned = !leaves.is_empty()
            && dag.groups.iter().any(|g| g.error * scale <= tier_error(BAKED_STEP - 1))
            && left < finest.iter().map(|c| c.tris.len()).sum::<usize>();
        if last == BAKED_STEP - 1 && islands && merges && !leaves.is_empty() && !thinned {
            for middle in [true, false] {
                let mut candidate = builder.whole_crown(finest.clone());
                if builder.cap_crown(&mut candidate, middle, f32::INFINITY) {
                    capped = true;
                    last = BAKED_STEP + 1;
                    break 'fits candidate;
                }
            }
        }
        // Try the shell only on expensive, independent tree crowns. A failed
        // fit returns to the unchanged merge and trim rules.
        if last == BAKED_STEP - 1 && merges && islands && left > 4 {
            if !thinned {
                // An open conifer gets separate, wider sprays before the solid shell.
                let mut mid = builder.build(finest.clone(), vec![], vec![], BAKED_STEP - 2, false)?;
                if builder.cap_crown(&mut mid, true, f32::INFINITY) {
                    capped = true;
                    last = BAKED_STEP + 1;
                    break mid;
                }
            }
            let mut crown = builder.build(finest.clone(), vec![], vec![], BAKED_STEP, false)?;
            // Ordinary strips slide over the last quarter of their range.
            // Even the smallest copy must be beyond the 240 m live cutout.
            let least = set.list.iter().map(|p| scales(p).max_element()).fold(scale, f32::min);
            let earliest = 0.321 / least.min(half::decode(half::encode(least)));
            if builder.cap_crown(&mut crown, false, earliest) {
                capped = true;
                last = BAKED_STEP + 1;
                break crown;
            }
        }
        if !merges || left * set.list.len() <= options.merged[0] || last >= 6 {
            break dag;
        }
        last += 1;
    };
    if merges && last >= BAKED_STEP && !capped {
        // What its copies need to look right at the distance where they merge: a handful of
        // triangles for each patch as large as the error.
        if min.x <= max.x {
            let patches = size.length() * scale as f64 / tier_error(last + 2) as f64;
            // Fewer triangles than its error allows would only make it merge further away.
            let limit = tier_error(last + 2) / 2.0005 / scale;
            let least = ((patches * patches * 0.5) as usize).max(8);
            let _ = (0..4).any(|k| builder.trim(&mut dag, least << (2 * k), limit));
        }
    }
    dag.later(set.rounder);
    let below = dag.top_group.map_or(0.0, |g| {
        let top = &dag.groups[g];
        let gone = top.vanished.iter().map(|&v| dag.groups[v].error);
        top.clusters.iter().map(|c| c.source_error).chain(gone).fold(0.0, f32::max)
    });
    // At least the band it was made for: a model that couldn't get simpler shouldn't be
    // merged in full right next to the camera.
    let error = if capped && dag.top_group.is_some_and(|g| dag.groups[g].triangles() <= 8) {
        below * scale.max(half::decode(half::encode(scale)))
    } else {
        (2.0002 * below * scale).max(tier_error(last + 1))
    };
    let merged = dag.top_group.map_or(0, |g| dag.groups[g].clusters.iter().map(Cluster::bytes).sum());
    let batches = MAX_KIDS
        - dag.top_group.map_or(0, |g| {
            let top = &dag.groups[g];
            let mut from: Vec<u32> = top.clusters.iter().map(|c| c.source).collect();
            from.sort_unstable();
            from.dedup();
            (from.len() + top.vanished.len()).min(MAX_KIDS - 1)
        });
    // Real shapes stay below it: in the finished quarter of a city two of five had no steps at all.
    let sketched = if options.places && fades(set) && last > 0 { tier_error(last) * set.rounder / scale } else { 0.0 };
    Ok(Built {
        sketched,
        capped,
        prelit: lit_in_place(set, islands),
        batches,
        merged,
        room: if merges { crate::dag::group_room(joins_at(error)) * 3 / 4 } else { usize::MAX },
        error,
        radius,
        height,
        dag,
        scale,
    })
}

/// The same shapes with a few triangles each, spread over all of it, where nobody but what leaves with distance wears them.
fn sketched(mut src: Vec<Source>, all: &[Set]) -> Vec<Source> {
    const FEW: usize = 24;
    let mut leaves = vec![true; src.len()];
    for s in all {
        leaves[s.mesh] &= s.leave.is_some() && s.far == Far::None && s.mover.is_none() && !belongs_to_body(s, &src[s.mesh], LIGHT_COPIES);
    }
    for (s, _) in src.iter_mut().zip(leaves).filter(|(s, leaves)| *leaves && s.leaf.is_none() && s.tris.len() > FEW) {
        let n = s.tris.len();
        s.tris = (0..FEW).map(|k| s.tris[k * n / FEW]).collect();
    }
    src
}

/// The shape of some things without their looks, which nobody asks for in [`places`]. They wear what `like` begins with.
fn bare_shape(list: &[(&Set, &[Placement])], src: &[Source], grid: Grid, like: &Mesh) -> Mesh {
    let corners = list.iter().flat_map(|(s, places)| places.iter().flat_map(move |p| {
        src[s.mesh].tris.iter().map(move |t| t.map(|i| {
            let at = p.to.transform_point3(src[s.mesh].pos[i as usize]);
            Vert { pos: grid.encode(at.as_dvec3()), near: NONE, ..like.verts[0] }
        }))
    }));
    Mesh::build(corners)
}

struct Placed {
    model: usize,
    instance: Instance,
    to: Affine3A,
    tint: Vec4,
    /// Its model's sphere, in the zone (or its mover's frame).
    sphere: [f64; 4],
}
/// Sun and sky on a copy, just above its top: is this spot in the open? `but`: a thing that throws no shade on it.
/// Second, whether no light at all comes there. Its top then mostly lies inside a neighbour while the rest of it may
/// stand in the open, so it has the mean light on its faces.
fn copy_light(set: &Set, p: &Placement, src: &Source, shadows: &Shade, but: Option<&Instead>, json: &crate::wspack::Json) -> ([f32; 2], bool) {
    if set.own_light {
        return ([1.0; 2], false);
    }
    let sun = json.spaces[set.space].sun.as_ref().map(|s| Vec3::from(s.dir));
    let (mid, top) = ((src.min + src.max) / 2.0, src.max.y);
    let half = (src.max - src.min) / 2.0;
    let spots = [(0.0, 0.0), (0.5, 0.0), (-0.5, 0.0), (0.0, 0.5), (0.0, -0.5)].map(|(x, z)| {
        let at = Vec3::new(mid.x + x * half.x, top, mid.z + z * half.z);
        p.to.transform_point3(at) + Vec3::Y * 0.1
    });
    let light = shadows.without(but, set.space, &spots, Vec3::Y, sun);
    let dark = light[0].max(light[1]) < crate::scene::NO_LIGHT as f32 / 255.0;
    let [lit, open] = if dark {
        let both = json.materials[set.material].side == Side::Double;
        over_surface(src, &p.to, both, set.list.len(), |at, up| shadows.without(but, set.space, &[at], up, sun))
    } else {
        light
    };
    ([if set.full_sun { 1.0 } else { lit }, open], dark)
}

/// Says which copies have no light at their top, and what they get from their faces.
fn dark_tops(models: &[&Set], src: &[Source], crowns: &[bool], shadows: &Shade, stand_ins: &StandIns, json: &crate::wspack::Json) {
    let mut kinds: BTreeMap<&str, (usize, usize, f32)> = BTreeMap::new();
    for set in models.iter().filter(|s| s.mover.is_none() && !lit_in_place(s, crowns[s.mesh])) {
        let found: Vec<f32> = set.list.par_iter().filter_map(|p| {
            let but = match stand_ins.of(set, &p.to) {
                Some(LightOf::Copy(_)) => return None,
                of => of.and_then(LightOf::without),
            };
            let (light, dark) = copy_light(set, p, &src[set.mesh], shadows, but, json);
            dark.then_some(light[0].max(light[1]) * 255.0)
        }).collect();
        if !found.is_empty() {
            let k = kinds.entry(&json.meshes[set.mesh].name).or_default();
            k.0 += found.len();
            k.1 += found.iter().filter(|l| **l > 20.0).count();
            k.2 = found.iter().fold(k.2, |a, &b| a.max(b));
        }
    }
    let (all, lit) = kinds.values().fold((0, 0), |a, k| (a.0 + k.0, a.1 + k.1));
    eprintln!("cook: light on copies: {all} have none at their top, {lit} of them more than 20 of 255 on their faces");
    let mut list: Vec<_> = kinds.into_iter().filter(|k| k.1.1 > 0).collect();
    list.sort_by_key(|k| std::cmp::Reverse(k.1.1));
    for (name, (n, lit, most)) in list.into_iter().take(12) {
        eprintln!("cook:   light on {name}: {n} dark at the top, {lit} over 20, at most {most:.0}");
    }
}

/// Where a model's sphere is with this copy, from the numbers as the file has them: a shape far from its own middle is moved a
/// few centimetres by their rounding.
pub fn ball_of_copy(i: &Instance, model: [f64; 4]) -> [f64; 4] {
    let turn = i.rot.map(|v| v as f64 / 32767.0);
    let w = (1.0 - turn.iter().map(|v| v * v).sum::<f64>()).max(0.0).sqrt();
    let size = DVec3::from(i.scale.map(|v| half::decode(v) as f64));
    let turn = glam::DQuat::from_xyzw(turn[0], turn[1], turn[2], w).normalize();
    let at = DVec3::from(i.pos.map(f64::from)) + turn * (DVec3::new(model[0], model[1], model[2]) * size);
    [at.x, at.y, at.z, model[3] * size.abs().max_element()]
}

#[allow(clippy::too_many_arguments)]
fn place(
    model: usize,
    set: &Set,
    p: &Placement,
    src: &Source,
    built: &Built,
    shadows: &Shade,
    stand_ins: &StandIns,
    json: &crate::wspack::Json,
) -> Placed {
    let m = Mat3::from(p.to.matrix3);
    let s = scales(p);
    let turn = Mat3::from_cols(m.x_axis / s.x, m.y_axis / s.y, m.z_axis / s.z);
    let q = Quat::from_mat3(&turn).normalize();
    let q = if q.w < 0.0 { -q } else { q };
    let pos: Vec3 = p.to.translation.into();
    let light = if set.mover.is_none() && !built.prelit {
        match stand_ins.of(set, &p.to) {
            Some(LightOf::Copy(light)) => *light,
            of => copy_light(set, p, src, shadows, of.and_then(LightOf::without), json).0,
        }
    } else {
        [1.0, 1.0]
    };
    let tint = [0, 1, 2].map(|i| encode_channel(p.tint[i]));
    let instance = Instance {
        pos: pos.to_array(),
        rot: [q.x, q.y, q.z].map(|v| (v * 32767.0).round() as i16),
        rank: 0,
        scale: s.to_array().map(half::encode),
        light: light.map(|v| (v * 255.0).round() as u8),
        tint: [tint[0], tint[1], tint[2], (p.tint.w.clamp(0.0, 1.0) * 255.0).round() as u8],
    };
    let mut sphere = ball_of_copy(&instance, built.dag.around());
    sphere[3] = sphere[3] * 1.0001 + 0.002;
    Placed { model, instance, to: p.to, tint: p.tint, sphere }
}

/// Splits placements into batches: one mover or none, one way of ending, near together.
fn batch_up(placed: Vec<Placed>, models: &[&Set], built: &[Built], wide: [f64; 2]) -> Vec<Vec<Placed>> {
    type Key = (Option<usize>, bool, u64, u32);
    let mut out = Vec::new();
    // Every list takes a whole page, however few copies it holds.
    let of_many = |s: &Set| s.leave.is_some() && s.mover.is_none() && s.loads.is_none() && s.diameter == 0.0 && fades(s);
    let many = models.iter().filter(|s| of_many(s)).count() > MANY_SHAPES;
    let (crowd, placed): (Vec<_>, Vec<_>) = placed.into_iter().partition(|p| many && of_many(models[p.model]));
    fill_up(crowd, models, built, wide, &mut out);
    let mut kinds: FxHashMap<Key, Vec<Placed>> = FxHashMap::default();
    for p in placed {
        let (set, b) = (models[p.model], &built[p.model]);
        // Placements that merge at different steps, or fade at different distances, are
        // kept apart, so that one batch has one distance.
        let end = if set.diameter > 0. {
            0x80000000 | p.model as u64
        } else if let Some([thin, gone]) = set.leave {
            1 << 63 | (gone.to_bits() as u64) << 31 | thin.to_bits() as u64
        } else if fades(set) {
            gone_at(b).log2().round() as u64
        } else {
            b.error.to_bits() as u64
        };
        kinds.entry((set.mover, fades(set), end, set.loads.map_or(0, f32::to_bits))).or_default().push(p);
    }
    let mut kinds: Vec<_> = kinds.into_iter().collect();
    kinds.sort_unstable_by_key(|k| k.0);
    for (key, list) in kinds {
        let mut mixed = Vec::new();
        // What leaves far away may be spread wide, since places for it are few.
        let leave = loaded_to(models[list[0].model]).map_or(0.0, |l| l as f64 * 0.1);
        cut(list, built, if key.1 { leave.max(45.0) } else { 140.0 }, &mut mixed);
        // A model that ended up in too many batches gets batches of its own, as full as
        // they can be.
        let mut seen: FxHashMap<usize, usize> = FxHashMap::default();
        for b in &mixed {
            let mut kinds: Vec<usize> = b.iter().map(|p| p.model).collect();
            kinds.sort_unstable();
            kinds.dedup();
            for k in kinds {
                *seen.entry(k).or_default() += 1;
            }
        }
        let mut apart: std::collections::BTreeMap<usize, Vec<Placed>> = Default::default();
        for b in mixed {
            let (stay, go): (Vec<Placed>, Vec<Placed>) =
                b.into_iter().partition(|p| seen[&p.model] <= built[p.model].batches);
            for p in go {
                apart.entry(p.model).or_default().push(p);
            }
            if !stay.is_empty() {
                out.push(stay);
            }
        }
        for (model, list) in apart {
            let b = &built[model];
            let room = b.room.saturating_mul(MAX_PARENTS - 1);
            let parts = list.len().div_ceil(BATCH_INSTANCES).max((list.len() * b.merged).div_ceil(room));
            share(list, parts, &mut out);
        }
    }
    out
}

/// With more shapes than this that leave at a distance of their own, a zone's lists are filled by [`fill_up`]. Cut by
/// place alone, eight of three thousand shapes are found in a dozen copies, and so few would take a page.
const MANY_SHAPES: usize = 1_500;
/// Copies in one list are gone at distances that differ by this factor at most. Each shape keeps its own.
const LIST_BAND: f32 = 1.15;

/// So many places a zone is seen from to weigh what a list costs.
const VIEWS: usize = 128;
/// Which of them something is seen from.
type Seen = [u64; VIEWS / 64];
/// They are where things stand: one in each cube of so many metres, and of those as many as there are views, evenly.
const VIEW_CELL: f32 = 24.0;
/// Copies are asked for so many metres before they show.
const VIEW_SOONER: f32 = 16.0;

/// Lists by shape first: the copies of each are parted by place, and up to eight such parts share a list.
///
/// A list holds the last step of all its shapes wherever one of its copies can be seen. So each list takes what costs
/// least with it: the pages held for nobody that this adds, counted from `VIEWS` places all over the zone, less the page
/// that one list fewer saves. What stands all over the zone is held everywhere as it is, and costs nothing beside a wide
/// list. What stands in one place goes with its neighbours.
///
/// `Options::lists` has how far a part may reach, and how many pages an addition may cost on average.
fn fill_up(placed: Vec<Placed>, models: &[&Set], built: &[Built], [list_reach, most]: [f64; 2], out: &mut Vec<Vec<Placed>>) {
    if placed.is_empty() {
        return;
    }
    let foot = |p: &Placed| Vec3::from(p.to.translation);
    let mut cells: BTreeMap<[i32; 3], Vec3> = BTreeMap::new();
    for p in &placed {
        cells.entry((foot(p) / VIEW_CELL).floor().as_ivec3().to_array()).or_insert(foot(p));
    }
    let cells: Vec<Vec3> = cells.into_values().collect();
    let views: Vec<Vec3> = (0..VIEWS).map(|i| cells[(2 * i + 1) * cells.len() / (2 * VIEWS)]).collect();

    let mut by: BTreeMap<usize, Vec<Placed>> = BTreeMap::new();
    for p in placed {
        by.entry(p.model).or_default().push(p);
    }
    struct Part {
        seen: Seen,
        model: usize,
        list: Vec<Placed>,
    }
    let ball = |l: &[Placed]| sphere_around(&l.iter().map(|p| p.sphere).collect::<Vec<_>>());
    let cut: Vec<(i32, usize, Vec<Part>)> = by.into_iter().collect::<Vec<_>>().into_par_iter().map(|(model, list)| {
        let gone = loaded_to(models[model]).expect("they have a distance");
        let mut parts = Vec::new();
        let mut open = vec![list];
        while let Some(mut list) = open.pop() {
            if list.len() <= BATCH_INSTANCES && (list.len() == 1 || ball(&list)[3] <= list_reach * gone as f64) {
                parts.push(list);
                continue;
            }
            sort_along(&mut list);
            open.push(list.split_off(list.len() / 2));
            open.push(list);
        }
        if parts.len() > built[model].batches {
            let list = parts.drain(..).flatten().collect::<Vec<_>>();
            let n = list.len().div_ceil(BATCH_INSTANCES).max(built[model].batches);
            share(list, n, &mut parts);
        }
        let parts = parts.into_iter().map(|list| {
            let mut seen = Seen::default();
            for (i, v) in views.iter().enumerate() {
                seen[i / 64] |= u64::from(list.iter().any(|p| foot(p).distance(*v) <= gone + VIEW_SOONER)) << (i % 64);
            }
            Part { seen, model, list }
        });
        ((gone.ln() / LIST_BAND.ln()).round() as i32, model, parts.collect())
    }).collect();

    // From where the last step of each model is held, and its pages.
    let mut held = vec![Seen::default(); models.len()];
    let pages: Vec<i64> = built.iter().map(|b| {
        let last = b.dag.top_group.map_or(0, |t| b.dag.groups[t].clusters.iter().map(Cluster::room).sum::<usize>());
        last.div_ceil(crate::dag::PAGE_ROOM).max(1) as i64
    }).collect();
    let mut bands: BTreeMap<i32, Vec<Part>> = BTreeMap::new();
    for (band, model, parts) in cut {
        parts.iter().for_each(|p| (0..VIEWS / 64).for_each(|w| held[model][w] |= p.seen[w]));
        bands.entry(band).or_default().extend(parts);
    }
    let count = |s: Seen| s.iter().map(|w| i64::from(w.count_ones())).sum::<i64>();
    // What is seen from `all` and wasn't from `had`.
    let more = |all: &Seen, had: &Seen| count(std::array::from_fn(|w| all[w] & !had[w]));
    let limit = (most * VIEWS as f64) as i64;
    for mut parts in bands.into_values() {
        // What is seen from most places first. The sort keeps those alike in the order of their models and places.
        parts.sort_by_key(|p| std::cmp::Reverse(count(p.seen)));
        let mut parts: Vec<Option<Part>> = parts.into_iter().map(Some).collect();
        let mut left: Vec<usize> = (0..parts.len()).collect();
        for i in 0..parts.len() {
            let Some(first) = parts[i].take() else { continue };
            if left.len() > 64 && left.iter().filter(|k| parts[**k].is_none()).count() * 8 > left.len() {
                left.retain(|k| parts[*k].is_some());
            }
            let (mut seen, mut kinds, mut list) = (first.seen, vec![first.model], first.list);
            loop {
                let cost = |p: &Part| {
                    let new = !kinds.contains(&p.model);
                    if new && kinds.len() == MAX_PARENTS || list.len() + p.list.len() > BATCH_INSTANCES {
                        return None;
                    }
                    let all: Seen = std::array::from_fn(|w| seen[w] | p.seen[w]);
                    let both: Seen = std::array::from_fn(|w| seen[w] & p.seen[w]);
                    let mut cost = more(&all, &held[p.model]) * pages[p.model] - count(both);
                    if all != seen {
                        cost += kinds.iter().filter(|m| **m != p.model).map(|&m| more(&all, &held[m]) * pages[m]).sum::<i64>();
                    }
                    (cost <= limit).then_some(cost)
                };
                let best = left.par_iter().with_min_len(512).filter_map(|&k| Some((parts[k].as_ref().and_then(cost)?, k))).min();
                let Some((_, k)) = best else { break };
                let p = parts[k].take().expect("still there");
                seen = std::array::from_fn(|w| seen[w] | p.seen[w]);
                if !kinds.contains(&p.model) {
                    kinds.push(p.model);
                }
                list.extend(p.list);
                kinds.iter().for_each(|&m| (0..VIEWS / 64).for_each(|w| held[m][w] |= seen[w]));
            }
            out.push(list);
        }
    }
}

/// Kinds of model in a batch that merges. The streamer ties a batch to the last group of each
/// and to the groups that hold its merged form, to 8 groups in all.
const BATCH_KINDS: usize = MAX_PARENTS / 2;
const CROWD: usize = 6_000;

// In the 2234 pixel high reference view at 60 degrees the focal length is
// 1935 px. A metre spans two pixels at 968 m. Never move a join further
// away to wait for small details, or a whole field can cost more than before.
const TWO_PIXELS: f32 = 968.;

fn ground_copies(
    set: &Set,
    g: &Ground,
    src: &Source,
    pack: &crate::wspack::Pack,
    b: &Built,
) -> Option<(Set, Set)> {
    let mat = &pack.json.materials[set.material];
    if set.mover.is_some()
        || set.starts.is_some()
        || set.far != Far::Auto
        || set.list.len() < 32
        || !matches!(set.kind, Kind::Static | Kind::Rock)
        || src.leaf.is_some()
        || !matches!(mat.alpha, crate::wspack::Alpha::Opaque | crate::wspack::Alpha::Mask)
        || mat.screen.is_some()
        || mat.standard.as_ref().is_some_and(|m| m.emissive.iter().any(|v| *v > 0.))
    {
        return None;
    }
    let center = (src.max + src.min) * 0.5;
    let diameter = 2. * src.pos.iter().map(|p| p.distance(center)).fold(0., f32::max);
    let (small, rest): (Vec<_>, Vec<_>) = set.list.iter().cloned().partition(|p| {
        let scale = scales(p).max_element();
        let foot = p.to.transform_point3(center.with_y(src.min.y));
        let root = Vec3::from(p.to.translation);
        let d = diameter * scale;
        d <= 4.
            && (d * TWO_PIXELS).max(500.) * 1.12 <= b.error * K_OVER_LIMIT
            && root.x.abs().max(root.z.abs()) + d * 0.5 < 250.
            && g.weight(foot, Vec3::Y).max(g.weight(root, Vec3::Y)) > 0.
    });
    if small.len() < 16 {
        return None;
    }
    Some((Set { list: small, diameter, far: Far::None, ..set.clone() }, Set { list: rest, ..set.clone() }))
}

/// Of things with a distance of their own, those that stand on open ground: it takes on their
/// colour, for when they are gone.
fn standing_copies(set: &Set, g: &Ground, src: &Source, pack: &crate::wspack::Pack) -> Option<Set> {
    use crate::wspack::Alpha;
    let mat = &pack.json.materials[set.material];
    let solid = matches!(mat.alpha, Alpha::Opaque | Alpha::Mask) && mat.screen.is_none();
    let glows = mat.standard.as_ref().is_some_and(|m| m.emissive.iter().any(|v| *v > 0.));
    if set.leave.is_none() || !solid || glows {
        return None;
    }
    let foot = ((src.max + src.min) * 0.5).with_y(src.min.y);
    let stands = |p: &&Placement| g.weight(p.to.transform_point3(foot), Vec3::Y) > 0.;
    let list: Vec<_> = set.list.iter().filter(stands).cloned().collect();
    (!list.is_empty()).then(|| Set { list, ..set.clone() })
}

fn size_distance(s: &Set, p: &Placed) -> f32 {
    let scale = p.instance.scale.into_iter().map(half::decode).fold(0., f32::max);
    (s.diameter * scale * TWO_PIXELS).max(500.)
}

/// Pixels across the reference view for a thing of one metre at one metre.
const FOCAL: f32 = 2.0 * TWO_PIXELS;
/// How wide a thing may be, in pixels, when it leaves in clear air, and which share of it may
/// still show through mist if it's wider.
const LEAVES_AT: f32 = 12.0;
const HIDDEN: f32 = 0.1;

/// A line for each thing whose own distance makes it leave while it can be seen well.
fn seen_leaving(batches: &[Batch], models: &[&Set], src: &[Source], json: &crate::wspack::Json) -> Vec<String> {
    // Of each mesh: how many, and the width, distance and share of the one seen best.
    let mut worst: std::collections::BTreeMap<usize, (usize, [f32; 3])> = Default::default();
    for run in batches.iter().flat_map(|b| b.runs.iter().map(move |r| (b, r))).filter(|r| r.1.gone_at > 0.0) {
        let (batch, run) = run;
        let set = models[run.model as usize - 1];
        if set.leave.is_none() {
            continue;
        }
        let across = (src[set.mesh].max - src[set.mesh].min).max_element();
        // Light goes through mist: how much is for the zone's own shaders to say.
        let glows = json.materials[set.material].standard.as_ref().is_some_and(|m| m.emissive != [0.0; 3]);
        let mist = json.spaces[set.space].mist.filter(|_| !glows);
        for i in &batch.instances[run.first as usize..(run.first + run.count) as usize] {
            let scale = i.scale.map(half::decode).into_iter().fold(0.0, f32::max);
            // Where `cut_copies.wgsl` has shrunk one of this rank to nothing.
            let at = run.gone_at - i.rank as f32 / 65535.0 / 1.1 * (run.gone_at - run.thin_from);
            let at = at.max(1.0);
            let pixels = across * scale * FOCAL / at;
            let shows = mist.map_or(1.0, |[metres, share]| (1.0 - share).powf(at / metres));
            if pixels > LEAVES_AT && shows > HIDDEN {
                let w = worst.entry(set.mesh).or_insert((0, [0.0; 3]));
                w.0 += 1;
                if pixels * shows > w.1[0] * w.1[2] {
                    w.1 = [pixels, at, shows];
                }
            }
        }
    }
    let line = |(mesh, (n, [pixels, at, shows])): (usize, (usize, [f32; 3]))| {
        let mist = if shows < 1.0 { format!(", with {:.0}% of it showing through the mist", shows * 100.0) } else { String::new() };
        format!(
            "{}: {n} of them leave while they can be seen, one of them {pixels:.0} pixels wide at {at:.0} m{mist}; \
             up to {LEAVES_AT} pixels is hard to notice",
            json.meshes[mesh].name
        )
    };
    worst.into_iter().map(line).collect()
}

fn split_crowds(sets: Vec<Set>) -> Vec<Set> {
    let mut out = Vec::new();
    for mut s in sets {
        let list = std::mem::take(&mut s.list);
        let size = list.len().div_ceil(list.len().div_ceil(CROWD).max(1)).max(1);
        if list.is_empty() {
            out.push(s);
            continue;
        }
        out.extend(list.chunks(size).map(|part| Set { list: part.to_vec(), ..s.clone() }));
    }
    out
}

/// Each batch counts towards the 32 finer groups of the models it places, and a batch can only
/// hold so much merged form. So a model whose copies need too many batches becomes several
/// models of the same shape, each with the copies of one area.
fn part_crowds(models: &[&Set], built: Vec<Built>) -> (Vec<Set>, Vec<Built>) {
    let (mut sets, mut out) = (Vec::new(), Vec::new());
    for (set, b) in models.iter().zip(built) {
        let n = set.list.len();
        let by_size = (n * b.merged).div_ceil(b.room.saturating_mul(BATCH_KINDS));
        // Batches are cut in halves, so they are three quarters full on average.
        let batches = n.div_ceil(BATCH_INSTANCES).max(by_size) * 4 / 3;
        let parts = batches.div_ceil(b.batches.max(1)).clamp(1, n.max(1));
        let mut lists = Vec::new();
        part(set.list.clone(), parts, &mut lists);
        for list in lists {
            sets.push(Set { list, ..(*set).clone() });
            out.push(b.clone());
        }
    }
    (sets, out)
}

fn part(mut list: Vec<Placement>, parts: usize, out: &mut Vec<Vec<Placement>>) {
    if parts <= 1 {
        out.push(list);
        return;
    }
    let at = |p: &Placement| Vec3::from(p.to.translation);
    let (min, max) = list
        .iter()
        .fold((Vec3::INFINITY, Vec3::NEG_INFINITY), |(a, b), p| (a.min(at(p)), b.max(at(p))));
    let axis = (max - min).max_position();
    // Stable, so copies in one place stay in the author's order.
    list.sort_by(|a, b| at(a)[axis].total_cmp(&at(b)[axis]));
    let rest = list.split_off((list.len() * (parts / 2)).div_ceil(parts));
    part(list, parts / 2, out);
    part(rest, parts - parts / 2, out);
}

/// Corners that copies of different batches share. Such copies have their own detail, so a
/// thin slit can open between them; authors should let them overlap a little.
fn touching(batches: &[Vec<Placed>], models: &[&Set], src: &[Source], grid: Grid) -> Vec<(usize, usize)> {
    let mut spots: Vec<(u64, u32, u32)> = batches
        .par_iter()
        .enumerate()
        .flat_map_iter(|(b, list)| {
            list.iter().filter(|p| models[p.model].mover.is_none() && !fades(models[p.model])).flat_map(move |p| {
                let mesh = models[p.model].mesh;
                src[mesh].pos.iter().map(move |&v| {
                    let at = p.to.transform_point3(v).as_dvec3();
                    (pos_key(grid.encode(at)), b as u32, mesh as u32)
                })
            })
        })
        .collect();
    spots.par_sort_unstable();
    spots.dedup();
    let mut count: std::collections::BTreeMap<usize, usize> = Default::default();
    for same in spots.chunk_by(|a, b| a.0 == b.0).filter(|s| s[0].1 != s[s.len() - 1].1) {
        let mut meshes: Vec<u32> = same.iter().map(|s| s.2).collect();
        meshes.sort_unstable();
        meshes.dedup();
        for m in meshes {
            *count.entry(m as usize).or_default() += 1;
        }
    }
    let mut list: Vec<_> = count.into_iter().collect();
    list.sort_by_key(|&(m, n)| (std::cmp::Reverse(n), m));
    list
}

/// Cuts a list into so many parts, each as compact as can be.
fn share(mut list: Vec<Placed>, parts: usize, out: &mut Vec<Vec<Placed>>) {
    if parts <= 1 || list.len() <= 1 {
        out.push(list);
        return;
    }
    sort_along(&mut list);
    let first = parts / 2;
    let rest = list.split_off((list.len() * first).div_ceil(parts));
    share(list, first, out);
    share(rest, parts - first, out);
}

/// Sorts along the longest side of the box around them.
fn sort_along(list: &mut [Placed]) {
    let at = |p: &Placed| DVec3::new(p.sphere[0], p.sphere[1], p.sphere[2]);
    let (min, max) = list
        .iter()
        .fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), p| (a.min(at(p)), b.max(at(p))));
    let axis = (max - min).max_position();
    let tie = |p: &Placed| (p.model, p.instance.pos.map(f32::to_bits));
    list.sort_by(|a, b| at(a)[axis].total_cmp(&at(b)[axis]).then_with(|| tie(a).cmp(&tie(b))));
}

fn cut(mut list: Vec<Placed>, built: &[Built], limit: f64, out: &mut Vec<Vec<Placed>>) {
    let at = |p: &Placed| DVec3::new(p.sphere[0], p.sphere[1], p.sphere[2]);
    let (min, max) = list
        .iter()
        .fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), p| (a.min(at(p)), b.max(at(p))));
    let size = max - min;
    let mut kinds: Vec<usize> = list.iter().map(|p| p.model).collect();
    kinds.sort_unstable();
    kinds.dedup();
    let wide = size.length() / 2.0 > limit && list.len() > BATCH_INSTANCES / 4;
    // The merged form has to fit in the few groups that may take it over.
    let bytes: usize = list.iter().map(|p| built[p.model].merged).sum();
    let room = built[list[0].model].room;
    let heavy = list.len() > 1 && bytes > room.saturating_mul(BATCH_KINDS);
    let many = if room == usize::MAX { MAX_PARENTS } else { BATCH_KINDS };
    if !heavy && list.len() <= BATCH_INSTANCES && kinds.len() <= many && !wide {
        out.push(list);
        return;
    }
    sort_along(&mut list);
    let rest = list.split_off(list.len() / 2);
    cut(list, built, limit, out);
    cut(rest, built, limit, out);
}

fn fades(set: &Set) -> bool {
    set.mover.is_none() && (set.kind == Kind::Plant && set.far != Far::Keep || set.far == Far::None)
}

/// Up to where a thing with a distance of its own is loaded at full detail: until it is gone, or further if its author says so.
fn loaded_to(set: &Set) -> Option<f32> {
    set.leave.map(|l| set.loads.unwrap_or(l[1]))
}

/// Where the last of these plants is gone: when it is only a few pixels high.
fn gone_at(b: &Built) -> f32 {
    gone_after(b.radius, b.height)
}
fn gone_after(radius: f32, height: f32) -> f32 {
    (height.max(radius) * 400.0).clamp(80.0, 500.0)
}

/// A batch, its group, and the merged form that takes over where the batch ends.
fn make_batch(
    list: &[Placed],
    models: &[&Set],
    built: &[Built],
    id: u32,
    swept: &[records::Swept],
    grid: Grid,
) -> (Batch, GroupOut, Option<Joining>) {
    let first = models[list[0].model];
    let thins = fades(first);
    let sized = first.diameter > 0.;
    // Use a shared distance band for one model in one batch. The copy
    // shader takes the lesser of this band and the whole batch weight.
    let (from, until) = if sized {
        list.iter()
            .map(|p| size_distance(first, p))
            .fold((f32::INFINITY, 0.0_f32), |(a, b), d| (a.min(d * 0.9), b.max(d * 1.12)))
    } else {
        (0., 0.)
    };
    let distances = |p: &Placed| {
        models[p.model].leave.unwrap_or_else(|| {
            let gone = gone_at(&built[p.model]);
            [gone * THIN_FROM, gone]
        })
    };
    let mut order: Vec<&Placed> = list.iter().collect();
    // Places close together get ranks far apart, so any part of the list covers the
    // ground evenly.
    order.sort_by_cached_key(|p| {
        let c = DVec3::new(p.sphere[0], p.sphere[1], p.sphere[2]);
        let c = (c - DVec3::from_array(grid.origin.map(|v| v as f64))) / grid.step();
        (morton(c), p.instance.pos.map(f32::to_bits))
    });
    let bits = usize::BITS - (order.len().max(2) - 1).leading_zeros();
    let mut ranked: Vec<(usize, &Placed)> = order
        .into_iter()
        .enumerate()
        .map(|(i, p)| (i.reverse_bits() >> (usize::BITS - bits), p))
        .collect();
    ranked.sort_by_key(|r| (r.1.model, r.0));
    let mut runs: Vec<InstanceRun> = Vec::new();
    let mut instances = Vec::new();
    for (rank, p) in &ranked {
        // Model 0 is the zone itself.
        let model = p.model as u16 + 1;
        match runs.last_mut().filter(|r| r.model == model) {
            Some(r) => r.count += 1,
            None => {
                let [thin_from, gone_at] = if sized {
                    [from, until]
                } else if thins {
                    distances(p)
                } else {
                    // `format::batch::starts`
                    [models[p.model].starts.unwrap_or(0.0), 0.0]
                };
                runs.push(InstanceRun {
                    model,
                    first: instances.len() as u16,
                    count: 1,
                    space: models[p.model].space as u8,
                    flags: 0,
                    thin_from,
                    gone_at,
                });
            }
        }
        // Blocks with a distance of their own leave one by one, like copies.
        let set = models[p.model];
        let whole = lit_in_place(set, false) && set.leave.is_none() && built[p.model].radius > BLOCK;
        let rank = if whole { 0 } else { ((rank * 65535) >> bits) as u16 };
        // Invert grow = clamp((1.1 * share - rank) * 10, 0, 1) so
        // half size lands at this copy’s distance. Interleaving the old
        // ranks spreads neighbouring copies over ten percent in distance.
        let rank = if sized {
            let target = size_distance(first, p) * (0.97 + 0.10 * rank as f32 / 65535.);
            let r = (until - target) * 1.1 / (until - from) - 0.05;
            (r.clamp(0., 1.) * 65535.).round() as u16
        } else {
            rank
        };
        instances.push(Instance { rank, ..p.instance });
    }
    let batch = Batch {
        runs,
        instances,
        mover: first.mover.map_or(-1, |m| m as i32),
        fades: thins || first.mover.is_some(),
    };
    let worst =
        |f: &dyn Fn(&Built) -> f32| list.iter().map(|p| f(&built[p.model])).fold(0.0, f32::max);
    let mut sphere = sphere_around(&list.iter().map(|p| p.sphere).collect::<Vec<_>>());
    let mut error = worst(&|b| b.error);
    if let Some(m) = first.mover {
        // Loaded for its whole path; dropped once it is smaller than the error limit.
        sphere = swept[m].sphere();
        error = worst(&|b| b.radius * 2.0).max(error);
    } else if sized {
        error = until / K_OVER_LIMIT;
    } else if thins {
        // (lower detail loads less far than this; what isn't loaded can't be drawn, whatever its run says)
        error = list.iter().map(|p| loaded_to(models[p.model]).unwrap_or(distances(p)[1])).fold(0.0, f32::max) / K_OVER_LIMIT;
    }
    let group = GroupOut {
        clusters: vec![],
        targets: vec![],
        error,
        own_error: 0.0,
        sphere,
        batch: None,
        vanished: vec![],
    };
    if batch.fades {
        return (batch, group, None);
    }

    let mut own_error = 0f32;
    // Leaves joined into a mesh, and all the rest, stay apart.
    let mut corners: [Vec<[Vert; 3]>; 2] = Default::default();
    let mut leaves: Vec<Piece> = Vec::new();
    for p in list {
        let b = &built[p.model];
        let Some(top) = b.dag.top_group.map(|g| &b.dag.groups[g]) else { continue };
        own_error = own_error.max(top.own_error * b.scale);
        let turn = Mat3::from(p.to.matrix3).inverse().transpose();
        for c in &top.clusters {
            let verts: Vec<Vert> = c
                .verts
                .iter()
                .map(|v| {
                    let at = p.to.transform_point3(b.dag.grid.decode(v.pos).as_vec3());
                    let n = turn * Vec3::from_array(decode_normal(v.normal));
                    let mut color = v.color;
                    for (k, c) in color[..3].iter_mut().enumerate() {
                        *c = encode_channel(decode_channel(*c) * p.tint[k]);
                    }
                    let light = [0, 1].map(|k| {
                        (v.light[k] as u32 * p.instance.light[k] as u32).div_ceil(255) as u8
                    });
                    Vert { pos: grid.encode(at.as_dvec3()), color, normal: pack_normal(n), light, ..*v }
                })
                .collect();
            if c.leaves.is_empty() {
                corners[c.crown as usize].extend(c.tris.iter().map(|t| t.map(|v| verts[v as usize])));
            } else {
                leaves.extend(Cluster { verts, ..c.clone() }.pieces());
            }
        }
    }
    // Rounding to the zone's grid moves points by up to a step.
    own_error += 2.0 * grid.step() as f32;
    let mut clusters = Vec::new();
    for (crown, corners) in [false, true].into_iter().zip(corners) {
        let list = clusterize(&Mesh::build(corners.into_iter()), width(error) / grid.step());
        clusters.extend(list.into_iter().map(|c| Cluster { crown, ..c }));
    }
    let clusters: Vec<Cluster> = clusters
        .into_iter()
        .chain(clusterize_leaves(leaves))
        .map(|c| Cluster { source: id, source_error: error, source_sphere: sphere, own_error, ..c })
        .collect();
    let step = joins_at(error);
    let most = MAX_PARENTS - batch.runs.len().min(MAX_PARENTS - 1);
    (batch, group, Some(Joining { most, step, clusters }))
}

fn far_record(dag: &Dag, surfaces: &Surfaces) -> FarRecord {
    let mut verts: Vec<Vert> = Vec::new();
    let mut index = FxHashMap::default();
    let mut r: FarRecord = bytemuck::Zeroable::zeroed();
    let (mut n, mut area, mut sum) = (0, 0.0, DVec3::ZERO);
    let mut spots = Vec::new();
    for c in &dag.top {
        let s = surfaces.list[c.surface as usize];
        let mut flags = 0;
        if s.is_flat() {
            flags |= FAR_TRI_FLAT;
        }
        if s.flags & cluster_flags::UNLIT != 0 {
            flags |= FAR_TRI_UNLIT;
        }
        for t in &c.tris {
            let v = t.map(|v| c.verts[v as usize]);
            let ids = v.map(|v| {
                let v = Vert { surface: 0, ..v };
                *index.entry(v).or_insert_with(|| {
                    verts.push(v);
                    verts.len() as u32 - 1
                })
            });
            r.triangles[n] = pack_far_triangle(ids, s.space as u32, flags);
            n += 1;
            let p = v.map(|v| dag.grid.decode(v.pos));
            let a = (p[1] - p[0]).cross(p[2] - p[0]).length();
            for v in v {
                let c = [0, 1, 2].map(|k| decode_channel(v.color[k]) as f64);
                sum += DVec3::from_array(c) * a / 3.0;
            }
            area += a;
            spots.extend(p.map(|p| [p.x, p.y, p.z, 0.0]));
        }
    }
    for (i, v) in verts.iter().enumerate() {
        r.points[i] = v.point();
        // How much it is ground, 65535 for all of it.
        r.points[i].set_uv([((v.uv[0] as f64 / (1 << UV_LOG2) as f64).clamp(0.0, 1.0) * 65535.0).round() as u16, 0]);
        r.points[i].set_target(i as u32);
    }
    r.header = FarHeader {
        sphere: sphere_around(&spots).map(|v| v as f32),
        origin: dag.grid.origin,
        grid_log2: dag.grid.log2,
        error: dag.top.iter().map(|c| c.own_error).fold(0.0, f32::max),
        point_count: verts.len() as u16,
        triangle_count: n as u16,
        average: if area > 0.0 { (sum / area).as_vec3().to_array() } else { [0.0; 3] },
        reserved: [0; 3],
    };
    r
}
