//! Finds the parts of repeated shapes in the clusters of a finished file: see docs/shared-copies.md. It goes by the
//! places alone, so it needs no notes from the cook, and what it doesn't find is only stored in full.

use crate::parts::{Part, cut};
use crate::scene::{Set, Source};
use glam::{Affine3A, Vec2, Vec3};
use rustc_hash::FxHashMap;

/// One copy of a shape: where, and in which colour.
pub struct Copy {
    pub shape: u32,
    pub to: Affine3A,
    pub tint: [f32; 4],
}
pub struct Shape {
    pub mesh: usize,
    pub uses_uv: bool,
    pub parts: Vec<Part>,
}
/// A part in a cluster.
#[derive(Clone, Debug, PartialEq)]
pub struct Found {
    pub copy: u32,
    pub part: u32,
    /// The cluster's number of each of the part's points, and of each of its triangles.
    pub points: Vec<u8>,
    pub tris: Vec<u8>,
}
/// Everything that stands in more than one place.
pub struct Shapes<'a> {
    src: &'a [Source],
    pub shapes: Vec<Shape>,
    pub copies: Vec<Copy>,
    /// Parts by the cell of their first point.
    cells: FxHashMap<[i32; 3], Vec<(u32, u32)>>,
}

const CELL: f32 = 1.0 / 16.0;
/// Metres that a place in the file may be off: it is rounded to the zone's grid, then to 1/1024 m.
const NEAR: f32 = 1.5 / 1024.0;
const NEAR_UV: f32 = 1.0 / 512.0;

