//! Ladders and walls that somebody climbs hand over hand. A zone marks them in `name.winds`, see
//! [`crate::Winds::read`], as nobody can tell from solid shapes what has rungs.
//!
//! Towards it is up, away from it is down, and on a wall sideways goes along it. A jump pushes off.
//! Each step is felt out like a walk, so what stands in the way stops a climb too.

use crate::body::Body;
use crate::pool::{Here, Near};
use glam::Vec3;

/// Metres from the middle of the body to the rungs: as close as it gets, where it begins, and as far
/// out as it goes round something.
const OUT: [f32; 3] = [0.31, 0.38, 1.3];
/// On a ladder somebody makes themselves slim, as its rails stand up over the floor that it leads to, and it goes
/// through hatches. No wall lets that through.
pub(crate) const SLIM: Body = Body::capsule(0.12, crate::walker::TALL);
/// From the floor at its head they climb down who come this near to it. They step so high over its frame, and
/// there must be so much room below.
const FROM_TOP: f32 = 0.55;
/// The same if there is a gap between that floor and the ladder.
const OVER_GAP: f32 = 1.1;
const STEPS: f32 = 0.18;
const BELOW: f32 = 0.6;
/// Round what stands in the way it feels for room so many metres further out and, on a ladder, aside. A way
/// round counts if it leads on for `LOOKS` metres from there.
const ROUND: [f32; 9] = [0.0, 0.07, 0.15, 0.25, 0.35, 0.47, 0.6, 0.75, 0.95];
/// So little further out it goes on up at once, but not on and on along something that slants.
const STRAIGHT: [f32; 3] = [0.0, 0.01, 0.04];
const SLANTS: f32 = 0.6;
const DODGES: [f32; 5] = [0.0, 0.25, -0.25, 0.5, -0.5];
const LOOKS: f32 = 0.25;
/// Metres that stay between the head and what is over it.
const NEARS: f32 = 0.03;
/// They take hold this near to it, and as far beside it as its rail holds them off.
const REACH: f32 = 0.8;
const BESIDE: f32 = 0.32;
/// Cosine of how far aside of it they may walk: 45 degrees. And seconds of it, on the ground.
const TOWARDS: f32 = 0.7;
/// The same in the air: whoever jumps at it from its side means it.
const JUMPS_AT: f32 = 0.3;
const WANTS: f32 = 0.12;
/// Metres a second from which on that takes less time, or whoever runs would be past it.
const HURRIES: f32 = 5.0;
/// Metres below the top at which nobody takes hold from below any more: they walk over it.
const NEAR_TOP: f32 = 0.5;
/// The same for who stands there, on a rung or a ledge beside it that is too low to step up from.
const NEAR_TOP_ON_FOOT: f32 = 0.2;
/// Nobody takes hold who falls faster.
const FALLS: f32 = 9.0;
/// Metres a second: up, down, and along a wall.
const LADDER: [f32; 3] = [3.2, 4.4, 0.0];
const WALL: [f32; 3] = [2.5, 3.2, 2.2];
/// Metres before the head of a wall at which they stop, if they came over the top of another one just now.
const STOPS: f32 = 0.6;
/// Metres a second at which it comes to its place, on top of its climb.
const COMES: f32 = 3.0;
/// Metres a second by which it gets faster and slower in each second.
const HASTE: f32 = 40.0;
/// Whoever gets no further than this many metres in so many seconds goes on straight from where they are. If that
/// doesn't help they move to its middle, if they are so far beside it. There the way is known to be free. Then they
/// first go a little out and back, further each time, up to so many times.
const STALLS: [f32; 3] = [0.1, 0.3, 0.08];
const BACK: f32 = 0.6;
const AWAY: f32 = 0.25;
const BACKS: u8 = 6;
/// Metres that whoever touches something in the middle comes away from it, once, before all else. A way counts only if it
/// is free there and back, and the way back to a place where they touch something never is.
const SPARE: f32 = 0.01;
/// Metres that they then stay in its middle past what held them up, also if they keep pressing to a side: else that
/// leads them back to it, and round and round.
const CLEAR: f32 = 1.0;
/// Metres a second at which somebody on a ladder comes to its middle on their way up.
const CENTRES: f32 = 1.0;
/// Metres to a side that a mover pushes whoever hangs there. Then it goes through them, as they hold on.
const PUSHED: f32 = 0.3;
/// Whoever presses only to a side of a wall and gets no further there, at its end or at a rock, lets go after so many
/// seconds.
const LETS_GO: f32 = 1.0;
/// Metres below its foot and over its head at which there is still something to hold.
const ENDS: [f32; 2] = [1.0, 0.4];
/// On the way down something may hold them up that is too steep to stand on. They let go and slide down it if there is
/// ground no more than so many metres below, that far in front of it.
const SLIDES: f32 = 2.0;
const IN_FRONT: [f32; 2] = [0.35, 0.7];
/// Somebody pushes at least so much of the way, or they hold still.
const PUSHES: f32 = 0.25;

