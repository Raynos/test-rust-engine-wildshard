//! Reads a pack before anything is cooked: is the zone's own shape shut at the line where the road ring begins? A hole that
//! the pack itself has there stays in every step, whatever the cook holds, and costs it round after round.
//!
//! The judge is the border proof's own (`prove::Outline`, `across::Sight`), at the finest shape. Where a side of the line
//! has nothing beyond it, nothing can be found open there. That isn't shut: it is not judged, and is said so.
//!
//! An opening that is meant, such as a water or a gate, stands in the zone's own file with its reason: `open` in
//! `defineZone`. It is told, and is no hole.

use crate::across::{Met, Sight};
use crate::cook::{HALF_LAND, LIGHT_COPIES, belongs_to_body};
use crate::mesh::Grid;
use crate::prove::{Drawn, Outline, SPOTS};
use crate::scene::{Set, Source, sets, sources};
use crate::wspack::{MeantOpen, Pack, Side};
use glam::Vec3;
use std::collections::BTreeMap;
use std::fmt::Write;

const SIDES: [&str; 4] = ["west", "east", "north", "south"];
const HALF: f32 = HALF_LAND as f32;
/// Metres of height that may be open.
const MOST: f32 = 0.05;
/// Metres between two open spots that still are one place.
const ONE_PLACE: f32 = 2.0;
/// Where someone stands on the land: metres before the line, and how high the eyes are over the ground there. From
/// close by one looks steeply down, behind a wall that shuts the line for every level look.
const STANDS: [f32; 5] = [0.5, 1.0, 2.0, 3.5, 5.0];
const EYES: [f32; 2] = [0.3, 1.7];
/// Nobody stands in a crevice narrower than this.
const CREVICE: f32 = 1.0;
/// So many metres of a side may have an edge on one side of the line only, for corners and the like.
const UNSEEN: f32 = 10.0;

/// A place where one looks through.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hole {
    pub side: usize,
    /// From where to where along the line.
    pub along: [f32; 2],
    /// Metres of the line that are open.
    pub long: f32,
    /// The most height that is open, at which place along the line, and from which height up.
    pub high: f32,
    pub at: f32,
    pub from: f32,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Verdict {
    Shut,
    Hole,
    NotJudged,
}
/// What was read out of one pack.
#[derive(Clone, Debug)]
pub struct Told {
    pub zone: String,
    /// In what the cook takes for the zone's own shape, all that is there from afar.
    pub own: Vec<Hole>,
    /// Those of them that the zone's own file says are meant, and why.
    pub meant: Vec<(Hole, String)>,
    /// What the zone's file calls open, and isn't.
    pub shut_after_all: Vec<String>,
    /// The same with all things in their places.
    pub every: Vec<Hole>,
    /// Metres of each side with an edge inside the line and one beyond it, or a wall on the one beyond.
    pub both: [f32; 4],
    /// Looks from eye height that meet a face near the line from behind, by mesh and side, and how many looks there were.
    pub backs: Vec<(String, usize, usize)>,
    pub looks: usize,
    /// Steep faces near the line that look into the earth: mesh, side, square metres. A hint, no fault by itself.
    pub turned: Vec<(String, usize, f32)>,
}

