//! Makes the tables of `format::coder` from cooked zones, writes every pack with them and reads it back:
//!   cargo run --release -p cook --example tables -- <zone.wshard>... [--out crates/format/src/coder/tables.bin]
//!       [--ours]        measure the tables that are there, and make none
//!       [--hold <name>] leave this zone out when making them, to see how they suit one they never met
//!       [--loss c,a,n]  how far looks may be off: `format::coder::Loss`
//!       [--packs <file>] write all packs one after the other, for a reader elsewhere: kind and length as u32s,
//!                       then the bytes, filled up to 4
//! New tables, or a new guess, need a new number in `format::zone::packing` once files are online.

use format::coder::write::Written;
use format::coder::{FAMILIES, Loss, OF_GROUPS, OF_PICTURES, OF_SOLIDS, picture::Opener, SCALE, SETS, TOKENS, Tables, first, model, solid};
use format::group::Group;
use format::solid::{COPIES, LEAF, SLOT};
use format::zone::{NO_NEAR, SOLIDS, Unpacker, ZoneFile, packing, part};
use rayon::prelude::*;

type Shares = Vec<[u16; TOKENS]>;
/// A group with its near part, or a solid page. `old`: bytes in the file.
/// The kinds of `packing::TABLES`. Those of `linked` have an example of their own.
const KINDS: usize = OF_PICTURES.end;
const CONTEXTS: usize = first(KINDS);
struct Thing {
    zone: usize,
    what: What,
    old: [usize; 2],
    written: Vec<Written>,
}
enum What {
    Group { step: u8, base: Box<Group>, near: Option<Box<Group>> },
    Solid(solid::Triangles),
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let after = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1));
    let files: Vec<&String> = args.iter().filter(|a| a.ends_with(".wshard")).collect();
    let loss: Vec<u8> = after("--loss").map_or(vec![0; 3], |l| l.split(',').map(|v| v.parse().expect("a number")).collect());
    let loss = Loss { color: loss[0], author: loss[1], normal: loss[2] };
    let name = |f: &str| f.rsplit('/').next().unwrap_or(f).trim_end_matches(".wshard").to_string();
    let names: Vec<String> = files.iter().map(|f| name(f)).collect();
    let mut all: Vec<Thing> = files.iter().enumerate().flat_map(|(i, f)| load(i, f)).collect();
    all.par_iter_mut().for_each(|t| t.written = write(&t.what, loss));

    let made;
    let tables = if args.iter().any(|a| a == "--ours") {
        Tables::ours()
    } else {
        let hold = after("--hold");
        let from: Vec<(&Written, bool)> = all
            .iter()
            .filter(|t| hold != Some(&names[t.zone]))
            .flat_map(|t| t.written.iter().map(|w| (w, matches!(t.what, What::Solid(_)))))
            .collect();
        let shares = learn(&from);
        // Those for pictures are in a file of their own: example `pictures`.
        let ours = shares.chunks(CONTEXTS).flat_map(|s| &s[..first(OF_PICTURES.start)]);
        let raw: Vec<u8> = ours.flatten().flat_map(|v| v.to_le_bytes()).collect();
        let mut file = vec![packing::TABLES, 0, 0, 0];
        file.extend(zstd::bulk::compress(&raw, 19).expect("zstd into memory"));
        let hash = format::hash16(&file).map(|b| format!("{b:02x}")).concat();
        println!("tables: {} bytes; in coder.rs: TABLES_HASH = \"{hash}\"", file.len());
        if let Some(out) = after("--out") {
            std::fs::write(out, &file).expect("writes the tables");
        }
        made = Tables::parse(&file, Opener::ours().shares()).expect("the tables just made");
        &made
    };

    // By zone, then by step: base, near and solid pages, old and new.
    let mut zones = vec![[[0usize; 2]; 3]; names.len()];
    let mut steps = vec![[[0usize; 2]; 3]; 12];
    let stored: Vec<Vec<Vec<u8>>> = all.par_iter().map(|t| pack(t, tables, loss)).collect();
    if let Some(out) = after("--packs") {
        let mut file: Vec<u8> = vec![];
        for (t, packs) in all.iter().zip(&stored) {
            for (i, p) in packs.iter().enumerate().filter(|p| !p.1.is_empty() && !packs[0].is_empty()) {
                let kind = if matches!(t.what, What::Solid(_)) { 2 } else { i as u32 };
                file.extend([kind, p.len() as u32].iter().flat_map(|v| v.to_le_bytes()));
                file.extend(p);
                file.resize(file.len().next_multiple_of(4), 0);
            }
        }
        std::fs::write(out, file).expect("writes the packs");
    }
    let packs: Vec<Vec<usize>> =
        stored.iter().map(|p| p.iter().map(|p| if p.is_empty() { usize::MAX } else { p.len() }).collect()).collect();
    for (t, new) in all.iter().zip(&packs) {
        for (i, new) in new.iter().enumerate() {
            let kind = if matches!(t.what, What::Solid(_)) { 2 } else { i };
            let add = |to: &mut [[usize; 2]; 3]| {
                to[kind][0] += t.old[i];
                to[kind][1] += new.min(&t.old[i]);
            };
            add(&mut zones[t.zone]);
            if let What::Group { step, .. } = t.what {
                add(&mut steps[step as usize]);
            }
        }
    }
    let line = |name: &str, v: &[[usize; 2]; 3]| {
        let mb = |v: [usize; 2]| format!("{:7.2} {:7.2}", v[0] as f64 / 1e6, v[1] as f64 / 1e6);
        println!("{name:>13} {} {} {}", mb(v[0]), mb(v[1]), mb(v[2]));
    };
    println!("{:>13} {:>15} {:>15} {:>15}   MB, before and after", "", "groups", "near parts", "solid pages");
    names.iter().zip(&zones).for_each(|(n, v)| line(n, v));
    let sum = zones.iter().fold([[0; 2]; 3], |a, v| std::array::from_fn(|i| std::array::from_fn(|k| a[i][k] + v[i][k])));
    line("all", &sum);
    steps.iter().enumerate().filter(|s| s.1[0][0] > 0).for_each(|(i, v)| line(&format!("step {i}"), v));
    println!("{} packs, all read back as they were", packs.iter().map(Vec::len).sum::<usize>());
}

