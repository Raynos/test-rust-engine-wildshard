//! `corners <zone file as players get it>...`: how many corners a triangle has in each step of detail and kind of cluster, as stored, as the card
//! would meet them with a memory of the last 32, and how many were left if points were joined that differ in one thing alone.
use std::collections::{BTreeMap, HashSet};

use format::zone::today::{PAGE_WORDS, Today};
use format::{Page, page_kind};

#[derive(Default)]
struct Sum {
    clusters: usize,
    triangles: usize,
    points: usize,
    /// Joined: same in all; in all but the normal; in all but where they slide to; but the picture's place; but colour and glow; but
    /// sun and sky; by place alone.
    joined: [usize; 7],
    /// Triangles in pieces of one or two that share no point with others, and the points of those.
    loose: [usize; 2],
    met: usize,
}

fn main() {
    for path in std::env::args().skip(1) {
        let bytes = std::fs::read(&path).expect("a file");
        let mut read = |at: u64, to: &mut [u8]| -> Result<(), String> {
            to.copy_from_slice(&bytes[at as usize..][..to.len()]);
            Ok(())
        };
        let (_, mut zone) = Today::open(&mut read, bytes.len() as u64).map_err(|e| e.to_string()).expect("a zone");
        let entries: Vec<_> = zone.pages().iter().copied().collect();
        let mut by: BTreeMap<(String, usize), Sum> = BTreeMap::new();
        let mut out = Box::new([0u32; PAGE_WORDS]);
        for (i, e) in entries.iter().enumerate().filter(|(_, e)| e.kind == page_kind::GEOMETRY) {
            zone.page(i as u32, &mut read, &mut out).map_err(|e| e.to_string()).expect("a page");
            let page = Page::parse(bytemuck::cast_slice(&out[..])).expect("a page of shapes");
            for c in page.clusters {
                let points = &page.points[usize::from(c.first_point)..][..usize::from(c.point_count)];
                let triangles = &page.triangles[usize::from(c.first_triangle)..][..usize::from(c.triangle_count)];
                let f = c.flags;
                let kind = if f & 128 != 0 { "loose leaves" } else if f & 1 != 0 { "both sides" } else if f & 2 != 0 { "flat" } else { "solid" };
                let distinct = |of: &dyn Fn(&format::Point) -> [u32; 5]| points.iter().map(of).collect::<HashSet<_>>().len();
                let joined = [
                    distinct(&|p| p.0),
                    distinct(&|p| [p.0[0], p.0[1], p.0[2], p.0[3] & 0xffff_0000, p.0[4]]),
                    distinct(&|p| p.look()),
                    distinct(&|p| [p.0[0], p.0[1], p.0[2], p.0[3], 0]),
                    distinct(&|p| [p.0[0], p.0[1], 0, p.0[3], p.0[4]]),
                    distinct(&|p| [p.0[0], p.0[1], p.0[2], p.0[3] & 0xffff, p.0[4]]),
                    distinct(&|p| [p.0[0], p.0[1] & 0x3f_ffff, 0, 0, 0]),
                ];
                // Which points hang together by triangles.
                let mut of: Vec<usize> = (0..points.len()).collect();
                fn root(of: &mut [usize], mut i: usize) -> usize {
                    while of[i] != i {
                        of[i] = of[of[i]];
                        i = of[i];
                    }
                    i
                }
                for t in triangles {
                    let [a, b, c] = [t[0], t[1], t[2]].map(|k| root(&mut of, k as usize));
                    of[b] = a;
                    let c = root(&mut of, c);
                    of[c] = a;
                }
                let mut parts: BTreeMap<usize, [usize; 2]> = BTreeMap::new();
                for t in triangles { parts.entry(root(&mut of, t[0] as usize)).or_default()[0] += 1; }
                for k in 0..points.len() { parts.entry(root(&mut of, k)).or_default()[1] += 1; }
                let loose = parts.values().filter(|p| p[0] <= 2).fold([0; 2], |a, p| [a[0] + p[0], a[1] + p[1]]);
                let (mut last, mut met) = (Vec::<u8>::new(), 0);
                for k in triangles.iter().flat_map(|t| [t[0], t[1], t[2]]) {
                    if !last.contains(&k) { met += 1; last.push(k); if last.len() > 32 { last.remove(0); } }
                }
                for step in [usize::from(e.tier).min(15), 99] {
                    for kind in [kind, "all"] {
                        let s = by.entry((kind.into(), step)).or_default();
                        s.clusters += 1;
                        s.triangles += triangles.len();
                        s.points += points.len();
                        s.met += met;
                        s.loose = [s.loose[0] + loose[0], s.loose[1] + loose[1]];
                        for (a, b) in s.joined.iter_mut().zip(joined) { *a += b; }
                    }
                }
            }
        }
        println!("== {path}\nkind, step (99 all): triangles, a cluster; corners a triangle: stored, met; joined: the same in all, but the normal, the slide, the uv, the colour, sun and normal, by place | of all triangles in ones and twos, corners of the rest");
        for ((kind, step), s) in &by {
            let t = s.triangles as f64;
            println!("{kind:<13} {step:>2}: {:>9} {:>5.1} | {:.2} {:.2} | {} | {:.0} % {:.2}", s.triangles, t / s.clusters as f64, s.points as f64 / t, s.met as f64 / t, s.joined.map(|n| format!("{:.2}", n as f64 / t)).join(" "), s.loose[0] as f64 / t * 100.0, (s.points - s.loose[1]) as f64 / (s.triangles - s.loose[0]).max(1) as f64);
        }
    }
}
