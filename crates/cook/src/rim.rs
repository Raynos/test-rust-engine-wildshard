//! The outline along the two lines that a zone's shape keeps to: the cell's border, and the line where the road ring
//! begins. Each side of a line gets simpler in groups of its own, and what a group sees depends on how everything else
//! was grouped. So the two sides may end at different heights, by up to the step's error each. Mostly a face closes that.
//! Where the proof sees the sky through it, the outline is held there and the zone is cooked again: every place of the
//! finest outline has a number that says how far off the outline would be without it, and those that matter more than
//! the step allows stay, on both sides and whatever the grouping. Then the whole line is held and not just the gap: any
//! place that is held changes the groups round it, and a gap would open at the next one. It costs 5% more triangles at 2 m
//! of error and 40% at 8 m, so a zone whose lines are shut from the start pays nothing.

use crate::mesh::{Mesh, key_pos, pos_key};
use crate::prove::Gap;
use crate::simplify::Squares;
use rustc_hash::FxHashMap;
use std::collections::{BTreeMap, BTreeSet};

/// Along the line, and up.
pub type Place = (i64, i64);

/// The highest way along a line, out of the edges that lie on it: places from one end to the other. Where it jumps
/// there are two above one another.
pub fn way(edges: &BTreeSet<(Place, Place)>) -> Vec<Place> {
    // Between two neighbouring ends of edges the highest edge is the way.
    let cuts: Vec<i64> = edges.iter().flat_map(|e| [e.0.0, e.1.0]).collect::<BTreeSet<_>>().into_iter().collect();
    let mut by_cut: BTreeMap<i64, Vec<(Place, Place)>> = BTreeMap::new();
    for e in edges {
        let from = cuts.partition_point(|c| *c < e.0.0);
        for c in cuts[from..].iter().take_while(|c| **c < e.1.0) {
            by_cut.entry(*c).or_default().push(*e);
        }
    }
    let y = |e: &(Place, Place), x: f64| e.0.1 as f64 + (e.1.1 - e.0.1) as f64 * (x - e.0.0 as f64) / (e.1.0 - e.0.0) as f64;
    let mut out: Vec<Place> = vec![];
    let mut last: Option<(Place, Place)> = None;
    for w in cuts.windows(2) {
        let Some(list) = by_cut.get(&w[0]) else { last = None; continue };
        let mid = (w[0] + w[1]) as f64 / 2.0;
        let best = *list.iter().max_by(|a, b| y(a, mid).total_cmp(&y(b, mid))).unwrap();
        if last != Some(best) {
            // Only true corners count: where one edge passes under another there is no place to hold.
            for p in last.iter().map(|l| l.1).chain([best.0]) {
                if out.last() != Some(&p) {
                    out.push(p);
                }
            }
        }
        last = Some(best);
    }
    out.extend(last.map(|l| l.1));
    out.sort_by_key(|p| p.0);
    out.dedup();
    out
}
/// How much each place of a way matters: the way without it would be off by so much. Never more than the place that
/// parted its stretch, so all that matter more than some bound are a way that is off by no more than it.
pub fn matter(way: &[Place]) -> Vec<f64> {
    let mut out = vec![0.0; way.len()];
    if way.is_empty() {
        return out;
    }
    let n = way.len() - 1;
    (out[0], out[n]) = (f64::INFINITY, f64::INFINITY);
    let mut todo = vec![(0, n, f64::INFINITY)];
    while let Some((a, b, most)) = todo.pop() {
        if b < a + 2 {
            continue;
        }
        let (p, q) = (way[a], way[b]);
        let off = |k: usize| {
            let r = way[k];
            let up = if q.0 == p.0 { 0.0 } else { (r.1 - p.1) as f64 - (q.1 - p.1) as f64 * (r.0 - p.0) as f64 / (q.0 - p.0) as f64 };
            if q.0 == p.0 { (r.1 - p.1).abs().min((r.1 - q.1).abs()) as f64 } else { up.abs() }
        };
        let k = (a + 1..b).max_by(|&i, &j| off(i).total_cmp(&off(j)).then(j.cmp(&i))).unwrap();
        let m = off(k).min(most);
        out[k] = m;
        todo.extend([(a, k, m), (k, b, m)]);
    }
    out
}


/// The edges of these triangles that lie on a line: of what is to one side of it, then of the other.
fn sides(tris: impl Iterator<Item = [[u32; 3]; 3]>, axis: usize, line: u32, along: [u32; 2]) -> [BTreeSet<(Place, Place)>; 2] {
    let mut edges = [BTreeSet::new(), BTreeSet::new()];
    for p in tris {
        let place = |k: usize| (p[k][2 - axis] as i64, p[k][1] as i64);
        let within = |k: usize| p[k][axis] == line && along[0] <= p[k][2 - axis] && p[k][2 - axis] <= along[1];
        for k in 0..3 {
            let (a, b, c) = (k, (k + 1) % 3, (k + 2) % 3);
            if within(a) && within(b) && p[c][axis] != line && place(a).0 != place(b).0 {
                let (a, b) = (place(a), place(b));
                edges[(p[c][axis] > line) as usize].insert((a.min(b), a.max(b)));
            }
        }
    }
    edges
}

