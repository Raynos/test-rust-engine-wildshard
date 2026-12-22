//! Finds props that a zone's author baked into large meshes over and over. The cook can only
//! store something once if the pack says that it is a copy.

use crate::wspack::Result;
use crate::scene::{Source, sets, sources};
use crate::wspack::Pack;
use glam::Vec3;
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use std::fmt::Write;

/// Triangles, then two ratios of edge lengths that stay the same when a copy is moved,
/// turned or scaled evenly.
type Kind = (u32, i32, i32);

struct Piece {
    kind: Kind,
    /// Metres from corner to corner.
    size: f32,
}

#[derive(Default)]
struct Seen {
    copies: usize,
    size: f32,
    /// Copies in each mesh.
    meshes: FxHashMap<usize, usize>,
}

/// The connected pieces of a mesh. Points within 2 mm count as one.
fn split(m: &Source) -> Vec<Piece> {
    let mut places: FxHashMap<[i32; 3], u32> = FxHashMap::default();
    let ids: Vec<u32> = m
        .pos
        .iter()
        .map(|p| {
            let n = places.len() as u32;
            *places.entry((*p * 500.0).round().as_ivec3().to_array()).or_insert(n)
        })
        .collect();
    let mut root: Vec<u32> = (0..places.len() as u32).collect();
    fn find(root: &mut [u32], mut i: u32) -> u32 {
        while root[i as usize] != i {
            root[i as usize] = root[root[i as usize] as usize];
            i = root[i as usize];
        }
        i
    }
    for t in &m.tris {
        let [a, b, c] = t.map(|v| find(&mut root, ids[v as usize]));
        let least = a.min(b).min(c);
        for v in [a, b, c] {
            root[v as usize] = least;
        }
    }
    // Triangles, sums over the edges, and the box.
    let mut sums: FxHashMap<u32, (u32, [f64; 3], Vec3, Vec3)> = FxHashMap::default();
    for t in &m.tris {
        let s = sums
            .entry(find(&mut root, ids[t[0] as usize]))
            .or_insert((0, [0.0; 3], Vec3::INFINITY, Vec3::NEG_INFINITY));
        let p = t.map(|v| m.pos[v as usize]);
        let mut e = [p[0].distance(p[1]), p[1].distance(p[2]), p[2].distance(p[0])].map(f64::from);
        e.sort_by(f64::total_cmp);
        s.0 += 1;
        s.1[0] += e.iter().sum::<f64>();
        s.1[1] += e.iter().map(|e| e * e).sum::<f64>();
        s.1[2] += e[0] * e[2];
        s.2 = p.iter().fold(s.2, |a, b| a.min(*b));
        s.3 = p.iter().fold(s.3, |a, b| a.max(*b));
    }
    let percent = |v: f64| (v.max(1e-9).ln() * 100.0).round() as i32;
    sums.into_values()
        .map(|(n, [sum, squares, mixed], min, max)| Piece {
            kind: (
                n,
                percent(squares * n as f64 / (sum * sum).max(1e-18)),
                percent(mixed / squares.max(1e-18)),
            ),
            size: min.distance(max),
        })
        .collect()
}

/// What `cook pieces` prints.
pub fn pieces(bytes: &[u8]) -> Result<String> {
    let pack = Pack::read(bytes)?;
    let src = sources(&pack)?;
    let mut placed = vec![0; src.len()];
    for s in sets(&pack)? {
        placed[s.mesh] += s.list.len();
    }
    let once: Vec<usize> = (0..src.len()).filter(|&m| placed[m] == 1).collect();
    let split: Vec<Vec<Piece>> = once.par_iter().map(|&m| split(&src[m])).collect();
    let mut kinds: FxHashMap<Kind, Seen> = FxHashMap::default();
    let limits = [0.25f32, 0.5, 1.0, 2.0];
    let mut small = [0usize; 4];
    let (mut all, mut number) = (0, 0);
    for (m, list) in once.iter().zip(&split) {
        for p in list {
            let n = p.kind.0 as usize;
            (all, number) = (all + n, number + 1);
            for (s, limit) in small.iter_mut().zip(limits) {
                *s += if p.size < limit { n } else { 0 };
            }
            let k = kinds.entry(p.kind).or_default();
            k.copies += 1;
            k.size = k.size.max(p.size);
            *k.meshes.entry(*m).or_default() += 1;
        }
    }
    let mut out = String::new();
    let part = |n: usize| 100.0 * n as f64 / all.max(1) as f64;
    let often: Vec<(&Kind, &Seen)> = kinds.iter().filter(|k| k.1.copies >= 8).collect();
    let held: usize = often.iter().map(|(k, s)| k.0 as usize * s.copies).sum();
    let least: usize = often.iter().map(|(k, _)| k.0 as usize).sum();
    let _ = writeln!(
        out,
        "{} ({})\n  {} meshes are placed only once: {all} triangles in {number} pieces of {} kinds\n  \
         kinds used 8 times or more: {} with {held} triangles ({:.0}%), or {least} if each were \
         stored once",
        pack.json.zone.name,
        pack.json.zone.slug,
        once.len(),
        kinds.len(),
        often.len(),
        part(held)
    );
    let shares = small.iter().zip(limits).map(|(&n, l)| format!("{:.0}% under {l} m", part(n)));
    let _ = writeln!(out, "  triangles in small pieces: {}", shares.collect::<Vec<_>>().join(", "));
    let saves = |k: &Kind, s: &Seen| k.0 as usize * (s.copies - 1);
    let mut top: Vec<(&Kind, &Seen)> = kinds.iter().collect();
    top.sort_by_key(|(k, s)| (std::cmp::Reverse(saves(k, s)), **k));
    let name = |m: usize| &pack.json.meshes[m].name;
    let _ = writeln!(out, "\n  copies  triangles  up to     would save  mostly in");
    for (k, s) in top.iter().take(20).filter(|(k, s)| saves(k, s) > 0) {
        let Some((m, _)) = s.meshes.iter().max_by_key(|m| (m.1, std::cmp::Reverse(m.0))) else { continue };
        let _ = writeln!(
            out,
            "  {:>6}  {:>9}  {:>5.2} m  {:>10}  {}",
            s.copies,
            k.0,
            s.size,
            saves(k, s),
            name(*m)
        );
    }
    let mut by_mesh: Vec<(usize, usize, usize)> = once
        .iter()
        .zip(&split)
        .map(|(&m, l)| {
            let copies = l.iter().filter(|p| kinds[&p.kind].copies >= 8);
            (copies.map(|p| p.kind.0 as usize).sum(), m, l.len())
        })
        .collect();
    by_mesh.sort_by_key(|m| (std::cmp::Reverse(m.0), m.1));
    let _ = writeln!(out, "\n  repeated  of all triangles  pieces  mesh");
    for (n, m, l) in by_mesh.into_iter().take(12).filter(|m| m.0 > 0) {
        let _ = writeln!(out, "  {n:>8}  {:>16}  {l:>6}  {}", src[m].tris.len(), name(m));
    }
    out.push_str(
        "\n  Pieces are matched by triangle count and edge lengths, not point by point. Join\n  \
         whole props before making copies: each placement has a cost of its own.\n",
    );
    Ok(out)
}
