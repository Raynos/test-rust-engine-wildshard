//! Whether the feet stay where they stand, and whether a loop's end meets its beginning: for every movement of a `.wslife`.
//! Everybody goes their round as they do in the game, at sixty pictures a second.

use actors::{Moment, Rounds, mix};
use format::NONE;
use format::life::{BOX, CORNER, Life, Shown, move_flags};
use glam::{Vec3, Vec4};
use std::collections::{BTreeMap, BTreeSet};

/// What one sees of a movement. Metres.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Feet {
    /// How far a foot slides while it stands, a second at the most: in the middle one, and in the worst but a fiftieth.
    pub usual: f32,
    pub worst: f32,
    /// How many times a foot stood.
    pub steps: usize,
    /// How far the body goes over the seam of its loop, and at the most between two other moments.
    pub seam: f32,
    pub inside: f32,
}

/// What a player doesn't see. The game that the first people came out of slides 0.20 and 0.28 itself, where somebody drags
/// their feet or turns a corner; at 0.40 and more it looks like ice.
const USUAL: f32 = 0.22;
const WORST: f32 = 0.32;
/// A seam may be so many times the largest step inside its loop, and one as small as this is never seen.
const SEAM: f32 = 1.3;
const SMALL: f32 = 0.08;

impl Feet {
    /// What is wrong with it, if anything is.
    pub fn wrong(&self) -> Option<&'static str> {
        if self.usual > USUAL || self.worst > WORST {
            return Some("the feet slide: was it made for another pace or a body of another size, or does its way turn on the spot?");
        }
        (self.seam > SMALL && self.seam > SEAM * self.inside).then_some("its end doesn't meet its beginning")
    }
}

/// Seconds of everybody's round that are looked at, and between two looks.
const LONG: f64 = 60.0;
const DT: f64 = 1.0 / 60.0;
/// Soles are what is as low in the resting body, and a foot stands while it is as low as this.
const SOLE: f32 = 0.03;
const STANDS: f32 = 0.012;
/// A foot that goes ahead of its body this much faster than the body itself, while another one stands, is on its way to
/// the next step, however low it goes.
const AHEAD: f32 = 1.5;
/// Whoever goes over from one movement into another does two at once: that says nothing of either.
const SETTLES: f64 = 0.6;