impl Told {
    pub fn verdict(&self) -> Verdict {
        if !self.own.is_empty() {
            Verdict::Hole
        } else if self.both.iter().any(|b| *b < 2.0 * HALF - UNSEEN) {
            Verdict::NotJudged
        } else {
            Verdict::Shut
        }
    }
    pub fn text(&self) -> String {
        let mut out = match self.verdict() {
            Verdict::Shut => format!("{}: SHUT at {HALF} m", self.zone),
            Verdict::Hole => {
                let (long, high) = self.own.iter().fold((0.0, 0.0f32), |s, h| (s.0 + h.long, s.1.max(h.high)));
                format!("{}: HOLE at {HALF} m, {long:.1} m of the line, up to {high:.2} m high", self.zone)
            }
            Verdict::NotJudged => format!("{}: NOT JUDGED at {HALF} m, where a side has nothing beyond the line. That doesn't mean it is closed", self.zone),
        };
        out += &listed(&self.own);
        for (h, why) in &self.meant {
            let _ = write!(out, "\n  meant to be open, {why}:{}", listed(&[*h]));
        }
        for s in &self.shut_after_all {
            let _ = write!(out, "\n  the zone's file calls {s} open, and nothing is open there: take it out");
        }
        if self.every.len() != self.own.len() + self.meant.len() {
            let _ = write!(out, "\n  with all things in their places {} are open{}", self.every.len(), listed(&self.every));
        }
        let metres = [0, 1, 2, 3].map(|k| format!("{} {:.0} m", SIDES[k], self.both[k])).join(", ");
        let _ = write!(out, "\n  judged, of {:.0} m on each side: {metres}", 2.0 * HALF);
        let n: usize = self.backs.iter().map(|b| b.2).sum();
        let _ = write!(out, "\n  {n} of {} looks out from eye height meet a face near the line from behind", self.looks);
        for (name, side, n) in self.backs.iter().take(5) {
            let _ = write!(out, "\n    {name}, {}: {n}", SIDES[*side]);
        }
        for (name, side, area) in self.turned.iter().take(5) {
            let _ = write!(out, "\n  a hint: {area:.0} m2 of {name}, {}, seem to look into the earth", SIDES[*side]);
        }
        out
    }
}

/// The largest first.
fn listed(holes: &[Hole]) -> String {
    let mut l = holes.to_vec();
    l.sort_by(|a, b| (b.long * b.high).total_cmp(&(a.long * a.high)));
    let mut text = String::new();
    for h in l.iter().take(12) {
        let _ = write!(
            text,
            "\n    {} from {:.1} to {:.1}: {:.1} m of the line, up to {:.2} m high at {:.1}, from y {:.2} up",
            SIDES[h.side], h.along[0], h.along[1], h.long, h.high, h.at, h.from
        );
    }
    if l.len() > 12 {
        let _ = write!(text, "\n    and {} more", l.len() - 12);
    }
    text
}

/// All of these in zone metres on the cook's own grid, each triangle with the number of its mesh.
fn drawn(pack: &Pack, src: &[Source], sets: &[&Set], grid: Grid) -> Vec<Drawn> {
    let mut out = vec![];
    for s in sets {
        let mesh = &src[s.mesh];
        let both = pack.json.materials[s.material].side == Side::Double;
        for p in &s.list {
            let put = |v: &Vec3| grid.decode(grid.encode(p.to.transform_point3(*v).as_dvec3())).as_vec3();
            let at: Vec<Vec3> = mesh.pos.iter().map(put).collect();
            let mirrored = p.to.matrix3.determinant() < 0.0;
            for t in &mesh.tris {
                let [a, b, c] = t.map(|v| at[v as usize]);
                if a != b && b != c && c != a {
                    out.push((if mirrored { [a, c, b] } else { [a, b, c] }, s.mesh as u32, both));
                }
            }
        }
    }
    out
}

/// Metres along a side of its spot number `k`.
fn along(k: usize) -> f32 {
    (k as f32 + 0.73) * SPOTS - HALF
}

/// Metres of height that are open at spot `k` for somebody who stands on the land where it is lower than what lies beyond,
/// and looks over: the most from one place. Where the land is higher one stands on the road, and level looks say it all.
fn standing(line: &Outline, k: usize, sight: &Sight) -> f32 {
    let n = line.tops.len() / 4;
    let [inside, outside] = line.tops[k];
    if !inside.is_finite() || !outside.is_finite() || outside - inside <= MOST {
        return 0.0;
    }
    let (low, high) = (inside, outside);
    let out = [Vec3::NEG_X, Vec3::X, Vec3::NEG_Z, Vec3::Z][k / n];
    let side = if k / n < 2 { Vec3::Z } else { Vec3::X };
    let place = out * HALF + side * along(k % n);
    let rows = ((high - low) / MOST * 2.0).ceil().clamp(4.0, 80.0) as usize;
    let row = (high - low) / rows as f32;
    let mut worst = 0;
    for back in STANDS {
        let top = place - out * back + Vec3::Y * (high + 100.0);
        // The ground under the open sky, or under a roof that is higher up than the look.
        let Met::Front(d) = sight.met(top, Vec3::NEG_Y) else { continue };
        for eye in EYES.map(|e| top - Vec3::Y * (d - e)) {
            let room = |to: Vec3| match sight.met(eye, to) {
                Met::Front(t) | Met::Back(t) => t,
                Met::Nothing => CREVICE,
            };
            if sight.under(eye) || room(side) + room(-side) < CREVICE {
                continue;
            }
            let open = |i: &usize| {
                let gap = place + Vec3::Y * (low + (*i as f32 + 0.5) * row);
                sight.through(eye, (gap - eye).normalize(), gap.distance(eye), gap, out)
            };
            worst = worst.max((0..rows).filter(open).count());
        }
    }
    worst as f32 * row
}

