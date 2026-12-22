//! `heads files..`: how much of a zone's file isn't pages, packed as it stands.
fn main() {
    let (mut all_file, mut n) = (0usize, 0usize);
    let mut sum = std::collections::BTreeMap::<String, (usize, usize)>::new();
    for p in std::env::args().skip(1).filter(|x| x.ends_with(".wshard")) {
        let raw = std::fs::read(&p).unwrap();
        let u32at = |o: usize| u32::from_le_bytes(raw[o..o + 4].try_into().unwrap());
        n += 1;
        all_file += raw.len();
        let mut row = String::new();
        let shard = {
            let mut words = vec![0u32; raw.len().div_ceil(4)];
            bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
            words
        };
        let s = format::Shard::parse(&bytemuck::cast_slice::<u32, u8>(&shard)[..raw.len()]).unwrap();
        let g = s.tables.groups.len();
        let top = s.tables.groups.iter().filter(|g| g.tier >= 5).count();
        let pages: usize =
            s.tables.groups.iter().filter(|g| g.tier >= 5).map(|g| g.page_count as usize).sum();
        for c in s.root.chunks.iter() {
            let t = String::from_utf8_lossy(&c.tag).to_string();
            let o = c.offset.get() as usize;
            let l = c.len as usize;
            let z = if c.stride > 0 && l < 40_000_000 && t != "GEOM" && t != "TEXS" {
                zstd::bulk::compress(&raw[o..o + l], 17).unwrap().len()
            } else {
                l
            };
            let e = sum.entry(t.clone()).or_default();
            e.0 += z;
            e.1 += l;
            row += &format!(" {t} {}K", l / 1024);
        }
        println!(
            "{} | file {:.1} MB | {g} groups, {top} of tier 5 and up with {pages} pages |{row}",
            p,
            raw.len() as f64 / 1e6
        );
        let _ = u32at;
    }
    println!("mean file {:.1} MB", all_file as f64 / n as f64 / 1e6);
    for (t, (a, b)) in sum {
        println!(
            "{t}: {:.1} KB stored a zone, {:.1} KB unpacked",
            a as f64 / n as f64 / 1e3,
            b as f64 / n as f64 / 1e3
        );
    }
}
