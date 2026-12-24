//! Learns the tables of `packing::LEARNT` and `packing::LINKED` from the groups of finished zone files, however those are
//! packed, and writes them as `crates/format/src/coder/linked.bin`. The same files give the same bytes.
//!
//!     linked <every nth group> <out> <zone.wshard>...
//!
//! New tables need new numbers in `packing` once a file with the old ones is online.

use format::coder::linked::Above;
use format::coder::write::Written;
use format::coder::{FAMILIES, LINKED_VERSION, OF_LINKED, SCALE, SETS, Shares, TOKENS, Tables, first};
use format::group::Group;
use format::types::group_flags;
use format::zone::{NO_NEAR, Unpacker, ZoneFile};
use rayon::prelude::*;

const FROM: usize = first(OF_LINKED.start);
const CONTEXTS: usize = first(OF_LINKED.end) - FROM;
const KINDS: usize = OF_LINKED.end - OF_LINKED.start;
/// Rounds of learning: each table from the packs that chose it, then each pack chooses anew.
const ROUNDS: usize = 8;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [every, out, files @ ..] = &args[..] else { panic!("linked <every nth group> <out> <zone.wshard>...") };
    let every: usize = every.parse().expect("a number");
    let mut all: Vec<(usize, Written)> = vec![];
    for (zone, path) in files.iter().enumerate() {
        let bytes = std::fs::read(path).expect("reads the zone");
        let mut room = vec![0u128; bytes.len().div_ceil(16)];
        bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..bytes.len()].copy_from_slice(&bytes);
        let z = ZoneFile::read(&bytemuck::cast_slice(&room)[..bytes.len()]).expect("a zone file");
        let n = z.groups.records.len();
        let mut led = vec![false; n];
        (0..n as u32).for_each(|g| z.groups.parents(g).iter().for_each(|p| led[*p as usize] = true));
        let some: Vec<u32> = (zone % every..n).step_by(every).map(|g| g as u32).collect();
        let made: Vec<Vec<Written>> = some.into_par_iter().map(|g| {
            let r = &z.groups.records[g as usize];
            if r.flags & group_flags::BATCH != 0 {
                return vec![];
            }
            let read = |g: u32, base: Option<&Group>| {
                let mut to = Group::default();
                z.read_group(g, base, &mut Unpacker::default(), &mut to).expect("a group");
                to
            };
            let base = read(g, None);
            let up: Vec<(u16, Group)> = if led[g as usize] { vec![] } else { base.slots.iter().map(|s| (s.group, read(s.group as u32, None))).collect() };
            let above: Vec<Above> = up.iter().map(|(number, group)| Above { number: *number, group }).collect();
            let mut w = vec![Written::linked(&base, None, (!above.is_empty()).then_some(&above)).expect("a group")];
            if r.near != NO_NEAR {
                w.push(Written::linked(&read(g, Some(&base)), Some(&base), None).expect("a near part"));
            }
            w
        }).collect();
        all.extend(made.into_iter().flatten().map(|w| (zone, w)));
    }

    let mut family = [0; CONTEXTS];
    OF_LINKED.for_each(|f| family[first(f) - FROM..][..FAMILIES[f]].fill(f - OF_LINKED.start));
    let means: Vec<[f64; KINDS]> = all.par_iter().map(|(_, w)| {
        let mut sum = [(0.0, 0.0); KINDS];
        for &(c, v) in &w.tokens {
            let s = &mut sum[family[c as usize - FROM]];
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
        let none = || vec![0u32; SETS * CONTEXTS * TOKENS];
        let count = all.par_iter().zip(&sets).fold(none, |mut n, ((_, w), s)| {
            for &(c, v) in &w.tokens {
                let c = c as usize - FROM;
                n[(s[family[c]] as usize * CONTEXTS + c) * TOKENS + v as usize] += 1;
            }
            n
        }).reduce(none, |mut a, b| {
            a.iter_mut().zip(b).for_each(|(a, b)| *a += b);
            a
        });
        shares = count.chunks(TOKENS).map(share).collect();
        let tables = Tables::from_shares(&shares, OF_LINKED).expect("shares add up");
        sets = all.par_iter().map(|(_, w)| w.choose(&tables, OF_LINKED).try_into().expect("a set for each kind")).collect();
    }
    let raw: Vec<u8> = shares.iter().flatten().flat_map(|v| v.to_le_bytes()).collect();
    let mut file = vec![LINKED_VERSION, 0, 0, 0];
    file.extend(zstd::bulk::compress(&raw, 19).expect("zstd into memory"));
    let tables = Tables::parse_linked(&file).expect("the tables just made");
    std::fs::write(out, &file).expect("writes the tables");
    let hash = format::hash16(&file).map(|b| format!("{b:02x}")).concat();
    println!("{} packs, tables of {} bytes; in coder.rs: LINKED_HASH = \"{hash}\"", all.len(), file.len());
    let sizes: Vec<(usize, usize)> = all.into_par_iter().map(|(z, w)| (z, w.pack_linked(&tables).map_or(0, |p| p.len()))).collect();
    for (i, f) in files.iter().enumerate() {
        let sum: usize = sizes.iter().filter(|s| s.0 == i).map(|s| s.1).sum();
        println!("{:>8.2} MB by estimate  {}", (sum * every) as f64 / 1e6, f.rsplit('/').next().unwrap_or(f));
    }
    println!("{:>8.2} MB in all", (sizes.iter().map(|s| s.1).sum::<usize>() * every) as f64 / 1e6);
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