fn holes(line: &Outline, sight: &Sight) -> Vec<Hole> {
    let slits = line.slits();
    let n = slits.len() / 4;
    let mut out: Vec<Hole> = vec![];
    let level = |k: usize| if slits[k] > MOST { line.seen_through(k, HALF, MOST, sight, None) } else { 0.0 };
    for k in 0..slits.len() {
        let high = level(k).max(standing(line, k, sight));
        if high <= MOST {
            continue;
        }
        let (side, at, from) = (k / n, along(k % n), line.tops[k][0].min(line.tops[k][1]));
        match out.last_mut() {
            Some(h) if h.side == side && at - h.along[1] <= ONE_PLACE => {
                h.along[1] = at;
                h.long += SPOTS;
                if high > h.high {
                    (h.high, h.at, h.from) = (high, at, from);
                }
            }
            _ => out.push(Hole { side, along: [at; 2], long: SPOTS, high, at, from }),
        }
    }
    out
}

/// Who stands 5 or 30 m inside the line, eyes 1.7 m above the ground, and looks out: how often a mesh is met from behind on
/// each side, and how many looks there were.
fn backs(line: &Outline, all: &[Drawn], sight: &Sight) -> (BTreeMap<(u32, usize), usize>, usize) {
    let n = line.tops.len() / 4;
    let (mut looks, mut out) = (0, BTreeMap::new());
    for k in (0..line.tops.len()).step_by(4) {
        let side = k / n;
        let to_line = [Vec3::NEG_X, Vec3::X, Vec3::NEG_Z, Vec3::Z][side];
        let across = if side < 2 { Vec3::Z } else { Vec3::X };
        for back in [5.0, 30.0] {
            let top = to_line * (HALF - back) + across * along(k % n) + Vec3::Y * 400.0;
            let Met::Front(d) = sight.met(top, Vec3::NEG_Y) else { continue };
            let eye = top - Vec3::Y * (d - 1.7);
            if sight.under(eye) {
                continue;
            }
            for (up, turn) in [-0.5, -0.25, -0.1, 0.0, 0.1, 0.25, 0.5].into_iter().flat_map(|u| [-0.6, 0.0, 0.6].map(|t| (u, t))) {
                let to = (to_line + Vec3::Y * up + across * turn).normalize();
                looks += 1;
                let Some((t, i)) = sight.first_back(eye, to) else { continue };
                let hit = eye + to * t;
                if (-1.5..=35.0).contains(&(hit.x.abs().max(hit.z.abs()) - HALF)) {
                    *out.entry((all[i as usize].1, side)).or_default() += 1;
                }
            }
        }
    }
    (out, looks)
}

/// Square metres of steep faces near the line whose front is under the ground and whose back is in the open.
fn turned(own: &[Drawn], sight: &Sight) -> BTreeMap<(u32, usize), f32> {
    let mut out = BTreeMap::new();
    for (t, mesh, both) in own {
        let c = (t[0] + t[1] + t[2]) / 3.0;
        let n = (t[1] - t[0]).cross(t[2] - t[0]);
        let (area, n) = (n.length() / 2.0, n.normalize_or_zero());
        let off = c.x.abs().max(c.z.abs()) - HALF;
        if *both || !(-1.5..=12.0).contains(&off) || n.y.abs() > 0.7 || area < 0.01 {
            continue;
        }
        if sight.under(c + n * 0.05) && !sight.under(c - n * 0.05) {
            let side = if c.x.abs() >= c.z.abs() { (c.x > 0.0) as usize } else { 2 + (c.z > 0.0) as usize };
            *out.entry((*mesh, side)).or_default() += area;
        }
    }
    out
}

