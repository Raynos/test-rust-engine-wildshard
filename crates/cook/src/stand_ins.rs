//! Plain shapes that take over from fuller ones far away: whose light they get, and how far apart in light the two
//! are when one goes and the other stays.

use crate::light::{Instead, Shade, Thing};
use crate::scene::{Placement, Set, Source};
use crate::wspack::Far;
use glam::{Affine3A, Mat3, Vec3};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};
use std::collections::BTreeMap;
use std::sync::Arc;

/// Where a shape that stands in for others from afar has its light from.
#[derive(Clone, Debug)]
pub enum LightOf {
    /// The others are lit as copies: this is their light, each counted by how much of it is seen.
    Copy([f32; 2]),
    /// One of the others is lit point by point. So is this one, as if it stood there alone.
    Without(Instead),
}

impl LightOf {
    pub fn without(&self) -> Option<&Instead> {
        match self {
            Self::Copy(_) => None,
            Self::Without(t) => Some(t),
        }
    }
}

pub type Place = (usize, [u32; 12]);

pub fn place_key(space: usize, to: &Affine3A) -> Place {
    (space, to.to_cols_array().map(f32::to_bits))
}

/// Metres at which the last of a set is gone. One without a distance of its own goes before what stays.
fn end(s: &Set) -> f32 {
    match s.leave {
        Some(l) => l[1],
        None if s.far == Far::None => 1e6,
        None => f32::INFINITY,
    }
}

/// How far two boxes may be from being the same, as a share of the larger one. Whole layers of a zone also stand in
/// one place, and have nothing to do with each other.
const APART: f32 = 0.4;

/// Those of `list` (sets, and which copy) that `s` takes over from: together they fill much the same box, and all of
/// them leave before it does. A tree is often two of them, its crown and its trunk.
fn replaced(s: &Set, list: &[(usize, usize)], sources: &[Source], sets: &[Set]) -> Vec<(usize, usize)> {
    let own = &sources[s.mesh];
    let sizes = |a: &Source| (own.max - own.min).max(a.max - a.min).max(Vec3::splat(1e-3));
    let mut found: Vec<_> = list
        .iter()
        .copied()
        .filter(|&(i, _)| {
            let m = &sources[sets[i].mesh];
            let room = sizes(m) * APART;
            !std::ptr::eq(&sets[i], s) && end(&sets[i]) < end(s)
                && (slimmer(own, m) || m.min.cmpge(own.min - room).all() && m.max.cmple(own.max + room).all())
        })
        .collect();
    found.sort_unstable();
    let (min, max) = found.iter().fold((Vec3::INFINITY, Vec3::NEG_INFINITY), |(a, b), &(i, _)| {
        (a.min(sources[sets[i].mesh].min), b.max(sources[sets[i].mesh].max))
    });
    let size = (max - min).max(own.max - own.min).max(Vec3::splat(1e-3));
    let off = (min - own.min).abs().max((max - own.max).abs()) / size;
    // Nor is a cave the stand-in of the many things in it.
    let alike = found.iter().any(|&(i, _)| overlap(own, &sources[sets[i].mesh]));
    let slim = found.iter().any(|&(i, _)| slimmer(own, &sources[sets[i].mesh]));
    if !slim && (!alike || off.max_element() > APART) {
        found.clear();
    }
    found
}

/// Whether `own` lies within `full` and is as high: the plain trunk of a tree has lost the branches that make the
/// full one's box so wide.
fn slimmer(own: &Source, full: &Source) -> bool {
    let size = (full.max - full.min).max(Vec3::splat(1e-3));
    let (low, high) = ((own.min - full.min) / size, (full.max - own.max) / size);
    low.min(high).min_element() > -0.01 && low.y.max(high.y) < 0.05
}

/// Of these, what is on the screen just before `s` takes over: those that leave together with the last that is like
/// it, a crown or none. The branches of a tree may stay longer than its leaves, and are no crown.
fn last(s: &Set, list: &[(usize, usize)], crowns: &[bool], sets: &[Set]) -> Vec<(usize, usize)> {
    let crown = |s: &Set| crowns[s.mesh];
    let stays = list.iter().filter(|g| crown(&sets[g.0]) == crown(s)).map(|g| end(&sets[g.0])).fold(0.0, f32::max);
    list.iter().copied().filter(|&(i, _)| end(&sets[i]) == stays).collect()
}

