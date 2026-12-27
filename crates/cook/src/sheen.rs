//! How a zone's stored look differs on the screen between two files: the renderer's own sum for each corner, with
//! highlights, haze and the zone's final colours, from many sides. Comparing values one by one doesn't show this:
//! finished light has no highlights, and even matt ground has a dull sheen under a low sun, so a cluster that lost it
//! stands out against its neighbour that didn't, with an edge along the clusters' border. Only pictures show what a
//! zone's own shaders do nearer than that.

use crate::renew::{LIVE_REACH, Old, Source, aligned};
use format::point::{decode_channel, decode_glow, decode_normal};
use format::types::{GRADE_SIDE, GradeTable, Space};
use format::{BAKED, Shard, cluster_flags};
use glam::{Mat3, Vec3};
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use std::hash::{Hash, Hasher};

/// The most by which two clusters may part on the screen where they meet and were the same before, in 255ths.
pub const EDGE: u8 = 3;
/// A cluster that is brighter or darker than that on the mean, from the side where that is worst, is far off: in
/// 255ths. A single corner's rounding goes either way and doesn't count here.
const FAR_OFF: f32 = 8.0;
/// So many of all clusters may be far off. Rounding dim light alone does it to up to 2 in 100 in a dark zone.
const MANY: f32 = 0.05;
/// From there on the stored look mixes with a zone's own shader, in metres.
const BLEND: f32 = 160.0;
/// How high the eye is above what it sees, in metres, and from which side of the sun, in degrees.
const HIGH: [f32; 3] = [2.0, 25.0, 80.0];
const SIDES: [f32; 8] = [0.0, 25.0, -25.0, 60.0, -60.0, 110.0, -110.0, 180.0];

