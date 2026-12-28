//! Tables for a kind of packs from what the packs of finished files would say. The same packs give the same bytes.

use format::coder::write::Written;
use format::coder::{FAMILIES, SCALE, SETS, Shares, TOKENS, Tables, first};
use rayon::prelude::*;

/// More than any kind of packs has families.
const KINDS: usize = 10;
/// Rounds of learning: each table from the packs that chose it, then each pack chooses anew.
const ROUNDS: usize = 8;

/// The file of tables. `of_families` are those of this kind of packs, `version` the number of its packing.
pub fn learn(all: &[&Written], of_families: std::ops::Range<usize>, version: u8) -> Vec<u8> {
    let from = first(of_families.start);
    let contexts = first(of_families.end) - from;
    assert!(of_families.len() == KINDS);
    let mut family = vec![0; contexts];
    of_families.clone().for_each(|f| family[first(f) - from..][..FAMILIES[f]].fill(f - of_families.start));
    let means: Vec<[f64; KINDS]> = all.par_iter().map(|w| {
        let mut sum = [(0.0, 0.0); KINDS];
        for &(c, v) in &w.tokens {
            let s = &mut sum[family[c as usize - from]];
            *s = (s.0 + v as f64, s.1 + 1.0);
        }
        sum.map(|s| s.0 / f64::max(s.1, 1.0))
    }).collect();
    let mut sets = vec![[0u8; KINDS]; all.len()];
    let mut of: Vec<usize> = (0..all.len()).collect();
    for f in 0..KINDS {
        of.sort_by(|a, b| means[*a][f].total_cmp(&means[*b][f]).then(a.cmp(b)));
        of.iter().enumerate().for_each(|(i, w)| sets[*w][f] = (i * SETS / of.len()) as u8);
    }
    let mut shares: Vec<Shares> = vec![];
    for _ in 0..ROUNDS {
        let none = || vec![0u32; SETS * contexts * TOKENS];
        let count = all.par_iter().zip(&sets).fold(none, |mut n, (w, s)| {
            for &(c, v) in &w.tokens {
                let c = c as usize - from;
                n[(s[family[c]] as usize * contexts + c) * TOKENS + v as usize] += 1;
            }
            n
        }).reduce(none, |mut a, b| {
            a.iter_mut().zip(b).for_each(|(a, b)| *a += b);
            a
        });
        shares = count.chunks(TOKENS).map(share).collect();
        let tables = Tables::from_shares(&shares, of_families.clone()).expect("shares add up");
        sets = all.par_iter().map(|w| w.choose(&tables, of_families.clone()).try_into().expect("a set for each kind")).collect();
    }
    let raw: Vec<u8> = shares.iter().flatten().flat_map(|v| v.to_le_bytes()).collect();
    let mut file = vec![version, 0, 0, 0];
    file.extend(zstd::bulk::compress(&raw, 19).expect("zstd into memory"));
    file
}

/// How many of `SCALE` each token gets. None gets 0, or it couldn't be written at all.
fn share(count: &[u32]) -> Shares {
    let sum = count.iter().map(|n| *n as f64).sum::<f64>().max(1.0);
    let mut s: [i32; TOKENS] = std::array::from_fn(|i| ((count[i] as f64 / sum * (SCALE - TOKENS as u32) as f64).round() as i32).max(1));
    loop {
        let off = SCALE as i32 - s.iter().sum::<i32>();
        if off == 0 {
            return s.map(|v| v as u16);
        }
        let most = (0..TOKENS).max_by_key(|i| s[*i]).unwrap_or(0);
        s[most] += off.max(-s[most] / 2);
    }
}
