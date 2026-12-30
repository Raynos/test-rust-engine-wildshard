//! A plain body for an island far away. A step that strays far leaves flakes of a rock, or nothing. Then all of its points move onto a
//! few of its own: the lowest one, some on its rim and those farthest from them. A slide between two shapes needs just such ends,
//! so the body stays whole on the way there too. How much of it is left is told by its outline from all sides, never by whether some
//! triangle is near: the crown of a tree on it would be enough for that.

use glam::DVec3;
use rustc_hash::FxHashSet;

/// So much of its outline a named body keeps, from its worst side.
pub const LEAST: f64 = 0.6;
/// So much a stand-in shows, if there is room for it.
pub const GOOD: f64 = 0.75;
/// It may stand out by this much of its first outline.
const OUT: f64 = 0.2;
/// Looked at from both ends of four lines.
const SIDES: usize = 8;
/// Cells of an outline each way.
const CELLS: usize = 48;
/// The most points of a stand-in, besides those that other groups hold.
const POINTS: usize = 24;

/// The box round some triangles.
pub fn bounds(tris: &[[DVec3; 3]]) -> (DVec3, DVec3) {
    tris.iter().flatten().fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), p| (a.min(*p), b.max(*p)))
}

/// What one sees of these triangles from each side, in cells of a square round the box. Faces that look away aren't drawn, so they don't count.
pub fn outline(tris: &[[DVec3; 3]], (lo, hi): (DVec3, DVec3)) -> Vec<bool> {
    let (middle, size) = ((lo + hi) / 2.0, hi - lo);
    let cell = size.x.hypot(size.z).max(size.y).max(1e-9) / (CELLS - 2) as f64;
    let mut out = vec![false; SIDES * CELLS * CELLS];
    for (side, out) in out.chunks_mut(CELLS * CELLS).enumerate() {
        let (sin, cos) = (side as f64 / SIDES as f64 * std::f64::consts::TAU).sin_cos();
        let flat = |p: DVec3| {
            let q = (p - middle) / cell;
            [q.x * cos + q.z * sin + CELLS as f64 / 2.0, q.y + CELLS as f64 / 2.0]
        };
        for t in tris {
            let [a, b, c] = t.map(flat);
            let area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
            if area <= 1e-9 {
                continue;
            }
            let [from, to] = [f64::min as fn(f64, f64) -> f64, f64::max].map(|f| [0, 1].map(|k| f(f(a[k], b[k]), c[k]).clamp(0.0, CELLS as f64) as usize));
            for y in from[1]..(to[1] + 1).min(CELLS) {
                for x in from[0]..(to[0] + 1).min(CELLS) {
                    let p = [x as f64 + 0.5, y as f64 + 0.5];
                    let left = |a: [f64; 2], b: [f64; 2]| (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0.0;
                    out[y * CELLS + x] |= left(a, b) && left(b, c) && left(c, a);
                }
            }
        }
    }
    out
}

/// How much of the first outline the second still covers, from the worst side, and how much it stands out by, over all. A side from which
/// next to nothing was seen doesn't count.
pub fn left(was: &[bool], is: &[bool]) -> (f64, f64) {
    let count = |l: &mut dyn Iterator<Item = bool>| l.filter(|b| *b).count() as f64;
    let sides = || was.chunks(CELLS * CELLS).zip(is.chunks(CELLS * CELLS));
    let most = sides().map(|(w, _)| count(&mut w.iter().copied())).fold(0.0, f64::max);
    let (mut least, mut all, mut out) = (1.0f64, 0.0, 0.0);
    for (w, i) in sides() {
        let seen = count(&mut w.iter().copied());
        all += seen;
        out += count(&mut w.iter().zip(i).map(|(w, i)| *i && !*w));
        if seen > 0.02 * most {
            least = least.min(count(&mut w.iter().zip(i).map(|(w, i)| *i && *w)) / seen);
        }
    }
    (least, out / f64::max(all, 1.0))
}

/// The triangles that are left when each point goes where `to` says, each once.
fn folded(tris: &[[u32; 3]], to: &[u32]) -> Vec<[u32; 3]> {
    let mut seen = FxHashSet::default();
    let ends = tris.iter().map(|t| t.map(|v| to[v as usize])).filter(|[a, b, c]| a != b && b != c && c != a);
    let turned = |[a, b, c]: [u32; 3]| if a < b && a < c { [a, b, c] } else if b < c { [b, c, a] } else { [c, a, b] };
    ends.map(turned).filter(|t| seen.insert(*t)).collect()
}

/// Where each point of a body goes, onto itself or another, so that the fewest triangles still show `good` of it, or `LEAST` if that can't be had.
/// `fixed` points stay where they are, since other groups use them. None if no few points do.
pub fn stand_in(points: &[DVec3], tris: &[[u32; 3]], fixed: &[bool], good: f64) -> Option<Vec<u32>> {
    if points.is_empty() {
        return None;
    }
    let shape = |l: &[[u32; 3]]| -> Vec<[DVec3; 3]> { l.iter().map(|t| t.map(|v| points[v as usize])).collect() };
    let whole = shape(tris);
    let around = bounds(&whole);
    let (was, middle) = (outline(&whole, around), (around.0 + around.1) / 2.0);
    let mut heights: Vec<f64> = points.iter().map(|p| p.y).collect();
    heights.sort_by(f64::total_cmp);
    let rim = heights[heights.len() * 2 / 5];
    let most = |of: &dyn Fn(usize) -> f64| (0..points.len()).max_by(|&a, &b| of(a).total_cmp(&of(b)).then(b.cmp(&a)));
    let stays: Vec<usize> = (0..points.len()).filter(|&p| fixed[p]).collect();
    let mut best: Option<(bool, usize, Vec<u32>)> = None;
    for corners in [0, 4, 5, 6] {
        let mut own = stays.clone();
        let mut add = |p: Option<usize>| if let Some(p) = p.filter(|p| !own.contains(p)) { own.push(p) };
        add(most(&|p| -points[p].y));
        for k in 0..corners {
            let (sin, cos) = (k as f64 / corners as f64 * std::f64::consts::TAU).sin_cos();
            add(most(&|p| if points[p].y >= rim { (points[p] - middle).dot(DVec3::new(cos, 0.0, sin)) } else { f64::NEG_INFINITY }));
        }
        while own.len() < (stays.len() + POINTS).min(points.len()) {
            if own.len() >= stays.len() + 4 {
                let (to, left_over) = settle(points, tris, &own, &stays);
                let is_least = best.as_ref().is_none_or(|b| !b.0 || left_over.len() < b.1);
                if !left_over.is_empty() && is_least {
                    let (share, out) = left(&was, &outline(&shape(&left_over), around));
                    let is_good = share >= good;
                    if out <= OUT && share >= LEAST && best.as_ref().is_none_or(|b| (is_good, b.1) > (b.0, left_over.len())) {
                        best = Some((is_good, left_over.len(), to));
                    }
                    if is_good && out <= OUT {
                        break;
                    }
                }
            }
            let off = |p: usize| own.iter().map(|&o| points[o].distance_squared(points[p])).fold(f64::INFINITY, f64::min);
            let next = most(&off).filter(|&p| off(p) > 0.0);
            let Some(next) = next else { break };
            own.push(next);
        }
    }
    best.map(|b| b.2)
}

/// Each point goes onto the nearest of `own`. One that ends in no triangle is none of them any more: nothing may slide to where nothing is.
fn settle(points: &[DVec3], tris: &[[u32; 3]], own: &[usize], stays: &[usize]) -> (Vec<u32>, Vec<[u32; 3]>) {
    let mut own = own.to_vec();
    loop {
        let near = |p: &DVec3| own.iter().copied().min_by(|&a, &b| points[a].distance_squared(*p).total_cmp(&points[b].distance_squared(*p)).then(a.cmp(&b)));
        let mut to: Vec<u32> = points.iter().map(|p| near(p).unwrap_or(0) as u32).collect();
        stays.iter().for_each(|&p| to[p] = p as u32);
        let kept = folded(tris, &to);
        let used: FxHashSet<u32> = kept.iter().flatten().copied().collect();
        let before = own.len();
        own.retain(|p| used.contains(&(*p as u32)) || stays.contains(p));
        if own.len() == before || own.is_empty() {
            return (to, kept);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An island: a round top, `rings` rings that get narrower on the way down, and a point at the end. Rough, so that no two edges are in line.
    fn island(around: u32, rings: u32) -> (Vec<DVec3>, Vec<[u32; 3]>) {
        let mut points = vec![DVec3::new(0.0, 6.0, 0.0)];
        for r in 0..rings {
            for k in 0..around {
                let rough = 1.0 + ((r * 7 + k * 5) % 11) as f64 * 0.02;
                let (sin, cos) = (k as f64 / around as f64 * std::f64::consts::TAU).sin_cos();
                let wide = 20.0 * (1.0 - r as f64 / rings as f64) * rough;
                points.push(DVec3::new(cos * wide, -25.0 * r as f64 / rings as f64, sin * wide));
            }
        }
        points.push(DVec3::new(1.0, -26.0, 0.5));
        let end = points.len() as u32 - 1;
        let at = |r: u32, k: u32| 1 + r * around + k % around;
        let mut tris = vec![];
        for k in 0..around {
            tris.push([0, at(0, k + 1), at(0, k)]);
            tris.push([end, at(rings - 1, k), at(rings - 1, k + 1)]);
            for r in 0..rings - 1 {
                tris.extend([[at(r, k), at(r, k + 1), at(r + 1, k)], [at(r, k + 1), at(r + 1, k + 1), at(r + 1, k)]]);
            }
        }
        (points, tris)
    }
    fn shape(points: &[DVec3], tris: &[[u32; 3]]) -> Vec<[DVec3; 3]> {
        tris.iter().map(|t| t.map(|v| points[v as usize])).collect()
    }

    #[test]
    fn a_few_points_stand_for_an_island_from_all_sides() {
        let (points, tris) = island(16, 7);
        let whole = shape(&points, &tris);
        let was = outline(&whole, bounds(&whole));
        assert_eq!(left(&was, &was), (1.0, 0.0));
        for good in [LEAST, GOOD] {
            let to = stand_in(&points, &tris, &vec![false; points.len()], good).unwrap();
            // Nobody is sent on from where they go.
            assert!(to.iter().all(|&t| to[t as usize] == t));
            let made = folded(&tris, &to);
            let used: FxHashSet<u32> = made.iter().flatten().copied().collect();
            assert!(to.iter().all(|t| used.contains(t)), "a point goes where no triangle is");
            let (share, out) = left(&was, &outline(&shape(&points, &made), bounds(&whole)));
            println!("LOOK {} triangles of {} show {share:.2} of it from the worst side and stand out by {out:.2}", made.len(), tris.len());
            assert!(share >= good && out <= OUT && made.len() <= 24);
        }
    }

    #[test]
    fn what_other_groups_hold_stays() {
        let (points, tris) = island(16, 7);
        let fixed: Vec<bool> = (0..points.len()).map(|p| p % 23 == 3).collect();
        let to = stand_in(&points, &tris, &fixed, GOOD).unwrap();
        assert!((0..points.len()).filter(|&p| fixed[p]).all(|p| to[p] == p as u32));
    }

    /// The cook once said that a rock stays, since a tree stood where it had been.
    #[test]
    fn a_crown_on_top_and_a_few_flakes_are_no_island() {
        let (points, tris) = island(16, 7);
        let whole = shape(&points, &tris);
        let was = outline(&whole, bounds(&whole));
        assert_eq!(left(&was, &outline(&[], bounds(&whole))).0, 0.0);
        let flakes: Vec<_> = whole.iter().copied().step_by(40).collect();
        assert!(left(&was, &outline(&flakes, bounds(&whole))).0 < 0.2);
    }

    /// A face that looks away isn't drawn, so a body turned inside out is no body.
    #[test]
    fn half_a_body_is_seen_from_one_side_alone() {
        let (points, tris) = island(16, 7);
        let whole = shape(&points, &tris);
        let was = outline(&whole, bounds(&whole));
        let half: Vec<_> = whole.iter().copied().filter(|t| t.iter().map(|p| p.x).sum::<f64>() > 0.0).collect();
        assert!(left(&was, &outline(&half, bounds(&whole))).0 < 0.1);
    }
}
