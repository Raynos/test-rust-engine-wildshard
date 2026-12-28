//! Over a ledge or a low wall: whoever pushes straight against an edge pulls themselves up on it.
//!
//! The way up is known before it begins: up beside the wall, round the edge, and on top. The whole body
//! must fit through it in both directions, as a surface may stop only what comes from one side. So
//! nobody is pulled through anything, nor up to where they can't stand.

use crate::body::Body;
use crate::carry::On;
use crate::ladder::{Comes, Goes, Held, SLIM};
use crate::pool::{Here, Near};
use glam::Vec3;

/// Metres from the feet to an edge that they can get up on: from the ground, and out of the air.
const LOW: f32 = 0.5;
const LOW_IN_AIR: f32 = 0.1;
pub(crate) const HIGH: f32 = 2.2;
/// Cosine of how far aside of the wall they may push: 37 degrees. Anybody else walks along it.
const STRAIGHT: f32 = 0.8;
/// They push if they get less than this part of their way.
const GETS: f32 = 0.4;
/// Seconds of pushing after which they go up: at once on what is low, later on what is high.
const SOON: f32 = 0.1;
const LATER: f32 = 0.25;
const KNEES: f32 = 1.2;
/// Nobody holds on who falls faster than this, in metres a second.
const FALLS: f32 = 10.0;
/// The finger that feels for the edge, and the metres between two tries.
const FINGER: Body = Body::ball(0.04);
const TRY: f32 = 0.1;
/// Metres from the edge to where they stand in the end: the first that has room.
const IN: [f32; 2] = [0.32, 0.17];
/// The wall is this near when they push against it, and when they come up a ladder.
const TOUCHES: f32 = 0.1;
const HANGS: f32 = 0.8;
/// From a ladder the floor is felt for at so many places, each a `TRY` further on, from so many metres
/// over its head. They stand further in there, clear of the rails: where they can walk on for `ON` metres, if they
/// can anywhere. Between rails that are as far apart as somebody is wide they could not.
const LIPS: usize = 11;
const OVER_HEAD: [f32; 2] = [0.1, 0.4];
const IN_FROM_LADDER: [f32; 3] = [0.36, 0.5, 0.7];
const ON: f32 = 0.1;
/// Seconds after a jump off a ladder in which nobody takes hold again.
const FREE: f32 = 0.35;
/// Whoever came over the top of a wall is on their own feet for so many seconds before the key that led them there leads
/// them down a wall. Else a key held at a slant leads over the top, down the next wall and up again without an end. Up the
/// next one they go at once. If they come to the head of one sooner, they stop there, or they would fall, until they press
/// that key anew or turn.
const STANDS: f32 = 1.0;
/// Cosine of how far they may turn meanwhile without going another way: 10 degrees.
const SAME: f32 = 0.985;
/// Kept free of the edge on the way round it.
const SPARE: f32 = 0.03;
/// Metres by which the top may be uneven.
const UNEVEN: f32 = 0.2;
/// Behind a drop of so many metres nobody walks on by themselves.
const DEEP: f32 = 4.0;
/// Seconds that it takes, and more for each metre.
const TAKES: f32 = 0.3;
const TAKES_MORE: f32 = 0.24;

/// What somebody climbs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum How {
    /// Over an edge in one pull, which goes on by itself.
    Ledge,
    /// As far as they want to, and they may hold still.
    Ladder,
    Wall,
}

/// How somebody is on their way up.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Climbing {
    pub how: How,
    /// How much of the way is below them, 0 to 1.
    pub part: f32,
    /// Metres of the way: from where the feet were to the top, or from the foot to the head.
    pub high: f32,
    /// Metres a second up, and along a wall to the right as they see it. 0 in a pull.
    pub speed: [f32; 2],
    /// Level, towards the wall.
    pub into: Vec3,
    /// From the feet to the edge or the top: metres ahead and up. Behind them is less than 0.
    pub edge: [f32; 2],
}

/// Of those that lead round the edge, and of the whole way.
const ROUND: usize = 5;
const POINTS: usize = ROUND + 4;

