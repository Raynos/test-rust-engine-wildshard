//! Only the solid shapes of a pack: how large they are and what is in them.
//! `cargo run --release -p cook --example solid -- zone.wspack`

use cook::{evaluate::Evaluator, scene, solid, texture::Pictures, wspack::Pack};

fn main() {
    for path in std::env::args().skip(1) {
        let bytes = std::fs::read(&path).expect("a pack");
        let pack = Pack::read(&bytes).expect("a good pack");
        let src = scene::sources(&pack).expect("shapes");
        let sets = scene::sets(&pack).expect("placements");
        let pictures = Pictures::new(&pack).expect("pictures");
        let shaders = Evaluator::new(&pack, &pictures).expect("shaders");
        // With all that a shader may bend left out, and as the cook makes them.
        for (what, shaders) in [("without shaders", None), ("cooked", shaders.as_ref())] {
            let start = std::time::Instant::now();
            let out = solid::solid(&pack, &src, &sets, shaders).expect("solid shapes");
            let (seconds, bytes) = (start.elapsed().as_secs_f32(), out.tables.len() + out.pages.len());
            println!("{path}, {what}: {bytes} bytes, {seconds:.1} s");
            for n in out.notes {
                println!("  {n}");
            }
        }
    }
}
