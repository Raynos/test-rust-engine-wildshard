//! The small tables: spaces, materials, movers, lights and the rest.

use crate::cook::corners;
use crate::scene::{Set, Source};
use crate::shader::group_shaders;
use crate::texture::{Pictures, tiles};
use crate::wspack::{Alpha, Ease, Edge, Kind, MoverKind, Pack, Result, RideKind, Screen, Side};
use format::types::*;
use format::write::ShardParts;
use format::{NONE, name_hash};
use glam::{Quat, Vec3};

/// Box that everything a mover carries can reach, in zone metres.
#[derive(Clone, Copy, Debug)]
pub struct Swept {
    pub min: Vec3,
    pub max: Vec3,
}
impl Swept {
    pub fn sphere(&self) -> [f64; 4] {
        if self.min.x > self.max.x {
            return [0.0; 4];
        }
        let (c, r) = ((self.min + self.max) / 2.0, (self.max - self.min).length() / 2.0);
        [c.x as f64, c.y as f64, c.z as f64, r as f64 * 1.0001 + 0.01]
    }
}

/// Pose of a mover in its parent's frame, `u` of the way through its loop.
pub fn pose(keys: &[[f32; 8]], smooth: bool, u: f32) -> (Vec3, Quat) {
    let at = |k: &[f32; 8]| {
        let q = Quat::from_slice(&k[4..]);
        (Vec3::from_slice(&k[1..4]), if q.length_squared() > 0.5 { q.normalize() } else { Quat::IDENTITY })
    };
    let Some(first) = keys.first() else {
        return (Vec3::ZERO, Quat::IDENTITY);
    };
    let next = keys.partition_point(|k| k[0] <= u);
    let a = &keys[next.saturating_sub(1)];
    let b = keys.get(next).unwrap_or(first);
    let span = if next < keys.len() { b[0] - a[0] } else { 1.0 - a[0] + first[0] };
    let mut t = if span > 0.0 { ((u - a[0]) / span).clamp(0.0, 1.0) } else { 0.0 };
    if smooth {
        t = t * t * (3.0 - 2.0 * t);
    }
    let ((pa, qa), (pb, qb)) = (at(a), at(b));
    (pa.lerp(pb, t), qa.slerp(qb, t))
}

/// Where each mover's load can be, sampled along its loop and those of its parents.
pub fn swept_boxes(pack: &Pack, sets: &[Set], src: &[Source]) -> Result<Vec<Swept>> {
    let movers = &pack.json.movers;
    let mut keys = Vec::new();
    for m in movers {
        keys.push(pack.vectors::<8>(m.keys, &m.name)?);
    }
    let mut out = Vec::new();
    for i in 0..movers.len() {
        // The load as a sphere around the mover's own origin: turning can't leave it.
        let mut reach = 0f32;
        for s in sets.iter().filter(|s| s.mover == Some(i)) {
            for p in &s.list {
                for c in corners(src[s.mesh].min, src[s.mesh].max) {
                    reach = reach.max(p.to.transform_point3(c).length());
                }
            }
        }
        // A box around the origin's path, in the frame of the zone. Parents on loops of
        // their own can be anywhere on them, so their boxes add up.
        let (mut min, mut max) = (Vec3::INFINITY, Vec3::NEG_INFINITY);
        let m = &movers[i];
        let steps = (keys[i].len() * 16).clamp(64, 4096);
        for k in 0..=steps {
            let (p, _) = pose(&keys[i], m.ease == Ease::Smooth, k as f32 / steps as f32);
            min = min.min(p);
            max = max.max(p);
        }
        if let Some(w) = &m.wave {
            let d = (Vec3::from(w.axis).normalize_or_zero() * w.metres).abs();
            min -= d;
            max += d;
        }
        if m.parent >= 0 {
            let far = min.abs().max(max.abs()).length() + reach;
            let p: &Swept = &out[m.parent as usize];
            out.push(Swept { min: p.min - far, max: p.max + far });
        } else {
            out.push(Swept { min: min - reach, max: max + reach });
        }
    }
    Ok(out)
}

fn with(v: [f32; 3], w: f32) -> [f32; 4] {
    [v[0], v[1], v[2], w]
}

/// A space as shaders see it.
pub fn zone_row(s: &crate::wspack::Space) -> [[f32; 4]; 8] {
    let (dir, color) = s.sun.as_ref().map_or(([0.0; 3], [0.0; 3]), |s| {
        (Vec3::from(s.dir).normalize_or(Vec3::Y).to_array(), s.color)
    });
    let low = s.fog.low.as_ref().map_or([0.0; 2], |l| [l.density, l.height]);
    [
        with(dir, s.fog.start),
        with(color, s.exposure),
        with(s.sky.zenith, low[0]),
        with(s.sky.horizon, low[1]),
        with(s.sky.ground, s.glow.unwrap_or(0.0)),
        with(s.ambient.up, 1.0 - s.fog.most.unwrap_or(1.0)),
        with(s.ambient.down, 0.0),
        with(s.fog.color, s.fog.density),
    ]
}

