//! Finds what a zone's own shaders hide at some distances and the painted look would show there:
//!   cargo run --release -p cook --example hides -- <zone.wspack> [--all] [--json]
//!
//! Beyond a distance that depends on the screen and on the detail, the engine draws what the cook
//! painted. Paint takes its alpha from the points and doesn't move them, so a shader that hides a
//! thing by its distance, with alpha or by moving its points, no longer does so there.
//!
//! Each shader runs on spots of each mesh, seen from 20 to 1000 m. That gives what the author means to
//! show, and with the engine's own blend what it does show. Where the author hides a thing and the
//! engine doesn't, or the other way round, it is a fault. Exit code 1 if there is one. Of a thing that
//! adds light, its brightness counts instead of its alpha.
//! It also names every material whose colour goes on changing with the distance alone, from where shaders
//! may end to the 400 m the cook paints from: haze of its own, or detail that fades too late. The paint
//! would hold that. Haze belongs into `zone.fog`, which the engine adds near and far.
//! Things that are much more solid in paint than the author means are listed too, but are no fault.
//! `--all` also prints how much of every other mesh with holes or moving points shows.

use cook::evaluate::{Evaluator, Eye, LiveOut};
use cook::look::Spot;
use cook::prove::Rng;
use cook::scene::{Placement, Set, Source, sets, sources};
use cook::texture::Pictures;
use cook::wspack::{Alpha, Far, Kind, Pack};
use glam::{Affine3A, Mat3, Vec2, Vec3, Vec4};
use std::collections::{BTreeMap, HashSet};

/// Triangles looked at on each mesh.
const TRIS: usize = 96;
/// Metres.
const NEAREST: f32 = 20.0;
const FURTHEST: f32 = 1000.0;
/// From one distance to the next.
const STEP: f32 = 1.05;
/// Hidden is what shows less than this share of the most it ever shows.
const HIDDEN: f32 = 0.25;
/// What is looked at, and where shaders end there at full detail: `live_until` in crates/stream and `rows` in crates/client/src/steering.rs.
/// With less detail that falls to 40 m on any screen.
const SCREENS: [(&str, f32); 4] = [("least detail", 40.0), ("phones and low graphics", 60.0), ("720 rows", 160.0), ("1080 rows", 240.0)];
/// `entry.wgsl` never moves a point further.
const FURTHEST_MOVE: f32 = 2.0;

/// Where a material's mean colour is looked at, and where the cook paints from.
const ENDS: [f32; 3] = [88.0, 163.0, 240.0];
const PAINTED_FROM: f32 = cook::evaluate::FAR;
/// Steps of 255 by which a material's mean may change between the two.
const SHIFT: f32 = 6.0;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

struct Item {
    name: String,
    mesh: usize,
    material: usize,
    space: usize,
    copies: usize,
    gone: f32,
    list: Vec<Placement>,
}

/// One triangle of one copy. Its corners are looked at only if the shader moves points.
struct Tri {
    corners: [Vec3; 3],
    /// The painted look's alpha, and how bright it is.
    paint: f32,
    light: f32,
    /// Height of the whole copy.
    tall: f32,
    first: usize,
}

