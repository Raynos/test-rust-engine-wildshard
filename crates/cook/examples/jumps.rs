//! `jumps <file.wshard>..`: how far the light jumps where a group gives way to its coarser form. The renderer adds up eight
//! lamps on a cluster, so where more stand close together the two forms can count different ones.
fn main() -> Result<(), Box<dyn std::error::Error>> {
    for path in std::env::args().skip(1) {
        println!("{path}: {}", cook::back::ends_meet(&std::fs::read(&path)?)?);
    }
    Ok(())
}
