//! Puts other solid shapes into a finished zone file, without cooking: `swapsolid zone.wshard shapes.solid out.wshard`
//! The shapes are from the example `solid`. With `-` for them it writes the file as it is, and says if it's the same.
use cook::store::packed;
use format::coder::{self, write::Written};
use format::solid::{SLOT, Solid, hash8, write_tables};
use format::tag;
use format::zone::{Pack, ZoneFile, packing};
use rayon::prelude::*;

fn aligned(bytes: &[u8]) -> Vec<u128> {
    let mut room = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..bytes.len()].copy_from_slice(bytes);
    room
}

/// The pages by whichever packer makes them shorter, and the tables that say so: `solids` of renew.rs.
fn shapes(path: &str) -> (Vec<Pack>, Vec<u8>) {
    let file = std::fs::read(path).expect("shapes");
    let rest = file
        .strip_prefix(b"WSSOLID1")
        .expect("from the example `solid`");
    let (len, rest) = rest.split_first_chunk::<8>().expect("its length");
    let (tables, raw) = rest.split_at(u64::from_le_bytes(*len) as usize);
    let room = aligned(tables);
    let t = Solid::parse(
        &bytemuck::cast_slice(&room)[..tables.len()],
        raw.len() as u64,
    )
    .expect("good shapes");
    let one = |(i, p): (usize, &format::solid::SolidPage)| {
        let old = &raw[p.offset as usize..][..p.stored as usize];
        let mut page = Box::new([0; SLOT]);
        t.unpack(i, old, &mut page).expect("a page");
        let Some(tris) = coder::solid::triangles(&page[..]) else {
            return old.to_vec();
        };
        let new = Written::solid(&tris)
            .and_then(|w| w.pack_solid(coder::Tables::ours()))
            .expect("packed");
        if new.len() < old.len() {
            new
        } else {
            old.to_vec()
        }
    };
    let stored: Vec<Vec<u8>> = t.pages.par_iter().enumerate().map(one).collect();
    let (mut pages, mut offset) = (t.pages.to_vec(), 0);
    for (p, new) in pages.iter_mut().zip(&stored) {
        (p.offset, p.stored, p.hash) = (offset, new.len() as u32, hash8(new));
        offset += p.stored;
    }
    let tables = write_tables(t.head.error, &pages, t.shapes, t.needs);
    let room = aligned(&tables);
    let t = Solid::parse(&bytemuck::cast_slice(&room)[..tables.len()], offset as u64)
        .expect("good tables");
    for (i, p) in stored.iter().enumerate() {
        t.unpack(i, p, &mut Box::new([0; SLOT]))
            .expect("a page that reads again");
    }
    (
        stored
            .into_iter()
            .map(|stored| Pack {
                packing: packing::SOLID,
                stored,
            })
            .collect(),
        tables,
    )
}

/// The bundle with other bytes under `tag::SOLI`: a count, then tag, size of a record and count of each, then their bytes.
fn swapped(old: &[u8], new: &[u8]) -> Vec<u8> {
    let word =
        |i: usize| u32::from_le_bytes(old[i * 4..][..4].try_into().expect("4 bytes")) as usize;
    let mut at = 4 + word(0) * 12;
    let mut list = vec![];
    for i in 0..word(0) {
        let (name, stride, len) = (
            old[4 + i * 12..][..4].try_into().expect("a tag"),
            word(2 + i * 3),
            word(3 + i * 3),
        );
        let bytes = &old[at..][..stride * len];
        at += bytes.len().next_multiple_of(4);
        if name == tag::SOLI {
            assert_eq!(new.len() % stride, 0);
            list.push((name, stride, new.to_vec()));
        } else {
            list.push((name, stride, bytes.to_vec()));
        }
    }
    assert!(
        list.iter().any(|t| t.0 == tag::SOLI),
        "the file has nothing solid"
    );
    format::read::write_bundle(&list)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [file, from, out] = &args[..] else {
        panic!("swapsolid zone.wshard shapes.solid|- out.wshard")
    };
    let old = std::fs::read(file).expect("a zone file");
    let room = aligned(&old);
    let zone = ZoneFile::read(&bytemuck::cast_slice(&room)[..old.len()]).expect("a good zone file");
    let mut parts = zone.parts().expect("its parts");
    let size = |p: &[Pack]| p.iter().map(|p| p.stored.len()).sum::<usize>();
    let before = (parts.solids.len(), size(&parts.solids));
    if from != "-" {
        let (solids, tables) = shapes(from);
        parts.tables = swapped(&parts.tables, &tables);
        parts.solids = solids;
    }
    println!(
        "solid pages {} -> {}, {} -> {} bytes",
        before.0,
        parts.solids.len(),
        before.1,
        size(&parts.solids)
    );
    let new = parts.write(&|b| packed(b, 19)).expect("written");
    let room = aligned(&new);
    let again = ZoneFile::read(&bytemuck::cast_slice(&room)[..new.len()])
        .expect("it reads again")
        .parts()
        .expect("its parts");
    assert!(
        again.groups.len() == parts.groups.len()
            && again.tiles == parts.tiles
            && again.solids == parts.solids
            && again.tables == parts.tables
    );
    assert!(
        again
            .groups
            .iter()
            .zip(&parts.groups)
            .all(|(a, b)| a.base == b.base && a.near == b.near)
    );
    println!(
        "{} -> {} bytes{}",
        old.len(),
        new.len(),
        if new == old { ", the same ones" } else { "" }
    );
    std::fs::write(out, new).expect("written");
}
