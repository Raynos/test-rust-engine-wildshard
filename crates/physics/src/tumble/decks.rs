//! Crates on what moves along a path: a lift, a ferry. Such a deck is a body of Rapier's that goes where the clock has
//! it, so it takes along by friction what stands on it. What has come to rest there rides: from then on it goes just
//! where the deck goes, costs nothing and is told to nobody again, until somebody pushes it.
//!
//! On a deck a thing's place counts in that deck's own metres. Everybody has the deck where their clock has it, and so
//! the crate stands on it for everybody.

use super::*;
use crate::carry::On;
use crate::mover::Pose as Place;

/// Metres from a thing within which a deck becomes a body, and beyond which it is none any more.
const COMES: f32 = 2.0;
const GOES: f32 = 4.0;
/// In the air a thing still counts as on a deck so far outside its box.
const LEFT: f32 = 1.5;
/// Something that rides is pushed on by what runs into it faster than this.
const KNOCKS: f32 = 0.05;

/// Where a thing's middle is, and how it is turned: in the zone's own metres, or in those of a deck that it is on.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lie {
    /// `On::number` of the deck.
    pub on: Option<u16>,
    pub at: Vec3,
    pub turn: Quat,
}

impl Lie {
    pub(super) fn of(b: &Block) -> Lie {
        Lie { on: None, at: b.at, turn: b.turn }
    }
    /// The same place in the zone's own metres, if its deck is there.
    pub(super) fn out(&self, deck: Place) -> (Vec3, Quat) {
        let p = deck.then(Place { turn: self.turn, pos: self.at });
        (p.pos, p.turn.normalize())
    }
}

/// A place in the zone, seen from a deck.
pub(super) fn into(deck: Place, at: Vec3, turn: Quat) -> (Vec3, Quat) {
    let back = deck.turn.inverse();
    (back * (at - deck.pos), (back * turn).normalize())
}

fn pose((at, turn): (Vec3, Quat)) -> Pose {
    Pose::from_parts(v(at), Rotation::from_array(turn.to_array()))
}

/// Sends a body there within the next step. A turn and its negative are the same, but from one to the other Rapier sees
/// a whole turn, and whatever is loosened then would spin away with it.
pub(super) fn send(b: &mut RigidBody, mut to: Pose) {
    if b.rotation().dot(to.rotation) < 0.0 {
        to.rotation = -to.rotation;
    }
    b.set_next_kinematic_position(to);
}

struct Deck {
    number: u16,
    body: RigidBodyHandle,
}

/// The decks that something is near.
#[derive(Default)]
pub(super) struct Decks {
    all: Vec<Deck>,
    /// Their shapes, which stay the same.
    shapes: Vec<(u32, u16, SharedShape)>,
    /// The clock that the last step went by.
    pub time: Option<f64>,
}

enum Under {
    Air,
    Ground,
    Deck(u16),
}

impl Pages {
    /// Where something that lies there is at the time last set, in the zone's own metres. `None`: this zone has no
    /// such deck, or not yet.
    pub fn lies(&self, zone: u32, lie: &Lie) -> Option<(Vec3, Quat)> {
        self.lies_then(zone, lie, self.moves.map_or(0.0, |m| m.seconds))
    }
    pub(super) fn lies_then(&self, zone: u32, lie: &Lie, seconds: f64) -> Option<(Vec3, Quat)> {
        match lie.on {
            Some(n) => Some(lie.out(self.deck_then(zone, n, seconds)?)),
            None => Some((lie.at, lie.turn)),
        }
    }

    /// Things on decks go along to the time that was just set.
    pub(crate) fn travel(&mut self) {
        for i in 0..self.things.away.len() {
            let a = self.things.away[i];
            if a.lie.on.is_some()
                && let Some((at, turn)) = self.lies(a.zone, &a.lie)
            {
                let now = &mut self.things.away[i].now;
                (now.at, now.turn) = (at, turn);
            }
        }
    }

    /// The triangles of things on decks that `line` may meet at that time. They carry people as their deck does.
    pub(crate) fn on_decks(&self, seconds: f64, near: &[Near], line: &Line, f: &mut dyn FnMut(On, Tri)) {
        let all = self.things.away.iter().filter_map(|a| Some((a, a.lie.on?)));
        for (a, number) in all {
            for n in near.iter().filter(|n| n.zone == a.zone) {
                let Some((at, turn)) = self.lies_then(a.zone, &a.lie, seconds) else { continue };
                let b = Block { at: at + n.at, turn, ..a.now };
                let wide = b.wide();
                if line.meets(b.at - wide, b.at + wide, 1.0) {
                    let on = On { zone: a.zone, at: n.at, index: number };
                    b.triangles(&mut |t| f(on, (t, false, WOOD)));
                }
            }
        }
    }
}

impl Tumble {
    /// Whether this world says where a thing is, and not a server.
    pub(super) fn decides(&self, thing: usize) -> bool {
        self.homes != Homes::Told || self.follows.is_mine(thing) || self.hands.stays(self.zone, thing)
    }

