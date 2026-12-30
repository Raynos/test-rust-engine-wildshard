//! boxes FILE.wshard OUT.txt: the zone's own shape as the page picks its steps: from boxes, not balls (`needed` in real.rs).
//! OUT has a line for each group, `G group x0 y0 z0 x1 y1 z1 error` (metres; the coarser form comes from error x 1000.5 x
//! rows / 1964 x detail metres on), and one for each cluster, `C group source triangles x y z radius` (source -1: the finest).
//! A cluster is drawn while its group's box is nearer than that and its source's box isn't. Reads only.
use std::fmt::Write;
use stream::meta::ChildRef;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&args[0]).unwrap();
    let zone = stream::real::RealZone::read(&file).unwrap();
    let s = format::Shard::parse(&file).unwrap();
    let n = s.tables.groups.len();
    let mut known: Vec<Option<ChildRef>> = vec![None; n];
    let top = zone.info.top;
    known[top.group as usize] = Some(top);
    for g in 0..n as u32 {
        for &k in zone.kids(g) {
            known[k.group as usize] = Some(k);
        }
    }
    let mut out = String::new();
    let own: Vec<bool> = s.tables.groups.iter().map(|g| g.model == 0).collect();
    for (g, k) in known.iter().enumerate().filter(|(g, _)| own[*g]) {
        let Some(k) = k else { continue };
        let b = k.bounds();
        writeln!(out, "G {g} {} {} {} {} {} {} {}", b[0], b[1], b[2], b[3], b[4], b[5], k.error).unwrap();
    }
    let pages = s.decode_all_pages().unwrap();
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let mut count = 0;
    for (i, e) in s.tables.pages.iter().enumerate().filter(|(_, e)| e.kind == format::page_kind::GEOMETRY) {
        let _ = e;
        let p = format::Page::parse(&bytes[i * format::PAGE_SIZE..][..format::PAGE_SIZE]).unwrap();
        for c in p.clusters.iter().filter(|c| own[c.group as usize]) {
            let source = if c.source == format::NONE { -1 } else { i64::from(c.source) };
            writeln!(out, "C {} {source} {} {} {} {} {}", c.group, c.triangle_count, c.center[0], c.center[1], c.center[2], c.radius).unwrap();
            count += 1;
        }
    }
    std::fs::write(&args[1], out).unwrap();
    println!("{} groups with a box of {} of the zone's own, {count} clusters", known.iter().enumerate().filter(|(g, k)| own[*g] && k.is_some()).count(), own.iter().filter(|o| **o).count());
}
