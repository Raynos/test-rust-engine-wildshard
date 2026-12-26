//! farrecords <world file> <out.txt>: every zone's far record and every block, their errors, and their triangles.
use format::world::{World, unpack_far_triangle, unpack_triangle};
use std::io::Write;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let packed = std::fs::read(&a[0]).unwrap();
    let mut file = vec![];
    std::io::Read::read_to_end(&mut format::world::opened(&packed).unwrap(), &mut file).unwrap();
    let mut room = vec![0u128; file.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..file.len()].copy_from_slice(&file);
    let w = World::parse(&bytemuck::cast_slice::<u128, u8>(&room)[..file.len()]).unwrap();
    let mut out = std::io::BufWriter::new(std::fs::File::create(&a[1]).unwrap());
    let mut seen = std::collections::BTreeSet::new();
    for c in w.cells.iter().filter(|c| c.shard != u32::MAX) {
        let n = String::from_utf8_lossy(&w.shards[c.shard as usize].name).trim_end_matches('\0').to_string();
        if seen.insert(n.clone()) { println!("cell of {n}: turn {}, record {}", c.turn, c.far_record) }
    }
    for (i, f) in w.far.iter().enumerate() {
        let h = &f.header;
        println!("record {i}: {} points {} triangles, error {:.2} m, ball {:.0?}", h.point_count, h.triangle_count, h.error, h.sphere);
        for &t in f.triangles() { let (c, _) = unpack_far_triangle(t); write!(out, "0 {i}").unwrap();
            for v in c { let q = f.position(&f.points()[v as usize]); write!(out, " {:.2} {:.2} {:.2}", q[0], q[1], q[2]).unwrap() } writeln!(out).unwrap() }
    }
    for (i, f) in w.blocks.iter().enumerate() {
        let h = &f.header;
        println!("block {i}: {} points {} triangles, error {:.2} m, ball {:.0?}", h.point_count, h.triangle_count, h.error, h.sphere);
        for &t in f.triangles() { write!(out, "1 {i}").unwrap();
            for v in unpack_triangle(t) { let q = f.position(&f.points()[v as usize]); write!(out, " {:.2} {:.2} {:.2}", q[0], q[1], q[2]).unwrap() } writeln!(out).unwrap() }
    }
}