/// What shows of a mesh at one distance, 0 to 1: as the author means it, and on each screen.
struct Shown {
    dist: f32,
    meant: f32,
    drawn: [f32; SCREENS.len()],
}

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let has = |f: &str| args.iter().any(|a| a == f);
    let path = args.iter().find(|a| !a.starts_with("--")).ok_or("hides <zone.wspack> [--all] [--json]")?;
    let pack = Pack::read(&std::fs::read(path)?)?;
    let sources = sources(&pack)?;
    let mut items = items(&pack, &sources)?;
    let pictures = Pictures::new(&pack)?;
    let live = Evaluator::live(&pack, &pictures)?;
    let hazes = match &live {
        Some(live) => hazes(&pack, live, &items, &sources)?,
        None => vec![],
    };
    let moves: Vec<bool> = pack.json.shaders.iter().map(|s| s.wgsl.contains(&format!("fn move_{}(", s.name))).collect();
    // Solid things whose points stay can't be hidden.
    items.retain(|i| {
        let m = &pack.json.materials[i.material];
        m.surface.as_ref().is_some_and(|s| moves[s.shader] || !matches!(m.alpha, Alpha::Opaque))
    });
    let (mut faults, mut solid) = (Vec::new(), Vec::new());
    if !items.is_empty() {
        let live = live.as_ref().ok_or("no shader could be run")?;
        let adds = items.iter().any(|i| matches!(pack.json.materials[i.material].alpha, Alpha::Add));
        let bake = if adds { Evaluator::new(&pack, &pictures)? } else { None };
        for i in &items {
            let m = &pack.json.materials[i.material];
            let moving = m.surface.as_ref().is_some_and(|s| moves[s.shader]);
            let shown = look(&pack, live, bake.as_ref(), i, &sources[i.mesh], moving)?;
            let top = shown.iter().map(|s| s.meant).fold(0.0, f32::max);
            if has("--all") && !has("--json") {
                let line: Vec<_> = shown.iter().step_by(8).map(|s| format!("{:.0} m {:.2}>{:.2}", s.dist, s.meant, s.drawn[1])).collect();
                println!("    {} ({}): {}", i.name, m.name, line.join("  "));
            }
            // A thing that hardly ever shows has no distance at which it is hidden.
            if top < 0.02 {
                continue;
            }
            let back = |s: &Shown, k: usize| s.meant < HIDDEN * top && s.drawn[k] > s.meant + 0.25 * top;
            let lost = |s: &Shown, k: usize| s.meant > 0.5 * top && s.drawn[k] < HIDDEN * s.meant;
            let spans = |wrong: &dyn Fn(&Shown, usize) -> bool| -> Vec<_> {
                let bad = |k| shown.iter().filter(move |s| s.dist <= i.gone && wrong(s, k)).map(|s| s.dist);
                (0..SCREENS.len()).map(|k| bad(k).next().zip(bad(k).last())).collect()
            };
            for (kind, spans) in [("back", spans(&back)), ("lost", spans(&lost))] {
                if spans.iter().any(|s| s.is_some()) {
                    faults.push((i, m.name.clone(), kind, spans));
                }
            }
            // Past every change, and before it leaves.
            let far: Vec<_> = shown.iter().filter(|s| s.dist > 240.0 && s.dist < i.gone.min(500.0)).collect();
            let mean = |f: &dyn Fn(&Shown) -> f32| far.iter().map(|s| f(s)).sum::<f32>() / far.len() as f32;
            if matches!(m.alpha, Alpha::Blend) && !far.is_empty() {
                let (meant, drawn) = (mean(&|s| s.meant), mean(&|s| s.drawn[3]));
                if drawn > meant * 1.5 + 0.1 {
                    solid.push((i, m.name.clone(), meant, drawn));
                }
            }
        }
    }
    if has("--json") {
        let mut list: Vec<_> = faults
            .iter()
            .map(|(i, material, kind, spans)| {
                let spans: BTreeMap<_, _> = SCREENS.iter().map(|s| s.0).zip(spans).collect();
                serde_json::json!({ "mesh": i.name, "material": material, "copies": i.copies, "kind": kind, "from": spans })
            })
            .collect();
        list.extend(hazes.iter().map(|h| {
            let by: BTreeMap<_, _> = ENDS.iter().map(|d| format!("{d:.0}")).zip(h.shift).collect();
            serde_json::json!({ "material": h.material, "shader": h.shader, "kind": "haze", "shift": by, "lines": h.lines })
        }));
        println!("{}", serde_json::to_string(&list)?);
    } else {
        for (i, material, kind, spans) in &faults {
            let said: Vec<_> = SCREENS
                .iter()
                .zip(spans)
                .map(|(s, span)| match span {
                    Some((a, b)) if *b >= FURTHEST / STEP => format!("{} from {a:.0} m", s.0),
                    Some((a, b)) => format!("{} {a:.0} to {b:.0} m", s.0),
                    None => format!("{} fine", s.0),
                })
                .collect();
            let what = if *kind == "back" { "shows although its shader hides it" } else { "is gone although its shader shows it" };
            println!("  {} (material {material}, {} copies) {what}: {}", i.name, i.copies, said.join(", "));
        }
        for (i, material, meant, drawn) in &solid {
            println!("  note: {} (material {material}, {} copies) covers {:.0}% beyond 240 m, but {:.0}% in paint", i.name, i.copies, meant * 100.0, drawn * 100.0);
        }
        for h in &hazes {
            let by: Vec<_> = ENDS.iter().zip(h.shift).map(|(d, v)| format!("{v:.0} at {d:.0} m")).collect();
            println!("  material {} (shader {}) changes colour with the distance alone, against {PAINTED_FROM:.0} m: {} of 255", h.material, h.shader, by.join(", "));
            for l in &h.lines {
                println!("      {l}");
            }
        }
        println!("{}: {} meshes with holes or moving points, {} faults, {} materials with haze of their own", pack.json.zone.slug, items.len(), faults.len(), hazes.len());
    }
    std::process::exit(!(faults.is_empty() && hazes.is_empty()) as i32);
}