/// The triangles that lie on the line itself, by the side they face: that before it, then that behind it. `sides` leaves them
/// out, since they are on neither side.
fn walls(tris: impl Iterator<Item = [[u32; 3]; 3]>, axis: usize, line: u32) -> [Vec<[Place; 3]>; 2] {
    let mut out = [vec![], vec![]];
    for p in tris.filter(|p| p.iter().all(|p| p[axis] == line)) {
        let [a, b, c] = p.map(|p| p.map(|v| v as i64));
        let [u, v] = [b, c].map(|q| [0, 1, 2].map(|k| q[k] - a[k]));
        let faces = u[(axis + 1) % 3] * v[(axis + 2) % 3] - u[(axis + 2) % 3] * v[(axis + 1) % 3];
        if faces != 0 {
            out[(faces > 0) as usize].push(p.map(|p| (p[2 - axis] as i64, p[1] as i64)));
        }
    }
    out
}

/// How much between two heights these walls leave open at a place along the line, in grid steps.
fn left_open(walls: &[[Place; 3]], x: i64, low: f64, high: f64) -> f64 {
    let mut spans: Vec<(f64, f64)> = vec![];
    for t in walls {
        let (mut from, mut to) = (f64::MAX, f64::MIN);
        for (a, b) in [(t[0], t[1]), (t[1], t[2]), (t[2], t[0])] {
            let (a, b) = (a.min(b), a.max(b));
            if a.0 == x && b.0 == x {
                (from, to) = (from.min(a.1 as f64), to.max(b.1 as f64));
            } else if a.0 <= x && x <= b.0 {
                let y = a.1 as f64 + (b.1 - a.1) as f64 * (x - a.0) as f64 / (b.0 - a.0) as f64;
                (from, to) = (from.min(y), to.max(y));
            }
        }
        spans.push((from.max(low), to.min(high)));
    }
    spans.retain(|s| s.0 < s.1);
    spans.sort_by(|a, b| a.0.total_cmp(&b.0));
    let (mut open, mut end) = (0.0, low);
    for (from, to) in spans {
        open += (from - end).max(0.0);
        end = end.max(to);
    }
    open + (high - end).max(0.0)
}

/// Whether walls on the line cover all there is between its two sides from one place along it to another. A window or a slit
/// anywhere, or a wall that faces the higher side, and it is open.
fn shut(walls: &[Vec<[Place; 3]>; 2], now: &[Top; 2], from: i64, to: i64) -> bool {
    /// Grid steps: where a side meets a wall's long edge between two of its points, both are rounded.
    const HAIR: f64 = 2.0;
    let ends = walls.iter().flatten().flatten().map(|p| p.0).chain(now.iter().flat_map(|t| t.highest.iter().flat_map(|s| [s.0, s.1])));
    let mut at: Vec<i64> = ends.filter(|x| from < *x && *x < to).chain([from, to]).collect();
    at.sort_unstable();
    at.dedup();
    // Asked between the places where an edge or a wall begins or ends. At such a place itself a height may jump, and a gap without
    // width is none.
    at.windows(2).flat_map(|w| [1, 2, 3].map(|k| w[0] + (w[1] - w[0]) * k / 4)).all(|x| match [now[0].height(x, true), now[1].height(x, true)] {
        [Some(a), Some(b)] => left_open(&walls[(b < a) as usize], x, a.min(b), a.max(b)) <= HAIR,
        _ => true,
    })
}

/// The highest edge between each two neighbouring ends of edges, from left to right. `way` keeps only the corners to hold, and so runs
/// straight to the next corner where an edge dives under another. That is no height that is there.
fn highest(edges: &BTreeSet<(Place, Place)>) -> Vec<(i64, i64, (Place, Place))> {
    let cuts: Vec<i64> = edges.iter().flat_map(|e| [e.0.0, e.1.0]).collect::<BTreeSet<_>>().into_iter().collect();
    let mut out: Vec<Option<(Place, Place)>> = vec![None; cuts.len().saturating_sub(1)];
    for e in edges {
        let from = cuts.partition_point(|c| *c < e.0.0);
        for k in (from..out.len()).take_while(|k| cuts[*k] < e.1.0) {
            let mid = (cuts[k] + cuts[k + 1]) as f64 / 2.0;
            if out[k].is_none_or(|o| on_edge(&o, mid) < on_edge(e, mid)) {
                out[k] = Some(*e);
            }
        }
    }
    out.into_iter().enumerate().filter_map(|(k, e)| Some((cuts[k], cuts[k + 1], e?))).collect()
}

fn on_edge(e: &(Place, Place), x: f64) -> f64 {
    e.0.1 as f64 + (e.1.1 - e.0.1) as f64 * (x - e.0.0 as f64) / (e.1.0 - e.0.0) as f64
}

/// How high a way is at a place along it. None beyond its ends.
fn height(way: &[Place], x: i64) -> Option<f64> {
    let k = way.partition_point(|p| p.0 <= x).min(way.len().checked_sub(1)?);
    let (a, b) = (way.get(k.checked_sub(1)?)?, way[k]);
    let part = if a.0 == b.0 { 1.0 } else { (x - a.0) as f64 / (b.0 - a.0) as f64 };
    (part <= 1.0).then(|| a.1 as f64 + (b.1 - a.1) as f64 * part)
}

