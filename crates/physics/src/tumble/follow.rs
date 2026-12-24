//! A page's side of crates that a server decides about. What oneself pushes moves at once, by the same rules as at the
//! server, and is drawn gently to where the server has it: compared with where it was here when oneself stood where the
//! server had one then. All else is simply where the server says.

use super::*;
use std::collections::VecDeque;

/// Where the server has a thing. Places are those of its middle, in the zone's own metres; `None`: it is at home.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Told {
    pub thing: usize,
    /// As late as other people are drawn.
    pub late: Option<(Vec3, Quat)>,
    /// By its last word.
    pub last: Option<(Vec3, Quat)>,
    /// It is on its way.
    pub moves: bool,
}

/// Most of a difference is gone in three times so many seconds: of what oneself pushes, and of all else.
const MENDS: f32 = 0.15;
const SLIDES: f32 = 0.12;
/// But not faster than so many metres and radians a second.
const MENDS_AT: f32 = 2.5;
const TURNS_AT: f32 = 4.0;
/// Less than this doesn't matter while it moves.
const FINE: f32 = 0.004;
/// Further off than this it is somewhere else at once.
const LEAPS: f32 = 3.0;
/// Seconds that one's own word about a thing counts after the last touch, once it lies still, and at the longest.
const HOLDS_STILL: f32 = 0.7;
const HOLDS_LONG: f32 = 4.0;
/// Pictures that are remembered: a second at 120.
const KEPT: usize = 128;

/// Something that oneself has pushed.
struct Mine {
    thing: usize,
    /// Seconds since the last touch, and since it last moved.
    touched: f32,
    still: f32,
    /// Where it was at which time of the page's own clock, as far as it had been mended by now.
    past: VecDeque<(f64, Vec3, Quat)>,
    /// What is still missing to the server's.
    wrong: (Vec3, Quat),
}

/// Something that follows.
struct Led {
    thing: usize,
    /// Where it was put last, and how much of that is still to go.
    put: Block,
    off: (Vec3, Quat),
}

#[derive(Default)]
pub(super) struct Follows {
    mine: Vec<Mine>,
    led: Vec<Led>,
    told: Vec<Told>,
    /// The time in the last word that was compared.
    yours: Option<f64>,
}

impl Follows {
    pub fn is_mine(&self, thing: usize) -> bool {
        self.mine.iter().any(|m| m.thing == thing)
    }
    pub fn let_go(&mut self, thing: usize) {
        self.mine.retain(|m| m.thing != thing);
    }
    /// Oneself, or something that oneself pushed, moves it now. It goes on as fast as it was led.
    pub fn touched(&mut self, thing: usize, b: &mut RigidBody) {
        if b.is_kinematic() {
            let (v, w) = (b.linvel(), b.angvel());
            b.set_body_type(RigidBodyType::Dynamic, true);
            b.set_linvel(v, true);
            b.set_angvel(w, true);
        }
        match self.mine.iter_mut().find(|m| m.thing == thing) {
            Some(m) => m.touched = 0.0,
            None => self.mine.push(Mine {
                thing,
                touched: 0.0,
                still: 0.0,
                past: VecDeque::with_capacity(KEPT),
                wrong: (Vec3::ZERO, Quat::IDENTITY),
            }),
        }
    }
}

impl Mine {
    /// Where it was then, between two pictures.
    fn at(&self, time: f64) -> Option<(Vec3, Quat)> {
        let next = self.past.partition_point(|p| p.0 <= time);
        let before = self.past.get(next.checked_sub(1)?)?;
        let Some(after) = self.past.get(next) else { return Some((before.1, before.2)) };
        let part = ((time - before.0) / (after.0 - before.0)) as f32;
        Some((before.1.lerp(after.1, part), before.2.slerp(after.2, part)))
    }
}

/// The part of a turn that `part` of its angle is, by the shorter way.
fn some(turn: Quat, part: f32) -> Quat {
    let turn = if turn.w < 0.0 { -turn } else { turn };
    Quat::IDENTITY.slerp(turn, part)
}

