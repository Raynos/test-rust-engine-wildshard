//! How far off a picture's channels are where another channel says something, as its tiles go into the file:
//!   cargo run --release -p cook --example exact -- <zone.wspack> <picture> [<raw file to write>]
//! For pictures that keep numbers and not colours, such as the height of a road. Counts the texels whose red is over
//! 40 by how many of 255 their green is off. The raw file has the finest tiles one after the other, and for each
//! texel red and green as painted, then red and green as cooked.

use cook::picture::{Made, pack_all};
use cook::texture::{Pictures, cooked, sources, textures_of};
use cook::wspack::Pack;
use format::coder::{Tables, picture::Opener};
use format::zone::Blocks;
use rayon::prelude::*;

const SIDE: usize = 128;

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let pack = Pack::read(&std::fs::read(&a[0]).expect("reads the pack")).expect("a pack");
    let n = pack.json.textures.iter().position(|t| t.name == a[1]).expect("such a picture");
    let pictures = Pictures::new(&pack).expect("pictures");
    let (all, of) = (sources(&pictures, &pack), textures_of(&pictures, &pack));
    let tiles: Vec<_> = all.into_iter().zip(of).filter(|(_, o)| *o == n).map(|(t, _)| t).collect();
    let old: Vec<Vec<u8>> = tiles.par_iter().map(|t| cooked(&t.source)).collect();
    let made = pack_all(&old.concat(), &tiles).expect("packs");
    let mut out = vec![];
    for name in ["the cook's own blocks", "as they go into the file"] {
        let mut off = [0u32; 256];
        for (i, t) in tiles.iter().enumerate() {
            let mut open = vec![];
            let blocks = match &made[i] {
                _ if name.starts_with("the cook") => &old[i],
                Made::Better(b) => b,
                Made::Small(p) => {
                    Opener::ours().open(Tables::ours(), p, Blocks::Astc, &mut open).expect("just packed");
                    &open
                }
                Made::Same => &old[i],
            };
            let mut now = vec![[0u8; 4]; t.source.len()];
            for (b, block) in blocks.as_chunks::<16>().0.iter().enumerate() {
                astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                    now[(b / (SIDE / 4) * 4 + y as usize) * SIDE + b % (SIDE / 4) * 4 + x as usize] = c;
                });
            }
            for ((was, now), _) in t.source.iter().zip(&now).zip(&t.used).filter(|(_, u)| **u) {
                if was[0] > 40 {
                    off[was[1].abs_diff(now[1]) as usize] += 1;
                }
            }
            if !name.starts_with("the cook") {
                out.extend(t.source.iter().zip(&now).flat_map(|(s, n)| [s[0], s[1], n[0], n[1]]));
            }
        }
        let sum: u32 = off.iter().sum();
        let over = |k: usize| off[k..].iter().sum::<u32>() as f64 * 100.0 / sum.max(1) as f64;
        println!(
            "{name}: {sum} texels; green off by 1 or more {:.1}%, 2: {:.1}%, 3: {:.1}%, 4: {:.1}%, 6: {:.1}%, 10: {:.1}%, 20: {:.2}%",
            over(1), over(2), over(3), over(4), over(6), over(10), over(20)
        );
    }
    if let Some(to) = a.get(2) {
        std::fs::write(to, out).expect("writes the texels");
        println!("{} tiles of {SIDE} x {SIDE}", tiles.len());
    }
}
