//! Draws the cut of 6,561 different zones in software, so that each pixel names the cluster that won it.
//! Leaves and glass (masked, blended) never hide anything here, and count as seen if they are in front.
use crate::{K, kind};
use format::{NEVER, NONE, PAGE_SIZE, Page, Shard, cluster_flags as cf, group_flags, page_kind};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering::Relaxed};
type V3 = [f32; 3];
type Rows = [[f32; 4]; 3];
pub struct G {
    pub s: [f32; 4],
    pub e: f32,
    pub model: u32,
    pub batch: bool,
    pub first: u32,
    pub n: u32,
    pub copies: Vec<Copy>,
}
pub struct Copy {
    pub model: u32,
    pub rows: Rows,
    pub big: f32,
    pub rank: f32,
    pub thin: f32,
    pub gone: f32,
}
pub struct F {
    pub sizes: Vec<[u16; 64]>,
    pub wire: Vec<f32>,
    pub group_of: Vec<[u32; 64]>,
    pub words: Vec<u32>,
    pub kinds: Vec<u8>,
    pub g: Vec<G>,
    pub land: Vec<u32>,
    pub models: Vec<Vec<u32>>,
    pub balls: Vec<[f32; 4]>,
    pub ground: f32,
    pub pages: u32,
}
fn half(h: u16) -> f32 {
    stream::real::half_to_f32(h)
}
fn carry(r: &Rows, p: V3) -> V3 {
    std::array::from_fn(|k| r[k][0] * p[0] + r[k][1] * p[1] + r[k][2] * p[2] + r[k][3])
}
pub fn read(path: &str) -> F {
    let raw = std::fs::read(path).expect("file");
    let mut words = vec![0u32; raw.len().div_ceil(4)];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
    let shard = Shard::parse(&bytemuck::cast_slice::<u32, u8>(&words)[..raw.len()]).expect("shard");
    let t = &shard.tables;
    let bytes = shard.decode_all_pages().expect("pages");
    let mut words = vec![0u32; bytes.len() / 4];
    bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&bytes);
    drop(bytes);
    let mut g: Vec<G> = t
        .groups
        .iter()
        .map(|q| G {
            s: q.sphere,
            e: q.error,
            model: u32::from(q.model),
            batch: q.flags & group_flags::BATCH != 0,
            first: q.first_page,
            n: u32::from(q.page_count),
            copies: vec![],
        })
        .collect();
    let kinds: Vec<u8> = t.pages.iter().map(|p| p.kind as u8).collect();
    let mut models = vec![vec![]; t.models.len()];
    for (i, q) in g.iter().enumerate() {
        if q.model > 0 {
            models[q.model as usize].push(i as u32);
        }
    }
    let land = g.iter().enumerate().filter(|(_, q)| q.model == 0).map(|(i, _)| i as u32).collect();
    let balls = t.models.iter().map(|m| m.sphere).collect();
    for (page, e) in
        bytemuck::cast_slice::<u32, u8>(&words).as_chunks::<PAGE_SIZE>().0.iter().zip(t.pages.iter())
    {
        if e.kind != page_kind::INSTANCES {
            continue;
        }
        let (runs, placed) = Page::parse_instances(page).expect("copies");
        for r in runs {
            for i in &placed[usize::from(r.first)..][..usize::from(r.count)] {
                let [x, y, z] = i.rot.map(|v| f32::from(v) / 32_767.0);
                let w = (1.0 - x * x - y * y - z * z).max(0.0).sqrt();
                let s = i.scale.map(half);
                let c = [
                    [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y + w * z), 2.0 * (x * z - w * y)],
                    [2.0 * (x * y - w * z), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z + w * x)],
                    [2.0 * (x * z + w * y), 2.0 * (y * z - w * x), 1.0 - 2.0 * (x * x + y * y)],
                ];
                let rows =
                    std::array::from_fn(|k| [c[0][k] * s[0], c[1][k] * s[1], c[2][k] * s[2], i.pos[k]]);
                g[e.first_group as usize].copies.push(Copy {
                    model: u32::from(r.model),
                    rows,
                    big: s.into_iter().fold(0.0, f32::max),
                    rank: f32::from(i.rank) / 65535.0,
                    thin: r.thin_from,
                    gone: r.gone_at,
                });
            }
        }
    }
    let mut wire = Vec::new();
    for s in t.segments.iter() {
        for _ in 0..s.page_count {
            wire.push(s.stored as f32 / s.page_count as f32);
        }
    }
    let (mut sizes, mut group_of) = (Vec::new(), Vec::new());
    for (page, e) in
        bytemuck::cast_slice::<u32, u8>(&words).as_chunks::<PAGE_SIZE>().0.iter().zip(t.pages.iter())
    {
        let (mut a, mut b) = ([0u16; 64], [e.first_group; 64]);
        if e.kind == page_kind::GEOMETRY {
            for (i, c) in Page::parse(page).expect("page").clusters.iter().enumerate() {
                a[i.min(63)] += 64 + 20 * u16::from(c.point_count) + 4 * u16::from(c.triangle_count);
                b[i.min(63)] = c.group;
            }
        } else if e.kind == page_kind::INSTANCES {
            let (r, p) = Page::parse_instances(page).expect("copies");
            a[0] = (64 + size_of_val(r) + size_of_val(p)) as u16;
        } else {
            a[0] = 0;
        }
        sizes.push(a);
        group_of.push(b);
    }
    F {
        sizes,
        wire,
        group_of,
        words,
        kinds,
        g,
        land,
        models,
        balls,
        ground: shard.root.header.ground,
        pages: t.pages.iter().count() as u32,
    }
}
pub struct Shot<'a> {
    eye: V3,
    r: V3,
    u: V3,
    f: V3,
    tan: [f32; 2],
    w: usize,
    h: usize,
    buf: &'a [AtomicU64],
    seen: &'a [AtomicU64],
    tris: AtomicUsize,
    only: &'a [(usize, usize)],
}
fn dot(a: V3, b: V3) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
impl Shot<'_> {
    fn ball(&self, c: V3, r: f32) -> bool {
        let p = sub(c, self.eye);
        let (x, y, z) = (dot(p, self.r), dot(p, self.u), dot(p, self.f));
        let (a, b) = ((1.0 + self.tan[0] * self.tan[0]).sqrt(), (1.0 + self.tan[1] * self.tan[1]).sqrt());
        z > -r && x.abs() - z * self.tan[0] < r * a && y.abs() - z * self.tan[1] < r * b
    }
    /// `pass` 0 draws what hides, 1 only marks what is in front.
    fn cluster(
        &self,
        page: &Page,
        c: &format::Cluster,
        rows: Option<&Rows>,
        id: u64,
        pass: u8,
        pts: &mut Vec<V3>,
    ) {
        let soft = c.flags & (cf::MASK | cf::BLEND | cf::ADD | cf::LOOSE) != 0;
        if soft != (pass == 1) {
            return;
        }
        let both = soft || c.flags & cf::DOUBLE_SIDED != 0;
        let grid = 2f32.powi(-i32::from(c.grid_log2));
        pts.clear();
        for p in &page.points[usize::from(c.first_point)..][..usize::from(c.point_count)] {
            let q = p.pos();
            let mut v: V3 = std::array::from_fn(|k| c.origin[k] + q[k] as f32 * grid);
            if let Some(r) = rows {
                v = carry(r, v);
            }
            let v = sub(v, self.eye);
            pts.push([dot(v, self.r) / self.tan[0], dot(v, self.u) / self.tan[1], dot(v, self.f)]);
        }
        let mut n = 0;
        for t in &page.triangles[usize::from(c.first_triangle)..][..usize::from(c.triangle_count)] {
            let v = [0, 1, 2].map(|k| pts[usize::from(t[k])]);
            const NEAR: f32 = 0.05;
            let inn = v.iter().filter(|p| p[2] > NEAR).count();
            if inn == 0 {
                continue;
            }
            if inn == 3 {
                n += usize::from(self.tri(v, both, id, pass));
                continue;
            }
            let mut out: Vec<V3> = Vec::with_capacity(4);
            for k in 0..3 {
                let (a, b) = (v[k], v[(k + 1) % 3]);
                if a[2] > NEAR {
                    out.push(a);
                }
                if (a[2] > NEAR) != (b[2] > NEAR) {
                    let s = (NEAR - a[2]) / (b[2] - a[2]);
                    out.push(std::array::from_fn(|i| a[i] + (b[i] - a[i]) * s));
                }
            }
            for k in 2..out.len() {
                n += usize::from(self.tri([out[0], out[k - 1], out[k]], both, id, pass));
            }
        }
        self.tris.fetch_add(n, Relaxed);
    }
    fn tri(&self, v: [V3; 3], both: bool, id: u64, pass: u8) -> bool {
        let (w, h) = (self.w as f32, self.h as f32);
        let mut p = v.map(|q| {
            let i = 1.0 / q[2];
            [(q[0] * i * 0.5 + 0.5) * w, (0.5 - q[1] * i * 0.5) * h, i]
        });
        let mut area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]);
        if area > 0.0 {
            if !both {
                return false;
            }
            p.swap(1, 2);
            area = -area;
        }
        if area == 0.0 {
            return false;
        }
        let lo = |k: usize| p[0][k].min(p[1][k]).min(p[2][k]);
        let hi = |k: usize| p[0][k].max(p[1][k]).max(p[2][k]);
        let (x0, x1) = ((lo(0) - 0.5).ceil().max(0.0), (hi(0) - 0.5).floor().min(w - 1.0));
        let (y0, y1) = ((lo(1) - 0.5).ceil().max(0.0), (hi(1) - 0.5).floor().min(h - 1.0));
        if x0 > x1 || y0 > y1 {
            return hi(0) >= 0.0 && lo(0) < w && hi(1) >= 0.0 && lo(1) < h;
        }
        let e = |a: [f32; 3], b: [f32; 3], x: f32, y: f32| {
            (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])
        };
        for y in y0 as usize..=y1 as usize {
            for x in x0 as usize..=x1 as usize {
                let (fx, fy) = (x as f32 + 0.5, y as f32 + 0.5);
                let (a, b, c) = (e(p[1], p[2], fx, fy), e(p[2], p[0], fx, fy), e(p[0], p[1], fx, fy));
                if a > 0.0 || b > 0.0 || c > 0.0 {
                    continue;
                }
                let i = (a * p[0][2] + b * p[1][2] + c * p[2][2]) / area;
                let at = &self.buf[y * self.w + x];
                let d = u64::from(i.max(0.0).to_bits() >> 2) << 35;
                if pass == 0 {
                    at.fetch_max(d | id, Relaxed);
                } else if d > at.load(Relaxed) >> 35 << 35
                    && (self.only.is_empty() || self.only.contains(&(x % 16, y % 16)))
                {
                    self.mark(self.seen, id);
                    return true;
                }
            }
        }
        true
    }
    /// 35 bits: page of the world, then cluster in the page (8 bits). One word a page: 63 clusters and more in the last bit.
    fn mark(&self, set: &[AtomicU64], id: u64) {
        let w = &set[(id >> 8) as usize];
        let b = 1u64 << (id & 255).min(63);
        if w.load(Relaxed) & b == 0 {
            w.fetch_or(b, Relaxed);
        }
    }
}