/// Metres that the two sides of a line may be apart in the zone's last shape, a little less than the proof allows.
const LAST_APART: f64 = 0.9;
/// The line where the ring begins, for the zone's last shape. That has too few points to hold it all, so it asks after
/// each try where its two sides have parted and holds these places only.
pub struct Shore {
    step: f64,
    lines: Vec<Line>,
    cliffs: bool,
}
/// One side of the square: the axis it stands across, where, from where to where, and both ways in the finest shape.
struct Line {
    axis: usize,
    line: u32,
    along: [u32; 2],
    fine: [Top; 2],
}
/// The highest way along a line, and the stretches that have an edge at all.
struct Top {
    way: Vec<Place>,
    there: Vec<(i64, i64)>,
    highest: Vec<(i64, i64, (Place, Place))>,
}
impl Top {
    fn of(edges: &BTreeSet<(Place, Place)>) -> Self {
        let mut there: Vec<(i64, i64)> = vec![];
        for (a, b) in edges {
            match there.last_mut() {
                Some(l) if a.0 <= l.1 => l.1 = l.1.max(b.0),
                _ => there.push((a.0, b.0)),
            }
        }
        Self { way: way(edges), there, highest: highest(edges) }
    }
    /// `cliffs`: the height of the highest edge there, and where one ends and another begins that just behind the place. Otherwise the
    /// height of the way between the corners.
    fn height(&self, x: i64, cliffs: bool) -> Option<f64> {
        if cliffs {
            let k = self.highest.partition_point(|s| s.0 <= x).checked_sub(1)?;
            return self.highest.get(k).filter(|s| x <= s.1).map(|s| on_edge(&s.2, x as f64));
        }
        let k = self.there.partition_point(|s| s.1 < x);
        self.there.get(k).filter(|s| s.0 <= x).and_then(|_| height(&self.way, x))
    }
}
impl Shore {
    /// With `Options::cliffs`: a cliff that stands on the line closes it, and heights are those of the highest edge.
    pub fn cliffs(self, cliffs: bool) -> Self {
        Self { cliffs, ..self }
    }
    /// `step` is metres to a grid step.
    pub fn of(finest: impl Iterator<Item = [[u32; 3]; 3]> + Clone, square: [[u32; 2]; 2], step: f64) -> Self {
        let [x, z] = square;
        let lines = [(0, x[0], z), (0, x[1], z), (2, z[0], x), (2, z[1], x)];
        Self { step, cliffs: false, lines: lines.map(|(axis, line, along)| Line { axis, line, along, fine: sides(finest.clone(), axis, line, along).map(|e| Top::of(&e)) }).into() }
    }
    /// Where the finest shape itself has no edge on the line: the side, and from where to where in metres from its middle.
    /// If there are none, every other shape has to have edges from end to end, too: `prove::outline`.
    pub fn holes(&self) -> Vec<(&'static str, f64, f64)> {
        let mut out = vec![];
        for (l, name) in self.lines.iter().zip(["west", "east", "north", "south"]) {
            let [from, to] = l.along.map(|v| v as i64);
            let metres = |v: i64| (v as f64 - (from + to) as f64 / 2.0) * self.step;
            let mut spans: Vec<(i64, i64)> = l.fine.iter().flat_map(|f| f.there.iter().copied()).collect();
            spans.sort_unstable();
            let mut end = from;
            for (a, b) in spans.into_iter().chain([(to, to)]) {
                if a > end {
                    out.push((name, metres(end), metres(a)));
                }
                end = end.max(b);
            }
        }
        out
    }
    /// Where the sides of this shape are further apart than allowed, and more than in the finest one: by how many times,
    /// and the place of the finest shape to hold for that. The worst comes first, one for each stretch.
    pub fn parted(&self, shape: impl Iterator<Item = [[u32; 3]; 3]> + Clone, held: &[u64]) -> Vec<(f32, [u32; 3])> {
        let mut out = vec![];
        for Line { axis, line, along, fine } in &self.lines {
            let now = sides(shape.clone(), *axis, *line, *along).map(|e| Top::of(&e));
            // In a coarse step a cliff's outer face may come to lie on the line. Then the two sides end at different heights with the
            // cliff between them. Nothing is open, and no held place would bring them together: asked for all the same, that
            // corner took every round there is, and the mountains sank.
            let walls = if self.cliffs { walls(shape.clone(), *axis, *line) } else { Default::default() };
            let tops = |w: &[Top; 2], x: i64| [w[0].height(x, self.cliffs), w[1].height(x, self.cliffs)];
            let every = ((0.5 / self.step) as i64).max(1);
            // How far, and from where to where it is as far as that.
            let mut worst: Option<(f64, i64, i64)> = None;
            let mut stretch = |worst: Option<(f64, i64, i64)>| {
                let Some((m, a, b)) = worst else { return };
                let x = (a + b) / 2;
                let place = |p: &Place| {
                    let mut pos = [0, p.1 as u32, 0];
                    (pos[*axis], pos[2 - axis]) = (*line, p.0 as u32);
                    pos
                };
                // The nearest that isn't held yet. With all of them held it is open all the same, and that has to be said.
                let is_held = |p: &Place| held.binary_search(&pos_key(place(p))).is_ok();
                if let Some(p) = fine.iter().flat_map(|f| &f.way).min_by_key(|p| (is_held(p), (p.0 - x).abs(), **p)) {
                    out.push(((m / LAST_APART) as f32, place(p)));
                }
            };
            for x in (along[0] as i64..along[1] as i64).step_by(every as usize) {
                let m = match (tops(&now, x), tops(fine, x)) {
                    ([Some(a), Some(b)], [Some(c), Some(d)]) => ((a - b).abs() - (c - d).abs()) * self.step,
                    // One side has no edge there. The simplifier sees to it that the other has, and the proof looks across.
                    _ => 0.0,
                };
                if m > LAST_APART && !(self.cliffs && shut(&walls, &now, x, (x + every).min(along[1] as i64))) {
                    worst = Some(match worst {
                        Some((w, a, _)) if w == m => (w, a, x),
                        Some(w) if w.0 > m => w,
                        _ => (m, x, x),
                    });
                } else {
                    stretch(worst.take());
                }
            }
            stretch(worst);
        }
        out.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        out
    }
}
/// The inner corners of what runs all the way round inside the cell with open air in its middle: the edge that only one
/// triangle has, of every such ring the place nearest to each corner of the cell.
///
/// The last shape has so few points that a ring's inner edge may shrink to one of them, since on flat ground no step of
/// that costs anything. Then its triangles span the whole cell like a lid. With a place held near each corner they can't.
/// Land that reaches the ring leaves no such edge, and there is nothing to hold.
pub fn ring(shape: &[[[u32; 3]; 3]], square: [[u32; 2]; 2]) -> Vec<u64> {
    let [x, z] = square;
    let mut out = BTreeSet::new();
    for part in all_round(shape, square) {
        for (cx, cz) in [(x[0], z[0]), (x[0], z[1]), (x[1], z[0]), (x[1], z[1])] {
            let off = |p: &[u32; 3]| (p[0] as i64 - cx as i64).pow(2) + (p[2] as i64 - cz as i64).pow(2);
            out.extend(part.iter().min_by_key(|p| (off(p), **p)).map(|p| pos_key(*p)));
        }
    }
    out.into_iter().collect()
}
/// The places of every open edge that runs all the way round, but for those on the cell's border: `Goal::squares` holds them.
pub fn all_round(shape: &[[[u32; 3]; 3]], square: [[u32; 2]; 2]) -> Vec<Vec<[u32; 3]>> {
    let [x, z] = square;
    let on_line = |p: [u32; 3]| x.contains(&p[0]) || z.contains(&p[2]);
    let mut edges: BTreeMap<(u64, u64), u32> = BTreeMap::new();
    for t in shape {
        let k = t.map(pos_key);
        for i in 0..3 {
            let (a, b) = (k[i], k[(i + 1) % 3]);
            if a != b {
                *edges.entry((a.min(b), a.max(b))).or_default() += 1;
            }
        }
    }
    // Which open edges hang together. An edge along the border itself belongs to none.
    let open: Vec<(u64, u64)> = edges.into_iter().filter(|&((a, b), n)| n == 1 && !(on_line(key_pos(a)) && on_line(key_pos(b)))).map(|e| e.0).collect();
    let mut root: BTreeMap<u64, u64> = open.iter().flat_map(|&(a, b)| [(a, a), (b, b)]).collect();
    fn find(root: &mut BTreeMap<u64, u64>, mut k: u64) -> u64 {
        while root[&k] != k {
            let up = root[&root[&k]];
            root.insert(k, up);
            k = up;
        }
        k
    }
    for (a, b) in open {
        let (a, b) = (find(&mut root, a), find(&mut root, b));
        root.insert(a.max(b), a.min(b));
    }
    let mut parts: BTreeMap<u64, Vec<[u32; 3]>> = BTreeMap::new();
    for k in root.keys().copied().collect::<Vec<_>>() {
        parts.entry(find(&mut root, k)).or_default().push(key_pos(k));
    }
    let wide = |part: &[[u32; 3]], axis: usize, side: [u32; 2]| {
        let (lo, hi) = part.iter().fold((u32::MAX, 0), |(lo, hi), p| (lo.min(p[axis]), hi.max(p[axis])));
        hi.saturating_sub(lo) as f64 >= ALL_ROUND * (side[1] - side[0]) as f64
    };
    parts.into_values().filter(|p| wide(p, 0, x) && wide(p, 2, z)).map(|p| p.into_iter().filter(|p| !on_line(*p)).collect()).collect()
}
/// How much of the cell's width an open edge has to span both ways to run all the way round.
const ALL_ROUND: f64 = 0.8;

