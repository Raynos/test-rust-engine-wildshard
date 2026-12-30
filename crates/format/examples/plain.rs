//! `plain <zone file as players get it>...`: how many triangles have the same colour, normal or light at all three corners, where the points slide
//! to as well, and how many lie in clusters where that holds for every triangle.
use std::collections::BTreeMap;

use format::zone::today::{PAGE_WORDS, Today};
use format::{NONE, Page, Point, page_kind};

const BAKED: u32 = 0xffff;
const NAMES: [&str; 6] = ["colour", "colour, near", "normal", "sun and sky", "colour, near, normal", "all"];

fn main() {
    for path in std::env::args().skip(1) {
        let bytes = std::fs::read(&path).expect("a file");
        let mut read = |at: u64, to: &mut [u8]| -> Result<(), String> {
            to.copy_from_slice(&bytes[at as usize..][..to.len()]);
            Ok(())
        };
        let (_, mut zone) = Today::open(&mut read, bytes.len() as u64).map_err(|e| e.to_string()).expect("a zone");
        let entries: Vec<_> = zone.pages().iter().copied().collect();
        // Triangles, then for each of `NAMES` those that are so, and those in clusters that are so.
        let mut by: BTreeMap<(&str, &str, usize), [usize; 13]> = BTreeMap::new();
        let (mut out, mut near_out) = (Box::new([0u32; PAGE_WORDS]), Box::new([0u32; PAGE_WORDS]));
        for (i, e) in entries.iter().enumerate().filter(|(_, e)| e.kind == page_kind::GEOMETRY) {
            zone.page(i as u32, &mut read, &mut out).map_err(|e| e.to_string()).expect("a page");
            let page = Page::parse(bytemuck::cast_slice(&out[..])).expect("a page of shapes");
            let has_near = e.near_page != NONE;
            if has_near {
                zone.page(e.near_page, &mut read, &mut near_out).map_err(|e| e.to_string()).expect("a near page");
            }
            // A near page has a head of 16 words, and then four for each point.
            let head = size_of::<format::PageHeader>() / 4;
            let near = |k: usize| -> [u32; 4] { near_out[head + k * 4..][..4].try_into().expect("four words") };
            for c in page.clusters {
                let first = usize::from(c.first_point);
                let baked = u32::from(c.material) & 0xffff == BAKED;
                let end = |k: usize| -> &Point { &page.points[page.points[k].target() as usize] };
                let all = |t: &[u8; 4], of: &dyn Fn(usize) -> [u32; 4]| {
                    let [a, b, c] = [t[0], t[1], t[2]].map(|k| of(first + usize::from(k)));
                    a == b && b == c
                };
                let triangles = &page.triangles[usize::from(c.first_triangle)..][..usize::from(c.triangle_count)];
                let mut whole = [true; 6];
                let mut single = [0; 6];
                for t in triangles {
                    let colour = all(t, &|k| [page.points[k].0[2], end(k).0[2], 0, 0]);
                    // In the painted look the picture's place says how much of it is ground, and near points say nothing.
                    let rest = match baked {
                        true => all(t, &|k| [page.points[k].0[4] & 0xffff, end(k).0[4] & 0xffff, 0, 0]),
                        false => !has_near || all(t, &near),
                    };
                    let normal = all(t, &|k| [page.points[k].0[3] & 0xffff, end(k).0[3] & 0xffff, 0, 0]);
                    let light = all(t, &|k| [page.points[k].0[3] >> 16, end(k).0[3] >> 16, 0, 0]);
                    let is = [colour, colour && rest, normal, light, colour && rest && normal, colour && rest && normal && light];
                    for (k, is) in is.into_iter().enumerate() {
                        whole[k] &= is;
                        single[k] += usize::from(is);
                    }
                }
                let look = if baked { "painted" } else { "own" };
                for step in [usize::from(e.tier).min(15), 99] {
                    for look in [look, "every"] {
                        let kind = if c.flags & 1 != 0 { "both" } else if c.flags & 2 != 0 { "flat" } else { "solid" };
                        for kind in [kind, "all"] {
                            let s = by.entry((look, kind, step)).or_default();
                            s[0] += triangles.len();
                            for k in 0..6 {
                                s[1 + k] += single[k];
                                s[7 + k] += if whole[k] { triangles.len() } else { 0 };
                            }
                        }
                    }
                }
            }
        }
        println!("== {path}\nlook, kind, step (99 all): triangles; per cent of them the same at all corners, and in clusters that are: {}", NAMES.join(" | "));
        for ((look, kind, step), s) in &by {
            let share = |n: usize| format!("{:.0}", n as f64 / s[0] as f64 * 100.0);
            let all: Vec<_> = (0..6).map(|k| format!("{:>3} {:>3}", share(s[1 + k]), share(s[7 + k]))).collect();
            println!("{look:<8} {kind:<6} {step:>2}: {:>9} | {}", s[0], all.join(" | "));
        }
    }
}