pub const W: usize = 3456;
pub const H: usize = 2234;
/// 6,561 zones, no two the same, made of the files.
pub struct World {
    pub files: Vec<F>,
    pub base: Vec<u64>,
    pub cells: Vec<(i32, i32, usize)>,
    pub buf: Vec<AtomicU64>,
    pub soft: Vec<AtomicU64>,
    pub total: usize,
    /// Everything more wrong than so many metres is drawn too, however far. 0: nothing.
    pub mid: f32,
    /// Only pixels whose x and y modulo 16 are in this list win anything among leaves and glass. Empty: all pixels.
    pub only: Vec<(usize, usize)>,
    /// Every cluster that was drawn, with its ball, if `keep` is set.
    pub keep: bool,
    pub list: std::sync::Mutex<Vec<(u64, V3, f32)>>,
}
#[derive(Clone, Copy)]
pub struct Cam {
    pub at: V3,
    pub yaw: f32,
    pub pitch: f32,
}
impl World {
    pub fn new(paths: &[String]) -> Self {
        let files: Vec<F> = paths.iter().map(|p| read(p)).collect();
        let (mut base, mut cells) = (vec![0u64], vec![]);
        for z in -40..=40 {
            for x in -40..=40 {
                let k = kind(x, z, files.len());
                base.push(base[base.len() - 1] + u64::from(files[k].pages));
                cells.push((x, z, k));
            }
        }
        let total = base[base.len() - 1] as usize;
        let new = |n: usize| (0..n).map(|_| AtomicU64::new(0)).collect::<Vec<_>>();
        Self {
            buf: new(W * H),
            soft: new(total),
            total,
            files,
            base,
            cells,
            mid: 0.0,
            only: vec![],
            keep: false,
            list: Default::default(),
        }
    }
    /// Draws the cut at `q`; the picture of clusters is in `buf`, and `soft` has the leaves and glass in front of it.
    pub fn draw(&self, cam: Cam, q: f32) {
        for v in self.buf.iter().chain(&self.soft) {
            v.store(0, Relaxed);
        }
        self.list.lock().unwrap().clear();
        let (yaw, pitch, eye) = (cam.yaw, cam.pitch, cam.at);
        let f = [-yaw.sin() * pitch.cos(), pitch.sin(), -yaw.cos() * pitch.cos()];
        let r = [yaw.cos(), 0.0, -yaw.sin()];
        let u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        let tan = [0.577_350_26 * W as f32 / H as f32, 0.577_350_26];
        let (cx, cz) = ((eye[0] / 562.5).round() as i32, (eye[2] / 562.5).round() as i32);
        let mut order: Vec<usize> = (0..self.cells.len()).collect();
        order.sort_by_key(|&i| {
            let c = self.cells[i];
            (c.0 - cx).pow(2) + (c.1 - cz).pow(2)
        });
        for pass in 0..2u8 {
            let next = AtomicUsize::new(0);
            std::thread::scope(|s| {
                for _ in 0..4 {
                    s.spawn(|| {
                        let mut pts = Vec::new();
                        let balls = std::cell::RefCell::new(Vec::new());
                        loop {
                            let n = next.fetch_add(1, Relaxed);
                            if n >= order.len() {
                                if self.keep {
                                    self.list.lock().unwrap().append(&mut balls.borrow_mut());
                                }
                                break;
                            }
                            let i = order[n];
                            let (x, z, k) = self.cells[i];
                            let file = &self.files[k];
                            let local = [eye[0] - x as f32 * 562.5, eye[1], eye[2] - z as f32 * 562.5];
                            let shot = Shot {
                                eye: local,
                                r,
                                u,
                                f,
                                tan,
                                w: W,
                                h: H,
                                buf: &self.buf,
                                seen: &self.soft,
                                tris: AtomicUsize::new(0),
                                only: &self.only,
                            };
                            if !shot.ball([0.0, 60.0, 0.0], 620.0) {
                                continue;
                            }
                            let on = |g: &G, at: V3, r: f32, big: f32| {
                                g.e == NEVER || (self.mid > 0.0 && g.e * big > self.mid) || {
                                    let d = sub(at, local);
                                    let d = (dot(d, d).sqrt() - r).max(0.0);
                                    g.e * big * K * q > d
                                }
                            };
                            let drawn = |g: u32| {
                                let g = &file.g[g as usize];
                                on(g, [g.s[0], g.s[1], g.s[2]], g.s[3], 1.0)
                            };
                            let paint = |gi: u32,
                                         rows: Option<&Rows>,
                                         big: f32,
                                         pts: &mut Vec<V3>,
                                         is: &dyn Fn(u32) -> bool| {
                                let g = &file.g[gi as usize];
                                for pg in g.first..g.first + g.n {
                                    if file.kinds[pg as usize] != page_kind::GEOMETRY as u8 {
                                        continue;
                                    }
                                    let words = &file.words[pg as usize * 4096..][..4096];
                                    let page = Page::parse(bytemuck::cast_slice(words)).expect("page");
                                    for (ci, c) in page.clusters.iter().enumerate() {
                                        if c.group != gi || (c.source != NONE && is(c.source)) {
                                            continue;
                                        }
                                        let (at, r) = match rows {
                                            Some(m) => (carry(m, c.center), c.radius * big),
                                            None => (c.center, c.radius),
                                        };
                                        if !shot.ball(at, r) {
                                            continue;
                                        }
                                        if self.keep && pass == 0 {
                                            balls.borrow_mut().push((
                                                (self.base[i] + u64::from(pg)) << 8 | ci as u64,
                                                [at[0] + x as f32 * 562.5, at[1], at[2] + z as f32 * 562.5],
                                                r,
                                            ));
                                        }
                                        shot.cluster(
                                            &page,
                                            c,
                                            rows,
                                            (self.base[i] + u64::from(pg)) << 8 | ci as u64,
                                            pass,
                                            pts,
                                        );
                                    }
                                }
                            };
                            for &gi in &file.land {
                                if !drawn(gi) {
                                    continue;
                                }
                                let g = &file.g[gi as usize];
                                if !g.batch {
                                    paint(gi, None, 1.0, &mut pts, &drawn);
                                    continue;
                                }
                                for c in &g.copies {
                                    let ball = file.balls[c.model as usize];
                                    let at = carry(&c.rows, [ball[0], ball[1], ball[2]]);
                                    if !shot.ball(at, ball[3] * c.big) {
                                        continue;
                                    }
                                    if c.gone > 0.0 {
                                        let d = sub([c.rows[0][3], c.rows[1][3], c.rows[2][3]], local);
                                        let d = dot(d, d).sqrt();
                                        if d >= c.gone
                                            || (d > c.thin && c.rank > 1.0 - (d - c.thin) / (c.gone - c.thin))
                                        {
                                            continue;
                                        }
                                    }
                                    let is = |g: u32| {
                                        let g = &file.g[g as usize];
                                        on(g, carry(&c.rows, [g.s[0], g.s[1], g.s[2]]), g.s[3] * c.big, c.big)
                                    };
                                    for &m in &file.models[c.model as usize] {
                                        if is(m) {
                                            paint(m, Some(&c.rows), c.big, &mut pts, &is);
                                        }
                                    }
                                }
                            }
                        }
                    });
                }
            });
        }
    }
    /// The cell and the page in its file of a cluster's number.
    pub fn place(&self, id: u64) -> (usize, usize) {
        let page = id >> 8;
        let cell = self.base.partition_point(|&b| b <= page) - 1;
        (cell, (page - self.base[cell]) as usize)
    }
    /// The group behind a cluster's number, and its cell.
    pub fn group(&self, id: u64) -> (usize, u32) {
        let page = id >> 8;
        let cell = self.base.partition_point(|&b| b <= page) - 1;
        (
            cell,
            self.files[self.cells[cell].2].group_of[(page - self.base[cell]) as usize]
                [((id & 255) as usize).min(63)],
        )
    }
    /// Pixels by group after `draw`; leaves in front count for none, but are listed.
    pub fn groups(&self) -> std::collections::HashMap<(usize, u32), u32> {
        let mut by = std::collections::HashMap::<u64, u32>::new();
        for v in &self.buf {
            let v = v.load(Relaxed);
            if v != 0 {
                *by.entry(v & ((1 << 35) - 1)).or_default() += 1;
            }
        }
        for (p, v) in self.soft.iter().enumerate() {
            let mut x = v.load(Relaxed);
            while x != 0 {
                let k = x.trailing_zeros();
                x &= x - 1;
                by.entry((p as u64) << 8 | u64::from(k)).or_default();
            }
        }
        let mut out = std::collections::HashMap::new();
        for (id, n) in by {
            *out.entry(self.group(id)).or_default() += n;
        }
        out
    }
    /// Bytes on the card and on the line of a group.
    pub fn size(&self, (cell, g): (usize, u32)) -> (f64, f64) {
        let f = &self.files[self.cells[cell].2];
        let q = &f.g[g as usize];
        let (mut a, mut b) = (0.0, 0.0);
        for p in q.first..q.first + q.n {
            let p = p as usize;
            let mut mine = 0.0;
            let mut all = 0.0;
            for k in 0..64 {
                let s = f64::from(f.sizes[p][k]);
                all += s;
                if f.group_of[p][k] == g {
                    mine += s;
                }
            }
            a += mine;
            b += f64::from(f.wire[p]) * mine / all.max(1.0);
        }
        (a, b)
    }
}