/// Metres that one side of a line may be off the finest outline at a step of `error` metres. The proof lets the two
/// sides together be a sixteenth of the error apart, or 5 cm if that is more. The groups drawn at a distance may be
/// from the next step already.
pub fn may_be_off(error: f32) -> f32 {
    (error / 64.0).max(0.025)
}

/// How far beyond the ends of a gap the outline is held too, in metres: a long edge may lead into it from there.
const PAST: f32 = 12.0;

/// Metres of error to which a line is held: at 16 the proof stops, and what it sees there may be of the next two steps.
const LAST: f32 = 64.0;
/// Up to this error every place that lies on a held line stays, also those under the outline: a slit may be under a wall or
/// a roof. From further off nobody sees that, and it would be dear. At a gap that was named so close by they stay for two
/// steps more, which is what may be drawn there.
const ALL_OF_IT: f32 = 1.0;
/// How far beside such a gap, in metres.
const BESIDE: f32 = 2.0;

/// The places that have to stay: how much each matters, up to which error a gap that was named keeps it, and up to which
/// it stays whatever it matters. In metres.
#[derive(Clone, Debug, Default)]
pub struct Rim(FxHashMap<u64, [f32; 3]>);

impl Rim {
    /// `step` is metres to a grid step. `squares` are those of the cell's border and of the ring.
    pub fn of(mesh: &Mesh, squares: &Squares, step: f64, open: &[Gap]) -> Self {
        let mut all: FxHashMap<u64, [f32; 3]> = FxHashMap::default();
        let halves = [crate::cook::HALF_CELL as f32, crate::cook::HALF_LAND as f32];
        for (square, half) in squares.iter().zip(halves).filter_map(|(s, h)| Some(((*s)?, h))) {
            if open.iter().all(|g| g.half != half) {
                continue;
            }
            let [x, z] = square;
            for (side, (axis, line, along)) in [(0, x[0], z), (0, x[1], z), (2, z[0], x), (2, z[1], x)].into_iter().enumerate() {
                let here: Vec<&Gap> = open.iter().filter(|g| g.half == half && g.side == side).collect();
                let metres = |at: i64| ((at - along[0] as i64) as f64 * step) as f32 - half;
                let tris = || mesh.tris.iter().map(|t| t.map(|v| mesh.verts[v as usize].pos));
                for p in tris().flatten().filter(|p| p[axis] == line && along[0] <= p[2 - axis] && p[2 - axis] <= along[1]) {
                    let at = metres(p[2 - axis] as i64);
                    let near = here.iter().filter(|g| g.error <= ALL_OF_IT && g.along[0] - BESIDE <= at && at <= g.along[1] + BESIDE);
                    let until = near.map(|g| 4.0 * g.error).fold(ALL_OF_IT, f32::max);
                    let to = all.entry(pos_key(p)).or_default();
                    to[2] = to[2].max(until);
                }
                let edges = sides(tris(), axis, line, along);
                for w in edges.iter().map(way) {
                    for (&(at, up), m) in w.iter().zip(matter(&w)) {
                        let metres = metres(at);
                        // What is drawn where the proof stands for a step may be of the next two.
                        let until = here
                            .iter()
                            .filter(|g| g.along[0] - PAST <= metres && metres <= g.along[1] + PAST)
                            .map(|g| 4.0 * g.error.max(0.5))
                            .fold(0.0, f32::max);
                        let mut pos = [0, up as u32, 0];
                        (pos[axis], pos[2 - axis]) = (line, at as u32);
                        let to = all.entry(pos_key(pos)).or_default();
                        *to = [to[0].max((m * step) as f32), to[1].max(until), to[2]];
                    }
                }
            }
        }
        Self(all)
    }
    /// Whether the place has to stay at a step of `error` metres.
    pub fn holds(&self, key: u64, error: f32) -> bool {
        self.0.get(&key).is_some_and(|[m, _, all]| error <= *all || error <= LAST && *m > may_be_off(error))
    }
    /// The places that the far record has to keep, whose steps are longer than `last` metres of error, in order: those of
    /// the named gaps. It has no room for a whole line, see `Shore`.
    pub fn far(&self, last: f32) -> Vec<u64> {
        let mut all: Vec<u64> = self.0.iter().filter(|(_, [m, until, _])| *until >= last && *m > may_be_off(until / 4.0)).map(|(k, _)| *k).collect();
        all.sort_unstable();
        all
    }
    pub fn len(&self) -> usize {
        self.0.len()
    }
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

/// The open borders that a cook has named, out of what it said. With them held from the start (`Options::open`) the first
/// round is what else would be the last, to the byte, if pack and cook are the same.
pub fn named(said: &str) -> Result<Vec<crate::prove::Gap>, String> {
    let one = |l: &str| -> Option<crate::prove::Gap> {
        let (half, l) = l.split_once(" m, side ")?;
        let (side, l) = l.split_once(", from ")?;
        let (a, l) = l.split_once(" to ")?;
        let (b, l) = l.split_once(" m, at ")?;
        let error = l.strip_suffix(" m of error")?;
        let n = |v: &str| v.parse().ok();
        Some(crate::prove::Gap { half: n(half)?, side: side.parse().ok().filter(|s| *s < 4)?, along: [n(a)?, n(b)?], error: n(error)? })
    };
    let lines = said.lines().filter(|l| l.contains(": open at "));
    let list = lines.map(|l| l.split_once(": open at ").and_then(|p| one(p.1.trim_end())).ok_or_else(|| format!("no open border: {l}")));
    list.collect()
}

/// What the rounds of a cook have found and said.
struct Rounds {
    /// All that is held.
    open: Vec<Gap>,
    round: usize,
    said: String,
    aloud: bool,
}
impl Rounds {
    fn say(&mut self, line: &str) {
        if self.aloud {
            eprintln!("cook: {line}");
        }
        self.said += line;
        self.said += "\n";
    }
    /// Whether all that `Rim` could hold for this gap is held already, so that another round would leave it as it is.
    fn holds(&self, gap: &Gap) -> bool {
        // The outline is held along the whole line as soon as one place of it was named.
        let mut line = self.open.iter().filter(|o| o.half == gap.half);
        // Near by, all that lies on it as well, as far as the next two steps go.
        if gap.error > ALL_OF_IT || gap.error * 4.0 <= ALL_OF_IT {
            return line.next().is_some();
        }
        line.any(|o| {
            let far_enough = o.error <= ALL_OF_IT && o.error >= gap.error;
            far_enough && o.side == gap.side && o.along[0] - BESIDE <= gap.along[0] && gap.along[1] <= o.along[1] + BESIDE
        })
    }
    /// Takes the gaps of a finished file and gives those to hold in another round. None: this was the last.
    fn next(&mut self, gaps: Vec<Gap>) -> Vec<Gap> {
        let (n, round) = (gaps.len(), self.round);
        let held = n > 0 && gaps.iter().all(|g| self.holds(g));
        if n == 0 || held || round == ROUNDS {
            let why = if held { ": what could be held is held already, so another round would change nothing" } else { "" };
            self.say(&format!("borders: {n} places open after {round} rounds of holding{why}"));
            for g in &gaps {
                let side = ["west", "east", "north", "south"][g.side];
                self.say(&format!("  stays open on the {side} side of the line at {} m, from {:.0} to {:.0} m, {}", g.half, g.along[0], g.along[1], seen_from(g.error)));
            }
            return vec![];
        }
        for g in &gaps {
            self.say(&format!("round {round}: open at {} m, side {}, from {} to {} m, at {} m of error", g.half, g.side, g.along[0], g.along[1], g.error));
        }
        self.round += 1;
        self.open.extend(&gaps);
        gaps
    }
}
/// From where one sees a step of so many metres of error, at the usual setting of detail.
fn seen_from(error: f32) -> String {
    let at = error * format::lod::K_OVER_LIMIT;
    let far = |m: f32| if m < 1000.0 { format!("{m:.0} m") } else { format!("{:.0} km", m / 1000.0) };
    if error >= 16.0 { format!("in the zone's last shape, seen from about {} on", far(at)) } else { format!("seen from about {} to {}", far(at), far(at * 2.0)) }
}

/// Cooks a pack, and again with the outline held where the proof finds a border open, until none is, until all that is
/// open is held already, or until `ROUNDS` are over. Says what was held and what stays open. A border that the pack itself
/// leaves open can't be shut like that, so then nothing is cooked at all: see `holes`. `first` is the file that this very cook has made of the pack before, with the same
/// options: then the first round is only the proof.
pub fn cook_shut(pack: &[u8], options: &crate::Options, first: Option<Vec<u8>>) -> Result<(Vec<u8>, String), String> {
    let told = crate::holes::read(pack)?;
    if told.verdict() == crate::holes::Verdict::Hole {
        return Err(format!(
            "the pack itself is open at the line, and no cook can shut that. Mend the piece, or, if it is meant to be open, say so with `open` in the zone's own file.\n{}",
            told.text()
        ));
    }
    if options.progress {
        eprintln!("cook: {}", told.text().replace('\n', "\ncook: "));
    }
    crate::store::remember();
    let mut options = options.clone();
    let mut rounds = Rounds { open: options.open.clone(), round: 0, said: String::new(), aloud: options.progress };
    let mut look = |file: &[u8]| -> Result<Vec<Gap>, String> {
        let mut proof = crate::prove::Prover::new(file)?;
        let proven = proof.run(0, 1);
        if proof.gaps.is_empty() {
            // A fault of any other kind can't be held shut.
            proven?;
        }
        Ok(rounds.next(std::mem::take(&mut proof.gaps)))
    };
    let open = first.as_deref().map(&mut look).transpose()?;
    if let (Some(file), Some([])) = (&first, open.as_deref()) {
        return Ok((file.clone(), format!("\n{}", rounds.said)));
    }
    options.open.extend(open.into_iter().flatten());
    let cooked = crate::cook::cook_again(pack, &options, &mut look)?;
    Ok((cooked.file, cooked.report.text + "\n" + &rounds.said))
}
const ROUNDS: usize = 4;

#[cfg(test)]
mod tests {
    use super::*;

