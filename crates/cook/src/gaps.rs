//! Gaps in narrow things: a ring that opens is as near to its first shape as one that doesn't, since what bridges the gap
//! is a line. But a line isn't drawn.

use glam::{UVec2, Vec2, Vec3};
use rayon::prelude::*;

/// How far round a spot something must be drawn, in half pixels: an outline may lie 1.7 pixels beside its place.
const ROUND: usize = 4;
/// So many missing spots in a row are a gap.
const ROW: usize = 3;
/// A picture with more spots than this costs more than it can show.
const LARGEST: usize = 1 << 24;
const SIDES: [[f32; 3]; 9] =
    [[1., 0., 0.], [0., 1., 0.], [0., 0., 1.], [1., 1., 0.], [1., -1., 0.], [1., 0., 1.], [1., 0., -1.], [0., 1., 1.], [0., 1., -1.]];

/// Which of the `narrow` triangles can be seen from one of nine sides in `fine`, where nothing of `now` is drawn near by.
/// Triangle by triangle `now` is what `fine` has become. What is less than `seen` pixels wide is nobody's care, unless it lies
/// beside others, as a plank does in a roof.
pub fn gaps(fine: &[[Vec3; 3]], now: &[[Vec3; 3]], narrow: &[bool], pixel: f32, seen: f32) -> Vec<u32> {
    let list: Vec<usize> = (0..fine.len()).filter(|&t| narrow[t]).collect();
    if list.iter().all(|&t| fine[t] == now[t]) {
        return Vec::new();
    }
    let mut all: Vec<u32> = SIDES.into_par_iter().flat_map_iter(|to| from_side(Vec3::from_array(to).normalize(), fine, now, &list, pixel / 2.0, (seen * std::f32::consts::SQRT_2).ceil() as usize)).collect();
    all.sort_unstable();
    all.dedup();
    all
}

/// Where in a row of the picture a triangle can cover anything, and a little more: whoever asks looks at each spot anyway. A cable
/// that hangs aslant covers next to nothing of its own rectangle, and a few hundred of them were looked at for minutes.
fn span(q: &[Vec2; 3], area: f32, y: usize) -> (usize, usize) {
    let (mut from, mut to) = (0.0f64, f64::MAX);
    for k in 0..3 {
        let e = q[(k + 1) % 3] - q[k];
        if e.y == 0.0 {
            continue;
        }
        let slope = f64::from(e.x) / f64::from(e.y);
        // (what is left out may not be covered however the numbers of the look itself are rounded)
        let (at, spare) = (f64::from(q[k].x) + slope * (y as f64 + 0.5 - f64::from(q[k].y)), 2.0 + slope.abs() * 0.01);
        if e.y * area < 0.0 {
            from = from.max(at - spare);
        } else {
            to = to.min(at + spare);
        }
    }
    (from as usize, to.ceil().max(0.0) as usize)
}

