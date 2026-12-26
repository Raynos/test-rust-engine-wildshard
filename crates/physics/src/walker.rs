//! Somebody on foot: a capsule with gravity, on the shapes of [`Touch`].
//!
//! It moves in steps of a fixed length, and what is shown lies between the last two, so it
//! goes the same way and as smoothly at any number of pictures a second.

use crate::body::Body;
use crate::carry::{Carried, On, Ride};
use crate::climb::{Climb, Climbing, Leads};
use crate::glide::Glide;
use crate::ladder::Comes;
use crate::pool::{Here, Near, Touch};
use crate::swim::Swim;
use crate::wind::{Blown, Goes};
use glam::{Quat, Vec3};
use rapier3d::control::{
    CharacterAutostep, CharacterLength::Absolute, KinematicCharacterController,
};

/// Seconds in a step.
pub const STEP: f32 = 1.0 / 120.0;
/// Steps in one picture at most: after a long pause it goes on from where it was.
const MOST_STEPS: u32 = 12;
pub const TALL: f32 = 1.8;
pub const EYES: f32 = 1.7;
const RADIUS: f32 = 0.3;
const WALK: f32 = 5.0;
const RUN: f32 = 10.0;
pub(crate) const GRAVITY: f32 = 22.0;
/// Speed upwards of a jump: 1.3 m high.
const JUMP: f32 = 7.6;
const JUMPS: u8 = 2;
/// Metres per second falling at most.
const FALL: f32 = 60.0;
/// What it climbs without a jump, and how far down it stays on the ground.
const CLIMB: f32 = 0.5;
/// Cosine of the steepest slope it can stand on, 50 degrees.
pub(crate) const STANDS: f32 = 0.6428;
/// Seconds in which speed follows the keys on the ground and in the air, and the eyes a step.
const GRIP: f32 = 0.06;
const AIR: f32 = 0.35;
const EYE_EASE: f32 = 0.07;
/// The furthest that the eyes stay behind: two steps soon after each other.
const EYES_WAIT: f32 = 0.7;
/// Before a step up that Rapier's own step-up refuses it goes back so far, to get past a riser that
/// leans out or a tread that juts out; and so far in, or so far, it must stand on top.
const BACKS: f32 = 0.06;
const FITS: [f32; 2] = [RADIUS * 0.5, RADIUS];
/// It goes along a wall that it meets at less than this, the sine of 30 degrees, and so far aside if
/// only its shoulder is in the way.
const BRUSHES: f32 = 0.5;
const SHOULDER: f32 = 0.1;
/// Kept free around it.
const SKIN: f32 = 0.002;
/// Metres below the lowest solid thing where a fall ends.
const LOST: f32 = 5.0;
/// After so many seconds in the air it is looked at whether there is anything to fall on, and then again each time.
const DROPS: f32 = 1.5;
const LOOKS: f32 = 0.25;
/// After so many seconds in the air inside of something, whoever never stood is taken out of it.
const HELD: f32 = 5.0;
/// Under the ground, nothing within so many metres below is nothing.
const HOLLOW: f32 = 60.0;
/// Seconds in one place in the air, touching nothing, after which it jumps by itself.
const HANGS: f32 = 0.5;
/// The way of that jump if no key says one: where they last wanted to go, and after each jump that did not help so far
/// round, in radians, so that it soon has tried all sides.
const TURNS: f32 = 2.4;
/// Seconds in the air without getting anywhere, after which it may stand: it is wedged.
const WEDGED: f32 = 0.25;
/// Out of a pit whose sides are all too steep it scrambles: up what is less steep than this,
/// so far to the side, no higher than a jump, and at this part of its speed.
const SCRAMBLES: f32 = 0.1;
const SCRAMBLE_WIDE: f32 = 2.0;
const SCRAMBLE_HIGH: f32 = 1.2;
const SCRAMBLE_SPEED: f32 = 0.4;
/// Seconds of pushing without getting on, after which it looks whether it is in a pit.
const LEANS: f32 = 0.4;
/// So many times in one place, and it goes back to the ground it came from.
const TRIES: u8 = 6;
/// Room that a step up must leave above the head, at full height: else it gets in where it can't get out.
const HEADROOM: f32 = 0.08;
/// Whoever is only stopped by something over their head ducks by the least of these that lets them through: an awning's
/// edge, a lamp, a branch. It must be free for so many metres ahead: a round head gets a little way under what is too low.
const DUCKS: [f32; 3] = [0.05, 0.1, 0.15];
const DUCKS_FOR: f32 = RADIUS;
/// Put back this near to where it was put back before is the same place, in metres.
const AGAIN: f32 = 3.0;

/// What the keys ask for.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Wish {
    /// Level, and no longer than 1.
    pub way: Vec3,
    pub run: bool,
    /// Pressed since the last call.
    pub jump: bool,
    /// The key of the jump is down. Pressed in the air and held, it opens a glide.
    pub holds: bool,
    /// Where the eyes look, for a glide and for a dive.
    pub look: Vec3,
    /// Up, 1, or down, -1, in water.
    pub up: f32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Counts {
    /// Steps in which it was held because the ground wasn't there yet.
    pub held: u32,
    /// Times it was put back after falling below everything.
    pub rescued: u32,
    /// Times it was put back after getting nowhere in a hole.
    pub freed: u32,
    /// Times it jumped by itself, because it hung in the air.
    pub hopped: u32,
}