    /// Somebody or something pushes it: it is free to move, and goes on as fast as it was taken along.
    pub(super) fn loosen(&mut self, i: usize) {
        let Some(l) = &mut self.live[i] else { return };
        let b = &mut self.world.bodies[l.body];
        if b.is_kinematic() {
            let (v, w) = (b.linvel(), b.angvel());
            b.set_body_type(RigidBodyType::Dynamic, true);
            b.set_linvel(v, true);
            b.set_angvel(w, true);
            (l.rides, l.stood.2) = (false, 0);
        }
        if self.homes == Homes::Told && !self.hands.stays(self.zone, l.thing) {
            self.follows.touched(l.thing);
        }
    }

    /// How fast the deck that it is on goes at that place.
    pub(super) fn taken_along(&self, l: &Live, at: Vec3) -> Vec3 {
        let deck = self.decks.all.iter().find(|d| Some(d.number) == l.on);
        deck.map_or(Vec3::ZERO, |d| g(self.world.bodies[d.body].velocity_at_point(v(at))))
    }

    /// Before a step that ends at `seconds`: sends the decks and what rides on them there.
    pub(super) fn carry(&mut self, pages: &Pages, seconds: Option<f64>) {
        let (Some(end), many) = (seconds, pages.decks(self.zone)) else { return };
        let begin = end - f64::from(STEP);
        // Else the clock was put right, or nothing moved for a while. Then all of it is somewhere else at once.
        let flows = self.decks.time.is_some_and(|t| (t - begin).abs() < f64::from(STEP) * 0.5);
        for number in 0..many as u16 {
            let place = |s: f64| pages.deck_then(self.zone, number, s);
            let (Some(from), Some(to), Some([min, max])) = (place(begin), place(end), pages.deck_box(self.zone, number))
            else {
                continue;
            };
            let far = |l: &Live| {
                let p = into(to, g(self.world.bodies[l.body].translation()), Quat::IDENTITY).0;
                p.distance(p.clamp(min, max))
            };
            let far = self.live.iter().flatten().map(far).fold(f32::INFINITY, f32::min);
            let known = self.decks.all.iter().position(|d| d.number == number);
            let body = match known {
                Some(k) if far > GOES => {
                    let d = self.decks.all.swap_remove(k);
                    self.world.remove_body(d.body);
                    continue;
                }
                Some(k) => self.decks.all[k].body,
                None if far > COMES => continue,
                None => {
                    let Some(body) = self.deck(pages, number) else { continue };
                    self.world.bodies[body].set_position(pose((from.pos, from.turn)), true);
                    self.decks.all.push(Deck { number, body });
                    body
                }
            };
            let lies = |l: &Live, p: Place| pose(Lie { on: None, at: l.rel.0, turn: l.rel.1 }.out(p));
            if !flows {
                self.world.bodies[body].set_position(pose((from.pos, from.turn)), true);
            }
            send(&mut self.world.bodies[body], pose((to.pos, to.turn)));
            for l in self.live.iter().flatten().filter(|l| l.on == Some(number)) {
                if !self.decides(l.thing) {
                    continue;
                }
                let b = &mut self.world.bodies[l.body];
                if !flows {
                    b.set_position(lies(l, from), true);
                }
                if l.rides {
                    send(b, lies(l, to));
                }
            }
        }
    }

    fn deck(&mut self, pages: &Pages, number: u16) -> Option<RigidBodyHandle> {
        let is_it = |s: &&(u32, u16, SharedShape)| (s.0, s.1) == (self.zone, number);
        let shape = match self.decks.shapes.iter().find(is_it) {
            Some(s) => s.2.clone(),
            None => {
                let mut corners = Vec::new();
                for ([a, b, c], double, _) in pages.deck_shape(self.zone, number) {
                    let [a, b, c] = [*a, *b, *c].map(v);
                    corners.extend([a, b, c]);
                    if *double {
                        corners.extend([a, c, b]);
                    }
                }
                let shape = SharedShape::trimesh_with_flags(corners.clone(), faces(corners.len()), MESH).ok()?;
                self.decks.shapes.push((self.zone, number, shape.clone()));
                shape
            }
        };
        let body = self.world.insert_body(RigidBodyBuilder::kinematic_position_based());
        let all = InteractionGroups::new(Group::ALL, Group::ALL, InteractionTestMode::And);
        let co = ColliderBuilder::new(shape).friction(ROUGH).collision_groups(all);
        self.world.insert_collider(co, Some(body));
        Some(body)
    }

    pub(super) fn leave_decks(&mut self) {
        for d in std::mem::take(&mut self.decks.all) {
            self.world.remove_body(d.body);
        }
        self.decks.time = None;
    }

