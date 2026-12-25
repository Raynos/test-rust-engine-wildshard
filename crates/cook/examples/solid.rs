//! Only the solid shapes of a pack: how large they are and what is in them, in a minute or two instead of a whole cook.
//! `cargo run --release -p cook --example solid -- zone.wspack`
//! `... solid -- zone.wspack zone.solid`: also writes them down, which is all that `crates/physics/examples/passages.rs`
//! needs: the ways on foot are looked at before anything else is cooked.

use cook::{evaluate::Evaluator, scene, solid, texture::Pictures, wspack::Pack};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let bytes = std::fs::read(&args[0]).expect("a pack");
    let pack = Pack::read(&bytes).expect("a good pack");
    let src = scene::sources(&pack).expect("shapes");
    let sets = scene::sets(&pack).expect("placements");
    let pictures = Pictures::new(&pack).expect("pictures");
    let shaders = Evaluator::new(&pack, &pictures).expect("shaders");
    let start = std::time::Instant::now();
    let out = solid::solid(&pack, &src, &sets, shaders.as_ref()).expect("solid shapes");
    let (seconds, bytes) = (start.elapsed().as_secs_f32(), out.tables.len() + out.pages.len());
    println!("{}: {bytes} bytes, {seconds:.1} s", args[0]);
    for n in &out.notes {
        println!("  {n}");
    }
    if let Some(to) = args.get(1) {
        let mut file = b"WSSOLID1".to_vec();
        file.extend((out.tables.len() as u64).to_le_bytes());
        file.extend([out.tables, out.pages].concat());
        std::fs::write(to, file).expect("written");
    }
}
