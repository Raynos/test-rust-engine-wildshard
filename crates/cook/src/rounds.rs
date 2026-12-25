//! Whether a file made anew differs from the old one by rounding alone.
//!
//! It works nothing out and lets nothing pass because of what a value is for: a zone's shader may read any of
//! them, from either side of a surface, at any time. Comparing finished light instead let four faults through: light
//! frozen for the front of a wall that is seen from behind, a made-up sun at the end of a change, a share of
//! ground that was lost, and another material from 240 m on.

use crate::renew::{LIVE_REACH, Old, Source, aligned, told, uv_step};
use format::point::decode_normal;
use format::{BAKED, NONE, Shard};
use glam::Vec3;
use rayon::prelude::*;

/// How far each value may be off: colours and glow, sun and sky, and the share of ground in 255ths, the normal in
/// degrees, a place on a texture in steps, which are as wide as places in space are rounded
/// and the old page's own, and what only a zone's shader reads as a share of what
/// [`told`] allows, or for the author's colour of 2 steps of 255 to its root. One that shines may go above 1, and
/// its steps grow with it. The page keeps the last as 16-bit floats, which adds up to a twentieth to the 1.
const ROUNDED: [f32; 6] = [2.1, 4.1, 2.1, 2.0, 0.55, 1.06];
const VALUES: [&str; 6] = ["painted colour", "sun and sky", "share of ground", "normal", "place on the texture", "value for the zone's shader"];

/// What may differ by more than rounding. Each is counted and told.
const PASSES: [&str; 4] = [
    "the author's colour is up to 4 of 255 off, beside one in its group that is many times brighter than white, or below 0",
    "a full page rounds places on a texture more than their steps do, by 1/256 of a picture or by twice what the old page did at most",
    "a picture ends in another place, where the coarser form has none and the old end lay nowhere",
    "a zone's shader has other values, but they are only seen from further away than any shader runs",
];

/// The clusters with something wrong: material or flags, triangles, then each value. Then the worst of each value
/// with its group, and the triangles looked at.
#[derive(Clone, Copy, Default)]
struct Sum {
    wrong: [usize; 8],
    worst: [(f32, usize); 6],
    triangles: usize,
    /// Clusters that differ in a way this lets pass, by the exceptions of [`PASSES`].
    passed: [usize; 4],
    /// Where the first of them is seen best: how large the cluster is there, the place, and from how far.
    seen: (f32, [f32; 3], f32),
}
impl Sum {
    fn join(mut self, o: Self) -> Self {
        (0..8).for_each(|k| self.wrong[k] += o.wrong[k]);
        for (a, b) in self.worst.iter_mut().zip(o.worst) {
            *a = if b.0 > a.0 { b } else { *a };
        }
        self.triangles += o.triangles;
        self.seen = if o.seen.0 > self.seen.0 { o.seen } else { self.seen };
        (0..4).for_each(|k| self.passed[k] += o.passed[k]);
        self
    }
}

/// Every cluster has to have the same material and flags, and every corner of every triangle the same values,
/// where it is and where it ends when the coarser form comes. Only what a zone's shader reads has no end.
pub fn rounds_only(old: &[u8], new: &[u8]) -> Result<String, String> {
    let text = |e: format::Error| e.to_string();
    let (a, b) = (aligned(old), aligned(new));
    let old = &bytemuck::cast_slice::<u128, u8>(&a)[..old.len()];
    let new = &bytemuck::cast_slice::<u128, u8>(&b)[..new.len()];
    let pages = |f: &[u8]| Shard::parse(f).and_then(|s| s.decode_all_pages()).map(|p| aligned(&p)).map_err(text);
    let (pa, pb) = (pages(old)?, pages(new)?);
    compare(&Source::new(old, bytemuck::cast_slice(&pa))?, &Source::new(new, bytemuck::cast_slice(&pb))?)
}