/// Whether what two boxes share is over half of the larger one.
fn overlap(a: &Source, b: &Source) -> bool {
    let fills = |min: Vec3, max: Vec3| (max - min).max(Vec3::splat(0.01)).element_product();
    let (min, max) = (a.min.max(b.min), a.max.min(b.max));
    min.cmple(max).all() && fills(min, max) * 2.0 > fills(a.min, a.max).max(fills(b.min, b.max))
}

/// A stand-in may start so much nearer by than its thing begins to thin out, as a share. `stream::fulls` finds the pairs by it.
const EARLY: f32 = 0.9;

/// A stand-in with a distance has to be whole where the first of what it stands for begins to thin out, or nothing would stand there.
/// So at each of its places something has to leave that it can stand for, and all of that from the same distance on, or up to a
/// tenth further off. Else this says what is wrong, with the names.
pub fn starts(sources: &[Source], sets: &[Set], name: impl Fn(&Set) -> String) -> crate::wspack::Result<()> {
    if sets.iter().all(|s| s.starts.is_none()) {
        return Ok(());
    }
    let there = places(sets, |_| true);
    for s in sets {
        let Some(from) = s.starts else { continue };
        for p in &s.list {
            let others = there.get(&place_key(s.space, &p.to)).map(|list| replaced(s, list, sources, sets)).unwrap_or_default();
            let who = || format!("{} at {:.1?} starts at {from} m", name(s), p.to.translation.to_array());
            if others.is_empty() {
                return Err(format!("{}, but nothing leaves at its place that it could stand in for", who()));
            }
            for (i, _) in others {
                let what = name(&sets[i]);
                let Some([thin, _]) = sets[i].leave else {
                    return Err(format!("{}, but {what} in its place has no distance of its own: give that a `gone` and a `thin`", who()));
                };
                if !(from <= thin * 1.0001 && from >= thin * EARLY * 0.9999) {
                    return Err(format!("{}, and {what} in its place thins out from {thin} m: let it start there, or up to a tenth before", who()));
                }
            }
        }
    }
    Ok(())
}

/// Every place of the sets that `take` accepts, with what stands there.
fn places(sets: &[Set], take: impl Fn(&Set) -> bool) -> FxHashMap<Place, Vec<(usize, usize)>> {
    let mut there: FxHashMap<Place, Vec<(usize, usize)>> = FxHashMap::default();
    for (i, s) in sets.iter().enumerate().filter(|(_, s)| s.mover.is_none() && take(s)) {
        for (k, p) in s.list.iter().enumerate() {
            there.entry(place_key(s.space, &p.to)).or_default().push((i, k));
        }
    }
    there
}

/// How much of each mesh is seen from around, all of them standing in one place. Kept, since many places are alike.
struct Shares<'a>(&'a Shade, std::sync::Mutex<FxHashMap<Vec<usize>, Arc<[f32]>>>);

impl Shares<'_> {
    fn of(&self, list: &[(usize, usize)], sets: &[Set]) -> Arc<[f32]> {
        let meshes: Vec<usize> = list.iter().map(|&(i, _)| sets[i].mesh).collect();
        if let Some(s) = self.1.lock().unwrap().get(&meshes) {
            return s.clone();
        }
        let s: Arc<[f32]> = self.0.seen(&meshes).into();
        self.1.lock().unwrap().insert(meshes, s.clone());
        s
    }
}

fn mean(lights: impl Iterator<Item = [f32; 2]>, shares: &[f32]) -> [f32; 2] {
    lights.zip(shares).fold([0.0; 2], |a, (l, w)| [a[0] + l[0] * w, a[1] + l[1] * w])
}

/// A shape that leaves often has a plainer one in the same place, which stays longer and throws no shade. That one
/// lies inside the first, whose shade would make it dark, and it would show as soon as the first is gone.
#[derive(Default)]
pub struct StandIns(FxHashMap<(usize, Place), LightOf>);

