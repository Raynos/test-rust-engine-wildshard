//! Writes pictures as a player gets them, for tests that ask what a picture's numbers are worth after the cook:
//!   cargo run --release -p cook --example given -- <zone.wspack> <folder> <picture>...
//! Each becomes `<folder>/<picture>.raw`: four bytes a texel, row after row, in full size. It says what the picture
//! weighs, with its smaller sizes and without. With `raw` for the pack it takes such pictures from the folder,
//! `<picture>.rgba`, each named with its breadth, and needs no pack: `given raw <folder> back:2048`.

use cook::picture::{Made, Texels, pack_all};
use cook::texture::{Pictures, TILE, USEFUL, cooked, numbers, sources, textures_of};
use cook::wspack::Pack;
use format::coder::{Tables, picture::Opener};
use format::zone::Blocks;
use rayon::prelude::*;

const GUTTER: usize = (TILE - USEFUL) / 2;

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    if a[0] == "raw" {
        for name in &a[2..] {
            let (name, w) = name.split_once(':').expect("<picture>:<breadth>");
            let rgba = std::fs::read(format!("{}/{name}.rgba", a[1])).expect("reads the picture");
            let (w, texels) = (w.parse::<usize>().expect("a breadth"), rgba.as_chunks::<4>().0);
            let h = texels.len() / w;
            let tiles = (0..w.div_ceil(USEFUL) * h.div_ceil(USEFUL)).map(|k| tile(texels, w, h, k)).collect();
            give(name, w, h, tiles, &a[1]);
        }
        return;
    }
    let pack = Pack::read(&std::fs::read(&a[0]).expect("reads the pack")).expect("a pack");
    let pictures = Pictures::new(&pack).expect("pictures");
    let of = textures_of(&pictures, &pack);
    let mut all: Vec<_> = sources(&pictures, &pack).into_iter().map(Some).collect();
    for name in &a[2..] {
        let n = pack.json.textures.iter().position(|t| t.name == *name).expect("such a picture");
        let (w, h) = (pack.json.textures[n].w as usize, pack.json.textures[n].h as usize);
        let tiles: Vec<_> = (0..all.len()).filter(|i| of[*i] == n).map(|i| all[i].take().expect("named once")).collect();
        give(name, w, h, tiles, &a[1]);
    }
}

/// A tile of the full size, with what stands round it.
fn tile(texels: &[[u8; 4]], w: usize, h: usize, k: usize) -> Texels {
    let [x0, y0] = [k % w.div_ceil(USEFUL) * USEFUL, k / w.div_ceil(USEFUL) * USEFUL];
    let size = [(w - x0).min(USEFUL) + 2 * GUTTER, (h - y0).min(USEFUL) + 2 * GUTTER];
    let (mut source, mut used) = (vec![[0; 4]; TILE * TILE], vec![false; TILE * TILE]);
    for y in 0..size[1] {
        for x in 0..size[0] {
            let from = |v: usize, most: usize| v.saturating_sub(GUTTER).min(most - 1);
            source[y * TILE + x] = texels[from(y0 + y, h) * w + from(x0 + x, w)];
            used[y * TILE + x] = true;
        }
    }
    Texels { source, used, opacity: false, exact: false }
}

fn give(name: &str, w: usize, h: usize, tiles: Vec<Texels>, folder: &str) {
    let old: Vec<Vec<u8>> = tiles.par_iter().map(|t| if t.exact { numbers(&t.source) } else { cooked(&t.source) }).collect();
    let made = pack_all(&old.concat(), &tiles).expect("packs");
    let packed = |b: &[u8]| zstd::bulk::compress(b, 19).expect("zstd into memory").len();
    let weight: Vec<usize> = made
        .par_iter()
        .zip(&old)
        .map(|(m, old)| match m {
            Made::Better(b) => packed(b),
            Made::Small(p) => p.len(),
            Made::Same => packed(old),
        })
        .collect();
    // The full size is the largest, so its tiles come last, row after row.
    let [wide, tall] = [w.div_ceil(USEFUL), h.div_ceil(USEFUL)];
    let first = tiles.len() - wide * tall;
    let mut out = vec![0u8; w * h * 4];
    for (k, i) in (first..tiles.len()).enumerate() {
        let mut open = vec![];
        let bytes = match &made[i] {
            Made::Better(b) => b,
            Made::Small(p) => {
                Opener::ours().open(Tables::ours(), p, Blocks::Astc, &mut open).expect("just packed");
                &open
            }
            Made::Same => &old[i],
        };
        let mut now = vec![[0u8; 4]; TILE * TILE];
        if tiles[i].exact {
            now.iter_mut().zip(bytes).for_each(|(t, v)| *t = [*v, *v, *v, 255]);
        } else {
            for (b, block) in bytes.as_chunks::<16>().0.iter().enumerate() {
                astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, c| {
                    now[(b / (TILE / 4) * 4 + y as usize) * TILE + b % (TILE / 4) * 4 + x as usize] = c;
                });
            }
        }
        for y in 0..USEFUL.min(h - k / wide * USEFUL) {
            for x in 0..USEFUL.min(w - k % wide * USEFUL) {
                let to = ((k / wide * USEFUL + y) * w + k % wide * USEFUL + x) * 4;
                out[to..to + 4].copy_from_slice(&now[(y + GUTTER) * TILE + x + GUTTER]);
            }
        }
    }
    std::fs::write(format!("{folder}/{name}.raw"), out).expect("writes the picture");
    let sum = |r: std::ops::Range<usize>| weight[r].iter().sum::<usize>() as f64 / 1e6;
    println!("{name}: {w} x {h}, {:.2} MB in the file, {:.2} without its smaller sizes", sum(0..tiles.len()), sum(first..tiles.len()));
}