/// A way up.
#[derive(Clone, Copy, Debug)]
struct Pull {
    /// Where the feet were, and from there: metres to the edge, on from it to where they stand in the
    /// end, and up to there.
    feet: Vec3,
    lip: f32,
    deep: f32,
    rise: f32,
    /// The highest that they get over, from there. And whether they squeeze through.
    crest: f32,
    slim: bool,
    /// It leads over the top of a wall.
    wall: bool,
    /// How far they keep from the edge on the way round it.
    round: f32,
    long: f32,
    into: Vec3,
    /// Where they push, which is another way if they get off a ladder to its side. And how fast they come.
    pushes: Vec3,
    begins: f32,
    high: f32,
    takes: f32,
    since: f32,
}

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Climb {
    pull: Option<Pull>,
    pushes: f32,
    /// They stand before a deep drop, that way, and have pushed towards it ever since the climb.
    drop: Option<Vec3>,
    held: Option<Held>,
    /// Seconds of walking against a ladder, and until they may take hold of one.
    wants: f32,
    free: f32,
    topped: Option<Topped>,
}

/// Somebody came over the top of a wall, and since then has pressed the same way.
#[derive(Clone, Copy, Debug)]
struct Topped {
    /// Seconds on their own feet, and the way.
    stood: f32,
    way: Vec3,
    /// They have come to the head of a wall and stop there: `Climb::drop` is about that.
    stops: bool,
}

/// What a step of climbing leads to.
pub(crate) enum Leads {
    On(Vec3),
    /// On top.
    Up(Vec3),
    /// They let go, or something is in the way.
    Off,
    /// They jump off, at so many metres a second.
    Jumps(Vec3),
}

/// How much of a way is done. It begins as fast as they came, 1 for as fast as all of it on average, and
/// ends as fast as a walk goes on.
fn ease(t: f32, begins: f32) -> f32 {
    t * (1.0 - t) * (1.0 - t) * begins + t * t * (1.6 - 0.6 * t)
}

impl Pull {
    /// All places of the feet, with straight ways between them.
    fn points(&self) -> [Vec3; POINTS] {
        let place = |x: f32, y: f32| self.feet + self.into * x + Vec3::Y * y;
        let mut points = [self.feet; POINTS];
        // The ground may rise behind them.
        points[1] = place(self.lip - self.round, SPARE);
        for (i, p) in points[2..2 + ROUND].iter_mut().enumerate() {
            let turn = i as f32 / (ROUND - 1) as f32 * std::f32::consts::FRAC_PI_2;
            let y = self.crest + SPARE - self.round * (1.0 - turn.sin());
            *p = place(self.lip - self.round * turn.cos(), y.max(SPARE));
        }
        let end = self.lip + self.deep;
        // Over what stands up there first, and then down.
        points[POINTS - 2] = if self.crest > self.rise {
            place(end, self.crest + SPARE)
        } else {
            points[POINTS - 3]
        };
        points[POINTS - 1] = place(end, self.rise);
        points
    }
    fn part(&self) -> f32 {
        ease((self.since / self.takes).min(1.0), self.begins)
    }
    fn at(&self, part: f32) -> Vec3 {
        let points = self.points();
        let mut left = part.clamp(0.0, 1.0) * self.long;
        for p in points.windows(2) {
            let long = p[0].distance(p[1]);
            if left <= long && long > 0.0 {
                return p[0].lerp(p[1], left / long);
            }
            left -= long;
        }
        points[POINTS - 1]
    }
}

impl Climb {
    pub fn climbing(&self, feet: Vec3) -> Option<Climbing> {
        if let Some(h) = &self.held {
            return Some(Climbing {
                how: if h.is_wall() { How::Wall } else { How::Ladder },
                part: h.part(feet),
                high: h.high(),
                speed: h.speed,
                into: h.towards(),
                edge: [h.away(), h.high() * (1.0 - h.part(feet))],
            });
        }
        self.pull.map(|p| Climbing {
            how: How::Ledge,
            part: p.part(),
            high: p.high,
            speed: [0.0; 2],
            into: p.into,
            edge: [
                p.lip - (feet - p.feet).dot(p.into),
                p.rise - (feet.y - p.feet.y),
            ],
        })
    }

