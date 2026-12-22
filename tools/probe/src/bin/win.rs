//! `win files..`: from the ladder (27 px) to full detail (1.7 px), step by step, fetching only what is finer than a
//! cluster that was seen. "Seen" is asked in six ways. Counted in groups and in whole pages of today's files.
use format::{NONE, PAGE_SIZE, Page, page_kind};
use probe::draw::*;
use probe::{View, Walker, Z, read};
use std::collections::{BTreeMap, HashSet};
use std::sync::atomic::Ordering::Relaxed;

type Set = HashSet<(usize, u32)>;
const TW: usize = W / 16;
const TH: usize = H / 16 + 1;

enum Way {
    Pixels(Vec<(usize, usize)>),
    Grid,
    Page,
}

struct Test<'a> {
    z: &'a [Z],
    w: World,
    source: Vec<Vec<[u32; 64]>>,
    whole_page: bool,
}

impl Test<'_> {
    fn wanted(&self, walk: &mut Walker, c: &Cam, q: f32, all_round: bool) -> Set {
        let v = View::new(c.yaw, c.pitch, 1.547, 0.0);
        let mut s = Set::new();
        walk.wanted(self.z, c.at.map(f64::from), 40, q, |cell, k, g, _, p| {
            if all_round || v.sees(p, &self.z[k].g[g as usize].bx) {
                s.insert((cell as usize, g));
            }
        });
        s
    }
    /// Adds the group that is finer than this cluster.
    fn finer(&self, id: u64, to: &mut Vec<(usize, u32)>, own: &mut Set) {
        let page = id >> 8;
        let cell = self.w.base.partition_point(|&b| b <= page) - 1;
        let file = self.w.cells[cell].2;
        let g = self.source[file][(page - self.w.base[cell]) as usize][((id & 255) as usize).min(63)];
        if g != NONE {
            to.push((cell, g));
        }
        if self.whole_page {
            for &g in &self.source[file][(page - self.w.base[cell]) as usize] {
                if g != NONE {
                    to.push((cell, g));
                }
            }
        }
        // The drawing measures to a ball, the walk to a box: what is drawn a little early must be there too.
        own.insert(self.w.group(id));
    }
    fn seen(&mut self, c: &Cam, q: f32, way: &Way) -> (Vec<(usize, u32)>, Set) {
        self.w.only = match way {
            Way::Pixels(p) => p.clone(),
            _ => vec![],
        };
        self.whole_page = matches!(way, Way::Page);
        let every = vec![];
        self.w.keep = matches!(way, Way::Grid);
        self.w.draw(*c, q);
        let (mut out, mut own) = (vec![], Set::new());
        match way {
            // The furthest depth in squares of 16 pixels, asked with each cluster's ball, as cover.rs does.
            Way::Grid => {
                let mut t = vec![f32::MAX; TW * TH];
                for (i, v) in self.w.buf.iter().enumerate() {
                    let d = f32::from_bits((v.load(Relaxed) >> 35 << 2) as u32);
                    let k = i / W / 16 * TW + i % W / 16;
                    t[k] = t[k].min(d);
                }
                for &(id, at, r) in self.w.list.lock().unwrap().iter() {
                    if open(c, at, r, &t) {
                        self.finer(id, &mut out, &mut own);
                    }
                }
            }
            _ => {
                let dots = match way {
                    Way::Pixels(d) => d,
                    _ => &every,
                };
                let mut last = 0;
                for (i, p) in self.w.buf.iter().enumerate() {
                    if !dots.is_empty() && !dots.contains(&(i % W % 16, i / W % 16)) {
                        continue;
                    }
                    let id = p.load(Relaxed) & ((1 << 35) - 1);
                    if id != 0 && id != last {
                        self.finer(id, &mut out, &mut own);
                        last = id;
                    }
                }
                for (p, m) in self.w.soft.iter().enumerate() {
                    let mut m = m.load(Relaxed);
                    while m != 0 {
                        let k = m.trailing_zeros();
                        m &= m - 1;
                        self.finer((p as u64) << 8 | u64::from(k), &mut out, &mut own);
                    }
                }
            }
        }
        self.w.only.clear();
        self.w.keep = false;
        (out, own)
    }
    fn mb(&self, s: &Set) -> f64 {
        s.iter().map(|&g| self.w.size(g).0 / 1e6).sum()
    }
    /// Whole pages of today's files that hold them, without the near pages.
    fn pages(&self, s: &Set) -> f64 {
        let mut p = HashSet::new();
        for &(c, g) in s {
            let q = &self.w.files[self.w.cells[c].2].g[g as usize];
            for k in q.first..q.first + q.n {
                p.insert((c, k));
            }
        }
        p.len() as f64 * 0.016384
    }
}