pub fn read(pack: &[u8]) -> Result<Told, String> {
    let pack = Pack::read(pack)?;
    let src = sources(&pack)?;
    let all = sets(&pack)?;
    let still: Vec<&Set> = all.iter().filter(|s| s.mover.is_none()).collect();
    let is_body = |s: &&Set| pack.json.meshes[s.mesh].leaves.is_none() && belongs_to_body(s, &src[s.mesh], LIGHT_COPIES);
    let body: Vec<&Set> = still.iter().copied().filter(is_body).collect();
    let (min, max) = crate::cook::still_bounds(&all, &src);
    let grid = Grid::fit(min, max);
    let (own, every) = (drawn(&pack, &src, &body, grid), drawn(&pack, &src, &still, grid));
    let (sight, whole) = (Sight::new(&own), Sight::new(&every));
    let line = Outline::of(&own, HALF);
    let n = line.tops.len() / 4;
    let both = [0, 1, 2, 3].map(|s| (s * n..(s + 1) * n).filter(|k| line.judged(*k)).count() as f32 * SPOTS);
    let name = |mesh: u32| pack.json.meshes[mesh as usize].name.clone();
    let (from_behind, looks) = backs(&line, &every, &whole);
    let mut backs: Vec<_> = from_behind.into_iter().map(|((m, side), n)| (name(m), side, n)).collect();
    backs.sort_by_key(|b| std::cmp::Reverse(b.2));
    let mut turned: Vec<_> = turned(&own, &sight).into_iter().filter(|t| t.1 > 1.0).map(|((m, side), area)| (name(m), side, area)).collect();
    turned.sort_by(|a, b| b.2.total_cmp(&a.2));
    let zone = pack.json.zone.slug.clone();
    let list = pack.json.zone.open.as_deref().unwrap_or_default();
    if let Some(o) = list.iter().find(|o| !SIDES.contains(&&*o.side) || o.from >= o.to || o.why.trim().is_empty()) {
        return Err(format!("{zone}: `open` needs a side ({}), from where to where, and why, and one is {o:?}", SIDES.join(", ")));
    }
    // A spot stands for half a metre, so the ends of an opening may be off by as much.
    let covers = |o: &MeantOpen, h: &Hole| SIDES[h.side] == o.side && h.along[0] >= o.from - 1.0 && h.along[1] <= o.to + 1.0;
    let (mut own, mut meant) = (vec![], vec![]);
    for h in holes(&line, &sight) {
        match list.iter().find(|o| covers(o, &h)) {
            Some(o) => meant.push((h, o.why.trim().to_string())),
            None => own.push(h),
        }
    }
    let idle = list.iter().filter(|o| !meant.iter().any(|(h, _)| covers(o, h)));
    let shut_after_all = idle.map(|o| format!("{} from {} to {}", o.side, o.from, o.to)).collect();
    Ok(Told { zone, own, meant, shut_after_all, every: holes(&Outline::of(&every, HALF), &whole), both, backs, looks, turned })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wspack::{IDENTITY, Kind, PackBuilder};

    /// Level land inside the line at height 0. Beyond it a ring at height `up` and 31 m wide, or none, with a cliff that
    /// joins them. On the west side, between two places, the cliff's faces look into the earth if `turned` names them.
    fn pack(ring: Option<f32>, turned: Option<[f32; 2]>) -> Vec<u8> {
        saying(ring, turned, None, None)
    }
    /// `open`: what the zone's file calls open. `step`: the cliff stands 40 cm inside the line and rises 30 cm over the ring,
    /// with a level step from it to the ring or, on the west side from 100 to 130, without.
    fn saying(ring: Option<f32>, turned: Option<[f32; 2]>, open: Option<Vec<MeantOpen>>, step: Option<bool>) -> Vec<u8> {
        let mut b = PackBuilder::new("try", [-290.0, -5.0, -290.0, 290.0, 30.0, 290.0]);
        b.json.zone.open = open;
        let mut put = |name: &str, faces: &[[[f32; 3]; 4]]| {
            let pos: Vec<[f32; 3]> = faces.concat();
            let tris: Vec<[u32; 3]> = (0..faces.len() as u32).flat_map(|k| [[k * 4, k * 4 + 1, k * 4 + 2], [k * 4, k * 4 + 2, k * 4 + 3]]).collect();
            let m = b.mesh(name, &pos, &tris, &[]);
            b.place(m, 0, Kind::Static, &[IDENTITY]);
        };
        // On each side a place so far out from the middle and so far along, at a height.
        let at = |side: usize, out: f32, along: f32, y: f32| match side {
            0 => [-out, y, along],
            1 => [out, y, -along],
            2 => [-along, y, -out],
            _ => [along, y, out],
        };
        let steps: Vec<(usize, f32, f32)> = (0..4).flat_map(|s| (-25..25).map(move |k| (s, k as f32 * 10.0, k as f32 * 10.0 + 10.0))).collect();
        let land: Vec<_> = steps.iter().map(|&(s, a, b)| [[0.0; 3], at(s, HALF, a, 0.0), at(s, HALF, b, 0.0), [0.0; 3]]).collect();
        put("land", &land);
        if let Some(up) = ring {
            let far = 1.125;
            let top: Vec<_> = steps.iter().map(|&(s, a, b)| [at(s, HALF, a, up), at(s, HALF * far, a * far, up), at(s, HALF * far, b * far, up), at(s, HALF, b, up)]).collect();
            let cliff: Vec<_> = steps
                .iter()
                .map(|&(s, a, b)| {
                    let (out, up) = if step.is_some() { (HALF - 0.4, up + 0.3) } else { (HALF, up) };
                    let face = [at(s, out, a, 0.0), at(s, out, a, up), at(s, out, b, up), at(s, out, b, 0.0)];
                    let wrong = s == 0 && turned.is_some_and(|[from, to]| a >= from && b <= to);
                    if wrong { [face[3], face[2], face[1], face[0]] } else { face }
                })
                .collect();
            put("ring", &top);
            put("cliff", &cliff);
            if let Some(whole) = step {
                let covered = steps.iter().filter(|&&(s, a, _)| whole || s != 0 || !(100.0..130.0).contains(&a));
                let step: Vec<_> = covered.map(|&(s, a, b)| [at(s, HALF - 0.4, a, up), at(s, HALF, a, up), at(s, HALF, b, up), at(s, HALF - 0.4, b, up)]).collect();
                put("step", &step);
            }
        }
        b.finish()
    }

    #[test]
    fn a_cliff_that_looks_into_the_earth_is_a_hole_with_its_place_length_and_height() {
        let t = read(&pack(Some(4.0), Some([100.0, 130.0]))).expect("read");
        assert_eq!(t.verdict(), Verdict::Hole, "{}", t.text());
        let [h] = t.own[..] else { panic!("{}", t.text()) };
        assert!(h.side == 0 && (h.along[0] - 100.0).abs() <= 1.0 && (h.along[1] - 130.0).abs() <= 1.0, "{h:?}");
        assert!((h.long - 30.0).abs() <= 1.0 && (h.high - 4.0).abs() <= 0.3 && h.from.abs() < 0.01, "{h:?}");
        assert!(t.backs.iter().any(|b| b.0 == "cliff" && b.1 == 0), "{}", t.text());
        assert!(t.turned.iter().any(|b| b.0 == "cliff" && b.1 == 0), "{}", t.text());
        assert!(t.text().starts_with("try: HOLE at 250 m, "), "{}", t.text());
    }

    #[test]
    fn a_slot_that_one_sees_only_from_above_is_a_hole_and_a_level_step_shuts_it() {
        let of = |whole| read(&saying(Some(1.0), None, None, Some(whole))).expect("read");
        let t = of(true);
        assert_eq!(t.verdict(), Verdict::Shut, "{}", t.text());
        let t = of(false);
        let [h] = t.own[..] else { panic!("{}", t.text()) };
        assert!(h.side == 0 && (h.along[0] - 100.0).abs() <= 1.0 && (h.along[1] - 130.0).abs() <= 1.0, "{h:?}");
    }

    #[test]
    fn only_what_the_zone_calls_open_with_a_reason_may_be_open() {
        let said = |side: &str, from: f32, to: f32, why: &str| Some(vec![MeantOpen { side: side.into(), from, to, why: why.into() }]);
        let of = |open| read(&saying(Some(4.0), Some([100.0, 130.0]), open, None));
        let t = of(said("west", 100.0, 130.0, "a river")).expect("read");
        assert!(t.verdict() == Verdict::Shut && t.meant.len() == 1 && t.text().contains("meant to be open, a river"), "{}", t.text());
        // Elsewhere, or for a part of it only: a hole as before, and the word that covers nothing is named.
        for open in [said("east", 100.0, 130.0, "a river"), said("west", 100.0, 120.0, "a river")] {
            let t = of(open).expect("read");
            assert!(t.verdict() == Verdict::Hole && t.meant.is_empty() && t.shut_after_all.len() == 1, "{}", t.text());
        }
        for open in [said("west", 100.0, 130.0, " "), said("up", 100.0, 130.0, "a river"), said("west", 130.0, 100.0, "a river")] {
            assert!(of(open).is_err());
        }
    }

    #[test]
    fn a_cook_that_shuts_borders_stops_at_a_hole_of_the_pack() {
        let options = crate::Options { rounded: true, ..Default::default() };
        let e = crate::rim::cook_shut(&pack(Some(4.0), Some([100.0, 130.0])), &options, None).expect_err("a hole");
        assert!(e.contains("HOLE at 250 m") && e.contains("west from ") && e.contains(" m high"), "{e}");
    }

    #[test]
    fn the_same_cliff_the_right_way_round_is_shut() {
        let t = read(&pack(Some(4.0), None)).expect("read");
        assert_eq!(t.verdict(), Verdict::Shut, "{}", t.text());
        assert!(t.looks > 1000 && t.backs.is_empty() && t.turned.is_empty(), "{}", t.text());
    }

    /// An island in the sky: nothing of it comes near the line, and the ring's own wall hangs from the ring's edge, away from the island.
    #[test]
    fn round_an_island_the_wall_that_hangs_from_the_ring_is_judged() {
        let island = |wall: bool| {
            let mut b = PackBuilder::new("try", [-290.0, -30.0, -290.0, 290.0, 30.0, 290.0]);
            let at = |side: usize, out: f32, along: f32, y: f32| match side {
                0 => [-out, y, along],
                1 => [out, y, -along],
                2 => [-along, y, -out],
                _ => [along, y, out],
            };
            let mut put = |name: &str, faces: Vec<[[f32; 3]; 4]>| {
                let tris: Vec<[u32; 3]> = (0..faces.len() as u32).flat_map(|k| [[k * 4, k * 4 + 1, k * 4 + 2], [k * 4, k * 4 + 2, k * 4 + 3]]).collect();
                let m = b.mesh(name, &faces.concat(), &tris, &[]);
                b.place(m, 0, Kind::Static, &[IDENTITY]);
            };
            put("island", (0..4).map(|s| [[0.0; 3], at(s, 100.0, -100.0, 0.0), at(s, 100.0, 100.0, 0.0), [0.0; 3]]).collect());
            put("ring", (0..4).map(|s| [at(s, HALF, -HALF, -12.0), at(s, 281.25, -281.25, -12.0), at(s, 281.25, 281.25, -12.0), at(s, HALF, HALF, -12.0)]).collect());
            if wall {
                put("wall", (0..4).map(|s| [at(s, HALF + 1.0, -HALF, -25.0), at(s, HALF, -HALF, -12.0), at(s, HALF, HALF, -12.0), at(s, HALF + 1.0, HALF, -25.0)]).collect());
            }
            read(&b.finish()).expect("read")
        };
        let (with, without) = (island(true), island(false));
        assert_eq!(with.verdict(), Verdict::Shut, "{}", with.text());
        assert_eq!(without.verdict(), Verdict::NotJudged, "{}", without.text());
    }

    #[test]
    fn without_a_ring_nothing_is_judged() {
        let t = read(&pack(None, None)).expect("read");
        assert_eq!((t.verdict(), t.both), (Verdict::NotJudged, [0.0; 4]), "{}", t.text());
        assert!(!t.text().contains("SHUT"), "{}", t.text());
    }
}