    /// Takes hold of a ladder or of a wall that is marked, if they go for one.
    pub fn takes(&mut self, touch: Here, near: &[Near], body: &Body, who: &Comes, dt: f32) {
        self.free = (self.free - dt).max(0.0);
        if let Some(t) = &mut self.topped {
            t.stood += if who.ground { dt } else { 0.0 };
            if who.way.normalize_or_zero().dot(t.way) < SAME {
                let down = t.stops || Held::leads_down(touch, near, who);
                self.drop = self.drop.filter(|_| !down);
                self.topped = None;
            } else if t.stops && self.drop.is_none() || !t.stops && t.stood >= STANDS {
                self.topped = None;
            } else if !t.stops && who.ground && Held::leads_down(touch, near, who) {
                t.stops = true;
                self.drop = Some(who.way);
            }
        }
        if self.held.is_none() && self.pull.is_none() && self.free == 0.0 {
            let walls = self.topped.is_none() && self.drop.is_none();
            self.held = Held::take(touch, near, body, who, walls, &mut self.wants, dt);
        }
    }

    /// A step on a ladder.
    fn holds(
        &mut self,
        mut held: Held,
        touch: Here,
        near: &[Near],
        body: &Body,
        [feet, way]: [Vec3; 2],
        dt: f32,
    ) -> Leads {
        let to = match held.go(touch, near, body, feet, way, dt) {
            Goes::On(to) => to,
            Goes::Over(to) => {
                // Hands on the edge: from there it is a pull like any other.
                let (into, high) = (held.towards(), [LOW_IN_AIR, HIGH]);
                let head = held.high() * (1.0 - held.part(to));
                let ladder = Some((head, !held.is_wall()));
                let side = Vec3::new(-into.z, 0.0, into.x);
                // With a wall behind the ladder they get off to a side, or backwards. That only at its head.
                let ways = [into, side, -side, -into];
                let ways = if head < 0.1 { &ways[..] } else { &ways[..1] };
                self.pull = ways.iter().find_map(|&d| {
                    let pull = find(touch, near, body, to, d, high, ladder)?;
                    let begins = (held.speed[0] * pull.takes / pull.long).clamp(0.0, 2.0);
                    Some(Pull {
                        pushes: into,
                        begins,
                        wall: held.is_wall(),
                        ..pull
                    })
                });
                to
            }
            Goes::Off => {
                (self.held, self.free) = (None, FREE);
                return Leads::Off;
            }
            Goes::Ledge => {
                self.held = None;
                return Leads::Off;
            }
        };
        self.held = self.pull.is_none().then_some(held);
        Leads::On(to)
    }

    pub fn shift(&mut self, by: Vec3) {
        if let Some(p) = &mut self.pull {
            p.feet -= by;
        }
        if let Some(h) = &mut self.held {
            h.shift(by);
        }
    }

    /// On a ladder or a marked wall. Those stand in the world, whatever carried them there.
    pub fn is_held(&self) -> bool {
        self.held.is_some()
    }

    /// Something that moves pushed whoever hangs there. False if they hold on and it has to go through them. Past
    /// the end of a ladder they let go.
    pub fn is_pushed(&mut self, from: Vec3, to: Vec3) -> bool {
        let Some(held) = &self.held else { return true };
        if !held.bears(from, to) {
            return false;
        }
        if held.loses(from, to) {
            (self.held, self.free) = (None, FREE);
        }
        true
    }

    /// What they climb on moved on: where its places are now, and its directions.
    pub fn goes_along(&mut self, place: impl Fn(Vec3) -> Vec3, turn: impl Fn(Vec3) -> Vec3) {
        if let Some(p) = &mut self.pull {
            p.feet = place(p.feet);
            p.into = turn(p.into);
            p.pushes = turn(p.pushes);
        }
        self.drop = self.drop.map(&turn);
        if let Some(t) = &mut self.topped {
            t.way = turn(t.way);
        }
    }

