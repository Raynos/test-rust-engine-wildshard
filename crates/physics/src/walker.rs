//! Somebody on foot: a capsule with gravity, on the shapes of [`Touch`].
//!
//! It moves in steps of a fixed length, and what is shown lies between the last two, so it
//! goes the same way and as smoothly at any number of pictures a second.

use crate::body::{Body, Hit};
use crate::carry::{Carried, On, Ride};
use crate::climb::{Climb, Climbing, How, Leads};
use crate::free::{Found, LEGS, PASSES, Quest, Sure, Way};
use crate::glide::Glide;
use crate::ladder::Comes;
use crate::open::Question;
use crate::pool::{Here, Near, Touch};
use crate::rails::leads_past;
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
pub(crate) const JUMP: f32 = 7.6;
const JUMPS: u8 = 2;
/// Metres per second falling at most.
const FALL: f32 = 60.0;
/// What it climbs without a jump, and how far down it stays on the ground.
pub(crate) const CLIMB: f32 = 0.5;
/// Cosine of the steepest slope it can stand on, 50 degrees, where a zone says nothing else: `Pages::stands`.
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
/// Room that a step up must leave above the head: else it gets in where it can't get out.
const HEADROOM: f32 = 0.08;
/// Put back this near to where it was put back before is the same place, in metres.
const AGAIN: f32 = 3.0;
/// Put back to the same place so many times on end, and falling once more, they go to an older one: that place lets nobody stay.
const OFTEN: u32 = 2;
/// Older places to go back to are so many metres apart.
const HOMES: f32 = 8.0;
/// Whoever was put back and stands nowhere for so many seconds hangs, and goes to an older place too.
const LETS_STAND: f32 = 2.0;
/// Whoever has no ground to go to waits so many seconds for some to arrive, and then falls again if they press a key.
const NO_GROUND: f32 = 2.0;
/// The same if a piece is known to be missing where there may be some. What couldn't be had is asked for again after 5 s.
const MISSING: f32 = 6.0;
/// Whoever has found no real ground for so many seconds, within so many metres, bobs up and down between rocks.
const BOBS: (f32, f32) = (10.0, 5.0);
/// Whoever stays within so many metres gets nowhere. After so many seconds of trying it is looked at whether anything
/// leads out of there, and after so many more they are led out if nothing does.
const STAYS: f32 = 4.0;
const SWIMS: f32 = 2.2;
const ASKS: f32 = 1.0;
const HOLDS: f32 = 2.0;
/// The same if something seems to lead out: seconds for which something stopped them, on at least so many of eight sides.
/// First only a way that is easy still counts as one, then none. Whoever tried only half of the sides often walks off by
/// one of the others a moment later.
const STOPPED: [f32; 2] = [1.5, 5.0];
const SIDES: [u32; 2] = [5, 6];
/// On so many of them it begins to look like that, and an easy way is looked for already.
const SOME_SIDES: u32 = 2;
/// It counts as a side on which they are stopped after so many seconds on end.
const PRESSES: f32 = 0.2;
/// Within so many metres, for so many seconds, stopped on so many sides: there is no room like that. Something
/// holds them, wherever a way seems to lead.
const PINS: f32 = 0.2;
const PINNED: f32 = 2.0;
const PINNED_ON: u32 = 4;
/// Every so many seconds it is looked whether they are where the way out can be got on, and after so many times in vain
/// another one is looked for from where they are.
const SETS_OUT: f32 = 0.1;
const MISSES: u8 = 12;
/// So many of their last crumbs, by which they may get on it, are looked at each time.
const CRUMBS_BACK: usize = 3;
/// Such a look may take a few steps. Whoever is so many metres from where it began by then is asked about anew.
const MOVED: f32 = 0.1;
/// Steps on the way out in which somebody stands still at most, in all, while it is asked whether it has shut. That is a quarter of
/// a second. Then they have their keys again.
const STANDS_STILL: u8 = 30;
/// Cosine of a turn from one step to the next that only another key makes, and no turn of the head.
const OTHER_KEY: f32 = 0.87;
/// Led out so often within so many metres, and held again, nothing leads out of there.
const LEADS: u8 = 3;
const NEAR: f32 = 8.0;
/// Metres between the crumbs that mark the way they came, and as many of those as they go back if nothing leads out.
const CRUMB: f32 = 0.5;
const BACK: f32 = 5.0;
/// Whoever falls so far, or farther, doesn't get back up by themselves. If nothing leads out where they land, they go back to
/// where they stood before, as long as they are within `PIT` metres of where they landed.
const FELL: f32 = 4.0;
/// Only who is in the air for longer than that falls.
const FALLS: f32 = 0.5;
const PIT: f32 = 12.0;
/// Of who comes in through the back of a surface, or up a step, so much fits everywhere on that way. A door doesn't let
/// it through.
const THIN: Body = Body::capsule(0.12, 0.9).on_foot();
/// So often it may be found in a pit until it goes back to where it came from without a way.
const SHUT: u8 = 3;
/// Whoever hasn't stood on anything for so many seconds, and got nowhere, isn't in a jump.
const AIRBORNE: f32 = 2.0;
/// They are stopped if they get less than this part of their way. Each second in which they get on takes so much off
/// those in which they were stopped.
const GETS: f32 = 0.4;
const EASES: f32 = 0.5;
/// Metres a second on the way out: up, and on the level and down. And how soon it gets faster.
const LED: [f32; 2] = [2.5, 4.0];
const LED_HASTE: f32 = 12.0;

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
    /// Times it was led out of where it was held, by a way that a body fits through.
    pub led: u32,
}

/// How long somebody has got nowhere, and what is known of a way out.
#[derive(Clone, Copy, Debug, Default)]
struct Bound {
    /// Where they came to be held.
    post: Vec3,
    /// Seconds of trying, those in which something stopped them, and the sides on which it did, as bits.
    tries: f32,
    stopped: f32,
    sides: u8,
    /// Seconds since they last stood on something.
    air: f32,
    /// The side on which something stops them now, and for how many seconds.
    onto: u8,
    stops: f32,
    /// Where they haven't got away from at all, for how many seconds, and on which sides they were stopped there.
    pin: Vec3,
    pins: f32,
    pinned: u8,
    /// How often it was found in a pit there.
    shut: u8,
    /// Seconds since it was last looked whether they can set out, and how often they couldn't.
    waits: f32,
    /// So many places have been looked at this time for whether the way can be got on there.
    looked: u8,
    misses: u8,
    asks: Option<Asks>,
    /// The way they came, as far as it is known to be open.
    back: Option<Back>,
    /// What is asked for them now, and what came of it.
    quest: Option<Quest>,
    found: Found,
}

/// Whether they can get on the way out, as far as that is known.
#[derive(Clone, Copy, Debug)]
struct Asks {
    /// Where they were as it began.
    from: Vec3,
    question: Question,
    /// The place of the way that they would get on at.
    place: u8,
    /// Where they stood a moment ago, if they would go by way of that, and whether it is clear that they get there.
    crumb: Option<Vec3>,
    there: bool,
}

/// Whether the way they came is still open, asked crumb by crumb.
#[derive(Clone, Copy, Debug)]
struct Back {
    /// Where they were as it began, and how many crumbs there were then, up to which one.
    from: Vec3,
    crumbs: (u8, Vec3),
    /// So many of them, from the last one on, can be reached.
    open: u8,
    question: Option<Question>,
}

/// What becomes of somebody on the way out while something seems to stand in it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Leg {
    Goes,
    /// They stand still until it is known.
    Waits,
    /// They have their keys again.
    Ends,
}

