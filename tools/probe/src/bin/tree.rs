//! `tree world.wsworld..`: how small the far shapes pack one by one.
use format::world::World;
fn main() {
    for p in std::env::args().skip(1) {
        let raw = std::fs::read(&p).unwrap();
        let mut words = vec![0u32; raw.len().div_ceil(4)];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
        let w = World::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..raw.len()]).unwrap();
        // Byte planes of 4 and of 12, as cheap stand-ins for a real filter; the best counts.
        let z = |b: &[u8]| {
            let plane = |n: usize| {
                let mut o = Vec::with_capacity(b.len());
                for k in 0..n {
                    o.extend(b.iter().skip(k).step_by(n));
                }
                o
            };
            [b.to_vec(), plane(4), plane(8), plane(12), plane(16)]
                .iter()
                .map(|v| zstd::bulk::compress(v, 19).unwrap().len())
                .min()
                .unwrap()
        };
        let each = |name: &str, list: Vec<&[u8]>| {
            if list.is_empty() {
                return;
            }
            let raw: usize = list.iter().map(|b| b.len()).sum();
            let mut s: Vec<usize> = list.iter().map(|b| z(b)).collect();
            s.sort();
            println!(
                "{p} {name}: {} of {} bytes; packed mean {}, median {}, largest {}",
                list.len(),
                raw / list.len(),
                s.iter().sum::<usize>() / s.len(),
                s[s.len() / 2],
                s[s.len() - 1]
            );
        };
        each("zones' far records", w.far.iter().map(|r| bytemuck::bytes_of(r)).collect());
        each("3 x 3 blocks", w.blocks.iter().step_by(5).map(|r| bytemuck::bytes_of(r)).collect());
        each("9 x 9 blocks", w.super_blocks.iter().map(|r| bytemuck::bytes_of(r)).collect());
        println!("{} cells of {} bytes", w.cells.len(), size_of_val(&w.cells[0]));
    }
}