/// All places are its feet, in metres from the same point as `Near::at`.
#[derive(Clone, Copy, Debug)]
pub struct Walker {
    feet: Vec3,
    before: Vec3,
    velocity: Vec3,
    /// The way the ground faces, if it stands.
    ground: Option<Vec3>,
    kind: u8,
    /// Its weight rests on that, and not only a side of it on an edge.
    settled: bool,
    jumps: u8,
    /// The last place it stood firmly.
    firm: Option<Vec3>,
    /// The eyes are this much away from where they should be, after a step.
    lag: f32,
    lag_before: f32,
    /// Metres by which it is shorter now, and by which the eyes are lower for that: before the step and after it.
    duck: f32,
    stoop: [f32; 2],
    /// Seconds left over for the next step.
    rest: f32,
    /// For so many seconds it has fallen without getting away from here.
    wedged: f32,
    drops: Drops,
    /// A mover has been near since they last stood on something.
    by_mover: bool,
    /// Where they last wanted to go, whether they want it now, and the jumps by itself since they last stood.
    heads: Vec3,
    steers: bool,
    hops: u8,
    hangs: Vec3,
    /// For so many seconds it has pushed without getting on.
    leans: f32,
    anchor: Vec3,
    stalled: f32,
    tries: u8,
    /// Two places where it stood firmly, 1.5 m apart, the later one first.
    trail: [Option<Vec3>; 2],
    /// The pit it is getting out of.
    pit: Option<Vec3>,
    /// The last walk that led nowhere: from where, how fast, on what ground, and how many
    /// shapes there were then.
    nowhere: Option<([Vec3; 3], u32)>,
    /// All it may touch where it is was here when `Touch` had changed so many times.
    sure: Option<u32>,
    /// Where it began.
    began: Vec3,
    /// Where it was last put back to, and how many times on end that was the same place.
    back: Option<(Vec3, u32)>,
    /// There was no ground at all when `Touch` had changed so many times.
    no_ground: Option<u32>,
    blown: Blown,
    glide: Glide,
    climb: Climb,
    swim: Swim,
    carried: Carried,
    pub counts: Counts,
}

pub(crate) fn body() -> Body {
    Body::capsule(RADIUS, TALL)
}
fn middle(feet: Vec3) -> Vec3 {
    feet + Vec3::Y * (TALL * 0.5)
}

/// For so long somebody has been in the air, and when it is looked at next whether they fall for nothing.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Drops {
    secs: f32,
    /// The same without gliding.
    hangs: f32,
    next: f32,
}

impl Drops {
    /// After each step: whether they fell through the ground, or began under it, and fall where nothing will stop them.
    /// `falls`: they are in the air, and they glide there. `stood`: they have stood somewhere before. Where a zone
    /// says itself at which depth falls end, that holds.
    pub fn is_lost(
        &mut self,
        touch: Here,
        near: &[Near],
        falls: [bool; 2],
        feet: Vec3,
        stood: bool,
    ) -> bool {
        let [falls, glides] = falls;
        if !falls {
            *self = Self::default();
            return false;
        }
        self.secs += STEP;
        self.hangs = if glides { 0.0 } else { self.hangs + STEP };
        if self.secs < self.next.max(DROPS) {
            return false;
        }
        self.next = self.secs + LOOKS;
        let from = middle(feet);
        // Whoever began in rock may hang in it between its sides, too. First the jumps by itself get their chance.
        if !stood && self.hangs > HELD && touch.inside(near, from) {
            return true;
        }
        let Some(low) = touch.lowest(near).filter(|l| *l < from.y) else {
            return false;
        };
        if touch.air.has_deep(near, feet)
            || touch.waters.level(near, feet).is_some_and(|w| w < feet.y)
        {
            return false;
        }
        let ball = Body::ball(RADIUS);
        let is_free = |far: f32| {
            let down = Vec3::Y * -far;
            touch.has(near, from, down, Vec3::splat(RADIUS))
                && touch.sweep(near, &ball, from, down).is_none()
        };
        let all = from.y - low + 1.0;
        // Whoever glides may do so over nothing: the page may not know yet how deep the zone is. Whoever stood somewhere
        // may be falling from an overhang.
        is_free(all) && (!glides || is_under(touch, near, from))
            || !stood && is_free(HOLLOW.min(all)) && is_under(touch, near, from)
    }
}

/// Whether ground is over a place, seen from behind. Under a bridge or an overhang its underside is seen first.
fn is_under(touch: Here, near: &[Near], from: Vec3) -> bool {
    let ball = Body::ball(RADIUS);
    let up = Vec3::Y * 1000.0;
    let high = touch.sweep(near, &ball, from, up).map_or(1.0, |h| h.part) * up.y - SKIN;
    high > 0.0
        && touch
            .sweep(near, &ball, from + Vec3::Y * high, Vec3::Y * -high)
            .is_some()
}

/// The highest ground at a place, from 100 m below it on.
fn top(touch: Here, near: &[Near], at: Vec3) -> Option<Vec3> {
    let above = Vec3::new(at.x, at.y + 1000.0, at.z);
    let hit = touch.sweep(near, &Body::ball(RADIUS), above, Vec3::Y * -1100.0);
    hit.map(|h| Vec3::new(above.x, h.point.y + 0.1, above.z))
}

/// Where somebody goes who has no firm place to go back to.
pub(crate) fn nearest(touch: Here, near: &[Near], at: Vec3, began: Vec3) -> Option<Vec3> {
    top(touch, near, at).or_else(|| beside(touch, near, began, 1.0))
}