fn text<const N: usize>(s: &str) -> [u8; N] {
    let mut out = [0; N];
    // Never cut a letter in half, and leave a zero at the end.
    let mut n = s.len().min(N - 1);
    while !s.is_char_boundary(n) {
        n -= 1;
    }
    out[..n].copy_from_slice(&s.as_bytes()[..n]);
    out
}

/// What the light at a point follows from, beside its own looks.
#[derive(Default)]
pub struct Lamps {
    pub lights: Vec<Light>,
    pub live: Vec<LiveValue>,
    /// Exposure, by space.
    pub exposure: Vec<f32>,
}
/// All lamps of a zone, in the order of the file.
pub fn lamps(j: &crate::wspack::Json) -> Lamps {
    let signed = |v: Option<usize>| v.map_or(-1, |v| v as i32);
    let mut lights = Vec::with_capacity(j.lights.len());
    for l in &j.lights {
        let (cone, pulse) = (l.cone.as_ref(), l.pulse.as_ref());
        lights.push(Light {
            pos: l.pos,
            range: l.range,
            color: l.color,
            space: l.space as u32,
            cone_dir: cone.map_or([0.0; 3], |c| c.dir),
            cone_inner: cone.map_or(0.0, |c| c.inner),
            cone_outer: cone.map_or(0.0, |c| c.outer),
            pulse_period: pulse.map_or(0.0, |p| p.period),
            pulse_min: pulse.map_or(1.0, |p| p.min),
            mover: signed(l.mover),
            live: signed(l.live),
            ..Default::default()
        });
    }
    Lamps {
        lights,
        live: j.live.iter().map(|l| LiveValue { name: text(&l.name), value: l.value }).collect(),
        exposure: j.spaces.iter().map(|s| zone_row(s)[1][3]).collect(),
    }
}

