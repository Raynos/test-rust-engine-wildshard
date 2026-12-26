//! Gaps in narrow things: a ring that opens is as near to its first shape as one that doesn't, since what bridges the gap
//! is a line. But a line isn't drawn.

use glam::{UVec2, Vec2, Vec3};
use rayon::prelude::*;
use std::ops::Range;
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

/// How far round a spot something must be drawn, in half pixels: an outline may lie 1.7 pixels beside its place.
const ROUND: usize = 4;
/// So many missing spots in a row are a gap.
const ROW: usize = 3;
/// In a model that stands once or a few times nothing may be gone that is this wide and this long, in pixels.
const OPEN: [f32; 2] = [0.7, 8.0];
/// And of what was drawn within `ROUND` so much has to be left there, as the sheet of models asks. A beam that has become a
/// sliver leaves a dot here and there: no gap between two of them is long, yet the beam is gone.
const LEFT: f32 = 1.0 / 3.0;
/// A picture with more spots than this costs more than it can show.
const LARGEST: usize = 1 << 24;

/// How often a cook looked for gaps, for its report. Nothing in a file depends on it.
#[derive(Debug, Default)]
pub struct Looks {
    all: AtomicU64,
    large: AtomicU64,
    coarser: AtomicU64,
    found: AtomicU64,
}
impl Looks {
    /// Whether a gap was found where one picture is too large: a check without that look says nothing there.
    pub fn too_near(&self) -> bool {
        self.found.load(Relaxed) > 0
    }
    pub fn note(&self) -> String {
        let [all, large, coarser, found] = [&self.all, &self.large, &self.coarser, &self.found].map(|n| n.load(Relaxed));
        format!("gaps in narrow things: {all} looks, {large} of them from too near for one picture: {coarser} of these coarser at first, {found} with a gap; none skipped")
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
    let mut all: Vec<u32> = SIDES.into_par_iter().flat_map_iter(|to| from_side(Vec3::from_array(to).normalize(), fine, now, &list, pixel / 2.0, spots(seen), 0.0, 0.0, looks)).collect();
    all.sort_unstable();
    all.dedup();
    all
}

/// How many spots of half a pixel something so many pixels wide covers at least, whichever way it runs.
fn spots(pixels: f32) -> usize {
    (pixels * std::f32::consts::SQRT_2).ceil() as usize
}

/// Whether anything is gone, narrow or not, that one sees from `pixel` on: see `OPEN`.
pub fn open(fine: &[[Vec3; 3]], now: &[[Vec3; 3]], pixel: f32, looks: &Looks) -> bool {
    let list: Vec<usize> = (0..fine.len()).filter(|&t| fine[t] != now[t]).collect();
    let side = |to: &[f32; 3]| !from_side(Vec3::from_array(*to).normalize(), fine, now, &list, pixel / 2.0, spots(OPEN[0]), 2.0 * OPEN[1], LEFT, looks).is_empty();
    !list.is_empty() && SIDES.par_iter().any(side)
}

#[allow(clippy::too_many_arguments)]
fn from_side(to: Vec3, fine: &[[Vec3; 3]], now: &[[Vec3; 3]], list: &[usize], sample: f32, wide: usize, long: f32, left: f32, looks: &Looks) -> Vec<u32> {
    looks.all.fetch_add(1, Relaxed);
    let look = |list: &[usize], how: Look| look(to, fine, now, list, how);
    let full = Look { sample, wide, long, left, round: ROUND, touched: None };
    if let Some(found) = look(list, full) {
        return found;
    }
    // Too large a picture. What didn't move has no gap, and without it the picture is often small enough.
    let moved: Vec<usize> = list.iter().copied().filter(|&t| fine[t] != now[t]).collect();
    if let Some(found) = look(&moved, full) {
        return found;
    }
    looks.large.fetch_add(1, Relaxed);
    let note = |found: Vec<u32>| {
        looks.found.fetch_add(!found.is_empty() as u64, Relaxed);
        found
    };
    // Nor can one open where a triangle is still there and lies as near as the look forgives: every point of it went no
    // further than its corners. Those are nearly all, and the few others make a small picture.
    let thin = 0.1 * sample;
    let moved: Vec<usize> = moved.into_iter().filter(|&t| !is_there(&now[t], thin) || (0..3).any(|k| fine[t][k].distance(now[t][k]) > ROUND as f32 * sample)).collect();
    if moved.is_empty() {
        return Vec::new();
    }
    if let Some(found) = look(&moved, full) {
        return note(found);
    }
    // Else as finely as fits. Whatever a triangle touches counts there, or something narrow would fall between the spots.
    looks.coarser.fetch_add(1, Relaxed);
    let (lo, hi) = bounds(to, fine, &moved);
    let mut coarse = sample.max((hi - lo).max_element() / LARGEST as f32).max(f32::MIN_POSITIVE);
    let found = loop {
        let as_coarse = |spots: usize| ((spots as f32 * sample / coarse).ceil() as usize).max(1);
        if let Some(found) = look(&moved, Look { sample: coarse, wide: as_coarse(wide), long: long * sample / coarse, left, round: as_coarse(ROUND), touched: Some(thin) }) {
            break found;
        }
        coarse *= 1.1;
    };
    if found.is_empty() {
        return found;
    }
    // Once more at full fineness, there alone. If even that is too large, the points stay.
    let there: Vec<usize> = found.iter().map(|&t| t as usize).collect();
    note(look(&there, full).unwrap_or(found))
}

/// What the picture of these triangles spans from that side.
fn bounds(to: Vec3, fine: &[[Vec3; 3]], list: &[usize]) -> (Vec2, Vec2) {
    let (right, up) = to.any_orthonormal_pair();
    list.iter().flat_map(|&t| fine[t]).map(|p| Vec2::new(p.dot(right), p.dot(up))).fold((Vec2::MAX, Vec2::MIN), |r, p| (r.0.min(p), r.1.max(p)))
}

fn normal(t: &[Vec3; 3]) -> Vec3 {
    (t[1] - t[0]).cross(t[2] - t[0])
}

/// What has shrunk to a line isn't there, however coarse the spots of a picture are.
fn is_there(t: &[Vec3; 3], thin: f32) -> bool {
    let longest = (0..3).map(|k| t[k].distance(t[(k + 1) % 3])).fold(0.0, f32::max);
    normal(t).length() > thin * longest
}

/// `sample`: how wide a spot is. `wide`, `long` and `round` are in spots, `long` from corner to corner. `left`: the share of
/// what was drawn within `round` that has to be there still, or with 0 any spot of it. `touched`: a triangle covers every spot that it
/// touches, instead of those whose middle it covers, and is there at all if it is wider than this.
#[derive(Clone, Copy)]
struct Look {
    sample: f32,
    wide: usize,
    long: f32,
    left: f32,
    round: usize,
    touched: Option<f32>,
}

/// Row by row the spots of a picture whose middle the triangle covers, or that it touches. A triangle seen from very near
/// is as large as the picture, so nothing here goes spot by spot.
fn rows(q: [Vec2; 3], touched: bool, [w, h]: [usize; 2], mut put: impl FnMut(usize, Range<usize>)) {
    let mut area = (q[1] - q[0]).perp_dot(q[2] - q[0]);
    if !touched && area.abs() < 1e-6 {
        return;
    }
    let mut slack = [0.0; 3];
    if touched {
        // Seen on edge its area is nothing but rounding, and may be none.
        area = if area < 0.0 { -1.0 } else { 1.0 };
        slack = std::array::from_fn(|k| (q[(k + 1) % 3] - q[k]).abs().element_sum() / 2.0);
    }
    let covers = |x: usize, y: usize| {
        let c = Vec2::new(x as f32 + 0.5, y as f32 + 0.5);
        (0..3).all(|k| (q[(k + 1) % 3] - q[k]).perp_dot(c - q[k]) * area >= -slack[k])
    };
    let (a, b) = (q[0].min(q[1]).min(q[2]).max(Vec2::ZERO), q[0].max(q[1]).max(q[2]).ceil().max(Vec2::ZERO));
    let (first, last) = (a.x as usize, (b.x as usize).min(w));
    for y in a.y as usize..(b.y as usize).min(h) {
        // Where each side lets the row begin and end. Rounding may be a spot off, so the ends are looked at.
        let (mut from, mut to) = (first as f64, last as f64);
        for k in 0..3 {
            let side = (q[(k + 1) % 3] - q[k]).as_dvec2() * f64::from(area);
            let at_zero = side.x * (y as f64 + 0.5 - f64::from(q[k].y)) + side.y * f64::from(q[k].x) + f64::from(slack[k]);
            let end = at_zero / side.y - 0.5;
            if side.y > 0.0 {
                to = to.min(end.floor() + 1.0);
            } else if side.y < 0.0 {
                from = from.max(end.ceil());
            }
        }
        let (mut from, mut to) = ((from.max(first as f64) as usize).saturating_sub(1).max(first), (to.max(0.0) as usize + 1).min(last));
        while from < to && !covers(from, y) {
            from += 1;
        }
        while from < to && !covers(to - 1, y) {
            to -= 1;
        }
        if from < to {
            put(y, from..to);
        }
    }
}

/// None if the picture would be too large.
fn look(to: Vec3, fine: &[[Vec3; 3]], now: &[[Vec3; 3]], list: &[usize], how: Look) -> Option<Vec<u32>> {
    let Look { sample, wide, long, left, round: beside, touched } = how;
    let (right, up) = to.any_orthonormal_pair();
    let flat = |t: &[Vec3; 3]| t.map(|p| Vec2::new(p.dot(right), p.dot(up)) / sample);
    let (lo, hi) = list.iter().flat_map(|&t| flat(&fine[t])).fold((Vec2::MAX, Vec2::MIN), |r, p| (r.0.min(p), r.1.max(p)));
    let size = (hi - lo).ceil().as_uvec2().saturating_add(UVec2::splat(2 * ROUND as u32 + 1));
    let (w, h) = (size.x as usize, size.y as usize);
    if w.saturating_mul(h) > LARGEST {
        return None;
    }
    let draw = |t: &[Vec3; 3], put: &mut dyn FnMut(Range<usize>)| {
        rows(flat(t).map(|p| p - lo + ROUND as f32), touched.is_some(), [w, h], |y, x| put(y * w + x.start..y * w + x.end));
    };
    // What is seen on edge is looked at from another side.
    let faces = |t: &[Vec3; 3]| touched.is_none() || normal(t).dot(to).abs() > 0.2 * normal(t).length();
    // By spot the triangle that was there, counted from 1, and the stretches where one was. Nearly all of a large picture is
    // empty, so whatever follows goes by those.
    let (mut gone, mut runs) = (vec![0u32; w * h], Vec::new());
    list.iter().filter(|&&t| faces(&fine[t])).for_each(|&t| {
        draw(&fine[t], &mut |row| {
            gone[row.clone()].fill(t as u32 + 1);
            runs.push(row);
        });
    });
    if runs.is_empty() {
        return Some(Vec::new());
    }
    let mut there = vec![false; w * h];
    now.iter().filter(|t| touched.is_none_or(|thin| is_there(t, thin))).for_each(|t| draw(t, &mut |row| there[row].fill(true)));
    let round = |v: usize, n: usize, by: usize| v.saturating_sub(by)..(v + by + 1).min(n);
    if left > 0.0 {
        // How many spots of its row lie before each, in both pictures, so that a row of a square costs one difference.
        let before = |drawn: &dyn Fn(usize) -> bool| {
            let mut sums = vec![0u32; (w + 1) * h];
            for y in 0..h {
                for x in 0..w {
                    sums[y * (w + 1) + x + 1] = sums[y * (w + 1) + x] + drawn(y * w + x) as u32;
                }
            }
            sums
        };
        let (was, is) = (before(&|i| gone[i] != 0), before(&|i| there[i]));
        let around = |sums: &[u32], x: usize, y: usize| -> u32 {
            let across = round(x, w, beside);
            round(y, h, beside).map(|v| sums[v * (w + 1) + across.end] - sums[v * (w + 1) + across.start]).sum()
        };
        for i in runs.iter().cloned().flatten() {
            let (x, y) = (i % w, i / w);
            if around(&is, x, y) as f32 >= left * around(&was, x, y) as f32 {
                gone[i] = 0;
            }
        }
    } else {
        for i in runs.iter().cloned().flatten() {
            let (x, y) = (i % w, i / w);
            if gone[i] != 0 && (there[i] || round(y, h, beside).any(|v| there[v * w..][round(x, w, beside)].contains(&true))) {
                gone[i] = 0;
            }
        }
    }
    runs.retain(|run| gone[run.clone()].iter().any(|g| *g != 0));
    if runs.is_empty() {
        return Some(Vec::new());
    }
    // Where a square of `wide` spots is gone, the least that a thing as wide as that covers, whichever way it runs.
    let mut square = vec![false; w * h];
    for i in runs.iter().cloned().flatten() {
        square[i] = gone[i] != 0 && i % w + wide <= w && i / w + wide <= h && (0..wide).all(|v| gone[i + v * w..][..wide].iter().all(|g| *g != 0));
    }
    let mut all = Vec::new();
    for i in runs.into_iter().flatten() {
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
        let size = [0, 1].map(|k| b[k] - a[k] + 1);
        if whole && size[0].max(size[1]) >= ROW && (size[0] as f32).hypot(size[1] as f32) >= long {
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

    #[test]
    fn what_is_open_is_as_wide_and_as_long_as_one_sees() {
        let (whole, looks) = (ring(24), Looks::default());
        let is_open = |now: &[[Vec3; 3]], pixel| open(&whole, now, pixel, &looks);
        assert!(!is_open(&whole, 0.02));
        // 30 cm of a ring 6 cm wide: 15 by 3 pixels, then 10 by 2, then 6 by 1, which is too short.
        assert!(is_open(&ring(21), 0.02) && is_open(&ring(21), 0.03));
        assert!(!is_open(&ring(21), 0.05));
        // A half of the ring is long enough from far off, but there it's a third of a pixel wide.
        assert!(is_open(&ring(12), 0.06) && !is_open(&ring(12), 0.2));
        // Slivers a tenth as wide leave a dot here and there, and no long gap between them. Half as wide is still a ring.
        let slim = |part: f32| ring(24).into_iter().zip(ring(0)).map(|(t, line)| [0, 1, 2].map(|k| line[k].lerp(t[k], part))).collect::<Vec<_>>();
        assert!(is_open(&slim(0.1), 0.05) && !is_open(&slim(0.5), 0.05));
        // And from so near that the picture is too large.
        assert!(is_open(&ring(21), 1e-6) && !is_open(&whole, 1e-6));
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
        assert!(looks.large.load(Relaxed) >= looks.coarser.load(Relaxed) && looks.coarser.load(Relaxed) > 0 && looks.found.load(Relaxed) > 0, "{note}");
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

    #[test]
    fn a_row_holds_just_the_spots_that_the_triangle_covers() {
        let mut dice = 7u32;
        let mut roll = |most: f32| {
            dice = dice.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (dice >> 8) as f32 / (1 << 24) as f32 * most
        };
        let mut covered = 0;
        for n in 0..4000 {
            // Large ones, small ones, slivers, and such as reach out of the picture.
            let (large, thin) = ([90.0, 12.0, 2.0, 400.0][n % 4], if n % 3 == 0 { 0.02 } else { 1.0 });
            let at = Vec2::new(roll(60.0) - 10.0, roll(60.0) - 10.0);
            let q: [Vec2; 3] = std::array::from_fn(|_| at + Vec2::new((roll(large) - large / 2.0) * thin, roll(large) - large / 2.0));
            for touched in [false, true] {
                let mut row = vec![false; 50 * 40];
                rows(q, touched, [50, 40], |y, x| row[y * 50 + x.start..y * 50 + x.end].fill(true));
                let mut area = (q[1] - q[0]).perp_dot(q[2] - q[0]);
                if touched {
                    area = if area < 0.0 { -1.0 } else { 1.0 };
                }
                let (lo, hi) = (q[0].min(q[1]).min(q[2]), q[0].max(q[1]).max(q[2]));
                for (i, is) in row.into_iter().enumerate() {
                    let c = Vec2::new((i % 50) as f32 + 0.5, (i / 50) as f32 + 0.5);
                    let inside = (0..3).all(|k| {
                        let side = q[(k + 1) % 3] - q[k];
                        side.perp_dot(c - q[k]) * area >= if touched { -side.abs().element_sum() / 2.0 } else { 0.0 }
                    });
                    let in_box = c.cmpge(lo.floor()).all() && c.cmplt(hi.ceil()).all();
                    assert_eq!(is, inside && in_box, "{q:?} {touched} at {c}");
                    covered += is as usize;
                }
            }
        }
        assert!(covered > 100_000, "{covered}");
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
