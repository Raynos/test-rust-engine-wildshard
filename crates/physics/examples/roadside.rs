//! Puts the road out of a cooked zone round the bare solids of its pack: `roadside cooked.wshard bare.solid out.solid`.
//! A pack ends at the zone's edge, so whoever walks over it would fall there for ever.

#[allow(dead_code)]
mod zone;
use format::solid::{COPIES, LAND, LEAF, SHAPES, SLOT, SolidPage, SolidView, filter, hash8, write_tables, write_triangles};
use glam::Vec3;
use std::collections::BTreeMap;
use zone::Zone;

const EDGE: f32 = 250.0;
/// All pages share this grid, so nothing opens between two of them.
const STEP: f32 = 1.0 / 256.0;
const TILE: f32 = 32.0;

/// A page as the reader takes it, not made smaller: one raw block in a zstd frame.
fn stored(raw: &[u8]) -> Vec<u8> {
    let r = filter(raw).expect("a page");
    let mut out = vec![0x28, 0xb5, 0x2f, 0xfd, 0xa0];
    out.extend((r.len() as u32).to_le_bytes());
    out.extend(&(((r.len() as u32) << 3) | 1).to_le_bytes()[..3]);
    out.extend(r);
    out
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let (cooked, bare) = (Zone::open(&a[0]), Zone::open(&a[1]));
    let (from, to) = (cooked.solid(), bare.solid());
    let mut tiles: BTreeMap<[i32; 2], Vec<([Vec3; 3], u8)>> = BTreeMap::new();
    let mut put = |t: [Vec3; 3], kind: u8| {
        let mid = (t[0] + t[1] + t[2]) / 3.0;
        let beyond = mid.x.abs().max(mid.z.abs()) > EDGE;
        if beyond {
            tiles.entry([mid.x, mid.z].map(|v| (v / TILE).floor() as i32)).or_default().push((t, kind));
        }
        beyond
    };
    let views: Vec<Box<[u32; SLOT]>> = (0..from.pages.len())
        .map(|i| {
            let mut page = Box::new([0u32; SLOT]);
            from.unpack(i, &cooked.pages[i], &mut page).expect("a page");
            page
        })
        .collect();
    let (mut land, mut things) = (0, 0);
    for (p, page) in from.pages.iter().zip(&views) {
        let v = SolidView::new(&page[..]);
        if p.kind == LAND {
            for (t, k) in v.tris.iter().zip(v.kinds).filter(|(t, _)| t[0] != t[1]) {
                land += put(t.map(|i| Vec3::from(v.at(v.points[i as usize]))), *k) as u32;
            }
        }
        if p.kind == COPIES {
            for c in v.copies {
                let s = &from.shapes[c.shape as usize];
                assert!(from.pages[s.page as usize].kind == SHAPES);
                let shape = SolidView::new(&views[s.page as usize][..]);
                let m = |p: [f32; 3]| Vec3::from([0, 4, 8].map(|r| c.m[r] * p[0] + c.m[r + 1] * p[1] + c.m[r + 2] * p[2] + c.m[r + 3]));
                let row = |r: usize| Vec3::new(c.m[r], c.m[r + 1], c.m[r + 2]);
                let turned = row(0).cross(row(4)).dot(row(8)) < 0.0;
                let first = s.first_leaf as usize * LEAF;
                for i in first..(first + s.leaves as usize * LEAF).min(shape.tris.len()) {
                    let t = shape.tris[i];
                    if t[0] == t[1] {
                        continue;
                    }
                    let mut t = t.map(|i| m(shape.at(shape.points[i as usize])));
                    if turned {
                        t.swap(1, 2);
                    }
                    things += put(t, shape.kinds[i]) as u32;
                }
            }
        }
    }
    let mut data: Vec<u8> = vec![];
    let mut pages: Vec<SolidPage> = vec![];
    for (p, b) in to.pages.iter().zip(&bare.pages) {
        pages.push(SolidPage { offset: data.len() as u32, ..*p });
        data.extend_from_slice(b);
    }
    for list in tiles.values() {
        for part in list.chunks(480) {
            let min = part.iter().flat_map(|t| t.0).reduce(Vec3::min).expect("some");
            let max = part.iter().flat_map(|t| t.0).reduce(Vec3::max).expect("some");
            let origin = min.floor();
            let points: Vec<[u16; 3]> = part.iter().flat_map(|t| t.0).map(|p| {
                ((p - origin) / STEP).round().to_array().map(|v| { assert!((0.0..65536.0).contains(&v), "too wide"); v as u16 })
            }).collect();
            let mut tris: Vec<[u16; 3]> = (0..part.len() as u16).map(|i| [3 * i, 3 * i + 1, 3 * i + 2]).collect();
            tris.resize(tris.len().next_multiple_of(LEAF), [0; 3]);
            let mut kinds: Vec<u8> = part.iter().map(|t| t.1).collect();
            kinds.resize(tris.len(), 1);
            let bytes = stored(&write_triangles(LAND, origin.to_array(), STEP, &points, &tris, &kinds));
            pages.push(SolidPage {
                min: (min - STEP).to_array(), max: (max + STEP).to_array(), offset: data.len() as u32, stored: bytes.len() as u32,
                hash: hash8(&bytes), kind: LAND, ..Default::default()
            });
            data.extend(bytes);
        }
    }
    println!("{land} triangles of the road's land and {things} of what stands on it put round, on {} pages", pages.len() - to.pages.len());
    let tables = write_tables(to.head.error, &pages, to.shapes, to.needs);
    let mut file = b"WSSOLID1".to_vec();
    file.extend((tables.len() as u64).to_le_bytes());
    file.extend([tables, data].concat());
    std::fs::write(&a[2], file).expect("written");
}
