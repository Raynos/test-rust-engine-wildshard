//! farform <small zone file> <out.txt>: the land's triangles of steps 5 to 10, one line each: step, group, nine numbers, colour.
use format::{group::Group, group_flags::BATCH, zone::{Unpacker, ZoneFile}};
use std::io::Write;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&a[0]).unwrap();
    let mut room = vec![0u128; file.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..file.len()].copy_from_slice(&file);
    let z = ZoneFile::read(&bytemuck::cast_slice::<u128, u8>(&room)[..file.len()]).unwrap();
    let (mut u, mut g0) = (Unpacker::default(), Group::default());
    let mut out = std::io::BufWriter::new(std::fs::File::create(&a[1]).unwrap());
    for (g, r) in z.groups.records.iter().enumerate() {
        if r.flags & BATCH != 0 || r.model != 0 || r.step < 5 { continue }
        z.read_group(g as u32, None, &mut u, &mut g0).unwrap();
        for c in &g0.clusters {
            let p = g0.points_of(c);
            for t in g0.corners_of(c).chunks_exact(3) {
                write!(out, "{} {g}", r.step).unwrap();
                for k in 0..3 { let q = p[t[k] as usize].at(c.unit); write!(out, " {:.2} {:.2} {:.2}", q[0], q[1], q[2]).unwrap() }
                let q = p[t[0] as usize]; writeln!(out, " {} {} {} {}", q.color[0], q.color[1], q.color[2], (c.material == format::BAKED) as u8).unwrap();
            }
        }
    }
}