/// The final colour in 255ths, as `tone.wgsl` has it.
fn screen(light: Vec3, table: Option<&GradeTable>) -> Vec3 {
    let Some(table) = table else {
        let a = Mat3::from_cols_array(&[0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777]);
        let b = Mat3::from_cols_array(&[1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602]);
        let v = a * (light / 0.6);
        let c = b * ((v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
        let s = |c: f32| if c <= 0.0031308 { c * 12.92 } else { 1.055 * c.powf(1.0 / 2.4) - 0.055 };
        return c.clamp(Vec3::ZERO, Vec3::ONE).map(s) * 255.0;
    };
    let last = (GRADE_SIDE - 1) as f32;
    let at = light.max(Vec3::ZERO).map(|c| (((c + 2f32.powi(-10)).log2() + 10.0) * (last / 16.0)).clamp(0.0, last));
    let (low, part) = (at.floor(), at - at.floor());
    let mut out = Vec3::ZERO;
    for corner in 0..8 {
        let mut weight = 1.0;
        let mut i = [0usize; 3];
        for k in 0..3 {
            let up = corner >> k & 1;
            weight *= if up == 1 { part[k] } else { 1.0 - part[k] };
            i[k] = (low[k] as usize + up).min(GRADE_SIDE - 1);
        }
        let c = table.0[(i[2] * GRADE_SIDE + i[1]) * GRADE_SIDE + i[0]];
        out += Vec3::new(c[0] as f32, c[1] as f32, c[2] as f32) * weight;
    }
    out
}

/// What a point sends to the eye: `falls` is what falls on it, sent back by a matt surface of colour 1.
struct Seen {
    base: Vec3,
    /// Colour, for a metal's highlight.
    color: Vec3,
    normal: Vec3,
    sun: Vec3,
    rough: f32,
    metal: f32,
}
impl Seen {
    fn new(s: &Source<'_>, o: &Old<'_>, p: usize, lamps: &[&format::Light]) -> Self {
        let space = &s.s.spaces[o.c.space as usize];
        let q = &o.points[p];
        let c = q.color();
        let color = Vec3::new(decode_channel(c[0]), decode_channel(c[1]), decode_channel(c[2]));
        let (rough, metal) = match s.s.materials.get(o.c.material as usize) {
            Some(m) if o.c.material != BAKED && m.kind == 0 => (m.rough, m.metal),
            _ => (format::far::rough(format::far::finish(o.c.flags)), 0.0),
        };
        let normal = Vec3::from(decode_normal(q.normal()));
        let unlit = o.c.flags & cluster_flags::UNLIT != 0;
        let at = Vec3::from(o.c.origin) + Vec3::from(q.pos().map(|v| v as f32)) * 2f32.powi(-(o.c.grid_log2 as i32));
        let falls = if unlit {
            Vec3::ZERO
        } else {
            let n = format::point::encode_normal(normal.into());
            Vec3::from(format::zone::light::falling(space, lamps.iter().copied(), s.s.live, at.into(), n, q.light()))
        };
        let sun = if unlit { Vec3::ZERO } else { Vec3::from_slice(&space.sun_col[..3]) * (q.light()[0] as f32 / 255.0) };
        Self { base: color * (falls * (1.0 - metal) + decode_glow(c[3])), color, normal, sun, rough, metal }
    }
    /// With the sun's highlight: `ws_light_from` in `shade.wgsl`.
    fn to(&self, view: Vec3, sun: Vec3) -> Vec3 {
        let ndl = self.normal.dot(sun);
        if ndl <= 0.0 || self.sun == Vec3::ZERO || self.rough > 50.0 {
            return self.base;
        }
        let h = (sun + view).normalize_or(self.normal);
        let (ndv, ndh) = (self.normal.dot(view).max(1e-3), self.normal.dot(h).max(0.0));
        let a2 = self.rough.max(0.05).powi(4);
        let d = ndh * ndh * (a2 - 1.0) + 1.0;
        let vis = 0.5 / (ndl * (a2 + (1.0 - a2) * ndv * ndv).sqrt() + ndv * (a2 + (1.0 - a2) * ndl * ndl).sqrt()).max(1e-5);
        let f0 = Vec3::splat(0.04).lerp(self.color, self.metal);
        let fresnel = f0 + (Vec3::ONE - f0) * (1.0 - view.dot(h).max(0.0)).powi(5);
        self.base + self.sun * ndl * fresnel * (vis * a2 / (d * d)) / std::f32::consts::PI
    }
}

/// Haze between the eye and what it sees, without the kind that lies in valleys.
fn hazed(light: Vec3, view: Vec3, dist: f32, z: &Space) -> Vec3 {
    let depth = z.fog[3] * (dist - z.sun_dir[3]).max(0.0);
    let toward = -view.dot(Vec3::from_slice(&z.sun_dir[..3]));
    let mut haze = Vec3::from_slice(&z.fog[..3]);
    if z.sun_fog[3] > 0.0 && toward > 0.0 {
        haze = haze.lerp(Vec3::from_slice(&z.sun_fog[..3]), toward.powf(z.sun_fog[3]).min(1.0));
    }
    haze.lerp(light, (-depth * depth).exp().max(z.amb_up[3]))
}

/// Of the places in one of so many, all clusters are compared that meet there.
const SAMPLE: i64 = 8;
/// By how much two corners in one place may differ and still be taken for each other after rounding.
const SAME: f32 = 0.06;
/// How much brighter a corner is in the new file, by channel, past the sun, beside it and away from it, in 255ths.
type Shift = [i8; 9];
struct Meets {
    place: [i64; 3],
    /// A sum over the old file's values there, and how bright they made it from the same sides. Only corners that
    /// are the same in both had no step between them: with the same values, other lamps can still make one.
    was: u64,
    seen: [u8; 9],
    /// For each corner of the new file that may be this one.
    shifts: Vec<Shift>,
}
/// By place and by what the old file had there: the clusters that meet.
type Meeting<'a> = FxHashMap<([i64; 3], u64), Vec<(&'a One, &'a Meets)>>;
struct One {
    group: u32,
    step: u8,
    at: [f32; 3],
    range: [f32; 2],
    /// The mean over its corners from the side where it is worst.
    mean: f32,
    meets: Vec<Meets>,
}

/// What the new file's stored look changes on the screen. `Err` if clusters part by more than [`EDGE`] where they
/// were the same, or if too many are far off.
pub fn screens(old: &[u8], new: &[u8]) -> Result<String, String> {
    let text = |e: format::Error| e.to_string();
    let (a, b) = (aligned(old), aligned(new));
    let old = &bytemuck::cast_slice::<u128, u8>(&a)[..old.len()];
    let new = &bytemuck::cast_slice::<u128, u8>(&b)[..new.len()];
    let pages = |f: &[u8]| Shard::parse(f).and_then(|s| s.decode_all_pages()).map(|p| aligned(&p)).map_err(text);
    let (pa, pb) = (pages(old)?, pages(new)?);
    let (a, b) = (Source::new(old, bytemuck::cast_slice(&pa))?, Source::new(new, bytemuck::cast_slice(&pb))?);
    if a.groups.len() != b.groups.len() {
        return Err("another number of groups".into());
    }
    let own: Vec<u32> = (0..a.groups.len() as u32).filter(|&g| a.groups[g as usize].model == 0).collect();
    // Its stored look is never seen where a zone's own shader draws it to the end.
    let shown = |p: &Old<'_>| p.near.is_none() || a.until(p.c.group) > BLEND;
    let every: Vec<One> = own
        .par_iter()
        .flat_map_iter(|&g| a.by_group[g as usize].iter().zip(&b.by_group[g as usize]).filter(|(p, _)| shown(p)))
        .map(|(p, q)| one(&a, &b, p, q))
        .collect();

    let over = |v: f32| every.iter().filter(|o| o.mean > v).count();
    let far_off = over(FAR_OFF);
    let mut out = format!("On the screen, from {} sides: {} clusters", HIGH.len() * SIDES.len(), every.len());
    out += &format!(", {} off by more than 3 of 255 on the mean, {far_off} by more than {FAR_OFF}", over(3.0));
    if let Some(o) = every.iter().max_by(|x, y| x.mean.total_cmp(&y.mean)) {
        out += &format!("; the worst {:.1}, group {} step {} at {:.0?}", o.mean, o.group, o.step, o.at);
    }

    // The step that a border got: how differently two clusters that meet in a place are shifted there.
    let mut meet: Meeting<'_> = FxHashMap::default();
    for o in &every {
        for m in &o.meets {
            meet.entry((m.place, m.was)).or_default().push((o, m));
        }
    }
    let apart = |x: &Shift, y: &Shift| x.iter().zip(y).map(|(x, y)| x.abs_diff(*y)).max().unwrap_or(0);
    let (mut places, mut steps, mut worst) = (0usize, 0usize, None);
    for ((at, _), l) in &meet {
        for (i, (a, x)) in l.iter().enumerate() {
            for (b, y) in &l[..i] {
                let both = a.range[0].max(b.range[0]).max(BLEND) < a.range[1].min(b.range[1]);
                if a.group == b.group || !both || x.seen.iter().zip(&y.seen).any(|(x, y)| x.abs_diff(*y) > 1) {
                    continue;
                }
                let step = x.shifts.iter().flat_map(|x| y.shifts.iter().map(move |y| apart(x, y))).min().unwrap_or(0);
                places += 1;
                steps += (step > EDGE) as usize;
                worst = worst.max(Some((step, a.group.max(b.group), a.group.min(b.group), at.map(|v| v / 1024))));
            }
        }
    }
    out += &format!(".\n  Two clusters that were the same where they meet part by more than {EDGE} of 255 in {steps} of {places} places, one in {SAMPLE} looked at");
    if let Some((step, a, b, at)) = worst {
        out += &format!("; the worst {step}, between groups {a} and {b} at {at:?}");
    }
    out += ".\n";
    if steps > 0 || far_off as f32 > MANY * every.len() as f32 { Err(out) } else { Ok(out) }
}

/// One cluster of both files.
fn one(a: &Source<'_>, b: &Source<'_>, p: &Old<'_>, q: &Old<'_>) -> One {
    let z = &a.s.spaces[p.c.space as usize];
    let table = (z.grade as usize).checked_sub(1).and_then(|i| a.s.grades.get(i));
    let sun = Vec3::from_slice(&z.sun_dir[..3]);
    let range = [a.from(p.c), a.until(p.c.group)];
    // From nearer than that a zone's own shader is what one sees.
    let dist = range[0].max(if p.near.is_some() { LIVE_REACH } else { range[1].min(LIVE_REACH) });
    let flat = Vec3::new(-sun.x, 0.0, -sun.z).normalize_or(Vec3::X);
    let view = |high: f32, side: f32| {
        let up = (high / dist).min(0.9);
        Mat3::from_rotation_y(side.to_radians()) * flat * (1.0 - up * up).sqrt() + Vec3::Y * up
    };
    let views: Vec<Vec3> = HIGH.iter().flat_map(|&h| SIDES.iter().map(move |&s| (h, s))).map(|(h, s)| view(h, s)).collect();
    let past = [0.0, 110.0, 180.0].map(|s| view(25.0, s));
    let seen = |s: &Seen, view: Vec3, dist: f32| screen(hazed(s.to(view, sun), view, dist, z) * z.sun_col[3], table);
    let (la, lb) = (a.lamps_shown(p), b.lamps_shown(q));
    // The new file's corners, in whatever order, by place.
    let mut there: FxHashMap<[u32; 3], Vec<usize>> = FxHashMap::default();
    for (i, v) in q.own().iter().enumerate() {
        there.entry(v.pos()).or_default().push(q.c.first_point as usize + i);
    }
    let mut sums = vec![(Vec3::ZERO, 0usize); views.len()];
    let mut meets = vec![];
    for (i, v) in p.own().iter().enumerate() {
        let Some(l) = there.get(&v.pos()) else { continue };
        let was = Seen::new(a, p, p.c.first_point as usize + i, &la);
        // Of several in one place, the one most like it: by where it faces and by its colour, which both hold better
        // than how brightly it glows.
        let unlike = |x: &Seen| x.normal.distance(was.normal) * 4.0 + x.color.distance(was.color) + x.base.distance(was.base) * 0.25;
        let mut like: Vec<(f32, Seen)> = l.iter().map(|&k| Seen::new(b, q, k, &lb)).map(|s| (unlike(&s), s)).collect();
        like.sort_by(|x, y| x.0.total_cmp(&y.0));
        let Some((best, is)) = like.first() else { continue };
        let scale = 2f64.powi(-(p.c.grid_log2 as i32));
        let place: [i64; 3] = std::array::from_fn(|k| ((p.c.origin[k] as f64 + v.pos()[k] as f64 * scale) * 1024.0).round() as i64);
        if (place[0] * 73 + place[1] * 179 + place[2] * 283).rem_euclid(SAMPLE) == 0 {
            let mut shifts: Vec<Shift> = vec![];
            let old = past.map(|view| seen(&was, view, LIVE_REACH));
            // Two corners can differ by less than the rounding. Then either may be the one.
            for (_, is) in like.iter().filter(|s| s.0 < best + SAME) {
                let mut shift = [0; 9];
                // All from the same distance, or two clusters' haze would differ.
                for (n, &view) in past.iter().enumerate() {
                    let by = seen(is, view, LIVE_REACH) - old[n];
                    (0..3).for_each(|k| shift[n * 3 + k] = by[k].clamp(-127.0, 127.0) as i8);
                }
                if !shifts.contains(&shift) {
                    shifts.push(shift);
                }
            }
            let mut h = rustc_hash::FxHasher::default();
            (v.color(), v.light(), v.normal(), p.c.material).hash(&mut h);
            meets.push(Meets { place, was: h.finish(), seen: std::array::from_fn(|k| old[k / 3][k % 3] as u8), shifts });
        }
        for (&view, sum) in views.iter().zip(&mut sums).filter(|(view, _)| was.normal.dot(**view) > 0.0) {
            *sum = (sum.0 + seen(is, view, dist) - seen(&was, view, dist), sum.1 + 1);
        }
    }
    let mean = sums.iter().filter(|s| s.1 * 4 > p.own().len()).map(|s| (s.0 / s.1 as f32).abs().max_element()).fold(0.0, f32::max);
    One { group: p.c.group, step: a.groups[p.c.group as usize].tier, at: p.c.center, range, mean, meets }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Also where the eye looks straight at it, so that rounding takes the products past 1: a root of less than 0 is no
    /// number, and what a card then draws differs.
    #[test]
    fn matt_has_no_highlight_from_any_side() {
        let seen = |rough, normal| Seen { base: Vec3::splat(0.1), color: Vec3::splat(0.3), normal, sun: Vec3::ONE, rough, metal: 0.0 };
        let sun = Vec3::new(0.0, 0.29, -0.957).normalize();
        let mut past_one = 0;
        for i in 0..4000 {
            let (a, t) = (i as f32 * 2.399, (i as f32 + 0.5) / 4000.0);
            let way = Vec3::new(a.cos() * (1.0 - t * t).sqrt(), t, a.sin() * (1.0 - t * t).sqrt());
            let n = way.normalize();
            past_one += (n.dot(n) > 1.0) as u32;
            for (view, sun) in [(n, sun), (n, n), (way, sun), (sun, sun)] {
                assert_eq!(seen(100.0, n).to(view, sun), Vec3::splat(0.1));
            }
        }
        assert!(past_one > 100, "{past_one}");
        // The sheen that the mark is there for: flat ground, a low sun ahead, from 2 m over it at 60 m.
        let dull = seen(0.9, Vec3::Y).to(Vec3::new(0.0, 0.03, 1.0).normalize(), sun);
        assert!(dull.x > 0.2, "{dull}");
    }
}
