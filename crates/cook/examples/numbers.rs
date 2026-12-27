//! What a picture loses in a zone's file, and what it weighs with one channel stored as numbers, without cooking anything:
//!   cargo run --release -p cook --example numbers -- <zone.wspack> <texture> <channel 0-3> <what 255 stands for, in metres> [roads]
//! With `roads` a texel counts only where the first channel is over 40 of 255: a town has 142,244 of them.

use cook::picture::{Made, Texels, pack_all};
use cook::texture::{Pictures, cooked, sources, textures_of};
use cook::wspack::Pack;
use rayon::prelude::*;

fn blocks(sources: &[Texels]) -> Vec<u8> {
    sources.par_iter().flat_map_iter(|s| cooked(&s.source)).collect()
}
fn zstd(raw: &[u8]) -> Vec<u8> {
    zstd::bulk::compress(raw, 19).expect("zstd into memory")
}
/// As `cook renew` packs them: bytes, and the blocks that the page gets.
fn lossy(sources: &[Texels]) -> Result<(usize, Vec<Vec<u8>>), String> {
    let old = blocks(sources);
    let mut opener = Vec::new();
    let mut bytes = 0;
    let mut out = Vec::new();
    for (i, made) in pack_all(&old, sources)?.into_iter().enumerate() {
        let tile = old[i * 16_384..][..16_384].to_vec();
        let plain = |b: Vec<u8>| (zstd(&b).len().min(b.len()), b);
        let (n, tile) = match made {
            Made::Small(p) if p.len() < plain(tile.clone()).0 => {
                format::coder::picture::Opener::ours()
                    .open(format::coder::Tables::ours(), &p, format::zone::Blocks::Astc, &mut opener)
                    .map_err(|e| e.to_string())?;
                (p.len(), opener.clone())
            }
            Made::Better(b) => plain(b),
            _ => plain(tile),
        };
        bytes += n;
        out.push(tile);
    }
    Ok((bytes, out))
}
fn channel(block_tile: &[u8], c: usize) -> Vec<u8> {
    let mut out = vec![0; 128 * 128];
    for (b, block) in block_tile.as_chunks::<16>().0.iter().enumerate() {
        astc_decode::astc_decode_block(block, astc_decode::Footprint::new(4, 4), |x, y, v| {
            out[(b / 32 * 4 + y as usize) * 128 + b % 32 * 4 + x as usize] = v[c];
        });
    }
    out
}

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [file, texture, c, metres, roads @ ..] = &args[..] else {
        return Err("numbers <zone.wspack> <texture> <channel 0-3> <metres> [roads]".into());
    };
    let number = |s: &String| s.parse::<f32>().map_err(|e| format!("{s}: {e}"));
    let (n, c, step) = (number(texture)? as usize, number(c)? as usize, number(metres)? / 255.0);
    let bytes = std::fs::read(file).map_err(|e| format!("{file}: {e}"))?;
    let pack = Pack::read(&bytes)?;
    let pictures = Pictures::new(&pack)?;
    let of = textures_of(&pictures, &pack);
    let mut mine: Vec<Texels> = sources(&pictures, &pack).into_iter().zip(&of).filter(|(_, t)| **t == n).map(|(s, _)| s).collect();
    let t = pack.json.textures.get(n).ok_or("no such texture")?;
    println!("{} ({} x {}): {} tiles", t.name, t.w, t.h, mine.len());
    let say = |name: &str, tiles: &[Vec<u8>]| {
        let mut off: Vec<f32> = mine
            .iter()
            .zip(tiles)
            .flat_map(|(s, tile)| {
                let on = (0..128 * 128).filter(|&i| s.used[i] && (roads.is_empty() || s.source[i][0] > 40));
                on.map(|i| s.source[i][c].abs_diff(tile[i]) as f32 * step).collect::<Vec<_>>()
            })
            .collect();
        off.sort_unstable_by(f32::total_cmp);
        let (len, sum) = (off.len(), off.iter().map(|v| *v as f64).sum::<f64>());
        let over = |m: f32| (len - off.partition_point(|v| *v < m)) as f32 / len as f32 * 100.0;
        println!(
            "  {name}: {len} texels, off by {:.2} m on average, 99 of 100 within {:.1} m, {:.1} m at most; {:.1} % by 2 m or \
             more, {:.1} % by 8 m or more",
            sum / len as f64,
            off[len * 99 / 100],
            off[len - 1],
            over(2.0),
            over(8.0)
        );
    };
    let one = |tiles: Vec<Vec<u8>>| tiles.iter().map(|t| channel(t, c)).collect::<Vec<_>>();
    say("the cook's own blocks", &one(blocks(&mine).chunks(16_384).map(<[u8]>::to_vec).collect()));
    let (whole, tiles) = lossy(&mine)?;
    say("as the file has it   ", &one(tiles));
    let numbers: Vec<Vec<u8>> = mine.iter().map(|s| s.source.iter().map(|p| p[c]).collect()).collect();
    say("as numbers           ", &numbers);
    let exact: usize = numbers.iter().map(|t| zstd(t).len()).sum();
    // The other channels alone: the one that has a picture of its own now is nothing here.
    mine.iter_mut().flat_map(|s| &mut s.source).for_each(|p| p[c] = 0);
    let (rest, _) = lossy(&mine)?;
    println!("  in the file: {whole} bytes today; {exact} as numbers, and {rest} for the other channels: {:+}", (exact + rest) as i64 - whole as i64);
    println!("  on the card: {} bytes today, {} more for the numbers, if every tile is there", mine.len() * 16_384, mine.len() * 16_384);
    Ok(())
}
