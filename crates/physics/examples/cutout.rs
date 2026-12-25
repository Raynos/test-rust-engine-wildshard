//! Cuts what is solid out of a zone: `cutout zone.wshard x y z half_x half_y half_z`. One triangle a line, nine whole
//! millimetres from the middle of the box.

use format::solid::{COPIES, DOUBLE, SLOT, SolidView};
use glam::Vec3;

#[allow(dead_code, reason = "it reads more than this needs")]
mod zone;
use zone::Zone;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let n: Vec<f32> = args[1..]
        .iter()
        .map(|a| a.parse().expect("a number"))
        .collect();
    let (mid, half) = (Vec3::from_slice(&n[..3]), Vec3::from_slice(&n[3..6]));
    let zone = Zone::open(&args[0]);
    let solid = zone.solid();
    let load = |p: usize| {
        let mut page = Box::new([0u32; SLOT]);
        solid.unpack(p, &zone.pages[p], &mut page).expect("a page");
        page
    };
    let near = |t: &[Vec3; 3]| {
        let min = t[0].min(t[1]).min(t[2]) - mid;
        let max = t[0].max(t[1]).max(t[2]) - mid;
        min.cmple(half).all() && max.cmpge(-half).all()
    };
    let tell = |t: [Vec3; 3], kind: u8| {
        if near(&t) && t[0] != t[1] {
            let all: Vec<String> = t
                .iter()
                .flat_map(|p| ((*p - mid) * 1000.0).to_array())
                .map(|v| format!("{v:.0}"))
                .collect();
            println!("{} {}", all.join(" "), kind & DOUBLE != 0);
        }
    };
    let corners = |v: &SolidView, t: [u16; 3]| t.map(|p| Vec3::from(v.at(v.points[p as usize])));
    for (k, p) in solid.pages.iter().enumerate() {
        if p.kind == format::solid::SHAPES {
            continue;
        }
        let (min, max) = (Vec3::from(p.min) - mid, Vec3::from(p.max) - mid);
        if !(min.cmple(half).all() && max.cmpge(-half).all()) {
            continue;
        }
        let page = load(k);
        let v = SolidView::new(&page[..]);
        if p.kind != COPIES {
            for (t, kind) in v.tris.iter().zip(v.kinds) {
                tell(corners(&v, *t), *kind);
            }
            continue;
        }
        for c in v.copies.iter().filter(|c| c.shape as usize != usize::MAX) {
            let s = &solid.shapes[c.shape as usize];
            let of = load(s.page as usize);
            let w = SolidView::new(&of[..]);
            let m = &c.m;
            let put = |p: Vec3| {
                Vec3::from([0, 1, 2].map(|r| {
                    m[4 * r] * p.x + m[4 * r + 1] * p.y + m[4 * r + 2] * p.z + m[4 * r + 3]
                }))
            };
            let (from, to) = (
                s.first_leaf as usize * 8,
                (s.first_leaf + s.leaves) as usize * 8,
            );
            for (t, kind) in w.tris[from..to].iter().zip(&w.kinds[from..to]) {
                tell(corners(&w, *t).map(put), *kind);
            }
        }
    }
}
