//! `names <file.wshard> <in.wspack> <model>..`: what the author calls a model, and where its copies stand.
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (file, pack) = (std::fs::read(&args[0])?, std::fs::read(&args[1])?);
    let shard = format::Shard::parse(&file)?;
    let pack = cook::wspack::Pack::read(&pack)?;
    for m in args[2..].iter().filter_map(|m| m.parse::<usize>().ok()) {
        let hash = shard.tables.models[m].name;
        for (i, mesh) in pack.json.meshes.iter().enumerate().filter(|x| format::name_hash(&x.1.name) == hash) {
            for o in pack.json.instances.iter().filter(|o| o.mesh == i) {
                println!("{m}: '{}', {} copies, gone {:?}, far {:?}, {:?}", mesh.name, o.xf.n, o.gone, o.far, o.kind);
            }
        }
    }
    Ok(())
}
