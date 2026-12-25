//! Gaps in narrow things: a ring that opens is as near to its first shape as one that doesn't, since what bridges the gap
//! is a line. But a line isn't drawn.

use glam::{UVec2, Vec2, Vec3};
use rayon::prelude::*;
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

/// How far round a spot something must be drawn, in half pixels: an outline may lie 1.7 pixels beside its place.
const ROUND: usize = 4;
/// So many missing spots in a row are a gap.
const ROW: usize = 3;
/// A picture with more spots than this costs more than it can show.
const LARGEST: usize = 1 << 24;

/// How often a cook looked for gaps, for its report. Nothing in a file depends on it.
#[derive(Debug, Default)]
pub struct Looks {
    all: AtomicU64,
    coarser: AtomicU64,
    found: AtomicU64,
}
impl Looks {
    pub fn note(&self) -> String {
        let [all, coarser, found] = [&self.all, &self.coarser, &self.found].map(|n| n.load(Relaxed));
        format!("gaps in narrow things: {all} looks, {coarser} of them coarser at first since the picture would be too large, {found} of those with a gap; none skipped")
    }
}
const SIDES: [[f32; 3]; 9] =
    [[1., 0., 0.], [0., 1., 0.], [0., 0., 1.], [1., 1., 0.], [1., -1., 0.], [1., 0., 1.], [1., 0., -1.], [0., 1., 1.], [0., 1., -1.]];

/// Which of the `narrow` triangles can be seen from one of nine sides in `fine`, where nothing of `now` is drawn near by.
/// Triangle by triangle `now` is what `fine` has become. What is less than `seen` pixels wide is nobody's care, unless it lies
/// beside others, as a plank does in a roof.
pub fn gaps(fine: &[[Vec3; 3]], now: &[[Vec3; 3]], narrow: &[bool], pixel: f32, seen: f32, looks: &Looks) -> Vec<u32> {
    let list: Vec<usize> = (0..fine.len()).filter(|&t| narrow[t]).collect();
    if list.iter().all(|&t| fine[t] == now[t]) {
        return Vec::new();
    }
    let mut all: Vec<u32> = SIDES.into_par_iter().flat_map_iter(|to| from_side(Vec3::from_array(to).normalize(), fine, now, &list, pixel / 2.0, (seen * std::f32::consts::SQRT_2).ceil() as usize, looks)).collect();
    all.sort_unstable();
    all.dedup();
    all
}

fn from_side(to: Vec3, fine: &[[Vec3; 3]], now: &[[Vec3; 3]], list: &[usize], sample: f32, wide: usize, looks: &Looks) -> Vec<u32> {
    looks.all.fetch_add(1, Relaxed);
    let look = |list: &[usize], how: Look| look(to, fine, now, list, how);
    let full = Look { sample, wide, round: ROUND, touched: None };
    if let Some(found) = look(list, full) {
        return found;
    }
    // Too large a picture. What didn't move has no gap, and without it the picture is often small enough.
    let moved: Vec<usize> = list.iter().copied().filter(|&t| fine[t] != now[t]).collect();
    if let Some(found) = look(&moved, full) {
        return found;
    }
    // Else as finely as fits. Whatever a triangle touches counts there, or something narrow would fall between the spots.
    looks.coarser.fetch_add(1, Relaxed);
    let (lo, hi) = bounds(to, fine, &moved);
    let mut coarse = sample.max((hi - lo).max_element() / LARGEST as f32).max(f32::MIN_POSITIVE);
    let found = loop {
        let as_coarse = |spots: usize| ((spots as f32 * sample / coarse).ceil() as usize).max(1);
        if let Some(found) = look(&moved, Look { sample: coarse, wide: as_coarse(wide), round: as_coarse(ROUND), touched: Some(0.1 * sample) }) {
            break found;
        }
        coarse *= 1.1;
    };
    if found.is_empty() {
        return found;
    }
    // Once more at full fineness, there alone. If even that is too large, the points stay.
    let there: Vec<usize> = found.iter().map(|&t| t as usize).collect();
    let found = look(&there, full).unwrap_or(found);
    looks.found.fetch_add(!found.is_empty() as u64, Relaxed);
    found
}

