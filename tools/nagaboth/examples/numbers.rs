//! numbers PICTURES FINISHED.wshard... : whether each finished zone file would wear this set of far trees, read as the page
//! reads it. The page asks the same function.
fn main() {
    let files: Vec<String> = std::env::args().skip(1).collect();
    let set = gpu::far_trees::File::read(std::fs::read(&files[0]).unwrap()).unwrap();
    for z in &set.zones {
        println!("{}: {} kinds", z.name, z.models.len());
    }
    for f in &files[1..] {
        let (_, facts, _) = client::zone::Zone::open(Box::new(std::fs::read(f).unwrap()), None).unwrap();
        for z in &set.zones {
            match set.marks(z, &facts.models, &facts.parts) {
                Ok(m) => println!("{f}: wears those of {}, {} models of {}", z.name, m.iter().filter(|&&m| m != 0).count(), m.len()),
                Err(why) => println!("{f}: REFUSED, {why}"),
            }
        }
    }
}