/// On the way out.
#[derive(Clone, Copy, Debug)]
struct Led {
    way: Way,
    /// Where they set out to it.
    from: Vec3,
    /// The place that comes next, and metres a second.
    next: u8,
    speed: f32,
    /// It is the way they came.
    back: bool,
    /// Whether this leg is still open, once something seemed to stand in it.
    question: Option<Question>,
    /// So many steps they have stood still for that, on all legs, and the way they pressed in the last of them.
    waited: u8,
    presses: Option<Vec3>,
}

/// The way they came, without its loops.
#[derive(Clone, Copy, Debug, Default)]
struct Crumbs {
    feet: [Vec3; LEGS],
    count: u8,
    /// All of it: it begins where they began.
    whole: bool,
}
impl Crumbs {
    fn all(&self) -> &[Vec3] {
        &self.feet[..usize::from(self.count)]
    }
    fn drop(&mut self, at: Vec3) {
        if self.all().last().is_some_and(|p| p.distance_squared(at) < CRUMB * CRUMB) {
            return;
        }
        if let Some(k) = self.all().iter().position(|p| p.distance_squared(at) < CRUMB * CRUMB) {
            self.count = k as u8 + 1;
            return;
        }
        if usize::from(self.count) == LEGS {
            self.feet.copy_within(1.., 0);
            self.count -= 1;
            self.whole = false;
        }
        self.feet[usize::from(self.count)] = at;
        self.count += 1;
    }
}

/// They found no ground to be put back onto, and wait where they began.
#[derive(Clone, Copy, Debug)]
struct NoGround {
    /// Where they were when they were put back.
    at: Vec3,
    /// `Touch` had changed so many times then.
    changes: u32,
    secs: f32,
    /// On this way a piece is missing, and there may be ground: `Below::Unknown`.
    looks: Option<[Vec3; 3]>,
    /// They don't wait any longer.
    falls: bool,
}

/// Whoever gets no real ground under them where they were put back to.
#[derive(Clone, Copy, Debug)]
struct Hung {
    at: Vec3,
    secs: f32,
    /// How long they have stood on something without a break, if not firmly.
    stands: f32,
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
    /// Where it stood firmly before that, some way apart, the latest first.
    homes: [Option<Vec3>; 4],
    /// Its ground is only what holds it wedged.
    propped: bool,
    /// Since it was put back here, it hasn't stood on real ground or left.
    hung: Option<Hung>,
    /// Where it was when it last had real ground, or came on from there, and for how many seconds it hasn't had any since.
    bobs: (Vec3, f32),
    /// The eyes are this much away from where they should be, after a step.
    lag: f32,
    lag_before: f32,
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
    /// Nothing was found to put them back onto.
    no_ground: Option<NoGround>,
    blown: Blown,
    glide: Glide,
    climb: Climb,
    swim: Swim,
    carried: Carried,
    bound: Bound,
    led: Option<Led>,
    /// Where they were last led out from, and how many times on end that was near there.
    left: Option<(Vec3, u8)>,
    crumbs: Crumbs,
    /// It has fallen since it last stood firmly, and hasn't only climbed down or ridden.
    fell: bool,
    /// Where it stood before its last deep fall, and where it stood first after that.
    brink: Option<[Vec3; 2]>,
    pub counts: Counts,
}

