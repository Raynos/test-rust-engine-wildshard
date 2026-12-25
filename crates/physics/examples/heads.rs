//! Where only somebody's head is stopped: `heads zone.wshard [metres between two places, 0.5]`. A place counts if a body
//! of 1.8 m stands there, is held up in one of eight directions by something more than 1.5 m over its feet, would get on if
//! it were 1.5 m tall, and has room to stand up straight again within 2 m. It tells the places in groups 2 m wide.

#[allow(dead_code)] // Nothing moves here.
mod zone;

use format::solid::{COPIES, SHAPES, SLOT, SolidView};
use glam::Vec3;
use physics::{Ask, Body, Near, TALL, Touch};
use zone::Zone;

const CELL: f32 = format::GROUND_CELL;
struct World<'a> {
    touch: Touch,
    near: Vec<Near>,
    zone: &'a Zone,
}
impl World<'_> {
    fn fetch(&mut self, at: Vec3) {
        let solid = self.zone.solid();
        let mut page = Box::new([0u32; SLOT]);
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < self.near.len() {
            let n = self.touch.plan(&self.near, at, Vec3::ZERO, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone } => self.touch.put_tables(zone, self.zone.tables()),
                    Ask::Page { zone, page: p } => {
                        let stored = &self.zone.pages[p as usize];
                        solid.unpack(p as usize, stored, &mut page).expect("a page");
                        self.touch.put_page(zone, p, Some(&page[..]));
                    }
                }
            }
        }
    }
    fn hits(&self, body: &Body, a: Vec3, b: Vec3) -> bool {
        self.touch.sweep(&self.near, body, a, b - a).is_some()
    }
}


const SHORT: f32 = 1.5;
/// Steps and kerbs don't count.
const LIFT: f32 = 0.35;