struct Haze {
    material: String,
    shader: String,
    /// At each of `ENDS`, against `PAINTED_FROM`.
    shift: [f32; 3],
    lines: Vec<String>,
}

/// Materials whose mean colour depends on the distance where the paint takes over.
fn hazes(pack: &Pack, live: &Evaluator, items: &[Item], sources: &[Source]) -> Result<Vec<Haze>> {
    const SPOTS: usize = 192;
    let j = &pack.json;
    let mut out = Vec::new();
    for (material, m) in j.materials.iter().enumerate() {
        let Some(u) = &m.surface else { continue };
        let code = &j.shaders[u.shader].wgsl;
        // What isn't lit by the engine's fog, and what never asks for the distance, can't be meant.
        // Paint can't hold added light at all, whatever its colour does.
        if matches!(m.alpha, Alpha::Add) || !code.contains(".dist") && !code.contains(".air") {
            continue;
        }
        let of: Vec<&Item> = items.iter().filter(|i| i.material == material && !sources[i.mesh].tris.is_empty() && !i.list.is_empty()).collect();
        if of.is_empty() || of.iter().all(|i| i.gone < ENDS[0]) {
            continue;
        }
        let mut rng = Rng(7);
        let mut spots = Vec::new();
        for k in 0..SPOTS {
            let i = of[rng.below(of.len())];
            let (src, copy) = (&sources[i.mesh], &i.list[rng.below(i.list.len())]);
            let t = src.tris[rng.below(src.tris.len())].map(|v| v as usize);
            let turn = Mat3::from(copy.to.matrix3).inverse().transpose();
            let v = t[0];
            let pos = t.iter().map(|&v| copy.to.transform_point3(src.pos[v])).sum::<Vec3>() / 3.0;
            let normal = src.nrm.get(v).map_or(Vec3::Y, |n| (turn * *n).normalize_or(Vec3::Y));
            let a = rng.unit() * std::f32::consts::TAU;
            let mut view = Vec3::new(a.cos(), 0.15 + 0.6 * rng.unit(), a.sin()).normalize();
            // From the side that faces the eye.
            if view.dot(normal) < 0.05 {
                view = (view + normal * (0.3 - view.dot(normal))).normalize();
            }
            let spot = Spot {
                pos,
                normal,
                uv: src.uv.get(v).copied().unwrap_or(Vec2::ZERO),
                uv_size: 0.0,
                color: src.col.get(v).copied().unwrap_or(Vec4::ONE) * copy.tint,
                extra: src.extra.get(v).copied().unwrap_or(Vec4::ZERO),
                light: [1.0; 2],
                space: i.space,
                size: 1.0,
                origin: copy.to.translation.into(),
            };
            let (time, seed) = ((k % 3) as f32 * 7.31, rng.unit());
            // A pixel is as large at every distance, so that only the distance itself counts.
            let across = [Vec3::X * 0.2, Vec3::Z * 0.2];
            let across_uv = [Vec2::X * 0.02, Vec2::Y * 0.02];
            for dist in ENDS.into_iter().chain([PAINTED_FROM]) {
                spots.push((material as u32, spot, Eye { view, dist, air: dist, time, seed, front: true, across, across_uv }));
            }
        }
        let r = live.run_live(pack, &spots)?;
        let mut mean = [Vec3::ZERO; 4];
        for (k, o) in r.iter().enumerate() {
            let c = Vec3::from(o.color) * if o.lit > 0.5 { 1.0 } else { 0.6 } + Vec3::from(o.glow);
            if c.is_finite() {
                mean[k % 4] += c.max(Vec3::ZERO) / SPOTS as f32;
            }
        }
        // As bright as a screen shows it, near enough for a limit.
        let screen = |c: Vec3| (c * j.spaces[of[0].space].exposure).map(|v| (v / (v + 0.4) * 1.1).clamp(0.0, 1.0).powf(1.0 / 2.2) * 255.0);
        let shift = [0, 1, 2].map(|k| (screen(mean[k]) - screen(mean[3])).abs().max_element());
        if shift.iter().any(|v| *v > SHIFT) {
            // Many materials share a name and a shader: the worst of them speaks for all.
            if let Some(h) = out.iter_mut().find(|h: &&mut Haze| h.material == m.name && h.shader == j.shaders[u.shader].name) {
                if shift[0] > h.shift[0] {
                    h.shift = shift;
                }
                continue;
            }
            out.push(Haze { material: m.name.clone(), shader: j.shaders[u.shader].name.clone(), shift, lines: asks(code) });
        }
    }
    Ok(out)
}