    /// Where they go who want to go `way`: not down a deep drop right behind an edge, until they let
    /// go once or jump.
    pub fn halts(&mut self, way: Vec3, jump: bool) -> Vec3 {
        self.drop = self.drop.filter(|d| !jump && way.dot(*d) > 0.3);
        if self.drop.is_some() { Vec3::ZERO } else { way }
    }

    /// The next step of a way up, if they are on one. `way` is where they want to go.
    pub fn go(
        &mut self,
        touch: Here,
        near: &[Near],
        body: &Body,
        feet: Vec3,
        [way, jump]: [Vec3; 2],
        dt: f32,
    ) -> Option<Leads> {
        if let Some(held) = self.held {
            if jump != Vec3::ZERO {
                *self = Self {
                    free: FREE,
                    ..Self::default()
                };
                return Some(Leads::Jumps(held.jumps()));
            }
            return Some(self.holds(held, touch, near, body, [feet, way], dt));
        }
        let pull = self.pull.as_mut()?;
        pull.since += dt;
        let to = pull.at(pull.part());
        let lets_go = way.dot(pull.pushes) < -0.5;
        let up = Vec3::Y * body_middle(body);
        let own = if pull.slim { &SLIM } else { body };
        if lets_go || touch.sweep(near, own, feet + up, to - feet).is_some() {
            *self = Self::default();
            return Some(Leads::Off);
        }
        if pull.since >= pull.takes {
            let (into, pushes) = (pull.into, pull.pushes);
            *self = Self {
                topped: pull.wall.then_some(Topped {
                    stood: 0.0,
                    way: way.normalize_or_zero(),
                    stops: false,
                }),
                ..Self::default()
            };
            if into != pushes {
                // They would walk back over the ladder.
                self.drop = Some(pushes);
                return Some(Leads::Up(to));
            }
            let far = into * 1.2;
            let open = touch.sweep(near, body, to + up + Vec3::Y * 0.1, far);
            let deep = [0.6, 1.0].iter().any(|k| {
                let down = Vec3::Y * -(up.y + DEEP);
                (touch.sweep(near, &FINGER, to + up + far * *k, down)).is_none()
            });
            self.drop = (open.is_none() && deep).then_some(into);
            return Some(Leads::Up(to));
        }
        Some(Leads::On(to))
    }

    /// They wanted to go `wish` metres and got `got`. True if they begin to climb. `rises` is their
    /// speed upwards if they are in the air, and `on` is what carries them.
    #[allow(clippy::too_many_arguments, reason = "all that a push consists of")]
    pub fn push(
        &mut self,
        touch: Here,
        near: &[Near],
        body: &Body,
        feet: Vec3,
        [wish, got]: [Vec3; 2],
        rises: Option<f32>,
        on: Option<On>,
        dt: f32,
    ) -> bool {
        let (wish, got) = (wish.with_y(0.0), got.with_y(0.0));
        let pushes = wish.length() > 0.2 * dt && got.dot(wish) < GETS * wish.length_squared();
        if !pushes || rises.is_some_and(|r| r < -FALLS) {
            self.pushes = 0.0;
            return false;
        }
        let before = self.pushes;
        self.pushes += dt;
        // Not in every step: in the air ten times a second, on the ground at two moments.
        let passes = |at: f32| before < at && self.pushes >= at;
        let most = if rises.is_some() {
            if before > 0.0 && !passes(SOON) {
                return false;
            }
            HIGH
        } else if passes(SOON) {
            KNEES
        } else if passes(LATER) {
            HIGH
        } else {
            if self.pushes > 2.0 * LATER {
                self.pushes = 0.0;
            }
            return false;
        };
        if rises.is_some() && self.pushes >= SOON {
            self.pushes = 0.0;
        }
        let low = if rises.is_some() { LOW_IN_AIR } else { LOW };
        let ahead = wish.normalize();
        let Some(pull) = find(touch, near, body, feet, ahead, [low, most], None) else {
            return false;
        };
        // On foot a crate is pushed. Whoever jumps against it gets up on it.
        if rises.is_none() && touch.is_loose(near, pull.at(1.0)) {
            return false;
        }
        // Who walks about on a lift stays on it, though a beam or a landing comes by. Off it they get by a jump.
        if rises.is_none() && on.is_some() {
            let top = pull.at(1.0) + Vec3::Y * 0.1;
            let under = touch.sweep(near, &FINGER, top, Vec3::Y * -0.3);
            if under.is_none_or(|h| h.on != on) {
                return false;
            }
        }
        // A jump that gets up there by itself is quicker.
        if rises
            .is_some_and(|r| r > 0.0 && r * r / (2.0 * crate::walker::GRAVITY) > pull.high + 0.05)
        {
            return false;
        }
        (self.pull, self.pushes) = (Some(pull), 0.0);
        true
    }
}