/// A corner: where it is in the resting body, and its bones with their weights.
#[derive(Clone, Copy)]
struct Corner {
    at: Vec3,
    bones: [usize; 4],
    weights: [f32; 4],
}
/// Every corner of a form's finest level, once.
fn corners(shown: &Shown, list: u32) -> Vec<Corner> {
    let (b, l) = (&shown.body, shown.body.lists[list as usize]);
    let own: BTreeSet<_> = b.indexes[l.first as usize..(l.first + l.many) as usize].iter().collect();
    let part = |c: &[u8], i: usize| f32::from(u16::from_le_bytes([c[i], c[i + 1]])) / 65535.0 * BOX;
    let read = |&n: &u16| {
        let c = &b.corners[(l.base as usize + n as usize) * CORNER..][..CORNER];
        Corner {
            at: Vec3::from(b.low) + Vec3::new(part(c, 0), part(c, 2), part(c, 4)),
            bones: [16, 17, 18, 19].map(|k| c[k] as usize),
            weights: [20, 21, 22, 23].map(|k| f32::from(c[k]) / 255.0),
        }
    };
    own.into_iter().map(read).collect()
}
/// Where a corner is while the body is in these moments.
fn placed(shown: &Shown, c: &Corner, now: &[Moment]) -> Vec3 {
    let (b, mut v) = (&shown.body, Vec3::ZERO);
    for (&bone, &weight) in c.bones.iter().zip(&c.weights).filter(|w| *w.1 > 0.0) {
        for m in now {
            let at = (m.which as usize * b.bones as usize + bone) * 12;
            let row = |k: usize| Vec4::from_slice(&b.moments[at + k * 4..]).dot(c.at.extend(1.0));
            v += Vec3::new(row(0), row(1), row(2)) * weight * m.weight;
        }
    }
    v
}
/// The soles by foot. A foot hangs on a leg; a tool that touches the ground may slide.
fn feet(life: &Life, form: usize, all: &[Corner]) -> Vec<Vec<Corner>> {
    let s = life.skeletons[life.forms[form].skeleton as usize];
    let deep = |mut bone: usize| {
        (0..s.bones).take_while(|_| {
            let up = life.bones[s.first_bone as usize + bone].parent;
            if up != NONE {
                bone = up as usize;
            }
            up != NONE
        }).count()
    };
    let mut by = BTreeMap::<bool, Vec<Corner>>::new();
    let mut by_bone = BTreeMap::<usize, Vec<Corner>>::new();
    for c in all.iter().filter(|c| c.at.y < SOLE && deep(c.bones[0]) >= 3) {
        by_bone.entry(c.bones[0]).or_default().push(*c);
    }
    // Two legs: toes and heel are one foot. More: each its own.
    if by_bone.len() <= 4 {
        for c in by_bone.values().flatten() {
            by.entry(c.at.x > 0.0).or_default().push(*c);
        }
        return by.into_values().collect();
    }
    by_bone.into_values().collect()
}
/// Does a foot that went so far between two pictures swing, while its body went so far?
fn swings(foot: Vec3, body: Vec3, another_stands: bool) -> bool {
    let far = body.with_y(0.0).length();
    another_stands && far > 1e-4 && foot.dot(body.with_y(0.0) / far) > AHEAD * far
}
/// One in so many, but at the most about `n`.
fn some<T: Copy>(all: &[T], n: usize) -> Vec<T> {
    all.iter().step_by((all.len() / n).max(1)).copied().collect()
}

