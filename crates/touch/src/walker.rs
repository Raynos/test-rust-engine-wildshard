//! Somebody on foot: a capsule with gravity, on the shapes of [`Touch`].
//!
//! It moves in steps of a fixed length, and what is shown lies between the last two, so it
//! goes the same way and as smoothly at any number of pictures a second.

use crate::body::{Body, Hit};
use crate::pool::{Few, Near, Touch};
use glam::Vec3;

/// Seconds in a step.
pub const STEP: f32 = 1.0 / 120.0;
/// Steps in one picture at most: after a long pause it goes on from where it was.
const MOST_STEPS: u32 = 12;
pub const TALL: f32 = 1.8;
pub const EYES: f32 = 1.7;
const RADIUS: f32 = 0.3;
const WALK: f32 = 5.0;
const RUN: f32 = 10.0;
const GRAVITY: f32 = 22.0;
/// Speed upwards of a jump: 1.3 m high.
const JUMP: f32 = 7.6;
const JUMPS: u8 = 2;
/// Metres per second falling at most.
const FALL: f32 = 60.0;
/// What it climbs without a jump, and how far down it stays on the ground.
const CLIMB: f32 = 0.5;
/// Cosine of the steepest slope it can stand on, 50 degrees.
const STANDS: f32 = 0.6428;
/// Seconds in which speed follows the keys on the ground and in the air, and the eyes a step.
const GRIP: f32 = 0.06;
const AIR: f32 = 0.35;
const EYE_EASE: f32 = 0.07;
/// Kept free around it.
const SKIN: f32 = 0.002;
/// Metres below the lowest solid thing where a fall ends.
const LOST: f32 = 5.0;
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
/// Room that a step up must leave above the head: else it gets in where it can't get out.
const HEADROOM: f32 = 0.08;

/// What the keys ask for.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Wish {
    /// Level, and no longer than 1.
    pub way: Vec3,
    pub run: bool,
    /// Pressed since the last call.
    pub jump: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Counts {
    /// Steps in which it was held because the ground wasn't there yet.
    pub held: u32,
    /// Times it was put back after falling below everything.
    pub rescued: u32,
    /// Times it was put back after getting nowhere in a hole.
    pub freed: u32,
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
    /// Seconds left over for the next step.
    rest: f32,
    /// For so many seconds it has fallen without getting away from here.
    wedged: f32,
    hangs: Vec3,
    /// For so many seconds it has pushed without getting on.
    leans: f32,
    tries: u8,
    /// Two places where it stood firmly, 1.5 m apart, the later one first.
    trail: [Option<Vec3>; 2],
    /// The pit it is getting out of.
    pit: Option<Vec3>,
    /// Where it last found no step to climb, and which way it went.
    no_step: Option<[Vec3; 2]>,
    /// The last walk that led nowhere: from where, how fast, on what ground, and how many
    /// shapes there were then.
    nowhere: Option<([Vec3; 3], u32)>,
    pub counts: Counts,
}

