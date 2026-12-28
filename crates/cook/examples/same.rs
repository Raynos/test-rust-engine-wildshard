//! `same <zone file> <the same after cook relink>`: whether both hold the same to the last bit once they are opened: every
//! group with its near part and what it leads into, every texture tile, solid page, table and the look. Ends with an error if not.
use format::group::Group;
use format::types::group_flags;
use format::zone::{Unpacker, ZoneFile};
use rayon::prelude::*;

fn main() {
    let files: Vec<Vec<u8>> = std::env::args().skip(1).map(|p| std::fs::read(&p).unwrap_or_else(|e| panic!("{p}: {e}"))).collect();
    let rooms: Vec<Vec<u128>> = files
        .iter()
        .map(|b| {
            let mut room = vec![0u128; b.len().div_ceil(16)];
            bytemuck::cast_slice_mut::<u128, u8>(&mut room)[..b.len()].copy_from_slice(b);
            room
        })
        .collect();
    let [a, b] = &std::array::from_fn::<_, 2, _>(|i| ZoneFile::read(&bytemuck::cast_slice(&rooms[i])[..files[i].len()]).expect("a zone file"));
    let (x, y) = (a.parts().unwrap(), b.parts().unwrap());
    let mut wrong = vec![];
    let mut must = |what: &str, same: bool| if !same { wrong.push(what.to_owned()) };
    must("the look", format!("{:?}", x.look) == format!("{:?}", y.look));
    must("tiles", x.tiles.len() == y.tiles.len() && x.tiles.iter().zip(&y.tiles).all(|(p, q)| p.packing == q.packing && p.stored == q.stored));
    must("solids", x.solids.len() == y.solids.len() && x.solids.iter().zip(&y.solids).all(|(p, q)| p.packing == q.packing && p.stored == q.stored));
    must("tables", x.tables == y.tables && x.more == y.more && x.fields == y.fields && x.pages == y.pages);
    must("number of groups", x.groups.len() == y.groups.len());
    let other: usize = x
        .groups
        .par_iter()
        .zip(&y.groups)
        .enumerate()
        .map(|(g, (p, q))| {
            let g = g as u32;
            if format!("{:?}", p.record) != format!("{:?}", q.record) || p.parents != q.parents || p.near.is_some() != q.near.is_some() {
                return 1;
            }
            if p.record.flags & group_flags::BATCH != 0 {
                let open = |z: &ZoneFile| z.group(g, false, &mut Unpacker::default()).unwrap().to_vec();
                return (open(a) != open(b)) as usize;
            }
            let open = |z: &ZoneFile, base: Option<&Group>| {
                let mut to = Group::default();
                z.read_group(g, base, &mut Unpacker::default(), &mut to).unwrap();
                to
            };
            let (m, n) = (open(a, None), open(b, None));
            (m != n || p.near.is_some() && open(a, Some(&m)) != open(b, Some(&n))) as usize
        })
        .sum();
    println!("{} groups, {other} of them other; {} tiles, {} solid pages; {} -> {} bytes; other: {wrong:?}", x.groups.len(), x.tiles.len(), x.solids.len(), files[0].len(), files[1].len());
    std::process::exit((other > 0 || !wrong.is_empty()) as i32);
}
