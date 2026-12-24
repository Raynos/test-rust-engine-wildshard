//! A page's side of crates that a server decides about. What oneself pushes moves at once, by the same rules as at the
//! server, and is drawn gently to where the server has it: compared with where it was here when oneself stood where the
//! server had one then. All else is simply where the server says.

use super::*;
use std::collections::VecDeque;

/// Where the server has a thing. `None`: it is at home.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Told {
    pub thing: usize,
    /// As late as other people are drawn.
    pub late: Option<Lie>,
    /// By its last word.
    pub last: Option<Lie>,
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

/// When another server decides from now on: less than so many metres apart, and a thing slides at once.
const SLIDES_IN_VIEW: f32 = 0.5;
/// A page that has shown the world for less than so many seconds puts all things where they are at once.
const EARLY: f32 = 5.0;
/// Seconds from a server's first word in which its other zones still count as handed over. Later ones are new here.
const HANDS_OVER: f32 = 3.0;

/// Another server decides now, or the first one. What it has somewhere else stays until nobody sees it go.
#[derive(Default)]
pub(super) struct HandOver {
    /// Seconds that this world has run, and at which of them this server spoke first.
    pub age: f32,
    begun: Option<f32>,
    /// The zones that it has spoken of, and the things that still stay, with their zones.
    zones: Vec<u32>,
    stay: Vec<(u32, usize)>,
}
impl HandOver {
    /// It stays, and is as free as without a server until then.
    pub fn stays(&self, zone: u32, thing: usize) -> bool {
        self.stay.contains(&(zone, thing))
    }
    /// Whether a zone is handed over right now. Only once for each.
    fn is_now(&mut self, zone: u32) -> bool {
        let begun = *self.begun.get_or_insert(self.age);
        if self.zones.contains(&zone) {
            return false;
        }
        self.zones.push(zone);
        begun > EARLY && self.age - begun < HANDS_OVER
    }
}

/// Something that oneself has pushed.
struct Mine {
    thing: usize,
    /// Seconds since the last touch, and since it last moved.
    touched: f32,
    still: f32,
    /// Where it was at which time of the page's own clock, as far as it had been mended by now.
    past: VecDeque<(f64, Lie)>,
    /// What is still missing to the server's, in the zone's own metres.
    wrong: (Vec3, Quat),
}

