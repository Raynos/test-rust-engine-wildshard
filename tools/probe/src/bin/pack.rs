//! What a smaller unit of fetching costs in bytes: the same pages packed 16 together, by group, one by one, and by cluster.
use format::{PAGE_SIZE, Page, Shard, page_kind};
fn main() {
    let (mut all, mut n) = ([0f64; 6], 0u32);
    println!("file | as stored, KB a page | groups | pages | groups, light level 3 | raw/stored");
    for p in std::env::args().skip(1) {
        let raw = std::fs::read(&p).unwrap();
        let mut words = vec![0u32; raw.len().div_ceil(4)];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
        let shard = Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..raw.len()]).unwrap();
        let t = &shard.tables;
        let pages = shard.decode_all_pages().unwrap();
        let page = |k: usize| &pages[k * PAGE_SIZE..][..PAGE_SIZE];
        let mut sum = [0f64; 6]; // the last: four pages together
        let mut first = 0usize;
        let mut count = 0usize;
        let pe: Vec<_> = t.pages.iter().copied().collect();
        for (si, s) in t.segments.iter().enumerate() {
            let cnt = s.page_count as usize;
            if si % 23 == 0 && pe[first].kind == page_kind::GEOMETRY {
                sum[0] += f64::from(s.stored);
                count += cnt;
                let z = |b: &[u8], l: i32| zstd::bulk::compress(b, l).unwrap().len() as f64;
                let mut again = Vec::new();
                let mut k = first;
                while k < first + cnt {
                    // pages of one group in a row
                    let g = pe[k].first_group;
                    let mut b = Vec::new();
                    while k < first + cnt && pe[k].first_group == g {
                        format::codec::filter_page(page(k), &mut b);
                        k += 1;
                    }
                    sum[1] += z(&b, 17);
                    sum[3] += z(&b, 3);
                    again.extend(b);
                }
                let _ = again;
                for four in (first..first + cnt).collect::<Vec<_>>().chunks(4) {
                    let mut b = Vec::new();
                    for &k in four {
                        format::codec::filter_page(page(k), &mut b);
                    }
                    sum[5] += z(&b, 17);
                }
                for k in first..first + cnt {
                    let mut b = Vec::new();
                    format::codec::filter_page(page(k), &mut b);
                    sum[2] += z(&b, 17);
                }
            }
            first += cnt;
        }
        let _ = Page::header(page(0));
        let c = count as f64 * 1000.0;
        println!(
            "{} | {:.2} (by four {:.2}) | {:.2} | {:.2} | {:.2} | {:.2}",
            p.rsplit('/').next().unwrap(),
            sum[0] / c,
            sum[5] / c,
            sum[1] / c,
            sum[2] / c,
            sum[3] / c,
            count as f64 * 16384.0 / sum[0]
        );
        for k in 0..6 {
            all[k] += sum[k];
        }
        n += count as u32;
    }
    let c = f64::from(n) * 1000.0;
    println!("all by four +{:.1}%", 100.0 * (all[5] / all[0] - 1.0));
    println!(
        "all | {:.2} | {:.2} (+{:.1}%) | {:.2} (+{:.1}%) | {:.2} (+{:.1}%)",
        all[0] / c,
        all[1] / c,
        100.0 * (all[1] / all[0] - 1.0),
        all[2] / c,
        100.0 * (all[2] / all[0] - 1.0),
        all[3] / c,
        100.0 * (all[3] / all[0] - 1.0)
    );
}
