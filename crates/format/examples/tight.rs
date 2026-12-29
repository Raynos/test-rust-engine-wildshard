//! Packs every page of shapes of zone files as the loader would, holds each against the plain one, bit by bit, and counts bytes.
//!   cargo run --release -p format --example tight -- <zone file as players get it>...
//! A page lies on the card once for each group that is wanted from it, without the triangles of the others. That is what is counted.
//! The last word is GREEN if every page fits packed and says the same, near pages too. If not, the loader would refuse the page.
use format::tight::{Packer, TAIL_WORDS, same, same_near};
use format::zone::today::{PAGE_WORDS, Today};
use format::{Page, page_kind};

fn pieces(bytes: usize, piece: usize) -> usize {
    bytes.div_ceil(piece).max(1) * piece
}

const FIELDS: [&str; 9] = ["x", "y", "z", "u", "v", "end", "colour", "normal", "light"];

#[derive(Default)]
struct Sum {
    /// Pages in the file, pages on the card, triangles on the card.
    pages: usize,
    loaded: usize,
    triangles: usize,
    clusters: usize,
    /// Bytes in the file's own pages, each once, in pieces of 2 KiB, and their triangles.
    whole: [usize; 2],
    /// Bytes: plain in pieces of 2 KiB; packed in pieces of 2 KiB, 1 KiB and as they are.
    bytes: [usize; 4],
    /// Points of clusters, points kept behind them, and those that are another cluster's in the same page.
    points: usize,
    behind: usize,
    theirs: usize,
    bits: usize,
    fields: [usize; 9],
    triangle_bits: usize,
    /// Pages over 16 KiB, longer packed than plain, and pages with a bit that differs.
    over: usize,
    longer: usize,
    wrong: usize,
    most: usize,
    /// Near pages: number, bytes plain and packed in pieces of 2 KiB, packed in 1 KiB, pages that would grow past 16 KiB.
    near: [usize; 5],
}
impl Sum {
    fn add(&mut self, o: &Sum) {
        let list = |a: &mut [usize], b: &[usize]| a.iter_mut().zip(b).for_each(|(a, b)| *a += b);
        list(&mut self.whole, &o.whole);
        list(&mut self.bytes, &o.bytes);
        list(&mut self.fields, &o.fields);
        list(&mut self.near, &o.near);
        self.pages += o.pages;
        self.loaded += o.loaded;
        self.triangles += o.triangles;
        self.clusters += o.clusters;
        self.points += o.points;
        self.behind += o.behind;
        self.theirs += o.theirs;
        self.bits += o.bits;
        self.triangle_bits += o.triangle_bits;
        self.over += o.over;
        self.longer += o.longer;
        self.wrong += o.wrong;
        self.most = self.most.max(o.most);
    }
    fn say(&self, name: &str) {
        let t = self.triangles.max(1) as f64;
        let each = |v: usize| v as f64 / t;
        let [plain, two, one, bare] = self.bytes.map(each);
        let listed = (self.points + self.behind).max(1) as f64;
        println!(
            "{name:<22} pages {:>6} loaded {:>6} tri {:>9} tri/cluster {:>4.1} | file {:>5.2} plain {plain:>5.2} | 2K {two:>5.2} 1K {one:>5.2} bare {bare:>5.2} | bits/point {:>5.1} behind {:>4.1} % theirs {:>4.1} % | over {} longer {} wrong {} most {} | near {} plain {:>5.2} 2K {:>5.2} 1K {:>5.2} over {}",
            self.pages, self.loaded, self.triangles, t / self.clusters.max(1) as f64, self.whole[0] as f64 / self.whole[1].max(1) as f64,
            self.bits as f64 / listed, 100.0 * self.behind as f64 / self.points.max(1) as f64, 100.0 * self.theirs as f64 / self.points.max(1) as f64,
            self.over, self.longer, self.wrong, self.most,
            self.near[0], each(self.near[1]), each(self.near[2]), each(self.near[3]), self.near[4]
        );
    }
    fn say_fields(&self) {
        let listed = (self.points + self.behind).max(1) as f64;
        let list = FIELDS.iter().zip(self.fields).map(|(n, b)| format!("{n} {:.1}", b as f64 / listed));
        println!("  bits a point: {}; bits a triangle {:.1}; points a triangle {:.3}", list.collect::<Vec<_>>().join(", "),
            self.triangle_bits as f64 / self.triangles.max(1) as f64, self.points as f64 / self.triangles.max(1) as f64);
    }
}

