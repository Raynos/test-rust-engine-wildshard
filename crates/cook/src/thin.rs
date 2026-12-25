//! Whether everything slim is still there at every step: posts, ropes, masts, rails, roots.
//!
//! What a step draws is held against the finest shapes, which are the source. Along each slim part there is a place to
//! look every few errors. There its width is taken with rays from two sides, as the finest step has it and as the step
//! has it that is drawn from afar. A place is broken if less than half of the width is left from either side.

use crate::bvh::Bvh;
use crate::levels::Level;
use crate::ridges::{DEEP, Ridges, Sunk};
use format::lod::K_OVER_LIMIT;
use format::types::{cluster_flags, group_flags};
use glam::{IVec3, Vec3};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

/// Metres: what is wider isn't slim. The cook keeps the width of what is slimmer than four errors, wherever.
const WIDEST: f32 = 1.0;
/// It is this many times as long as it's wide, at least as far as one looks.
const LONG: f32 = 3.0;
/// Of an error, which is 1.7 pixels: what is slimmer can't be made out, and isn't looked at.
const FAINTEST: f32 = 0.1;
/// The same from 500 m on, where the cook lets go what is slimmer than two pixels.
const FAR_FAINTEST: f32 = 2.0 / 1.7;
const FAR: f32 = 0.495;
/// Of the width at the finest step, so much has to be left.
const LEFT: f32 = 0.5;

/// Leaves grow as they get fewer, and light and mist have no width.
const NOT_LOOKED_AT: u32 = cluster_flags::LOOSE | cluster_flags::BLEND | cluster_flags::ADD;
pub fn looked_at(l: &Level) -> bool {
    l.flags & NOT_LOOKED_AT == 0 && l.group_flags & group_flags::LEAVES as u32 == 0
}

/// Where a slim part is looked at.
#[derive(Clone, Copy)]
struct Place {
    at: Vec3,
    along: Vec3,
    width: f32,
    part: u32,
}

#[derive(Clone, Debug)]
pub struct Broken {
    pub model: u32,
    pub copies: u32,
    pub at: Vec3,
    pub to: Vec3,
    /// At the finest step and as drawn, where it's worst.
    pub width: [f32; 2],
    pub places: u32,
}

#[derive(Clone, Debug, Default)]
pub struct Step {
    pub distance: f32,
    /// Parts that can be made out from here, and how many of them are broken somewhere.
    pub parts: u32,
    pub broken: u32,
    pub places: u32,
    pub broken_places: u32,
    pub worst: Vec<Broken>,
    /// Upper edges by model, those that sank most first.
    pub ridges: Vec<(u32, Sunk)>,
}

/// The points of the finest step and what hangs together.
struct Net {
    pos: Vec<Vec3>,
    beside: Vec<Vec<u32>>,
    /// Each triangle's corners.
    tris: Vec<[u32; 3]>,
}
impl Net {
    fn new(tris: &[[Vec3; 3]]) -> Self {
        let mut ids = FxHashMap::default();
        let mut net = Net { pos: Vec::new(), beside: Vec::new(), tris: Vec::with_capacity(tris.len()) };
        for t in tris {
            let k = t.map(|p| {
                *ids.entry((p * 512.0).round().as_ivec3()).or_insert_with(|| {
                    net.pos.push(p);
                    net.beside.push(Vec::new());
                    net.pos.len() as u32 - 1
                })
            });
            net.tris.push(k);
            for (a, b) in [(k[0], k[1]), (k[1], k[2]), (k[2], k[0])] {
                net.beside[a as usize].push(b);
                net.beside[b as usize].push(a);
            }
        }
        for l in &mut net.beside {
            l.sort_unstable();
            l.dedup();
        }
        net
    }
    /// Points around `p` no further than `reach`, along edges that hang together. Edges that lead out end there.
    fn near(&self, p: u32, reach: f32, wide: f32) -> Vec<Vec3> {
        let at = self.pos[p as usize];
        let (mut seen, mut list, mut near) = (FxHashSet::from_iter([p]), vec![p], vec![at]);
        let (mut i, mut look) = (0, 16);
        while i < list.len() {
            let from = self.pos[list[i] as usize];
            for &k in &self.beside[list[i] as usize] {
                let to = self.pos[k as usize];
                if to.distance(at) <= reach {
                    if seen.insert(k) {
                        list.push(k);
                        near.push(to);
                    }
                } else {
                    let (d, f) = (to - from, from - at);
                    let (a, b, c) = (d.length_squared(), f.dot(d), f.length_squared() - reach * reach);
                    near.push(from + d * (((b * b - a * c).max(0.0).sqrt() - b) / a).clamp(0.0, 1.0));
                }
            }
            i += 1;
            if near.len() >= look {
                look = near.len() * 2;
                if sizes(&near).1 >= wide {
                    break;
                }
            }
        }
        near
    }
    /// The middle, the way along and the width of what is slim around a point.
    fn slim(&self, p: u32) -> Option<(Vec3, Vec3, f32)> {
        let mut width = WIDEST;
        for _ in 0..4 {
            let now = sizes(&self.near(p, 1.25 * width, width)).1;
            if now >= WIDEST {
                return None;
            }
            width = width.min(now);
        }
        if width < 1e-3 {
            return None;
        }
        let near = self.near(p, LONG * width, 2.0 * width);
        let (long, across, along) = sizes(&near);
        if long < LONG * width || across > 1.6 * width {
            return None;
        }
        // The middle, from what is close by only.
        let near = self.near(p, 1.25 * width, 9e9);
        let (u, v) = along.any_orthonormal_pair();
        let mid = |a: Vec3| {
            let (lo, hi) = near.iter().map(|q| (*q - self.pos[p as usize]).dot(a)).fold((0f32, 0f32), |r, d| (r.0.min(d), r.1.max(d)));
            a * (lo + hi) / 2.0
        };
        Some((self.pos[p as usize] + mid(u) + mid(v), along, width))
    }
}