fn all_triangles(zone: &Zone) -> Vec<[Vec3; 3]> {
    let solid = zone.solid();
    let load = |p: usize| {
        let mut page = Box::new([0u32; SLOT]);
        solid.unpack(p, &zone.pages[p], &mut page).expect("a page");
        page
    };
    let shapes: Vec<_> = (0..solid.pages.len())
        .map(|k| (solid.pages[k].kind == SHAPES).then(|| load(k)))
        .collect();
    let corners = |v: &SolidView, t: [u16; 3]| t.map(|p| Vec3::from(v.at(v.points[p as usize])));
    let mut all = vec![];
    for (k, p) in solid.pages.iter().enumerate().filter(|p| p.1.kind != SHAPES) {
        let page = load(k);
        let v = SolidView::new(&page[..]);
        if p.kind != COPIES {
            all.extend(v.tris.iter().filter(|t| t[0] != t[1]).map(|t| corners(&v, *t)));
            continue;
        }
        for c in v.copies {
            let s = &solid.shapes[c.shape as usize];
            let w = SolidView::new(&shapes[s.page as usize].as_ref().expect("a page of shapes")[..]);
            let m = &c.m;
            let put = |p: Vec3| {
                Vec3::from([0, 1, 2].map(|r| m[4 * r] * p.x + m[4 * r + 1] * p.y + m[4 * r + 2] * p.z + m[4 * r + 3]))
            };
            let range = s.first_leaf as usize * 8..(s.first_leaf + s.leaves) as usize * 8;
            all.extend(w.tris[range].iter().filter(|t| t[0] != t[1]).map(|t| corners(&w, *t).map(put)));
        }
    }
    all
}

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args.next().expect("a .wshard");
    let step: f32 = args.next().map_or(0.5, |n| n.parse().expect("metres"));
    let zone = Zone::open(&path);
    let tris = all_triangles(&zone);
    // The floors under every place, from what lies over its square.
    let wide = (500.0 / step) as i32;
    let at = |i: i32| -250.0 + (i as f32 + 0.5) * step;
    let mut floors: Vec<Vec<f32>> = vec![vec![]; (wide * wide) as usize];
    for t in &tris {
        let n = (t[1] - t[0]).cross(t[2] - t[0]);
        if n.y.abs() < 0.7 * n.length() {
            continue;
        }
        let (min, max) = (t[0].min(t[1]).min(t[2]), t[0].max(t[1]).max(t[2]));
        let cells = |a: f32, b: f32| {
            (((a + 250.0) / step - 0.5).ceil().max(0.0) as i32)..=(((b + 250.0) / step - 0.5).floor().min(wide as f32 - 1.0) as i32)
        };
        for i in cells(min.x, max.x) {
            for k in cells(min.z, max.z) {
                let (x, z) = (at(i), at(k));
                let edge = |a: Vec3, b: Vec3| (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
                let e = [edge(t[0], t[1]), edge(t[1], t[2]), edge(t[2], t[0])];
                if e.iter().all(|e| *e >= 0.0) || e.iter().all(|e| *e <= 0.0) {
                    floors[(i * wide + k) as usize].push(t[0].y - (n.x * (x - t[0].x) + n.z * (z - t[0].z)) / n.y);
                }
            }
        }
    }
    let near = vec![Near { zone: 0, at: Vec3::ZERO }];
    let world = &mut World { touch: Touch::new(), near, zone: &zone };
    let body = |high: f32| Body::capsule(0.3, high - LIFT);
    let middle = |feet: Vec3, high: f32| feet + Vec3::Y * (LIFT + (high - LIFT) * 0.5);
    let (mut stood, mut held) = (0, 0);
    let mut groups: std::collections::BTreeMap<[i32; 3], (u32, f32, f32, Vec3, u8)> = Default::default();
    for i in 0..wide {
        for k in 0..wide {
            // To and fro, so that what is near is there already.
            let k = if i % 2 == 0 { k } else { wide - 1 - k };
            let mut ys = std::mem::take(&mut floors[(i * wide + k) as usize]);
            ys.sort_by(f32::total_cmp);
            ys.dedup_by(|a, b| (*a - *b).abs() < 0.3);
            for y in ys {
                let feet = Vec3::new(at(i), y, at(k));
                world.fetch(feet);
                let free = |w: &World, b: &Body, p: Vec3| w.touch.out_of(&w.near, b, p) == Vec3::ZERO;
                if !free(world, &body(TALL), middle(feet, TALL)) {
                    continue;
                }
                stood += 1;
                for d in 0..8 {
                    let (s, c) = (d as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
                    let way = Vec3::new(c, 0.0, s);
                    let Some(hit) = world.touch.sweep(&world.near, &body(TALL), middle(feet, TALL), way * step.max(0.6)) else {
                        continue;
                    };
                    let over = hit.point.y - y;
                    if over < SHORT || world.touch.sweep(&world.near, &body(SHORT), middle(feet, SHORT), way * 2.0).is_some() {
                        continue;
                    }
                    if ![1.0, 1.5, 2.0].iter().any(|f| free(world, &body(TALL), middle(feet, TALL) + way * *f)) {
                        continue;
                    }
                    held += 1;
                    let cell = (hit.point / 2.0).floor().to_array().map(|v| v as i32);
                    let g = groups.entry(cell).or_insert((0, 9.0, 0.0, hit.point, hit.kind));
                    (g.0, g.1, g.2) = (g.0 + 1, g.1.min(over), g.2.max(over));
                }
            }
        }
    }
    println!("{path}: {} triangles, stood at {stood} places, {held} times only the head was held, in {} groups", tris.len(), groups.len());
    let mut list: Vec<_> = groups.into_values().collect();
    list.sort_by_key(|g| std::cmp::Reverse(g.0));
    for (n, low, high, p, kind) in list {
        println!("  {n:4} times at {p:.1}, {low:.2} to {high:.2} m over the feet, {}", format::solid::KINDS[(kind & 0x7f) as usize]);
    }
}
