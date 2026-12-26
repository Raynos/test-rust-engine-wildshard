//! The crack proof for points that a shader moves. `prove` holds blocks against each other as their points are stored, but a
//! wave or the wind moves each point by numbers that every block keeps in steps of its own. Two blocks that read them a
//! little differently put the point that they share in two places, and what lies behind shows through the gap.
//!
//! So every place that two blocks share is moved here as the card does it, by the shader's own text, at several moments
//! and heights of the waves. No card is needed: see `run`.
//!
//! What it doesn't look at: a surface that moves beside one of another material, one that stands still, or the painted form
//! that a thing wears far away. "No crack" says nothing about those borders: look at them in a picture.

use crate::run::{Num, Text, Value};
use format::group::{self, Cluster, Group, parts};
use format::zone::{Unpacker, ZoneFile, half};
use format::point::decode_normal;
use format::{Material, NONE, Space};
use gpu::wgsl::{self, ZoneShader};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

/// Metres. A pixel at a metre's distance is a hundred times as wide.
pub const SEEN: f32 = 0.00001;
/// Seconds of the waves and of the wind, and how high the waves stand.
const MOMENTS: [(f32, f32); 14] = [
    (0.0, 1.0), (2.4, 1.0), (7.31, 0.5), (47.5, 1.0), (61.3, 1.0), (149.0, 0.25),
    (333.3, 1.0), (611.0, 0.5), (900.7, 1.0), (1003.9, 1.0), (1190.0, 1.0), (1199.9, 0.0),
    // Some faults grow for as long as the page is open: half an hour, and two hours.
    (1800.0, 1.0), (7200.0, 1.0),
];

/// What the vertex shader gets of a point, and how far each number may be off in this block.
#[derive(Clone, Copy, PartialEq)]
struct Told {
    normal: [i8; 2],
    uv: [f64; 2],
    color: [f32; 4],
    extra: [f32; 4],
    off: [f32; 9],
    finest: bool,
}

/// What one material has.
#[derive(Clone, Debug, Default)]
pub struct Moves {
    pub material: usize,
    pub name: String,
    /// Places that two blocks share which can be drawn side by side, and mean the same point there.
    pub shared: usize,
    /// Of those: moved to two places, further apart than `SEEN`.
    pub torn: usize,
    /// The same two between blocks of the finest form alone.
    pub finest: [usize; 2],
    /// The widest, in metres, and where.
    pub widest: f32,
    pub at: [f64; 3],
    /// Half of the torn ones are narrower than this.
    pub middle: f32,
    /// Why it couldn't be worked out.
    pub unknown: Option<String>,
}

struct Mover {
    text: Text,
    name: String,
    live: Vec<f32>,
}

impl Mover {
    fn away(&self, at: [f64; 3], t: &Told, m: &Material, z: &Space, moment: (f32, f32), louder: f32) -> Result<[f32; 3], String> {
        let pos = at.map(|v| v as f32);
        let eye = [pos[0] + 3.0, pos[1] + 1.5, pos[2] + 2.0];
        let v = Value::Many(vec![
            Value::row(&pos),
            Value::row(&decode_normal(t.normal)),
            Value::row(&t.uv.map(|v| v as f32)),
            Value::row(&t.color),
            Value::row(&t.extra),
            Value::row(&[0.0; 3]),
            Value::One(Num::F(0.31)),
            Value::One(Num::F(moment.0)),
            Value::row(&eye),
        ]);
        let rows = |r: &[[f32; 4]]| r.iter().map(|v| Value::row(v)).collect::<Vec<_>>();
        let textures = m.textures.iter().map(|t| Value::One(Num::U(*t))).collect();
        let material = Value::Many(vec![Value::Many(rows(&m.params)), Value::Many(textures)]);
        let mut zone = rows(&[z.sun_dir, z.sun_col, z.sky_zenith, z.sky_horizon, z.sky_ground, z.amb_up, z.amb_down, z.fog]);
        zone.extend(rows(&[[0.0; 4]; 4]));
        // What the engine knows and a zone file doesn't.
        let asked = |name: &str, args: &[Value]| match (name, args) {
            ("ws_sea", _) => Some(Ok(Value::row(&[moment.0 % 1200.0, moment.1]))),
            ("ws_live", [Value::One(Num::U(i))]) => {
                Some(self.live.get(*i as usize).map(|v| Value::One(Num::F(v * louder))).ok_or(format!("no live value {i}")))
            }
            _ => None,
        };
        let away = self.text.call(&format!("move_{}", self.name), vec![v, material, Value::Many(zone)], &asked)?.floats()?;
        let away: [f32; 3] = away.try_into().map_err(|_| "it doesn't give three numbers".to_string())?;
        // The engine lets nothing move further.
        let far = away.iter().map(|v| v * v).sum::<f32>().sqrt();
        Ok(away.map(|v| v * (2.0 / far.max(1e-4)).min(1.0)))
    }
}

/// How far a stored number may be off from the one that was meant, for a range of extra values.
fn step(range: [f32; 2], v: f32) -> f32 {
    if range[0] <= range[1] { (range[1] - range[0]) / 1023.0 } else { v.abs() * 2f32.powi(range[0] as i32 - 10) }
}

