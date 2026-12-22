//! What is solid, moved by as little as what is drawn: a step of its grid at most.

use crate::{Fallible, mix};
use format::solid::*;

/// Metres by which the boxes round models grow, copies of them included.
const GROW: f32 = 0.05;

pub fn all_pages(tables: &[u8], data: &[u8]) -> Fallible<Vec<Vec<u32>>> {
    if tables.is_empty() {
        return Ok(Vec::new());
    }
    let say = |e: format::Error| format!("what is solid: {e:?}");
    let s = Solid::parse(tables, data.len() as u64).map_err(say)?;
    let one = |(i, p): (usize, &SolidPage)| {
        let mut out = Box::new([0; SLOT]);
        s.unpack(i, &data[p.offset as usize..][..p.stored as usize], &mut out).map_err(say)?;
        Ok(out.to_vec())
    };
    s.pages.iter().enumerate().map(one).collect()
}

/// New tables and pages.
pub fn vary(tables: &[u8], data: &[u8], seed: u64, level: i32) -> Fallible<(Vec<u8>, Vec<u8>)> {
    let unpacked = all_pages(tables, data)?;
    if unpacked.is_empty() {
        return Ok(Default::default());
    }
    let s = Solid::trusted(tables).map_err(|e| format!("{e:?}"))?;
    let (mut pages, mut shapes) = (s.pages.to_vec(), s.shapes.to_vec());
    let (mut out, mut most) = (Vec::new(), 0f32);
    for (n, (page, raw)) in pages.iter_mut().zip(&unpacked).enumerate() {
        let (v, seed) = (SolidView::new(raw), mix(seed, n as u64));
        let new = if page.kind == COPIES {
            let mut list = v.copies.to_vec();
            for (i, two) in list.chunks_mut(COPY_LEAF).enumerate() {
                for m in two.iter_mut().flat_map(|c| &mut c.m) {
                    *m *= 1.0 + 1e-6 * (mix(seed, m.to_bits() as u64) % 200) as f32 / 100.0;
                }
                if mix(seed, i as u64) & 1 == 0 {
                    two.reverse();
                }
            }
            // The boxes of the models have grown, and a copy may be larger than its model.
            let largest = list.iter().flat_map(|c| c.m).fold(1.0, |a: f32, m| a.max(m.abs().min(50.0)));
            let grow = GROW * 2.0 * largest;
            grown(&mut page.min, &mut page.max, grow);
            let origin = v.head.origin.map(|o| o - grow);
            write_copies(origin, v.head.step + 2.0 * grow / 60_000.0, &list)
        } else {
            let mut points = v.points.to_vec();
            for p in &mut points {
                // Along each axis by what the other two say, so no two points meet.
                for k in 0..3 {
                    let others = p[(k + 1) % 3] as u64 | (p[(k + 2) % 3] as u64) << 16 | (k as u64) << 32;
                    p[k] =
                        p[k].checked_add((mix(seed, others) >> 20 & 1) as u16).ok_or("a full solid page")?;
                }
            }
            let mut tris = v.tris.to_vec();
            for (i, t) in tris.iter_mut().enumerate() {
                // What only fills up a leaf has its first two corners in one point.
                if t[0] != t[1] {
                    t.rotate_left(mix(seed, i as u64) as usize % 3);
                }
            }
            most = most.max(v.head.step);
            if page.kind == LAND {
                grown(&mut page.min, &mut page.max, v.head.step);
            }
            write_triangles(page.kind, v.head.origin, v.head.step, &points, &tris, v.kinds)
        };
        let packed = filter(&new).map_err(|e| format!("{e:?}"))?;
        let stored = zstd::bulk::compress(&packed, level).map_err(|e| e.to_string())?;
        (page.offset, page.stored) = (out.len() as u32, stored.len() as u32);
        page.hash = hash8(&stored);
        out.extend_from_slice(&stored);
    }
    for x in &mut shapes {
        let step = SolidView::new(&unpacked[x.page as usize]).head.step;
        if step > GROW {
            return Err("a solid model on a coarser grid than this tool expects".into());
        }
        grown(&mut x.min, &mut x.max, step);
    }
    let tables = write_tables(s.head.error + 2.0 * most, &pages, &shapes, s.needs);
    all_pages(&tables, &out)?;
    Ok((tables, out))
}

fn grown(min: &mut [f32; 3], max: &mut [f32; 3], by: f32) {
    min.iter_mut().for_each(|v| *v -= by);
    max.iter_mut().for_each(|v| *v += by);
}