impl StandIns {
    /// `crowns`: by mesh, whether it is a crown of leaves. `light`: that of a copy of the set with this number, or None if the set is lit point by point. For a crown,
    /// which is its last argument, it gives a mean then: its leaves are too few to have shade of their own.
    pub fn find(sources: &[Source], crowns: &[bool], sets: &[Set], shade: &Shade, light: impl Fn(usize, &Placement, bool) -> Option<[f32; 2]> + Sync) -> Self {
        let quiet: Vec<&Set> = sets.iter().filter(|s| !s.shade && s.mover.is_none()).collect();
        let wanted: FxHashSet<_> = quiet.iter().flat_map(|s| s.list.iter().map(|p| place_key(s.space, &p.to))).collect();
        let mut there = places(sets, |s| s.shade && end(s).is_finite());
        there.retain(|k, _| wanted.contains(k));
        let shares = Shares(shade, Default::default());
        let list: Vec<_> = quiet
            .par_iter()
            .flat_map_iter(|s| s.list.iter().map(move |p| (*s, p)))
            .filter_map(|(s, p)| {
                let to = place_key(s.space, &p.to);
                let others = replaced(s, there.get(&to)?, sources, sets);
                if others.is_empty() {
                    return None;
                }
                let mut seen = last(s, &others, crowns, sets);
                if seen.is_empty() {
                    seen = others.clone();
                }
                let crown = crowns[s.mesh];
                let lights: Option<Vec<_>> = seen.iter().map(|&(i, k)| light(i, &sets[i].list[k], crown)).collect();
                let light = match lights {
                    Some(l) => LightOf::Copy(mean(l.into_iter(), &shares.of(&seen, sets))),
                    None => LightOf::Without(Instead {
                        gone: others.iter().map(|&(i, _)| Thing::new(sets[i].mesh, p.to, sets[i].casts)).collect(),
                        // (on itself it throws the shade that these threw on themselves, though by day it throws none on others)
                        here: Thing::new(s.mesh, p.to, s.casts || s.own_light && others.iter().any(|&(i, _)| sets[i].casts)),
                    }),
                };
                Some(((s.mesh, to), light))
            })
            .collect();
        Self(list.into_iter().collect())
    }