/// The largest and the second of the three sizes of a few points, and the way of the first.
fn sizes(points: &[Vec3]) -> (f32, f32, Vec3) {
    let s = crate::levels::sizes(&points.iter().map(|p| p.as_dvec3()).collect::<Vec<_>>());
    (s.0 as f32, s.1 as f32, s.2.as_vec3())
}

/// The places, how many parts there are, and by triangle the part that it belongs to, or `u32::MAX`.
fn places(tris: &[[Vec3; 3]]) -> (Vec<Place>, u32, Vec<u32>) {
    let net = Net::new(tris);
    let slim: Vec<_> = (0..net.pos.len() as u32).into_par_iter().map(|p| net.slim(p)).collect();
    let mut part = vec![u32::MAX; slim.len()];
    let mut count = 0;
    for s in 0..slim.len() {
        if slim[s].is_none() || part[s] != u32::MAX {
            continue;
        }
        let mut todo = vec![s];
        part[s] = count;
        while let Some(p) = todo.pop() {
            for &k in &net.beside[p] {
                if slim[k as usize].is_some() && part[k as usize] == u32::MAX {
                    part[k as usize] = count;
                    todo.push(k as usize);
                }
            }
        }
        count += 1;
    }
    let (mut out, mut taken) = (Vec::new(), FxHashSet::default());
    for a in 0..slim.len() {
        let Some((from, along, width)) = slim[a] else { continue };
        for &b in net.beside[a].iter().filter(|&&b| b as usize > a) {
            let Some((to, _, other)) = slim[b as usize] else { continue };
            let way = to - from;
            let along = if way.length() > 2.0 * width { way.normalize() } else { along };
            let n = (way.length() / width.max(0.1)).ceil().clamp(1.0, 400.0) as u32;
            for i in 0..=n {
                let at = from + way * (i as f32 / n as f32);
                if taken.insert(((at / width.max(0.1)).round().as_ivec3(), part[a])) {
                    out.push(Place { at, along, width: width.max(other), part: part[a] });
                }
            }
        }
    }
    let of = net.tris.iter().map(|t| t.iter().map(|&p| part[p as usize]).min().unwrap_or(u32::MAX)).collect();
    (out, count, of)
}

