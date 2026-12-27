//! The grain of zones' grounds, to look at: cargo run --release -p cook --example grain -- <out folder> <file.wspack>...
//! For each material a picture with the colours at the left and the grain, four times, at the right.
use cook::{floor::underfoot, grain, texture::to_srgb, wspack::Pack};

fn main() {
    let mut args = std::env::args().skip(1);
    let out = args.next().expect("a folder");
    for path in args {
        let pack = Pack::read(&std::fs::read(&path).expect(&path)).expect("pack");
        let zone = pack.json.zone.slug.clone();
        let traits = std::fs::read_to_string(std::path::Path::new(&path).with_extension("traits")).expect("its .traits beside it");
        for t in grain::tiles(&pack, &underfoot(&traits)).expect("tiles") {
            println!("{zone:13} {:3} {:44} {:8.0} m2  strength {:.3}", t.material, t.name, t.area, t.strength);
            let (s, mut b) = (grain::SIDE, Vec::new());
            for z in 0..2 * s {
                for x in 0..2 * s {
                    b.extend(t.seen[z / 2 * s + x / 2].to_array().map(|v| (to_srgb(v.clamp(0.0, 1.0)) * 255.0) as u8));
                }
                b.extend((0..2 * s).flat_map(|x| [(t.grain[z % s * s + x % s] * 128.0).clamp(0.0, 255.0) as u8; 3]));
            }
            let head = format!("P6 {} {} 255\n", 4 * s, 2 * s);
            std::fs::write(format!("{out}/{zone}-{}.ppm", t.material), [head.as_bytes(), &b].concat()).expect("written");
        }
    }
}