fn told(base: &Group, c: &Cluster, live: Option<(&Group, &Cluster)>, i: usize) -> Told {
    let p = &base.points[c.first_point as usize + i];
    let mut t = Told { normal: p.normal, uv: [0.0; 2], color: [1.0; 4], extra: [0.0; 4], off: [0.0; 9], finest: c.source == u16::MAX };
    t.color = p.color.map(|v| (v as f32 / 63.0).powi(2));
    t.color[3] = 1.0;
    for (g, c) in std::iter::once((base, c)).chain(live) {
        let q = &g.points[c.first_point as usize + i];
        if c.parts & parts::NORMAL != 0 {
            t.normal = q.normal;
        }
        if c.parts & parts::UV != 0 {
            let unit = 2f64.powi(c.uv_unit as i32);
            t.uv = q.uv.map(|v| v as f64 * unit);
            t.off[8] = unit as f32;
        }
        if c.parts & parts::AUTHOR != 0 {
            for k in 0..4 {
                let ([lo, hi], v) = (g.ranges[k], q.author[k] as f32 / 255.0);
                t.color[k] = half::decode(half::encode(lo + (hi - lo) * v * v));
                t.off[k] = (hi - lo) * 2.0 / 255.0;
            }
        }
        if c.parts & parts::EXTRA != 0 {
            for k in 0..4 {
                let v = group::extra(q.extra[k], g.ranges[4 + k]);
                t.extra[k] = half::decode(half::encode(v));
                t.off[4 + k] = step(g.ranges[4 + k], v) + v.abs() / 1024.0;
            }
        }
    }
    t
}

/// Do both blocks mean the same point? Then each number differs by the steps of its storage at most. What differs by more
/// was two points in the zone's source already: a leaf beside another, or an edge between two surfaces.
fn alike(a: &Told, b: &Told) -> bool {
    let near = |x: f32, y: f32, k: usize| (x - y).abs() <= a.off[k] + b.off[k];
    (0..4).all(|k| near(a.color[k], b.color[k], k) && near(a.extra[k], b.extra[k], 4 + k))
        && (0..2).all(|k| near(a.uv[k] as f32, b.uv[k] as f32, 8))
        && (0..2).all(|k| a.normal[k].abs_diff(b.normal[k]) <= 2)
}

/// Goes over all places of a finished zone file that blocks share, moved by their shader. One line of numbers for each
/// material that moves.
pub fn torn(file: &[u8]) -> Result<Vec<Moves>, String> {
    torn_at(file, &MOMENTS)
}