pub(crate) fn body() -> Body {
    Body::capsule(RADIUS, TALL)
}
pub(crate) fn middle(feet: Vec3) -> Vec3 {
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
    pub fn is_lost(&mut self, touch: Here, near: &[Near], falls: [bool; 2], feet: Vec3, stood: bool) -> bool {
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
        if touch.air.has_deep(near, feet) || touch.waters.level(near, feet).is_some_and(|w| w < feet.y) {
            return false;
        }
        let ball = Body::ball(RADIUS);
        let is_free = |far: f32| {
            let down = Vec3::Y * -far;
            touch.has(near, from, down, Vec3::splat(RADIUS)) && touch.sweep(near, &ball, from, down).is_none()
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
    high > 0.0 && touch.sweep(near, &ball, from + Vec3::Y * high, Vec3::Y * -high).is_some()
}

/// The highest ground at a place, from 100 m below it on.
fn top(touch: Here, near: &[Near], at: Vec3) -> Option<Vec3> {
    let above = Vec3::new(at.x, at.y + 1000.0, at.z);
    let hit = touch.sweep(near, &Body::ball(RADIUS), above, Vec3::Y * -1100.0);
    hit.map(|h| Vec3::new(above.x, h.point.y + 0.1, above.z))
}

/// Where somebody goes who has no firm place to go back to.
pub(crate) fn nearest(touch: Here, near: &[Near], at: Vec3, began: Vec3) -> Option<Vec3> {
    top(touch, near, at).or_else(|| beside(touch, near, began, 1.0, None))
}

/// The nearest ground round a place, `least` metres off or more, for whoever has no firm place to go back to: they fell
/// off an edge or into a hole before they ever stood firmly. `up`: no more than so much higher.
fn beside(touch: Here, near: &[Near], from: Vec3, least: f32, up: Option<f32>) -> Option<Vec3> {
    let ball = Body::ball(RADIUS);
    round(least).find_map(|(far, by)| {
        let high = up.unwrap_or(4.0 + far);
        stand_below(touch, near, &ball, from + by.with_y(high), high + 4.0 + far)
    })
}

/// Eight places on each ring round one, the first ring `least` metres off and each next one twice as far, up to 64 m.
fn round(least: f32) -> impl Iterator<Item = (f32, Vec3)> {
    let rings = std::iter::successors(Some(least), |far| Some(far * 2.0)).take_while(|far| *far <= 64.0);
    rings.flat_map(|far| {
        (0..8).map(move |side| {
            let (s, c) = (side as f32 * std::f32::consts::FRAC_PI_4).sin_cos();
            (far, Vec3::new(c * far, 0.0, s * far))
        })
    })
}

/// Where somebody can stand under a place, at most `deep` metres down.
fn stand_below(touch: Here, near: &[Near], ball: &Body, above: Vec3, deep: f32) -> Option<Vec3> {
    let hit = touch.sweep(near, ball, above, Vec3::Y * -deep)?;
    stand_on(touch, near, above, &hit)
}

/// Whether what was touched under a place is something to stand on, and where that is.
fn stand_on(touch: Here, near: &[Near], above: Vec3, hit: &Hit) -> Option<Vec3> {
    let to = Vec3::new(above.x, hit.point.y + 0.1, above.z);
    let free = hit.part > 0.0 && hit.normal.y > touch.stands(near, to) && !touch.inside(near, middle(to));
    free.then_some(to)
}

/// What there is under a place.
enum Below {
    Ground(Vec3),
    Nothing,
    /// Not known yet. On this way, as `Touch::has` takes it, a piece is missing.
    Unknown([Vec3; 3]),
}

/// As `nearest`, but it says so if a piece is missing where that one looks before it finds anything, or over what it finds: else
/// somebody would come under an island or a cliff that is still on its way. Only where all of that is known and has no ground, it looks
/// further down: `far_below`.
fn nearest_known(touch: Here, near: &[Near], at: Vec3, began: Vec3) -> Below {
    let ball = Body::ball(RADIUS);
    let over = std::iter::once((at + Vec3::Y * 1000.0, 1100.0));
    let ways = over.chain(round(1.0).map(|(far, by)| (began + by.with_y(4.0 + far), 8.0 + 2.0 * far)));
    for (i, (above, deep)) in ways.enumerate() {
        let hit = touch.sweep(near, &ball, above, Vec3::Y * -deep);
        let needs = [above, Vec3::Y * -(deep * hit.map_or(1.0, |h| h.part)), Vec3::splat(RADIUS)];
        if !touch.has(near, needs[0], needs[1], needs[2]) {
            return Below::Unknown(needs);
        }
        // The first one is `top`, the others are `beside`.
        let to = hit.and_then(|h| if i == 0 { Some(above.with_y(h.point.y + 0.1)) } else { stand_on(touch, near, above, &h) });
        if let Some(to) = to {
            return Below::Ground(to);
        }
    }
    far_below(touch, near, began)
}

/// The ground under a place, however deep it lies: straight down first, then round it, as far as `beside` looks. That one looks
/// no deeper than 68 m, and whoever began higher over an island and ran off its edge found nothing.
/// A floor counts only if all that lies above it is here: else it may be the one under the real one.
fn far_below(touch: Here, near: &[Near], from: Vec3) -> Below {
    let ball = Body::ball(RADIUS);
    let above = middle(from);
    let Some(low) = touch.lowest(near).filter(|low| *low < above.y) else { return Below::Nothing };
    let down = Vec3::Y * -(above.y - low + 1.0);
    for by in std::iter::once(Vec3::ZERO).chain(round(1.0).map(|r| r.1)) {
        let above = above + by;
        let hit = touch.sweep(near, &ball, above, down);
        let needs = [above, down * hit.map_or(1.0, |h| h.part), Vec3::splat(RADIUS)];
        if !touch.has(near, needs[0], needs[1], needs[2]) {
            return Below::Unknown(needs);
        }
        if let Some(to) = hit.and_then(|h| stand_on(touch, near, above, &h)) {
            return Below::Ground(to);
        }
    }
    Below::Nothing
}

/// As high over the feet, m, the rest of a step's way goes over the lip.
const LIP: f32 = 0.05;
/// What is left of a step's way, as a part of it, that is worth a sweep of its own. Less shows as no jerk.
const LEFT: f32 = 0.12;

/// The next bit of a way up a step that Rapier's own step-up refuses, if there is one. Rapier's goes
/// straight up from where it stands by all that it may climb, then straight ahead. It refuses if the
/// riser leans out by a few millimetres, if a kerb stands before the step, under a lintel that a lower
/// step leaves room for, and where a shoulder brushes a wall or the next flight's riser. So this
/// goes back a little, up as far as there is room, ahead along what it brushes, and down. It counts
/// only if there is ground to stand on.
fn step_up(touch: Here, own: &Body, from: Vec3, level: Vec3, stands: f32) -> Option<Vec3> {
    let long = level.length();
    let ahead = level.try_normalize()?;
    let feel = |at, way| touch.feel(own, from, at, way);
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
        if n.y >= stands {
            let on = Vec3::new(to.x, from.y + high, to.z);
            if feel(on, Vec3::Y * HEADROOM).1.is_some() {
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
            if free && lands(to + aside).is_some_and(|(_, n)| n.y >= stands) {
                let aside = aside.clamp_length_max(long);
                return feel(from, aside).1.is_none().then_some(aside);
            }
        }
    }
    None
}

impl Led {
    fn new(way: Way, from: Vec3, next: u8, back: bool) -> Led {
        Led { way, from, next, speed: 0.0, back, question: None, waited: 0, presses: None }
    }

    /// `open`: whether the leg is, if that is known by now. Nobody stands still for longer than `STANDS_STILL`, nor for a single
    /// step after they press another key.
    fn goes_on(&mut self, open: Option<bool>, wish: Wish) -> Leg {
        if let Some(open) = open {
            self.presses = None;
            return if open { Leg::Goes } else { Leg::Ends };
        }
        let way = wish.way.with_y(0.0).normalize_or_zero();
        let before = self.presses.replace(way).unwrap_or(way);
        let other = wish.jump || way != Vec3::ZERO && way.dot(before) < OTHER_KEY;
        if other || self.waited >= STANDS_STILL {
            return Leg::Ends;
        }
        self.waited += 1;
        self.speed = 0.0;
        Leg::Waits
    }

    /// Up something it goes hand over hand.
    fn climbing(&self, feet: Vec3, heads: Vec3) -> Option<Climbing> {
        let left = &self.way.feet[usize::from(self.next)..usize::from(self.way.count)];
        let leg = *left.first()? - feet;
        if leg.y < 0.3 * leg.length() || leg.y < 0.05 {
            return None;
        }
        let aside = left.iter().map(|p| (*p - feet).with_y(0.0)).find(|p| p.length() > 0.2);
        Some(Climbing {
            how: How::Wall,
            part: 0.5,
            high: 2.0 * leg.y,
            speed: [self.speed, 0.0],
            into: aside.unwrap_or(heads).normalize_or(Vec3::Z),
            edge: [0.4, leg.y],
        })
    }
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
            homes: [None; 4],
            propped: false,
            hung: None,
            bobs: (feet, 0.0),
            lag: 0.0,
            lag_before: 0.0,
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
            bound: Bound { post: feet, ..Bound::default() },
            led: None,
            left: None,
            crumbs: Crumbs { whole: true, ..Crumbs::default() },
            fell: false,
            brink: None,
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
        self.climb.climbing(self.feet).or_else(|| self.led.and_then(|l| l.climbing(self.feet, self.heads)))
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
        self.homes = self.homes.map(|h| h.map(|p| p - by));
        self.hangs -= by;
        self.anchor -= by;
        self.pit = self.pit.map(|p| p - by);
        self.hung = self.hung.map(|h| Hung { at: h.at - by, ..h });
        self.bobs.0 -= by;
        self.brink = self.brink.map(|b| b.map(|p| p - by));
        self.trail = self.trail.map(|t| t.map(|p| p - by));
        self.began -= by;
        self.back = self.back.map(|(p, n)| (p - by, n));
        self.blown.shift(by);
        self.climb.shift(by);
        self.carried.shift(by);
        self.bound = Bound { post: self.bound.post - by, quest: None, found: Found::Looks, asks: None, back: None, ..self.bound };
        if let Some(l) = &mut self.led {
            l.question = None;
            l.way.feet.iter_mut().for_each(|p| *p -= by);
            l.from -= by;
        }
        self.crumbs.feet.iter_mut().for_each(|p| *p -= by);
        self.left = self.left.map(|(p, n)| (p - by, n));
        (self.nowhere, self.sure) = (None, None);
    }

    /// What `Touch::ready` wants to know before the next step: a place, how far round it, and
    /// how far down.
    pub fn needs(&self) -> (Vec3, f32, f32) {
        let falls = -self.velocity.y.min(0.0) * 0.1;
        (middle(self.feet), RADIUS + 1.0, 3.0 + falls)
    }

    /// The way on which it waits for a piece that may be ground: a place, a way from there and how far round it, as `Touch::plan_way`
    /// takes them. It need not lie right below, so nobody else would ask for it.
    pub fn looks_for(&self) -> Option<[Vec3; 3]> {
        self.no_ground.and_then(|n| n.looks)
    }

    /// It was put back to the same place again and again, or has no ground at all to go to.
    pub fn is_lost(&self) -> bool {
        self.no_ground.is_some() || self.back.is_some_and(|b| b.1 > 1)
    }
    /// All of it is here and has been looked at, and there is no ground far and wide.
    pub fn has_no_ground(&self) -> bool {
        self.no_ground.is_some_and(|n| n.looks.is_none())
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

    /// What it touches with. On a glider or in an air stream it flies: what holds only whoever is on foot lets it by.
    fn body(&self) -> Body {
        if self.glide.is_open() || self.blown.is_carried() {
            body()
        } else {
            body().on_foot()
        }
    }

    /// Whether there is no way out on any side, not even up a step.
    fn in_a_pit(&self, touch: Here, near: &[Near]) -> bool {
        let from = middle(self.feet) + Vec3::Y * CLIMB;
        (0..8).all(|k| {
            let a = k as f32 * std::f32::consts::FRAC_PI_4;
            let way = Vec3::new(a.cos(), 0.0, a.sin());
            touch.sweep(near, &self.body(), from, way).is_some()
        })
    }

    /// The least that ground may face up to be walked on.
    fn stands(&self, touch: Here, near: &[Near]) -> f32 {
        if self.pit.is_some() {
            SCRAMBLES
        } else {
            touch.stands(near, self.feet)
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
        let changes = touch.changes();
        if let Some(mut none) = self.no_ground.filter(|n| !n.falls) {
            let came = none.changes != changes;
            (none.changes, none.secs) = (changes, none.secs + STEP);
            // What arrives may be ground.
            if came && none.looks.is_some() {
                none.looks = match nearest_known(touch, near, none.at, self.began) {
                    Below::Ground(to) => return self.put_back(to),
                    Below::Unknown(needs) => Some(needs),
                    Below::Nothing => None,
                };
            }
            // If nothing does, whoever tries to get away falls again after a while, and may steer: held on, they would hang there
            // for ever. Whoever does nothing would only fall again and again. That they are lost is known all the same.
            let tries = wish.way != Vec3::ZERO || wish.jump || wish.holds;
            none.falls = tries && none.secs > if none.looks.is_some() { MISSING } else { NO_GROUND };
            self.no_ground = (!came || none.looks.is_some()).then_some(none);
            if self.no_ground.is_some() && !none.falls {
                self.hold();
                return;
            }
        }
        self.carried.wants = wish.way;
        self.carried.leads = (self.velocity * STEP + wish.way * 0.1).with_y(0.0);
        let own = self.body();
        if let Some(by) =
            (self.carried).along(touch, near, &own, middle(Vec3::ZERO), &mut self.feet)
        {
            self.velocity = by.turn(self.velocity);
            (self.anchor, self.hangs) = (by.of(self.anchor), by.of(self.hangs));
            self.pit = self.pit.map(|p| by.of(p));
            self.hung = self.hung.map(|h| Hung { at: by.of(h.at), ..h });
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
        let own = self.body();
        self.climb.takes(touch, near, &own, &who, STEP);
        if self.climb.is_held() {
            self.carried.lets_go();
        }
        let wants = [way, if wish.jump { Vec3::Y } else { Vec3::ZERO }];
        let Some(leads) = (self.climb).go(touch, near, &own, from, wants, STEP) else {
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

    fn is_below_water(&self, touch: Here, near: &[Near]) -> bool {
        let ends = touch.waters.column(near, self.feet);
        ends.is_some_and(|[low, _]| self.feet.y < low)
    }

    /// Glides without the key, until the ground or water.
    pub fn glides_alone(mut self) -> Self {
        self.glide.opens_alone();
        self
    }

    fn stride(&mut self, touch: Here, near: &[Near], wish: Wish) {
        if self.is_led(touch, near, wish) {
            return;
        }
        let from = self.feet;
        self.strides(touch, near, wish);
        self.tries_to_leave(touch, near, wish, from);
    }

    /// A step of the way out, if it is on one.
    fn is_led(&mut self, touch: Here, near: &[Near], wish: Wish) -> bool {
        let Some(mut led) = self.led.take() else {
            return false;
        };
        let to = led.way.feet[usize::from(led.next)];
        let left = to - self.feet;
        let ahead = left.normalize_or_zero();
        let most = if ahead.y > 0.1 { LED[0] } else { LED[1] };
        led.speed = (led.speed + LED_HASTE * STEP).min(most);
        let leg = left.clamp_length_max(led.speed * STEP);
        // Something else came in between, or they were pushed off it. The leg is asked for in one piece, as the way was
        // looked for: whoever comes out of a rock has sides of it in them on the way. That may take a few steps the first time.
        // After that only what moves is asked again.
        if !led.back && touch.sweep(near, &PASSES, middle(self.feet), leg).is_some() {
            let mut question = led.question.unwrap_or(Question::new(middle(led.from), middle(to)));
            let open = question.go(touch, near, &PASSES);
            led.question = Some(question);
            match led.goes_on(open, wish) {
                Leg::Goes => {}
                Leg::Waits => {
                    (self.velocity, self.ground) = (Vec3::ZERO, Some(Vec3::Y));
                    self.bound = Bound { post: self.feet, ..Bound::default() };
                    self.led = Some(led);
                    return true;
                }
                Leg::Ends => {
                    self.bound = Bound { post: self.feet, ..Bound::default() };
                    return false;
                }
            }
        }
        self.feet += leg;
        (self.velocity, self.ground, self.pit) = (leg / STEP, Some(Vec3::Y), None);
        (self.jumps, self.wedged, self.leans, self.stalled, self.tries) = (0, 0.0, 0.0, 0.0, 0);
        (self.anchor, self.hangs, self.nowhere) = (self.feet, self.feet, None);
        if left.length() < 0.005 {
            led.from = to;
            led.next += 1;
            led.question = None;
        }
        self.bound = Bound { post: self.feet, ..Bound::default() };
        if led.next < led.way.count {
            self.led = Some(led);
        } else {
            self.velocity = self.velocity.with_y(0.0);
        }
        true
    }

    fn is_pinned(&self) -> bool {
        self.bound.pins > PINNED && self.bound.pinned.count_ones() >= PINNED_ON
    }

    /// Asks for a way out, or goes on asking.
    fn asks(&mut self, touch: Here, near: &[Near], sure: Sure) -> Found {
        // What was found out for who was less sure of it holds all the same, if they can't leave.
        let more = |q: Quest| q.sure < sure || !q.pinned && self.is_pinned();
        // And if it is clear by now that they can't just walk away, nobody needs to know where jumps would lead.
        let too_much = |q: Quest| touch.scene.borrow().finder.walks_for(q);
        if self.bound.quest.is_none_or(|q| {
            more(q) && (self.bound.found == Found::Leaves || self.bound.found == Found::Looks && too_much(q))
        }) {
            let again = self.left.map_or(0, |l| l.1);
            let pinned = self.is_pinned();
            let hangs = self.bound.air > AIRBORNE;
            let quest = Quest { from: self.feet, sure, again, pinned, hangs, swims: self.swim != Swim::No };
            let found = if again < LEADS { Found::Looks } else { Found::Nothing(false) };
            (self.bound.quest, self.bound.found, self.bound.looked) = (Some(quest), found, 0);
            self.bound.asks = None;
        }
        if self.bound.found == Found::Looks
            && let Some(quest) = self.bound.quest
        {
            let mut finder = std::mem::take(&mut touch.scene.borrow_mut().finder);
            self.bound.found = finder.go(touch, near, quest);
            touch.scene.borrow_mut().finder = finder;
        }
        self.bound.found
    }

    /// It is in a pit: whether no way out was found, or not soon enough, so that it has to go back to where it came
    /// from in one jump.
    fn has_no_way(&mut self) -> bool {
        self.bound.shut += 1;
        matches!(self.bound.found, Found::Nothing(_)) || self.bound.shut > SHUT
    }

    /// Onto the way out, if it is known and they are where one gets on it. One question in each step.
    fn sets_out(&mut self, touch: Here, near: &[Near]) {
        let Found::Way(mut way) = self.bound.found else {
            return;
        };
        let count = usize::from(way.count);
        let here = self.feet;
        let begun = self
            .bound
            .asks
            .take()
            .filter(|a| a.from.distance(here) < MOVED);
        let Some(mut asks) = begun.or_else(|| self.next_place(&way)) else {
            return;
        };
        let Some(open) = asks.question.go(touch, near, &PASSES) else {
            self.bound.asks = Some(asks);
            return;
        };
        let place = usize::from(asks.place);
        let Some(crumb) = asks.crumb else {
            if open {
                self.gets_on(touch, near, &asks, way);
            }
            return;
        };
        let middles = [asks.question.from, asks.question.to].map(|p| p - middle(Vec3::ZERO));
        if !asks.there {
            // From where they stood a moment ago they get on at one of its first places, the farthest that they can.
            if open {
                let to = count.min(CRUMBS_BACK) - 1;
                let question = Question::new(middle(crumb), middle(way.feet[to]));
                self.bound.asks = Some(Asks {
                    question,
                    place: to as u8,
                    there: true,
                    ..asks
                });
            }
        } else if !open || leads_past(touch, near, &middles) {
            if place > 0 {
                let question = Question::new(middle(crumb), middle(way.feet[place - 1]));
                self.bound.asks = Some(Asks {
                    question,
                    place: asks.place - 1,
                    ..asks
                });
            }
        } else if place > 0 || count < LEGS {
            // It takes the place of the one before, or goes in front of all.
            if place == 0 {
                way.feet.copy_within(..count, 1);
                way.count += 1;
            }
            let place = place.max(1) - 1;
            way.feet[place] = crumb;
            self.gets_on(
                touch,
                near,
                &Asks {
                    place: place as u8,
                    ..asks
                },
                way,
            );
        }
    }
    /// What is asked next: whether they get to a place of the way from here, the last one first, and then to where they
    /// stood a moment ago.
    fn next_place(&mut self, way: &Way) -> Option<Asks> {
        let (k, count) = (usize::from(self.bound.looked), usize::from(way.count));
        self.bound.looked += 1;
        if k == count + CRUMBS_BACK {
            // They are somewhere else by now, and may come by again.
            (self.bound.misses, self.bound.looked) = (self.bound.misses + 1, 0);
            if self.bound.misses > MISSES {
                (self.bound.quest, self.bound.misses) = (None, 0);
            }
            return None;
        }
        let (place, crumb) = if k < count {
            (count - 1 - k, None)
        } else {
            let last = CRUMBS_BACK * usize::from(self.bound.misses % 2) + k - count;
            (0, Some(*self.crumbs.all().iter().rev().nth(last)?))
        };
        let to = crumb.unwrap_or(way.feet[place]);
        Some(Asks {
            from: self.feet,
            question: Question::new(middle(self.feet), middle(to)),
            place: place as u8,
            crumb,
            there: false,
        })
    }
    /// They set out to that place of it.
    fn gets_on(&mut self, touch: Here, near: &[Near], asks: &Asks, way: Way) {
        let to = way.feet[usize::from(asks.place)];
        if leads_past(touch, near, &[self.feet, to]) {
            return;
        }
        self.led = Some(Led::new(way, self.feet, asks.place, false));
        self.leaves();
        self.climb = Climb::default();
        self.counts.led += 1;
    }

    fn leaves(&mut self) {
        self.left = Some((self.feet, self.left.map_or(1, |l| l.1.saturating_add(1))));
    }

    /// Nothing leads out: back the way they came, as far as it is still open. They may have come in through a surface
    /// that stops nobody from behind. One question in each step, while they go on pressing.
    fn goes_back(&mut self, touch: Here, near: &[Near], surely: bool, room: bool) {
        // They began in there, or were put there.
        let within = self.crumbs.whole && self.crumbs.all().first().is_none_or(|p| p.distance(self.feet) < STAYS);
        if within && room {
            return;
        }
        if within && surely | self.left.is_some() {
            if let Some(to) = nearest(touch, near, self.feet, self.began)
                && to.distance(self.feet) > 1.0
                && !leads_past(touch, near, &[self.feet, to])
            {
                self.counts.rescued += 1;
                self.put_back(to);
            }
            return;
        }
        let crumbs = self.crumbs;
        let marks = (crumbs.count, crumbs.all().last().copied().unwrap_or(self.feet));
        let begun = self.bound.back.take();
        let begun = begun.filter(|b| b.crumbs == marks && b.from.distance(self.feet) < MOVED);
        let mut back = begun.unwrap_or(Back { from: self.feet, crumbs: marks, open: 0, question: None });
        let mut way = Way { feet: [Vec3::ZERO; LEGS], count: 0 };
        let (mut at, mut long) = (back.from, 0.0);
        for to in crumbs.all().iter().rev() {
            if long > BACK && (!room || at.distance(back.from) > NEAR) {
                break;
            }
            if way.count == back.open {
                if back.question.is_none() && leads_past(touch, near, &[at, *to]) {
                    return;
                }
                let mut question = back.question.take().unwrap_or(Question::new(middle(*to), middle(at)));
                match question.go(touch, near, &THIN) {
                    // It has shut behind them.
                    Some(false) => return,
                    Some(true) => back.open += 1,
                    None => back.question = Some(question),
                }
                self.bound.back = Some(back);
                return;
            }
            long += at.distance(*to);
            at = *to;
            way.feet[usize::from(way.count)] = at;
            way.count += 1;
        }
        // Out of a room, and not about in it.
        if at.distance(self.feet) > if room { NEAR } else { 1.0 } {
            self.led = Some(Led::new(way, self.feet, 0, true));
            self.leaves();
            self.climb = Climb::default();
            self.counts.freed += 1;
        }
    }

    /// After a step: whether they try to get away and don't. Then something leads them out.
    fn tries_to_leave(&mut self, touch: Here, near: &[Near], wish: Wish, from: Vec3) {
        let rides = self.blown.is_carried() || self.carried.is_on();
        if rides {
            self.crumbs = Crumbs::default();
        } else {
            self.crumbs.drop(self.feet);
        }
        self.left = self.left.filter(|l| l.0.distance(self.feet) < NEAR);
        let goes = rides || self.climb.climbing(self.feet).is_some() || self.glide.is_open();
        // Whoever swims about isn't held, however small the pool.
        let swum = self.swim != Swim::No && (self.feet - self.bound.post).with_y(0.0).length() > SWIMS;
        if goes || swum || self.feet.distance(self.bound.post) > STAYS {
            self.bound = Bound { post: self.feet, ..Bound::default() };
            return;
        }
        let Some(way) = wish.way.with_y(0.0).try_normalize() else {
            return;
        };
        self.bound.tries += STEP;
        self.bound.pins += STEP;
        if self.feet.distance(self.bound.pin) > PINS {
            (self.bound.pin, self.bound.pins, self.bound.pinned) = (self.feet, 0.0, 0);
        }
        if (self.feet - from).dot(way) < GETS * WALK * STEP {
            let turn = way.z.atan2(way.x) / std::f32::consts::FRAC_PI_4;
            self.bound.stopped += STEP;
            // Whoever only just turns there hasn't got going yet.
            let side = 1 << (turn.round().rem_euclid(8.0) as u32 % 8);
            self.bound.stops = if side == self.bound.onto { self.bound.stops + STEP } else { 0.0 };
            self.bound.onto = side;
            let side = if self.bound.stops > PRESSES { side } else { 0 };
            (self.bound.sides, self.bound.pinned) = (self.bound.sides | side, self.bound.pinned | side);
        } else {
            self.bound.stops = 0.0;
            self.bound.stopped -= EASES * STEP;
            if self.bound.stopped < 0.0 {
                (self.bound.stopped, self.bound.sides) = (0.0, 0);
            }
        }
        self.bound.air = if self.ground.is_some() { 0.0 } else { self.bound.air + STEP };
        // Whoever was led out already near here, or put back, has shown that they are held.
        let sooner = if self.left.is_some() { 0.5 } else { 1.0 };
        if self.bound.tries < ASKS * sooner {
            return;
        }
        let stopped = |k: usize| self.bound.stopped > STOPPED[k] * sooner && self.bound.sides.count_ones() >= SIDES[k];
        let surely = stopped(1);
        // Whoever is getting on just now, or falls, is left alone until something stops them again.
        let still = self.bound.stops > PRESSES && self.feet.distance(from) < 0.5 * WALK * STEP;
        let held = still && (stopped(0) || self.bound.shut > 1 || self.is_pinned());
        // Who swims may only be slow. It is looked for in time, and they set out once it is sure.
        let swims = self.swim != Swim::No;
        if swims && !stopped(0) {
            return;
        }
        let sure = if surely || swims {
            Sure::Yes
        } else if held || self.bound.sides.count_ones() >= SOME_SIDES {
            Sure::Nearly
        } else {
            Sure::No
        };
        // In a jump it isn't asked yet: it should begin where they stand.
        let jumps = self.ground.is_none() && self.swim == Swim::No && self.bound.air < AIRBORNE;
        let looks = self.bound.quest.is_some() && self.bound.found == Found::Looks;
        let known = self.bound.found;
        let found = if jumps && !looks { known } else { self.asks(touch, near, sure) };
        let first = self.bound.quest.is_some_and(|q| q.sure == Sure::No);
        if swims && !surely || !held && !(first && still && self.bound.tries > HOLDS) {
            return;
        }
        // What was only just found is gone in the next step, so that none does both.
        if found != known {
            return;
        }
        // Not in every step, and never much in one. What has begun goes on.
        if self.bound.looked == 0 && self.bound.back.is_none() {
            self.bound.waits += STEP;
            if self.bound.waits < SETS_OUT {
                return;
            }
            self.bound.waits = 0.0;
        }
        match found {
            Found::Way(_) => self.sets_out(touch, near),
            Found::Nothing(room) if held => {
                // A closed pit is let alone like any room, but not for whoever fell into it: from above it has a way in.
                let fell = self.brink.filter(|[from, to]| room && to.distance(self.feet) < PIT && !leads_past(touch, near, &[self.feet, *from]));
                if let Some([from, _]) = fell {
                    self.counts.rescued += 1;
                    self.put_back(from);
                    return;
                }
                self.goes_back(touch, near, surely && !room, room);
            }
            _ => {}
        }
    }

    fn strides(&mut self, touch: Here, near: &[Near], wish: Wish) {
        if self.climbs(touch, near, wish) {
            // Who holds on doesn't fall any longer.
            self.drops = Drops::default();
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
        if self.ground.is_some_and(|face| face.y < touch.stands(near, self.feet)) {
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
        if self.swim.is_under() == Some(true) && deep.is_none() && self.is_below_water(touch, near) {
            // Out of a sea at its lower end.
            self.glide.opens_alone();
        }
        if (self.blown).blow(&touch.air, near, self.feet, &mut blown, wish.way, goes) {
            self.ground = None;
            self.glide.fold();
            // A river in the sea carries a swimmer.
            self.swim = Swim::carried(deep);
            if self.swim != Swim::No {
                self.blown.swims_off(blown, wish.way + Vec3::Y * wish.up);
            }
            // It may jump once more when the air lets go.
            (self.jumps, self.wedged, self.leans) = (1, 0.0, 0.0);
            let own = self.body();
            if (self.blown).is_through(touch, near, &own, middle(self.feet)) {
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
            self.motion(touch, near, v, Some(face));
            let moved = [want * STEP, self.feet - start];
            let on = self.carried.on();
            let own = self.body();
            if self
                .climb
                .push(touch, near, &own, self.feet, moved, None, on, STEP)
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
                        && let Some(back) = self.came_from(touch, near)
                        && self.has_no_way()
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
            let own = self.body();
            if self.ground.is_none()
                && (self.climb).push(touch, near, &own, self.feet, moved, rises, None, STEP)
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
                if let Some(back) = self.came_from(touch, near)
                    && (self.in_a_pit(touch, near) || touch.inside(near, middle(self.feet)))
                    && self.has_no_way()
                {
                    self.backtrack(back);
                    return;
                }
            }
        }
        if self.ground.is_some() {
            self.no_ground = None;
            self.fell |= self.drops.secs > FALLS;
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
                && !self.blown.is_no_home(&touch.air, near, self.feet)
            {
                if !self.propped {
                    if let Some(from) = self.firm.filter(|f| self.fell && f.y - self.feet.y > FELL) {
                        // A step back from the edge, if they came along there.
                        let before = self.trail.iter().flatten().find(|p| (0.5..2.5).contains(&p.distance(from)) && (p.y - from.y).abs() < 1.0);
                        self.brink = Some([before.copied().unwrap_or(from), self.feet]);
                    }
                    self.fell = false;
                    self.firm = Some(self.feet);
                    if self.homes[0].is_none_or(|p| p.distance(self.feet) > HOMES) {
                        self.homes.rotate_right(1);
                        self.homes[0] = Some(self.feet);
                    }
                    // Away from there, it is no longer the same fall.
                    self.back = self.back.filter(|b| b.0.distance(self.feet) < AGAIN);
                }
                if self.trail[0].is_none_or(|p| p.distance(self.feet) > 1.5) {
                    self.trail = [Some(self.feet), self.trail[0]];
                }
            }
        }
        let falls = self.ground.is_none() && !swims && !self.blown.is_carried() && !self.carried.is_on();
        // Held by what they were put back into, they don't fall, and nothing below would ever help them.
        // Wedged between two walls they stand for a moment now and then, and that is no standing. Whoever fell in there by
        // themselves gets longer, since many can still wriggle out.
        let stands = self.ground.is_some() && !self.propped;
        // On a glider, in water, in an air stream or on something that moves.
        let borne = self.glide.is_open() || !falls && self.ground.is_none();
        let free = borne || stands && self.settled;
        // As long as a key is down they are still trying by themselves, and the clocks stand still.
        let step = if self.steers || wish.jump || wish.holds { 0.0 } else { STEP };
        self.hung = self.hung.filter(|h| !free && h.stands < HANGS && h.at.distance(self.feet) < 1.0).map(|h| Hung {
            secs: h.secs + step,
            stands: if stands { h.stands + STEP } else { 0.0 },
            ..h
        });
        self.bobs = if stands || borne || self.bobs.0.distance(self.feet) > BOBS.1 { (self.feet, 0.0) } else { (self.bobs.0, self.bobs.1 + step) };
        let bobs = self.bobs.1 > BOBS.0;
        if bobs || self.hung.is_some_and(|h| h.secs > LETS_STAND) {
            // The last place first, unless it was just that place, or they have been put back there before.
            let tried = |f: Vec3| f.distance(self.feet) < 1.0 || self.back.is_some_and(|b| b.0.distance(f) < 1.0);
            let older = !bobs || self.firm.is_none_or(tried);
            if older && !self.goes_further_back() {
                // Beside it then, further off each time, and not on top of whatever is over them.
                let least = 2.0_f32.powi(self.back.map_or(0, |b| b.1.min(5)) as i32);
                let from = self.firm.unwrap_or(self.began);
                let to = beside(touch, near, from, least, Some(2.0)).or_else(|| beside(touch, near, self.began, 1.0, Some(2.0)));
                if let Some(to) = to {
                    self.counts.rescued += 1;
                    self.firm = Some(to);
                    self.put_back(to);
                } else {
                    // There is nothing. They stay where they are, and it is looked again later.
                    (self.bobs, self.hung) = ((self.feet, 0.0), None);
                }
                return;
            }
            self.rescue(touch, near);
            return;
        }
        if touch
            .lowest(near)
            .is_some_and(|low| self.feet.y < low - LOST)
            || touch.air.is_deep(near, self.feet)
            || self.drops.is_lost(touch, near, [falls, self.glide.is_open()], self.feet, self.firm.is_some())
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
            homes: self.homes,
            began: self.began,
            back: self.back,
            crumbs: self.crumbs,
            left: Some((back, self.left.map_or(1, |l| l.1.saturating_add(1)))),
            ..Self::new(back + Vec3::Y * EYES, Vec3::ZERO)
        };
    }

    /// Where they came from, if what holds only whoever is on foot doesn't stand between.
    fn came_from(&self, touch: Here, near: &[Near]) -> Option<Vec3> {
        self.trail[1].filter(|to| !leads_past(touch, near, &[self.feet, *to]))
    }

    /// Back to the last firm ground, or to whatever is on top here.
    fn rescue(&mut self, touch: Here, near: &[Near]) {
        self.counts.rescued += 1;
        let times = |to: Vec3| self.back.filter(|b| b.0.distance(to) < AGAIN).map_or(0, |b| b.1);
        let often = self.firm.map_or(0, times);
        if often >= OFTEN && !self.goes_further_back() && often >= 2 * OFTEN {
            // No older one is known, as after a page was loaded anew: then as for somebody who never stood firmly.
            self.firm = None;
        }
        let mut looks = None;
        let at = self.feet;
        let known = || match nearest_known(touch, near, at, self.began) {
            Below::Ground(to) => Some(to),
            Below::Unknown(needs) => {
                looks = Some(needs);
                None
            }
            Below::Nothing => None,
        };
        let found = self.firm.or_else(known);
        match found {
            Some(to) if self.firm.is_none() && self.back.is_some_and(|b| b.1 >= OFTEN && b.0.distance(to) < AGAIN) => self.put_back(self.began),
            Some(to) => self.put_back(to),
            None => {
                // Nothing to stand on far and wide.
                self.put_back(self.began);
                self.no_ground = Some(NoGround { at, changes: touch.changes(), secs: 0.0, looks, falls: false });
            }
        }
    }

    /// From now on an older place is the one to go back to, if there is one.
    fn goes_further_back(&mut self) -> bool {
        let from = self.firm.or(self.back.map(|b| b.0));
        while let Some(home) = self.homes[0].take() {
            self.homes.rotate_left(1);
            if from.is_none_or(|f| f.distance(home) > AGAIN) {
                self.firm = Some(home);
                return true;
            }
        }
        false
    }

    fn put_back(&mut self, to: Vec3) {
        let same = self.back.filter(|b| b.0.distance(to) < AGAIN);
        *self = Self {
            feet: to,
            before: to,
            counts: self.counts,
            firm: self.firm,
            homes: self.homes,
            hung: Some(Hung { at: to, secs: 0.0, stands: 0.0 }),
            began: self.began,
            back: Some((to, same.map_or(1, |b| b.1 + 1))),
            ..Self::new(to + Vec3::Y * EYES, Vec3::ZERO)
        };
    }

    /// Among rocks the way down onto the ground may end a little inside the next stone. Whether there is room beside that,
    /// `out` from here, and nothing on the way to it from `start`. Held back instead, they would stand there for ever.
    fn has_room_beside(&self, touch: Here, near: &[Near], start: Vec3, out: Vec3) -> bool {
        let beside = self.feet + out;
        self.ground.is_some()
            && out.length() < RADIUS * 0.5
            && (touch.sweep(near, &self.body(), middle(start), beside - start)).is_none_or(|h| h.part > 0.99)
            && touch.out_of(near, &self.body(), middle(beside)).length() < 0.005
    }

    fn motion(&mut self, touch: Here, near: &[Near], mut velocity: Vec3, face: Option<Vec3>) {
        let start = self.feet;
        let now = ([start, velocity, face.unwrap_or_default()], touch.changes());
        if self.nowhere == Some(now) {
            self.velocity = Vec3::ZERO;
            return;
        }
        let (under, propped) = (self.carried.under.take(), self.propped);
        let slope = self.stands(touch, near);
        let stands = touch.stands(near, start);
        let angle = slope.acos();
        let mut way = velocity * STEP;
        if let Some(n) = face {
            // Walk speed is measured on the map, including on a ramp.
            way.y = -n.dot(way) / n.y.max(slope);
            if n.y < stands {
                way = way.clamp_length_max(velocity.length() * STEP);
            }
        }
        let kcc = KinematicCharacterController {
            offset: Absolute(SKIN),
            // Once the tread carries us, let Rapier round its lip under a low ceiling.
            max_slope_climb_angle: if face.is_some()
                && !self.settled
                && touch
                    .sweep(near, &self.body(), middle(start), Vec3::Y * CLIMB)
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
        let centre = middle(start);
        let level = way.with_y(0.0);
        let mut movement = touch.control(near, &self.body(), centre, way, &kcc, &mut |_| {});
        // Where the ground goes down, if only by some micrometres on a floor whose normal is a hair short of 1, Rapier
        // may take the way for slipping, and give none at all. Then it goes level, if nothing else is in the way, and
        // the snap brings it down.
        let part = |to: Vec3| (to - centre).dot(level) / level.length_squared();
        if face.is_some() && level != Vec3::ZERO {
            // Who brushes a post slides past it. But there it may meet the floor as well, and end. Then the same from a hair
            // above the floor.
            let floor = movement.touched.is_some_and(|(_, n)| n.y > 0.9999);
            let ends = floor && part(movement.to) < 0.5;
            if ends || way.y < 0.0 && part(movement.to) < 0.01 {
                let over = Vec3::Y * if ends { 2.0 * SKIN } else { 0.0 };
                let least = if ends { part(movement.to) + 0.1 } else { 0.5 };
                let other = touch.control(near, &self.body(), centre + over, level, &kcc, &mut |_| {});
                if part(other.to) > least {
                    movement = other;
                }
            }
        }
        self.feet = start + (movement.to - centre);
        if face.is_some()
            && let Some((_, wall)) = movement.touched
            && self.feet.y < start.y + way.y.max(0.0) + 0.02
            && (self.feet - start).dot(level) < 0.5 * level.length_squared()
            && let Some(way) = step_up(touch, &self.body(), centre, level, stands).or_else(|| {
                // Pressed against a wall as well, it steps up along that.
                let wall = wall.with_y(0.0).try_normalize()?;
                let along = level - wall * level.dot(wall).min(0.0);
                let most = 0.01 * level.length_squared();
                (along.length_squared() > most).then(|| step_up(touch, &self.body(), centre, along, stands))?
            })
        {
            self.feet = start + way;
        }
        if face.is_some()
            && self.feet.y > start.y + way.y + 0.05
            && touch
                .sweep(near, &self.body(), middle(self.feet), Vec3::Y * HEADROOM)
                .is_some()
        {
            self.feet = start;
        }
        // Up a riser and round its lip Rapier gives only a part of the way ahead, or none, and whoever goes up a flight
        // would jerk at each step. The rest comes on top of it, over the lip, and the ground below takes them down again.
        // One sweep: a second whole move costs as much as the first.
        let mut short = None;
        let left = level - (self.feet - start).with_y(0.0);
        let part = left.dot(level) / level.length_squared();
        if face.is_some() && self.feet.y > start.y + way.y + 0.002 && part > LEFT && part <= 1.0 {
            let from = middle(self.feet) + Vec3::Y * LIP;
            let free = match touch.sweep(near, &self.body(), from, left) {
                Some(h) => h.part - SKIN / left.length(),
                None => 1.0,
            };
            if free > 0.0 {
                short = Some(self.feet);
                self.feet += left * free + Vec3::Y * LIP;
            }
        }
        let down = if face.is_some() { CLIMB } else { 0.01 };
        let fall = velocity.y;
        let out = loop {
            self.ground = None;
            self.by_mover |= self.carried.awake;
            if velocity.y <= 0.
                && let Some(h) = touch.ground(middle(self.feet), down)
                && h.normal.y > 0.02
                && let support = if h.normal.y > 0.99999 {
                    h.normal
                } else {
                    touch.support(h.point, h.normal)
                }
                && support.y >= slope
            {
                self.ground = Some(support);
                // In a pit they may push themselves off what is far too steep to stand on.
                (self.by_mover, self.hops, self.propped) = (self.carried.awake, 0, support.y < stands);
                self.kind = h.kind;
                self.carried.under = h.on;
                self.settled = h.normal.dot(support) > 0.95 && support.y >= stands;
                self.feet.y -= h.part * down - SKIN / support.y;
                velocity.y = 0.;
            }
            let out = touch.out_of(near, &self.body(), middle(self.feet));
            // Over the lip there is no room or no ground: then only as far as the plain step went.
            let Some(at) = short.take() else { break out };
            if self.ground.is_some() && out.length_squared() <= 0.01 * 0.01 {
                break out;
            }
            (self.feet, velocity.y) = (at, fall);
        };
        // A snap or a newly loaded surface may overlap even without a
        // controller impact. Stop a correction from pushing us through
        // a thin wall if the previous position was already clear.
        let mut held = false;
        if out.length_squared() > 0.01 * 0.01
            && touch.out_of(near, &self.body(), middle(start)) == Vec3::ZERO
            && !(face.is_some() && self.has_room_beside(touch, near, start, out))
        {
            held = true;
            self.feet = start;
            (self.ground, self.propped) = (face, propped);
            self.carried.under = under;
        } else if out.length() <= RADIUS
            || (touch.still().sweep(near, &self.body(), middle(self.feet), out)).is_none()
            || touch.still().out_of(near, &self.body(), middle(self.feet)) == out
        {
            // Never out of a mover and through a wall. Out of what stands still they always come, if nothing that
            // moves has a share in it.
            let from = self.feet;
            self.feet += out;
            if out.length_squared() > 0.0001 {
                self.feet += touch.out_of(near, &self.body(), middle(self.feet));
                let own = self.body();
                if (self.carried).is_pressed(touch, near, &own, middle(self.feet)) {
                    self.feet = from + touch.still().out_of(near, &self.body(), middle(from));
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
                    // Held there, but not on firm ground: nobody is put back to such a place.
                    (self.kind, self.propped) = (kind, true);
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
                    velocity = Quat::from_rotation_y(TURNS * f32::from(self.hops)) * self.heads * WALK;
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::made::{self, HERE, block, floor, land};

    fn v(x: f32, y: f32, z: f32) -> Vec3 {
        Vec3::new(x, y, z)
    }
    fn way(list: &[Vec3]) -> Way {
        let mut way = Way { feet: [Vec3::ZERO; LEGS], count: list.len() as u8 };
        way.feet[..list.len()].copy_from_slice(list);
        way
    }
    /// Somebody who stands there.
    fn stands(feet: Vec3) -> Walker {
        let mut w = Walker::new(feet + Vec3::Y * EYES, Vec3::ZERO);
        w.ground = Some(Vec3::Y);
        w
    }
    fn presses(way: Vec3) -> Wish {
        Wish { way, ..Wish::default() }
    }
    fn led() -> Led {
        Led::new(way(&[Vec3::X, Vec3::X * 2.0]), Vec3::ZERO, 0, false)
    }

    #[test]
    fn nobody_stands_still_for_longer_than_a_quarter_of_a_second() {
        let mut led = led();
        // On two legs, with an answer in between: it counts in all.
        let mut waits = |n: u8| (0..n).all(|_| led.goes_on(None, presses(Vec3::X)) == Leg::Waits);
        assert!(waits(12));
        assert_eq!(led.goes_on(Some(true), presses(Vec3::X)), Leg::Goes);
        assert!((12..STANDS_STILL).all(|_| led.goes_on(None, presses(Vec3::X)) == Leg::Waits));
        assert_eq!(led.goes_on(None, presses(Vec3::X)), Leg::Ends);
        assert!(f32::from(STANDS_STILL) * STEP < 0.26);
    }

    #[test]
    fn another_key_ends_it_at_once() {
        let turned = |by: f32| Quat::from_rotation_y(by) * Vec3::X;
        let pressed = [presses(turned(std::f32::consts::FRAC_PI_4)), presses(Vec3::NEG_X), Wish { jump: true, ..presses(Vec3::X) }];
        for other in pressed {
            let mut led = led();
            assert_eq!([led.goes_on(None, presses(Vec3::X)), led.goes_on(None, other)], [Leg::Waits, Leg::Ends]);
        }
        // Whoever let go of all keys and presses one again too. To let go, or to look about, ends nothing.
        let mut led = led();
        assert_eq!([led.goes_on(None, presses(Vec3::ZERO)), led.goes_on(None, presses(Vec3::X))], [Leg::Waits, Leg::Ends]);
        let mut led = self::led();
        for i in 0..20 {
            assert_eq!(led.goes_on(None, presses(turned(i as f32 * 0.1))), Leg::Waits, "{i}");
        }
        assert_eq!(led.goes_on(None, presses(Vec3::ZERO)), Leg::Waits);
    }

    #[test]
    fn a_leg_that_shuts_lets_go_of_them() {
        let list = [floor(0.0), block(v(1.0, -0.5, -3.0), v(1.3, 4.0, 3.0))].concat();
        let t = land(&list, false);
        let mut w = stands(v(0.0, 0.0, 0.0));
        w.led = Some(Led::new(way(&[v(3.0, 0.0, 0.0)]), w.feet, 0, false));
        let steps = (0..240).take_while(|_| w.is_led(t.here(), &HERE, presses(Vec3::X))).count();
        assert!(steps < 240 && w.led.is_none(), "{steps}");
        assert!(w.feet.x < 1.0 - RADIUS + 0.02, "through the wall: {}", w.feet);
    }

    /// A lane whose one side is nothing but edges that they all but touch.
    fn lane(across: bool) -> Touch {
        let mut list = made::slats(0.9, 400);
        list.extend(floor(0.0));
        if across {
            list.extend(block(v(-3.0, -0.5, 0.4), v(3.0, 4.0, 0.6)));
        }
        land(&list, true)
    }

    #[test]
    fn past_many_edges_they_get_through() {
        let (t, x) = (lane(false), made::beside_slats(PASSES.radius));
        let mut w = stands(v(x, 0.0, -1.5));
        w.led = Some(Led::new(way(&[v(x, 0.0, 1.5)]), w.feet, 0, false));
        let steps = (0..600).take_while(|_| w.is_led(t.here(), &HERE, presses(Vec3::Z))).count();
        assert!(steps < 600 && w.led.is_none() && w.feet.z > 1.49, "{steps}: {}", w.feet);
    }

    #[test]
    fn the_way_back_is_asked_crumb_by_crumb() {
        for across in [false, true] {
            let (t, x) = (lane(across), made::beside_slats(THIN.radius));
            let mut w = stands(v(x, 0.0, 1.5));
            for (k, foot) in w.crumbs.feet.iter_mut().enumerate().take(7) {
                *foot = v(x, 0.0, -1.5 + 0.5 * k as f32);
            }
            w.crumbs.count = 7;
            let steps = (1..200).find(|_| {
                w.goes_back(t.here(), &HERE, false, false);
                w.led.is_some() || w.bound.back.is_none()
            });
            let steps = steps.expect("an end");
            // One crumb in a step at most, and a wall across the way lets nobody through.
            if across {
                assert!(w.led.is_none() && w.counts.freed == 0, "led through a wall");
            } else {
                assert!(steps > 6 && w.led.is_some_and(|l| l.back && l.way.count >= 6), "{steps}: {:?}", w.led);
            }
        }
    }
}