pub(crate) fn compare(a: &Source<'_>, b: &Source<'_>) -> Result<String, String> {
    if a.groups.len() != b.groups.len() {
        return Err("another number of groups".into());
    }
    // How wide each cluster's texture places are rounded, by the zone file's step and the old page's own unit, which
    // an end has twice: its own page's and the coarser form's. And the widest in the groups that take a group's place.
    let unit = |o: &Old<'_>| 2f64.powi(-(o.c.uv_log2[0].min(o.c.uv_log2[1]) as i32));
    let step = |o: &Old<'_>| 2f64.powi(uv_step(o, a.metres(o.c)) as i32) + unit(o);
    let widest: Vec<f64> = a.by_group.par_iter().map(|l| l.iter().filter(|o| o.has_uv()).map(&step).fold(0.0, f64::max)).collect();
    let mut next = vec![0f64; a.groups.len()];
    for o in a.by_group.iter().flatten().filter(|o| o.c.source != NONE) {
        let n = &mut next[o.c.source as usize];
        *n = n.max(widest[o.c.group as usize]);
    }
    let group = |g: usize| {
        let mut sum = Sum::default();
        sum.wrong[1] += (a.by_group[g].len() != b.by_group[g].len()) as usize;
        let mut range = [[f32::MAX, f32::MIN]; 4];
        for o in &a.by_group[g] {
            for p in 0..o.c.point_count as usize {
                let v = o.near(o.c.first_point as usize + p);
                (0..4).for_each(|k| range[k] = [range[k][0].min(v[k]), range[k][1].max(v[k])]);
            }
        }
        for (p, q) in a.by_group[g].iter().zip(&b.by_group[g]) {
            sum.wrong[0] += ((p.c.material, p.c.flags) != (q.c.material, q.c.flags)) as usize;
            sum.triangles += p.tris.len();
            let Some((worst, passed)) = corners(p, q, &Bounds { bare: &|at| a.bare_above(g as u32, at), far: a.from(p.c) >= LIVE_REACH, step: [step(p), next[g].max(step(p)) + unit(p)], page: unit(q), was: unit(p), range }) else {
                sum.wrong[1] += 1;
                continue;
            };
            (0..4).for_each(|k| sum.passed[k] += passed[k] as usize);
            let (until, model) = (a.until(g as u32), a.groups[g].model);
            if passed[2] && model == 0 && until.is_finite() && p.c.radius / until > sum.seen.0 {
                sum.seen = (p.c.radius / until, p.c.center, until);
            }
            for k in 0..6 {
                sum.wrong[2 + k] += (worst[k] > ROUNDED[k]) as usize;
                if worst[k] > sum.worst[k].0 {
                    sum.worst[k] = (worst[k], g);
                }
            }
        }
        sum
    };
    let sum = (0..a.groups.len()).into_par_iter().map(group).reduce(Sum::default, Sum::join);
    let values = |k: usize| format!("{} by {:.2} at most (group {})", VALUES[k], sum.worst[k].0, sum.worst[k].1);
    let said = format!("{} triangles, every corner at both ends: {}", sum.triangles, (0..6).map(values).collect::<Vec<_>>().join(", "));
    if sum.wrong == [0; 8] {
        let passed = PASSES.iter().zip(sum.passed).filter(|p| p.1 > 0).map(|(why, n)| format!("; in {n} clusters {why}"));
        let (size, [x, y, z], until) = sum.seen;
        let best = match size > 0.0 {
            true => format!("; the picture's end is seen best at {x:.1}, {y:.1}, {z:.1} from {:.0} to {until:.0} m", until / 1.9),
            false => String::new(),
        };
        return Ok(format!("Nothing but rounding: {said}{}{best}\n", passed.collect::<String>()));
    }
    let wrong = |k: usize| format!("{} with another {}", sum.wrong[2 + k], VALUES[k]);
    Err(format!(
        "more than rounding: clusters {} with another material or flags, {} with other triangles, {}; {said}",
        sum.wrong[0],
        sum.wrong[1],
        (0..6).map(wrong).collect::<Vec<_>>().join(", ")
    ))
}

/// Where a corner is, and where it ends.
type Place = ([u32; 3], [u32; 3]);
type Triangle = ([Place; 3], [usize; 3]);