/// A ladder, or a wall that can be climbed: flat, and maybe leaning.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Face {
    foot: Vec3,
    head: Vec3,
    /// Level, from the wall to whoever climbs it.
    out: Vec3,
    /// Half as wide as somebody can climb it.
    half: f32,
    wall: bool,
}

impl Face {
    /// `x y z  x y z  nx nz  half`: the middle of its foot and its head, the way out of it, and half its width.
    pub fn read(n: &[f32], wall: bool) -> Option<Face> {
        let [a, b, c, d, e, f, nx, nz, half] = *n else {
            return None;
        };
        let out = Vec3::new(nx, 0.0, nz).try_normalize()?;
        (e > b + 0.5 && half > 0.0).then_some(Face {
            foot: Vec3::new(a, b, c),
            head: Vec3::new(d, e, f),
            out,
            half,
            wall,
        })
    }
    fn at(&self, y: f32) -> Vec3 {
        let part = (y - self.foot.y) / (self.head.y - self.foot.y);
        self.foot.lerp(self.head, part.clamp(0.0, 1.0)).with_y(y)
    }
    fn has(&self, y: f32) -> bool {
        (self.foot.y - ENDS[0]..=self.head.y + ENDS[1]).contains(&y)
    }
    /// Whether somebody there could take hold of it.
    pub fn is_by(&self, p: Vec3) -> bool {
        let [out, aside] = self.off(p);
        self.has(p.y) && (-OVER_GAP..1.2).contains(&out) && aside.abs() < self.half + BESIDE
    }
    fn side(&self) -> Vec3 {
        Vec3::new(self.out.z, 0.0, -self.out.x)
    }
    /// How far out of it a place is, and how far beside its middle.
    fn off(&self, p: Vec3) -> [f32; 2] {
        let by = p - self.at(p.y);
        [by.dot(self.out), by.dot(self.side())]
    }
}

/// Somebody who might take hold.
pub(crate) struct Comes {
    pub feet: Vec3,
    pub velocity: Vec3,
    pub way: Vec3,
    pub ground: bool,
    /// They walked over an edge and didn't jump.
    pub steps_off: bool,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Held {
    face: Face,
    out: f32,
    aside: f32,
    /// How far beside that it is, to get round something.
    dodge: f32,
    /// On their way from the floor over the edge, and how high.
    over: bool,
    rim: f32,
    /// Metres a second, up.
    pace: f32,
    /// Metres a second, up and along the wall.
    pub speed: [f32; 2],
    /// Where they last looked for the top: the height, and how far beside the middle.
    looked: [f32; 2],
    stalls: Stalls,
    /// Seconds for which they have pressed to a side and got nowhere.
    ends: f32,
}

/// How somebody gets on.
#[derive(Clone, Copy, Debug, Default)]
struct Stalls {
    /// 1 up, -1 down.
    way: f32,
    /// How high and how far aside they were when they last got on, and seconds since.
    from: [f32; 2],
    waits: f32,
    /// Seconds for which they still move to its middle, and of these the ones in which they first go out.
    homes: f32,
    leads: f32,
    /// Where they got no further, and how often they have tried it since.
    high: f32,
    tries: u8,
    /// The height up to which they stay in the middle.
    clear: Option<f32>,
}

pub(crate) enum Goes {
    On(Vec3),
    /// Near its head and still on the way up: they may get over it.
    Over(Vec3),
    /// Down on the ground.
    Off,
    /// On a ledge on the way down, or something came in between. They may take hold again at once.
    Ledge,
}

impl Held {
    /// Whether they are about to walk over the head of a wall, out to where it goes down.
    pub fn leads_down(touch: Here, near: &[Near], who: &Comes) -> bool {
        let way = who.way.normalize_or_zero();
        near.iter().any(|n| {
            let p = who.feet - n.at;
            touch.air.faces(n.zone).iter().any(|f| {
                let [out, _] = f.off(p);
                let [ahead, aside] = f.off(p + way * STOPS);
                f.wall
                    && (p.y - f.head.y).abs() < 1.0
                    && way.dot(f.out) > PUSHES
                    && (-2.0..STOPS).contains(&out)
                    && ahead > -0.3
                    && aside.abs() < f.half + BESIDE + 0.3
            })
        })
    }