/// How wide something looks from `side`, across `over`, within so much around a place.
/// Only what `counts` says by its triangle and by the point on it, and if `first`, only where nothing stands before it.
/// It looks from the middle outwards, and no further once it has found `enough`.
fn seen(tree: &Bvh, at: Vec3, [side, over]: [Vec3; 2], [half, deep, gap]: [f32; 3], first: bool, enough: f32, counts: &dyn Fn(u32, Vec3) -> bool) -> f32 {
    let n = (half / gap).ceil() as i32;
    let ray = |i: i32| {
        let from = at + over * (i as f32 * gap) - side * deep;
        let mut gone = 0.0;
        while let Some((far, t)) = tree.hit(from + side * gone, side, 2.0 * deep - gone) {
            gone += far;
            if counts(t, from + side * gone) {
                return true;
            }
            if first {
                return false;
            }
            gone += 1e-4;
        }
        false
    };
    let mut wide = 0.0;
    let mut count = 0;
    for i in (0..=n).flat_map(|i| [i, -i]).skip(1) {
        if ray(i) {
            count += 1;
            wide = count as f32 * gap;
            if wide >= enough {
                break;
            }
        }
    }
    wide
}

/// The finest step, and which of its triangles belong to which slim part.
struct Fine {
    tree: Bvh,
    /// By triangle: its part, or `u32::MAX`.
    of: Vec<u32>,
}
/// Metres: as far as rounding to a coarser grid may put a point nearer to something else.
const ROUNDED: f32 = 0.004;
impl Fine {
    /// Whether something drawn at `at` can stand for a part: only if nothing else is nearer. Water behind a post that is
    /// gone is no post. Where parts touch, both are as near.
    fn stands_for(&self, part: u32, at: Vec3, reach: f32) -> bool {
        self.tree.nearest(at, reach).is_some_and(|(d, t)| self.of[t as usize] == part || self.tree.any_near(at, d + ROUNDED, |t| self.of[t as usize] == part))
    }
}

/// The width of a place at the finest step and as drawn, if too little is left of it from either side. Of the finest
/// step only the part itself counts, and only where nothing stands before it: a foot in the ground looks wider or
/// narrower with the ground, which isn't its own.
fn judge(fine: &Fine, tree: &Bvh, p: &Place, error: f32) -> Option<[f32; 2]> {
    let (u, v) = p.along.any_orthonormal_pair();
    let (half, gap) = (p.width * 0.75, p.width / 12.0);
    let deep = p.width + error;
    let mut worst: Option<[f32; 2]> = None;
    for (side, over) in [(u, v), (v, u)] {
        let was = seen(&fine.tree, p.at, [side, over], [half, deep, gap], true, f32::INFINITY, &|t, _| fine.of[t as usize] == p.part);
        if was < 3.0 * gap {
            continue;
        }
        // It may have moved by an error, along itself too: an end that is a millimetre shorter is no hole.
        let gap = gap.max((half + error) / 60.0);
        // With so much left it isn't broken, and nobody asks how much there is.
        let enough = LEFT * was - gap;
        let mut now = 0f32;
        for by in [0.0, -error, error] {
            if now < enough {
                now = now.max(seen(tree, p.at + p.along * by, [side, over], [half + error, deep + error, gap], false, enough, &|_, at| fine.stands_for(p.part, at, deep + 2.0 * error)));
            }
        }
        if now < enough && worst.is_none_or(|w| now / was < w[1] / w[0]) {
            worst = Some([was, now]);
        }
    }
    worst
}