impl<'a> Shapes<'a> {
    pub fn new(src: &'a [Source], sets: &[&Set]) -> Self {
        let mut out = Self { src, shapes: vec![], copies: vec![], cells: FxHashMap::default() };
        let mut known: FxHashMap<(usize, bool), u32> = FxHashMap::default();
        for set in sets.iter().filter(|s| s.list.len() > 1) {
            // Which of the two a material needs, only its shader knows. The clusters tell.
            for uses_uv in [false, true] {
                if uses_uv && src[set.mesh].uv.is_empty() {
                    continue;
                }
                let shape = *known.entry((set.mesh, uses_uv)).or_insert_with(|| {
                    out.shapes.push(Shape { mesh: set.mesh, uses_uv, parts: cut(&src[set.mesh], uses_uv) });
                    out.shapes.len() as u32 - 1
                });
                for p in &set.list {
                    let copy = out.copies.len() as u32;
                    out.copies.push(Copy { shape, to: p.to, tint: p.tint.to_array() });
                    for (i, part) in out.shapes[shape as usize].parts.iter().enumerate() {
                        let at = p.to.transform_point3(src[set.mesh].pos[part.points[0] as usize]);
                        out.cells.entry((at / CELL).floor().as_ivec3().to_array()).or_default().push((copy, i as u32));
                    }
                }
            }
        }
        out
    }
    pub fn part(&self, f: &Found) -> (&Shape, &Part) {
        let s = &self.shapes[self.copies[f.copy as usize].shape as usize];
        (s, &s.parts[f.part as usize])
    }
    /// The parts in a cluster with these points and triangles. No point or triangle is in two of them.
    pub fn find(&self, at: &[Vec3], uv: Option<&[Vec2]>, tris: &[[u8; 3]]) -> Vec<Found> {
        let mut out: Vec<Found> = Vec::new();
        let (mut used, mut gone) = (vec![false; at.len()], vec![false; tris.len()]);
        for (v, p) in at.iter().enumerate() {
            if used[v] {
                continue;
            }
            let (low, high) = ([-NEAR, NEAR]).map(|d| ((*p + d) / CELL).floor().as_ivec3()).into();
            let mut best: Option<Found> = None;
            for x in low.x..=high.x {
                for y in low.y..=high.y {
                    for z in low.z..=high.z {
                        for &(copy, part) in self.cells.get(&[x, y, z]).into_iter().flatten() {
                            if let Some(f) = self.fits(copy, part, v, at, uv, tris, &used, &gone)
                                && best.as_ref().is_none_or(|b| b.tris.len() < f.tris.len())
                            {
                                best = Some(f);
                            }
                        }
                    }
                }
            }
            if let Some(f) = best {
                f.points.iter().for_each(|&p| used[p as usize] = true);
                f.tris.iter().for_each(|&t| gone[t as usize] = true);
                out.push(f);
            }
        }
        out
    }
    #[allow(clippy::too_many_arguments)]
    fn fits(&self, copy: u32, part: u32, first: usize, at: &[Vec3], uv: Option<&[Vec2]>, tris: &[[u8; 3]], used: &[bool], gone: &[bool]) -> Option<Found> {
        let c = &self.copies[copy as usize];
        let s = &self.shapes[c.shape as usize];
        let (part_of, src) = (&s.parts[part as usize], &self.src[s.mesh]);
        if s.uses_uv != uv.is_some() || part_of.tris.len() > tris.len() || part_of.points.len() > at.len() {
            return None;
        }
        let place = |i: usize| c.to.transform_point3(src.pos[part_of.points[i] as usize]);
        if !place(0).abs_diff_eq(at[first], NEAR) {
            return None;
        }
        let places: Vec<Vec3> = (0..part_of.points.len()).map(place).collect();
        let same = |i: u8, v: u8| {
            places[i as usize].abs_diff_eq(at[v as usize], NEAR)
                && uv.is_none_or(|uv| src.uv[part_of.points[i as usize] as usize].abs_diff_eq(uv[v as usize], NEAR_UV))
        };
        let mut points: Vec<Option<u8>> = vec![None; places.len()];
        let mut whose: Vec<Option<u8>> = vec![None; at.len()];
        let mut mine: Vec<u8> = Vec::with_capacity(part_of.tris.len());
        let mut taken = gone.to_vec();
        for t in &part_of.tris {
            let hit = tris.iter().enumerate().filter(|(i, _)| !taken[*i]).find_map(|(i, b)| {
                (0..3).map(|k| [b[k], b[(k + 1) % 3], b[(k + 2) % 3]]).find(|b| {
                    t.iter().zip(b).all(|(&p, &v)| {
                        !used[v as usize] && points[p as usize].is_none_or(|o| o == v) && whose[v as usize].is_none_or(|o| o == p) && same(p, v)
                    })
                }).map(|b| (i, b))
            });
            let (i, b) = hit?;
            taken[i] = true;
            mine.push(i as u8);
            for (&p, v) in t.iter().zip(b) {
                points[p as usize] = Some(v);
                whose[v as usize] = Some(p);
            }
        }
        Some(Found { copy, part, points: points.into_iter().collect::<Option<_>>()?, tris: mine })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mesh::{Grid, Mesh, Vert};
    use crate::parts::{NOT_WHOLE, Owner, take};
    use crate::scene::{Far, Kind, Placement};
    use glam::{Quat, Vec4};

    /// A bent sheet of 12 x 12 squares: 169 points, 288 triangles, so several parts.
    fn sheet() -> Source {
        let at = |i: usize| ((i % 13) as f32 * 0.21, (i / 13) as f32 * 0.17);
        let pos: Vec<Vec3> = (0..169).map(|i| Vec3::new(at(i).0, (at(i).0 * 2.0).sin() * 0.3 + at(i).1 * at(i).1 * 0.1, at(i).1)).collect();
        let tris = (0..144u32).map(|i| i / 12 * 13 + i % 12).flat_map(|a| [[a, a + 13, a + 1], [a + 1, a + 13, a + 14]]).collect();
        let (min, max) = pos.iter().fold((Vec3::MAX, Vec3::MIN), |b, p| (b.0.min(*p), b.1.max(*p)));
        Source { nrm: vec![Vec3::Y; 169], uv: pos.iter().map(|p| Vec2::new(p.x, p.z)).collect(), col: vec![], extra: vec![], tris, flat: false, leaf: None, min, max, pos }
    }
    fn set() -> Set {
        let to = |k: f32| Affine3A::from_scale_rotation_translation(Vec3::new(1.0, 1.2, 0.9), Quat::from_rotation_y(k * 1.1), Vec3::new(k * 6.0, 0.3, k));
        Set {
            mesh: 0, material: 0, space: 0, kind: Kind::Static, far: Far::Auto, leave: None, diameter: 0.0, mover: None, shade: true, full_sun: false,
            list: (0..3).map(|k| Placement { to: to(k as f32), tint: Vec4::ONE }).collect(),
        }
    }
    /// The zone's shape as the cook writes it, with light of its own at each point.
    fn body(src: &Source, set: &Set, grid: Grid) -> (Mesh, Vec<Owner>) {
        let mut owners = vec![];
        let mut corners = vec![];
        for (c, p) in set.list.iter().enumerate() {
            for (k, t) in src.tris.iter().enumerate() {
                owners.push([0, c as u32, k as u32]);
                corners.push(t.map(|v| Vert {
                    pos: grid.encode(p.to.transform_point3(src.pos[v as usize]).as_dvec3()),
                    uv: src.uv[v as usize].to_array().map(|v| (v * 4096.0).round() as i32),
                    color: [9; 4], normal: [0, 127], light: [(v * 7 + c as u32) as u8, 200], near: format::NONE, surface: 0,
                }));
            }
        }
        (Mesh::build(corners.into_iter()), owners)
    }

    #[test]
    fn parts_hold_every_triangle_once() {
        let src = sheet();
        let mut seen: Vec<u32> = cut(&src, true).iter().flat_map(|p| {
            assert!(p.points.len() <= 64 && p.tris.len() <= 96);
            for (t, &k) in p.tris.iter().zip(&p.from) {
                let (a, b) = (t.map(|v| p.points[v as usize]), src.tris[k as usize]);
                assert!((0..3).any(|k| [b[k], b[(k + 1) % 3], b[(k + 2) % 3]] == a), "turned over: {a:?} {b:?}");
            }
            p.from.clone()
        }).collect();
        seen.sort_unstable();
        assert_eq!(seen, (0..288).collect::<Vec<_>>());
    }

    #[test]
    fn whole_parts_are_found_again_and_cut_ones_stay_behind() {
        let (src, set) = ([sheet()], set());
        let grid = Grid::fit(Vec3::splat(-20.0), Vec3::splat(40.0));
        let (mesh, mut owners) = body(&src[0], &set, grid);
        // The cook cut this one of the second copy for its light.
        owners[288 + 5] = NOT_WHOLE;
        let (rest, shared) = take(&mesh, &owners, &[&set], &src, |_| true, |_| false, grid.step());
        let parts = cut(&src[0], true);
        let gone = parts.iter().find(|p| p.from.contains(&5)).unwrap().tris.len();
        assert_eq!(rest.tris.len(), gone);
        assert_eq!(shared.iter().map(|c| c.tris.len()).sum::<usize>(), 3 * 288 - gone);
        let shapes = Shapes::new(&src, &[&set]);
        let mut found = 0;
        for c in &shared {
            assert!(c.verts.len() <= 64 && c.tris.len() <= 96);
            let at: Vec<Vec3> = c.verts.iter().map(|v| grid.decode(v.pos).as_vec3()).collect();
            let uv: Vec<Vec2> = c.verts.iter().map(|v| Vec2::from(v.uv.map(|v| v as f32 / 4096.0))).collect();
            let list = shapes.find(&at, Some(&uv), &c.tris);
            assert_eq!(list.iter().map(|f| f.tris.len()).sum::<usize>(), c.tris.len(), "a cluster of parts has nothing else");
            for f in &list {
                let (shape, part) = shapes.part(f);
                let copy = &shapes.copies[f.copy as usize];
                for (p, &v) in part.points.iter().zip(&f.points) {
                    assert!(copy.to.transform_point3(src[shape.mesh].pos[*p as usize]).abs_diff_eq(at[v as usize], NEAR));
                }
            }
            found += list.len();
        }
        assert_eq!(found, 3 * parts.len() - 1);
    }

    #[test]
    fn a_moved_point_is_no_part() {
        let (src, set) = ([sheet()], set());
        let shapes = Shapes::new(&src, &[&set]);
        let part = &shapes.shapes[1].parts[0];
        let mut at: Vec<Vec3> = part.points.iter().map(|&p| set.list[1].to.transform_point3(src[0].pos[p as usize])).collect();
        let uv: Vec<Vec2> = part.points.iter().map(|&p| src[0].uv[p as usize]).collect();
        assert_eq!(shapes.find(&at, Some(&uv), &part.tris).len(), 1);
        at[3].y += 0.01;
        assert_eq!(shapes.find(&at, Some(&uv), &part.tris).len(), 0);
    }
}
