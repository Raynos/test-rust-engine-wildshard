//! How far the blocks that a player's computer makes are from the pictures that a zone was cooked from: ASTC, and BC7
//! for cards without it. The pack has to be the one of the zone's file.
//!   cargo run --release -p cook --example blocks -- <zone.wshard> [<zone.wspack>]
//! Without the pack it only counts the tiles, says how far the two kinds are from each other and how long they take.

use cook::texture::{Pictures, sources, textures_of};
use cook::wspack::Pack;
use format::PAGE_SIZE;
use format::zone::{Blocks, TILES, Unpacker, ZoneFile, packing};
use rayon::prelude::*;
use std::time::Instant;

type Tile = Vec<[u8; 4]>;

/// The 128 x 128 texels of a tile, by decoders that aren't ours.
fn held(tile: &[u8], blocks: Blocks) -> Tile {
    let mut out = vec![[0; 4]; PAGE_SIZE];
    for (b, block) in tile.as_chunks::<16>().0.iter().enumerate() {
        let mut put = |x: usize, y: usize, c| out[(b / 32 * 4 + y) * 128 + b % 32 * 4 + x] = c;
        match blocks {
            Blocks::Astc => {
                let four = astc_decode::Footprint::new(4, 4);
                assert!(astc_decode::astc_decode_block(block, four, |x, y, c| put(x as usize, y as usize, c)));
            }
            Blocks::Bc7 => {
                let mut made = [0; 16];
                texture2ddecoder::decode_bc7_block(block, &mut made);
                for (i, v) in made.iter().enumerate() {
                    let [b, g, r, a] = v.to_le_bytes();
                    put(i % 4, i / 4, [r, g, b, a]);
                }
            }
        }
    }
    out
}
/// Squares of what they are off by, by channel, over the texels that `used` names; how many; and the furthest one.
fn off(a: &[[u8; 4]], b: &[[u8; 4]], used: impl Fn(usize) -> bool) -> ([f64; 4], f64, u8) {
    let (mut sum, mut n, mut most) = ([0.0; 4], 0.0, 0);
    for (a, b) in a.iter().zip(b).enumerate().filter(|(i, _)| used(*i)).map(|(_, p)| p) {
        n += 1.0;
        for k in 0..4 {
            let d = a[k].abs_diff(b[k]);
            sum[k] += (d as f64).powi(2);
            most = most.max(d);
        }
    }
    (sum, n, most)
}
fn db(square: f64) -> f64 {
    10.0 * (65025.0 / square.max(1e-3)).log10()
}

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [file, pack @ ..] = &args[..] else { return Err("blocks <zone.wshard> [<zone.wspack>]".into()) };
    let text = |e: format::Error| e.to_string();
    let bytes = std::fs::read(file).map_err(|e| format!("{file}: {e}"))?;
    let z = ZoneFile::read(&bytes).map_err(text)?;
    let list = z.entries(TILES).ok_or("no tiles")?;
    let count = z.front.head.tiles as usize;
    let how: Vec<u8> = (0..count).map(|i| list.get(i).map_or(255, |e| e.packing)).collect();
    let of = |p: u8| how.iter().filter(|h| **h == p).count();
    let (made, exact) = (of(packing::PICTURE), of(packing::EXACT));
    println!("{file}: {count} tiles, {made} as pictures, {exact} of numbers, {} ready-made", count - made - exact);

    let mut u = Unpacker::default();
    let mut both: [Vec<Vec<u8>>; 2] = Default::default();
    // By turns, and the shortest of five, so that other programs on this computer count for little.
    let mut all = [[0.0; 2]; 2];
    for (i, how) in how.iter().enumerate() {
        let mut least = [f64::MAX; 2];
        for turn in 0..10 {
            let (blocks, k) = ([Blocks::Astc, Blocks::Bc7][turn % 2], turn % 2);
            let began = Instant::now();
            let tile = z.tile(i, blocks, &mut u).map_err(text)?;
            least[k] = least[k].min(began.elapsed().as_secs_f64() * 1e3);
            if turn < 2 {
                both[k].push(tile.to_vec());
            }
        }
        (0..2).for_each(|k| all[k][(*how != packing::PICTURE) as usize] += least[k]);
    }
    let ready = count - made;
    for (blocks, ms) in [Blocks::Astc, Blocks::Bc7].into_iter().zip(all) {
        println!("  {blocks:?}: {:.3} ms a picture, {:.3} ms a ready-made tile", ms[0] / made.max(1) as f64, ms[1] / ready.max(1) as f64);
    }
    let [astc, bc7] = &both;
    let numbers = |i: usize| how[i] == packing::EXACT;
    assert!((0..count).all(|i| !numbers(i) || astc[i] == bc7[i]), "numbers changed");

    let Some(file) = pack.first() else {
        let far = |i: &usize| off(&held(&astc[*i], Blocks::Astc), &held(&bc7[*i], Blocks::Bc7), |_| true);
        for ready in [false, true] {
            let which: Vec<_> = (0..count).filter(|i| !numbers(*i) && (how[*i] != packing::PICTURE) == ready).collect();
            let all: Vec<_> = which.par_iter().map(far).collect();
            let sum = all.iter().map(|a| a.0.iter().sum::<f64>() / a.1 / 4.0).map(db);
            let mean = sum.sum::<f64>() / all.len().max(1) as f64;
            println!("  {}: BC7 is {mean:.1} dB from ASTC", if ready { "ready-made" } else { "pictures" });
        }
        return Ok(());
    };
    let pack = Pack::read(&std::fs::read(file).map_err(|e| format!("{file}: {e}"))?)?;
    let pictures = Pictures::new(&pack)?;
    let (from, of) = (sources(&pictures, &pack), textures_of(&pictures, &pack));
    if from.len() > count || from.len() + 6 < count {
        return Err(format!("the pack has {} tiles: another zone's?", from.len()));
    }
    let far = |i: usize| {
        let used = |t: usize| from[i].used[t];
        [
            off(&held(&astc[i], Blocks::Astc), &from[i].source, used),
            off(&held(&bc7[i], Blocks::Bc7), &from[i].source, used),
        ]
    };
    let all: Vec<_> = (0..from.len()).into_par_iter().map(far).collect();
    println!("  what, tiles: dB of red, green, blue, fourth and all with ASTC | with BC7 | tiles over 1 dB worse with BC7");
    for ready in [false, true] {
        for srgb in [true, false] {
            let kind = |i: &usize| {
                let t = &pack.json.textures[of[*i]];
                !numbers(*i) && (how[*i] != packing::PICTURE) == ready && t.srgb == srgb && all[*i][0].1 > 0.0
            };
            let which: Vec<_> = (0..from.len()).filter(kind).collect();
            if which.is_empty() {
                continue;
            }
            let mean = |b: usize, k: usize| {
                let of = |i: &usize| {
                    let (sum, n, _) = all[*i][b];
                    if k < 4 { sum[k] / n } else { sum.iter().sum::<f64>() / n / 4.0 }
                };
                which.iter().map(|i| db(of(i))).sum::<f64>() / which.len() as f64
            };
            let line = |b| (0..5).map(|k| format!("{:.1}", mean(b, k))).collect::<Vec<_>>().join(" ");
            let whole = |i: usize, b: usize| db(all[i][b].0.iter().sum::<f64>() / all[i][b].1 / 4.0);
            let mut worse: Vec<_> = which.iter().map(|&i| (whole(i, 0) - whole(i, 1), i)).filter(|w| w.0 > 1.0).collect();
            worse.sort_by(|a, b| b.0.total_cmp(&a.0));
            let (how, what) = (if ready { "ready-made" } else { "pictures" }, if srgb { "colours" } else { "no colours" });
            println!("  {how}, {what}, {}: {} | {} | {}", which.len(), line(0), line(1), worse.len());
            for (by, i) in worse.iter().take(3) {
                let t = &pack.json.textures[of[*i]];
                println!("      {} tile {i}: {by:.1} dB worse, {:.1} after {:.1}, furthest texel {} after {}", t.name, whole(*i, 1), whole(*i, 0), all[*i][1].2, all[*i][0].2);
            }
        }
    }
    Ok(())
}