    /// After a step that ended at `seconds`: what is on a deck now, and what has come to rest there.
    pub(super) fn settle(&mut self, pages: &Pages, seconds: Option<f64>) {
        self.decks.time = seconds;
        let Some(end) = seconds.filter(|_| !self.decks.all.is_empty()) else {
            // The last deck has gone away from it.
            self.live.iter_mut().flatten().filter(|l| !l.rides).for_each(|l| l.on = None);
            return;
        };
        for i in 0..self.live.len() {
            if self.live[i].as_ref().is_some_and(|l| l.rides && self.is_knocked(l)) {
                self.loosen(i);
            }
        }
        for i in 0..self.live.len() {
            let Some(l) = &self.live[i] else { continue };
            let b = &self.world.bodies[l.body];
            if !b.is_dynamic() || !self.decides(l.thing) || b.is_sleeping() && l.on.is_none() {
                continue;
            }
            let (at, turn) = (g(b.translation()), Quat::from_array(b.rotation().to_array()));
            let under = self.under(l, at, pages, end);
            let seen = |n: u16| pages.deck_then(self.zone, n, end).map(|d| into(d, at, turn));
            let still_near = |n: &u16| {
                let ends = pages.deck_box(self.zone, *n);
                seen(*n).zip(ends).is_some_and(|((p, _), [min, max])| p.distance(p.clamp(min, max)) < LEFT)
            };
            let on = match under {
                Under::Deck(n) => Some(n),
                Under::Ground => None,
                Under::Air => l.on.filter(still_near),
            };
            let rel = on.and_then(seen).unwrap_or((at, turn));
            let rests = matches!(under, Under::Deck(_)) && (b.is_sleeping() || l.stood.2 as f32 * STEP > RESTS[2]);
            let Some(l) = &mut self.live[i] else { continue };
            if l.on != on {
                (l.on, l.stood) = (on, (rel.0, rel.1, 0));
            }
            l.rel = rel;
            if rests && l.stood.2 > 0 {
                l.rides = true;
                self.world.bodies[l.body].set_body_type(RigidBodyType::KinematicPositionBased, false);
            }
        }
    }

    /// What holds it up. Over a deck and the ground at once it is on the one that its middle is over.
    fn under(&self, l: &Live, at: Vec3, pages: &Pages, seconds: f64) -> Under {
        let me = self.world.bodies[l.body].colliders()[0];
        let mut found = Under::Air;
        for p in self.world.narrow_phase.contact_pairs_with(me) {
            let (other, way) = if p.collider2 == me { (p.collider1, 1.0) } else { (p.collider2, -1.0) };
            let up = |m: &ContactManifold| m.data.normal.y * way > 0.5 && !m.data.solver_contacts.is_empty();
            if !p.solver_manifolds().iter().any(up) {
                continue;
            }
            let body = self.world.colliders.get(other).and_then(|c| c.parent());
            let deck = self.decks.all.iter().find(|d| Some(d.body) == body).map(|d| d.number);
            let thing = self.live.iter().flatten().find(|o| Some(o.body) == body);
            let Some(n) = deck.or_else(|| thing.and_then(|o| o.on)) else {
                if !matches!(found, Under::Deck(_)) {
                    found = Under::Ground;
                }
                continue;
            };
            let over = pages.deck_then(self.zone, n, seconds).zip(pages.deck_box(self.zone, n));
            let is_over = over.is_some_and(|(d, [min, max])| {
                let p = into(d, at, Quat::IDENTITY).0;
                (min.x..=max.x).contains(&p.x) && (min.z..=max.z).contains(&p.z)
            });
            if is_over || matches!(found, Under::Air) {
                found = Under::Deck(n);
            }
        }
        found
    }

    /// Whether something that is free runs into it, or what it stood on is pushed away.
    fn is_knocked(&self, l: &Live) -> bool {
        let b = &self.world.bodies[l.body];
        let mut pairs = self.world.narrow_phase.contact_pairs_with(b.colliders()[0]);
        pairs.any(|p| {
            let other = if p.collider1 == b.colliders()[0] { p.collider2 } else { p.collider1 };
            let body = self.world.colliders.get(other).and_then(|c| c.parent());
            let Some(o) = body.map(|o| &self.world.bodies[o]).filter(|o| o.is_dynamic() && !o.is_sleeping()) else {
                return false;
            };
            let slow = o.linvel() - b.velocity_at_point(o.translation());
            p.has_any_active_contact() && slow.length() > KNOCKS
        })
    }

    /// What goes along with a deck is drawn elsewhere in every picture, whether it is a body or not.
    pub(super) fn show_travels(&mut self, pages: &mut Pages) {
        for i in 0..pages.things.away.len() {
            let a = &mut pages.things.away[i];
            let now = (a.now.at, a.now.turn);
            if a.lie.on.is_none() || a.drawn == now {
                continue;
            }
            a.drawn = now;
            let a = *a;
            self.shown.retain(|s| s.thing != a.thing || s.zone != a.zone);
            self.shown.extend(pages.things.show(&a));
        }
    }
}
