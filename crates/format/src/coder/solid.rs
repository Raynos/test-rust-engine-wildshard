//! Pages of solid triangles. A leaf keeps its eight triangles and its place in the list, since boxes and
//! shapes hang on that. Inside a leaf the writer takes them in the order that costs least, and it numbers
//! the points by their first use.

use super::model::size;
use super::{BAD, Coder, Decoder, OF_SOLIDS, Tables, first};
use crate::read::Result;
use crate::solid::{COPIES, LEAF, PageHead, SLOT, write_triangles};

/// The first byte of such a page. One of zstd starts with 0x28.
pub const MARK: u8 = super::VERSION;
/// How many of the last open edges a triangle can be found over.
const EDGES: usize = 16;
const TRIANGLES: usize = first(10);
const PLACES: usize = first(11);

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Triangles {
    pub kind: u32,
    pub origin: [f32; 3],
    pub step: f32,
    pub points: Vec<[u16; 3]>,
    /// Whole leaves, filled up with triangles of one point.
    pub tris: Vec<[u16; 3]>,
    pub kinds: Vec<u8>,
}

/// Filling, or as good as that: nothing can hit a line.
pub fn empty(t: &[u16; 3]) -> bool {
    t[0] == t[1] || t[1] == t[2] || t[2] == t[0]
}

/// What the writer has: triangles that aren't written yet, and the numbers of the points that are.
struct Known<'a> {
    page: &'a Triangles,
    number: Vec<u16>,
}

pub fn page<C: Coder>(c: &mut C, s: Option<&Triangles>) -> Result<Triangles> {
    let mut o = Triangles { kind: c.bits(s.map_or(0, |s| s.kind), 1), ..Default::default() };
    for k in 0..3 {
        o.origin[k] = f32::from_bits(c.word(s.map_or(0, |s| s.origin[k].to_bits())));
    }
    o.step = f32::from_bits(c.word(s.map_or(0, |s| s.step.to_bits())));
    let leaves = c.bits(s.map_or(0, |s| (s.tris.len() / LEAF) as u32), 12) as usize;
    if size_of::<PageHead>() + leaves * LEAF * 7 > 4 * SLOT {
        return Err(BAD);
    }
    let mut known = s.map(|page| Known { page, number: vec![u16::MAX; page.points.len()] });
    let mut edges: Vec<[u16; 3]> = Vec::with_capacity(leaves * LEAF * 3);
    let (mut last_kind, mut before) = (0u8, 2);
    for leaf in 0..leaves {
        let mut left: Vec<([u16; 3], u8)> = known.as_ref().map_or(vec![], |k| {
            let of = leaf * LEAF..(leaf + 1) * LEAF;
            k.page.tris[of.clone()].iter().copied().zip(k.page.kinds[of].iter().copied()).filter(|t| !empty(&t.0)).collect()
        });
        let n = LEAF as u32 - c.token(TRIANGLES + 7, LEAF as u32 - left.len() as u32).min(LEAF as u32);
        for _ in 0..n {
            let mut t = [0u16; 3];
            let mut kind = 0;
            let mut how = 0;
            if let Some(k) = &known {
                (t, kind, how) = next(k, &mut left, &edges);
            }
            let number = |k: &Option<Known>, v: u16| k.as_ref().map_or(0, |k| k.number[v as usize]);
            let how = c.token(TRIANGLES + if edges.is_empty() { 8 } else { before }, how);
            let (edge, old) = (how as usize % (EDGES + 1), how as usize > EDGES);
            before = match (edge, old) {
                (0, false) => 0,
                (1, false) => 1,
                (EDGES, _) => 2,
                (0, true) => 3,
                (1, true) => 4,
                (_, false) => 5,
                _ => 6,
            };
            let (mut tri, mut d, mut done) = ([0u16; 3], None, 0);
            if edge < EDGES {
                let at = edges.len().checked_sub(1 + edge).ok_or(BAD)?;
                let e = std::mem::replace(&mut edges[at], [u16::MAX; 3]);
                if e[0] == u16::MAX {
                    return Err(BAD);
                }
                (tri, d, done) = ([e[0], e[1], 0], Some(e[2]), 2);
            }
            for j in done..3 {
                let old = if j == 2 { old } else { c.token(TRIANGLES + 9, (number(&known, t[j]) != u16::MAX) as u32) != 0 };
                let top = o.points.len();
                if old {
                    let below = c.number(TRIANGLES + 10 + (done == 0) as usize, if s.is_some() { top as u32 - 1 - number(&known, t[j]) as u32 } else { 0 });
                    tri[j] = top.checked_sub(1).and_then(|v| v.checked_sub(below as usize)).ok_or(BAD)? as u16;
                    continue;
                }
                let true_place = known.as_ref().map(|k| k.page.points[t[j] as usize]);
                let at = |v: u16| o.points[v as usize];
                let guess = match (j, d) {
                    (0, _) => o.points.last().copied().unwrap_or_default(),
                    (2, Some(d)) => {
                        let (a, b, d) = (at(tri[0]), at(tri[1]), at(d));
                        std::array::from_fn(|k| a[k].wrapping_add(b[k]).wrapping_sub(d[k]))
                    }
                    _ => at(tri[0]),
                };
                let mut p = [0u16; 3];
                let mut most = 0;
                for k in 0..3 {
                    let off = c.signed(
                        PLACES + most + if d.is_some() { 0 } else { 3 },
                        true_place.map_or(0, |p| p[k].wrapping_sub(guess[k]) as i16 as i32),
                    );
                    p[k] = guess[k].wrapping_add(off as u16);
                    most = most.max(size(off));
                }
                tri[j] = top as u16;
                if let Some(k) = &mut known {
                    k.number[t[j] as usize] = top as u16;
                }
                o.points.push(p);
            }
            edges.push([tri[0], tri[2], tri[1]]);
            edges.push([tri[2], tri[1], tri[0]]);
            if done == 0 {
                edges.push([tri[1], tri[0], tri[2]]);
            }
            if c.token(TRIANGLES + 12, (kind != last_kind) as u32) != 0 {
                last_kind = c.bits(kind as u32, 8) as u8;
            }
            o.tris.push(tri);
            o.kinds.push(last_kind);
        }
        o.tris.resize((leaf + 1) * LEAF, [0; 3]);
        o.kinds.resize((leaf + 1) * LEAF, 0);
    }
    Ok(o)
}