    /// What somebody takes hold of, and down a wall only if `walls`. `wants` counts the seconds for which they have walked
    /// against it.
    pub fn take(
        touch: Here,
        near: &[Near],
        body: &Body,
        who: &Comes,
        walls: bool,
        wants: &mut f32,
        dt: f32,
    ) -> Option<Held> {
        // Of several beside each other it is the one that they face and that is nearest.
        let mut close = None;
        let mut best = f32::MIN;
        for n in near {
            let p = who.feet - n.at;
            if p.with_y(0.0).abs().max_element() > format::GROUND_CELL * 0.6 {
                continue;
            }
            for face in touch.air.faces(n.zone) {
                if !face.has(p.y) {
                    continue;
                }
                let [out, aside] = face.off(p);
                if aside.abs() > face.half + BESIDE || !(-OVER_GAP..1.2).contains(&out) {
                    continue;
                }
                let into = -who.way.dot(face.out);
                let fits = into.abs() - out.abs() * 0.5 - (aside.abs() - face.half).max(0.0);
                if fits <= best {
                    continue;
                }
                let means = if who.ground { TOWARDS } else { JUMPS_AT };
                let near_top = if who.ground {
                    NEAR_TOP_ON_FOOT
                } else {
                    NEAR_TOP
                };
                let front =
                    into > means && (-0.2..REACH).contains(&out) && p.y < face.head.y - near_top;
                // Over the edge at its head or off a ledge in it, to climb down.
                let down = walls || !face.wall;
                let behind = down
                    && who.steps_off
                    && !who.ground
                    && into < -PUSHES
                    && p.y > face.foot.y + 1.0
                    && (out > 0.0 || p.y > face.head.y - 1.0);
                if front && who.velocity.y > -FALLS || behind {
                    (close, best) = (Some((*face, n.at, out, aside, behind, false)), fits);
                }
                // Or on the floor there, on their way to it.
                let on_top =
                    down && who.ground && into < -TOWARDS && (p.y - face.head.y).abs() < 0.4;
                let on_top = on_top
                    && (out > -FROM_TOP || {
                        let edge = face.at(face.head.y) - face.out * FROM_TOP + n.at;
                        let finger = Body::ball(0.04);
                        touch
                            .sweep(near, &finger, edge + Vec3::Y * 0.4, Vec3::Y * -0.9)
                            .is_none()
                    });
                if on_top && aside.abs() < face.half + 0.1 {
                    (close, best) = (Some((*face, n.at, out, aside, false, true)), fits);
                }
            }
        }
        let Some((mut face, at, out, aside, behind, on_top)) = close else {
            *wants = 0.0;
            return None;
        };
        *wants += dt;
        let wait = if on_top { WANTS * 0.4 } else { WANTS };
        let wait = wait * HURRIES / who.velocity.with_y(0.0).length().max(HURRIES);
        if who.ground && !behind && *wants < wait {
            return None;
        }
        *wants = 0.0;
        (face.foot, face.head) = (face.foot + at, face.head + at);
        if on_top {
            return Self::from_top(touch, near, body, face, who.feet, aside);
        }
        // Not through something that stands between.
        let to = -face.out * (out - OUT[0]).clamp(0.0, 0.3);
        let middle = Vec3::Y * (body.half.y + body.radius);
        if behind && out < OUT[0] {
            let own = if face.wall { body } else { &SLIM };
            let from = who.feet + Vec3::Y * (own.half.y + own.radius);
            let there = face.out * (OUT[1] - out);
            if touch.sweep(near, own, from, there).is_some() {
                return Self::from_top(touch, near, body, face, who.feet, aside);
            }
        }
        let blocked = touch.sweep(near, body, who.feet + middle, to);
        if blocked.is_some_and(|h| h.part * to.length() < out - REACH) {
            return None;
        }
        Some(Held {
            face,
            out: out.clamp(OUT[1], OUT[2]),
            aside: aside.clamp(-face.half, face.half),
            dodge: 0.0,
            over: false,
            rim: 0.0,
            pace: who.velocity.y.clamp(-LADDER[1], LADDER[0]),
            speed: [0.0; 2],
            looked: [f32::MIN, 0.0],
            stalls: Stalls::default(),
            ends: 0.0,
        })
    }