fn area(t: &[Place; 3], end: usize) -> bool {
    let at = t.map(|p| if end == 0 { p.0 } else { p.1 });
    at[0] != at[1] && at[1] != at[2] && at[0] != at[2]
}

/// What a cluster is measured by.
struct Bounds<'a> {
    /// Whether the coarser form has no picture at a place.
    bare: &'a dyn Fn([u32; 3]) -> bool,
    /// No shader ever reads it.
    far: bool,
    /// The step of its places on a texture, where it is and where it ends.
    step: [f64; 2],
    /// What the new page rounds them by, and what the old one did.
    page: f64,
    was: f64,
    /// The lowest and the highest of each of the author's colours in the group.
    range: [[f32; 2]; 4],
}

/// How far the corners of a cluster's triangles are off at most, or None if it has other triangles. And which of
/// [`PASSES`] it needed. Where the coarser form has no picture the old page slides one to a value that never was a
/// place on it, the new one to one of the points that meet there.
fn corners(p: &Old<'_>, q: &Old<'_>, by: &Bounds<'_>) -> Option<([f32; 6], [bool; 4])> {
    let list = |o: &Old<'_>| {
        let triangle = |t: &[u8; 3]| -> Triangle {
            let i = t.map(|v| v as usize);
            let at = i.map(|i| (o.own()[i].pos(), o.points[o.target(i)].pos()));
            let least = (0..3).min_by_key(|&k| at[k]).unwrap_or(0);
            let turn = [least, (least + 1) % 3, (least + 2) % 3];
            (turn.map(|k| at[k]), turn.map(|k| i[k]))
        };
        let all = o.tris.iter().map(|t| triangle(&[t[0], t[1], t[2]]));
        // Without an area at either end nobody ever sees it.
        let mut l: Vec<Triangle> = all.filter(|t| area(&t.0, 0) || area(&t.0, 1)).collect();
        l.sort_by_key(|t| t.0);
        l
    };
    let (x, y) = (list(p), list(q));
    if x.len() != y.len() || x.iter().zip(&y).any(|(x, y)| x.0 != y.0) {
        return None;
    }
    let bad = |w: &[f32; 6]| (0..6).map(|k| w[k] / ROUNDED[k]).fold(0.0, f32::max);
    let (mut worst, mut at, mut passed) = ([0f32; 6], 0, [false; 4]);
    for run in y.chunk_by(|a, b| a.0 == b.0) {
        // Of several in one place each goes with one that it is like, so that all find one if they can.
        let there = &x[at..at + run.len()];
        at += run.len();
        let off: Vec<Vec<_>> = run.iter().map(|t| there.iter().map(|l| apart(p, q, l, t, by)).collect()).collect();
        let mut taken: Vec<Option<usize>> = vec![None; there.len()];
        for t in 0..run.len() {
            settle(t, &|t, l| bad(&off[t][l].0) <= 1.0, &mut taken, &mut vec![false; there.len()]);
        }
        let mut left: Vec<usize> = (0..run.len()).filter(|t| !taken.contains(&Some(*t))).collect();
        for l in 0..there.len() {
            // Whoever finds none counts with the first that is left.
            let Some(t) = taken[l].or_else(|| left.pop()) else { continue };
            let (by, needed) = &off[t][l];
            (0..4).for_each(|k| passed[k] |= needed[k]);
            (0..6).for_each(|k| worst[k] = worst[k].max(by[k]));
        }
    }
    Some((worst, passed))
}

/// Finds a partner for `t` among those it is `like`, and another for whoever has to make room.
fn settle(t: usize, like: &dyn Fn(usize, usize) -> bool, taken: &mut [Option<usize>], tried: &mut [bool]) -> bool {
    for l in 0..taken.len() {
        if !tried[l] && like(t, l) {
            tried[l] = true;
            if taken[l].is_none_or(|other| settle(other, like, taken, tried)) {
                taken[l] = Some(t);
                return true;
            }
        }
    }
    false
}