pub fn fill(
    pack: &Pack,
    pictures: &Pictures,
    swept: &[Swept],
    out: &mut ShardParts,
) -> Result<()> {
    let j = &pack.json;
    let opt = |v: Option<usize>| v.map_or(NONE, |v| v as u32);
    let shaders = group_shaders(pack, out)?;
    for s in &j.spaces {
        let r = zone_row(s);
        let mut grade = 0;
        if let Some(table) = s.grade {
            let mut t: GradeTable = bytemuck::Zeroable::zeroed();
            t.0.copy_from_slice(pack.texels(table, "grade")?);
            // Spaces often share one.
            let same = out.grades.iter().position(|o| *o == t);
            grade = same.unwrap_or(out.grades.len()) as u32 + 1;
            if same.is_none() {
                out.grades.push(t);
            }
        }
        // `air_of` in crates/client/src/zone.rs reads them. They have no names in types.rs, or everybody would load all tables again.
        let mut reserved = [0.0; 15];
        [reserved[0], reserved[1]] = [s.fog.height, s.fog.beyond].map(|v| v.unwrap_or(0.0));
        out.spaces.push(Space {
            sun_dir: r[0],
            sun_col: r[1],
            sky_zenith: r[2],
            sky_horizon: r[3],
            sky_ground: r[4],
            amb_up: r[5],
            amb_down: r[6],
            fog: r[7],
            halo: with(s.halo, 0.0),
            box_min: [s.bounds[0], s.bounds[1], s.bounds[2]],
            name: name_hash(&s.name),
            box_max: [s.bounds[3], s.bounds[4], s.bounds[5]],
            sky_material: opt(s.sky.material),
            grade,
            sun_fog: match (&s.fog.sun, &s.fog.veil) {
                (Some(f), _) => with(f.color, f.power),
                (None, Some(v)) => with(v.color, -v.density),
                (None, None) => [0.0; 4],
            },
            reserved,
        });
    }
    for o in &j.openings {
        let mut quad = [[0.0; 3]; 4];
        quad.copy_from_slice(&o.quad);
        out.openings.push(Opening {
            from: o.from as u16,
            to: o.to as u16,
            reserved: [0; 3],
            quad,
        });
    }
    let looks = pack.far_looks()?;
    for (m, look) in j.materials.iter().zip(&looks) {
        let mut r = Material {
            name: name_hash(&m.name),
            alpha: match m.alpha {
                Alpha::Opaque => alpha::OPAQUE,
                Alpha::Mask => alpha::MASK,
                Alpha::Blend => alpha::BLEND,
                Alpha::Add => alpha::ADD,
            },
            double_sided: (m.side == Side::Double) as u8,
            screen: match m.screen {
                None => 0,
                Some(Screen::Refract) => 1,
                Some(Screen::Mirror) => 2,
            },
            shader: NONE,
            cutoff: m.cutoff.unwrap_or(0.5),
            textures: [NONE; 16],
            flags: if m.fog == Some(false) { material_flags::NO_FOG } else { 0 },
            ..Default::default()
        };
        if let Some(s) = &m.standard {
            r.color = s.color;
            r.rough = s.rough;
            r.metal = s.metal;
            r.emissive = s.emissive;
            r.flags |= s.vertex_color as u32 * material_flags::VERTEX_COLOR;
            r.textures[0] = opt(s.map);
            r.textures[1] = opt(s.normal);
        }
        if let Some(s) = &m.surface {
            r.kind = 1;
            r.shader = shaders[s.shader];
            r.flags |= (m.painted == Some(false)) as u32 * material_flags::NEVER_PAINTED;
            r.flags |= m.meanwhile.map_or(0, |w| material_flags::MEANWHILE[w as usize]);
            for (i, v) in s.params.iter().enumerate() {
                r.params[i / 4][i % 4] = *v;
            }
            for (i, t) in s.textures.iter().enumerate() {
                r.textures[i] = *t as u32;
            }
        }
        if let (Some(k), Some(far)) = (look, &m.far) {
            r.flags |= material_flags::KEEPS[*k as usize];
            for (turns, t) in r.turns.iter_mut().zip(&far.turns) {
                *turns = crate::half::encode(*t);
            }
        }
        out.materials.push(r);
    }
    tiles(pictures, pack, out);
    let exact = out.textures.iter().filter(|t| t.form == format::zone::texture_form::EXACT8);
    let mips = exact.flat_map(|t| &out.texture_mips[t.first_mip as usize..][..t.mips as usize]);
    // Those that several small mips share count once for each, which is a few too many.
    let numbers: u32 = mips.map(|m| u32::from(m.tiles_x) * u32::from(m.tiles_y)).sum();
    if numbers > format::zone::MOST_NUMBERS {
        return Err(format!("its exact pictures have {numbers} tiles, and {} is the most", format::zone::MOST_NUMBERS));
    }
    for (m, s) in j.movers.iter().zip(swept) {
        let keys = pack.vectors::<8>(m.keys, &m.name)?;
        let (spin, wave) = (m.spin.as_ref(), m.wave.as_ref());
        out.movers.push(Mover {
            name: name_hash(&m.name),
            kind: match m.kind {
                MoverKind::Track => 0,
                MoverKind::Switch => 1,
                MoverKind::Craft => 2,
            },
            ease: (m.ease == Ease::Smooth) as u8,
            parent: m.parent,
            period: m.period,
            phase: m.phase,
            first_key: out.clip_keys.len() as u32,
            key_count: keys.len() as u32,
            spin_turns: spin.map_or(0.0, |s| s.turns_per_period),
            spin_axis: spin.map_or([0.0; 3], |s| s.axis),
            wave_metres: wave.map_or(0.0, |w| w.metres),
            wave_axis: wave.map_or([0.0; 3], |w| w.axis),
            wave_times: wave.map_or(0.0, |w| w.times),
            swept_min: s.min.to_array(),
            swept_max: s.max.to_array(),
            ..Default::default()
        });
        out.clip_keys.extend(keys.iter().map(|k| ClipKey {
            time: k[0],
            pos: [k[1], k[2], k[3]],
            rot: [k[4], k[5], k[6], k[7]],
        }));
    }
    let lamps = lamps(j);
    out.lights.extend(lamps.lights);
    out.live.extend(lamps.live);
    out.spawns.extend(j.spawns.iter().map(|s| Spawn { pos: s.pos, facing: s.facing }));
    out.rides.extend(j.rides.iter().map(|r| Ride {
        name: name_hash(&r.name),
        kind: match r.kind {
            RideKind::Board => 0,
            RideKind::Animal => 1,
            RideKind::Boat => 2,
            RideKind::Flyer => 3,
            RideKind::Swimmer => 4,
        },
        mover: r.mover,
        facing: r.facing,
        pos: r.pos,
        cruise: r.cruise,
        boost: r.boost,
        reserved: [0; 3],
    }));
    let side = |e: Edge| match e {
        Edge::North => 0,
        Edge::South => 1,
        Edge::East => 2,
        Edge::West => 3,
        Edge::Middle => 4,
    };
    for r in &j.routes {
        let first_point = out.route_points.len() as u32;
        let points = pack.vectors::<3>(r.pts, &r.name)?;
        out.route_points.extend(points.iter().map(|&pos| RoutePoint { pos }));
        out.routes.push(Route {
            name: name_hash(&r.name),
            first_point,
            point_count: points.len() as u32,
            width: r.width,
            from: side(r.from),
            to: side(r.to),
            ..Default::default()
        });
    }
    Ok(())
}

/// Kinds of placement that thin out rather than merge.
pub fn is_plant(kind: Kind) -> bool {
    kind == Kind::Plant
}