fn from_side(to: Vec3, fine: &[[Vec3; 3]], now: &[[Vec3; 3]], list: &[usize], sample: f32, wide: usize) -> Vec<u32> {
    let (right, up) = to.any_orthonormal_pair();
    let flat = |t: &[Vec3; 3]| t.map(|p| Vec2::new(p.dot(right), p.dot(up)) / sample);
    let (lo, hi) = list.iter().flat_map(|&t| flat(&fine[t])).fold((Vec2::MAX, Vec2::MIN), |r, p| (r.0.min(p), r.1.max(p)));
    let size = (hi - lo).ceil().as_uvec2().saturating_add(UVec2::splat(2 * ROUND as u32 + 1));
    let (w, h) = (size.x as usize, size.y as usize);
    if w.saturating_mul(h) > LARGEST {
        return Vec::new();
    }
    // Every spot of the picture whose middle the triangle covers.
    let draw = |t: &[Vec3; 3], rows: &[(usize, usize)], put: &mut dyn FnMut(usize)| {
        let q = flat(t).map(|p| p - lo + ROUND as f32);
        let area = (q[1] - q[0]).perp_dot(q[2] - q[0]);
        if area.abs() < 1e-6 {
            return;
        }
        let (a, b) = (q[0].min(q[1]).min(q[2]).max(Vec2::ZERO), q[0].max(q[1]).max(q[2]).ceil().max(Vec2::ZERO));
        for (y, row) in rows.iter().enumerate().take(b.y as usize).skip(a.y as usize) {
            let (from, to) = span(&q, area, y);
            for x in from.max(a.x as usize).max(row.0)..to.min(b.x as usize).min(row.1) {
                let c = Vec2::new(x as f32 + 0.5, y as f32 + 0.5);
                if (0..3).all(|k| (q[(k + 1) % 3] - q[k]).perp_dot(c - q[k]) * area >= 0.0) {
                    put(y * w + x);
                }
            }
        }
    };
    let all_of = vec![(0, w); h];
    // By spot the triangle that was there, counted from 1.
    let mut gone = vec![0u32; w * h];
    list.iter().for_each(|&t| draw(&fine[t], &all_of, &mut |i| gone[i] = t as u32 + 1));
    let round = |v: usize, n: usize, by: usize| v.saturating_sub(by)..(v + by + 1).min(n);
    // Of what is there now only that counts which lies beside such a spot, and a house has walls of millions of spots.
    let own: Vec<(usize, usize)> = gone.chunks_exact(w).map(|r| {
        r.iter().position(|g| *g != 0).map_or((w, 0), |a| (a.saturating_sub(ROUND), (r.iter().rposition(|g| *g != 0).unwrap_or(a) + ROUND + 1).min(w)))
    }).collect();
    let beside: Vec<(usize, usize)> = (0..h).map(|y| own[round(y, h, ROUND)].iter().fold((w, 0), |r, o| (r.0.min(o.0), r.1.max(o.1)))).collect();
    let mut there = vec![false; w * h];
    now.iter().for_each(|t| draw(t, &beside, &mut |i| there[i] = true));
    for i in (0..w * h).filter(|&i| there[i]) {
        gone[i] = 0;
    }
    for (i, g) in gone.iter_mut().enumerate().filter(|g| *g.1 != 0) {
        let (x, y) = (i % w, i / w);
        if round(y, h, ROUND).any(|v| there[v * w..][round(x, w, ROUND)].contains(&true)) {
            *g = 0;
        }
    }
    if gone.iter().all(|g| *g == 0) {
        return Vec::new();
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
    all
}

#[cfg(test)]
mod tests {
    use super::*;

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

    /// A step without any error has pixels without any width, and its picture has no end. Such a step only moves points
    /// along a plank that stays where it is, so there is no gap to find, and the cook must not stop on it.
    #[test]
    fn a_row_is_looked_at_wherever_the_triangle_covers_it() {
        let mut n = 7u32;
        let mut next = |most: f32| {
            n = n.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (n >> 8) as f32 / (1 << 24) as f32 * most
        };
        let mut seen = 0;
        for i in 0..3_000 {
            let first = Vec2::new(next(90.0), next(90.0));
            // Every other one is a sliver, as cables are.
            let last = if i % 2 == 0 { first + Vec2::new(next(0.4), next(0.4)) } else { Vec2::new(next(90.0), next(90.0)) };
            let q = [first, Vec2::new(next(90.0), next(90.0)), last];
            let area = (q[1] - q[0]).perp_dot(q[2] - q[0]);
            if area.abs() < 1e-6 {
                continue;
            }
            for y in 0..90 {
                let (from, to) = span(&q, area, y);
                for x in 0..90 {
                    let c = Vec2::new(x as f32 + 0.5, y as f32 + 0.5);
                    if (0..3).all(|k| (q[(k + 1) % 3] - q[k]).perp_dot(c - q[k]) * area >= 0.0) {
                        assert!((from..to).contains(&x), "{q:?}, row {y}: {x} isn't in {from}..{to}");
                        seen += 1;
                    }
                }
            }
        }
        assert!(seen > 100_000, "{seen}");
    }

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