    /// Over the edge and down, if there is a way.
    fn from_top(
        touch: Here,
        near: &[Near],
        body: &Body,
        face: Face,
        feet: Vec3,
        aside: f32,
    ) -> Option<Held> {
        let own = if face.wall { body } else { &SLIM };
        let middle = Vec3::Y * (own.half.y + own.radius);
        let free = |from: Vec3, leg: Vec3| {
            touch.sweep(near, own, from + middle, leg).is_none()
                && touch.sweep(near, own, from + middle + leg, -leg).is_none()
        };
        let aside = aside.clamp(-face.half, face.half);
        let high = feet.y.max(face.head.y) + STEPS;
        let up = feet.with_y(high);
        let asides = [aside, 0.0, 0.25, -0.25];
        let asides = if face.wall { &asides[..1] } else { &asides[..] };
        for more in ROUND {
            let out = OUT[1] + more;
            for &aside in asides {
                let over =
                    (face.at(face.head.y) + face.side() * aside + face.out * out).with_y(high);
                let down = Vec3::Y * -(STEPS + BELOW);
                // Straight there, or between its rails first and then out.
                let across = face.side() * (over - up).dot(face.side());
                let gets = || {
                    free(up, over - up) || free(up, across) && free(up + across, over - up - across)
                };
                if free(feet, up - feet) && gets() && free(over, down) {
                    return Some(Held {
                        face,
                        out,
                        aside: aside.clamp(-face.half, face.half),
                        dodge: 0.0,
                        over: true,
                        rim: high,
                        pace: 0.0,
                        speed: [0.0; 2],
                        looked: [f32::MIN, 0.0],
                        stalls: Stalls::default(),
                        ends: 0.0,
                    });
                }
            }
        }
        None
    }
    /// The next place on that way. Nothing if they turn back or something came in between.
    fn goes_over(&mut self, touch: Here, near: &[Near], own: &Body, feet: Vec3, dt: f32) -> Goes {
        let face = &self.face;
        let place = face.side() * self.aside + face.out * self.out;
        let over = (face.at(face.head.y) + place).with_y(self.rim);
        let level = (over - feet).with_y(0.0);
        let middle = Vec3::Y * (own.half.y + own.radius);
        let across = face.side() * level.dot(face.side());
        let leg = if level.length() > 0.02 && feet.y < over.y - 0.01 {
            Vec3::Y * (over.y - feet.y)
        } else if across.length() > 0.01 && touch.sweep(near, own, feet + middle, level).is_some() {
            across
        } else {
            level
        };
        let leg = leg.clamp_length_max(COMES * dt);
        if touch.sweep(near, own, feet + middle, leg).is_some() {
            return Goes::Ledge;
        }
        self.over = level.length() > leg.length() + 0.005 || leg.y > 0.0;
        self.speed = [leg.y / dt, 0.0];
        Goes::On(feet + leg)
    }

    pub fn shift(&mut self, by: Vec3) {
        self.face.foot -= by;
        self.face.head -= by;
        self.looked[0] -= by.y;
        self.rim -= by.y;
        self.stalls.from[0] -= by.y;
        self.stalls.high -= by.y;
        self.stalls.clear = self.stalls.clear.map(|y| y - by.y);
    }
    /// Whether something pushes them past its end, or further past it: over its head there may be a rim that they
    /// climb over by themselves.
    pub fn loses(&self, from: Vec3, to: Vec3) -> bool {
        let past =
            |p: Vec3| (p.y - self.face.head.y - ENDS[1]).max(self.face.foot.y - ENDS[0] - p.y);
        past(to) > past(from).max(0.0)
    }
    /// Whether they can hold on when something pushes them from one place to another.
    pub fn bears(&self, from: Vec3, to: Vec3) -> bool {
        let far = |p: Vec3| {
            let [out, aside] = self.face.off(p);
            (out - OUT[0]).hypot(aside - self.aside - self.dodge)
        };
        far(to) <= PUSHED.max(far(from) + 0.001)
    }
    pub fn towards(&self) -> Vec3 {
        -self.face.out
    }
    /// Metres from the middle of the body to the rungs.
    pub fn away(&self) -> f32 {
        self.out
    }
    pub fn is_wall(&self) -> bool {
        self.face.wall
    }
    /// How much of it is below them, 0 to 1.
    pub fn part(&self, feet: Vec3) -> f32 {
        let long = self.face.head.y - self.face.foot.y;
        ((feet.y - self.face.foot.y) / long).clamp(0.0, 1.0)
    }
    /// Metres from its foot to its head.
    pub fn high(&self) -> f32 {
        self.face.head.y - self.face.foot.y
    }