impl Tumble {
    /// With a server that decides: call it in each frame before `step`, with all things in `zone` that aren't at home
    /// there. `yours`: the time on the page's own clock, `now`, of the last place of oneself that the server has counted
    /// in, as long as one is near something.
    pub fn follow(
        &mut self,
        pages: &mut Pages,
        zone: u32,
        told: impl Iterator<Item = Told>,
        yours: Option<f64>,
        now: f64,
        dt: f32,
    ) {
        if self.homes != Homes::Told {
            self.homes = Homes::Told;
            self.follows = Follows::default();
        }
        let Some(z) = pages.things.zones.iter().position(|z| z.0 == zone) else { return };
        let mut list = std::mem::take(&mut self.follows.told);
        list.clear();
        list.extend(told.filter(|t| t.thing < pages.things.zones[z].1.len()));
        // All others belong at home.
        for a in pages.things.away.iter().filter(|a| a.zone == zone) {
            if !list.iter().any(|t| t.thing == a.thing) {
                list.push(Told { thing: a.thing, late: None, last: None, moves: false });
            }
        }
        if zone == self.zone {
            self.compare(pages, z, &list, yours, now, dt);
        }
        for t in &list {
            if zone != self.zone || !self.follows.is_mine(t.thing) {
                self.lead(pages, z, t, dt);
            }
        }
        self.follows.told = list;
    }

    /// The server is gone: from here on one's own page decides.
    pub fn alone(&mut self) {
        if self.homes == Homes::Told {
            (self.homes, self.follows) = (Homes::Alone, Follows::default());
            for l in self.live.iter().flatten() {
                let b = &mut self.world.bodies[l.body];
                if b.is_kinematic() {
                    b.set_body_type(RigidBodyType::Dynamic, true);
                }
            }
        }
    }

    /// How far what oneself has pushed is from where the server has it, by the same time.
    fn compare(&mut self, pages: &Pages, z: usize, told: &[Told], yours: Option<f64>, now: f64, dt: f32) {
        let is_new = yours.is_some() && yours != self.follows.yours;
        self.follows.yours = yours;
        let (loose, away) = (&pages.things.zones[z].1, &pages.things.away);
        for m in &mut self.follows.mine {
            let is_it = |l: &&Live| l.thing == m.thing;
            let Some(l) = self.live.iter().flatten().find(is_it) else {
                m.touched = f32::INFINITY;
                continue;
            };
            m.touched += dt;
            m.still = if self.world.bodies[l.body].is_sleeping() { m.still + dt } else { 0.0 };
            let of = |a: &&Away| a.zone == self.zone && a.thing == m.thing;
            let Some(a) = away.iter().find(of) else { continue };
            if m.past.len() == KEPT {
                m.past.pop_front();
            }
            // As the last frame left it.
            m.past.push_back((now - f64::from(dt) * 1000.0, a.now.at, a.now.turn));
            if let Some(yours) = yours.filter(|_| is_new)
                && let Some((at, turn)) = m.at(yours)
            {
                let last = told.iter().find(|t| t.thing == m.thing).and_then(|t| t.last);
                let home = loose.block(m.thing);
                let (to, turned) = last.unwrap_or((home.at, home.turn));
                m.wrong = (to - at, turned * turn.inverse());
            }
        }
        self.follows.mine.retain(|m| {
            let rests = m.still > HOLDS_STILL && m.touched > HOLDS_STILL;
            !rests && m.touched < HOLDS_LONG && m.wrong.0.length() < LEAPS
        });
    }

    /// One step nearer to the server's, for what oneself has pushed.
    pub(super) fn mend(&mut self) {
        let part = 1.0 - (-STEP / MENDS).exp();
        for m in &mut self.follows.mine {
            let of = |l: &&Live| l.thing == m.thing;
            let Some(l) = self.live.iter().flatten().find(of) else { continue };
            let b = &mut self.world.bodies[l.body];
            let (by, turn) = m.wrong;
            let angle = 2.0 * turn.w.abs().min(1.0).acos();
            if b.is_sleeping() || by.length() < FINE && angle < 2.0 * FINE {
                continue;
            }
            let step = (by * part).clamp_length_max(MENDS_AT * STEP);
            let turns = some(turn, part.min(TURNS_AT * STEP / angle.max(1e-6)));
            let (at, was) = (g(b.translation()), Quat::from_array(b.rotation().to_array()));
            let is = (turns * was).normalize();
            b.set_position(Pose::from_parts(v(at + step), Rotation::from_array(is.to_array())), false);
            m.wrong = (by - step, (turn * turns.inverse()).normalize());
            // Its past is mended with it, or the same mistake would count again in the next word.
            for p in &mut m.past {
                (p.1, p.2) = (p.1 + step, (turns * p.2).normalize());
            }
        }
    }