/// The same at moments of one's own: seconds that the page is open, and the height of the waves.
pub fn torn_at(file: &[u8], moments: &[(f32, f32)]) -> Result<Vec<Moves>, String> {
    let mut room = vec![0u128; file.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..file.len()].copy_from_slice(file);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&room)[..file.len()]).map_err(|e| e.to_string())?;
    let things = z.things().map_err(|e| e.to_string())?;
    let live: Vec<f32> = things.live.iter().map(|l| l.value).collect();
    let mut movers: Vec<Option<Result<Mover, String>>> = Vec::new();
    for m in things.materials {
        let f = (m.kind == 1 && m.shader != NONE).then(|| things.shader_functions.get(m.shader as usize)).flatten();
        movers.push(f.filter(|f| f.flags & 1 != 0).map(|f| {
            let name = String::from_utf8_lossy(&f.name).trim_end_matches('\0').to_string();
            let g = things.shader_groups.get(f.group as usize).ok_or("no such shader group")?;
            let own = things.wgsl.get(g.wgsl_offset as usize..).and_then(|t| t.get(..g.wgsl_len as usize));
            let shader = ZoneShader { name: name.clone(), wgsl: own.ok_or("its text is cut short")?.into(), moves: true };
            Ok(Mover { text: Text::read(&wgsl::group(&[shader], wgsl::Alpha::Solid))?, name, live: live.clone() })
        }));
    }

    // Groups that hold a group's coarser form are never drawn beside it.
    let many = z.groups.records.len() as u32;
    let mut above: Vec<FxHashSet<u32>> = Vec::with_capacity(many as usize);
    for g in 0..many {
        let mut all = FxHashSet::default();
        for &p in z.groups.parents(g).iter().filter(|&&p| (p as u32) < g) {
            all.insert(p as u32);
            all.extend(&above[p as usize]);
        }
        above.push(all);
    }

    type Place = (u16, u16, [i64; 3]);
    let read = |g: u32| -> Result<Vec<(Place, [f64; 3], Told)>, String> {
        let r = &z.groups.records[g as usize];
        if r.flags & format::group_flags::BATCH != 0 {
            return Ok(vec![]);
        }
        let mut u = Unpacker::default();
        let (mut base, mut near) = (Group::default(), Group::default());
        let bad = |e: format::Error| format!("group {g}: {e}");
        z.read_group(g, None, &mut u, &mut base).map_err(bad)?;
        let has = r.near != format::zone::NO_NEAR;
        if has {
            z.read_group(g, Some(&base), &mut u, &mut near).map_err(bad)?;
        }
        let mut out = vec![];
        for (k, c) in base.clusters.iter().enumerate() {
            if !movers.get(c.material as usize).is_some_and(|m| m.is_some()) {
                continue;
            }
            let live = has.then(|| (&near, &near.clusters[k])).filter(|(_, c)| c.points > 0);
            for i in 0..c.points as usize {
                let at = base.points[c.first_point as usize + i].at(c.unit);
                // In 1/65,536 m: finer than any grid.
                out.push(((r.model, c.material, at.map(|v| (v * 65536.0).round() as i64)), at, told(&base, c, live, i)));
            }
        }
        Ok(out)
    };
    let lists: Vec<_> = (0..many).into_par_iter().map(read).collect::<Result<_, String>>()?;
    let mut places: FxHashMap<Place, Vec<(u32, [f64; 3], Told)>> = FxHashMap::default();
    for (g, list) in lists.into_iter().enumerate() {
        for (place, at, told) in list {
            places.entry(place).or_default().push((g as u32, at, told));
        }
    }

    /// The widest at a place, the place, and the widest in the finest form.
    type Gap = (f32, [f64; 3], Option<f32>);
    let mut by: Vec<Moves> = Vec::new();
    for (m, mover) in movers.iter().enumerate().filter_map(|(m, v)| Some((m, v.as_ref()?))) {
        let mut out = Moves { material: m, ..Default::default() };
        let mover = match mover {
            Ok(v) => v,
            Err(e) => {
                by.push(Moves { unknown: Some(e.clone()), ..out });
                continue;
            }
        };
        out.name = mover.name.clone();
        let (material, space) = (&things.materials[m], &things.spaces[0]);
        let own: Vec<_> = places.iter().filter(|(k, _)| k.1 as usize == m).collect();
        let gaps = own.par_iter().map(|(_, list)| -> Result<Option<Gap>, String> {
            let mut widest = None;
            let mut finest: Option<f32> = None;
            for (i, (g, at, a)) in list.iter().enumerate() {
                for (h, _, b) in &list[..i] {
                    if g == h || above[*g as usize].contains(h) || above[*h as usize].contains(g) || !alike(a, b) {
                        continue;
                    }
                    let mut gap = 0f32;
                    let same = Told { off: a.off, finest: a.finest, ..*b } == *a;
                    for moment in moments.iter().filter(|_| !same) {
                        for louder in [1.0, 2.0] {
                            let [p, q] = [a, b].map(|t| mover.away(*at, t, material, space, *moment, louder));
                            let d: f32 = p?.iter().zip(q?).map(|(p, q)| (p - q).powi(2)).sum();
                            gap = gap.max(d.sqrt());
                        }
                    }
                    if a.finest && b.finest {
                        finest = Some(finest.map_or(gap, |f| f.max(gap)));
                    }
                    widest = Some((widest.map_or(0.0, |w: (f32, _)| w.0).max(gap), *at));
                }
            }
            Ok(widest.map(|(w, at)| (w, at, finest)))
        });
        match gaps.collect::<Result<Vec<_>, String>>() {
            Err(e) => out.unknown = Some(e),
            Ok(all) => {
                let shared: Vec<_> = all.into_iter().flatten().collect();
                let mut torn: Vec<_> = shared.iter().copied().filter(|g| g.0 > SEEN).collect();
                torn.sort_by(|a, b| a.0.total_cmp(&b.0));
                (out.shared, out.torn) = (shared.len(), torn.len());
                out.middle = torn.get(torn.len() / 2).map_or(0.0, |g| g.0);
                (out.widest, out.at) = torn.last().map_or((0.0, [0.0; 3]), |g| (g.0, g.1));
                let finest: Vec<f32> = shared.iter().filter_map(|g| g.2).collect();
                out.finest = [finest.len(), finest.iter().filter(|g| **g > SEEN).count()];
            }
        }
        by.push(out);
    }
    Ok(by)
}

/// The proof: what it went over, or what it found.
pub fn whole(file: &[u8]) -> Result<String, String> {
    let all = torn(file)?;
    let line = |m: &Moves| match &m.unknown {
        Some(e) => format!("  material {} ({}): not worked out: {e}", m.material, m.name),
        None if m.torn == 0 => format!("  {}: {} shared places stay together", m.name, m.shared),
        None => format!(
            "  {}: {} of {} shared places are torn apart, half of them by more than {:.3} mm, the widest by {:.3} mm at {:.2?}; in the finest form alone {} of {}",
            m.name, m.torn, m.shared, m.middle * 1000.0, m.widest * 1000.0, m.at, m.finest[1], m.finest[0]
        ),
    };
    let lines = all.iter().map(line).collect::<Vec<_>>().join("\n");
    if all.iter().any(|m| m.torn > 0 || m.unknown.is_some()) {
        return Err(format!("crack: blocks don't move together\n{lines}"));
    }
    Ok(format!("No crack where shaders move points: {} materials\n{lines}", all.len()))
}