/// Whether a ball may be in front of what is drawn.
fn open(c: &Cam, at: [f32; 3], rad: f32, t: &[f32]) -> bool {
    let (sy, cy, sp, cp) = (c.yaw.sin(), c.yaw.cos(), c.pitch.sin(), c.pitch.cos());
    let f = [-sy * cp, sp, -cy * cp];
    let r = [cy, 0.0, -sy];
    let u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    let tan = [0.577_350_26 * W as f32 / H as f32, 0.577_350_26];
    let v = [at[0] - c.at[0], at[1] - c.at[1], at[2] - c.at[2]];
    let dot = |a: [f32; 3]| a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
    let near = dot(f) - rad;
    if near < 0.1 {
        return true;
    }
    let size = [W as f32, H as f32];
    let mid = [dot(r) / tan[0] / dot(f) * 0.5 + 0.5, 0.5 - dot(u) / tan[1] / dot(f) * 0.5];
    let lo = [0, 1].map(|i| (mid[i] - rad / near / tan[i] * 0.5) * size[i]);
    let hi = [0, 1].map(|i| (mid[i] + rad / near / tan[i] * 0.5) * size[i]);
    if hi[0] < 0.0 || hi[1] < 0.0 || lo[0] >= size[0] || lo[1] >= size[1] {
        return false;
    }
    let from = [0, 1].map(|i| lo[i].max(0.0) as usize / 16);
    let to = [0, 1].map(|i| hi[i].min(size[i] - 1.0) as usize / 16);
    (from[1]..=to[1]).any(|y| (from[0]..=to[0]).any(|x| 1.0 / near >= t[y * TW + x]))
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).filter(|x| x.ends_with(".wshard")).collect();
    let z: Vec<Z> = a.iter().map(|p| read(p)).collect();
    let w = World::new(&a);
    let mut walk = Walker::new(&z);
    let mut source = vec![];
    for f in &w.files {
        let mut pages = vec![];
        for (b, k) in f.words.chunks_exact(PAGE_SIZE / 4).zip(&f.kinds) {
            let mut s = [NONE; 64];
            if *k == page_kind::GEOMETRY as u8 {
                for (i, c) in Page::parse(bytemuck::cast_slice(b)).unwrap().clusters.iter().enumerate() {
                    s[i.min(63)] = c.source;
                }
            }
            pages.push(s);
        }
        source.push(pages);
    }
    let parents: Vec<Vec<Vec<u32>>> = z
        .iter()
        .map(|z| {
            let mut p = vec![vec![]; z.g.len()];
            for (i, g) in z.g.iter().enumerate() {
                for &k in &g.kids {
                    p[k as usize].push(i as u32);
                }
            }
            p
        })
        .collect();
    let mut t = Test { z: &z, w, source, whole_page: false };
    let mut s = 4711u32;
    let mut r = || {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        (s >> 8) as f32 / 16_777_216.0
    };
    let eight = vec![(7, 9), (15, 1), (3, 5), (11, 13), (1, 14), (9, 6), (5, 2), (13, 10)];
    let four = vec![0.0625f32, 0.125, 0.25, 0.5, 1.0];
    let ways = [
        ("a page won any pixel", Way::Page, four.clone()),
        ("all pixels", Way::Pixels(vec![]), four.clone()),
        ("1 pixel in 256, 1 frame", Way::Pixels(vec![(7, 9)]), four.clone()),
        ("1 pixel in 256, 8 frames", Way::Pixels(eight.clone()), four.clone()),
        ("depth grid, each cluster", Way::Grid, four),
        ("8 frames, two steps at once", Way::Pixels(eight), vec![0.0625, 0.25, 1.0]),
    ];
    let mut mean = BTreeMap::<(u32, usize), Vec<[f64; 7]>>::new();
    for n in 0..12 {
        let h = [2.0f32, 30.0, 100.0, 400.0][n % 4];
        let (x, zz) = ((r() - 0.5) * 9000.0, (r() - 0.5) * 9000.0);
        let cell =
            ((zz / 562.5).round() as i32 + 40) as usize * 81 + ((x / 562.5).round() as i32 + 40) as usize;
        let ground = t.w.files[t.w.cells[cell].2].ground;
        let c = Cam {
            at: [x, ground + h, zz],
            yaw: r() * 6.283,
            pitch: if h < 10.0 {
                0.0
            } else if h < 200.0 {
                -0.15
            } else {
                -0.4
            },
        };
        let ladder = t.wanted(&mut walk, &c, 0.0625, true);
        t.w.draw(c, 1.0);
        let see = t.w.groups();
        let all: f64 = see.values().map(|&p| f64::from(p)).sum();
        println!("{h:4.0} m: ladder {:.0} MB in groups, {:.0} in pages", t.mb(&ladder), t.pages(&ladder));
        for (m, (name, way, steps)) in ways.iter().enumerate() {
            let mut have = ladder.clone();
            let mut each = [0.0f64; 7];
            for i in 0..steps.len() - 1 {
                let (mut todo, own) = t.seen(&c, steps[i], way);
                let next = t.wanted(&mut walk, &c, steps[i + 1], false);
                let (mut met, mut more) = (Set::new(), Set::new());
                while let Some(g) = todo.pop() {
                    if !met.insert(g) || !next.contains(&g) {
                        continue;
                    }
                    if !have.contains(&g) {
                        more.insert(g);
                    }
                    for &k in &t.z[t.w.cells[g.0].2].g[g.1 as usize].kids {
                        todo.push((g.0, k));
                    }
                }
                more.extend(own.into_iter().filter(|g| next.contains(g) && !have.contains(g)));
                each[i] = t.mb(&more);
                have.extend(more);
            }
            each[4] = each[..4].iter().sum();
            each[5] = t.pages(&have);
            // The points of a group move towards ALL groups above it, so these have to be there too.
            {
                let mut up = have.clone();
                let mut todo: Vec<_> = have.iter().copied().collect();
                while let Some(g) = todo.pop() {
                    for &p in &parents[t.w.cells[g.0].2][g.1 as usize] {
                        if up.insert((g.0, p)) {
                            todo.push((g.0, p));
                        }
                    }
                }
                println!(
                    "      with everything above them: {:.1} MB in place of {:.1}, {:.0} in pages",
                    t.mb(&up),
                    t.mb(&have),
                    t.pages(&up)
                );
            }
            let got: f64 = see.iter().filter(|(g, _)| have.contains(g)).map(|(_, &p)| f64::from(p)).sum();
            each[6] = got / all * 100.0;
            println!(
                "   {name}: {:.1} {:.1} {:.1} {:.1} = {:.1} MB; with the ladder {:.0} MB in pages; {:.1}% of the pixels",
                each[0], each[1], each[2], each[3], each[4], each[5], each[6]
            );
            mean.entry((h as u32, m)).or_default().push(each);
        }
    }
    println!("\nMEAN of three places (worst): by step, sum; pages with the ladder; pixels at full detail");
    for ((h, m), v) in mean {
        let n = v.len() as f64;
        let a = |i: usize| v.iter().map(|e| e[i]).sum::<f64>() / n;
        let most = |i: usize| v.iter().map(|e| e[i]).fold(0.0, f64::max);
        let least = v.iter().map(|e| e[6]).fold(100.0, f64::min);
        println!(
            "{h:4} m, {}: {:.0} {:.0} {:.0} {:.0} = {:.0} ({:.0}) MB; pages {:.0} ({:.0}); {:.1}% ({least:.1}%)",
            ways[m].0,
            a(0),
            a(1),
            a(2),
            a(3),
            a(4),
            most(4),
            a(5),
            most(5),
            a(6)
        );
    }
}
