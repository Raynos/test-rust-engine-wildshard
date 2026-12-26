//! matlist <file.wshard>: number, name hash, kind, alpha, both sides, cutoff, numbers and textures of each material.
fn main() {
    let path = std::env::args().nth(1).expect("file");
    let file = std::fs::read(&path).expect("file");
    let mut room = vec![0u128; file.len().div_ceil(16)];
    let bytes = &mut bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..file.len()];
    bytes.copy_from_slice(&file);
    let s = format::Shard::parse(bytes).expect("shard");
    for (i, m) in s.materials.iter().enumerate() {
        println!("{i}\t{:08x}\t{}\t{}\t{}\t{}\t{:?}\t{:?}", m.name, m.kind, m.alpha, m.double_sided, m.cutoff, m.params.as_flattened(), m.textures.iter().filter(|t| **t != format::NONE).collect::<Vec<_>>());
    }
}