/// What the picture of these triangles spans from that side.
fn bounds(to: Vec3, fine: &[[Vec3; 3]], list: &[usize]) -> (Vec2, Vec2) {
    let (right, up) = to.any_orthonormal_pair();
    list.iter().flat_map(|&t| fine[t]).map(|p| Vec2::new(p.dot(right), p.dot(up))).fold((Vec2::MAX, Vec2::MIN), |r, p| (r.0.min(p), r.1.max(p)))
}

/// `sample`: how wide a spot is. `wide` and `round` are in spots. `touched`: a triangle covers every spot that it
/// touches, instead of those whose middle it covers, and is there at all if it is wider than this.
#[derive(Clone, Copy)]
struct Look {
    sample: f32,
    wide: usize,
    round: usize,
    touched: Option<f32>,
}

/// None if the picture would be too large.
fn look(to: Vec3, fine: &[[Vec3; 3]], now: &[[Vec3; 3]], list: &[usize], how: Look) -> Option<Vec<u32>> {
    let Look { sample, wide, round: beside, touched } = how;
    let (right, up) = to.any_orthonormal_pair();
    let flat = |t: &[Vec3; 3]| t.map(|p| Vec2::new(p.dot(right), p.dot(up)) / sample);
    let (lo, hi) = list.iter().flat_map(|&t| flat(&fine[t])).fold((Vec2::MAX, Vec2::MIN), |r, p| (r.0.min(p), r.1.max(p)));
    let size = (hi - lo).ceil().as_uvec2().saturating_add(UVec2::splat(2 * ROUND as u32 + 1));
    let (w, h) = (size.x as usize, size.y as usize);
    if w.saturating_mul(h) > LARGEST {
        return None;
    }
    // Every spot of the picture whose middle the triangle covers, or that it touches.
    let draw = |t: &[Vec3; 3], put: &mut dyn FnMut(usize)| {
        let q = flat(t).map(|p| p - lo + ROUND as f32);
        let mut area = (q[1] - q[0]).perp_dot(q[2] - q[0]);
        if touched.is_none() && area.abs() < 1e-6 {
            return;
        }
        let mut slack = [0.0; 3];
        if touched.is_some() {
            // Seen on edge its area is nothing but rounding, and may be none.
            area = if area < 0.0 { -1.0 } else { 1.0 };
            slack = std::array::from_fn(|k| (q[(k + 1) % 3] - q[k]).abs().element_sum() / 2.0);
        }
        let (a, b) = (q[0].min(q[1]).min(q[2]).max(Vec2::ZERO), q[0].max(q[1]).max(q[2]).ceil().max(Vec2::ZERO));
        for y in a.y as usize..(b.y as usize).min(h) {
            for x in a.x as usize..(b.x as usize).min(w) {
                let c = Vec2::new(x as f32 + 0.5, y as f32 + 0.5);
                if (0..3).all(|k| (q[(k + 1) % 3] - q[k]).perp_dot(c - q[k]) * area >= -slack[k]) {
                    put(y * w + x);
                }
            }
        }
    };
    let normal = |t: &[Vec3; 3]| (t[1] - t[0]).cross(t[2] - t[0]);
    // What has shrunk to a line isn't there, however coarse the spots are.
    let is_there = |t: &[Vec3; 3]| touched.is_none_or(|thin| {
        let longest = (0..3).map(|k| t[k].distance(t[(k + 1) % 3])).fold(0.0, f32::max);
        normal(t).length() > thin * longest
    });
    // What is seen on edge is looked at from another side.
    let faces = |t: &[Vec3; 3]| touched.is_none() || normal(t).dot(to).abs() > 0.2 * normal(t).length();
    let mut there = vec![false; w * h];
    now.iter().filter(|t| is_there(t)).for_each(|t| draw(t, &mut |i| there[i] = true));
    // By spot the triangle that was there, counted from 1.
    let mut gone = vec![0u32; w * h];
    list.iter().filter(|&&t| faces(&fine[t])).for_each(|&t| draw(&fine[t], &mut |i| gone[i] = t as u32 + 1));
    let round = |v: usize, n: usize, by: usize| v.saturating_sub(by)..(v + by + 1).min(n);
    for i in (0..w * h).filter(|&i| there[i]) {
        gone[i] = 0;
    }
    for (i, g) in gone.iter_mut().enumerate().filter(|g| *g.1 != 0) {
        let (x, y) = (i % w, i / w);
        if round(y, h, beside).any(|v| there[v * w..][round(x, w, beside)].contains(&true)) {
            *g = 0;
        }
    }
    if gone.iter().all(|g| *g == 0) {
        return Some(Vec::new());
    }
    // Where a square of `wide` spots is gone, the least that a thing as wide as that covers, whichever way it runs.
    let square: Vec<bool> = (0..w * h).map(|i| gone[i] != 0 && i % w + wide <= w && i / w + wide <= h && (0..wide).all(|v| gone[i + v * w..][..wide].iter().all(|g| *g != 0))).collect();
    let mut all = Vec::new();
    for i in 0..w * h {
        if gone[i] == 0 {
            continue;
        }
        let (mut todo, mut spot) = (vec![i], vec![std::mem::take(&mut gone[i])]);
        let (mut a, mut b, mut whole) = ([usize::MAX; 2], [0; 2], false);
        while let Some(k) = todo.pop() {
            let (x, y) = (k % w, k / w);
            whole |= square[k];
            (a, b) = ([a[0].min(x), a[1].min(y)], [b[0].max(x), b[1].max(y)]);
            for k in round(y, h, 1).flat_map(|v| round(x, w, 1).map(move |u| v * w + u)) {
                if gone[k] != 0 {
                    spot.push(std::mem::take(&mut gone[k]));
                    todo.push(k);
                }
            }
        }
        if whole && (b[0] - a[0]).max(b[1] - a[1]) + 1 >= ROW {
            all.extend(spot.into_iter().map(|t| t - 1));
        }
    }
    all.sort_unstable();
    all.dedup();
    Some(all)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gaps(fine: &[[Vec3; 3]], now: &[[Vec3; 3]], narrow: &[bool], pixel: f32, seen: f32) -> Vec<u32> {
        super::gaps(fine, now, narrow, pixel, seen, &Looks::default())
    }

    /// A ring 80 cm across, 6 cm wide, of 24 flat pieces, those from `open` on as narrow as a line.
    fn ring(open: usize) -> Vec<[Vec3; 3]> {
        let at = |i: usize, r: f32| {
            let (sin, cos) = (i as f32 / 24.0 * std::f32::consts::TAU).sin_cos();
            Vec3::new(cos * r, sin * r, 0.0)
        };
        let wide = |i: usize| if i < open { 0.06 } else { 0.0 };
        (0..24).flat_map(|i| {
            let [a, b, c, d] = [at(i, 0.4), at(i + 1, 0.4), at(i + 1, 0.4 + wide(i)), at(i, 0.4 + wide(i))];
            [[a, b, c], [a, c, d]]
        }).collect()
    }

    #[test]
    fn a_gap_is_found_where_one_sees_it() {
        let (whole, narrow) = (ring(24), [true; 48]);
        assert!(gaps(&whole, &whole, &narrow, 0.02, 0.5).is_empty());
        // Three pieces are gone, 30 cm of it: at 2 cm to a pixel one sees that, and which they were.
        let found = gaps(&whole, &ring(21), &narrow, 0.02, 0.5);
        assert!(!found.is_empty() && found.iter().all(|t| *t >= 42), "{found:?}");
        // From ten times as far it's a pixel and a half.
        assert!(gaps(&whole, &ring(21), &narrow, 0.2, 0.5).is_empty());
        // From here the ring is 1.2 pixels wide: seen, but less than two.
        assert!(!gaps(&whole, &ring(18), &narrow, 0.05, 1.0).is_empty());
        assert!(gaps(&whole, &ring(18), &narrow, 0.05, 2.0).is_empty());
        // What isn't narrow is another rule's.
        assert!(gaps(&whole, &ring(21), &[false; 48], 0.02, 0.5).is_empty());
    }

    /// From so near that the picture is too large, the check once said nothing at all.
    #[test]
    fn a_gap_is_found_from_very_near_too() {
        let (whole, narrow, looks) = (ring(24), [true; 48], Looks::default());
        // The first picture is small enough without what didn't move, the others aren't.
        for pixel in [3e-4, 2e-5, 1e-6, 0.0] {
            let found = super::gaps(&whole, &ring(21), &narrow, pixel, 0.5, &looks);
            assert!(!found.is_empty() && found.iter().all(|t| *t >= 42), "{pixel}: {found:?}");
        }
        let note = looks.note();
        assert!(looks.coarser.load(Relaxed) > 0 && looks.found.load(Relaxed) > 0, "{note}");
        // A ring that is whole, but lies a pixel beside its place, has no gap from there either.
        for pixel in [3e-4, 2e-5, 1e-6] {
            let beside: Vec<_> = whole.iter().map(|t| t.map(|p| p + Vec3::new(pixel, 0.0, 0.0))).collect();
            assert_eq!(gaps(&whole, &beside, &narrow, pixel, 0.5), [0u32; 0], "{pixel}");
        }
        // Nor does a wire that is far thinner than a coarse spot.
        let wire = |open: usize| -> Vec<[Vec3; 3]> {
            let at = |i: usize, y: f32| Vec3::new(i as f32, i as f32 * 0.37 + y, 0.0);
            (0..12).flat_map(|i| { let y = if i == open { 0.0 } else { 1e-4 }; [[at(i, 0.0), at(i + 1, 0.0), at(i + 1, y)], [at(i, 0.0), at(i + 1, y), at(i, y)]] }).collect()
        };
        let shifted: Vec<_> = wire(99).iter().map(|t| t.map(|p| p + Vec3::new(0.0, 1e-5, 0.0))).collect();
        assert_eq!(gaps(&wire(99), &shifted, &[true; 24], 1e-5, 0.5), [0u32; 0]);
        let found = gaps(&wire(99), &wire(7), &[true; 24], 1e-5, 0.5);
        assert!(found.contains(&14) || found.contains(&15), "{found:?}");
    }

    /// A step without any error has pixels without any width, and its picture has no end. Such a step only moves points
    /// along a plank that stays where it is, so there is no gap to find, and the cook must not stop on it.
    #[test]
    fn a_step_without_error_has_no_gaps() {
        // Six pieces in a row, 6 cm wide. Then the points between them slide along it.
        let plank = |slid: f32| -> Vec<[Vec3; 3]> {
            let at = |i: usize, y: f32| Vec3::new(i as f32 + if i.is_multiple_of(6) { 0.0 } else { slid }, y, 0.0);
            (0..6).flat_map(|i| [[at(i, 0.0), at(i + 1, 0.0), at(i + 1, 0.06)], [at(i, 0.0), at(i + 1, 0.06), at(i, 0.06)]]).collect()
        };
        for pixel in [0.0, f32::MIN_POSITIVE, 1e-12] {
            assert_eq!(gaps(&plank(0.0), &plank(0.5), &[true; 12], pixel, 0.5), [0u32; 0], "{pixel}");
        }
    }
}