/// A model at its finest step, with everything on it that has to stay.
pub struct Source {
    fine: Fine,
    places: Vec<Place>,
    /// How long each part is.
    long: Vec<f32>,
    ridges: Ridges,
}
impl Source {
    pub fn new(finest: &[[Vec3; 3]]) -> Self {
        let tree = Bvh::new(finest);
        let ridges = Ridges::new(finest, &tree);
        let (places, parts, of) = places(finest);
        let mut boxes = vec![(Vec3::MAX, Vec3::MIN, 0f32); parts as usize];
        for p in &places {
            let b = &mut boxes[p.part as usize];
            *b = (b.0.min(p.at), b.1.max(p.at), b.2.max(p.width));
        }
        Source { fine: Fine { tree, of }, places, long: boxes.iter().map(|b| (b.1 - b.0).length() + b.2).collect(), ridges }
    }
    pub fn is_empty(&self) -> bool {
        self.places.is_empty() && self.ridges.is_empty()
    }
    /// Adds to `step` what is left of it in what is drawn. `error` is 1.7 pixels at 1,964 rows, in metres.
    pub fn look(&self, drawn: &[[Vec3; 3]], error: f32, model: u32, copies: u32, step: &mut Step) {
        let tree = Bvh::new(drawn);
        if !self.ridges.is_empty() {
            step.ridges.push((model, self.ridges.sunk(&self.fine.tree, &tree, error)));
        }
        // One place every two errors is enough. A part shorter than an error may be gone, if it's gone whole.
        let mut taken = FxHashSet::default();
        let cell = |p: &Place| -> IVec3 { (p.at / (2.0 * error)).floor().as_ivec3() };
        let made_out = |p: &Place| p.width >= if error > FAR { FAR_FAINTEST } else { FAINTEST } * error && self.long[p.part as usize] >= error;
        let list: Vec<&Place> = self.places.iter().filter(|p| made_out(p) && taken.insert((cell(p), p.part))).collect();
        let found: Vec<Option<[f32; 2]>> = list.par_iter().map(|p| judge(&self.fine, &tree, p, error)).collect();
        let mut parts: std::collections::BTreeMap<u32, Option<Broken>> = Default::default();
        for (p, worst) in list.iter().zip(&found) {
            let e = parts.entry(p.part).or_default();
            if let Some(w) = worst {
                let b = e.get_or_insert(Broken { model, copies, at: p.at, to: p.at, width: *w, places: 0 });
                (b.at, b.to, b.places) = (b.at.min(p.at), b.to.max(p.at), b.places + 1);
                if w[1] / w[0] < b.width[1] / b.width[0] {
                    b.width = *w;
                }
            }
        }
        step.parts += parts.len() as u32;
        step.places += list.len() as u32;
        for b in parts.into_values().flatten() {
            step.broken += 1;
            step.broken_places += b.places;
            step.worst.push(b);
        }
    }
}

/// Every step of a large file against its finest shapes, from 35 m to 9 km.
pub fn count(file: &[u8]) -> Result<Vec<Step>, String> {
    let (mut all, copies, ends) = crate::levels::read_ends(file)?;
    all.retain(looked_at);
    let mut models: std::collections::BTreeMap<u32, Vec<Level>> = Default::default();
    for c in all {
        models.entry(c.model).or_default().push(c);
    }
    let mut steps: Vec<Step> = (0..17).map(|k| Step { distance: 35.0 * 2f32.powf(k as f32 / 2.0), ..Default::default() }).collect();
    let drawn = |v: &[Level], d: f32| -> Vec<[Vec3; 3]> { v.iter().filter(|c| c.from <= d && d < c.to).flat_map(|c| c.tris.iter().copied()).collect() };
    for (&model, clusters) in &models {
        let finest: Vec<[Vec3; 3]> = clusters.iter().filter(|c| c.from <= 0.0).flat_map(|c| c.tris.iter().copied()).collect();
        let source = Source::new(&finest);
        if source.is_empty() {
            continue;
        }
        let copies = if model == 0 { 1 } else { copies.get(&model).copied().unwrap_or(0) };
        // Its copies are drawn up to here.
        let end = if model == 0 { f32::MAX } else { ends.get(&model).copied().unwrap_or(0.0) };
        for step in steps.iter_mut().filter(|s| s.distance < end) {
            source.look(&drawn(clusters, step.distance), step.distance / K_OVER_LIMIT, model, copies, step);
        }
    }
    for s in &mut steps {
        s.sort();
    }
    Ok(steps)
}
impl Step {
    /// The most to be seen first.
    pub fn sort(&mut self) {
        self.ridges.sort_by(|a, b| b.1.over[1].cmp(&a.1.over[1]).then(b.1.worst.0.total_cmp(&a.1.worst.0)));
        self.worst.sort_by(|a, b| (b.places as f32 * b.width[0]).total_cmp(&(a.places as f32 * a.width[0])));
    }
}