/// The nearest ground round a place, `least` metres off or more, for whoever has no firm place to go back to: they fell
/// off an edge or into a hole before they ever stood firmly.
fn beside(touch: Here, near: &[Near], from: Vec3, least: f32) -> Option<Vec3> {
    let ball = Body::ball(RADIUS);
    let rings = std::iter::successors(Some(least), |far| Some(far * 2.0));
    rings.take_while(|far| *far <= 64.0).find_map(|far| {
        (0..8).find_map(|side| {
            let (s, c) = (side as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
            let above = from + Vec3::new(c * far, 4.0 + far, s * far);
            let hit = touch.sweep(near, &ball, above, Vec3::Y * -(4.0 + far) * 2.0)?;
            let to = Vec3::new(above.x, hit.point.y + 0.1, above.z);
            let free = hit.part > 0.0 && hit.normal.y > STANDS && !touch.inside(near, middle(to));
            free.then_some(to)
        })
    })
}

/// The next bit of a way up a step that Rapier's own step-up refuses, if there is one. Rapier's goes
/// straight up from where it stands by all that it may climb, then straight ahead. It refuses if the
/// riser leans out by a few millimetres, if a kerb stands before the step, under a lintel that a lower
/// step leaves room for, and where a shoulder brushes a wall or the next flight's riser. So this
/// goes back a little, up as far as there is room, ahead along what it brushes, and down. It counts
/// only if there is ground to stand on.
fn step_up(touch: Here, body: &Body, room: f32, from: Vec3, level: Vec3) -> Option<Vec3> {
    let long = level.length();
    let ahead = level.try_normalize()?;
    let feel = |at, way| touch.feel(body, from, at, way);
    let back = ahead * -BACKS;
    let at = from + back * feel(from, back).0;
    let up = CLIMB * feel(at, Vec3::Y * CLIMB).0;
    let at = at + Vec3::Y * up;
    let lands = |to: Vec3| {
        let (part, ground) = feel(to, Vec3::Y * -up);
        let ground = ground.filter(|n| part > 0.0 && up * (1.0 - part) > 0.02 && n.y > 0.0);
        ground.map(|n| (up * (1.0 - part), n))
    };
    // So far in there may only be the edge of the next step. Then there is ground a little further on.
    for fits in FITS {
        let straight = from + ahead * (long + fits) + Vec3::Y * up;
        let mut to = straight;
        // Along a wall that it brushes, but not round one that it faces.
        if let (_, Some(n)) = feel(at, to - at) {
            let n = n.with_y(0.0).normalize_or_zero();
            if n.dot(ahead) < -BRUSHES {
                return None;
            }
            to += n * (SKIN - (to - at).dot(n)).max(0.0);
            if feel(at, to - at).1.is_some() {
                return None;
            }
        }
        let (high, n) = lands(to)?;
        if n.y >= STANDS {
            let on = Vec3::new(to.x, from.y + high, to.z);
            if feel(on, Vec3::Y * room).1.is_some() {
                return None;
            }
            let on = level + (to - straight).with_y(0.0);
            return Some(on.clamp_length_max(long) + Vec3::Y * high);
        }
        // A shoulder is on something higher than the feet: aside, if that is all. No faster than it
        // walks; the step comes when the shoulder is free.
        let aside = (n - ahead * n.dot(ahead)).with_y(0.0);
        if aside.length() > 0.3 * n.with_y(0.0).length() {
            let aside = aside.normalize() * SHOULDER;
            let free = feel(to, aside).1.is_none();
            if free && lands(to + aside).is_some_and(|(_, n)| n.y >= STANDS) {
                let aside = aside.clamp_length_max(long);
                return feel(from, aside).1.is_none().then_some(aside);
            }
        }
    }
    None
}

impl Walker {
    /// With its eyes at `eyes`. It falls from there.
    pub fn new(eyes: Vec3, velocity: Vec3) -> Self {
        let feet = eyes - Vec3::Y * EYES;
        Self {
            feet,
            before: feet,
            velocity: velocity.clamp_length_max(FALL),
            ground: None,
            kind: 0,
            settled: false,
            jumps: 0,
            firm: None,
            lag: 0.0,
            lag_before: 0.0,
            duck: 0.0,
            stoop: [0.0; 2],
            rest: 0.0,
            wedged: 0.0,
            drops: Drops::default(),
            by_mover: false,
            heads: Vec3::ZERO,
            steers: false,
            hops: 0,
            hangs: feet,
            leans: 0.0,
            anchor: feet,
            stalled: 0.,
            tries: 0,
            trail: [None; 2],
            pit: None,
            nowhere: None,
            sure: None,
            began: feet,
            back: None,
            no_ground: None,
            blown: Blown::default(),
            glide: Glide::default(),
            climb: Climb::default(),
            swim: Swim::No,
            carried: Carried::default(),
            counts: Counts::default(),
        }
    }

    pub fn eyes(&self) -> Vec3 {
        let part = self.rest / STEP;
        let feet = self.before.lerp(self.feet, part);
        let lag = self.lag_before + (self.lag - self.lag_before) * part;
        let stoop = self.stoop[0] + (self.stoop[1] - self.stoop[0]) * part;
        feet + Vec3::Y * (EYES + lag - stoop)
    }
    /// Metres from its feet to the top of its head: less than `TALL` while it ducks.
    pub fn tall(&self) -> f32 {
        TALL - self.duck
    }
    /// As tall as it is now, and its middle.
    fn body(&self) -> Body {
        Body::capsule(RADIUS, TALL - self.duck)
    }
    fn middle(&self, feet: Vec3) -> Vec3 {
        feet + Vec3::Y * ((TALL - self.duck) * 0.5)
    }
    pub fn feet(&self) -> Vec3 {
        self.feet
    }
    pub fn velocity(&self) -> Vec3 {
        self.velocity
    }
    /// The kind of surface it stands on.
    pub fn stands_on(&self) -> Option<u8> {
        self.ground.map(|_| self.kind)
    }

    /// The last ground it stood on from which there is a way on: where a fall is taken back to.
    pub fn home(&self) -> Option<Vec3> {
        self.firm
    }
    /// The same, for somebody who got here in another way.
    pub fn with_home(self, home: Option<Vec3>) -> Self {
        Self { firm: home, ..self }
    }
    /// The air carries it.
    pub fn is_carried(&self) -> bool {
        self.blown.is_carried()
    }
    /// It is in the air by a second jump.
    pub fn jumped_again(&self) -> bool {
        self.ground.is_none() && self.jumps > 1
    }
    /// It sinks slowly, and flies ahead.
    pub fn glides(&self) -> bool {
        self.glide.is_open()
    }
    /// It swims: on top of the water, or under it, true.
    pub fn swims(&self) -> Option<bool> {
        self.swim.is_under()
    }

    /// How it is on its way up a ledge, a ladder or a wall, if it is.
    pub fn climbing(&self) -> Option<Climbing> {
        self.climb.climbing(self.feet)
    }
    /// Something that moves carries it, and its speed counts from that.
    pub fn rides_along(&self) -> bool {
        self.carried.is_on()
    }
    pub fn rides_on(&self) -> Option<On> {
        self.carried.on()
    }
    /// It belongs to the place that `feet` gives, and not to what `eyes` show.
    pub fn ride(&self) -> Ride {
        Ride {
            carried: self.carried,
            rest: self.rest,
            last: [self.before - self.feet, Vec3::ZERO],
        }
    }
    /// The same, for somebody who already rode along in another way. Their speed counts from the carrier too.
    pub fn with_ride(self, ride: Ride) -> Self {
        let [before, feet] = ride.last.map(|p| self.feet + p);
        Self {
            carried: ride.carried,
            rest: ride.rest,
            before,
            feet,
            ..self
        }
    }
    /// Radians by which that turned it in the last `go`, and metres by which it lifted it.
    pub fn moved_by_it(&self) -> [f32; 2] {
        [self.carried.turned, self.carried.lifted]
    }

    /// Stops it where the world ends: beyond `low` and `high`, seen from above.
    pub fn keep_in(&mut self, low: Vec3, high: Vec3) {
        let into = |p: Vec3| p.clamp(low.with_y(p.y), high.with_y(p.y));
        let by = into(self.feet) - self.feet;
        (self.feet, self.before) = (into(self.feet), into(self.before));
        if by == Vec3::ZERO {
            return;
        }
        for i in [0, 2] {
            if by[i] * self.velocity[i] < 0.0 {
                self.velocity[i] = 0.0;
            }
        }
        (self.nowhere, self.sure) = (None, None);
    }

    /// Counts its places from another point, `by` away from the old one.
    pub fn shift(&mut self, by: Vec3) {
        self.feet -= by;
        self.before -= by;
        self.firm = self.firm.map(|f| f - by);
        self.hangs -= by;
        self.anchor -= by;
        self.pit = self.pit.map(|p| p - by);
        self.trail = self.trail.map(|t| t.map(|p| p - by));
        self.began -= by;
        self.back = self.back.map(|(p, n)| (p - by, n));
        self.blown.shift(by);
        self.climb.shift(by);
        self.carried.shift(by);
        (self.nowhere, self.sure) = (None, None);
    }

    /// What `Touch::ready` wants to know before the next step: a place, how far round it, and
    /// how far down.
    pub fn needs(&self) -> (Vec3, f32, f32) {
        let falls = -self.velocity.y.min(0.0) * 0.1;
        (self.middle(self.feet), RADIUS + 1.0, 3.0 + falls)
    }

    /// It was put back to the same place again and again, or has no ground at all to go to.
    pub fn is_lost(&self) -> bool {
        self.no_ground.is_some() || self.back.is_some_and(|b| b.1 > 1)
    }

    /// Goes on for `dt` seconds.
    pub fn go(&mut self, touch: &Touch, near: &[Near], wish: Wish, dt: f32) {
        self.go_on(touch.here(), near, wish, dt);
    }
    pub(crate) fn go_on(&mut self, touch: Here, near: &[Near], wish: Wish, dt: f32) {
        self.rest = (self.rest + dt.max(0.0)).min(STEP * MOST_STEPS as f32);
        (self.carried.turned, self.carried.lifted) = (0.0, 0.0);
        let mut jump = wish.jump;
        while self.rest >= STEP {
            self.rest -= STEP;
            self.step(touch.at_rest(self.rest), near, Wish { jump, ..wish });
            jump = false;
        }
        // Too short a picture for a step: the next one jumps.
        if jump {
            self.jump();
        }
    }

    /// Whether there is no way out on any side, not even up a step. Under a low roof there is no room for a step up,
    /// and it is only a pit if there is no way straight on either.
    fn in_a_pit(&self, touch: Here, near: &[Near]) -> bool {
        let (body, from, up) = (self.body(), self.middle(self.feet), Vec3::Y * CLIMB);
        let shut = |from: Vec3| {
            (0..8).all(|k| {
                let a = k as f32 * std::f32::consts::FRAC_PI_4;
                let way = Vec3::new(a.cos(), 0.0, a.sin());
                touch.sweep(near, &body, from, way).is_some()
            })
        };
        shut(from + up) && (touch.sweep(near, &body, from, up).is_none() || shut(from))
    }

    /// The least that ground may face up to be walked on.
    fn stands(&self) -> f32 {
        if self.pit.is_some() {
            SCRAMBLES
        } else {
            STANDS
        }
    }

    /// Finds it a place to stand up in where it starts: its eyes were there, but not its feet.
    /// Call it once, when what is round it has arrived. The eyes ease to their new height.
    pub fn unstick(&mut self, touch: &Touch, near: &[Near]) {
        self.stand_up(touch.here(), near);
    }
    pub(crate) fn stand_up(&mut self, touch: Here, near: &[Near]) {
        let eyes = self.feet + Vec3::Y * EYES;
        let head = Body::ball(RADIUS);
        let free = eyes + touch.out_of(near, &head, eyes);
        if touch.inside(near, free) {
            // In the middle of something: on top of it.
            self.firm = None;
            self.rescue(touch, near);
            return;
        }
        for far in [0.0, 0.5, 1.0, 2.0] {
            for k in 0..if far > 0.0 { 8 } else { 1 } {
                let a = k as f32 * std::f32::consts::FRAC_PI_4;
                let aside = Vec3::new(a.cos(), 0.0, a.sin()) * far;
                if far > 0.0 && touch.sweep(near, &head, free, aside).is_some() {
                    continue;
                }
                let at = free + aside;
                let down = Vec3::Y * (RADIUS - EYES);
                let part = touch.sweep(near, &head, at, down).map_or(1.0, |h| h.part);
                let feet = at + down * part - Vec3::Y * (RADIUS - SKIN);
                let up = Vec3::Y * (feet.y + TALL - RADIUS - at.y).max(0.0);
                if touch.sweep(near, &head, at, up).is_none() {
                    (self.feet, self.before) = (feet, feet);
                    self.lag = eyes.y - feet.y - EYES;
                    self.lag_before = self.lag;
                    return;
                }
            }
        }
        self.firm = None;
        self.rescue(touch, near);
    }

    fn jump(&mut self) {
        if self.swim.hop(&mut self.velocity) {
            (self.ground, self.jumps) = (None, 1);
            return;
        }
        self.glide.press(self.ground.is_some());
        if self.ground.is_some() || self.jumps < JUMPS {
            // Walking off an edge uses up the first jump.
            self.jumps = if self.ground.is_some() {
                1
            } else {
                self.jumps.max(1) + 1
            };
            self.velocity.y = JUMP;
            self.ground = None;
        }
    }

    fn step(&mut self, touch: Here, near: &[Near], wish: Wish) {
        self.before = self.feet;
        self.lag_before = self.lag;
        self.lag *= (-STEP / EYE_EASE).exp();
        let stoop = self.stoop[1];
        self.stoop = [
            stoop,
            stoop + (self.duck - stoop) * (1.0 - (-STEP / EYE_EASE).exp()),
        ];
        let changes = touch.changes();
        if self.no_ground == Some(changes) {
            self.hold();
            return;
        }
        self.no_ground = None;
        self.carried.wants = wish.way;
        self.carried.leads = (self.velocity * STEP + wish.way * 0.1).with_y(0.0);
        if let Some(by) = (self.carried).along(
            touch,
            near,
            &self.body(),
            self.middle(Vec3::ZERO),
            &mut self.feet,
        ) {
            self.velocity = by.turn(self.velocity);
            (self.anchor, self.hangs) = (by.of(self.anchor), by.of(self.hangs));
            self.pit = self.pit.map(|p| by.of(p));
            self.climb.goes_along(|p| by.of(p), |v| by.turn(v));
        }
        // A jump still leads off.
        let mut wish = wish;
        if !wish.jump && self.ground.is_some() {
            wish.way = self.carried.keeps_out(wish.way);
            self.velocity = self.carried.keeps_out(self.velocity);
        }
        if !self.climb.is_pushed(self.before, self.feet) {
            self.feet = self.before;
            self.carried.is_held_back();
        }
        let touch = self.carried.seen(touch);
        let ready = |w: &Self| {
            let (at, wide, down) = w.needs();
            touch.ready(near, at, wide, down)
        };
        if self.sure != Some(changes) && !ready(self) {
            self.hold();
            let (at, wide, down) = self.needs();
            // What couldn't be had may never come.
            if touch.ready_or_given_up(near, at, wide, down)
                && let Some(firm) = self.firm.filter(|f| *f != self.feet)
                && ready(&Self::new(firm + Vec3::Y * EYES, Vec3::ZERO))
            {
                self.counts.rescued += 1;
                self.put_back(firm);
            }
            return;
        }
        let start = Self {
            sure: Some(changes),
            ..*self
        };
        self.stride(touch, near, wish);
        let there = ready(self);
        self.sure = there.then_some(changes);
        if !there && start.ground.is_some() {
            // Not a step further than what is here. The way back stays open.
            let counts = self.counts;
            *self = Self { counts, ..start };
            self.hold();
        }
    }

    fn hold(&mut self) {
        self.counts.held += 1;
        // A fall goes on as fast as it was once the ground is known.
        let falls = if self.ground.is_none() {
            self.velocity.y.min(0.0)
        } else {
            0.0
        };
        // Whoever glides far would come to a stop at each wait.
        let level = if self.glide.is_open() { 1.0 } else { 0.0 };
        self.velocity = (self.velocity * level).with_y(falls);
    }

    /// A step of a climb, if it is on one.
    fn climbs(&mut self, touch: Here, near: &[Near], wish: Wish) -> bool {
        let (from, way) = (self.feet, wish.way);
        let who = Comes {
            feet: from,
            velocity: self.velocity,
            way,
            ground: self.ground.is_some(),
            steps_off: self.jumps == 0,
        };
        self.climb.takes(touch, near, &self.body(), &who, STEP);
        if self.climb.is_held() {
            self.carried.lets_go();
        }
        let wants = [way, if wish.jump { Vec3::Y } else { Vec3::ZERO }];
        let Some(leads) = (self.climb).go(touch, near, &self.body(), from, wants, STEP) else {
            return false;
        };
        self.ground = None;
        let into = |w: &Self| w.velocity.with_y(0.0);
        match leads {
            Leads::On(to) => (self.feet, self.velocity) = (to, (to - from) / STEP),
            // It walks on as fast as it came up, and stands from the next step on.
            Leads::Up(to) => {
                (self.feet, self.velocity) = (to, into(self).clamp_length_max(WALK));
                if self.climb.halts(way, false) != way {
                    self.velocity = Vec3::ZERO;
                }
                self.ground = Some(Vec3::Y);
            }
            Leads::Off => self.velocity = Vec3::ZERO,
            Leads::Jumps(velocity) => self.velocity = velocity,
        }
        // It gets somewhere, and may jump once more if it lets go.
        (self.jumps, self.wedged, self.leans, self.stalled) = (1, 0.0, 0.0, 0.0);
        (self.anchor, self.hangs, self.pit) = (self.feet, self.feet, None);
        true
    }

    /// Up to its full height again, as soon as there is room.
    fn straightens(&mut self, touch: Here, near: &[Near]) {
        let up = Vec3::Y * self.duck;
        if touch
            .sweep(near, &self.body(), self.middle(self.feet), up)
            .is_none()
            && touch.out_of(near, &body(), middle(self.feet)) == Vec3::ZERO
        {
            (self.duck, self.nowhere) = (0.0, None);
        }
    }

    /// Whether it is in nothing while it ducks. On which side of a face somebody is goes by their middle, and that comes down with
    /// the head: behind the face of a leaning rock, which then counts no more, and they walked into it and out behind.
    /// So it is asked from where their middle is at full height.
    fn is_clear(&self, touch: Here, near: &[Near]) -> bool {
        let at = self.middle(self.feet);
        touch.deepest(near, &self.body(), at).0 > -0.01
            && touch.deepest_from(near, &self.body(), at, middle(self.feet)) > -0.01
    }

    /// A step on the ground. If only something over the head is in the way it ducks, no deeper than it must.
    fn walk(&mut self, touch: Here, near: &[Near], velocity: Vec3, face: Vec3) {
        let start = *self;
        self.motion(touch, near, velocity, Some(face));
        let enters = |w: &Self| w.feet != start.feet && touch.inside(near, w.middle(w.feet));
        let squeezes = start.duck > 0.0 && !self.is_clear(touch, near) && start.is_clear(touch, near);
        // Nor any further in behind the faces of a rock, where nobody gets at full height.
        if squeezes || start.duck > 0.0 && enters(self) && !touch.inside(near, start.middle(start.feet)) {
            (self.feet, self.velocity) = (start.feet, Vec3::ZERO);
            return;
        }
        let Some(ahead) = velocity.with_y(0.0).try_normalize() else {
            return;
        };
        let got = |w: &Self| (w.feet - start.feet).dot(ahead);
        let long = velocity.with_y(0.0).length() * STEP;
        // It has tried this very step before.
        let again = start.nowhere.is_some() && start.nowhere == self.nowhere;
        // Where something moves, what is over the head may come down further.
        let moves = self.carried.awake || self.carried.is_on() || start.carried.is_on();
        if again || moves || got(self) > 0.95 * long {
            return;
        }
        // What it steps over doesn't count.
        let fits = |duck: f32| {
            let high = TALL - duck - CLIMB;
            let from = start.feet + Vec3::Y * (CLIMB + high * 0.5);
            let slim = Body::capsule(RADIUS, high);
            touch.sweep(near, &slim, from, ahead * DUCKS_FOR).is_none()
        };
        // Most often it is a wall, and no ducking helps. Or a step or a slope: then it isn't their head that is stopped.
        // Whoever ducks already may have to go lower: a ceiling can graze them.
        if !fits(DUCKS[2]) || (start.duck == 0.0 && fits(0.0)) {
            return;
        }
        for duck in DUCKS.into_iter().filter(|d| *d > start.duck && fits(*d)) {
            let mut low = Self {
                duck,
                nowhere: None,
                ..start
            };
            low.motion(touch, near, velocity, Some(face));
            if got(&low) > got(self) + 0.1 * long && low.is_clear(touch, near) && !enters(&low) {
                *self = low;
                return;
            }
        }
    }

    fn stride(&mut self, touch: Here, near: &[Near], wish: Wish) {
        if self.duck > 0.0 {
            self.straightens(touch, near);
        }
        if self.climbs(touch, near, wish) {
            return;
        }
        let wish = Wish {
            way: self.climb.halts(wish.way, wish.jump),
            ..wish
        };
        if wish.jump {
            self.jump();
        }
        let near_pit = |p: &Vec3| {
            let d = self.feet - *p;
            d.with_y(0.0).length() < SCRAMBLE_WIDE && (-0.5..SCRAMBLE_HIGH).contains(&d.y)
        };
        self.pit = self.pit.filter(near_pit);
        if self.carried.awake {
            // What stands still here may be pushed all the same.
            self.nowhere = None;
        }
        let mut top = if wish.run { RUN } else { WALK };
        if self.ground.is_some_and(|face| face.y < STANDS) {
            top *= SCRAMBLE_SPEED;
        }
        let want = Vec3::new(wish.way.x, 0.0, wish.way.z).clamp_length_max(1.0) * top;
        self.steers = want != Vec3::ZERO;
        if self.steers {
            self.heads = want.normalize();
        }
        let level = Vec3::new(self.velocity.x, 0.0, self.velocity.z);
        let goes = if self.ground.is_some() {
            Goes::Stands
        } else {
            Goes::Falls
        };
        let mut blown = self.velocity;
        let deep = touch.waters.over(near, self.feet);
        let deep = deep.map(|high| high - self.feet.y);
        if (self.blown).blow(&touch.air, near, self.feet, &mut blown, wish.way, goes) {
            self.ground = None;
            self.glide.fold();
            self.swim = Swim::No;
            // It may jump once more when the air lets go.
            (self.jumps, self.wedged, self.leans) = (1, 0.0, 0.0);
            if (self.blown).is_through(touch, near, &self.body(), self.middle(self.feet)) {
                (self.feet, self.velocity) = (self.feet + blown * STEP, blown);
            } else {
                self.motion(touch, near, blown, None);
            }
            // Something on its way isn't the end of it.
            (self.ground, self.wedged) = (None, 0.0);
        } else if let Some(v) = (self.swim).swim(deep, self.ground.is_some(), self.velocity, &wish)
        {
            // It hangs in the water, and is never wedged there.
            (self.glide, self.wedged, self.leans) = (Glide::default(), 0.0, 0.0);
            self.motion(touch, near, v, None);
        } else if let Some(face) = self.ground {
            let mut v = level + (want - level) * (1.0 - (-STEP / GRIP).exp());
            if want == Vec3::ZERO && v.length() < 0.05 {
                v = Vec3::ZERO;
            }
            self.velocity = v;
            let start = self.feet;
            self.walk(touch, near, v, face);
            let moved = [want * STEP, self.feet - start];
            let on = self.carried.on();
            if self
                .climb
                .push(touch, near, &self.body(), self.feet, moved, None, on, STEP)
            {
                self.ground = None;
                return;
            }
            let got = (self.feet - start).dot(want) > 0.05 * STEP * want.length_squared();
            self.leans = if want == Vec3::ZERO || got {
                0.0
            } else {
                self.leans + STEP
            };
            if self.leans > LEANS {
                self.leans = 0.0;
                if self.in_a_pit(touch, near) {
                    let again = self.pit.is_some_and(|p| p.distance(self.feet) < 0.3);
                    self.tries = if again { self.tries + 1 } else { 1 };
                    if self.tries >= TRIES
                        && let Some(back) = self.trail[1]
                    {
                        self.backtrack(back);
                        return;
                    }
                    (self.pit, self.nowhere) = (Some(self.feet), None);
                }
            }
        } else if let Some(v) = self.glide.glide(self.velocity, &wish) {
            self.motion(touch, near, v, None);
        } else {
            // Only who wants to go there holds on.
            let along = want.normalize_or_zero();
            // Off something that moves, the air goes along with it.
            let want = want + self.carried.drift;
            let v = level + (want - level) * (1.0 - (-STEP / AIR).exp());
            let fall = (self.velocity.y - GRAVITY * STEP).max(-FALL);
            let start = self.feet;
            self.motion(touch, near, Vec3::new(v.x, fall, v.z), None);
            let moved = [along * v.dot(along).max(0.0) * STEP, self.feet - start];
            let rises = Some(self.velocity.y);
            if self.ground.is_none()
                && (self.climb).push(
                    touch,
                    near,
                    &self.body(),
                    self.feet,
                    moved,
                    rises,
                    None,
                    STEP,
                )
            {
                return;
            }
        }
        let swims = self.swim != Swim::No;
        let floats = !self.blown.is_carried() && !self.glide.is_open() && !swims;
        let stands = self.ground.is_some();
        (self.carried).after(touch, near, self.feet, stands, floats, &mut self.velocity);
        // A seam in a deep pocket can keep reporting a little progress
        // in alternating directions. Check the net progress as well.
        if swims || want == Vec3::ZERO || self.feet.distance(self.anchor) > 0.8 {
            self.anchor = self.feet;
            self.stalled = 0.;
        } else {
            self.stalled += STEP;
            if self.stalled > 1.5 {
                self.stalled = 0.;
                if let Some(back) = self.trail[1]
                    && (self.in_a_pit(touch, near) || touch.inside(near, self.middle(self.feet)))
                {
                    self.backtrack(back);
                    return;
                }
            }
        }
        if self.ground.is_some() {
            self.glide = Glide::default();
            self.jumps = 0;
            self.wedged = 0.0;
            // What moves is no place to come back to.
            let rides = self.carried.is_on();
            if !rides
                && self.blown.is_astray(&touch.air, near, self.feet, self.firm)
                && self.firm.is_some()
            {
                self.rescue(touch, near);
                return;
            }
            if !rides
                && !swims
                && self.settled
                && self.duck == 0.0
                && !self.blown.is_no_home(&touch.air, near, self.feet)
            {
                self.firm = Some(self.feet);
                // Away from there, it is no longer the same fall.
                self.back = self.back.filter(|b| b.0.distance(self.feet) < AGAIN);
                if self.trail[0].is_none_or(|p| p.distance(self.feet) > 1.5) {
                    self.trail = [Some(self.feet), self.trail[0]];
                }
            }
        }
        let falls =
            self.ground.is_none() && !swims && !self.blown.is_carried() && !self.carried.is_on();
        if touch
            .lowest(near)
            .is_some_and(|low| self.feet.y < low - LOST)
            || touch.air.is_deep(near, self.feet)
            || self.drops.is_lost(
                touch,
                near,
                [falls, self.glide.is_open()],
                self.feet,
                self.firm.is_some(),
            )
        {
            self.rescue(touch, near);
        }
    }

    fn backtrack(&mut self, back: Vec3) {
        let counts = Counts {
            freed: self.counts.freed + 1,
            ..self.counts
        };
        *self = Self {
            counts,
            firm: Some(back),
            began: self.began,
            back: self.back,
            ..Self::new(back + Vec3::Y * EYES, Vec3::ZERO)
        };
    }

    /// Back to the last firm ground, or to whatever is on top here.
    fn rescue(&mut self, touch: Here, near: &[Near]) {
        self.counts.rescued += 1;
        let nearest = || nearest(touch, near, self.feet, self.began);
        match self.firm.or_else(nearest) {
            Some(to) => self.put_back(to),
            None => {
                // Nothing to stand on far and wide.
                self.put_back(self.began);
                self.no_ground = Some(touch.changes());
            }
        }
    }

    fn put_back(&mut self, to: Vec3) {
        let same = self.back.filter(|b| b.0.distance(to) < AGAIN);
        *self = Self {
            feet: to,
            before: to,
            counts: self.counts,
            firm: self.firm,
            began: self.began,
            back: Some((to, same.map_or(1, |b| b.1 + 1))),
            ..Self::new(to + Vec3::Y * EYES, Vec3::ZERO)
        };
    }

    fn motion(&mut self, touch: Here, near: &[Near], mut velocity: Vec3, face: Option<Vec3>) {
        let start = self.feet;
        let now = ([start, velocity, face.unwrap_or_default()], touch.changes());
        if self.nowhere == Some(now) {
            self.velocity = Vec3::ZERO;
            return;
        }
        let under = self.carried.under.take();
        let slope = self.stands();
        let angle = slope.acos();
        let mut way = velocity * STEP;
        if let Some(n) = face {
            // Walk speed is measured on the map, including on a ramp.
            way.y = -n.dot(way) / n.y.max(slope);
            if n.y < STANDS {
                way = way.clamp_length_max(velocity.length() * STEP);
            }
        }
        let kcc = KinematicCharacterController {
            offset: Absolute(SKIN),
            // Once the tread carries us, let Rapier round its lip under a low ceiling.
            max_slope_climb_angle: if face.is_some()
                && !self.settled
                && touch
                    .sweep(near, &self.body(), self.middle(start), Vec3::Y * CLIMB)
                    .is_some()
            {
                std::f32::consts::FRAC_PI_2
            } else {
                angle
            },
            min_slope_slide_angle: if face.is_some() {
                std::f32::consts::FRAC_PI_2
            } else {
                angle
            },
            autostep: face.map(|_| CharacterAutostep {
                max_height: Absolute(CLIMB),
                min_width: Absolute(RADIUS * 0.5),
                include_dynamic_bodies: false,
            }),
            snap_to_ground: face.map(|_| Absolute(CLIMB)),
            normal_nudge_factor: 0.00002,
            ..Default::default()
        };
        let centre = self.middle(start);
        let level = way.with_y(0.0);
        let mut movement = touch.control(near, &self.body(), centre, way, &kcc, &mut |_| {});
        // Where the ground goes down, if only by some micrometres on a floor whose normal is a hair short of 1, Rapier
        // may take the way for slipping, and give none at all. Then it goes level, if nothing else is in the way, and
        // the snap brings it down.
        let part = |to: Vec3| (to - centre).dot(level) / level.length_squared();
        if face.is_some() && way.y < 0.0 && level != Vec3::ZERO && part(movement.to) < 0.01 {
            let other = touch.control(near, &self.body(), centre, level, &kcc, &mut |_| {});
            if part(other.to) > 0.5 {
                movement = other;
            }
        }
        self.feet = start + (movement.to - centre);
        if face.is_some()
            && movement.touched.is_some()
            && self.feet.y < start.y + way.y.max(0.0) + 0.02
            && (self.feet - start).dot(level) < 0.5 * level.length_squared()
            && let Some(way) = step_up(touch, &self.body(), HEADROOM + self.duck, centre, level)
        {
            self.feet = start + way;
        }
        if face.is_some()
            && self.feet.y > start.y + way.y + 0.05
            && touch
                .sweep(
                    near,
                    &self.body(),
                    self.middle(self.feet),
                    Vec3::Y * (HEADROOM + self.duck),
                )
                .is_some()
        {
            self.feet = start;
        }
        let down = if face.is_some() { CLIMB } else { 0.01 };
        self.ground = None;
        self.by_mover |= self.carried.awake;
        if velocity.y <= 0.
            && let Some(h) = touch.ground(&self.body(), self.middle(self.feet), down)
            && h.normal.y > 0.02
            && let support = if h.normal.y > 0.99999 {
                h.normal
            } else {
                touch.support(h.point, h.normal)
            }
            && support.y >= slope
        {
            self.ground = Some(support);
            (self.by_mover, self.hops) = (self.carried.awake, 0);
            self.kind = h.kind;
            self.carried.under = h.on;
            self.settled = h.normal.dot(support) > 0.95 && support.y >= STANDS;
            self.feet.y -= h.part * down - SKIN / support.y;
            velocity.y = 0.;
        }
        // A snap or a newly loaded surface may overlap even without a
        // controller impact. Stop a correction from pushing us through
        // a thin wall if the previous position was already clear.
        let out = touch.out_of(near, &self.body(), self.middle(self.feet));
        let mut held = false;
        if out.length_squared() > 0.01 * 0.01
            && touch.out_of(near, &self.body(), self.middle(start)) == Vec3::ZERO
        {
            held = true;
            self.feet = start;
            self.ground = face;
            self.carried.under = under;
        } else if out.length() <= RADIUS
            || (touch
                .still()
                .sweep(near, &self.body(), self.middle(self.feet), out))
            .is_none()
            || touch
                .still()
                .out_of(near, &self.body(), self.middle(self.feet))
                == out
        {
            // Never out of a mover and through a wall. Out of what stands still they always come, if nothing that
            // moves has a share in it.
            let from = self.feet;
            self.feet += out;
            if out.length_squared() > 0.0001 {
                self.feet += touch.out_of(near, &self.body(), self.middle(self.feet));
                if (self.carried).is_pressed(touch, near, &self.body(), self.middle(self.feet)) {
                    self.feet = from + touch.still().out_of(near, &self.body(), self.middle(from));
                }
            }
        }
        if face.is_some() {
            let most = self.lag.abs().max(EYES_WAIT);
            self.lag = (self.lag - (self.feet.y - start.y - way.y)).clamp(-most, most);
            // Two opposite contacts can leave a few micrometres of
            // solver noise. Reuse only a stationary, supported result.
            if self.feet.distance(start) < 0.00025 && self.ground.is_some() {
                self.feet = start;
                velocity = Vec3::ZERO;
            }
        } else {
            self.wedged += STEP;
            if self.feet.distance(self.hangs) > 0.05 {
                (self.wedged, self.hangs) = (0., self.feet);
            }
            if self.ground.is_none()
                && let Some((kind, n)) = movement.touched
            {
                if n.y < -0.1 && velocity.y > 0. {
                    velocity.y = 0.;
                }
                if self.wedged > WEDGED {
                    self.ground = Some(Vec3::Y);
                    self.kind = kind;
                    self.pit = Some(self.feet);
                    velocity = Vec3::ZERO;
                }
            }
            // Whoever falls through rock that is open from above meets its underside from behind, and is put back again
            // and again. A jump gets them out, so they get it by themselves, and go where the keys say. Not whom a mover
            // pushed there: that could be up through a floor.
            // Only in a plain fall: not on a glider, in water or in an air stream.
            let falls = !self.glide.is_open() && !self.blown.is_carried() && self.swim == Swim::No;
            if held && falls && self.ground.is_none() && !self.by_mover && self.wedged > HANGS {
                if !self.steers {
                    velocity =
                        Quat::from_rotation_y(TURNS * f32::from(self.hops)) * self.heads * WALK;
                }
                (velocity.y, self.jumps, self.wedged) = (JUMP, 1, 0.0);
                self.hops = self.hops.saturating_add(1);
                self.counts.hopped += 1;
            }
        }
        self.nowhere = if self.feet == start && face.is_some() {
            self.ground.map(|n| ([start, now.0[1], n], now.1))
        } else {
            None
        };
        self.velocity = velocity;
    }
}
