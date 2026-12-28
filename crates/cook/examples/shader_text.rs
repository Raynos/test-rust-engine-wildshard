//! `shader_text <scene pack> <where to write>`: only the shaders that the cook makes of a pack, to compare them between two versions of it.
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let pack = cook::wspack::Pack::read(&std::fs::read(&a[0]).expect("the pack")).expect("a scene pack");
    let mut out = format::write::ShardParts::default();
    let place = cook::shader::group_shaders(&pack, &mut out).expect("groups of shaders");
    let of = |n: usize| (n, bytemuck::cast_slice::<_, u8>(&out.shader_groups).to_vec(), bytemuck::cast_slice::<_, u8>(&out.shader_functions).to_vec());
    let (n, groups, functions) = of(out.shader_groups.len());
    let mut all = out.wgsl.clone().into_bytes();
    all.extend(groups);
    all.extend(functions);
    all.extend(place.iter().flat_map(|p| p.to_le_bytes()));
    std::fs::write(&a[1], &all).expect("writes");
    println!("{n} groups, {} bytes of text, {} bytes in all", out.wgsl.len(), all.len());
}
