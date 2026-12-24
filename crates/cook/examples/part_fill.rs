//! How many clusters repeated shapes take if their parts stay whole, without a cook: no light, no cut edges.
use cook::cluster::{clusterize, width};
use cook::mesh::{Grid, Mesh, Vert};
use cook::parts::{cut, take};
use cook::scene::{Set, sets, sources};
use glam::{Mat3, Vec3};
use std::collections::HashMap;
fn main() {
    for path in std::env::args().skip(1) {
        let bytes = std::fs::read(&path).unwrap();
        let pack = cook::wspack::Pack::read(&bytes).unwrap();
        let (src, all) = (sources(&pack).unwrap(), sets(&pack).unwrap());
        let body: Vec<&Set> = all.iter().filter(|s| s.list.len() > 1 && pack.json.meshes[s.mesh].leaves.is_none() && cook::cook::belongs_to_body(s, &src[s.mesh])).collect();
        let (mut lo, mut hi) = (Vec3::MAX, Vec3::MIN);
        for s in &body { for p in &s.list { for v in &src[s.mesh].pos { let v = p.to.transform_point3(*v); (lo, hi) = (lo.min(v), hi.max(v)) } } }
        let grid = Grid::fit(lo, hi);
        let (mut corners, mut owners) = (vec![], vec![]);
        for (w, s) in body.iter().enumerate() {
            let m = &src[s.mesh];
            for (c, p) in s.list.iter().enumerate() {
                let turn = Mat3::from(p.to.matrix3).inverse().transpose();
                let verts: Vec<Vert> = (0..m.pos.len()).map(|i| Vert {
                    pos: grid.encode(p.to.transform_point3(m.pos[i]).as_dvec3()),
                    uv: m.uv.get(i).map_or([0; 2], |u| u.to_array().map(|v| (v * 4096.0).round() as i32)),
                    color: [0; 4], normal: if m.flat { [0; 2] } else { cook::mesh::pack_normal((turn * m.nrm[i]).normalize_or(Vec3::Y)) },
                    light: [0; 2], near: 0, surface: (s.material * 64 + s.space) as u32,
                }).collect();
                for (k, t) in m.tris.iter().enumerate() {
                    let t = t.map(|v| verts[v as usize]);
                    if t[0].pos == t[1].pos || t[1].pos == t[2].pos || t[2].pos == t[0].pos { continue }
                    corners.push(t);
                    owners.push([w as u32, c as u32, k as u32]);
                }
            }
        }
        let mesh = Mesh::build(corners.into_iter());
        let today = clusterize(&mesh, width(0.0) / grid.step());
        let (rest, shared) = take(&mesh, &owners, &body, &src, |s| !src[s.mesh].uv.is_empty(), |_| false, grid.step());
        let left = clusterize(&rest, width(0.0) / grid.step());
        let points = |l: &[cook::mesh::Cluster]| l.iter().map(|c| c.verts.len()).sum::<usize>();
        println!("{path}\n  {} triangles of repeated things; today's way {} clusters, {} points", mesh.tris.len(), today.len(), points(&today));
        println!("  whole parts: {} clusters, {} points; not in whole parts {} triangles, {} clusters", shared.len(), points(&shared), rest.tris.len(), left.len());
        let mut known: HashMap<usize, Vec<cook::parts::Part>> = HashMap::new();
        for s in &body { known.entry(s.mesh).or_insert_with(|| cut(&src[s.mesh], !src[s.mesh].uv.is_empty())); }
        let all: Vec<_> = known.values().flatten().collect();
        let runs: usize = body.iter().map(|s| s.list.len() * known[&s.mesh].len()).sum();
        println!("  {} shapes, {} parts, {} points in them; {runs} runs", known.len(), all.len(), all.iter().map(|p| p.points.len()).sum::<usize>());
    }
}
