//! Stands in for the graphics card's answer: which clusters win a pixel. It draws what the page would,
//! with one sample for 16 x 16 pixels, and says how wrong the picture is there.

use super::model::World;
use super::page::{Counter, Drawn, Eye, PageFile, Shown, planes};
use crate::brain::{Brain, NO_SLOT, key};
use crate::costs::{Rows, STILL, carry};
use crate::pos::{V3, dot, len};
use crate::wheel::NONE;

const NEAR: f32 = 0.05;
/// Shares of the picture that are more wrong than so many pixels.
pub const WRONG_PX: [f32; 4] = [2.0, 4.0, 8.0, 27.0];

#[derive(Clone, Copy)]
struct Hit {
    /// 1 over depth. 0 for nothing.
    near: f32,
    of: u32,
}
const SKY: Hit = Hit { near: 0.0, of: NONE };

pub struct Look {
    pub counter: Counter,
    size: [usize; 2],
    solid: Vec<Hit>,
    soft: Vec<Hit>,
    points: Vec<V3>,
    number: u32,
    /// For [`Brain::won`].
    pub hits: Vec<(u32, u32)>,
    pub drawn: Drawn,
    /// See [`WRONG_PX`], and the worst.
    pub wrong: [f32; 4],
    pub worst: f32,
    /// The cell and the group that should have been there.
    pub missing: [u32; 2],
}

/// Triangles, by [`Look::reasons`]. Each one counts under the first that fits.
#[derive(Clone, Copy, Debug, Default)]
pub struct Reasons {
    /// Of clusters that are behind something as a whole: the card finds that out before the list.
    pub sorted_out: u64,
    /// All others are on the list.
    pub list: u64,
    pub outside: u64,
    pub turned_away: u64,
    /// So small or narrow that it covers the middle of no dot.
    pub no_dot: u64,
    pub behind: u64,
    pub seen: u64,
    /// Of the list: those of clusters none of whose triangles is seen.
    pub in_vain: u64,
}

struct Lens {
    right: V3,
    up: V3,
    ahead: V3,
    /// Samples to one unit at depth 1.
    scale: [f32; 2],
    middle: [f32; 2],
    size: [usize; 2],
}

/// The samples in a box: first and last, or none.
fn span(lo: f32, hi: f32, n: usize) -> Option<(usize, usize)> {
    let (a, b) = ((lo - 0.5).ceil().max(0.0), (hi - 0.5).floor().min(n as f32 - 1.0));
    (a <= b).then_some((a as usize, b as usize))
}

impl Lens {
    fn see(&self, v: V3) -> V3 {
        [dot(v, self.right), dot(v, self.up), dot(v, self.ahead)]
    }
    fn put(&self, v: V3) -> V3 {
        [self.middle[0] + v[0] / v[2] * self.scale[0], self.middle[1] - v[1] / v[2] * self.scale[1], 1.0 / v[2]]
    }
    /// The samples that a ball could cover.
    fn ball(&self, at: V3, r: f32) -> Option<[(usize, usize); 2]> {
        let v = self.see(at);
        if v[2] - r <= NEAR {
            return Some([(0, self.size[0] - 1), (0, self.size[1] - 1)]);
        }
        let mut out = [(0, 0); 2];
        for k in 0..2 {
            let ends = [v[k] - r, v[k] + r].map(|x| [x / (v[2] - r), x / (v[2] + r)]);
            let (lo, hi) = (ends[0][0].min(ends[0][1]) * self.scale[k], ends[1][0].max(ends[1][1]) * self.scale[k]);
            let (lo, hi) = if k == 0 { (lo, hi) } else { (-hi, -lo) };
            out[k] = span(self.middle[k] + lo, self.middle[k] + hi, self.size[k])?;
        }
        Some(out)
    }
    /// Calls `on` for each sample in a triangle, with its nearness.
    fn triangle(&self, v: [V3; 3], both: bool, on: &mut dyn FnMut(usize, f32)) {
        let mut cut = [[0.0; 3]; 4];
        let mut n = 0;
        for k in 0..3 {
            let (a, b) = (v[k], v[(k + 1) % 3]);
            if a[2] > NEAR {
                cut[n] = a;
                n += 1;
            }
            if (a[2] > NEAR) != (b[2] > NEAR) {
                let s = (NEAR - a[2]) / (b[2] - a[2]);
                cut[n] = std::array::from_fn(|i| a[i] + (b[i] - a[i]) * s);
                n += 1;
            }
        }
        for k in 2..n {
            let mut p = [cut[0], cut[k - 1], cut[k]].map(|q| self.put(q));
            let mut area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]);
            if area > 0.0 {
                if !both {
                    return;
                }
                p.swap(1, 2);
                area = -area;
            }
            let ends = |k: usize| (p[0][k].min(p[1][k]).min(p[2][k]), p[0][k].max(p[1][k]).max(p[2][k]));
            let (Some(xs), Some(ys)) = (span(ends(0).0, ends(0).1, self.size[0]), span(ends(1).0, ends(1).1, self.size[1])) else { continue };
            if area > -1.0e-9 {
                continue;
            }
            for y in ys.0..=ys.1 {
                for x in xs.0..=xs.1 {
                    let (fx, fy) = (x as f32 + 0.5, y as f32 + 0.5);
                    let e = |a: V3, b: V3| (b[0] - a[0]) * (fy - a[1]) - (b[1] - a[1]) * (fx - a[0]);
                    let (a, b, c) = (e(p[1], p[2]), e(p[2], p[0]), e(p[0], p[1]));
                    if a <= 0.0 && b <= 0.0 && c <= 0.0 {
                        on(y * self.size[0] + x, (a * p[0][2] + b * p[1][2] + c * p[2][2]) / area);
                    }
                }
            }
        }
    }
}

