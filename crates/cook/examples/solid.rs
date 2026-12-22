//! Only the solid shapes of a pack: how large they are and what is in them.
//! `cargo run --release -p cook --example solid -- zone.wspack`

use cook::{scene, solid, wspack::Pack};

fn main() {
    for path in std::env::args().skip(1) {
        let bytes = std::fs::read(&path).expect("a pack");
        let start = std::time::Instant::now();
        let pack = Pack::read(&bytes).expect("a good pack");
        let src = scene::sources(&pack).expect("shapes");
        let sets = scene::sets(&pack).expect("placements");
        let out = solid::solid(&pack, &src, &sets).expect("solid shapes");
        println!("{path}  {:.1} s", start.elapsed().as_secs_f32());
        for n in out.notes {
            println!("  {n}");
        }
    }
}