/// The lines that use the distance and don't just fade detail that is gone before any shader ends.
fn asks(code: &str) -> Vec<String> {
    let early = |l: &str| {
        // `smoothstep(a, b, p.dist)` with b at most 60 m.
        l.match_indices(", p.dist)").all(|(at, _)| {
            let b = l[..at].rsplit([',', '(']).next().unwrap_or("").trim();
            b.parse::<f32>().is_ok_and(|b| b <= 60.0)
        }) && l.matches("p.dist").count() == l.matches(", p.dist)").count() && !l.contains("p.air")
    };
    let used = |l: &&str| (l.contains("p.dist") || l.contains("p.air")) && !early(l);
    code.lines().map(str::trim).filter(used).map(|l| l.chars().take(200).collect()).take(6).collect()
}

/// Metres by which the last copy is gone if the author didn't say: `gone_after` in cook.rs.
fn by_size(s: &Set, src: &Source) -> f32 {
    let leaves = s.mover.is_none() && (s.kind == Kind::Plant && s.far != Far::Keep || s.far == Far::None);
    let (radius, height) = ((src.max - src.min).length() * 0.5, src.max.y - src.min.y);
    if leaves { (height.max(radius) * 400.0).clamp(80.0, 500.0) } else { f32::MAX }
}

/// Each mesh with each of its materials once, and the plants of fields.
fn items(pack: &Pack, sources: &[Source]) -> Result<Vec<Item>> {
    let j = &pack.json;
    let mut out: Vec<Item> = Vec::new();
    for s in sets(pack)? {
        let gone = s.leave.map_or_else(|| by_size(&s, &sources[s.mesh]), |l| l[1]);
        // The same mesh may stand in several sets, for instance with another distance to leave at.
        match out.iter_mut().find(|i| (i.mesh, i.material, i.space) == (s.mesh, s.material, s.space)) {
            Some(i) => {
                i.copies += s.list.len();
                i.gone = i.gone.max(gone);
            }
            None => out.push(Item {
                name: j.meshes[s.mesh].name.clone(),
                mesh: s.mesh,
                material: s.material,
                space: s.space,
                copies: s.list.len(),
                gone,
                list: s.list,
            }),
        }
    }
    let mut seen = HashSet::new();
    for f in &j.fields {
        for &mesh in &f.meshes {
            if seen.insert((mesh, f.material)) {
                let to = Affine3A::from_scale(Vec3::splat((f.size[0] + f.size[1]) * 0.5));
                out.push(Item {
                    name: format!("{} (field)", f.name),
                    mesh,
                    material: f.material,
                    space: f.space,
                    copies: 1,
                    gone: f.reach,
                    list: vec![Placement { to, tint: Vec4::ONE }],
                });
            }
        }
    }
    Ok(out)
}

