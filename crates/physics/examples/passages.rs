//! Which ways on foot a zone has, everywhere, and which of them another version of it has lost.
//! passages flood ZONE OUT x,z      half a metre at a time to eight sides, with the real walker, without jumps
//! passages ways ZONE A OUT x,z     ways there and back through every narrow or covered place of A, for `routes`
//! passages diff OLD NEW BOXES x,z   every column of both, top to bottom, without a walker; BOXES=file: flood only there
//! passages again ZONE WAYS x,z      each way there and back, 24 times from starts up to 0.25 m aside; JUMP=1: with jumps
//! passages leave ZONE POINTS x,z    from each point to 16 sides, walking and then running with a jump: how many get away
//! BREAK=x,y,z,size puts a box into NEW, to see that `diff` and `flood` find it. `tools/ways/ways.sh` runs all of it.
//! passages same OLD NEW x,z         ends with 0 if what is solid is the same in both, byte for byte, and else with 1
//! passages alike OLD NEW x,z        the same, but the triangles of a page may be in another order and begin at another
//!                                   corner, as the packer of small files leaves them
//! passages compare NEWZONE A B x,z what A has and B lacks: places, steps, and how far round it is now
use format::solid::{DOUBLE, LAND, SLOT, Solid, SolidPage, SolidView, write_tables, write_triangles};
use glam::Vec3;
use physics::{Ask, Body, EYES, Near, TALL, Touch, Walker, Wish};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::collections::{HashMap, HashSet, VecDeque};
#[allow(dead_code)]
mod zone;
const GRID: f32 = 0.5;
const EDGE: f32 = 279.0;
const NO: u32 = u32::MAX;
const DT: f32 = 1.0 / 60.0;
/// How many threads the slow parts use: WAYS_THREADS, or 6.
fn threads() -> usize {
    std::env::var("WAYS_THREADS").map_or(6, |n| n.parse().expect("a number"))
}
type Pages = Vec<Box<[u32; SLOT]>>;
/// A box as a small zone of its own, so that everything meets it like any other solid thing.
struct Extra {
    tables: Vec<u32>,
    page: Box<[u32; SLOT]>,
}
fn extra(half: f32) -> Extra {
    let p = |i: usize| Vec3::new([-half, half][i & 1], [-half, half][i >> 1 & 1], [-half, half][i >> 2]);
    let quads = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
    let list: Vec<[Vec3; 3]> = (quads.iter())
        .flat_map(|q: &[usize; 4]| [[p(q[0]), p(q[1]), p(q[2])], [p(q[0]), p(q[2]), p(q[3])]])
        .collect();
    let (mut points, mut tris) = (vec![], vec![]);
    let step = 1.0 / 128.0;
    for t in &list {
        tris.push([0, 1, 2].map(|i| (points.len() + i) as u16));
        points.extend(t.map(|p| ((p + 200.0) / step).to_array().map(|v| v.round() as u16)));
    }
    tris.resize(tris.len().next_multiple_of(8), [0; 3]);
    let kinds = vec![DOUBLE | 2; tris.len()];
    let bytes = write_triangles(LAND, [-200.0; 3], step, &points, &tris, &kinds);
    let page = SolidPage { min: [-half; 3], max: [half; 3], kind: LAND, ..Default::default() };
    let words = |b: &[u8]| -> Vec<u32> { b.as_chunks::<4>().0.iter().map(|b| u32::from_le_bytes(*b)).collect() };
    let tables = words(&write_tables(0.05, &[page], &[], &[]));
    let mut out = Box::new([0u32; SLOT]);
    bytemuck::cast_slice_mut::<u32, u8>(&mut out[..])[..bytes.len()].copy_from_slice(&bytes);
    Solid::parse(bytemuck::cast_slice(&tables), 0).unwrap().finish(0, bytes.len(), &mut out).unwrap();
    Extra { tables, page: out }
}
struct Eye<'a> {
    near: Vec<Near>,
    extra: Option<&'a Extra>,
    touch: Touch,
    pages: &'a Pages,
    tables: &'a [u8],
}
impl Eye<'_> {
    fn fetch(&mut self, at: Vec3, velocity: Vec3) {
        // Asking for pages goes through all of them, so only when one is really away.
        let wide = Vec3::new(2.5, 3.0, 2.5);
        if self.touch.has(&self.near, at, Vec3::Y * -4.5, wide) {
            return;
        }
        let mut asks = [Ask::Tables { zone: 0 }; 8];
        let mut quiet = 0;
        while quiet < self.near.len() {
            let n = self.touch.plan(&self.near, at, velocity, &mut asks);
            quiet = if n == 0 { quiet + 1 } else { 0 };
            for a in &asks[..n] {
                match *a {
                    Ask::Tables { zone: 0 } => self.touch.put_tables(0, self.tables),
                    Ask::Page { zone: 0, page } => {
                        self.touch.put_page(0, page, Some(&self.pages[page as usize][..]))
                    }
                    Ask::Tables { zone } => {
                        self.touch.put_tables(zone, bytemuck::cast_slice(&self.extra.unwrap().tables))
                    }
                    Ask::Page { zone, page } => {
                        self.touch.put_page(zone, page, Some(&self.extra.unwrap().page[..]))
                    }
                }
            }
        }
    }
    /// All floors of a column, from the top down: height, slope, room for a person, free to four sides.
    fn floors(&mut self, x: f32, z: f32, top: f32, low: f32, out: &mut Vec<[f32; 7]>) {
        out.clear();
        let mut y = top + 1.0;
        while y > low {
            let at = Vec3::new(x, y, z);
            self.fetch(at, Vec3::ZERO);
            let Some(h) = self.touch.sweep(&self.near, &Body::ball(0.05), at, Vec3::Y * -4.0) else {
                y -= 4.0;
                continue;
            };
            let feet = at - Vec3::Y * (4.0 * h.part + 0.05);
            if h.part > 0.0 {
                self.fetch(feet, Vec3::ZERO);
                let free = [Vec3::X, Vec3::Z, -Vec3::X, -Vec3::Z].map(|w| self.free(feet, w * 0.6) * 0.6);
                let room = if self.room(feet) { 1.0 } else { 0.0 };
                out.push([feet.y, h.normal.y, room, free[0], free[1], free[2], free[3]]);
            }
            y = feet.y - 0.3;
        }
    }
    fn free(&self, feet: Vec3, way: Vec3) -> f32 {
        let body = Body::capsule(0.3, 1.45);
        let from = feet + Vec3::Y * (0.35 + 0.725);
        self.touch.sweep(&self.near, &body, from, way).map_or(1.0, |h| h.part)
    }
    /// Whether a person can be here at all.
    fn room(&self, feet: Vec3) -> bool {
        let person = Body::capsule(0.29, TALL);
        self.touch.out_of(&self.near, &person, feet + Vec3::Y * (TALL * 0.5 + 0.03)).length() < 0.02
            && self.touch.sweep(&self.near, &Body::ball(0.05), feet + Vec3::Y * 0.9, Vec3::Y * -1.5).is_some()
    }
}
fn centre(c: [i32; 2]) -> Vec3 {
    Vec3::new(c[0] as f32 * GRID, 0.0, c[1] as f32 * GRID)
}
const SIDES: [[i32; 2]; 8] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
fn step(e: &mut Eye, from: Vec3, cell: [i32; 2], boxes: &Boxes) -> Option<Vec3> {
    let to = centre(cell);
    if to.x.abs() > EDGE || to.z.abs() > EDGE || !boxes.has(cell, 0) {
        return None;
    }
    // Open, even ground needs no walker.
    let over = Vec3::new(to.x, from.y + 1.2, to.z);
    if let Some(h) = e.touch.sweep(&e.near, &Body::ball(0.05), over, Vec3::Y * -1.6) {
        let y = over.y - 1.6 * h.part - 0.05;
        if h.part > 0.0 && h.normal.y > 0.88 && (y - from.y).abs() < 0.18 {
            let flat = Vec3::new(to.x, y.max(from.y), to.z);
            let start = Vec3::new(from.x, flat.y, from.z);
            if e.free(start, flat - start) >= 1.0 {
                return Some(Vec3::new(to.x, y, to.z));
            }
        }
    }
    let mut w = Walker::new(from + Vec3::Y * EYES, Vec3::ZERO);
    let (mut best, mut idle) = (f32::MAX, 0);
    for _ in 0..110 {
        let left = (to - w.feet()).with_y(0.0);
        let far = left.length();
        let inside = left.x.abs() < 0.26 && left.z.abs() < 0.26;
        if w.counts.rescued + w.counts.freed > 0 {
            return None;
        }
        if inside && w.stands_on().is_some() && (far < 0.1 || idle > 8) {
            return Some(w.feet());
        }
        if far < best - 0.004 {
            (best, idle) = (far, 0);
        } else {
            idle += 1;
        }
        if idle > 40 {
            return None;
        }
        e.fetch(w.feet(), w.velocity());
        let way = if far > 0.05 { left / far } else { Vec3::ZERO };
        w.go(&e.touch, &e.near, Wish { way, run: false, jump: false, ..Default::default() }, DT);
    }
    None
}
/// The columns that are looked at: a byte each, 1 within, 2 at the rim. None at all is the whole zone.
const HALF: i32 = (EDGE / GRID) as i32;
const WIDE: i32 = 2 * HALF + 1;
struct Boxes(Vec<u8>);
impl Boxes {
    fn load() -> Self {
        Self(std::env::var("BOXES").map(|p| std::fs::read(p).unwrap()).unwrap_or_default())
    }
    fn is_all(&self) -> bool {
        self.0.is_empty()
    }
    fn at(&self, c: [i32; 2]) -> u8 {
        let [i, k] = c.map(|v| v + HALF);
        if i < 0 || k < 0 || i >= WIDE || k >= WIDE {
            return 0;
        }
        if self.0.is_empty() { 1 } else { self.0[(i * WIDE + k) as usize] }
    }
    fn has(&self, c: [i32; 2], less: i32) -> bool {
        let v = self.at(c);
        v == 1 || v == 2 && less == 0
    }
}
/// Everything up to so many columns away.
fn wider(map: &[u8], by: i32) -> Vec<u8> {
    let mut out = map.to_vec();
    for along in [WIDE, 1] {
        let from = out.clone();
        for i in 0..WIDE {
            for k in 0..WIDE {
                let c = i * WIDE + k;
                let own = if along == 1 { k } else { i };
                let near = (-by..=by).any(|d| own + d >= 0 && own + d < WIDE && from[(c + d * along) as usize] != 0);
                out[c as usize] = u8::from(near);
            }
        }
    }
    out
}
#[derive(Default)]
struct Graph {
    at: Vec<Vec3>,
    cell: Vec<[i32; 2]>,
    to: Vec<[u32; 8]>,
    column: HashMap<[i32; 2], Vec<u32>>,
}
impl Graph {
    fn find(&self, cell: [i32; 2], y: f32, most: f32) -> Option<u32> {
        let c = self.column.get(&cell)?;
        let far = |&&n: &&u32| (self.at[n as usize].y - y).abs();
        c.iter().filter(|n| far(n) < most).min_by(|a, b| far(a).total_cmp(&far(b))).copied()
    }
    fn add(&mut self, cell: [i32; 2], at: Vec3, to: [u32; 8]) -> u32 {
        let n = self.at.len() as u32;
        self.at.push(at);
        self.cell.push(cell);
        self.to.push(to);
        self.column.entry(cell).or_default().push(n);
        n
    }
    fn save(&self, path: &str) {
        let mut v: Vec<u32> = Vec::with_capacity(self.at.len() * 13);
        for i in 0..self.at.len() {
            v.extend(self.at[i].to_array().map(f32::to_bits));
            v.extend(self.cell[i].map(|c| c as u32));
            v.extend(self.to[i]);
        }
        std::fs::write(path, bytemuck::cast_slice::<u32, u8>(&v)).unwrap();
    }
    fn load(path: &str) -> Self {
        let b = std::fs::read(path).unwrap();
        let v: Vec<u32> = b.as_chunks::<4>().0.iter().map(|w| u32::from_ne_bytes(*w)).collect();
        let mut g = Graph::default();
        for r in v.as_chunks::<13>().0 {
            let at = Vec3::new(f32::from_bits(r[0]), f32::from_bits(r[1]), f32::from_bits(r[2]));
            g.add([r[3] as i32, r[4] as i32], at, r[5..13].try_into().unwrap());
        }
        g
    }
    /// Everything one gets to on foot from the start, or from the rim of the boxes, where both files are the same.
    fn reach(&self, from: Vec3) -> Vec<bool> {
        let boxes = Boxes::load();
        let mut seen = vec![false; self.at.len()];
        let mut next: Vec<usize> = vec![];
        if boxes.is_all() {
            let far = |n: &usize| self.at[*n].with_y(0.0).distance(from.with_y(0.0));
            let high = |a: &usize, b: &usize| self.at[*a].y.total_cmp(&self.at[*b].y);
            let s = (0..self.at.len()).filter(|n| far(n) < 1.0).max_by(high);
            next.push(s.expect("nobody can stand at the start"));
        } else {
            next.extend((0..self.at.len()).filter(|n| !boxes.has(self.cell[*n], 2)));
        }
        for n in &next {
            seen[*n] = true;
        }
        while let Some(n) = next.pop() {
            for t in self.to[n] {
                if t != NO && !seen[t as usize] {
                    seen[t as usize] = true;
                    next.push(t as usize);
                }
            }
        }
        seen
    }
    /// Metres on foot from one place to all others up to `most`, and where one came from.
    fn round(&self, from: u32, most: f32, ok: &dyn Fn(u32) -> bool) -> HashMap<u32, (f32, u32)> {
        let mut got = HashMap::from([(from, (0.0, NO))]);
        let mut next = VecDeque::from([from]);
        while let Some(n) = next.pop_front() {
            let d = got[&n].0;
            for (s, &t) in self.to[n as usize].iter().enumerate() {
                let far = d + if s % 2 == 0 { GRID } else { GRID * 1.414 };
                if t != NO && far < most && ok(t) && got.get(&t).is_none_or(|g| far < g.0 - 0.01) {
                    got.insert(t, (far, n));
                    next.push_back(t);
                }
            }
        }
        got
    }
}
fn text(p: Vec3) -> String {
    format!("{:.2},{:.2},{:.2}", p.x, p.y, p.z)
}
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let start: Vec<f32> = args.last().unwrap().split(',').map(|n| n.parse().unwrap()).collect();
    let start = Vec3::new(start[0], 0.0, start[1]);
    let open = |path: &str| {
        let file = zone::Zone::open(path);
        let solid = file.solid();
        let pages: Pages = (0..solid.pages.len())
            .map(|p| {
                let mut page = Box::new([0u32; SLOT]);
                solid.unpack(p, &file.pages[p], &mut page).expect("a page");
                page
            })
            .collect();
        let (top, low) = (solid.pages.iter())
            .fold((f32::MIN, f32::MAX), |(t, l), p| (t.max(p.max[1]), l.min(p.min[1])));
        (file, pages, top, low)
    };
    let broken = std::env::var("BREAK").ok().map(|b| {
        let n: Vec<f32> = b.split(',').map(|n| n.parse().unwrap()).collect();
        (Vec3::new(n[0], n[1], n[2]), extra(n[3] * 0.5))
    });
    // BREAK belongs to the new file.
    let path = if ["diff", "same", "alike"].contains(&args[0].as_str()) { &args[2] } else { &args[1] };
    let (file, pages, top, low) = open(path);
    let new_eye = || {
        let mut near = vec![Near { zone: 0, at: Vec3::ZERO }];
        near.extend(broken.as_ref().map(|b| Near { zone: 1, at: b.0 }));
        let extra = broken.as_ref().map(|b| &b.1);
        let mut e = Eye { near, extra, touch: Touch::new(), pages: &pages, tables: file.tables() };
        e.fetch(Vec3::ZERO, Vec3::ZERO);
        e
    };
    match args[0].as_str() {
        "same" => {
            let (old_file, old_pages, ..) = open(&args[1]);
            let same = old_file.tables() == file.tables() && old_pages == pages;
            println!("what is solid is {} in both", if same { "the same byte for byte" } else { "not the same" });
            std::process::exit(i32::from(!same));
        }
        "alike" => {
            let (old_file, old_pages, ..) = open(&args[1]);
            // Every triangle by place, from its least corner on: the side it is solid from stays. One with two corners
            // in one place has no area, and the packer makes a point of it: those are only counted.
            let sorted = |page: &[u32]| {
                let v = SolidView::new(page);
                let tris = v.tris.iter().zip(v.kinds).map(|(t, &kind)| {
                    let mut t = t.map(|i| v.points[i as usize]);
                    let least = (0..3).min_by_key(|&i| t[i]).unwrap();
                    t.rotate_left(least);
                    (t, kind)
                });
                let (mut tris, flat): (Vec<_>, Vec<_>) =
                    tris.partition(|(t, _)| t[0] != t[1] && t[1] != t[2] && t[2] != t[0]);
                tris.sort_unstable();
                let copies: Vec<[u32; 13]> = v.copies.iter().map(|c| bytemuck::cast(*c)).collect();
                let grid = (v.head.origin.map(f32::to_bits), v.head.step.to_bits());
                (v.head.kind, grid, tris, flat.len(), copies)
            };
            let count = pages.len().max(old_pages.len());
            let (mut other, mut order, mut tris, mut flat) = (vec![], 0, 0, 0);
            for p in 0..count {
                let (Some(a), Some(b)) = (old_pages.get(p), pages.get(p)) else {
                    other.push(p);
                    continue;
                };
                order += usize::from(a != b);
                let (a, b) = (sorted(&a[..]), sorted(&b[..]));
                (tris, flat) = (tris + a.2.len(), flat + a.3);
                if a != b {
                    other.push(p);
                }
            }
            println!(
                "{count} pages, {order} in another order; of {tris} triangles, and {flat} without area, others on {} pages {:?}",
                other.len(),
                &other[..other.len().min(9)]
            );
            // The tables name the stored bytes, which differ; the shapes and needs mustn't.
            let (a, b) = (old_file.solid(), file.solid());
            let tables = a.shapes == b.shapes && a.needs == b.needs && a.head == b.head;
            println!(
                "shapes and needs are {}",
                if tables { "the same" } else { "NOT the same" }
            );
            std::process::exit(i32::from(!other.is_empty() || !tables));
        }
        "diff" => {
            let (old_file, old_pages, old_top, old_low) = open(&args[1]);
            let (top, low) = (top.max(old_top), low.min(old_low));
            let half = (EDGE / GRID) as i32;
            let wide = (2 * half + 1) as usize;
            // What differs in each column, and the most that heights and widths do where nothing counts.
            let next = AtomicUsize::new(0);
            type Row = (usize, Vec<u8>);
            type Part = (Vec<Row>, [f32; 3], u64, u32);
            let parts: Vec<Part> = std::thread::scope(|s| {
                let work: Vec<_> = (0..threads()).map(|_| s.spawn(|| {
                    let mut new = new_eye();
                    let near = vec![Near { zone: 0, at: Vec3::ZERO }];
                    let mut old = Eye { near, extra: None, touch: Touch::new(), pages: &old_pages, tables: old_file.tables() };
                    let (mut a, mut b) = (vec![], vec![]);
                    let (mut rows, mut most, mut floors) = (vec![], [0.0f32; 3], 0u64);
                    loop {
                        // Strips 4 m wide, along z.
                        let strip = next.fetch_add(1, Ordering::Relaxed) * 8;
                        if strip >= wide { break; }
                        let list: Vec<usize> = (strip..wide.min(strip + 8)).collect();
                        let mut own: Vec<Row> = list.iter().map(|i| (*i, vec![0u8; wide])).collect();
                        #[expect(clippy::needless_range_loop, reason = "the column's number counts too")]
                        for k in 0..wide {
                            for (r, i) in list.iter().enumerate() {
                                let c = centre([*i as i32 - half, k as i32 - half]);
                                old.floors(c.x, c.z, top, low, &mut a);
                                new.floors(c.x, c.z, top, low, &mut b);
                                floors += a.len() as u64;
                                let mut m = 0u8;
                                if a.len() != b.len() { m = 1; } else {
                                    let mut d = [0.0f32; 3];
                                    for (p, q) in a.iter().zip(&b) {
                                        d[0] = d[0].max((p[0] - q[0]).abs());
                                        d[1] = d[1].max((p[1] - q[1]).abs());
                                        if p[2] != q[2] { m |= 4; }
                                        for f in 3..7 { d[2] = d[2].max((p[f] - q[f]).abs()); }
                                    }
                                    if d[0] > 0.01 { m |= 2; }
                                    if d[0] > 0.05 { m |= 32; }
                                    if d[1] > 0.05 { m |= 8; }
                                    if d[2] > 0.01 { m |= 16; }
                                    if m & !2 == 0 { for f in 0..3 { most[f] = most[f].max(d[f]); } }
                                }
                                own[r].1[k] = m;
                            }
                        }
                        rows.extend(own);
                    }
                    let missed = new.touch.stats().missed + old.touch.stats().missed;
                    (rows, most, floors, missed)
                })).collect();
                work.into_iter().map(|w| w.join().unwrap()).collect()
            });
            let mut map = vec![0u8; wide * wide];
            let (mut most, mut floors, mut missed) = ([0.0f32; 3], 0, 0);
            for (rows, m, f, miss) in parts {
                for (i, row) in rows { map[i * wide..][..wide].copy_from_slice(&row); }
                for k in 0..3 { most[k] = most[k].max(m[k]); }
                floors += f;
                missed += miss;
            }
            let odd: Vec<usize> = (0..map.len()).filter(|c| map[*c] != 0).collect();
            let count: Vec<u8> = map.iter().map(|m| u8::from(m & !2 != 0)).collect();
            let of = |bit: u8| odd.iter().filter(|c| map[**c] & bit != 0).count();
            println!("{} columns, {floors} floors in the old one; pages missing at a look: {missed}", map.len());
            println!("differ: {} columns = {:.3} % (number of floors {}, height over 1 cm {}, over 5 cm {}, room {}, slope {}, free way {})",
                odd.len(), odd.len() as f32 * 100.0 / map.len() as f32, of(1), of(2), of(32), of(4), of(8), of(16));
            println!("the most in the columns left out: height {:.4} m, slope {:.4}, free way {:.4} m", most[0], most[1], most[2]);
            // Together what is within 2 m.
            let mut left: HashSet<usize> = odd.iter().copied().collect();
            let mut groups: Vec<([i32; 4], usize)> = vec![];
            for o in odd {
                if !left.remove(&o) { continue; }
                let (mut b, mut count, mut next) = ([i32::MAX, i32::MIN, i32::MAX, i32::MIN], 0, vec![o]);
                while let Some(c) = next.pop() {
                    count += 1;
                    let (i, k) = ((c / wide) as i32, (c % wide) as i32);
                    b = [b[0].min(i - half), b[1].max(i - half), b[2].min(k - half), b[3].max(k - half)];
                    for x in (i - 4).max(0)..=(i + 4).min(2 * half) {
                        for z in (k - 4).max(0)..=(k + 4).min(2 * half) {
                            let t = x as usize * wide + z as usize;
                            if left.remove(&t) { next.push(t); }
                        }
                    }
                }
                groups.push((b, count));
            }
            groups.sort_by_key(|g| std::cmp::Reverse(g.1));
            println!("{} places:", groups.len());
            for (b, n) in groups.iter().take(70) {
                let m = b.map(|v| v as f32 * GRID);
                println!("  x {:.1}..{:.1} z {:.1}..{:.1}: {n} columns", m[0], m[1], m[2], m[3]);
            }
            // 4 m more on each side; the outermost metre of that is the rim.
            let mut mask = wider(&count, 8);
            let not: Vec<u8> = mask.iter().map(|m| 1 - m).collect();
            let edge = wider(&not, 2);
            for (m, e) in mask.iter_mut().zip(&edge) {
                if *m == 1 && *e == 1 {
                    *m = 2;
                }
            }
            let area = mask.iter().filter(|m| **m != 0).count();
            println!("{} columns count; with 4 m round them {area} columns, {:.1} % of the ground",
                count.iter().filter(|c| **c != 0).count(), area as f32 * 100.0 / map.len() as f32);
            std::fs::write(&args[3], &mask).unwrap();
            std::fs::write(format!("{}.map", args[3]), &map).unwrap();
        }
        "flood" => {
            let boxes = Boxes::load();
            let mut eyes: Vec<Eye> = (0..threads()).map(|_| new_eye()).collect();
            let mut g = Graph::default();
            // Every floor each 4 m, and closer round the start.
            let mut next: Vec<u32> = Vec::new();
            let half = (EDGE / GRID) as i32;
            let mut seeds = vec![];
            for i in (-half..=half).step_by(if boxes.is_all() { 8 } else { 4 }) {
                for k in (-half..=half).step_by(if boxes.is_all() { 8 } else { 4 }) {
                    if boxes.has([i, k], 0) {
                        seeds.push([i, k]);
                    }
                }
            }
            let s = [(start.x / GRID).round() as i32, (start.z / GRID).round() as i32];
            if boxes.has(s, 2) {
            seeds.extend([s, [s[0] + 1, s[1]], [s[0], s[1] + 1]]);
            }
            let e = &mut eyes[0];
            for c in seeds {
                let mut y = top + 1.0;
                while y > low {
                    let at = centre(c).with_y(y);
                    e.fetch(at, Vec3::ZERO);
                    // Few metres at a time, so that the pages are there.
                    let Some(h) = e.touch.sweep(&e.near, &Body::ball(0.05), at, Vec3::Y * -4.0) else {
                        y -= 4.0;
                        continue;
                    };
                    let feet = at - Vec3::Y * (4.0 * h.part + 0.05);
                    e.fetch(feet, Vec3::ZERO);
                    if h.part > 0.0 && h.normal.y > 0.8 && e.room(feet) && g.find(c, feet.y, 0.6).is_none() {
                        next.push(g.add(c, feet, [NO; 8]));
                    }
                    y = feet.y - 0.3;
                }
            }
            println!("{} seeds", next.len());
            let (mut rounds, began) = (0, std::time::Instant::now());
            while !next.is_empty() {
                rounds += 1;
                if rounds % 40 == 1 { println!("round {rounds}: {} places, {} next, {:.0} s", g.at.len(), next.len(), began.elapsed().as_secs_f32()); }
                next.sort_by_key(|&n| (g.cell[n as usize][0] >> 5, g.cell[n as usize][1] >> 4, g.cell[n as usize][0]));
                let part = next.len().div_ceil(eyes.len()).max(1);
                let (shared, boxes) = (&g, &boxes);
                let found: Vec<Vec<(u32, usize, Vec3)>> = std::thread::scope(|s| {
                    let work: Vec<_> = next
                        .chunks(part)
                        .zip(&mut eyes)
                        .map(|(list, e)| {
                            s.spawn(move || {
                                let mut out = vec![];
                                for &n in list {
                                    let (at, c) = (shared.at[n as usize], shared.cell[n as usize]);
                                    e.fetch(at, Vec3::ZERO);
                                    for (s, d) in SIDES.iter().enumerate() {
                                        if let Some(to) = step(e, at, [c[0] + d[0], c[1] + d[1]], boxes) {
                                            out.push((n, s, to));
                                        }
                                    }
                                }
                                out
                            })
                        })
                        .collect();
                    work.into_iter().map(|w| w.join().unwrap()).collect()
                });
                next.clear();
                for (n, s, to) in found.into_iter().flatten() {
                    let c = g.cell[n as usize];
                    let c = [c[0] + SIDES[s][0], c[1] + SIDES[s][1]];
                    let t = g.find(c, to.y, 0.6).unwrap_or_else(|| {
                        let t = g.add(c, to, [NO; 8]);
                        next.push(t);
                        t
                    });
                    g.to[n as usize][s] = t;
                }
            }
            let steps: usize = g.to.iter().flatten().filter(|t| **t != NO).count();
            let from_start = g.reach(start).iter().filter(|s| **s).count();
            let missed: u32 = eyes.iter().map(|e| e.touch.stats().missed).sum();
            println!("{} places, {steps} steps, {from_start} places on foot from the start; pages missing at a look: {missed}", g.at.len());
            g.save(&args[2]);
        }
        // again ZONE WAYS x,z: each way there and back, 24 times from starts up to 0.25 m aside, without a jump
        "again" => {
            let mut e = new_eye();
            let jumps = std::env::var_os("JUMP").is_some();
            let mut seed = 7u32;
            let mut chance = || {
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                (seed >> 8) as f32 / (1 << 24) as f32 - 0.5
            };
            for line in std::fs::read_to_string(&args[2]).unwrap().lines() {
                let mut parts = line.split_whitespace();
                let name = parts.next().unwrap();
                let mut points: Vec<Vec3> = parts.map(|p| {
                    let n: Vec<f32> = p.split(',').map(|n| n.parse().unwrap()).collect();
                    Vec3::new(n[0], n[1], n[2])
                }).collect();
                let mut got = [0, 0];
                for g in &mut got {
                    for run in 0..24 {
                        let aside = if run == 0 { Vec3::ZERO } else { Vec3::new(chance(), 0.0, chance()) * 0.5 };
                        e.fetch(points[0], Vec3::ZERO);
                        let mut w = Walker::new(points[0] + aside + Vec3::Y * (EYES + 0.3), Vec3::ZERO);
                        let (mut to, mut best, mut since) = (1, f32::MAX, 0.0f32);
                        while to < points.len() && since < 12.0 && w.counts.rescued + w.counts.freed == 0 {
                            let mut left = points[to] - w.feet();
                            let high = left.y.abs();
                            left.y = 0.0;
                            let (far, last) = (left.length(), to + 1 == points.len());
                            let there = if last {
                                far < 0.3 && high < 0.3 && w.stands_on().is_some()
                            } else {
                                (far < 0.35 || since > 1.0 && far < 1.3) && high < 2.5
                            };
                            if there {
                                (to, best, since) = (to + 1, f32::MAX, 0.0);
                                continue;
                            }
                            if far < best - 0.4 {
                                (best, since) = (far, 0.0);
                            }
                            since += DT;
                            let ahead = if far > 0.01 { left / far } else { Vec3::X };
                            let side = Vec3::new(ahead.z, 0.0, -ahead.x);
                            let turn = ((since - 1.0) / 1.5).max(0.0);
                            let way = if since > 1.0 && turn.fract() < 0.53 {
                                let sign = if (turn as u32).is_multiple_of(2) { 1.0 } else { -1.0 };
                                (side * sign + ahead * 0.3).normalize()
                            } else {
                                ahead
                            };
                            e.fetch(w.feet(), w.velocity());
                            w.go(&e.touch, &e.near, Wish { way, run: false, jump: jumps && since > 0.6 && ((since * 60.0) as u32).is_multiple_of(50), ..Default::default() }, DT);
                        }
                        *g += u32::from(to == points.len());
                    }
                    points.reverse();
                }
                println!("{name} {} {}", got[0], got[1]);
            }
        }
        "leave" => {
            // leave ZONE POINTS x,z: from each point 16 ways out, walking and then running with a jump
            let mut e = new_eye();
            for line in std::fs::read_to_string(&args[2]).unwrap().lines() {
                let mut parts = line.split_whitespace();
                let name = parts.next().unwrap();
                let n: Vec<f32> = parts.next().unwrap().split(',').map(|n| n.parse().unwrap()).collect();
                let start = Vec3::new(n[0], n[1], n[2]);
                let (mut out, mut cured, mut end) = ([0, 0], [0, 0], start);
                for jumps in [false, true] {
                    for k in 0..16 {
                        let (s, c) = (k as f32 * std::f32::consts::TAU / 16.0).sin_cos();
                        let way = Vec3::new(s, 0.0, c);
                        e.fetch(start, Vec3::ZERO);
                        let mut w = Walker::new(start + Vec3::Y * (EYES + 0.05), Vec3::ZERO);
                        let mut t = 0.0f32;
                        while t < 8.0 {
                            t += DT;
                            e.fetch(w.feet(), w.velocity());
                            let jump = jumps && t > 0.5 && ((t * 60.0) as u32).is_multiple_of(50);
                            w.go(&e.touch, &e.near, Wish { way, run: jumps, jump, ..Default::default() }, DT);
                            if w.counts.rescued + w.counts.freed > 0 {
                                cured[usize::from(jumps)] += 1;
                                break;
                            }
                            let far = (w.feet() - start) * Vec3::new(1.0, 0.0, 1.0);
                            if far.length() > 3.0 && w.stands_on().is_some() {
                                out[usize::from(jumps)] += 1;
                                end = w.feet();
                                break;
                            }
                        }
                    }
                }
                println!("{name} walk {} jump {} put-back {} {} last-out-at {:.1},{:.1},{:.1}", out[0], out[1], cured[0], cured[1], end.x, end.y, end.z);
            }
        }
        "ways" => {
            let g = Graph::load(&args[2]);
            let seen = g.reach(start);
            let mut e = new_eye();
            let mut narrow = vec![false; g.at.len()];
            for n in 0..g.at.len() {
                if !seen[n] {
                    continue;
                }
                let at = g.at[n];
                e.fetch(at, Vec3::ZERO);
                let up = e.touch.sweep(&e.near, &Body::ball(0.05), at + Vec3::Y * 1.0, Vec3::Y * 4.0);
                narrow[n] = up.is_some()
                    || (0..4).any(|k| {
                        let a = k as f32 * std::f32::consts::FRAC_PI_4;
                        let way = Vec3::new(a.cos(), 0.0, a.sin()) * 1.9;
                        (e.free(at, way) + e.free(at, -way)) * 1.9 < 1.9
                    });
            }
            let mut group = vec![NO; g.at.len()];
            let (mut ways, mut groups) = (vec![], 0);
            for n in 0..g.at.len() {
                if !narrow[n] || group[n] != NO {
                    continue;
                }
                groups += 1;
                let (mut all, mut next) = (vec![], vec![n]);
                group[n] = groups;
                while let Some(n) = next.pop() {
                    all.push(n);
                    for t in g.to[n].iter().filter(|t| **t != NO).map(|t| *t as usize) {
                        if narrow[t] && group[t] == NO {
                            group[t] = groups;
                            next.push(t);
                        }
                    }
                }
                // Its ends: open places beside it that hang together.
                let mut open: Vec<u32> = (all.iter().flat_map(|n| g.to[*n]))
                    .filter(|t| *t != NO && !narrow[*t as usize])
                    .collect();
                open.sort();
                open.dedup();
                let mut left: HashSet<u32> = open.iter().copied().collect();
                let mut ends: Vec<Vec<u32>> = vec![];
                for o in open {
                    if !left.remove(&o) {
                        continue;
                    }
                    let (mut end, mut next) = (vec![], vec![o]);
                    while let Some(n) = next.pop() {
                        end.push(n);
                        for t in g.to[n as usize] {
                            if left.remove(&t) {
                                next.push(t);
                            }
                        }
                    }
                    ends.push(end);
                }
                let through = |t: u32| group[t as usize] == groups;
                for (i, a) in ends.iter().enumerate() {
                    let from = a[a.len() / 2];
                    let got = g.round(from, 150.0, &|t| through(t) || ends.iter().any(|e| e.contains(&t)));
                    for b in &ends[i + 1..] {
                        let to = b[b.len() / 2];
                        let Some(_) = got.get(&to) else { continue };
                        let mut path = vec![to];
                        while got[path.last().unwrap()].1 != NO {
                            path.push(got[path.last().unwrap()].1);
                        }
                        path.reverse();
                        if path.len() < 3 {
                            continue;
                        }
                        // On into the open for up to 2 m at both ends.
                        for _ in 0..2 {
                            path.reverse();
                            let far = g.round(*path.last().unwrap(), 2.2, &|t| !narrow[t as usize]);
                            let mid = g.at[path[path.len() / 2] as usize];
                            let out = far.keys().max_by(|a, b| {
                                let d = |n: u32| g.at[n as usize].distance(mid);
                                d(**a).total_cmp(&d(**b)).then(a.cmp(b))
                            });
                            path.push(*out.unwrap());
                        }
                        let points: Vec<String> = (path.iter().enumerate())
                            .filter(|(i, _)| i % 2 == 0 || i + 2 > path.len() || *i == 1)
                            .map(|(_, n)| text(g.at[*n as usize]))
                            .collect();
                        let m = g.at[path[path.len() / 2] as usize];
                        ways.push(format!("p{}_{:.0}_{:.0} {}", ways.len(), m.x, m.z, points.join(" ")));
                    }
                }
            }
            // Two places close together with a wall between them and no way round.
            let wrong = (0..g.at.len()).step_by(37).filter(|n| seen[*n]).find_map(|n| {
                let near: Vec<u32> = [[5, 0], [0, 5], [-5, 0], [0, -5]].iter()
                    .filter_map(|d| g.find([g.cell[n][0] + d[0], g.cell[n][1] + d[1]], g.at[n].y, 0.3))
                    .filter(|t| seen[*t as usize]).collect();
                if near.is_empty() { return None; }
                let got = g.round(n as u32, 40.0, &|_| true);
                near.into_iter().find(|t| !got.contains_key(t)).map(|t| (n, t))
            });
            if let Some((a, b)) = wrong {
                ways.push(format!("WRONG-ON-PURPOSE {} {}", text(g.at[a]), text(g.at[b as usize])));
            }
            println!("{groups} narrow or covered places, {} ways, wrong on purpose: {}", ways.len(), wrong.is_some());
            std::fs::write(&args[3], ways.join("\n") + "\n").unwrap();
        }
        "compare" => {
            let (a, b) = (Graph::load(&args[2]), Graph::load(&args[3]));
            let (sa, sb) = (a.reach(start), b.reach(start));
            let mut e = new_eye();
            let same: Vec<Option<u32>> = (0..a.at.len()).map(|n| b.find(a.cell[n], a.at[n].y, 0.8)).collect();
            let there = |n: u32| same[n as usize].filter(|m| sb[*m as usize]);
            // Which places hang together there and back.
            fn top(of: &mut [u32], mut n: u32) -> u32 {
                while of[n as usize] != n {
                    of[n as usize] = of[of[n as usize] as usize];
                    n = of[n as usize];
                }
                n
            }
            let whole = |g: &Graph| -> Vec<u32> {
                let mut of: Vec<u32> = (0..g.at.len() as u32).collect();
                for n in 0..g.at.len() as u32 {
                    for t in g.to[n as usize] {
                        if t != NO && g.to[t as usize].contains(&n) {
                            let (p, q) = (top(&mut of, n), top(&mut of, t));
                            of[p as usize] = q;
                        }
                    }
                }
                (0..g.at.len() as u32).map(|n| top(&mut of, n)).collect()
            };
            let (wa, wb) = (whole(&a), whole(&b));
            let boxes = Boxes::load();
            let mut split: HashMap<u32, HashMap<u32, (usize, u32)>> = HashMap::new();
            for n in 0..a.at.len() {
                if boxes.at(a.cell[n]) == 2 && let Some(m) = there(n as u32) {
                    split.entry(wa[n]).or_default().entry(wb[m as usize]).or_insert((0, n as u32)).0 += 1;
                }
            }
            let mut cut: Vec<_> = split.values().filter(|s| s.len() > 1).collect();
            cut.sort_by_key(|s| std::cmp::Reverse(s.values().map(|v| v.0).min()));
            println!("{} pieces with a rim hung together there and back; {} of them are in more pieces now", split.len(), cut.len());
            for c in cut.iter().take(40) {
                let mut l: Vec<_> = c.values().collect();
                l.sort_by_key(|v| std::cmp::Reverse(v.0));
                println!("  {}", l.iter().take(5).map(|v| format!("{} rim places at {}", v.0, text(a.at[v.1 as usize]))).collect::<Vec<_>>().join(" | "));
            }
            let mut odd = vec![false; a.at.len()];
            let (mut gone, mut gone_free, mut steps) = (0, 0, 0);
            let mut frees = HashSet::new();
            for n in 0..a.at.len() {
                if !sa[n] {
                    continue;
                }
                let Some(m) = there(n as u32) else {
                    odd[n] = true;
                    gone += 1;
                    e.fetch(a.at[n], Vec3::ZERO);
                    if e.room(a.at[n]) {
                        gone_free += 1;
                        frees.insert(n);
                    }
                    continue;
                };
                for s in 0..8 {
                    if a.to[n][s] != NO && there(a.to[n][s]).is_some() && b.to[m as usize][s] == NO {
                        odd[n] = true;
                        steps += 1;
                    }
                }
            }
            println!("on foot from the start: {} places, now {}", sa.iter().filter(|s| **s).count(), sb.iter().filter(|s| **s).count());
            println!("{gone} places gone, {gone_free} of them with room for a person; {steps} steps gone");
            let mut seen = vec![false; a.at.len()];
            let mut list = vec![];
            for n in 0..a.at.len() {
                if !odd[n] || seen[n] {
                    continue;
                }
                seen[n] = true;
                let (mut all, mut next) = (vec![], vec![n]);
                while let Some(n) = next.pop() {
                    all.push(n);
                    for i in -2..=2 {
                        for k in -2..=2 {
                            let c = [a.cell[n][0] + i, a.cell[n][1] + k];
                            for &t in a.column.get(&c).into_iter().flatten() {
                                let t = t as usize;
                                if odd[t] && !seen[t] && (a.at[t].y - a.at[n].y).abs() < 1.2 {
                                    seen[t] = true;
                                    next.push(t);
                                }
                            }
                        }
                    }
                }
                // Who stands round it and still can: how far is it from one to the other?
                let mut rim: Vec<u32> = vec![];
                for &n in &all {
                    for i in -2..=2 {
                        for k in -2..=2 {
                            let c = [a.cell[n][0] + i, a.cell[n][1] + k];
                            for &t in a.column.get(&c).into_iter().flatten() {
                                if sa[t as usize] && there(t).is_some() && (a.at[t as usize].y - a.at[n].y).abs() < 1.2 {
                                    rim.push(t);
                                }
                            }
                        }
                    }
                }
                rim.sort();
                rim.dedup();
                let every = rim.len().div_ceil(40).max(1);
                let some: Vec<u32> = rim.iter().copied().step_by(every).collect();
                let mut worst = (0.0f32, 0.0, 0.0, 0, 0);
                for &r in &some {
                    let (old, now) = (a.round(r, 25.0, &|_| true), b.round(there(r).unwrap(), 60.0, &|_| true));
                    for &t in &some {
                        if let Some(o) = old.get(&t) {
                            let d = now.get(&there(t).unwrap()).map_or(999.0, |g| g.0);
                            if d - o.0 > worst.0 {
                                worst = (d - o.0, o.0, d, r, t);
                            }
                        }
                    }
                }
                let lost = all.iter().filter(|n| there(**n as u32).is_none()).count();
                let free: Vec<&usize> = all.iter().filter(|n| frees.contains(n)).collect();
                let (mut lo, mut hi) = (Vec3::MAX, Vec3::MIN);
                for &n in &all {
                    (lo, hi) = (lo.min(a.at[n]), hi.max(a.at[n]));
                }
                let one = free.first().map(|n| text(a.at[**n])).unwrap_or_default();
                list.push((worst.0, format!(
                    "round {:6.1} m (was {:.1}, now {:.1}) from {} to {}; {} places gone, {} with room {one}; x {:.1}..{:.1} y {:.1}..{:.1} z {:.1}..{:.1}",
                    worst.0, worst.1, worst.2, text(a.at[worst.3 as usize]), text(a.at[worst.4 as usize]),
                    lost, free.len(), lo.x, hi.x, lo.y, hi.y, lo.z, hi.z
                ), free.len()));
            }
            list.sort_by(|a, b| b.0.total_cmp(&a.0).then(b.2.cmp(&a.2)));
            println!("{} spots; {} with more than 4 m further round, {} with none", list.len(),
                list.iter().filter(|l| l.0 > 4.0).count(), list.iter().filter(|l| l.0 > 900.0).count());
            for l in list.iter().take(list.iter().filter(|l| l.0 > 4.0).count().max(60)) {
                println!("{}", l.1);
            }
            println!("-- those with the most room left:");
            list.sort_by_key(|l| std::cmp::Reverse(l.2));
            for l in list.iter().take(20) {
                println!("{}", l.1);
            }
        }
        _ => panic!("diff, flood, ways or compare"),
    }
}