    /// Where they go instead, up and along, if they get on no more: to its middle.
    fn homes(&mut self, feet: Vec3, up: f32, along: f32, dt: f32) -> Option<[f32; 2]> {
        let aside = self.face.off(feet)[1];
        let s = &mut self.stalls;
        let way = if up == 0.0 { 0.0 } else { up.signum() };
        let turns = way != s.way;
        if turns || (feet.y - s.high) * way > STALLS[0] {
            s.tries = 0;
        }
        if s.homes <= 0.0 || turns {
            let moves = along != 0.0 && (aside - s.from[1]).abs() > STALLS[0];
            if turns || moves || (feet.y - s.from[0]) * way > STALLS[0] {
                (s.way, s.from, s.waits, s.homes) = (way, [feet.y, aside], 0.0, 0.0);
                return None;
            }
            s.waits += dt;
            // Round something the way leads aside for a while, and no higher or lower.
            let round = (aside - s.from[1]).abs() > STALLS[0];
            let most = STALLS[1] * if round { 2.0 } else { 1.0 };
            if way == 0.0 || s.waits < most || s.tries >= BACKS {
                return None;
            }
            if s.tries == 0 {
                // They may go to and fro between two ways round something. First straight on from here.
                (s.high, s.waits, s.tries) = (feet.y, 0.0, 1);
                self.aside = aside.clamp(-self.face.half, self.face.half);
                self.dodge = 0.0;
                return None;
            }
            // At its head they found no way over it. From there they would only look at the same places again: they go down
            // a little, and look from other heights on their way up.
            let at_head = way > 0.0 && feet.y > self.face.head.y - 0.05;
            if s.tries == 1 && aside.abs() < STALLS[2] && self.out < SLANTS && !at_head {
                return None;
            }
            let times = f32::from(s.tries - 1);
            // Is the middle no way either, the last try is theirs.
            s.clear = (s.tries + 1 < BACKS).then_some(feet.y + way * CLEAR);
            let away = (AWAY * times).min(OUT[2] - self.out).max(0.0);
            s.tries += 1;
            s.leads = away / COMES;
            s.homes = s.leads + (BACK * times / WALL[0]).max(aside.abs() / WALL[2]) + dt;
            (self.aside, self.dodge) = (aside, 0.0);
        }
        s.homes -= dt;
        if s.homes <= 0.0 {
            (s.from, s.waits) = ([feet.y, aside], 0.0);
        }
        // Never back onto the ground.
        let room = way < 0.0 || feet.y > self.face.foot.y + BACK * 0.5;
        let back = if s.tries > 2 && room { -way } else { 0.0 };
        Some([back * WALL[0], -(self.aside / dt).clamp(-WALL[2], WALL[2])])
    }

    /// A step of the way back and to its middle, further out than what held them up.
    fn goes_round(
        &mut self,
        touch: Here,
        near: &[Near],
        body: &Body,
        feet: Vec3,
        [up, along]: [f32; 2],
        dt: f32,
    ) -> Goes {
        let middle = Vec3::Y * (body.half.y + body.radius);
        // They may touch it so much that no way would be free.
        let out = touch.out_of(near, body, feet + middle);
        let from = if out.length() < 0.1 { feet + out } else { feet };
        let (side, rise) = (self.face.side() * along * dt, Vec3::Y * up * dt);
        let legs = if self.stalls.leads > 0.0 {
            [self.face.out * COMES * dt; 3]
        } else {
            [side + rise, side, rise]
        };
        self.stalls.leads -= dt;
        let goes = |leg: &Vec3| touch.sweep(near, body, from + middle, *leg).is_none();
        let to = from + legs.into_iter().find(goes).unwrap_or(Vec3::ZERO);
        let [out, aside] = self.face.off(to);
        (self.out, self.aside, self.pace) = (out.max(OUT[0]), aside, 0.0);
        let by = to - feet;
        self.speed = [by.y / dt, by.dot(self.face.side()) / dt];
        Goes::On(to)
    }

