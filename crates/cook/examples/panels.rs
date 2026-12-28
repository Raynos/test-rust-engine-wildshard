//! Learns the tables of `packing::PANELS` from finished shards and the packs that they were cooked from, and writes them as
//! `crates/format/src/coder/panels.bin`. The same files give the same bytes.
//!
//!     panels <out> <zone.wshard, as the cook writes it> <its pack>
//!
//! New tables need a new number in `packing` once a file with the old ones is online.

use format::coder::write::Written;
use format::coder::{OF_PANELS, PANELS_VERSION, Tables, first, FAMILIES};
use rayon::prelude::*;

mod learn;
use learn::learn;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [out, file, pack] = &args[..] else { panic!("panels <out> <zone.wshard> <pack>") };
    let read = |p: &String| std::fs::read(p).expect("reads the file");
    let table = { let pack = read(pack); cook::foliage::Table::of(&cook::wspack::Pack::read(&pack).expect("a pack")).expect("its numbers") };
    let list = cook::renew::panels_in(&read(file), &table).expect("a shard with panels");
    assert!(list.len() == table.walls.said.len(), "{} of {} are in the file", list.len(), table.walls.said.len());
    let made: Vec<Written> = list.par_iter().map(|p| Written::panels(p).expect("panels")).collect();
    let bytes = learn(&made.iter().collect::<Vec<_>>(), OF_PANELS, PANELS_VERSION);
    let tables = Tables::parse_panels(&bytes).expect("the tables just made");
    std::fs::write(out, &bytes).expect("writes the tables");
    let hash = format::hash16(&bytes).map(|b| format!("{b:02x}")).concat();
    let triangles: usize = list.iter().map(|p| p.list.len() * 2).sum();
    let sizes: usize = made.into_par_iter().map(|w| w.pack_panels(&tables).map_or(0, |p| p.len())).sum();
    println!("{} packs, tables of {} bytes; in coder.rs: PANELS_HASH = \"{hash}\"", list.len(), bytes.len());
    println!("{triangles} triangles in {:.2} MB, {:.2} bytes each", sizes as f64 / 1e6, sizes as f64 / triangles as f64);
    // What each family takes: bits by the tables that all share.
    let made: Vec<Written> = list.par_iter().map(|p| Written::panels(p).expect("panels")).collect();
    for f in OF_PANELS {
        let of = first(f)..first(f) + FAMILIES[f];
        let mut n = std::collections::HashMap::<(u16, u8), f64>::new();
        let mut each = std::collections::HashMap::<u16, f64>::new();
        for w in &made { for &(c, v) in w.tokens.iter().filter(|t| of.contains(&(t.0 as usize))) { *n.entry((c, v)).or_default() += 1.0; *each.entry(c).or_default() += 1.0; } }
        let bits: f64 = n.iter().map(|((c, _), k)| k * (each[c] / k).log2()).sum();
        println!("  family {}: {:.2} MB of tokens, {} tokens", f - OF_PANELS.start, bits / 8e6, each.values().sum::<f64>());
    }
}