    fn joined(w: &[Place]) -> BTreeSet<(Place, Place)> {
        w.windows(2).map(|w| (w[0], w[1])).collect()
    }

    #[test]
    fn what_matters_more_is_a_way_that_is_off_by_no_more() {
        let hills = |x: i64| (900.0 * (x as f64 / 170.0).sin() + 220.0 * (x as f64 / 23.0).cos()) as i64;
        let fine: Vec<Place> = (0..=400).map(|k| (k * 5, hills(k * 5))).collect();
        assert_eq!(way(&joined(&fine)), fine);
        let m = matter(&fine);
        let mut before = usize::MAX;
        for most in [1.0, 5.0, 40.0, 300.0] {
            let kept: Vec<Place> = fine.iter().zip(&m).filter(|p| *p.1 > most).map(|p| *p.0).collect();
            let off = (0..=2000).map(|x| (height(&kept, x).unwrap() - height(&fine, x).unwrap()).abs()).fold(0.0, f64::max);
            assert!(off <= most + 1e-6, "{most}: {off} with {} places", kept.len());
            assert!(kept.len() < before && kept[0] == fine[0] && kept.last() == fine.last());
            before = kept.len();
        }
    }

    #[test]
    fn the_rounds_end_when_all_that_is_open_is_held() {
        let gap = |side, a: f32, b: f32, error| Gap { half: 250.0, side, along: [a, b], error };
        let new = || Rounds { open: vec![], round: 0, said: String::new(), aloud: false };
        // Signal Dunes: the last shape stays open, though somewhere else each time.
        let mut r = new();
        assert_eq!(r.next(vec![gap(2, 5.0, 6.0, 0.125), gap(0, 207.0, 241.0, 16.0)]).len(), 2);
        assert!(r.next(vec![gap(0, 199.0, 235.0, 16.0)]).is_empty(), "the whole line is held since the first round");
        assert!(r.said.contains("1 places open after 1 rounds of holding: what could be held"), "{}", r.said);
        assert!(r.said.contains("stays open on the west side of the line at 250 m, from 199 to 235 m, in the zone's last shape, seen from about 16 km on"), "{}", r.said);
        // What is said of the end isn't taken for a border to hold.
        assert_eq!(named(&r.said).expect("its own words").len(), 2);

        // Close by, all that lies on the line is held after the first round. A little further off a new place is worth a
        // round, and the same place a second time isn't.
        let mut r = new();
        assert_eq!(r.next(vec![gap(1, -163.0, -163.0, 0.125)]).len(), 1);
        assert_eq!(r.next(vec![gap(1, -163.0, -163.0, 0.125), gap(3, 164.0, 164.0, 0.5)]).len(), 2, "one of them is new");
        assert!(r.next(vec![gap(1, 40.0, 41.0, 0.0625), gap(3, 163.0, 164.0, 0.5)]).is_empty());
        assert!(r.said.contains("seen from about 63 m to 125 m"), "{}", r.said);
        let mut r = new();
        r.next(vec![gap(1, -163.0, -163.0, 16.0)]);
        assert_eq!(r.next(vec![gap(1, -163.0, -163.0, 0.5)]).len(), 1);
        // Another line.
        assert_eq!(r.next(vec![Gap { half: 281.25, ..gap(1, 0.0, 0.0, 16.0) }]).len(), 1);
        // Held from the start by an earlier cook's words, or nothing open.
        let mut r = Rounds { open: vec![gap(1, 0.0, 1.0, 16.0)], ..new() };
        assert!(r.next(vec![gap(2, 7.0, 8.0, 16.0)]).is_empty());
        let mut r = new();
        assert!(r.next(vec![]).is_empty() && r.said == "borders: 0 places open after 0 rounds of holding\n", "{}", r.said);
    }