fn body() -> Body {
    Body::capsule(RADIUS, TALL)
}
fn middle(feet: Vec3) -> Vec3 {
    feet + Vec3::Y * (TALL * 0.5)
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
            rest: 0.0,
            wedged: 0.0,
            hangs: feet,
            leans: 0.0,
            tries: 0,
            trail: [None; 2],
            pit: None,
            no_step: None,
            nowhere: None,
            counts: Counts::default(),
        }
    }

    pub fn eyes(&self) -> Vec3 {
        let part = self.rest / STEP;
        let feet = self.before.lerp(self.feet, part);
        let lag = self.lag_before + (self.lag - self.lag_before) * part;
        feet + Vec3::Y * (EYES + lag)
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

    /// Counts its places from another point, `by` away from the old one.
    pub fn shift(&mut self, by: Vec3) {
        self.feet -= by;
        self.before -= by;
        self.firm = self.firm.map(|f| f - by);
        self.hangs -= by;
        self.pit = self.pit.map(|p| p - by);
        self.trail = self.trail.map(|t| t.map(|p| p - by));
        (self.no_step, self.nowhere) = (None, None);
    }

    /// Goes on for `dt` seconds.
    pub fn go(&mut self, touch: &Touch, near: &[Near], wish: Wish, dt: f32) {
        self.rest = (self.rest + dt.max(0.0)).min(STEP * MOST_STEPS as f32);
        let mut jump = wish.jump;
        while self.rest >= STEP {
            self.rest -= STEP;
            self.step(touch, near, Wish { jump, ..wish });
            jump = false;
        }
        // Too short a picture for a step: the next one jumps.
        if jump {
            self.jump();
        }
    }

    fn stand(&mut self, face: Vec3, on: &Hit) {
        (self.ground, self.kind) = (Some(face), on.kind);
        self.settled = on.normal.dot(face) > 0.95 && face.y >= STANDS;
    }

    /// Whether it could stand up straight there, with a little to spare.
    fn headroom(&self, touch: &Touch, near: &[Near], few: &Few, feet: Vec3) -> bool {
        let up = Vec3::Y * (HEADROOM + SKIN);
        touch.sweep_few(near, few, &body(), middle(feet + Vec3::Y * SKIN), up, 0.0).is_none()
    }

    /// Whether there is no way out on any side, not even up a step.
    fn in_a_pit(&self, touch: &Touch, near: &[Near]) -> bool {
        let from = middle(self.feet) + Vec3::Y * CLIMB;
        (0..8).all(|k| {
            let a = k as f32 * std::f32::consts::FRAC_PI_4;
            let way = Vec3::new(a.cos(), 0.0, a.sin());
            touch.sweep(near, &body(), from, way).is_some()
        })
    }

    /// The least that ground may face up to be walked on.
    fn stands(&self) -> f32 {
        if self.pit.is_some() { SCRAMBLES } else { STANDS }
    }

    /// Finds it a place to stand up in where it starts: its eyes were there, but not its feet.
    /// Call it once, when what is round it has arrived. The eyes ease to their new height.
    pub fn unstick(&mut self, touch: &Touch, near: &[Near]) {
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
        if self.ground.is_some() || self.jumps < JUMPS {
            // Walking off an edge uses up the first jump.
            self.jumps = if self.ground.is_some() { 1 } else { self.jumps.max(1) + 1 };
            self.velocity.y = JUMP;
            self.ground = None;
        }
    }

    fn step(&mut self, touch: &Touch, near: &[Near], wish: Wish) {
        self.before = self.feet;
        self.lag_before = self.lag;
        self.lag *= (-STEP / EYE_EASE).exp();
        if !touch.ready(near, middle(self.feet), RADIUS + 1.0, 3.0 + -self.velocity.y.min(0.0) * 0.1) {
            self.counts.held += 1;
            self.velocity = Vec3::ZERO;
            return;
        }
        if wish.jump {
            self.jump();
        }
        let near_pit = |p: &Vec3| {
            let d = self.feet - *p;
            d.with_y(0.0).length() < SCRAMBLE_WIDE && (-0.5..SCRAMBLE_HIGH).contains(&d.y)
        };
        self.pit = self.pit.filter(near_pit);
        let mut top = if wish.run { RUN } else { WALK };
        if self.ground.is_some_and(|face| face.y < STANDS) {
            top *= SCRAMBLE_SPEED;
        }
        let want = Vec3::new(wish.way.x, 0.0, wish.way.z).clamp_length_max(1.0) * top;
        let level = Vec3::new(self.velocity.x, 0.0, self.velocity.z);
        if let Some(face) = self.ground {
            let mut v = level + (want - level) * (1.0 - (-STEP / GRIP).exp());
            if want == Vec3::ZERO && v.length() < 0.05 {
                v = Vec3::ZERO;
            }
            self.velocity = v;
            let start = self.feet;
            self.walk(touch, near, v, face);
            let got = (self.feet - start).dot(want) > 0.05 * STEP * want.length_squared();
            self.leans = if want == Vec3::ZERO || got { 0.0 } else { self.leans + STEP };
            if self.leans > LEANS {
                self.leans = 0.0;
                if self.in_a_pit(touch, near) {
                    let again = self.pit.is_some_and(|p| p.distance(self.feet) < 0.3);
                    self.tries = if again { self.tries + 1 } else { 1 };
                    if self.tries >= TRIES
                        && let Some(back) = self.trail[1]
                    {
                        let counts = Counts { freed: self.counts.freed + 1, ..self.counts };
                        let there = Self::new(back + Vec3::Y * EYES, Vec3::ZERO);
                        *self = Self { counts, firm: Some(back), ..there };
                        return;
                    }
                    (self.pit, self.no_step, self.nowhere) = (Some(self.feet), None, None);
                }
            }
        } else {
            let v = level + (want - level) * (1.0 - (-STEP / AIR).exp());
            let fall = (self.velocity.y - GRAVITY * STEP).max(-FALL);
            self.fly(touch, near, Vec3::new(v.x, fall, v.z));
        }
        if self.ground.is_some() {
            self.jumps = 0;
            self.wedged = 0.0;
            if self.settled {
                self.firm = Some(self.feet);
                if self.trail[0].is_none_or(|p| p.distance(self.feet) > 1.5) {
                    self.trail = [self.firm, self.trail[0]];
                }
            }
        }
        if let Some(low) = touch.lowest(near)
            && self.feet.y < low - LOST
        {
            self.rescue(touch, near);
        }
    }

    /// Back to the last firm ground, or to whatever is on top here.
    fn rescue(&mut self, touch: &Touch, near: &[Near]) {
        self.counts.rescued += 1;
        let above = Vec3::new(self.feet.x, self.feet.y + 1000.0, self.feet.z);
        let top = touch.sweep(near, &Body::ball(RADIUS), above, Vec3::Y * -1100.0);
        let top = top.map(|h| Vec3::new(above.x, h.point.y + 0.1, above.z));
        let to = self.firm.or(top).unwrap_or(above);
        let shifted = Self { counts: self.counts, firm: self.firm, ..Self::new(to, Vec3::ZERO) };
        *self = Self { feet: to, before: to, ..shifted };
    }

    /// The ground within `down` metres below `feet`: how far, and how it faces.
    fn ground_below(
        &self,
        touch: &Touch,
        near: &[Near],
        few: &Few,
        feet: Vec3,
        down: f32,
    ) -> Option<(f32, Hit, Vec3)> {
        // What its side brushes against doesn't carry it.
        let way = Vec3::Y * -down;
        let hit = touch.sweep_few(near, few, &body(), middle(feet), way, SCRAMBLES)?;
        // On an edge the way out of it may be steep though the ground beside it is level.
        let face = touch.flattest(near, hit.point).unwrap_or(hit.normal);
        (face.y >= self.stands()).then_some((hit.part * down, hit, face))
    }

    fn walk(&mut self, touch: &Touch, near: &[Near], v: Vec3, face: Vec3) {
        let start = self.feet;
        let mut way = v * STEP;
        // Pushing at a wall, or standing: as long as nothing changes, neither does the answer.
        let (now, pages) = ([start, v, face], touch.changes());
        let same = |(old, n): ([Vec3; 3], u32)| {
            n == pages && old.iter().zip(now).all(|(a, b)| a.distance(b) < 1e-5)
        };
        if self.nowhere.is_some_and(same) {
            if way != Vec3::ZERO {
                self.velocity = Vec3::ZERO;
            }
            return;
        }
        let level = self.stands();
        // Every sweep of this step stays in here.
        let wide = Vec3::new(1.0, 0.0, 1.0) * (RADIUS + way.length() + 0.05);
        let (low, high) = (Vec3::Y * -(2.0 * CLIMB), Vec3::Y * (TALL + 2.0 * CLIMB));
        let few = &touch.few(near, start - wide + low, start + wide + high);
        let mut at = start;
        // How it rises along the ground.
        let mut up = -(face.x * way.x + face.z * way.z) / face.y.max(level);
        let mut slower = 1.0;
        if face.y < STANDS && way != Vec3::ZERO {
            // Scrambling it is no faster upwards than along.
            slower = way.length() / way.length().hypot(up);
            (way, up) = (way * slower, up * slower);
        }
        if way != Vec3::ZERO {
            // Along the ground, as fast over it as on the level.
            at = self.along(touch, near, few, start, Vec3::new(way.x, up, way.z), level);
            let got = |to: Vec3| (to - start).dot(way) / way.length_squared();
            // Whoever leans on a wall needn't look for a step there 120 times a second.
            let same = |[a, b]: [Vec3; 2]| a.distance(start) < 1e-4 && b.distance(way) < 1e-4;
            if got(at) < 0.95 && !self.no_step.is_some_and(same) {
                self.no_step = Some([start, way]);
                // Up, on, and down again: a step.
                let lift = Vec3::Y * CLIMB;
                let part = touch.sweep_few(near, few, &body(), middle(start), lift, 0.0).map_or(1.0, |h| h.part);
                let raised = start + lift * (part - SKIN / CLIMB).max(0.0);
                let over = self.along(touch, near, few, raised, way, 1.0);
                let down = raised.y - start.y + 0.02;
                if got(at) < 0.05 {
                    let below = self.ground_below(touch, near, few, over, down);
                    let room = below.map(|(_, h, _)| self.headroom(touch, near, few, over.with_y(h.point.y)));
                    let first = touch.sweep_few(near, few, &body(), middle(start), Vec3::new(way.x, up, way.z), 0.0);
                    eprintln!("STEP start {start:?} way {way:?} up {up} face {face:?} got(at) {} first {:?} | lift {part} got(over) {} over {over:?} down {down} below {:?} room {room:?}", got(at), first.map(|h| (h.part, h.normal, h.point)), got(over), below.map(|(f, h, n)| (f, h.point, h.normal, n)));
                }
                if got(over) > got(at) + 0.01
                    && let Some((far, hit, _)) = self.ground_below(touch, near, few, over, down)
                    && hit.point.y - start.y < CLIMB + 0.02
                    && self.headroom(touch, near, few, over.with_y(hit.point.y))
                {
                    at = over - Vec3::Y * (far - SKIN).max(0.0);
                    self.no_step = None;
                }
            }
        }
        // It stays on the ground where that falls away, and lets go at a real edge.
        match self.ground_below(touch, near, few, at, CLIMB) {
            Some((far, hit, face)) => {
                if (far - SKIN).abs() > 1e-4 {
                    at.y -= far - SKIN;
                }
                self.stand(face, &hit);
            }
            None => self.ground = None,
        }
        // What isn't the slope of the ground is a step: the eyes take a moment.
        let most = self.lag.abs().max(CLIMB);
        self.lag = (self.lag - (at.y - start.y - up)).clamp(-most, most);
        let held = self.ground.is_some_and(|g| g.distance(face) < 1e-5);
        self.nowhere = (held && at.distance(start) < 1e-5).then_some((now, pages));
        if self.nowhere.is_some() {
            at = start;
        }
        self.feet = at;
        if way != Vec3::ZERO {
            // Running against a wall uses up the speed.
            let real = (at - start).with_y(0.0) / (STEP * slower);
            self.velocity = real.clamp_length_max(v.length());
        }
    }

    /// Slides along walls, which count as upright however they lean, so that nobody is
    /// pushed up them. A wall is what is steeper than `level`: held up for a step, it may
    /// not roll over an edge that is higher still.
    fn along(
        &self,
        touch: &Touch,
        near: &[Near],
        few: &Few,
        from: Vec3,
        way: Vec3,
        level: f32,
    ) -> Vec3 {
        let (mut at, mut left) = (from, way);
        let mut walls = [Vec3::ZERO; 4];
        for n in 0..walls.len() {
            let Some(hit) = touch.sweep_few(near, few, &body(), middle(at), left, 0.0) else {
                return at + left;
            };
            let into = -left.dot(hit.normal);
            let part = (hit.part - SKIN / into.max(1e-6)).max(0.0);
            at += left * part;
            left *= 1.0 - part;
            let flat = hit.normal.with_y(0.0).normalize_or_zero();
            // What leans over it pushes it down: so it comes out from under low eaves.
            let steep = (-0.02..level).contains(&hit.normal.y) && flat != Vec3::ZERO;
            walls[n] = if steep { flat } else { hit.normal };
            left = crate::slide::along(left, &walls[..=n]);
            if steep && left.dot(hit.normal) < 0.0 {
                // The ground's rise would take it into what leans over it.
                left.y = left.y.min(0.0);
            }
            if left.dot(way) <= 1e-9 || left.length_squared() < 1e-12 {
                return at;
            }
        }
        at
    }

    fn fly(&mut self, touch: &Touch, near: &[Near], mut v: Vec3) {
        let start = self.feet;
        let m = touch.slide(near, &body(), middle(start), v * STEP);
        self.feet = start + (m.to - middle(start));
        // It may tremble between two sides, so not only standing still counts.
        self.wedged += STEP;
        if self.feet.distance(self.hangs) > 0.05 {
            (self.wedged, self.hangs) = (0.0, self.feet);
        }
        if v.y <= 0.0
            && let Some((far, hit, face)) = self.ground_below(touch, near, &Few::ELSEWHERE, self.feet, 0.02)
        {
            self.feet.y -= far - SKIN;
            self.stand(face, &hit);
            v.y = 0.0;
        } else if let Some((kind, normal)) = m.touched {
            // Off ceilings, and down slopes too steep to stand on.
            v -= normal * v.dot(normal).min(0.0);
            if self.wedged > WEDGED {
                (self.ground, self.kind) = (Some(Vec3::Y), kind);
                self.pit = Some(self.feet);
                v = Vec3::ZERO;
            }
        }
        self.velocity = v;
    }
}
