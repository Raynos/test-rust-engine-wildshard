//! Learns the tables of `packing::LEARNT` and `packing::LINKED` from the groups of finished zone files, however those are
//! packed, and writes them as `crates/format/src/coder/linked.bin`. The same files give the same bytes.
//!
//!     linked <every nth group> <out> <zone.wshard>...
//!
//! New tables need new numbers in `packing` once a file with the old ones is online.

use format::coder::linked::Above;
use format::coder::write::Written;
use format::coder::{LINKED_VERSION, OF_LINKED, Tables};
use format::group::Group;
use format::types::group_flags;
use format::zone::{NO_NEAR, Unpacker, ZoneFile};
use rayon::prelude::*;

mod learn;
use learn::learn;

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

    let file = learn(&all.iter().map(|w| &w.1).collect::<Vec<_>>(), OF_LINKED, LINKED_VERSION);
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