fn mixed(n: u64) -> u32 {
    (crate::layout::mix(n) >> 32) as u32
}

impl Look {
    /// `rows`: of the real picture.
    pub fn new(rows: f32, aspect: f32, file_of: Vec<u32>) -> Self {
        let size = [(rows * aspect / 16.0) as usize, (rows / 16.0) as usize];
        let n = size[0] * size[1];
        Self {
            counter: Counter::showing(file_of),
            size,
            solid: vec![SKY; n],
            soft: vec![SKY; n],
            points: Vec::new(),
            number: 0,
            hits: Vec::new(),
            drawn: Drawn::default(),
            wrong: [0.0; 4],
            worst: 0.0,
            missing: [NONE; 2],
        }
    }

    /// Where the triangles on the list end up, dot by dot: for solid ones with one side, with two, and for leaves and glass. Clusters
    /// that the card sorts out as a whole aren't on it: outside the view, turned away, or behind something. Fields aren't in it.
    /// Then how many pages of shapes and copies have something of theirs in view, of that not behind something, and of that a dot of its own.
    pub fn reasons(b: &Brain, files: &[PageFile], eye: &Eye, rows: f32) -> ([Reasons; 3], [usize; 3]) {
        let mut counter = Counter::showing(Vec::new());
        counter.count(b, files, eye, &mut |_| ());
        let mut shown = counter.shown.take().unwrap_or_default();
        shown.sort_unstable_by(|a, b| a.away.total_cmp(&b.away));
        let size = [(rows * eye.aspect) as usize, rows as usize];
        let ahead = planes(eye)[4];
        let right = [eye.yaw.cos(), 0.0, -eye.yaw.sin()];
        let up = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]];
        let half = size.map(|n| n as f32 * 0.5);
        let lens = Lens { right, up, ahead, scale: [half[1] / (b.cfg.fov_y * 0.5).tan(); 2], middle: half, size };
        let mut solid = vec![0.0f32; size[0] * size[1]];
        let mut points = Vec::new();
        let mut out = [Reasons::default(); 3];
        let mut pages: [std::collections::HashSet<[u32; 3]>; 3] = Default::default();
        for judges in [false, true] {
            for s in &shown {
                let f = &files[b.places[s.cell as usize].content as usize];
                let c = &f.groups[s.group as usize].clusters[s.cluster as usize];
                if c.soft && !judges {
                    continue;
                }
                let stands = b.places[s.cell as usize].origin.rel(&eye.at);
                let (rows, big): (&Rows, f32) = match s.copy {
                    Some((batch, k)) => {
                        let k = &f.groups[batch as usize].copies[k as usize];
                        (&k.rows, k.big)
                    }
                    None => (&STILL, 1.0),
                };
                let middle = carry(rows, c.centre);
                let middle: V3 = std::array::from_fn(|k| middle[k] + stands[k]);
                let to = &mut out[if c.soft { 2 } else { usize::from(c.open) }];
                let all = u64::from(c.count[1]);
                let content = b.places[s.cell as usize].content;
                let its = [Some([content, s.group, c.page]), s.copy.map(|(batch, k)| [content, batch, f.groups[batch as usize].copies[k as usize].page])];
                if judges {
                    pages[0].extend(its.iter().flatten());
                    let front = 1.0 / (lens.see(middle)[2] - c.radius * big).max(NEAR);
                    let behind = lens.ball(middle, c.radius * big).is_none_or(|[xs, ys]| (ys.0..=ys.1).all(|y| (xs.0..=xs.1).all(|x| solid[y * size[0] + x] >= front)));
                    if behind {
                        to.sorted_out += all;
                        continue;
                    }
                    to.list += all;
                    pages[1].extend(its.iter().flatten());
                }
                let own = &f.points[c.mesh[0] as usize..][..usize::from(c.count[0])];
                points.clear();
                points.extend(own.iter().map(|p| {
                    let p = carry(rows, std::array::from_fn(|k| c.centre[k] + f32::from(p[k]) / 32_000.0 * c.radius));
                    lens.see(std::array::from_fn(|k| p[k] + stands[k]))
                }));
                let mut shows = false;
                for t in &f.corners[c.mesh[1] as usize..][..usize::from(c.count[1])] {
                    let v = t.map(|k| points[usize::from(k)]);
                    if !judges {
                        lens.triangle(v, c.open, &mut |at, near| solid[at] = solid[at].max(near));
                        continue;
                    }
                    let past = |k: usize, sign: f32| v.iter().all(|p| p[k] * sign * lens.scale[k] > half[k] * p[2]);
                    if v.iter().all(|p| p[2] <= NEAR) || (0..2).any(|k| past(k, 1.0) || past(k, -1.0)) {
                        to.outside += 1;
                        continue;
                    }
                    let (mut dots, mut wins) = (0, 0);
                    lens.triangle(v, true, &mut |at, near| {
                        dots += 1;
                        wins += u32::from(near >= solid[at] * (1.0 - 1.0e-5));
                    });
                    let normal = |a: V3, b: V3, c: V3| {
                        let (u, w): (V3, V3) = (std::array::from_fn(|k| b[k] - a[k]), std::array::from_fn(|k| c[k] - a[k]));
                        a[0] * (u[1] * w[2] - u[2] * w[1]) + a[1] * (u[2] * w[0] - u[0] * w[2]) + a[2] * (u[0] * w[1] - u[1] * w[0])
                    };
                    // With `see` depth grows ahead, so the hand is turned round: `triangle` drops those with an area over 0.
                    let away = !c.open && !c.soft && normal(v[0], v[1], v[2]) <= 0.0;
                    match (away, dots, wins) {
                        (true, ..) => to.turned_away += 1,
                        (_, 0, _) => to.no_dot += 1,
                        (.., 0) => to.behind += 1,
                        _ => {
                            to.seen += 1;
                            shows = true;
                        }
                    }
                }
                if judges && shows {
                    pages[2].extend(its.iter().flatten());
                } else if judges {
                    to.in_vain += all;
                }
            }
        }
        (out, pages.map(|p| p.len()))
    }

    /// Draws what the brain wants drawn now.
    pub fn look(&mut self, b: &Brain, world: &World, files: &[PageFile], eye: &Eye) {
        self.number += 1;
        if let Some(s) = &mut self.counter.shown {
            s.clear();
        }
        self.drawn = self.counter.count(b, files, eye, &mut |_| ());
        let mut shown = self.counter.shown.take().unwrap_or_default();
        shown.sort_unstable_by(|a, b| a.away.total_cmp(&b.away));
        self.solid.fill(SKY);
        self.soft.fill(SKY);
        // The card looks at another pixel of each 16 x 16 in every frame.
        let shift = [1, 2].map(|k| mixed(u64::from(self.number) * 2 + k) as f32 / u32::MAX as f32 - 0.5);
        let ahead = planes(eye)[4];
        let right = [eye.yaw.cos(), 0.0, -eye.yaw.sin()];
        let up = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]];
        let f = 1.0 / (b.cfg.fov_y * 0.5).tan();
        let half = self.size.map(|n| n as f32 * 0.5);
        let lens = Lens { right, up, ahead, scale: [half[1] * f; 2], middle: [half[0] + shift[0], half[1] + shift[1]], size: self.size };
        let kinds = &self.counter.file_of;
        let file = |s: &Shown| {
            let c = b.places[s.cell as usize].content;
            kinds.get(c as usize).map_or(c, |f| *f) as usize
        };
        for soft in [false, true] {
            for (i, s) in shown.iter().enumerate() {
                let g = &files[file(s)].groups[s.group as usize];
                let c = &g.clusters[s.cluster as usize];
                if c.soft != soft {
                    continue;
                }
                let stands = b.places[s.cell as usize].origin.rel(&eye.at);
                let (rows, big): (&Rows, f32) = match s.copy {
                    Some((batch, k)) => {
                        let k = &files[file(s)].groups[batch as usize].copies[k as usize];
                        (&k.rows, k.big)
                    }
                    None => (&STILL, 1.0),
                };
                let middle = carry(rows, c.centre);
                let middle: V3 = std::array::from_fn(|k| middle[k] + stands[k]);
                let Some([xs, ys]) = lens.ball(middle, c.radius * big) else { continue };
                // Behind everything that is there already?
                let front = 1.0 / (lens.see(middle)[2] - c.radius * big).max(NEAR);
                let small = (xs.1 - xs.0 + 1) * (ys.1 - ys.0 + 1) <= 256;
                if small && (ys.0..=ys.1).all(|y| (xs.0..=xs.1).all(|x| self.solid[y * self.size[0] + x].near >= front)) {
                    continue;
                }
                let own = &files[file(s)].points[c.mesh[0] as usize..][..usize::from(c.count[0])];
                self.points.clear();
                self.points.extend(own.iter().map(|p| {
                    let p = carry(rows, std::array::from_fn(|k| c.centre[k] + f32::from(p[k]) / 32_000.0 * c.radius));
                    lens.see(std::array::from_fn(|k| p[k] + stands[k]))
                }));
                for t in &files[file(s)].corners[c.mesh[1] as usize..][..usize::from(c.count[1])] {
                    let v = t.map(|k| self.points[usize::from(k)]);
                    let (solid, front, number) = (&mut self.solid, &mut self.soft, self.number);
                    lens.triangle(v, c.open || soft, &mut |at, near| {
                        if near <= solid[at].near {
                            return;
                        }
                        if !soft {
                            solid[at] = Hit { near, of: i as u32 };
                        } else if near > front[at].near && mixed((i as u64) << 32 ^ (at as u64) << 8 ^ u64::from(number)) & 1 == 0 {
                            // Half of a leaf's picture is holes.
                            front[at] = Hit { near, of: i as u32 };
                        }
                    });
                }
            }
        }
        // What was seen, and how wrong it is.
        self.hits.clear();
        self.wrong = [0.0; 4];
        self.worst = 0.0;
        let pixels = b.whole(b.cfg.reach()) * b.cfg.limit_px;
        for at in 0..self.solid.len() {
            let (solid, soft) = (self.solid[at], self.soft[at]);
            for (h, first) in [(soft, true), (solid, soft.of == NONE)] {
                let Some(s) = shown.get(h.of as usize) else { continue };
                let f = file(s);
                let c = &files[f].groups[s.group as usize].clusters[s.cluster as usize];
                if first && c.source != NONE {
                    let (x, y) = (at % self.size[0], at / self.size[0]);
                    let side = [(x as f32 + 0.5 - lens.middle[0]) / lens.scale[0], (y as f32 + 0.5 - lens.middle[1]) / lens.scale[1], 1.0];
                    let big = s.copy.map_or(1.0, |(batch, k)| files[f].groups[batch as usize].copies[k as usize].big);
                    let px = files[f].groups[c.source as usize].error * big * pixels * h.near / len(side);
                    if px > self.worst {
                        (self.worst, self.missing) = (px, [s.cell, c.source]);
                    }
                    for (w, most) in self.wrong.iter_mut().zip(WRONG_PX) {
                        *w += f32::from(u8::from(px > most));
                    }
                }
                let Some(id) = b.by_key.get(key(s.cell, s.group)) else { continue };
                let mut e = b.nodes[id as usize].entry;
                for _ in 0..c.page - files[f].first_page[s.group as usize] {
                    e = b.entry_next.get(e as usize).copied().unwrap_or(NONE);
                }
                let bit = world.real[f].kids(s.group).iter().position(|k| k.group == c.source);
                self.hits.push((e, bit.map_or(0, |b| 1 << b)));
            }
        }
        self.wrong = self.wrong.map(|w| w / self.solid.len() as f32);
        // Records aren't drawn here. Their zone's box shows if one of a few points in it does.
        let first = (b.supers + b.blocks) as usize;
        for (c, p) in b.places.iter().enumerate().filter(|(c, _)| b.entries[first + c].slot != NO_SLOT) {
            let bx = b.zones[p.content as usize].bounds;
            let stands = p.origin.rel(&eye.at);
            let shows = (0..75).any(|i| {
                let part = [(i % 5) as f32 / 4.0, (i / 25) as f32 / 2.0, (i / 5 % 5) as f32 / 4.0];
                let v = lens.see(std::array::from_fn(|k| bx[k] + (bx[k + 3] - bx[k]) * part[k] + stands[k]));
                if v[2] < NEAR {
                    return false;
                }
                let q = lens.put(v);
                let inside = q[0] >= 0.0 && q[1] >= 0.0 && q[0] < self.size[0] as f32 && q[1] < self.size[1] as f32;
                inside && self.solid[q[1] as usize * self.size[0] + q[0] as usize].near < q[2]
            });
            if shows {
                self.hits.push(((first + c) as u32, 0));
            }
        }
        self.hits.sort_unstable();
        self.hits.dedup();
        self.counter.shown = Some(shown);
    }
}