    /// After a step: what moves because something of one's own ran into it is one's own too.
    pub(super) fn find_mine(&mut self) {
        if self.homes != Homes::Told || self.follows.mine.is_empty() {
            return;
        }
        let mut new = 0u32;
        for (i, l) in self.live.iter().enumerate().filter_map(|(i, l)| Some((i, l.as_ref()?))) {
            let b = &self.world.bodies[l.body];
            if self.follows.is_mine(l.thing) || b.is_sleeping() {
                continue;
            }
            let own = |other: ColliderHandle| {
                let body = self.world.colliders.get(other).and_then(|c| c.parent());
                let of = self.live.iter().flatten().find(|o| Some(o.body) == body);
                of.is_some_and(|o| self.follows.is_mine(o.thing))
            };
            let mut pairs = self.world.narrow_phase.contact_pairs_with(b.colliders()[0]);
            if pairs.any(|p| p.has_any_active_contact() && (own(p.collider1) || own(p.collider2))) {
                new |= 1 << i;
            }
        }
        for (i, l) in self.live.iter().enumerate().filter_map(|(i, l)| Some((i, l.as_ref()?))) {
            if new >> i & 1 != 0 {
                self.follows.touched(l.thing, &mut self.world.bodies[l.body]);
            }
        }
    }

    /// Puts a thing where the server has it. From somewhere else it slides there.
    fn lead(&mut self, pages: &mut Pages, z: usize, t: &Told, dt: f32) {
        let things = &mut pages.things;
        let zone = things.zones[z].0;
        let home = things.zones[z].1.block(t.thing);
        let goal = t.late.map_or(home, |(at, turn)| Block { at, turn, ..home });
        let known = things.away.iter().position(|a| a.zone == zone && a.thing == t.thing);
        let is_led = |l: &&mut Led| l.thing == t.thing;
        if known.is_none() && goal == home || known.is_none() && things.away.len() == AWAY {
            return;
        }
        let i = known.unwrap_or_else(|| {
            let moved = self.clock;
            things.away.push(Away { zone, thing: t.thing, home, now: home, moved });
            things.away.len() - 1
        });
        let was = things.away[i].now;
        let mut off = (Vec3::ZERO, Quat::IDENTITY);
        // It is known where it was put; if it isn't there, oneself has pushed it meanwhile.
        match self.follows.led.iter_mut().find(is_led).filter(|_| zone == self.zone) {
            Some(l) if l.put == was => off = l.off,
            _ if was.at.distance(goal.at) < LEAPS => off = (was.at - goal.at, was.turn * goal.turn.inverse()),
            _ => {}
        }
        let left = (-dt / SLIDES).exp();
        off = (off.0 * left, some(off.1, left));
        if off.0.length() < 0.001 && off.1.w.abs() > 0.999_999 {
            off = (Vec3::ZERO, Quat::IDENTITY);
        }
        let slides = off.0 != Vec3::ZERO || off.1 != Quat::IDENTITY;
        let now = if slides {
            Block { at: goal.at + off.0, turn: (off.1 * goal.turn).normalize(), ..goal }
        } else {
            goal
        };
        if zone == self.zone {
            match self.follows.led.iter_mut().find(is_led) {
                Some(l) => (l.put, l.off) = (now, off),
                None => self.follows.led.push(Led { thing: t.thing, put: now, off }),
            }
        }
        let of = |l: &&Live| zone == self.zone && l.thing == t.thing;
        if let Some(l) = self.live.iter().flatten().find(of) {
            let b = &mut self.world.bodies[l.body];
            if t.moves || slides {
                if !b.is_kinematic() {
                    b.set_body_type(RigidBodyType::KinematicPositionBased, true);
                }
                b.set_next_kinematic_position(now.pose());
            } else if b.is_kinematic() || now != was || !b.is_sleeping() {
                b.set_body_type(RigidBodyType::Dynamic, false);
                b.set_position(now.pose(), false);
                b.set_linvel(Vector::ZERO, false);
                b.set_angvel(Vector::ZERO, false);
                b.sleep();
            }
        }
        if now != was {
            let a = &mut things.away[i];
            (a.now, a.moved) = (now, self.clock);
            let a = *a;
            self.shown.retain(|s| s.thing != a.thing || s.zone != zone);
            self.shown.extend(things.show(&a));
            pages.changed();
        } else if goal == home && !self.live.iter().flatten().any(|l| zone == self.zone && l.thing == t.thing) {
            // It is where it belongs, and nobody is near.
            things.away.swap_remove(i);
            pages.changed();
        }
    }
}
