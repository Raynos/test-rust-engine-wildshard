//! `said <zone file as players get it> <its .wspack> <beginnings of meshes' names, by commas> <out.bin>`: every finest triangle of the meshes
//! called so, where it stands in the zone and what its corners say to the shader, as a reader has it: for a zone's own test of its numbers.
//! For each corner seven f32: x, y, z in metres, then the four extra values. Copies of a mesh are written as often as they stand.
use format::batch::Batch;
use format::group::{Group, NO_SOURCE, extra};
use format::types::group_flags;
use format::zone::{NO_NEAR, Unpacker, ZoneFile, half};
use glam::{Affine3A, Quat, Vec3};
use std::collections::HashMap;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let bytes = std::fs::read(&a[0]).expect("the zone file");
    let mut room = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..bytes.len()].copy_from_slice(&bytes);
    let z = ZoneFile::read(&bytemuck::cast_slice(&room)[..bytes.len()]).expect("a zone file");
    let pack = cook::wspack::Pack::read(&std::fs::read(&a[1]).expect("the pack")).expect("a pack");
    let names: HashMap<u32, &str> = pack.json.meshes.iter().map(|m| (format::name_hash(&m.name), &m.name[..])).collect();
    let models = z.models().expect("models");
    let wanted = |m: usize| m > 0 && names.get(&models[m].name).is_some_and(|n| a[2].split(',').any(|b| n.starts_with(b)));
    let mut stands = HashMap::<usize, Vec<Affine3A>>::new();
    let list = 0..z.groups.records.len() as u32;
    let mut u = Unpacker::default();
    for g in list.clone().filter(|g| z.groups.records[*g as usize].flags & group_flags::BATCH != 0) {
        let mut b = Batch::default();
        b.read_line(z.group(g, false, &mut u).expect("a pack")).expect("placements");
        for r in &b.runs {
            for i in &b.list[r.first as usize..][..r.count as usize] {
                let [x, y, w] = i.rot.map(|v| v as f32 / 32767.0);
                let turn = Quat::from_xyzw(x, y, w, (1.0 - x * x - y * y - w * w).max(0.0).sqrt());
                stands.entry(r.model as usize).or_default().push(Affine3A::from_scale_rotation_translation(i.scale.map(half::decode).into(), turn, i.pos.into()));
            }
        }
    }
    let mut out: Vec<f32> = vec![];
    let (mut base, mut near) = (Group::default(), Group::default());
    for g in list {
        let r = &z.groups.records[g as usize];
        if r.flags & group_flags::BATCH != 0 || !wanted(r.model as usize) {
            continue;
        }
        z.read_group(g, None, &mut u, &mut base).expect("a group");
        if r.near != NO_NEAR {
            z.read_group(g, Some(&base), &mut u, &mut near).expect("a near part");
        }
        for (k, c) in base.clusters.iter().enumerate().filter(|c| c.1.source == NO_SOURCE) {
            let (points, live) = (base.points_of(c), if r.near == NO_NEAR { &base } else { &near });
            let (says, ranges) = (live.points_of(&live.clusters[k]), &live.ranges);
            for to in &stands[&(r.model as usize)] {
                for &v in base.corners_of(c) {
                    let at = to.transform_point3(Vec3::from(points[v as usize].at(c.unit).map(|v| v as f32)));
                    out.extend(at.to_array());
                    out.extend((0..4).map(|k| extra(says[v as usize].extra[k], ranges[4 + k])));
                }
            }
        }
    }
    std::fs::write(&a[3], bytemuck::cast_slice::<f32, u8>(&out)).expect("written");
    println!("{} triangles", out.len() / 21);
}