/// As `client::zone::patch` and `gpu::rows::number_clusters` leave a page for one group.
fn for_group(page: &mut [u32; PAGE_WORDS], group: u32) -> [usize; 2] {
    let mut has = [0; 2];
    for i in 0..(page[3] >> 16) as usize {
        let c = &mut page[16 + i * 16..][..16];
        if c[13] == group {
            has = [has[0] + 1, has[1] + (c[12] >> 8 & 255) as usize];
        } else {
            (c[14], c[12]) = (u32::MAX - 1, c[12] & !0xff00);
        }
        c[11] = c[11] & 1023 | (c[11] >> 16 & 4095) << 10 | (i as u32) << 22;
    }
    has
}

fn count(path: &str) -> Vec<Sum> {
    let bytes = std::fs::read(path).expect("reads the zone");
    let mut read = |at: u64, to: &mut [u8]| {
        to.copy_from_slice(&bytes[at as usize..][..to.len()]);
        Ok(())
    };
    let (_, mut zone) = Today::open(&mut read, bytes.len() as u64).map_err(|e| e.to_string()).expect("a zone");
    let entries: Vec<_> = zone.pages().iter().copied().collect();
    let mut by: Vec<Sum> = (0..16).map(|_| Sum::default()).collect();
    let mut packer = Packer::default();
    let mut out = Box::new([0u32; PAGE_WORDS]);
    for (i, e) in entries.iter().enumerate().filter(|(_, e)| e.kind == page_kind::GEOMETRY) {
        zone.page(i as u32, &mut read, &mut out).map_err(|e| e.to_string()).expect("a page");
        let raw: &[u8] = bytemuck::cast_slice(&out[..]);
        let head = *Page::header(raw).expect("a head");
        let plain_bytes = head.triangle_offset as usize + head.triangle_count as usize * 4;
        let mut near_wrong = 0;
        let near = entries.get(e.near_page as usize).map(|near| {
            let mut to = Box::new([0u32; PAGE_WORDS]);
            zone.page(e.near_page, &mut read, &mut to).map_err(|e| e.to_string()).expect("a page");
            let raw: &[u8] = bytemuck::cast_slice(&to[..]);
            let list = Page::parse_near(raw).expect("near points");
            assert_eq!(list.len(), near.point_count as usize);
            let plain = 64 + list.len() * 16;
            let mut packed = to.clone();
            match packer.near(&mut packed) {
                Ok(words) => {
                    near_wrong += usize::from(!same_near(&to[..], &packed[..]));
                    (plain, words * 4, false)
                }
                Err(e) => {
                    println!("{path}: near page of page {i}: {e}");
                    (plain, plain, true)
                }
            }
        });
        let s = &mut by[e.tier.min(15) as usize];
        s.pages += 1;
        s.wrong += near_wrong;
        s.whole[0] += pieces(plain_bytes, 2048);
        s.whole[1] += head.triangle_count as usize;
        for group in head.first_group..head.first_group + head.group_count as u32 {
            let mut plain = out.clone();
            let [clusters, triangles] = for_group(&mut plain, group);
            s.loaded += 1;
            s.clusters += clusters;
            s.triangles += triangles;
            s.bytes[0] += pieces(plain_bytes, 2048);
            let mut packed = plain.clone();
            let used = match packer.shape(&mut packed) {
                Ok(words) => words * 4,
                Err(e) => {
                    println!("{path}: page {i}, group {group}: {e}");
                    s.over += 1;
                    pieces(plain_bytes, 2048)
                }
            };
            if packed[0] >> 8 & 255 == 2 && !same(&plain[..], &packed[..]) {
                println!("{path}: page {i}, group {group}: a bit differs");
                s.wrong += 1;
            }
            s.longer += usize::from(used > plain_bytes);
            s.most = s.most.max(used);
            s.bytes[1] += pieces(used, 2048);
            s.bytes[2] += pieces(used, 1024);
            s.bytes[3] += used;
            // What the points take, from the tails.
            let at = 16 + 16 * head.cluster_count as usize;
            for c in 0..head.cluster_count as usize {
                let record = &packed[16 + c * 16..][..16];
                let (n, tris) = ((record[12] & 255) as usize, (record[12] >> 8 & 255) as usize);
                if packed[0] >> 8 & 255 != 2 || tris == 0 {
                    continue;
                }
                let t = &packed[at + c * TAIL_WORDS..][..TAIL_WORDS];
                let first = (plain[16 + c * 16 + 11] & 1023) as usize;
                let own = first..first + n;
                let mut ends: Vec<usize> = own.clone().map(|p| plain[head.point_offset as usize / 4 + p * 5 + 1] as usize >> 22).filter(|t| !own.contains(t)).collect();
                ends.sort_unstable();
                ends.dedup();
                let all = n + ends.len();
                s.points += n;
                s.behind += ends.len();
                let theirs = |p: &usize| (0..head.cluster_count as usize).any(|o| (first_of(&plain[..], o)..first_of(&plain[..], o) + (plain[16 + o * 16 + 12] & 255) as usize).contains(p));
                s.theirs += ends.iter().filter(|p| theirs(p)).count();
                s.bits += all * (t[7] & 255) as usize;
                s.triangle_bits += tris * 3 * (t[0] >> 28 & 7) as usize;
                let w = |k: u32| (t[0] >> (5 * k) & 31) as usize;
                let b = |k: u32| (t[1] >> (4 * k) & 15) as usize;
                let wide = [w(0), w(1), w(2), w(3), w(4), (t[0] >> 25 & 7) as usize, b(0) + b(1) + b(2) + b(3), b(4) + b(5), b(6) + b(7)];
                s.fields.iter_mut().zip(wide).for_each(|(f, w)| *f += w * all);
            }
            if let Some((plain, packed, over)) = near {
                s.near[0] += 1;
                s.near[1] += pieces(plain, 2048);
                s.near[2] += pieces(packed, 2048);
                s.near[3] += pieces(packed, 1024);
                s.near[4] += usize::from(over);
            }
        }
    }
    by
}
fn first_of(page: &[u32], cluster: usize) -> usize {
    (page[16 + cluster * 16 + 11] & 1023) as usize
}

fn main() {
    let mut steps: Vec<Sum> = (0..16).map(|_| Sum::default()).collect();
    let mut every = Sum::default();
    for path in std::env::args().skip(1) {
        let mut whole = Sum::default();
        for (all, s) in steps.iter_mut().zip(count(&path)) {
            whole.add(&s);
            all.add(&s);
        }
        whole.say(path.rsplit('/').next().unwrap_or(&path).trim_end_matches(".wshard"));
        whole.say_fields();
        every.add(&whole);
    }
    println!();
    steps.iter().enumerate().filter(|s| s.1.pages > 0).for_each(|(k, s)| s.say(&format!("step {k}")));
    every.say("all");
    every.say_fields();
    let bad = [every.wrong, every.over, every.near[4]];
    println!("{}: {} pages with a bit that differs, {} pages of shapes and {} near pages without room", if bad == [0; 3] { "GREEN" } else { "RED" }, bad[0], bad[1], bad[2]);
    std::process::exit(i32::from(bad != [0; 3]));
}