fn apart(p: &Old<'_>, q: &Old<'_>, l: &Triangle, r: &Triangle, by: &Bounds<'_>) -> ([f32; 6], [bool; 4]) {
    // A surface without a look of its own says in u how much it is ground.
    let ground = |o: &Old<'_>, i: usize| if o.c.material == BAKED && !o.has_uv() { o.uv(i)[0] as f32 * 255.0 } else { 0.0 };
    let kept = |o: &Old<'_>, i: usize| o.kept(i).map(|v| v * 4);
    let (mut worst, mut passed) = ([0f32; 6], [false; 4]);
    // What has shrunk to nothing at an end shows nothing of it.
    for end in (0..2).filter(|&e| area(&l.0, e)) {
        let of = |o: &Old<'_>, i: usize| if end == 0 { o.c.first_point as usize + i } else { o.target(i) };
        for k in 0..3 {
            let (u, v) = (of(p, l.1[k]), of(q, r.1[k]));
            let (m, n) = (&p.points[u], &q.points[v]);
            let most = |a: &[u8], b: &[u8]| a.iter().zip(b).map(|(a, b)| a.abs_diff(*b)).max().unwrap_or(0) as f32;
            let turned = Vec3::from(decode_normal(m.normal())).dot(Vec3::from(decode_normal(n.normal())));
            let slide = |a: [f64; 2], b: [f64; 2]| (0..2).map(|k| (a[k] - b[k]).abs() as f32).fold(0.0, f32::max);
            let mut slid = if p.has_uv() && q.has_uv() { slide(p.uv(u), q.uv(v)) / by.step[end] as f32 } else { 0.0 };
            if slid > ROUNDED[4] && by.page <= (by.was * 2.0).max(1.0 / 128.0) && slid as f64 * by.step[end] <= by.step[end] * 0.55 + by.page * 0.5 {
                (slid, passed[1]) = (0.0, true);
            }
            if slid > ROUNDED[4] && end == 1 && (by.bare)(m.pos()) {
                (slid, passed[2]) = (0.0, true);
            }
            // The renderer reads a point's own values for a zone's shader through the whole change, never its end's
            // (entry.wgsl). A cluster that is seen from no nearer than any shader runs has none in the new file, and
            // often zeros in the old.
            let (was, is) = (p.near(u), q.near(v));
            let root = |v: f32| v.max(0.0).sqrt() * 255.0;
            let off = |k: usize| match k < 4 {
                true => (root(was[k]) - root(is[k])).abs() / 2.0 / (root(was[k]) / 255.0).max(1.0),
                false => (was[k] - is[k]).abs() / told(was[k]),
            };
            let mut read = if end == 0 { (0..8).map(off).fold(0.0, f32::max) } else { 0.0 };
            if read > ROUNDED[5] && by.far {
                (read, passed[3]) = (0.0, true);
            }
            // A group's colours share one range, from its darkest to its brightest: 255 steps of the root of a value's
            // share of it.
            let extras = (4..8).map(off).fold(0.0, f32::max);
            let wide = |k: usize| {
                let [lo, hi] = by.range[k];
                let (half, at) = (0.55 / 255.0, ((was[k] - lo) / (hi - lo).max(1e-9)).max(0.0).sqrt());
                (was[k] - is[k]).abs() <= (2.0 * at * half + half * half) * (hi - lo) + was[k].abs() / 1024.0 && off(k) <= 2.0
            };
            if read > ROUNDED[5] && extras <= ROUNDED[5] && (0..4).all(|k| off(k) <= ROUNDED[5] || wide(k)) {
                (read, passed[0]) = (0.0, true);
            }
            let by = [
                most(&m.color(), &n.color()),
                most(&m.light(), &n.light()),
                (ground(p, u) - ground(q, v)).abs().max(most(&kept(p, u), &kept(q, v))),
                turned.clamp(-1.0, 1.0).acos().to_degrees(),
                slid,
                read,
            ];
            (0..6).for_each(|k| worst[k] = worst[k].max(by[k]));
        }
    }
    (worst, passed)
}
