//! Small zones made by hand.
#![allow(dead_code, reason = "each test file uses some of it")]

use format::solid::{DOUBLE, LAND, ON_FOOT, SLOT, Solid, SolidPage, SolidShape};
use format::solid::{write_tables, write_triangles};
use glam::Vec3;
use physics::{Ask, Body, Near, Touch};

pub type Tri = [Vec3; 3];
pub const BALL: Body = Body::ball(0.5);
pub const HERE: [Near; 1] = [Near {
    zone: 3,
    at: Vec3::ZERO,
}];

/// A box with its front outside.
pub fn block(min: Vec3, max: Vec3) -> Vec<Tri> {
    let p = |i: usize| {
        Vec3::new(
            [min.x, max.x][i & 1],
            [min.y, max.y][i >> 1 & 1],
            [min.z, max.z][i >> 2],
        )
    };
    let quads = [
        [0, 4, 6, 2],
        [1, 3, 7, 5],
        [0, 1, 5, 4],
        [2, 6, 7, 3],
        [0, 2, 3, 1],
        [4, 5, 7, 6],
    ];
    let two = |q: [usize; 4]| [[p(q[0]), p(q[1]), p(q[2])], [p(q[0]), p(q[2]), p(q[3])]];
    let list: Vec<Tri> = quads.iter().flat_map(|q| two(*q)).collect();
    let middle = (min + max) * 0.5;
    for t in &list {
        assert!((t[1] - t[0]).cross(t[2] - t[0]).dot(t[0] - middle) > 0.0);
    }
    list
}

pub fn floor(y: f32) -> Vec<Tri> {
    let p = |x: f32, z: f32| Vec3::new(x * 100.0, y, z * 100.0);
    vec![
        [p(-1., -1.), p(-1., 1.), p(1., 1.)],
        [p(-1., -1.), p(1., 1.), p(1., -1.)],
    ]
}

/// How far a slat stands from 0. Places here lie on a grid of 1/128 m, and so does this one.
const SLAT: f32 = 0.296875;
/// Where the middle of somebody so wide goes who grazes all slats, half a millimetre beside them.
pub fn beside_slats(radius: f32) -> f32 {
    SLAT - radius - 0.0005
}
/// So many slats at the side of a way along Z, from -2 m on and each a centimetre further, `y` high.
pub fn slats(y: f32, count: u32) -> Vec<Tri> {
    let x = SLAT;
    let slat = |k: u32| {
        let z = k as f32 * 0.01 - 2.0;
        [
            [x, y - 0.1, z],
            [x + 1.0, y + 0.3, z + 0.3],
            [x + 1.0, y - 0.4, z - 0.3],
        ]
        .map(Vec3::from_array)
    };
    (0..count).map(slat).collect()
}

pub fn raw(kind: u32, list: &[Tri], double: bool) -> Vec<u8> {
    raw_of(kind, list, if double { DOUBLE | 2 } else { 2 })
}
fn raw_of(kind: u32, list: &[Tri], surface: u8) -> Vec<u8> {
    let (mut points, mut tris) = (vec![], vec![]);
    let step = 1.0 / 128.0;
    for t in list {
        tris.push([0, 1, 2].map(|i| (points.len() + i) as u16));
        points.extend(t.map(|p| ((p + 200.0) / step).to_array().map(|v| v.round() as u16)));
    }
    tris.resize(tris.len().next_multiple_of(8), [0; 3]);
    let kinds = vec![surface; tris.len()];
    write_triangles(kind, [-200.0; 3], step, &points, &tris, &kinds)
}

pub fn page(kind: u32, needs: u32) -> SolidPage {
    let (min, max) = ([-200.0; 3], [200.0; 3]);
    SolidPage {
        min,
        max,
        kind,
        need_count: needs,
        ..Default::default()
    }
}

pub fn words(bytes: &[u8]) -> Vec<u32> {
    bytes
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| u32::from_le_bytes(*b))
        .collect()
}

/// Puts a zone in by hand, the way the client does it.
pub fn zone(pages: &[(SolidPage, Vec<u8>)], shapes: &[SolidShape], needs: &[u32]) -> Touch {
    let list: Vec<SolidPage> = pages.iter().map(|p| p.0).collect();
    let tables = write_tables(0.05, &list, shapes, needs);
    let tables: Vec<u32> = words(&tables);
    let tables: &[u8] = bytemuck::cast_slice(&tables);
    let solid = Solid::parse(tables, 0).unwrap();
    let mut touch = Touch::new();
    let mut asks = [Ask::Tables { zone: 0 }; 4];
    for _ in 0..40 {
        let n = touch.plan(&HERE, Vec3::ZERO, Vec3::ZERO, &mut asks);
        for a in &asks[..n] {
            match *a {
                Ask::Tables { zone } => touch.put_tables(zone, tables),
                Ask::Page { zone, page } => {
                    let mut out = [0u32; SLOT];
                    let bytes = &pages[page as usize].1;
                    bytemuck::cast_slice_mut(&mut out)[..bytes.len()].copy_from_slice(bytes);
                    solid.finish(page as usize, bytes.len(), &mut out).unwrap();
                    touch.put_page(zone, page, Some(&out));
                }
            }
        }
    }
    assert_eq!(touch.stats().pages as usize, pages.len());
    touch
}

pub fn land(list: &[Tri], double: bool) -> Touch {
    land_of(list, if double { DOUBLE | 2 } else { 2 })
}
/// `rails` hold only whoever is on foot.
pub fn railed(list: &[Tri], rails: &[Tri]) -> Touch {
    let page = || page(LAND, 0);
    let rail = raw_of(LAND, rails, ON_FOOT | 2);
    zone(
        &[(page(), raw(LAND, list, false)), (page(), rail)],
        &[],
        &[],
    )
}
/// All of it is a road.
pub fn road(list: &[Tri]) -> Touch {
    land_of(list, 6)
}
fn land_of(list: &[Tri], surface: u8) -> Touch {
    // As many as one page holds.
    let pages: Vec<_> = (list.chunks(500))
        .map(|list| {
            let all = || list.iter().flatten().copied();
            let min = all().reduce(Vec3::min).unwrap().to_array();
            let max = all().reduce(Vec3::max).unwrap().to_array();
            let page = SolidPage {
                min,
                max,
                ..page(LAND, 0)
            };
            (page, raw_of(LAND, list, surface))
        })
        .collect();
    zone(&pages, &[], &[])
}

pub struct Rng(pub u32);
impl Rng {
    pub fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 >> 8) as f32 / (1 << 24) as f32
    }
    pub fn way(&mut self) -> Vec3 {
        loop {
            let v = Vec3::new(self.next(), self.next(), self.next()) * 2.0 - 1.0;
            if (0.01..1.0).contains(&v.length_squared()) {
                return v.normalize();
            }
        }
    }
}