    #[test]
    fn the_last_shape_is_asked_where_its_sides_part() {
        // Two strips along x = 100, from z = 0 to 80, one to each side. In the finest one both have a hill at 40.
        let strip = |side: u32, top: u32| [[[100, 0, 0], [100, top, 40], [side, 0, 40]], [[100, top, 40], [100, 0, 80], [side, 0, 40]]];
        let finest: Vec<[[u32; 3]; 3]> = [strip(0, 9), strip(200, 9)].concat();
        let shore = Shore::of(finest.iter().copied(), [[100, 300], [0, 80]], 0.5);
        assert!(shore.parted(finest.iter().copied(), &[]).is_empty());
        let now: Vec<_> = [strip(0, 9), strip(200, 2)].concat();
        let parted = shore.parted(now.iter().copied(), &[]);
        assert_eq!(parted.len(), 1);
        assert!((parted[0].0 - 3.5 / 0.9).abs() < 1e-3 && parted[0].1 == [100, 9, 40], "{parted:?}");
        // The finest shape is closed on this side. Without its second half on both sides it isn't.
        let west = |s: &Shore| s.holes().into_iter().filter(|h| h.0 == "west").collect::<Vec<_>>();
        assert_eq!(west(&shore), []);
        let half = [finest[0], finest[2]];
        assert_eq!(west(&Shore::of(half.iter().copied(), [[100, 300], [0, 80]], 0.5)), [("west", 0.0, 20.0)]);
        // Held and open all the same: the next place.
        assert_ne!(shore.parted(now.iter().copied(), &[pos_key([100, 9, 40])])[0].1, [100, 9, 40]);
        // Everything held and open all the same: it is said as before.
        let mut all = [0, 40, 80].map(|z| pos_key([100, if z == 40 { 9 } else { 0 }, z]));
        all.sort_unstable();
        assert_eq!(shore.parted(now.iter().copied(), &all), parted);
    }

