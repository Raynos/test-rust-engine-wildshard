//! `keeps <file.wshard>..`: which materials of a cooked zone keep their picture far away, and the shader of each.
fn main() -> Result<(), Box<dyn std::error::Error>> {
    use format::types::material_flags::KEEPS;
    for path in std::env::args().skip(1) {
        let file = std::fs::read(&path)?;
        // (a file as it goes online is opened back to the form the cook makes)
        let file = if format::Shard::parse(&file).is_ok() { file } else { cook::back::back(&file)? };
        let shard = format::Shard::parse(&file)?;
        println!("{path}: {} materials", shard.materials.len());
        for (i, m) in shard.materials.iter().enumerate() {
            if let Some(look) = KEEPS.iter().position(|k| m.flags & k != 0) {
                let f = shard.shader_functions.get(m.shader as usize);
                let name = f.map_or("none".into(), |f| String::from_utf8_lossy(&f.name).trim_end_matches('\0').to_string());
                println!("  material {i}: look {look}, shader {name}, far function {}", f.is_some_and(|f| f.flags & 8 != 0));
            }
        }
    }
    Ok(())
}