    pub fn len(&self) -> usize {
        self.0.len()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn of(&self, set: &Set, to: &Affine3A) -> Option<&LightOf> {
        if set.shade || set.mover.is_some() || self.is_empty() {
            return None;
        }
        self.0.get(&(set.mesh, place_key(set.space, to)))
    }
}

/// The mean light of a shape that is lit point by point, taken at places spread evenly over its surface.
///
/// Sun is there or not at each place, so a mean over 48 of them is easily off by 20 of 255. Among many copies that
/// evens out. A shape that stands only a few times is looked at in a thousand places.
pub fn over_surface(src: &Source, to: &Affine3A, both_sides: bool, copies: usize, light: impl Fn(Vec3, Vec3) -> [f32; 2]) -> [f32; 2] {
    let places: usize = if copies > 16 { 48 } else { 1024 };
    let turn = Mat3::from(to.matrix3);
    let flip = turn.determinant().signum();
    let faces: Vec<(Vec3, Vec3)> = src
        .tris
        .iter()
        .map(|t| {
            let [a, b, c] = t.map(|v| to.transform_point3(src.pos[v as usize]));
            ((a + b + c) / 3.0, (b - a).cross(c - a) * flip)
        })
        .collect();
    let all: f32 = faces.iter().map(|f| f.1.length()).sum();
    let (mut sum, mut passed, mut n) = ([0.0; 2], 0.0, 0);
    for (at, up) in faces {
        passed += up.length();
        while n < places && passed >= all * (n as f32 + 0.5) / places as f32 {
            let up = up.normalize_or(Vec3::Y);
            let mut l = light(at, up);
            if both_sides {
                let b = light(at, -up);
                l = [l[0].max(b[0]), l[1].max(b[1])];
            }
            sum = [sum[0] + l[0], sum[1] + l[1]];
            n += 1;
        }
    }
    sum.map(|v| v / n.max(1) as f32)
}

/// Sun and sky may be this far apart, of 255, before and after one shape takes over from others.
const JUMP: f32 = 6.0;
/// Places looked at for each kind.
const LOOKS: usize = 64;

/// For each kind of shape that takes over from others: the mean light of both sides. `light`: that of one copy of a
/// set, as it is in the file. Looks at every shape, whatever its marks, so that it also finds what the rule above
/// misses, but only at sets that `solid` accepts. Gives all lines, and those whose kinds are too far apart.
#[allow(clippy::too_many_arguments)]
pub fn swaps(sources: &[Source], crowns: &[bool], sets: &[Set], shade: &Shade, solid: impl Fn(&Set) -> bool, names: impl Fn(usize) -> String, light: impl Fn(usize, &Placement) -> [f32; 2] + Sync) -> [Vec<String>; 2] {
    let there = places(sets, &solid);
    let shares = Shares(shade, Default::default());
    // By the shape that stays and those that leave. In the order of the sets, so that the report is always the same.
    let mut kinds: BTreeMap<(usize, Vec<usize>), Vec<usize>> = BTreeMap::new();
    for (i, s) in sets.iter().enumerate().filter(|(_, s)| s.mover.is_none() && solid(s)) {
        for (k, p) in s.list.iter().enumerate() {
            let list = &there[&place_key(s.space, &p.to)];
            if list.len() > 1 {
                let gone = last(s, &replaced(s, list, sources, sets), crowns, sets);
                // Two pieces of one layer may be much alike in size and still have nothing to do with each other.
                if !gone.is_empty() && gone.iter().all(|&(g, _)| sets[g].leave.is_some()) {
                    kinds.entry((i, gone.into_iter().map(|g| g.0).collect())).or_default().push(k);
                }
            }
        }
    }
    let mut out = [vec![], vec![]];
    for ((i, gone), list) in kinds {
        let share = shares.of(&gone.iter().map(|&g| (g, 0)).collect::<Vec<_>>(), sets);
        let step = list.len().div_ceil(LOOKS);
        let picked: Vec<usize> = list.iter().copied().step_by(step).collect();
        let pairs: Vec<[[f32; 2]; 2]> = picked
            .par_iter()
            .map(|&k| {
                let p = &sets[i].list[k];
                [mean(gone.iter().map(|&g| light(g, p)), &share), light(i, p)]
            })
            .collect();
        let n = pairs.len() as f32;
        let middle = |side: usize, c: usize| pairs.iter().map(|p| p[side][c]).sum::<f32>() / n * 255.0;
        let [full, plain] = [0, 1].map(|side| [middle(side, 0), middle(side, 1)]);
        let far = |p: &[[f32; 2]; 2]| (p[0][0] - p[1][0]).abs().max((p[0][1] - p[1][1]).abs()) * 255.0;
        let off = pairs.iter().filter(|p| far(p) > JUMP).count();
        let from: Vec<String> = gone.iter().map(|&g| names(g)).collect();
        let line = format!(
            "light where {} takes over from {}: sun {:.0} then {:.0}, sky {:.0} then {:.0} of 255 on the mean; {off} of {} places looked at are over {JUMP} apart ({} in all)",
            names(i), from.join(" + "), full[0], plain[0], full[1], plain[1], pairs.len(), list.len()
        );
        if (0..2).any(|c| (full[c] - plain[c]).abs() > JUMP) {
            out[1].push(line.clone());
        }
        out[0].push(line);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Of a crown that stands once every leaf may have sun or none, and a stand-in gets the mean of them.
    #[test]
    fn the_light_of_a_single_crown_is_more_than_a_lucky_guess() {
        let mut dice = 1u32;
        let mut next = || {
            dice = dice.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (dice >> 8) as f32 / (1u32 << 24) as f32
        };
        for share in [0.1f32, 0.3, 0.6] {
            // Leaves of one size, each in a place of its own, `share` of them in the sun.
            let mut src = Source { pos: vec![], nrm: vec![], uv: vec![], col: vec![], extra: vec![], tris: vec![], flat: true, leaf: Some(1), min: Vec3::ZERO, max: Vec3::ONE };
            let sunny: Vec<bool> = (0..5000).map(|_| next() < share).collect();
            for i in 0..5000 {
                let at = Vec3::new(i as f32 * 10.0, 0.0, 0.0);
                src.pos.extend([at, at + Vec3::Z, at + Vec3::X]);
                src.tris.push([0, 1, 2].map(|k| i as u32 * 3 + k));
            }
            let truth = sunny.iter().filter(|s| **s).count() as f32 / 5000.0;
            let light = |at: Vec3, _: Vec3| [sunny[(at.x / 10.0) as usize] as u32 as f32; 2];
            let l = over_surface(&src, &Affine3A::IDENTITY, false, 1, light);
            assert!((l[0] - truth).abs() * 255.0 < 12.0, "{} instead of {} of 255", l[0] * 255.0, truth * 255.0);
        }
    }
}