    #[test]
    fn a_cliff_that_stands_on_the_line_closes_it() {
        // A cliff of 60 along x = 100, from z = 0 to 80. In the finest shape both sides end on top of it. Then its outer face comes
        // to lie on the line, and the side before it ends at its foot.
        let strip = |side: u32, y: u32| [[[100, y, 0], [100, y, 80], [side, y, 0]]];
        let finest = [strip(0, 60), strip(200, 60)].concat();
        let shore = Shore::of(finest.iter().copied(), [[100, 300], [0, 80]], 0.125).cliffs(true);
        // Faces the side before the line, where the foot is.
        let wall = |z: [u32; 2], y: [u32; 2]| {
            let p = |i: usize, k: usize| [100, y[i], z[k]];
            [[p(0, 0), p(0, 1), p(1, 1)], [p(0, 0), p(1, 1), p(1, 0)]]
        };
        let parted = |walls: &[[[u32; 3]; 3]]| {
            let now = [&strip(0, 0)[..], &strip(200, 60)[..], walls].concat();
            shore.parted(now.iter().copied(), &[]).first().map_or(0.0, |p| p.0)
        };
        let whole = 60.0 * 0.125 / 0.9;
        let open = |walls: &[[[u32; 3]; 3]], what: &str| assert!((parted(walls) - whole).abs() < 1e-3, "{what}: {}", parted(walls));
        open(&[], "no wall");
        assert_eq!(parted(&wall([0, 80], [0, 60])), 0.0, "the whole cliff");
        assert_eq!(parted(&[wall([0, 80], [0, 25]), wall([0, 80], [25, 60])].concat()), 0.0, "in two parts, one on the other");
        open(&wall([0, 80], [0, 60])[..1], "half of it is missing");
        open(&[wall([0, 80], [0, 20]), wall([0, 80], [30, 60]), wall([0, 30], [20, 30]), wall([50, 80], [20, 30])].concat(), "a window");
        // Heights are asked for every four steps here: this one lies between two of them.
        open(&[wall([0, 41], [0, 60]), wall([43, 80], [0, 60])].concat(), "a slit");
        let turned: Vec<_> = wall([0, 80], [0, 60]).into_iter().map(|[a, b, c]| [a, c, b]).collect();
        open(&turned, "seen from behind it isn't there");
    }