fn look(pack: &Pack, live: &Evaluator, bake: Option<&Evaluator>, item: &Item, src: &Source, moving: bool) -> Result<Vec<Shown>> {
    let m = &pack.json.materials[item.material];
    let cutoff = (m.cutoff.unwrap_or(0.5) * 255.0).round() / 255.0;
    let cut = |alpha: f32| match m.alpha {
        Alpha::Opaque => 1.0,
        Alpha::Mask => (alpha >= cutoff) as u32 as f32,
        // Not a number would be drawn as anything; count it as shown.
        _ => if alpha.is_nan() { 1.0 } else { alpha.clamp(0.0, 1.0) },
    };
    let distances: Vec<f32> = std::iter::successors(Some(NEAREST), |d| Some(d * STEP)).take_while(|d| *d < FURTHEST).collect();
    let mut rng = Rng(7);
    let size = |t: &[u32; 3]| {
        let [a, b, c] = t.map(|v| src.pos[v as usize]);
        // A puff may be a square of no size until its shader opens it.
        (b - a).cross(c - a).length() + 1e-6
    };
    let total: f32 = src.tris.iter().map(size).sum();
    let mut spots: Vec<(u32, Spot, Eye)> = Vec::new();
    let mut insides: Vec<(u32, Spot)> = Vec::new();
    let mut tris: Vec<Tri> = Vec::new();
    if total <= 0.0 || item.list.is_empty() {
        return Ok(vec![]);
    }
    // Evenly spread over the surface: one triangle in each of `TRIS` equal shares of it.
    let (mut sum, mut at) = (0.0, 0);
    for k in 0..TRIS {
        let want = (k as f32 + rng.unit()) / TRIS as f32 * total;
        while at + 1 < src.tris.len() && sum + size(&src.tris[at]) < want {
            sum += size(&src.tris[at]);
            at += 1;
        }
        let copy = &item.list[(rng.unit() * item.list.len() as f32) as usize % item.list.len()];
        let t = src.tris[at].map(|v| v as usize);
        let corners = t.map(|v| copy.to.transform_point3(src.pos[v]));
        let normal = (corners[1] - corners[0]).cross(corners[2] - corners[0]).normalize_or(Vec3::Y);
        let turn = Mat3::from(copy.to.matrix3).inverse().transpose();
        let (mut u, mut v) = (rng.unit(), rng.unit());
        if u + v > 1.0 {
            (u, v) = (1.0 - u, 1.0 - v);
        }
        let weights = Vec3::new(1.0 - u - v, u, v);
        let mix4 = |l: &[Vec4], none: Vec4| if l.is_empty() { none } else { l[t[0]] * weights.x + l[t[1]] * weights.y + l[t[2]] * weights.z };
        let uv = |v: usize| src.uv.get(v).copied().unwrap_or(Vec2::ZERO);
        let nrm = |v: usize| src.nrm.get(v).map_or(normal, |n| (turn * *n).normalize_or(normal));
        let paint = (mix4(&src.col, Vec4::ONE) * copy.tint).w;
        let spot = |pos: Vec3, normal: Vec3, uv: Vec2, color: Vec4, extra: Vec4| Spot {
            pos,
            normal,
            uv,
            uv_size: 0.0,
            color: color * copy.tint,
            extra,
            light: [1.0; 2],
            space: item.space,
            size: 1.0,
            origin: copy.to.translation.into(),
        };
        let middle = corners[0] * weights.x + corners[1] * weights.y + corners[2] * weights.z;
        let inside = spot(
            middle,
            (nrm(t[0]) * weights.x + nrm(t[1]) * weights.y + nrm(t[2]) * weights.z).normalize_or(normal),
            uv(t[0]) * weights.x + uv(t[1]) * weights.y + uv(t[2]) * weights.z,
            mix4(&src.col, Vec4::ONE),
            mix4(&src.extra, Vec4::ZERO),
        );
        // As if a pixel were 2 mm at every distance, so that only the distance itself counts.
        let fine = 0.002 / (corners[1] - corners[0]).length().max((corners[2] - corners[0]).length()).max(1e-4);
        let across = [(corners[1] - corners[0]) * fine, (corners[2] - corners[0]) * fine];
        let across_uv = [(uv(t[1]) - uv(t[0])) * fine, (uv(t[2]) - uv(t[0])) * fine];
        let turn_by = rng.unit() * std::f32::consts::TAU;
        let dir = Vec3::new(turn_by.cos(), 0.35, turn_by.sin()).normalize();
        let (time, seed) = ((k % 3) as f32 * 7.31, rng.unit());
        let (low, high) = corners_of(src, &copy.to);
        insides.push((item.material as u32, inside));
        tris.push(Tri { corners, paint, light: 1.0, tall: high - low, first: spots.len() });
        for &d in &distances {
            let eye = middle + dir * d;
            let mut add = |s: Spot| {
                let to = eye - s.pos;
                let (dist, view) = (to.length(), to.normalize_or(dir));
                spots.push((item.material as u32, s, Eye { view, dist, air: dist, time, seed, front: view.dot(normal) >= 0.0, across, across_uv }));
            };
            add(inside);
            if moving {
                for (i, v) in t.into_iter().enumerate() {
                    let of = |l: &[Vec4], none: Vec4| l.get(v).copied().unwrap_or(none);
                    add(spot(corners[i], nrm(v), uv(v), of(&src.col, Vec4::ONE), of(&src.extra, Vec4::ZERO)));
                }
            }
        }
    }
    let out = live.run_live(pack, &spots)?;
    let adds = matches!(m.alpha, Alpha::Add);
    let bright = |c: Vec3| { let b = c.max(Vec3::ZERO).dot(Vec3::new(0.2126, 0.7152, 0.0722)); if b.is_nan() { 1.0 } else { b } };
    if let Some(bake) = bake.filter(|_| adds) {
        for (t, r) in tris.iter_mut().zip(bake.run(pack, &insides, PAINTED_FROM)?) {
            t.light = bright(Vec3::from(r.color) + Vec3::from(r.glow));
        }
    }
    let light = |o: &LiveOut| if adds { bright(Vec3::from(o.color) + Vec3::from(o.glow)) } else { 1.0 };
    let each = if moving { 4 } else { 1 };
    let mut shown: Vec<Shown> = distances
        .iter()
        .enumerate()
        .map(|(n, &dist)| {
            let share = |alpha: &dyn Fn(&LiveOut, &Tri) -> f32, light: &dyn Fn(&LiveOut, &Tri) -> f32, keep: f32| {
                let one = |t: &Tri| {
                    let o = &out[t.first + n * each..][..each];
                    cut(alpha(&o[0], t)) * light(&o[0], t) * if moving { left(t, &o[1..], keep) } else { 1.0 }
                };
                tris.iter().map(one).sum::<f32>()
            };
            let meant = share(&|o, _| o.alpha, &|o, _| light(o), 1.0);
            let drawn = SCREENS.map(|(_, until)| {
                let x = ((dist - until / 1.5) / (until - until / 1.5)).clamp(0.0, 1.0);
                let keep = 1.0 - x * x * (3.0 - 2.0 * x);
                let mix = |paint: f32, own: f32| if keep > 0.0 { paint * (1.0 - keep) + own * keep } else { paint };
                share(&|o, t| mix(t.paint, o.alpha), &|o, t| mix(t.light, light(o)), keep)
            });
            Shown { dist, meant, drawn }
        })
        .collect();
    // As a share of the most that this much surface can show.
    let most = if moving {
        let whole = |n: usize| tris.iter().map(|t| left(t, &out[t.first + n * each..][1..each], 1.0)).sum::<f32>();
        (0..distances.len()).map(whole).fold(0.0, f32::max)
    } else {
        tris.len() as f32
    };
    let most = most.max(1e-9);
    for s in &mut shown {
        s.meant /= most;
        s.drawn = s.drawn.map(|v| v / most);
    }
    Ok(shown)
}

/// Lowest and highest place of a copy.
fn corners_of(src: &Source, to: &Affine3A) -> (f32, f32) {
    (0..8)
        .map(|k| {
            let pick = |i: usize| if k >> i & 1 == 0 { src.min[i] } else { src.max[i] };
            to.transform_point3(Vec3::new(pick(0), pick(1), pick(2))).y
        })
        .fold((f32::MAX, f32::MIN), |(a, b), y| (a.min(y), b.max(y)))
}

/// How large a triangle is once its corners have moved: nothing if it sinks by the height of the whole thing.
fn left(t: &Tri, moved: &[LiveOut], keep: f32) -> f32 {
    let by = [0, 1, 2].map(|i| {
        let o = Vec3::from(moved[i].offset);
        o * keep * (FURTHEST_MOVE / o.length().max(1e-4)).min(1.0)
    });
    if t.tall > 0.05 && by.iter().all(|o| o.y < -0.9 * t.tall) {
        return 0.0;
    }
    let area = |p: [Vec3; 3]| (p[1] - p[0]).cross(p[2] - p[0]).length();
    area([0, 1, 2].map(|i| t.corners[i] + by[i]))
}