/// The count in lines, with the first few places of each step.
pub fn told(steps: &[Step], places: usize) -> String {
    use std::fmt::Write;
    let mut t = String::new();
    for s in steps {
        let _ = writeln!(t, "from {:.0} m: {} slim parts, {} broken; {} places, {} broken", s.distance, s.parts, s.broken, s.places, s.broken_places);
        for b in s.worst.iter().take(places) {
            let _ = writeln!(t, "    {:.2} m wide, {:.2} left, in {} places, {:.1} to {:.1}, model {} x{}", b.width[0], b.width[1], b.places, b.at, b.to, b.model, b.copies);
        }
    }
    let mut all = Sunk::default();
    for s in steps {
        let mut sum = Sunk::default();
        for (_, r) in &s.ridges {
            sum.places += r.places;
            (0..3).for_each(|k| sum.over[k] += r.over[k]);
        }
        let _ = writeln!(t, "from {:.0} m: {} places on upper edges, sunk by over 1 pixel {}, 2 {}, 4 {}", s.distance, sum.places, sum.over[0], sum.over[1], sum.over[2]);
        for (model, r) in s.ridges.iter().filter(|r| r.1.over[1] > 0).take(places) {
            let more = if r.worst.0 >= DEEP - 0.01 { " or more" } else { "" };
            let _ = writeln!(t, "    model {model}: {} of {} over 2 pixels, worst {:.1}{more} at {:.1}", r.over[1], r.places, r.worst.0, r.worst.1);
        }
        all.places += sum.places;
        (0..3).for_each(|k| all.over[k] += sum.over[k]);
    }
    let _ = writeln!(t, "upper edges over all {} steps: {} places, sunk by over 1 pixel {}, 2 {}, 4 {}", steps.len(), all.places, all.over[0], all.over[1], all.over[2]);
    let (p, b) = steps.iter().fold((0, 0), |a, s| (a.0 + s.parts, a.1 + s.broken));
    let _ = writeln!(t, "slim parts over all {} steps: {p} looked at, {b} broken", steps.len());
    t
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A square post from `y0` to `y1`, `n` pieces high.
    fn post(x: f32, wide: f32, y0: f32, y1: f32, n: u32) -> Vec<[Vec3; 3]> {
        let at = |s: u32, r: u32| {
            let (a, b) = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)][s as usize % 4];
            Vec3::new(x + a * wide, y0 + (y1 - y0) * r as f32 / n as f32, b * wide)
        };
        (0..n).flat_map(|r| (0..4).flat_map(move |s| [[at(s, r), at(s, r + 1), at(s + 1, r)], [at(s + 1, r), at(s, r + 1), at(s + 1, r + 1)]])).collect()
    }

    #[test]
    fn a_post_is_slim_and_a_wall_or_a_board_is_not() {
        let (list, parts, _) = places(&post(0.0, 0.1, 0.0, 6.0, 4));
        assert_eq!(parts, 1);
        assert!(list.len() > 20 && list.iter().all(|p| p.along.y.abs() > 0.9 && (p.width - 0.1414).abs() < 0.05), "{} {:?}", list.len(), list.first().map(|p| (p.along, p.width)));
        assert!(list.iter().all(|p| (p.at - Vec3::new(0.05, p.at.y, 0.05)).length() < 0.03));
        let wall = |w: f32, h: f32| vec![[Vec3::ZERO, Vec3::new(w, 0.0, 0.0), Vec3::new(w, h, 0.0)], [Vec3::ZERO, Vec3::new(w, h, 0.0), Vec3::new(0.0, h, 0.0)]];
        assert_eq!(places(&wall(8.0, 5.0)).1, 0);
    }

    #[test]
    fn a_post_that_lost_its_middle_or_its_width_is_seen() {
        let look = |now: &[[Vec3; 3]]| {
            let tree = Bvh::new(now);
            let source = Bvh::new(&post(0.0, 0.1, 0.0, 6.0, 4));
            let at = Vec3::new(0.05, 3.0, 0.05);
            [&source, &tree].map(|t| seen(t, at, [Vec3::X, Vec3::Z], [0.2, 0.3, 0.01], true, f32::INFINITY, &|_, _| true))
        };
        let whole = look(&post(0.0, 0.1, 0.0, 6.0, 1));
        assert!((whole[0] - whole[1]).abs() < 0.02 && whole[0] > 0.08, "{whole:?}");
        let ends: Vec<_> = [post(0.0, 0.1, 0.0, 1.0, 1), post(0.0, 0.1, 5.0, 6.0, 1)].concat();
        assert_eq!(look(&ends)[1], 0.0);
        assert!(look(&post(0.0, 0.03, 0.0, 6.0, 1))[1] < 0.05);
    }

    #[test]
    fn a_post_that_moved_by_less_than_an_error_is_whole() {
        let error = 0.035;
        let fine = post(0.0, 0.1, 0.0, 6.0, 4);
        let (list, _, of) = places(&fine);
        let source = Fine { tree: Bvh::new(&fine), of };
        let broken = |now: &[[Vec3; 3]]| {
            let tree = Bvh::new(now);
            list.iter().filter(|p| judge(&source, &tree, p, error).is_some()).count()
        };
        assert_eq!(broken(&fine), 0);
        // Its ends a millimetre in, as rounding to a coarser grid leaves them, and all of it a little aside.
        assert_eq!(broken(&post(0.001, 0.1, 0.001, 5.999, 1)), 0);
        assert_eq!(broken(&post(0.02, 0.1, 0.02, 5.98, 1)), 0);
        // But not without its middle, nor as thin as a wire.
        assert!(broken(&[post(0.0, 0.1, 0.0, 2.0, 1), post(0.0, 0.1, 4.0, 6.0, 1)].concat()) > 5);
        assert!(broken(&post(0.0, 0.02, 0.0, 6.0, 1)) > list.len() / 2);
    }

    #[test]
    fn a_board_that_lies_in_the_ground_is_whole_when_the_ground_moves() {
        // 14 cm wide and 1 cm above the ground, which then rises by 2 cm.
        let floor = |y: f32| {
            let v = |x: f32, z: f32| Vec3::new(x, y, z);
            vec![[v(-9.0, -9.0), v(9.0, 9.0), v(9.0, -9.0)], [v(-9.0, -9.0), v(-9.0, 9.0), v(9.0, 9.0)]]
        };
        let board: Vec<_> = post(0.0, 0.14, 0.0, 6.0, 4).iter().map(|t| t.map(|p| Vec3::new(p.x, p.z - 0.14, p.y))).collect();
        let broken = |ground: f32, board: &[[Vec3; 3]], error: f32| {
            let mut step = Step::default();
            Source::new(&[floor(-0.01), board.to_vec()].concat()).look(&[floor(ground), board.to_vec()].concat(), error, 0, 1, &mut step);
            assert_eq!(step.parts, 1);
            step.broken
        };
        assert_eq!(broken(-0.01, &board, 0.035), 0);
        assert_eq!(broken(0.01, &board, 0.035), 0);
    }

    #[test]
    fn what_stands_behind_a_post_is_no_post() {
        let wall = |x: f32| {
            let v = |y: f32, z: f32| Vec3::new(x, y, z);
            vec![[v(-9.0, -9.0), v(9.0, 9.0), v(9.0, -9.0)], [v(-9.0, -9.0), v(-9.0, 9.0), v(9.0, 9.0)]]
        };
        let post = post(0.0, 0.1, 0.0, 6.0, 4);
        // Walls a hand's width from it on either side, well within the error.
        let walls = [wall(-0.15), wall(0.25), wall(-0.15).iter().map(|t| t.map(|p| Vec3::new(p.z, p.y, p.x))).collect()].concat();
        let source = Source::new(&[post.clone(), walls.clone()].concat());
        let broken = |now: &[[Vec3; 3]]| {
            let mut step = Step::default();
            source.look(now, 0.25, 0, 1, &mut step);
            assert_eq!(step.parts, 1);
            step.broken
        };
        assert_eq!(broken(&[post, walls.clone()].concat()), 0);
        assert_eq!(broken(&walls), 1);
    }

    #[test]
    fn what_didnt_change_isnt_broken() {
        // Two bars that cross and stand a little off a wall, as in a window: the look from behind goes through the wall.
        let up = post(0.0, 0.1, 0.0, 6.0, 4);
        let bar: Vec<_> = post(3.0, 0.1, -3.0, 3.0, 4).iter().map(|t| t.map(|p| Vec3::new(p.y, p.x, p.z))).collect();
        let v = |x: f32, y: f32| Vec3::new(x, y, -0.12);
        let wall = vec![[v(-9.0, -9.0), v(9.0, 9.0), v(9.0, -9.0)], [v(-9.0, -9.0), v(-9.0, 9.0), v(9.0, 9.0)]];
        let all = [up, bar, wall].concat();
        for error in [0.02, 0.06, 0.2] {
            let mut step = Step::default();
            Source::new(&all).look(&all, error, 0, 1, &mut step);
            assert!(step.parts >= 2 && step.broken == 0, "{error} m: {} parts, {:?}", step.parts, step.worst);
        }
    }
}
