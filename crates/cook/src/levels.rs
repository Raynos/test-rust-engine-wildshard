//! Every step of every model out of a large file, in plain numbers, for whoever wants to draw or count them.

use format::Shard;
use format::lod::K_OVER_LIMIT;
use glam::{DVec3, Vec3};
use rustc_hash::FxHashMap;

/// A cluster with the distances between which it's drawn. They count from the edge of `sphere`, which holds its group,
/// for 1,964 rows at 60 degrees and a model as large as it was made. From `to` on, its coarser form has taken over whole.
pub struct Level {
    pub model: u32,
    pub group: u32,
    /// The group whose coarser form this is a part of, or `format::NONE`.
    pub source: u32,
    pub sphere: [f32; 4],
    pub from: f32,
    pub to: f32,
    pub flags: u32,
    pub group_flags: u32,
    /// Metres of the model, and the painted colour: linear light's square root, then opacity or more.
    pub tris: Vec<[Vec3; 3]>,
    pub colors: Vec<[[u8; 4]; 3]>,
}

/// All of them, and how many copies of each model the zone places.
pub fn read(file: &[u8]) -> Result<(Vec<Level>, FxHashMap<u32, u32>), String> {
    let (levels, copies, _) = read_ends(file)?;
    Ok((levels, copies))
}

/// The same, and up to which distance any copy of a model is drawn, counted for a model as large as it was made. After that
/// the zone's own shape stands for it, or it's gone, so nobody sees its coarser forms.
pub type Read = (Vec<Level>, FxHashMap<u32, u32>, FxHashMap<u32, f32>);
pub fn read_ends(file: &[u8]) -> Result<Read, String> {
    let say = |e| format!("{e:?}");
    let s = Shard::parse(file).map_err(say)?;
    let pages = s.decode_all_pages().map_err(say)?;
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let until = |g: u32| s.tables.groups.get(g).map_or(0.0, |g| g.error * K_OVER_LIMIT);
    let (mut out, mut copies, mut ends) = (Vec::new(), FxHashMap::default(), FxHashMap::default());
    for (i, e) in s.tables.pages.iter().enumerate() {
        let b = &bytes[i * format::PAGE_SIZE..][..format::PAGE_SIZE];
        if e.kind == format::page_kind::INSTANCES {
            let (runs, list) = format::Page::parse_instances(b).map_err(say)?;
            for r in runs {
                *copies.entry(r.model as u32).or_insert(0) += r.count as u32;
                let end = if r.gone_at > 0.0 { r.gone_at.min(until(e.first_group)) } else { until(e.first_group) };
                let least = list[r.first as usize..][..r.count as usize].iter().map(|c| c.scale.map(|v| crate::half::decode(v).abs()).into_iter().fold(0.0, f32::max));
                let most = ends.entry(r.model as u32).or_insert(0f32);
                *most = least.map(|size| end / size.max(1e-3)).fold(*most, f32::max);
            }
        }
        if e.kind != format::page_kind::GEOMETRY {
            continue;
        }
        let p = format::Page::parse(b).map_err(say)?;
        for c in p.clusters {
            let scale = 2f32.powi(-(c.grid_log2 as i32));
            let point = |v: u8| &p.points[c.first_point as usize + v as usize];
            let at = |v: u8| Vec3::from(c.origin) + Vec3::from(point(v).pos().map(|v| v as f32)) * scale;
            let Some(group) = s.tables.groups.get(c.group) else { continue };
            let tris = &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize];
            out.push(Level {
                model: group.model as u32,
                group: c.group,
                source: c.source,
                sphere: group.sphere,
                from: until(c.source),
                to: until(c.group),
                flags: c.flags,
                group_flags: group.flags as u32,
                tris: tris.iter().map(|t| [at(t[0]), at(t[1]), at(t[2])]).collect(),
                colors: tris.iter().map(|t| [t[0], t[1], t[2]].map(|v| point(v).color())).collect(),
            });
        }
    }
    Ok((out, copies, ends))
}

/// Little endian, all of four bytes. First `LVL1`, the number of models and of clusters. By model: number, copies.
/// By cluster: model, group, sphere (x, y, z, radius), from, to, flags, the group's flags, the number of triangles, and
/// for each triangle nine numbers of place and three times r, g, b, a in a byte each.
pub fn plain(levels: &[Level], copies: &FxHashMap<u32, u32>, only: Option<u32>) -> Vec<u8> {
    let list: Vec<&Level> = levels.iter().filter(|l| only.is_none_or(|m| m == l.model)).collect();
    let mut models: Vec<u32> = list.iter().map(|l| l.model).collect();
    models.sort_unstable();
    models.dedup();
    let mut out = b"LVL1".to_vec();
    let put = |out: &mut Vec<u8>, v: &[u32]| v.iter().for_each(|v| out.extend(v.to_le_bytes()));
    put(&mut out, &[models.len() as u32, list.len() as u32]);
    for m in models {
        put(&mut out, &[m, if m == 0 { 1 } else { copies.get(&m).copied().unwrap_or(0) }]);
    }
    for l in list {
        put(&mut out, &[l.model, l.group]);
        put(&mut out, &l.sphere.map(f32::to_bits));
        put(&mut out, &[l.from.to_bits(), l.to.to_bits(), l.flags, l.group_flags, l.tris.len() as u32]);
        for (t, c) in l.tris.iter().zip(&l.colors) {
            put(&mut out, &t.map(|p| p.to_array().map(f32::to_bits)).concat());
            put(&mut out, &c.map(u32::from_le_bytes));
        }
    }
    out
}

/// The largest and the second of the three sizes of a few points, and the way of the first: where they spread most.
pub fn sizes(points: &[DVec3]) -> (f64, f64, DVec3) {
    let middle = points.iter().sum::<DVec3>() / points.len().max(1) as f64;
    let far = |f: &dyn Fn(DVec3) -> DVec3| points.iter().map(|&p| f(p - middle)).fold(DVec3::ZERO, |a, v| if v.length_squared() > a.length_squared() { v } else { a });
    let mut along = far(&|p| p).normalize_or_zero();
    for _ in 0..8 {
        let next = points.iter().map(|&p| (p - middle) * (p - middle).dot(along)).sum::<DVec3>().normalize_or_zero();
        if next == DVec3::ZERO {
            break;
        }
        along = next;
    }
    let across = far(&|p| p - along * p.dot(along)).normalize_or_zero();
    let span = |a: DVec3| {
        let (lo, hi) = points.iter().map(|p| (*p - middle).dot(a)).fold((f64::MAX, f64::MIN), |r, d| (r.0.min(d), r.1.max(d)));
        (hi - lo).max(0.0)
    };
    (span(along), span(across), along)
}