/// Takes the triangle that is found over the newest edge, or else shares most points with those before.
/// Its corners turn so that the edge, or known points, come first.
fn next(k: &Known, left: &mut Vec<([u16; 3], u8)>, edges: &[[u16; 3]]) -> ([u16; 3], u8, u32) {
    let turned = |t: [u16; 3], by: usize| std::array::from_fn(|i| t[(i + by) % 3]);
    let old = |v: u16| k.number[v as usize] != u16::MAX;
    let mut best = (u32::MAX, 0, 0);
    for (i, (t, _)) in left.iter().enumerate() {
        for by in 0..3 {
            let t: [u16; 3] = turned(*t, by);
            let n = t.map(|v| k.number[v as usize]);
            let edge = edges.iter().rev().take(EDGES).position(|e| old(t[0]) && old(t[1]) && e[..2] == n[..2]);
            let cost = match edge {
                Some(e) => e as u32 * 2 + !old(t[2]) as u32,
                None => 100 + t.iter().zip([1, 2, 4]).map(|(v, w)| if old(*v) { 0 } else { w }).sum::<u32>() * 10,
            };
            if cost < best.0 {
                best = (cost, i, by);
            }
        }
    }
    let (t, kind) = left.remove(best.1);
    let t: [u16; 3] = turned(t, best.2);
    let edge = if best.0 < 100 { best.0 / 2 } else { EDGES as u32 };
    (t, kind, edge + if old(t[2]) { EDGES as u32 + 1 } else { 0 })
}

/// Reads a pack with its mark.
pub fn unpack(t: &Tables, pack: &[u8]) -> Result<Triangles> {
    let (mark, rest) = pack.split_first().ok_or(BAD)?;
    if *mark != MARK {
        return Err(BAD);
    }
    let mut d = Decoder::new(t, rest, OF_SOLIDS)?;
    let p = page(&mut d, None)?;
    d.end()?;
    Ok(p)
}

/// A page as `Solid::finish` takes it. Returns its length.
pub(crate) fn read(t: &Tables, pack: &[u8], out: &mut [u8]) -> Result<usize> {
    let p = unpack(t, pack)?;
    let bytes = write_triangles(p.kind, p.origin, p.step, &p.points, &p.tris, &p.kinds);
    out.get_mut(..bytes.len()).ok_or(BAD)?.copy_from_slice(&bytes);
    Ok(bytes.len())
}

/// The triangles of a page as `write_triangles` makes it, or as `Solid::unpack` leaves it. None for copies.
pub fn triangles(page: &[u32]) -> Option<Triangles> {
    let v = crate::solid::SolidView::new(page);
    let h = v.head;
    (h.kind != COPIES).then(|| Triangles {
        kind: h.kind,
        origin: h.origin,
        step: h.step,
        points: v.points.to_vec(),
        tris: v.tris.to_vec(),
        kinds: v.kinds.to_vec(),
    })
}