/// Whether somebody can stand there without a push from anything.
pub(crate) fn has_room(touch: Here, near: &[Near], body: &Body, feet: Vec3) -> bool {
    let middle = feet + Vec3::Y * body_middle(body);
    touch.out_of(near, body, middle).length() < 0.01
}

fn body_middle(body: &Body) -> f32 {
    body.half.y + body.radius
}

/// The way up an edge that lies straight ahead, if there is one and room for all of it. `ladder` is for
/// somebody who hangs on one: metres up to its head, and whether they squeeze between its rails.
fn find(
    touch: Here,
    near: &[Near],
    body: &Body,
    feet: Vec3,
    ahead: Vec3,
    [low, high]: [f32; 2],
    ladder: Option<(f32, bool)>,
) -> Option<Pull> {
    let r = body.radius;
    let up = Vec3::Y * body_middle(body);
    // All of what it could touch must be here.
    let tall = high + 2.0 * body_middle(body) + 0.3;
    let wide = Vec3::new(1.3, 0.1, 1.3);
    if !touch.has(near, feet - Vec3::Y * 0.3, Vec3::Y * (tall + 0.3), wide) {
        return None;
    }
    let into = if ladder.is_some() {
        ahead
    } else {
        let wall = touch.sweep(near, body, feet + up, ahead * TOUCHES)?;
        -wall.normal.with_y(0.0).try_normalize()?
    };
    if into.dot(ahead) < STRAIGHT {
        return None;
    }
    let feel = |from: Vec3, way: Vec3| touch.sweep(near, &FINGER, from, way);
    // A sheet that is solid from one side only could lie right across the body: felt from its feet
    // to its head and back.
    let slim = ladder.is_some_and(|l| l.1);
    let own = if slim { &SLIM } else { body };
    let core = Body::ball(own.radius * 0.9);
    let whole = |at: Vec3| {
        let (low, high) = (at + Vec3::Y * r, at + Vec3::Y * (2.0 * up.y - r));
        touch.sweep(near, &core, low, high - low).is_none()
            && touch.sweep(near, &core, high, low - high).is_none()
    };
    // Both ways, or a surface that is only solid from the other side would let it through.
    let fits = |a: Vec3, b: Vec3| {
        a.distance_squared(b) < 1e-10
            || touch.sweep(near, own, a + up, b - a).is_none()
                && touch.sweep(near, own, b + up, a - b).is_none()
                && whole(b)
    };
    let reach = r + IN[1] + if ladder.is_some() { HANGS } else { 0.3 };
    // From below, where the wall is, to where a finger gets over it.
    let mut face = None;
    let mut h = low - TRY * 0.5;
    while h < high + TRY {
        let from = feet + Vec3::Y * h;
        h += TRY;
        if let Some(hit) = feel(from, into * reach) {
            face = Some(hit.part * reach + FINGER.radius);
            continue;
        }
        // It may be lower than the lowest try: then the wall is where the body met it.
        let lip = face.take().unwrap_or(r);
        if lip < r - 0.25 {
            continue;
        }
        let found = over(
            touch,
            near,
            body,
            feet,
            into,
            [from.y, lip],
            [low, high],
            ladder.map(|l| l.1),
            &fits,
        );
        if found.is_some() {
            return found;
        }
    }
    // Behind the rungs there may be nothing until the floor begins that they lead to.
    let (head, _) = ladder?;
    (0..LIPS * OVER_HEAD.len()).find_map(|i| {
        let above = feet.y + head + OVER_HEAD[i % OVER_HEAD.len()];
        let edge = [above, r + TRY * (i / OVER_HEAD.len()) as f32];
        over(
            touch,
            near,
            body,
            feet,
            into,
            edge,
            [0.0, high],
            Some(slim),
            &fits,
        )
    })
}