fn load(zone: usize, path: &str) -> Vec<Thing> {
    let bytes = std::fs::read(path).expect("reads the zone");
    let mut room = vec![0u32; bytes.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut room)[..bytes.len()].copy_from_slice(&bytes);
    let z = ZoneFile::read(&bytemuck::cast_slice(&room)[..bytes.len()]).expect("a zone file");
    let len = |step: u8, i: u32| z.entries(step).and_then(|e| e.get(i as usize)).map_or(0, |e| e.len as usize);
    let groups = (0..z.groups.records.len() as u32).into_par_iter().filter_map(|i| {
        let r = &z.groups.records[i as usize];
        let p = z.front.find(part::GRUP, r.step)?;
        let mut u = Unpacker::default();
        let mut base = Box::new(Group::default());
        // Placements are packed another way.
        z.read_group(i, None, &mut u, &mut base).ok()?;
        let near = (r.near != NO_NEAR).then(|| {
            let mut near = Box::new(Group::default());
            z.read_group(i, Some(&base), &mut u, &mut near).expect("a near part");
            near
        });
        let old = [len(r.step, i - p.first), if near.is_some() { len(r.step, p.count + r.near as u32) } else { 0 }];
        Some(Thing { zone, what: What::Group { step: r.step, base, near }, old, written: vec![] })
    });
    let mut all: Vec<Thing> = groups.collect();
    let Some(solid) = z.solid().expect("solid tables") else { return all };
    let mut page = Box::new([0u32; SLOT]);
    for (i, p) in solid.pages.iter().enumerate().filter(|p| p.1.kind != COPIES) {
        let mut u = Unpacker::default();
        let stored = z.pack(SOLIDS, i, &mut u).expect("a solid page");
        solid.unpack(i, stored, &mut page).expect("a solid page");
        let what = What::Solid(solid::triangles(&page[..]).expect("triangles"));
        all.push(Thing { zone, what, old: [p.stored as usize, 0], written: vec![] });
    }
    all
}

fn write(what: &What, loss: Loss) -> Vec<Written> {
    match what {
        What::Solid(p) => vec![Written::solid(p).expect("a page")],
        What::Group { base, near, .. } => {
            let mut w = vec![Written::group(base, None, loss).expect("a group")];
            if let Some(n) = near {
                let base = model::as_read(base, None, loss).expect("a group");
                w.push(Written::group(n, Some(&base), loss).expect("a near part"));
            }
            w
        }
    }
}

/// A leaf's triangles, whatever their order and whichever corner comes first.
fn leaves(p: &solid::Triangles) -> Vec<Vec<([[u16; 3]; 3], u8)>> {
    let one = |(t, kind): (&[u16; 3], &u8)| {
        let t = t.map(|v| p.points[v as usize]);
        ((0..3).map(|by| [t[by], t[(by + 1) % 3], t[(by + 2) % 3]]).min().expect("three"), *kind)
    };
    let leaf = |(t, k): (&[[u16; 3]], &[u8])| {
        let mut l: Vec<_> = t.iter().zip(k).filter(|t| !solid::empty(t.0)).map(one).collect();
        l.sort_unstable();
        l
    };
    p.tris.chunks(LEAF).zip(p.kinds.chunks(LEAF)).map(leaf).collect()
}

