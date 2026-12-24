//! What becomes of the pictures whose tiles are too far off in the cook's own blocks: how far each channel is off
//! before and after (root of the mean square, of 255), and what the tiles take in the file:
//!   cargo run --release -p cook --example blocks -- <zone.wspack>...

use cook::picture::{Made, channels, pack_all};
use cook::texture::{Pictures, cooked, sources, textures_of};
use cook::wspack::Pack;
use rayon::prelude::*;

fn main() {
    let packed = |b: &[u8]| zstd::bulk::compress(b, 19).expect("zstd into memory").len();
    for file in std::env::args().skip(1) {
        let pack = Pack::read(&std::fs::read(&file).expect("reads the pack")).expect("a pack");
        let pictures = Pictures::new(&pack).expect("pictures");
        let (tiles, of) = (sources(&pictures, &pack), textures_of(&pictures, &pack));
        let old: Vec<Vec<u8>> = tiles.par_iter().map(|t| cooked(&t.source)).collect();
        let made = pack_all(&old.concat(), &tiles).expect("packs");
        println!("== {file}: {} tiles", tiles.len());
        let (mut all, mut worse) = ([0; 2], 0);
        for (n, t) in pack.json.textures.iter().enumerate() {
            let (mut was, mut is, mut texels) = ([0f64; 4], [0f64; 4], 0.0);
            let (mut bytes, mut better, mut small, mut count) = ([0; 2], 0, 0, 0);
            for i in (0..tiles.len()).filter(|i| of[*i] == n) {
                count += 1;
                let shown = tiles[i].used.iter().filter(|u| **u).count() as f64;
                let a = channels(&old[i], &tiles[i]);
                let plain = packed(&old[i]);
                // What the file held before: a tile with loss is the same as then, or the blocks themselves.
                let (b, size) = match &made[i] {
                    Made::Better(b) => {
                        better += 1;
                        (channels(b, &tiles[i]), [plain, packed(b)])
                    }
                    Made::Small(p) => {
                        small += 1;
                        (a, [p.len(); 2])
                    }
                    Made::Same => (a, [plain; 2]),
                };
                worse += (b.iter().sum::<f32>() > a.iter().sum::<f32>()) as u32;
                for k in 0..4 {
                    was[k] += a[k] as f64 * shown;
                    is[k] += b[k] as f64 * shown;
                }
                texels += shown;
                (0..2).for_each(|k| bytes[k] += size[k]);
            }
            let show = |v: [f64; 4]| v.map(|v| format!("{:4.1}", (v / texels.max(1.0)).sqrt())).join(" ");
            println!(
                "{:26.26} {:4}x{:<4} | {} | {} | {better} better, {small} with loss, of {count} | {} -> {} KB",
                t.name, t.w, t.h, show(was), show(is), bytes[0] / 1000, bytes[1] / 1000
            );
            (0..2).for_each(|k| all[k] += bytes[k]);
        }
        println!("   {} -> {} KB, {worse} tiles worse", all[0] / 1000, all[1] / 1000);
    }
}