    pub fn go(
        &mut self,
        touch: Here,
        near: &[Near],
        body: &Body,
        feet: Vec3,
        way: Vec3,
        dt: f32,
    ) -> Goes {
        let speeds = if self.face.wall { WALL } else { LADDER };
        let much = |n: f32| if n.abs() < PUSHES { 0.0 } else { n };
        let up = much(-way.dot(self.face.out));
        let along = much(way.dot(self.face.side())) * speeds[2];
        let clear = self.stalls.clear.filter(|y| (y - feet.y) * up > 0.0);
        self.stalls.clear = clear;
        let along = if clear.is_some() { 0.0 } else { along };
        let homes = if self.over {
            None
        } else {
            self.homes(feet, up, along, dt)
        };
        let want = up * if up > 0.0 { speeds[0] } else { speeds[1] };
        let [want, along] = homes.unwrap_or_else(|| {
            let centres = !self.face.wall && up > 0.0;
            let left = if centres { -self.aside / dt } else { 0.0 };
            [want, along + left.clamp(-CENTRES, CENTRES)]
        });
        let body = if self.face.wall { body } else { &SLIM };
        if let Some(ways) = homes
            && self.stalls.tries > 2
        {
            return self.goes_round(touch, near, body, feet, ways, dt);
        }
        let up = if homes.is_some() { want } else { up };
        if self.over {
            if up > 0.0 {
                return Goes::Off;
            }
            return self.goes_over(touch, near, body, feet, dt);
        }
        let middle = Vec3::Y * (body.half.y + body.radius);
        self.pace += (want - self.pace).clamp(-HASTE * dt, HASTE * dt);
        let rise = self.pace;
        let below = |deep: f32| touch.sweep(near, body, feet + middle, Vec3::Y * -deep);
        let stands = |deep: f32| below(deep).is_some_and(|h| h.normal.y > 0.7);
        let slides = || {
            let from = feet + middle;
            below(LOOKS + 0.02).is_some()
                && IN_FRONT.iter().any(|&far| {
                    let out = self.face.out * far;
                    let down = Vec3::Y * -SLIDES;
                    touch.sweep(near, body, from, out).is_none()
                        && touch.sweep(near, body, from + out, down).is_some()
                })
        };
        // Down on the ground.
        let above = feet.y - self.face.foot.y;
        if up < 0.0 && (above <= 0.02 || above < NEAR_TOP && stands(0.06)) {
            return Goes::Off;
        }
        // In its middle they go neither out nor back. But they may touch what is beside them.
        let waits = self.stalls.waits;
        let crosses = |secs: f32| waits > secs && waits - dt <= secs;
        if up != 0.0 && homes.is_none() && self.stalls.tries == 1 && crosses(STALLS[1]) {
            let wide = Body {
                radius: body.radius + SPARE,
                ..*body
            };
            let out = touch.out_of(near, &wide, feet + middle);
            let to = if out.length() < 0.1 { feet + out } else { feet };
            self.out = self.face.off(to)[0].max(OUT[0]);
            (self.pace, self.speed) = (0.0, [0.0; 2]);
            return Goes::On(to);
        }
        let y = (feet.y + rise * dt).clamp(
            self.face.foot.y.min(feet.y),
            (self.face.head.y - 0.02).max(feet.y),
        );
        let aside = (self.aside + along * dt).clamp(-self.face.half, self.face.half);
        let most = (COMES + rise.abs() + along.abs()) * dt;
        // As close as it goes, and out round whatever juts out of it.
        let nearer = (self.out - 0.6 * dt).max(OUT[0]);
        let free = |from: Vec3, leg: Vec3| {
            touch.sweep(near, body, from + middle, leg).is_none()
                && touch.sweep(near, body, from + middle + leg, -leg).is_none()
        };
        let on = Vec3::Y * LOOKS * if up == 0.0 { 0.0 } else { up.signum() };
        let mut to = feet;
        let mut found = false;
        // As long as nothing is in the way it comes nearer and goes on at once. Else to where there is room.
        let first = STRAIGHT.map(|more| (0.0, nearer + more, true));
        let first = first
            .into_iter()
            .filter(|f| self.dodge == 0.0 && f.1 < SLANTS);
        // The nearest place first.
        let mut others = [(0.0, 0.0, false); DODGES.len() * ROUND.len()];
        for (i, o) in others.iter_mut().enumerate() {
            // On a wall no further aside than it goes.
            let most = if self.face.wall {
                self.face.half
            } else {
                f32::MAX
            };
            let dodge = (aside + DODGES[i / ROUND.len()]).clamp(-most, most) - aside;
            *o = (dodge, OUT[0] + ROUND[i % ROUND.len()], false);
        }
        others.sort_unstable_by(|a, b| (a.0.abs() + a.1).total_cmp(&(b.0.abs() + b.1)));
        // Last, straight on from where they are, if they hang out there with no place nearer in that has room. On the way
        // down too: a key to the side leads the places above away from them, up to its edge, and all of those may lie in a
        // rock beside them while there is nothing under their feet.
        let here = self.face.off(feet);
        let here = (up != 0.0 && here[0] <= OUT[2]).then_some((here[1] - aside, here[0], false));
        for (dodge, out, straight) in first.chain(others.iter().copied()).chain(here) {
            let place = self.face.side() * (aside + dodge) + self.face.out * out;
            let goal = self.face.at(y) + place;
            let level = goal.with_y(feet.y) - feet;
            let there = level.length() < 0.06;
            let leg = if straight || there {
                goal - feet
            } else {
                level
            };
            let leg = leg.clamp_length_max(most);
            // Close under something it goes round. Once the head touches that it could go nowhere.
            let near_it = Vec3::Y * NEARS * if up == 0.0 { 0.0 } else { up.signum() };
            if free(feet, leg)
                && (straight && free(feet + leg, near_it)
                    || !straight && free(feet, level) && free(feet + level, on))
            {
                to = feet + leg;
                (self.aside, self.dodge) = (aside, dodge);
                found = true;
                break;
            }
        }
        // Beside the middle a ledge may jut into a wall that is free there: past it.
        let beside = self.face.off(feet)[1].abs() > STALLS[2];
        let past = self.face.wall && beside && self.stalls.tries < 3;
        if up < 0.0 && !found && above >= NEAR_TOP && past {
            let s = &mut self.stalls;
            if s.tries < 2 {
                // They wait on where it takes longer: set back each time, the wait would never end.
                (s.high, s.waits, s.tries) = (feet.y, s.waits.max(STALLS[1]), 1);
            }
        } else if up < 0.0 && !found && (above < NEAR_TOP || stands(LOOKS + 0.02) || slides()) {
            // Down where the ground slants, or on a ledge or a rock that is too wide to climb round. No way was found
            // as soon as it lies less than `LOOKS` below them: so far down it has to count, or they hang over it.
            // And from so high they mustn't take hold again before they are down.
            return if above >= NEAR_TOP && stands(0.06) {
                Goes::Ledge
            } else {
                Goes::Off
            };
        }
        self.out = self.face.off(to)[0].max(OUT[0]);
        let by = to - feet;
        self.speed = [by.y / dt, by.dot(self.face.side()) / dt];
        let stops = up == 0.0 && along != 0.0 && self.speed[1] * along.signum() < 0.1 * along.abs();
        self.ends = if stops { self.ends + dt } else { 0.0 };
        if self.ends > LETS_GO {
            return Goes::Off;
        }
        if by.y.abs() < (rise * dt).abs() {
            self.pace = by.y / dt;
        }
        let top = self.face.head.y - 0.025;
        let [high, beside] = self.looked;
        let looks = (to.y - high).abs() > 0.08
            || to.y > top && high <= top
            || (self.aside - beside).abs() > 0.08
            || self.aside == 0.0 && beside != 0.0;
        if up > 0.0 && homes.is_none() && to.y > self.face.head.y - 1.5 && looks {
            self.looked = [to.y, self.aside];
            return Goes::Over(to);
        }
        Goes::On(to)
    }

    /// What somebody gets who jumps off, in metres a second.
    pub fn jumps(&self) -> Vec3 {
        self.face.out * 4.0 + Vec3::Y * 5.5
    }
}