/// Its packs, read back and compared. Empty where they would be too long.
fn pack(t: &Thing, tables: &Tables, loss: Loss) -> Vec<Vec<u8>> {
    let w = t.written.clone();
    match &t.what {
        What::Solid(p) => {
            let bytes = w.into_iter().next().expect("one").pack_solid(tables).expect("a page");
            let back = solid::unpack(tables, &bytes).expect("reads back");
            assert_eq!((back.kind, back.origin, back.step), (p.kind, p.origin, p.step));
            assert!(leaves(&back) == leaves(p), "a solid page differs");
            vec![bytes]
        }
        What::Group { base, near, .. } => {
            let mut have = Group::default();
            let mut packs = vec![];
            for (w, (s, of)) in w.into_iter().zip([(Some(base), false), (near.as_ref(), true)]) {
                let s = s.expect("written");
                let Ok(bytes) = w.pack_group(tables) else {
                    // The writer takes zstd then. A near part needs its base as it was read all the same.
                    packs.push(vec![]);
                    if !of {
                        have = model::as_read(s, None, loss).expect("a group");
                    }
                    continue;
                };
                let mut back = Group::default();
                let base = of.then_some(&have);
                tables.read(&bytes, base, &mut back).expect("reads back");
                assert!(back == model::as_read(s, base, loss).expect("a group"), "a group differs");
                assert!(loss != Loss::default() || back == **s, "a group differs");
                packs.push(bytes);
                if !of {
                    have = back;
                }
            }
            packs
        }
    }
}

/// Groups go to the set of tables that suits them, the sets are made anew from their groups, and so on.
fn learn(from: &[(&Written, bool)]) -> Shares {
    let mut family = [0; CONTEXTS];
    (0..KINDS).for_each(|f| family[first(f)..][..FAMILIES[f]].fill(f));
    let families = |solid: bool| if solid { OF_SOLIDS } else { OF_GROUPS };
    // At first by the mean of their tokens.
    let mean: Vec<[f32; KINDS]> = from
        .par_iter()
        .map(|(w, _)| {
            let mut sum = [(0f32, 0f32); KINDS];
            for &(c, v) in &w.tokens {
                let s = &mut sum[family[c as usize]];
                *s = (s.0 + v as f32, s.1 + 1.0);
            }
            sum.map(|s| s.0 / s.1.max(1.0))
        })
        .collect();
    let mut sets = vec![[0u8; KINDS]; from.len()];
    for solid in [false, true] {
        let mut of: Vec<usize> = (0..from.len()).filter(|i| from[*i].1 == solid).collect();
        for f in families(solid) {
            of.sort_by(|a, b| mean[*a][f].total_cmp(&mean[*b][f]));
            of.iter().enumerate().for_each(|(i, g)| sets[*g][f] = (i * SETS / of.len()) as u8);
        }
    }
    let mut shares = vec![];
    for _ in 0..14 {
        let none = || vec![[0f32; TOKENS]; SETS * CONTEXTS];
        let count = from.par_chunks(512).zip(sets.par_chunks(512)).map(|(from, sets)| {
            let mut n = none();
            for ((w, _), sets) in from.iter().zip(sets) {
                for &(c, v) in &w.tokens {
                    n[sets[family[c as usize]] as usize * CONTEXTS + c as usize][v as usize] += 1.0;
                }
            }
            n
        });
        let count = count.reduce(none, |mut a, b| {
            a.iter_mut().flatten().zip(b.iter().flatten()).for_each(|(a, b)| *a += b);
            a
        });
        shares = count.iter().map(share).collect();
        let tables = Tables::from_shares(&shares, 0..KINDS).expect("shares add up");
        sets = from
            .par_iter()
            .map(|(w, solid)| {
                let mut to = [0; KINDS];
                to[families(*solid)].copy_from_slice(&w.choose(&tables, families(*solid)));
                to
            })
            .collect();
    }
    shares
}

/// Shares of `SCALE`, none of them 0: a token that never came may come in another zone.
fn share(count: &[f32; TOKENS]) -> [u16; TOKENS] {
    let sum: f32 = count.iter().sum::<f32>().max(1.0);
    let mut s = count.map(|n| ((n / sum * (SCALE - TOKENS as u32) as f32).round() as i32).max(1));
    loop {
        let off = SCALE as i32 - s.iter().sum::<i32>();
        if off == 0 {
            return s.map(|v| v as u16);
        }
        let largest = (0..TOKENS).max_by_key(|i| s[*i]).expect("tokens");
        s[largest] += off.max(-s[largest] / 2);
    }
}