/// Something that follows.
struct Led {
    thing: usize,
    /// Where it was put last, and how much of that is still to go, in the metres that this counts in.
    put: Lie,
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
    /// Oneself, or something that oneself pushed, moves it now: see `Tumble::loosen`.
    pub fn touched(&mut self, thing: usize) {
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
    fn at(&self, time: f64) -> Option<Lie> {
        let next = self.past.partition_point(|p| p.0 <= time);
        let before = self.past.get(next.checked_sub(1)?)?;
        let Some(after) = self.past.get(next).filter(|a| a.1.on == before.1.on) else { return Some(before.1) };
        let part = ((time - before.0) / (after.0 - before.0)) as f32;
        let (a, b) = (before.1, after.1);
        Some(Lie { on: a.on, at: a.at.lerp(b.at, part), turn: a.turn.slerp(b.turn, part) })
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
    /// in, as long as one is near something. `is_seen`: whether anything of a ball in the zone's own metres may be in
    /// the picture; see [`Tumble::new_server`].
    #[allow(clippy::too_many_arguments, reason = "all of it is another thing")]
    pub fn follow(
        &mut self,
        pages: &mut Pages,
        zone: u32,
        told: impl Iterator<Item = Told>,
        yours: Option<f64>,
        now: f64,
        dt: f32,
        is_seen: &dyn Fn(Vec3, f32) -> bool,
    ) {
        if self.homes != Homes::Told {
            self.homes = Homes::Told;
            self.follows = Follows::default();
        }
        let Some(z) = pages.things.zones.iter().position(|z| z.0 == zone) else { return };
        let mut list = std::mem::take(&mut self.follows.told);
        list.clear();
        // What is on a deck that isn't here yet is at home until then.
        let is_there = |l: Option<Lie>| l.is_none_or(|l| pages.lies(zone, &l).is_some());
        let is_known = |t: &Told| t.thing < pages.things.zones[z].1.len() && is_there(t.late) && is_there(t.last);
        list.extend(told.filter(is_known));
        // All others belong at home.
        for a in pages.things.away.iter().filter(|a| a.zone == zone) {
            if !list.iter().any(|t| t.thing == a.thing) {
                list.push(Told { thing: a.thing, late: None, last: None, moves: false });
            }
        }
        self.hand_over(pages, z, &list, is_seen);
        if zone == self.zone {
            self.compare(pages, z, &list, yours, now, dt);
        }
        for t in &list {
            if !self.hands.stays(zone, t.thing) && (zone != self.zone || !self.follows.is_mine(t.thing)) {
                self.lead(pages, z, t, dt);
            }
        }
        self.follows.told = list;
    }

    /// From here on another server decides. Call it once, before the first `follow` with what that one says. What it has
    /// somewhere else stays until neither place is in view, so that nothing jumps before anybody's eyes.
    pub fn new_server(&mut self) {
        self.alone();
        self.hands = HandOver { age: self.hands.age, ..Default::default() };
    }

    /// Which things stay for now.
    fn hand_over(&mut self, pages: &Pages, z: usize, told: &[Told], is_seen: &dyn Fn(Vec3, f32) -> bool) {
        let (zone, loose) = (pages.things.zones[z].0, &pages.things.zones[z].1);
        let is_now = self.hands.is_now(zone);
        if !is_now && self.hands.stay.is_empty() {
            return;
        }
        let stays = |t: &Told| {
            let home = loose.block(t.thing);
            let away = pages.things.away.iter().find(|a| a.zone == zone && a.thing == t.thing);
            let here = away.map_or(home.at, |a| a.now.at);
            let there = pages.lies(zone, &t.late.unwrap_or(Lie::of(&home))).map_or(here, |l| l.0);
            let sees = |at| is_seen(at, home.half.length());
            here.distance(there) > SLIDES_IN_VIEW && (sees(here) || sees(there))
        };
        let was = std::mem::take(&mut self.hands.stay);
        let mut stay: Vec<_> = was.iter().copied().filter(|s| s.0 != zone).collect();
        let may = |t: &&Told| is_now || was.contains(&(zone, t.thing));
        stay.extend(told.iter().filter(may).filter(|t| stays(t)).map(|t| (zone, t.thing)));
        self.hands.stay = stay;
    }

    /// The server is gone: from here on one's own page decides.
    pub fn alone(&mut self) {
        if self.homes == Homes::Told {
            (self.homes, self.follows) = (Homes::Alone, Follows::default());
            for l in self.live.iter_mut().flatten() {
                let b = &mut self.world.bodies[l.body];
                l.rides = l.on.is_some();
                if b.is_kinematic() && !l.rides {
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
            m.still = if l.rides || self.world.bodies[l.body].is_sleeping() { m.still + dt } else { 0.0 };
            let of = |a: &&Away| a.zone == self.zone && a.thing == m.thing;
            let Some(a) = away.iter().find(of) else { continue };
            if m.past.len() == KEPT {
                m.past.pop_front();
            }
            // As the last frame left it.
            m.past.push_back((now - f64::from(dt) * 1000.0, a.lie));
            if let Some(yours) = yours.filter(|_| is_new)
                && let Some(was) = m.at(yours)
            {
                let last = told.iter().find(|t| t.thing == m.thing).and_then(|t| t.last);
                let last = last.unwrap_or_else(|| Lie::of(&loose.block(m.thing)));
                // Both as the decks were then.
                let then = pages.time().unwrap_or(0.0) - (now - yours) / 1000.0;
                let out = |l: &Lie| pages.lies_then(self.zone, l, then);
                let Some(((at, turn), (to, turned))) = out(&was).zip(out(&last)) else { continue };
                m.wrong = (to - at, turned * turn.inverse());
            }
        }
        self.follows.mine.retain(|m| {
            let rests = m.still > HOLDS_STILL && m.touched > HOLDS_STILL;
            // Without a word about oneself nothing is mended any more.
            let is_near = yours.is_some() || m.touched < HOLDS_STILL;
            !rests && is_near && m.touched < HOLDS_LONG && m.wrong.0.length() < LEAPS
        });
    }

    /// One step nearer to the server's, for what oneself has pushed.
    pub(super) fn mend(&mut self, pages: &Pages) {
        let part = 1.0 - (-STEP / MENDS).exp();
        for m in &mut self.follows.mine {
            let of = |l: &&Live| l.thing == m.thing;
            let Some(l) = self.live.iter().flatten().find(of) else { continue };
            let b = &mut self.world.bodies[l.body];
            let (by, turn) = m.wrong;
            let angle = 2.0 * turn.w.abs().min(1.0).acos();
            if l.rides || b.is_sleeping() || by.length() < FINE && angle < 2.0 * FINE {
                continue;
            }
            let step = (by * part).clamp_length_max(MENDS_AT * STEP);
            let turns = some(turn, part.min(TURNS_AT * STEP / angle.max(1e-6)));
            let (at, was) = (g(b.translation()), Quat::from_array(b.rotation().to_array()));
            let is = (turns * was).normalize();
            b.set_position(Pose::from_parts(v(at + step), Rotation::from_array(is.to_array())), false);
            m.wrong = (by - step, (turn * turns.inverse()).normalize());
            // Its past is mended with it, or the same mistake would count again in the next word.
            for (_, p) in &mut m.past {
                let deck = p.on.and_then(|n| pages.deck_then(self.zone, n, pages.time()?));
                let deck = deck.map_or(Quat::IDENTITY, |d| d.turn);
                p.at += deck.inverse() * step;
                p.turn = (deck.inverse() * turns * deck * p.turn).normalize();
            }
        }
    }

    /// After a step: what moves because something of one's own ran into it is one's own too.
    pub(super) fn find_mine(&mut self) {
        if self.homes != Homes::Told || self.follows.mine.is_empty() {
            return;
        }
        // And since when: or two that lean on each other would keep each other from the server for ever.
        let mut new = [None::<f32>; MOST];
        for (i, l) in self.live.iter().enumerate().filter_map(|(i, l)| Some((i, l.as_ref()?))) {
            let b = &self.world.bodies[l.body];
            if self.follows.is_mine(l.thing) || b.is_sleeping() {
                continue;
            }
            let own = |other: ColliderHandle| {
                let body = self.world.colliders.get(other).and_then(|c| c.parent());
                let of = self.live.iter().flatten().find(|o| Some(o.body) == body)?;
                self.follows.mine.iter().find(|m| m.thing == of.thing).map(|m| m.touched)
            };
            let pairs = self.world.narrow_phase.contact_pairs_with(b.colliders()[0]);
            let pairs = pairs.filter(|p| p.has_any_active_contact());
            new[i] = pairs.filter_map(|p| own(p.collider1).or(own(p.collider2))).reduce(f32::min);
        }
        for (i, since) in new.into_iter().enumerate().filter_map(|(i, s)| Some((i, s?))) {
            self.loosen(i);
            let Some(thing) = self.live[i].as_ref().map(|l| l.thing) else { continue };
            if let Some(m) = self.follows.mine.iter_mut().find(|m| m.thing == thing) {
                m.touched = since;
            }
        }
    }

    /// Puts a thing where the server has it. From somewhere else it slides there.
    fn lead(&mut self, pages: &mut Pages, z: usize, t: &Told, dt: f32) {
        let zone = pages.things.zones[z].0;
        let home = pages.things.zones[z].1.block(t.thing);
        let goal = t.late.unwrap_or(Lie::of(&home));
        let (is_home, deck) = (goal == Lie::of(&home), goal.on.zip(pages.time()));
        let deck = deck.and_then(|(n, seconds)| pages.deck_then(zone, n, seconds));
        let things = &mut pages.things;
        let known = things.away.iter().position(|a| a.zone == zone && a.thing == t.thing);
        let is_led = |l: &&mut Led| l.thing == t.thing;
        if known.is_none() && is_home || known.is_none() && things.away.len() == AWAY {
            return;
        }
        let i = known.unwrap_or_else(|| {
            things.away.push(Away::new(zone, t.thing, home, self.clock));
            things.away.len() - 1
        });
        let was = things.away[i].lie;
        // The same, by the metres in which the goal counts.
        let old = things.away[i].now;
        let old = deck.map_or((old.at, old.turn), |d| decks::into(d, old.at, old.turn));
        let mut off = (Vec3::ZERO, Quat::IDENTITY);
        // It is known where it was put; if it isn't there, oneself has pushed it meanwhile.
        match self.follows.led.iter_mut().find(is_led).filter(|_| zone == self.zone) {
            Some(l) if l.put == was && was.on == goal.on => off = l.off,
            _ if old.0.distance(goal.at) < LEAPS => off = (old.0 - goal.at, old.1 * goal.turn.inverse()),
            _ => {}
        }
        let left = (-dt / SLIDES).exp();
        off = (off.0 * left, some(off.1, left));
        if off.0.length() < 0.001 && off.1.w.abs() > 0.999_999 {
            off = (Vec3::ZERO, Quat::IDENTITY);
        }
        let slides = off.0 != Vec3::ZERO || off.1 != Quat::IDENTITY;
        let now = if slides {
            Lie { at: goal.at + off.0, turn: (off.1 * goal.turn).normalize(), ..goal }
        } else {
            goal
        };
        let (at, turn) = deck.map_or((now.at, now.turn), |d| now.out(d));
        let place = Block { at, turn, ..home };
        if zone == self.zone {
            match self.follows.led.iter_mut().find(is_led) {
                Some(l) => (l.put, l.off) = (now, off),
                None => self.follows.led.push(Led { thing: t.thing, put: now, off }),
            }
        }
        let of = |l: &&Live| zone == self.zone && l.thing == t.thing;
        if let Some(l) = self.live.iter_mut().flatten().find(|l| of(&&**l)) {
            // What rests on a deck is no more loosened by somebody who leans on it than what sleeps on the ground.
            let rides = now.on.is_some() && !t.moves;
            (l.on, l.rel, l.rides) = (now.on, (now.at, now.turn), rides);
            let b = &mut self.world.bodies[l.body];
            if t.moves || slides || now.on.is_some() {
                if !b.is_kinematic() {
                    b.set_body_type(RigidBodyType::KinematicPositionBased, true);
                }
                decks::send(b, place.pose());
            } else if b.is_kinematic() || now != was || !b.is_sleeping() {
                b.set_body_type(RigidBodyType::Dynamic, false);
                b.set_position(place.pose(), false);
                b.set_linvel(Vector::ZERO, false);
                b.set_angvel(Vector::ZERO, false);
                b.sleep();
            }
        }
        if now != was {
            let a = &mut things.away[i];
            (a.lie, a.now, a.moved) = (now, place, self.clock);
            let a = *a;
            self.shown.retain(|s| s.thing != a.thing || s.zone != zone);
            self.shown.extend(things.show(&a));
            pages.changed();
        } else if is_home && !self.live.iter().flatten().any(|l| zone == self.zone && l.thing == t.thing) {
            // It is where it belongs, and nobody is near.
            things.away.swap_remove(i);
            pages.changed();
        }
    }
}