/// The way over an edge at `lip` metres ahead whose top lies a little lower than `above`.
#[allow(clippy::too_many_arguments, reason = "one place calls it")]
fn over(
    touch: Here,
    near: &[Near],
    body: &Body,
    feet: Vec3,
    into: Vec3,
    [above, lip]: [f32; 2],
    [low, high]: [f32; 2],
    ladder: Option<bool>,
    fits: &dyn Fn(Vec3, Vec3) -> bool,
) -> Option<Pull> {
    let r = body.radius;
    let side = Vec3::new(-into.z, 0.0, into.x);
    // The height of the top at a place, and how flat it is there.
    let top = |at: Vec3, from: f32, down: f32| {
        let hit = touch.sweep(near, &FINGER, at.with_y(from), Vec3::Y * -down)?;
        Some((from - down * hit.part - FINGER.radius, hit.normal.y))
    };
    let ins: &[f32] = if ladder.is_some() {
        &IN_FROM_LADDER
    } else {
        &IN
    };
    let mut first = None;
    'depth: for &deep in ins {
        let stands = feet + into * (lip + deep);
        let Some((y, flat)) = top(stands, above, 2.0 * TRY + UNEVEN) else {
            continue;
        };
        let mut most = y;
        let far = deep.min(0.2) - 0.05;
        for aside in [into * far, into * -far, side * 0.15, side * -0.15] {
            let Some((other, _)) = top(stands + aside, y + UNEVEN + FINGER.radius, 2.0 * UNEVEN)
            else {
                continue 'depth;
            };
            most = most.max(other);
        }
        let tall = most - feet.y;
        if flat < crate::walker::STANDS || !(low..=high).contains(&tall) {
            continue;
        }
        // Between the edge and there something may stand up, a beam or the frame of a hatch.
        let mut crest = most;
        if ladder.is_some() {
            for i in 0..=(deep / 0.1) as usize {
                let at = feet + into * (lip + 0.1 * i as f32);
                let high = top(at, most + 0.6, 0.6).map_or(most, |t| t.0);
                crest = crest.max(high);
            }
        }
        let mut pull = Pull {
            feet,
            lip,
            deep,
            rise: most + 0.012 - feet.y,
            crest: crest + 0.012 - feet.y,
            slim: ladder == Some(true),
            wall: false,
            round: r + SPARE,
            long: 0.0,
            into,
            pushes: into,
            begins: 0.0,
            high: tall,
            takes: TAKES + TAKES_MORE * tall,
            since: 0.0,
        };
        let points = pull.points();
        // Where it stands in the end there must be room above the head as well.
        let last = points[POINTS - 1];
        // Nor may a sheet that is solid from its other side only stand across the body.
        let free = || {
            [into, side, -side].iter().all(|&d| {
                [r, 0.9, 1.5].iter().all(|&h| {
                    let (at, d) = (last + Vec3::Y * h, d * (r - FINGER.radius));
                    touch.sweep(near, &FINGER, at + d, -d).is_none()
                })
            })
        };
        if points.windows(2).all(|p| fits(p[0], p[1]))
            && fits(last, last + Vec3::Y * 0.08)
            && free()
            && (ladder.is_none() || has_room(touch, near, body, last))
        {
            pull.long = points.windows(2).map(|p| p[0].distance(p[1])).sum();
            let from = last + Vec3::Y * (body_middle(body) + SPARE);
            if ladder != Some(true) || touch.sweep(near, body, from, into * ON).is_none() {
                return Some(pull);
            }
            first.get_or_insert(pull);
        }
    }
    first
}