/// By movement.
pub fn feet_of(life: &Life, shown: &Shown) -> Vec<Feet> {
    let mut out = vec![Feet::default(); life.moves.len()];
    let mut slid = vec![Vec::new(); life.moves.len()];
    let bodies: Vec<_> = life.forms.iter().map(|f| corners(shown, f.levels[0])).collect();
    let rounds = Rounds::new(life);
    let mut now_in = Vec::new();
    for (i, a) in life.actors.iter().enumerate() {
        let form = a.form as usize;
        let feet: Vec<_> = feet(life, form, &bodies[form]).iter().map(|f| some(f, 24)).collect();
        for (n, foot) in feet.iter().enumerate() {
            // Since when it stands, the corner that carries it, and how far it has slid: by movement.
            let mut stood: Option<(usize, usize, Vec3, f32)> = None;
            let mut since = 0;
            let (mut last, mut same) = (None, 0.0);
            // Where its corners and its body were a picture ago.
            let mut before: Option<(Vec<Vec3>, Vec3)> = None;
            for k in 0..(LONG / DT) as usize {
                let time = k as f64 * DT;
                let now = rounds.at(life, i, time);
                same = if last == Some((now.does.which, now.on_way)) { same + DT } else { 0.0 };
                last = Some((now.does.which, now.on_way));
                if now.hidden || same < SETTLES {
                    (stood, before) = (None, None);
                    continue;
                }
                let which = now.does.which as usize;
                now_in.clear();
                let act = &life.moves[which];
                mix(act, life.firsts[which], now.does.since.map_or(time, f64::from), 1.0, &mut now_in);
                // Who goes a way without walking stands on something that goes: a boat, a cart.
                let rides = now.on_way && act.speed == 0.0;
                let (at, yaw) = if rides { (Vec3::ZERO, 0.0) } else { (now.at, now.yaw) };
                let (s, c) = yaw.sin_cos();
                let on_ground = |corner: &Corner| {
                    let v = placed(shown, corner, &now_in) * a.size;
                    at + Vec3::new(c * v.x + s * v.z, v.y, c * v.z - s * v.x)
                };
                let is_low = |v: Vec3| v.y - at.y < STANDS * a.size;
                let all: Vec<_> = foot.iter().map(on_ground).collect();
                let Some((low, &sole)) = all.iter().enumerate().min_by(|a, b| a.1.y.total_cmp(&b.1.y)) else { break };
                let another = || feet.iter().enumerate().any(|(o, f)| o != n && f.iter().any(|c| is_low(on_ground(c))));
                let swings = is_low(sole)
                    && before.as_ref().is_some_and(|(was, body)| swings(sole - was[low], at - *body, another()));
                let stands = is_low(sole) && !swings;
                let far = stood.map(|(_, was, from, far)| if swings { far } else { far + (all[was] - from).with_y(0.0).length() });
                before = Some((all, at));
                since += 1;
                match (stands, stood) {
                    (true, Some(_)) if since as f64 * DT < 1.0 => stood = Some((which, low, sole, far.unwrap_or(0.0))),
                    (true, was) => {
                        slid[which].extend(was.and(far));
                        (stood, since) = (Some((which, low, sole, 0.0)), 0);
                    }
                    (false, Some((which, _, _, far))) => {
                        slid[which].push(far);
                        stood = None;
                    }
                    _ => {}
                }
            }
            if let Some((which, _, _, far)) = stood {
                slid[which].push(far);
            }
        }
    }
    for (f, mut all) in out.iter_mut().zip(slid) {
        all.sort_by(f32::total_cmp);
        if let Some(most) = all.len().checked_sub(1) {
            (f.usual, f.worst, f.steps) = (all[most / 2], all[most * 49 / 50], all.len());
        }
    }
    for (k, (f, m)) in out.iter_mut().zip(&life.moves).enumerate() {
        if m.flags & move_flags::LOOPS == 0 || m.moments < 3 {
            continue;
        }
        let Some(form) = life.forms.iter().position(|f| f.skeleton == m.skeleton) else { continue };
        let body = some(&bodies[form], 200);
        let at = |n: u32| {
            let one = [Moment { which: life.firsts[k] + n % m.moments, weight: 1.0 }];
            body.iter().map(|c| placed(shown, c, &one)).collect::<Vec<_>>()
        };
        let mut before = at(0);
        for n in 1..=m.moments {
            let next = at(n);
            let far = before.iter().zip(&next).map(|(a, b)| a.distance(*b)).fold(0.0, f32::max);
            if n == m.moments { f.seam = far } else { f.inside = f.inside.max(far) }
            before = next;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_what_one_sees_is_wrong() {
        let good = Feet { usual: 0.2, worst: 0.28, steps: 50, seam: 0.2, inside: 0.2 };
        assert_eq!(good.wrong(), None);
        assert!(Feet { usual: 0.3, ..good }.wrong().is_some());
        assert!(Feet { worst: 0.5, ..good }.wrong().is_some());
        assert!(Feet { seam: 0.3, ..good }.wrong().is_some());
        assert_eq!(Feet { seam: 0.05, inside: 0.01, ..good }.wrong(), None);
    }

    #[test]
    fn a_foot_that_swings_low_over_the_ground_does_not_slide() {
        // A walk at 1.35 m/s, centimetres in a sixtieth: the body, a foot on its way, one that stands, one on ice.
        let along = |cm: f32| Vec3::new(0.6, 0.0, 0.8) * cm;
        assert!(swings(along(6.9), along(2.25), true));
        assert!(!swings(along(0.1), along(2.25), true));
        assert!(!swings(along(2.25), along(2.25), true));
        // Nobody walks with no foot on the ground: that one slides, however fast it is.
        assert!(!swings(along(6.9), along(2.25), false));
        assert!(!swings(along(6.9), Vec3::ZERO, true));
    }
}