    #[test]
    fn an_edge_that_dives_under_another_has_its_own_height() {
        // Nalati's west cliff, in small: the ground before the line lies at 10 from end to end, and a slope comes down to it from the cliff's
        // corner at 60. The way of corners runs from the ground's beginning straight up to that corner, 106 m of height that no edge has.
        let tri = |a: [u32; 2], b: [u32; 2], side: u32| [[100, a[1], a[0]], [100, b[1], b[0]], [side, 10, 0]];
        let before = [tri([0, 10], [80, 10], 0), tri([60, 90], [80, 10], 0)];
        let behind = [tri([0, 90], [60, 90], 200)];
        let [low, high] = sides(before.iter().chain(&behind).copied(), 0, 100, [0, 80]).map(|e| Top::of(&e));
        assert_eq!([1, 30, 59].map(|x| low.height(x, true)), [Some(10.0); 3], "the ground");
        assert!(low.height(59, false).unwrap() > 88.0, "without the option it is said to be up there");
        assert_eq!([60, 70, 80].map(|x| low.height(x, true)), [Some(90.0), Some(50.0), Some(10.0)], "the slope");
        assert_eq!([0, 60].map(|x| high.height(x, true)), [Some(90.0); 2], "the cliff's top");
        assert_eq!(high.height(61, true), None, "it ends there");

        let finest = [tri([0, 90], [80, 90], 0), tri([0, 90], [80, 90], 200)];
        let shore = Shore::of(finest.iter().copied(), [[100, 300], [0, 80]], 0.125).cliffs(true);
        let on = |p: [[u32; 2]; 3]| p.map(|[z, y]| [100, y, z]);
        let cliff = [on([[0, 10], [60, 90], [0, 90]]), on([[0, 10], [80, 10], [60, 90]])];
        let parted = |walls: &[[[u32; 3]; 3]]| {
            let now = [&before[..], &behind[..], walls].concat();
            shore.parted(now.iter().copied(), &[]).first().map_or(0.0, |p| p.0)
        };
        assert_eq!(parted(&cliff), 0.0, "the cliff stands between them");
        let whole = 80.0 * 0.125 / 0.9;
        for (walls, what) in [(&cliff[..0], "no cliff"), (&cliff[..1], "its lower half is missing"), (&cliff[1..], "its upper half is missing")] {
            assert!((parted(walls) - whole).abs() < 1e-3, "{what}: {}", parted(walls));
        }
    }

    #[test]
    fn a_hole_of_five_metres_is_still_told() {
        // 40 grid steps of 12.5 cm, once as a gap from end to end, once as a door in a cliff of 20 m, once over its foot.
        let strip = |side: u32, y: u32| [[100, y, 0], [100, y, 400], [side, y, 0]];
        let shore = Shore::of([strip(0, 200), strip(200, 200)].into_iter(), [[100, 300], [0, 400]], 0.125).cliffs(true);
        let wall = |z: [u32; 2], y: [u32; 2]| {
            let p = |i: usize, k: usize| [100, y[i], z[k]];
            [[p(0, 0), p(0, 1), p(1, 1)], [p(0, 0), p(1, 1), p(1, 0)]]
        };
        let parted = |low: u32, walls: &[[[u32; 3]; 3]]| {
            let now = [&[strip(0, low), strip(200, 200)][..], walls].concat();
            shore.parted(now.iter().copied(), &[]).first().map_or(0.0, |p| p.0)
        };
        let is = |times: f32, high: f32, what: &str| assert!((times - high * 0.125 / 0.9).abs() < 1e-3, "{what}: {times}");
        is(parted(160, &[]), 40.0, "the two sides, 5 m apart");
        assert_eq!(parted(160, &wall([0, 400], [160, 200])), 0.0, "and closed");
        is(parted(40, &[wall([0, 180], [40, 200]), wall([220, 400], [40, 200]), wall([180, 220], [80, 200])].concat()), 160.0, "a door");
        is(parted(40, &wall([0, 400], [80, 200])), 160.0, "open over the foot");
    }

    #[test]
    fn a_wall_on_the_line_keeps_both_its_ends() {
        // Level ground with a block of 3 on it, its own edge under it.
        let edges: BTreeSet<_> = [((0, 0), (100, 0)), ((40, 30), (60, 30))].into();
        let w = way(&edges);
        assert_eq!(w, [(0, 0), (40, 30), (60, 30), (100, 0)], "the jumps lie in the middle of the ground's edge");
        assert!(matter(&w)[1..3].iter().any(|m| *m > 9.0));
    }
}
