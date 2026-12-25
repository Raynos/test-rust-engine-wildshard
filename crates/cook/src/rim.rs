//! The outline along the two lines that a zone's shape keeps to: the cell's border, and the line where the road ring
//! begins. Each side of a line gets simpler in groups of its own, and what a group sees depends on how everything else
//! was grouped. So the two sides may end at different heights, by up to the step's error each. Mostly a face closes that.
//! Where the proof sees the sky through it, the outline is held there and the zone is cooked again: every place of the
//! finest outline has a number that says how far off the outline would be without it, and those that matter more than
//! the step allows stay, on both sides and whatever the grouping. Holding the whole line would cost 5% more triangles
//! at 2 m of error and 40% at 8 m.

use crate::mesh::{Mesh, pos_key};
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


/// Metres that one side of a line may be off the finest outline at a step of `error` metres. The proof lets the two
/// sides together be a sixteenth of the error apart, or 5 cm if that is more. The groups drawn at a distance may be
/// from the next step already.
pub fn may_be_off(error: f32) -> f32 {
    (error / 64.0).max(0.025)
}

/// How far beyond the ends of a gap the outline is held too, in metres: a long edge may lead into it from there.
const PAST: f32 = 12.0;

/// The places that have to stay, each with how much it matters and up to which error it stays, in metres.
#[derive(Clone, Debug, Default)]
pub struct Rim(FxHashMap<u64, [f32; 2]>);

impl Rim {
    /// `step` is metres to a grid step. `squares` are those of the cell's border and of the ring.
    pub fn of(mesh: &Mesh, squares: &Squares, step: f64, open: &[Gap]) -> Self {
        let mut all: FxHashMap<u64, [f32; 2]> = FxHashMap::default();
        let halves = [crate::cook::HALF_CELL as f32, crate::cook::HALF_LAND as f32];
        for (square, half) in squares.iter().zip(halves).filter_map(|(s, h)| Some(((*s)?, h))) {
            let [x, z] = square;
            for (side, (axis, line, along)) in [(0, x[0], z), (0, x[1], z), (2, z[0], x), (2, z[1], x)].into_iter().enumerate() {
                let here: Vec<&Gap> = open.iter().filter(|g| g.half == half && g.side == side).collect();
                if here.is_empty() {
                    continue;
                }
                // What lies to one side of the line, then to the other.
                let mut edges = [BTreeSet::new(), BTreeSet::new()];
                for t in &mesh.tris {
                    let p = t.map(|v| mesh.verts[v as usize].pos);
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
                for w in edges.iter().map(way) {
                    for (&(at, up), m) in w.iter().zip(matter(&w)) {
                        let metres = ((at - along[0] as i64) as f64 * step) as f32 - half;
                        // What is drawn where the proof stands for a step may be of the next two.
                        let until = here
                            .iter()
                            .filter(|g| g.along[0] - PAST <= metres && metres <= g.along[1] + PAST)
                            .map(|g| 4.0 * g.error.max(0.5))
                            .fold(0.0, f32::max);
                        if until == 0.0 {
                            continue;
                        }
                        let mut pos = [0, up as u32, 0];
                        (pos[axis], pos[2 - axis]) = (line, at as u32);
                        let to = all.entry(pos_key(pos)).or_default();
                        *to = [to[0].max((m * step) as f32), to[1].max(until)];
                    }
                }
            }
        }
        Self(all)
    }
    /// Whether the place has to stay at a step of `error` metres.
    pub fn holds(&self, key: u64, error: f32) -> bool {
        self.0.get(&key).is_some_and(|[m, until]| error <= *until && *m > may_be_off(error))
    }
    /// The places that the far record has to keep, whose steps are longer than `last` metres of error, in order.
    pub fn far(&self, last: f32) -> Vec<u64> {
        let mut all: Vec<u64> = self.0.iter().filter(|(_, [m, until])| *until >= last && *m > may_be_off(until / 4.0)).map(|(k, _)| *k).collect();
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

/// Cooks a pack, and again with the outline held where the proof finds a border open, until none is or `ROUNDS` are
/// over. Says what was held. A border that the pack itself leaves open can't be shut like that. `first` is the file that
/// this very cook has made of the pack before, with the same options: then the first round is only the proof.
pub fn cook_shut(pack: &[u8], options: &crate::Options, first: Option<Vec<u8>>) -> Result<(Vec<u8>, String), String> {
    let (mut options, mut first) = (options.clone(), first);
    let mut said = String::new();
    for round in 0.. {
        let (file, report) = match first.take() {
            Some(file) => (file, String::new()),
            None => crate::cook(pack, &options).map(|c| (c.file, c.report.text)).map_err(|e| e.to_string())?,
        };
        let mut proof = crate::prove::Prover::new(&file)?;
        let proven = proof.run(0, 1);
        if proof.gaps.is_empty() {
            // A fault of any other kind can't be held shut.
            proven?;
        }
        if proof.gaps.is_empty() || round == ROUNDS {
            said += &format!("borders: {} places open after {round} rounds of holding\n", proof.gaps.len());
            return Ok((file, report + "\n" + &said));
        }
        for g in &proof.gaps {
            let line = format!("round {round}: open at {} m, side {}, from {} to {} m, at {} m of error\n", g.half, g.side, g.along[0], g.along[1], g.error);
            if options.progress {
                eprint!("cook: {line}");
            }
            said += &line;
        }
        options.open.append(&mut proof.gaps);
    }
    unreachable!()
}
const ROUNDS: usize = 4;

#[cfg(test)]
mod tests {
    use super::*;

    fn joined(w: &[Place]) -> BTreeSet<(Place, Place)> {
        w.windows(2).map(|w| (w[0], w[1])).collect()
    }
    fn height(w: &[Place], x: i64) -> f64 {
        let k = w.partition_point(|p| p.0 <= x).clamp(1, w.len() - 1);
        let (a, b) = (w[k - 1], w[k]);
        a.1 as f64 + (b.1 - a.1) as f64 * (x - a.0) as f64 / (b.0 - a.0) as f64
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
            let off = (0..=2000).map(|x| (height(&kept, x) - height(&fine, x)).abs()).fold(0.0, f64::max);
            assert!(off <= most + 1e-6, "{most}: {off} with {} places", kept.len());
            assert!(kept.len() < before && kept[0] == fine[0] && kept.last() == fine.last());
            before = kept.len();
        }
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
