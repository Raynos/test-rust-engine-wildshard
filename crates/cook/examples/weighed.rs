//! What each picture of a pack weighs in the file that players get, its smaller steps with it, without cooking anything:
//!   cargo run --release -p cook --example weighed -- <zone.wspack or name:width:height:srgb|linear:file of raw RGBA>...

use cook::picture::{Made, pack_all};
use cook::texture::{Pictures, cooked, sources, textures_of};
use cook::wspack::{Pack, PackBuilder};
use rayon::prelude::*;

fn weigh(bytes: &[u8]) -> Result<(), String> {
    let pack = Pack::read(bytes)?;
    let pictures = Pictures::new(&pack)?;
    let exact = |t: usize| pack.json.textures[t].exact;
    let small = |raw: &[u8]| zstd::bulk::compress(raw, 19).expect("zstd into memory").len().min(raw.len());
    // Numbers are stored as they are, colours with loss.
    let (numbers, colours): (Vec<_>, Vec<_>) = sources(&pictures, &pack).into_iter().zip(textures_of(&pictures, &pack)).partition(|(_, t)| exact(*t));
    let mut bytes: Vec<(usize, usize)> =
        numbers.par_iter().map(|(s, t)| (*t, small(&s.source.iter().map(|v| v[0]).collect::<Vec<_>>()))).collect();
    let (all, of): (Vec<_>, Vec<_>) = colours.into_iter().unzip();
    let old: Vec<u8> = all.par_iter().flat_map_iter(|s| cooked(&s.source)).collect();
    let made = pack_all(&old, &all)?.into_par_iter().enumerate().map(|(i, m)| {
        let plain = || small(&old[i * 16_384..][..16_384]);
        match m {
            Made::Small(p) => p.len().min(plain()),
            Made::Better(b) => small(&b),
            Made::Same => plain(),
        }
    });
    bytes.extend(of.into_iter().zip(made.collect::<Vec<_>>()));
    let mut rows: Vec<_> = pack.json.textures.iter().map(|t| (0, 0, t)).collect();
    for &(t, n) in &bytes {
        rows[t].0 += n;
        rows[t].1 += 1;
    }
    rows.sort_by_key(|r| std::cmp::Reverse(r.0));
    for (n, tiles, t) in &rows {
        println!("{:8.3} MB {tiles:6} tiles  {} x {} x {}  {}{}", *n as f64 / 1e6, t.w, t.h, t.layers, t.name, if t.exact { ", numbers" } else { "" });
    }
    println!("{:8.3} MB in all", bytes.iter().map(|b| b.1).sum::<usize>() as f64 / 1e6);
    Ok(())
}

fn main() -> Result<(), String> {
    let read = |file: &str| std::fs::read(file).map_err(|e| format!("{file}: {e}"));
    let mut own = PackBuilder::new("pictures", [0.0, 0.0, 0.0, 1.0, 1.0, 1.0]);
    let mut any = false;
    for a in std::env::args().skip(1) {
        let parts: Vec<&str> = a.splitn(5, ':').collect();
        let [name, w, h, kind, file] = parts[..] else {
            println!("{a}");
            weigh(&read(&a)?)?;
            continue;
        };
        let side = |s: &str| s.parse::<u32>().map_err(|e| format!("{a}: {e}"));
        let (raw, w, h) = (read(file)?, side(w)?, side(h)?);
        let (texels, rest) = raw.as_chunks::<4>();
        if !rest.is_empty() || texels.len() != w as usize * h as usize {
            return Err(format!("{file} doesn't hold {w} x {h} texels"));
        }
        match kind {
            "srgb" => own.texture(name, w, h, texels),
            "linear" => own.linear(name, w, h, texels),
            _ => return Err(format!("{a}: srgb or linear")),
        };
        any = true;
    }
    if any { weigh(&own.finish()) } else { Ok(()) }
}
