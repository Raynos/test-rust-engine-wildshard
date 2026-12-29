//! What a bot is up to. It has a list of things to do, does one after the other, and thinks of new ones when there is
//! none left (see `day`). It never does more than push the keys: the body is the player's.

use crate::Rng;
use crate::body::Body;
use crate::data::{Ladder, Lift, PITCH, World};
use crate::day::{Day, PATIENCE, Places, Thing, Travels, off_by, opens, soonest};
use crate::finder::{Answer, Ask, Finder};
use crate::paths::{Found, Goal, Need, UP};
use crate::ways::What;
use client::camera::WorldPos;
use client::params::Choice;
use client::people::Me;
use client::who::Who;
use glam::Vec3;
use net::Stance;
use std::collections::VecDeque;
use std::sync::Arc;
use touch::{Mount, Touch, Wish};

/// Seconds in one place, while it wants to get on, that count as stuck.
pub const STUCK: f32 = 10.0;
/// After so many it gives up what it was about and goes back by where it came from, and again after as many more.
const TURNS: f32 = 6.0;
/// After so many it comes in anew elsewhere, as somebody would who loads the page again: once nobody can see it.
const LEAVES: f32 = STUCK;
/// Metres from where it was that count as getting on.
const GETS_ON: f32 = 2.0;
/// Metres from where it stood that are no longer standing: who waits walks up and down by not much more.
const STANDS: f32 = 1.5;
/// Whoever is further away than this from all people is seen by none of them.
const SEEN: f32 = 150.0;
/// Its last places, so many and so far apart, by which it goes back.
const TRAIL: usize = 14;
/// So often it asks in vain, where hardly any ground is, before it leaves.
const TRAPS: u8 = 2;
/// Seconds from one of these to the next, or they count as one: it may still be falling, or have just come in.
const APART_BY: f64 = 2.0;
/// Tries to get round something on its way after so many seconds, jumps, and asks for another way.
const DODGES: f32 = 0.8;
const JUMPS: f32 = 1.8;
const ASKS_ANEW: f32 = 3.0;
/// Somebody this near is waved at, for so long, and not again for a while. In metres and seconds.
pub const GREETS: f32 = 10.0;
const WAVES: f64 = 2.4;
const KNOWS: f64 = 120.0;
/// Whoever waits for longer walks to and fro on its last steps: so many, so far apart, at this part of its speed.
const PACES: f32 = 1.5;
const STEPS: usize = 8;
const APART: f32 = 0.8;
const SLOWLY: f32 = 0.4;
/// Seconds that it stands on a lift at most before that goes.
const EARLY: f64 = 6.0;
/// Nobody rides faster among people, in metres a second.
const RIDES: f32 = 22.0;
const BRAKES: f32 = 6.0;
/// Metres on foot before it gets on: then it faces the way it goes. Whoever starts to ride on a narrow place has to turn
/// there first, and that takes more room than there may be.
const RUNS_UP: f32 = 4.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Pace {
    /// This part of the walking speed.
    Walks(f32),
    Runs,
    Rides(&'static Mount),
}

/// One thing to do. All places are in the metres of the cell that it is in.
#[derive(Clone, Debug)]
pub(crate) enum Todo {
    Way(Goal, Pace, usize),
    Swim(f32),
    Along(Vec<Vec3>, Pace),
    /// Over the edge of the cell, through the gate on that side.
    Cross([i32; 2], Pace),
    Wait(f32, Option<Vec3>),
    /// With the others where people meet.
    Rest(f32),
    /// As near to there as one gets, and it is no matter how near that is.
    View(Goal, Pace, usize),
    Up(Ladder),
    Down(Ladder),
    /// A ride on this lift.
    Lift(usize),
    /// Until the lift is at a stop with enough time left to get on (then true), or off.
    At(usize, usize, f64, bool),
    /// Against this crate, wherever it is now.
    Push(usize),
    /// What it was about is done.
    Did(Thing),
}

impl Todo {
    fn name(&self) -> &'static str {
        match self {
            Todo::Way(_, Pace::Rides(_), _) | Todo::Along(_, Pace::Rides(_)) => "rides",
            Todo::Way(..) | Todo::Along(..) | Todo::View(..) => "walks",
            Todo::Rest(_) => "rests",
            Todo::Did(_) => "is done",
            Todo::Swim(_) => "swims",
            Todo::Cross(..) => "crosses",
            Todo::Wait(..) => "waits",
            Todo::Up(_) => "climbs up",
            Todo::Down(_) => "climbs down",
            Todo::Lift(_) | Todo::At(..) => "takes a lift",
            Todo::Push(_) => "pushes",
        }
    }
}

/// What it has done, for the log.
#[derive(Clone, Debug, Default)]
pub struct Tally {
    pub metres: f64,
    pub crossed: u32,
    pub rode: u32,
    /// How often it did each `Thing`, and couldn't.
    pub did: [u32; 6],
    pub failed: [u32; 6],
    /// Rests where people meet.
    pub rested: u32,
    pub waved: u32,
    pub stuck: u32,
    /// It got nowhere and went back by where it had come.
    pub turned: u32,
    /// It came in anew elsewhere.
    pub left: u32,
    pub fell: u32,
    /// Ways that it asked for, and those that weren't there.
    pub asked: u32,
    pub no_way: u32,
    /// The longest time in one place while it wanted to get on, and for which it waited for a way.
    pub longest: f32,
    pub waited: f32,
    /// The longest time in one place, whatever for, but for rests where people meet.
    pub stood: f32,
}

/// What it sees and needs in one moment.
pub struct Now<'a> {
    pub world: &'a World,
    pub touch: &'a mut Touch,
    pub finder: &'a Finder,
    /// Seconds since the start.
    pub time: f64,
    /// The server's clock in seconds, by which everything moves.
    pub clock: Option<f64>,
    /// Other people near it, the nearest first: their number, and where they are seen from this bot's feet.
    pub others: &'a [(u32, Vec3)],
    /// Where the crates of its cell are, by their number.
    pub crates: &'a [Vec3],
    /// Where people are who aren't bots.
    pub people: &'a [WorldPos],
    pub places: &'a mut Places,
    pub log: &'a mut Vec<String>,
}

pub struct Bot {
    pub number: usize,
    pub body: Body,
    pub tally: Tally,
    pub(crate) rng: Rng,
    pub(crate) day: Day,
    pub(crate) script: VecDeque<Todo>,
    /// The first of the script has begun: when, and in which cell.
    pub(crate) began: Option<(f64, [i32; 2])>,
    /// Seconds that it has waited for a way, if it does.
    asked: Option<f32>,
    /// For which one of the script that is: while it rests it asks for the way after that.
    ahead: usize,
    /// So many answers come that it doesn't want any more.
    stale: u32,
    /// How often it has asked for another way to the same place.
    pub(crate) tries: u8,
    /// How far along its way it is.
    leg: usize,
    /// It is about to get on what it rides, and goes on foot from here first.
    runs_up: Option<Vec3>,
    /// Where it was last seen to get on, and for how long it hasn't since.
    anchor: Vec3,
    still: f32,
    /// What of that was before it began the first of the script.
    before: f32,
    told: bool,
    jumped: bool,
    returns: bool,
    last: Vec3,
    waves: Option<(f64, Vec3)>,
    /// Whom it has greeted, and when.
    known: VecDeque<(u32, f64)>,
    fell: u32,
    /// Its last steps, and where on them it walks to and fro, if it does: to which one, whether ahead, and since when.
    steps: VecDeque<Vec3>,
    paced: Option<(usize, bool, f64)>,
    trail: VecDeque<Vec3>,
    /// The stretch it goes to and fro on where there is no way on.
    beat: Vec<Vec3>,
    /// How high it stands over the middle of the lift that it takes.
    deck: f32,
    /// How often it asked for a way here, where there is hardly any ground.
    traps: u8,
    /// When it last did.
    trapped: f64,
    /// There is no way on, so it wants to be elsewhere.
    wants_out: bool,
    /// Where it stands, and since how many seconds.
    spot: Vec3,
    stood: f32,
    /// Where it was a second ago, how long ago that is, and whether it had moved then.
    was: (Vec3, f32),
    pub moves: bool,
    /// Somebody else puts it elsewhere when nobody sees it, and has to: see `life`.
    pub is_placed: bool,
    pub is_lost: bool,
}

/// What came of a moment of doing something.
enum Goes {
    On(Wish),
    /// It doesn't want to get anywhere just now.
    Rests,
    Done,
    /// It can't be done. Why.
    Fails(&'static str),
}

pub(crate) const SIDES: [[i32; 2]; 4] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

pub(crate) fn level(v: Vec3) -> Vec3 {
    v.with_y(0.0)
}
fn flat(side: [i32; 2]) -> Vec3 {
    Vec3::new(side[0] as f32, 0.0, side[1] as f32)
}
/// The middle of a gate, a little inside.
pub(crate) fn gate(side: [i32; 2], inside: f32) -> Vec3 {
    flat(side) * (PITCH * 0.5 - inside)
}

impl Bot {
    pub fn new(number: usize, world: &World) -> Bot {
        let mut rng = Rng(number as u32 * 7919 + 11);
        (0..5).for_each(|_| {
            rng.roll();
        });
        let body = Self::comes_in(&mut rng, world, number);
        Bot {
            number,
            day: Day::at(body.cell),
            body,
            tally: Tally::default(),
            rng,
            script: VecDeque::new(),
            began: None,
            asked: None,
            ahead: 0,
            stale: 0,
            tries: 0,
            leg: 0,
            runs_up: None,
            anchor: Vec3::ZERO,
            still: 0.0,
            before: 0.0,
            told: false,
            jumped: false,
            returns: false,
            last: Vec3::ZERO,
            waves: None,
            known: VecDeque::new(),
            fell: 0,
            steps: VecDeque::new(),
            paced: None,
            trail: VecDeque::new(),
            beat: vec![],
            deck: 0.0,
            traps: 0,
            trapped: f64::NEG_INFINITY,
            wants_out: false,
            spot: Vec3::ZERO,
            stood: 0.0,
            was: (Vec3::ZERO, 0.0),
            moves: false,
            is_placed: false,
            is_lost: false,
        }
    }

    /// Other days than with any other seed.
    pub fn reseed(&mut self, seed: u32) {
        self.rng = Rng(seed.wrapping_mul(104_729) ^ (self.number as u32 * 7919 + 11));
        (0..5).for_each(|_| {
            self.rng.roll();
        });
    }

    /// For trials: what it is about, and what comes after that.
    pub fn doing(&self) -> String {
        let all: Vec<&str> = self.script.iter().take(3).map(Todo::name).collect();
        let waits = if self.asked.is_some() {
            ", waits for a way"
        } else {
            ""
        };
        format!("{}{waits}", all.join(" then "))
    }

    /// The same bot with new plans, at a place of a cell, and first of all it goes this way.
    pub fn put(&mut self, world: &World, cell: [i32; 2], way: Vec<Vec3>, runs: bool) {
        let rng = self.rng.clone();
        let been = std::mem::take(&mut self.day);
        let tally = std::mem::take(&mut self.tally);
        *self = Bot::new(self.number, world);
        (self.rng, self.tally, self.is_placed) = (rng, tally, true);
        self.day = Day::at(cell).after(been);
        let at = way.first().copied().unwrap_or(Vec3::ZERO);
        self.body = Body::new(cell, at + Vec3::Y * 0.1).on_way();
        (self.anchor, self.spot, self.was) = (at, at, (at, 0.0));
        let pace = if runs { Pace::Runs } else { Pace::Walks(0.9) };
        self.script.push_back(Todo::Along(way, pace));
    }

    /// At a gate of one of the cells.
    fn comes_in(rng: &mut Rng, world: &World, n: usize) -> Body {
        let cell = world.allowed.get(n % world.allowed.len().max(1));
        let cell = cell.copied().unwrap_or_default();
        let side = SIDES[(n + n / 4) % 4];
        let aside = Vec3::new(flat(side).z, 0.0, flat(side).x) * rng.upto(-3.0, 3.0);
        Body::new(cell, gate(side, rng.upto(5.0, 9.0)) + aside + Vec3::Y * 0.3)
    }

    /// How others see it. Half of them are whoever lives where they are, as people are who say nothing. The others
    /// are from elsewhere and stay who they are, so that one meets more than one figure in each zone.
    pub fn me(&self, touch: &Touch) -> Me {
        Me {
            choice: self.choice(),
            ..self.body.me(touch, self.stance())
        }
    }
    /// As whom others see it, if they have that body.
    pub fn figure(&self, world: &World) -> Who {
        let own = |k: usize| world.kinds[k].hero;
        match self.choice() {
            Choice::Always(who) => who,
            _ => world
                .kind(self.body.cell)
                .and_then(own)
                .unwrap_or(Who::SPIRIT),
        }
    }
    fn choice(&self) -> Choice {
        match self.number % 2 {
            0 => Choice::Zones,
            _ => {
                let all = Who::all().count();
                Who::nth(self.number / 2 % all).map_or(Choice::Zones, Choice::Always)
            }
        }
    }

    pub fn waves(&self) -> bool {
        self.waves.is_some()
    }

    /// Whether it is among the others where people meet just now.
    pub fn rests(&self) -> bool {
        matches!(self.script.front(), Some(Todo::Rest(_)))
    }

    /// Drops all that it was about.
    fn forget(&mut self) {
        self.script.clear();
        self.began = None;
        self.ahead = 0;
        self.stale += u32::from(self.asked.take().is_some());
    }

    pub fn hear(&mut self, answer: Answer, now: &mut Now) {
        // They come in the order in which it asked.
        if self.stale > 0 {
            self.stale -= 1;
            return;
        }
        let Some(waited) = self.asked.take() else {
            return;
        };
        self.tally.waited = self.tally.waited.max(waited);
        let i = std::mem::take(&mut self.ahead);
        let what = self.script.remove(i);
        if i == 0 {
            self.began = None;
        }
        match (what, answer) {
            // Where no way leads for who rides, as out of deep water or into it, one goes on foot.
            (
                Some(Todo::Way(goal, Pace::Rides(_), most)),
                Answer::Way(Found::Shut(_) | Found::Nothing),
            ) => self.script.insert(i, Todo::Way(goal, Pace::Runs, most)),
            (Some(Todo::Way(goal, pace, _)), Answer::Way(found)) => {
                self.found(i, found, pace, goal, now)
            }
            (Some(Todo::View(_, pace, _)), Answer::Way(Found::Way(p) | Found::Near(p))) => {
                self.script.insert(i, Todo::Along(p, pace));
            }
            (Some(Todo::View(goal, pace, _)), Answer::Way(found)) => {
                self.found(i, found, pace, goal, now)
            }
            (Some(Todo::Swim(_)), Answer::Way(Found::Way(p))) => {
                self.script.insert(i, Todo::Along(p, Pace::Walks(1.0)));
            }
            (Some(Todo::Swim(_)), Answer::Way(_)) => {
                self.script.truncate(i);
                self.fails(now, "no water that it gets to");
            }
            (Some(Todo::Lift(number)), Answer::Lift(ways)) => self.takes(number, &ways, now),
            _ => self.script.clear(),
        }
    }

    fn found(&mut self, i: usize, found: Found, pace: Pace, goal: Goal, now: &mut Now) {
        // Without the way what comes after it can't be done.
        match found {
            Found::Way(points) => {
                (self.traps, self.wants_out) = (0, false);
                self.script.insert(i, Todo::Along(points, pace));
            }
            // As near as it got is a walk, too.
            Found::Near(points) => {
                self.script.truncate(i);
                let end = points.last().map_or(0.0, |p| p.distance(goal.at));
                self.script.push_back(Todo::Along(points, pace));
                self.fails(now, &format!("the way ends {end:.0} m short"));
            }
            Found::Shut(places) => {
                self.tally.no_way += 1;
                self.script.truncate(i);
                // Ground that leads nowhere at all is a trap, or the net has a hole there.
                if places < 40 {
                    self.says(
                        now,
                        &format!(
                            "finds no way to {:.1}, only {places} places round it",
                            goal.at
                        ),
                    );
                    if now.time - self.trapped > APART_BY {
                        (self.traps, self.trapped) = (self.traps + 1, now.time);
                    }
                    self.wants_out |= self.traps >= TRAPS;
                }
                self.fails(now, "no way");
                if places < 40 {
                    // Often it only stands where the crate was that it has pushed away, and the net still has that.
                    let back = if i == 0 { self.way_back() } else { None };
                    let next = back.unwrap_or(Todo::Wait(3.0, None));
                    self.script.push_back(next);
                }
            }
            Found::Nothing => {
                self.script.truncate(i);
                self.fails(now, "nothing there");
            }
        }
    }

    /// Where the lift is that it is near, as one looks for why somebody got stuck.
    fn deck_by(&self, now: &Now) -> String {
        let at = self.body.feet();
        let Some(kind) = now.world.kind(self.body.cell) else {
            return String::new();
        };
        let lifts = now.world.kinds[kind].spots.lifts.iter();
        let decks = lifts.filter_map(|l| Some((l, now.touch.deck(kind as u32, l.number)?.pos)));
        let near = decks.filter(|d| level(d.1 - at).length() < 8.0);
        let near = near.min_by(|a, b| a.1.distance(at).total_cmp(&b.1.distance(at)));
        near.map_or(String::new(), |(l, d)| {
            let on = if self.body.is_carried() {
                "on it"
            } else {
                "not on it"
            };
            format!(", {on}: {}'s deck is at {d:.2}", l.name)
        })
    }

    pub(crate) fn says(&self, now: &mut Now, what: &str) {
        let (cell, at) = (self.body.cell, self.body.feet());
        let kind = now
            .world
            .kind(cell)
            .map_or("?", |k| &now.world.kinds[k].name);
        now.log.push(format!(
            "{:.0} s, bot {}: {what}, in {kind} at {:.2} {:.2} {:.2}, cell {} {}",
            now.time, self.number, at.x, at.y, at.z, cell[0], cell[1]
        ));
    }

    /// One moment of `dt` seconds.
    pub fn go(&mut self, now: &mut Now, dt: f32) {
        if self.is_lost {
            self.waves = None;
            return self.body.go(now.touch, now.world, Wish::default(), dt);
        }
        if let Some(w) = &mut self.asked {
            *w += dt;
        }
        self.greet(now);
        if self.script.is_empty() {
            self.think(now);
        }
        let cell = self.body.cell;
        let (_, home) = *self.began.get_or_insert_with(|| {
            (self.leg, self.returns, self.jumped) = (0, false, false);
            self.before = self.still;
            // Whoever has walked to and fro goes on from there.
            if let Some((i, ..)) = self.paced.take() {
                self.steps.truncate(i + 1);
            }
            (now.time, cell)
        });
        let mut wish = Wish::default();
        let mut wants = false;
        let waits = self.asked.is_some() && self.ahead == 0;
        let halts = self.waves.is_some() && !self.body.rides();
        if waits && !halts {
            // On its feet, that is, and not at once.
            let long = self.asked.is_some_and(|a| a > PACES);
            if long && let Some(w) = self.paces(false, now.time) {
                (wish, wants) = (w, true);
            }
        } else if !halts {
            let first = self.script.front().cloned();
            let goes = match first {
                Some(Todo::Cross(..)) | None => self.does(first, now),
                // Something threw it out of the zone: its places don't count here.
                Some(_) if cell != home => Goes::Fails("is in another cell"),
                _ => self.does(first, now),
            };
            match goes {
                Goes::On(w) => (wish, wants) = (w, true),
                Goes::Rests => {}
                Goes::Done => {
                    self.script.pop_front();
                    self.began = None;
                    self.tries = 0;
                    self.ahead = 0;
                }
                Goes::Fails(why) => {
                    if !why.is_empty() {
                        let what = self.script.front().map_or("", Todo::name);
                        self.says(now, &format!("{what}, but {why}"));
                    }
                    self.forget();
                    self.fails(now, why);
                }
            }
        }
        if let Some((_, to)) = self.waves.filter(|_| halts) {
            self.body.looks = to.x.atan2(to.z);
        }
        self.last = self.body.feet();
        self.body.to = match self.script.front() {
            Some(Todo::Along(p, _)) => p.get(self.leg).copied(),
            Some(Todo::Up(l)) => Some(l.head + Vec3::Y * 0.1),
            Some(Todo::Down(l)) => Some(l.foot + l.out * 0.9),
            _ => None,
        };
        let before = self.body.cell;
        self.body.go(now.touch, now.world, wish, dt);
        self.after(now, before, wants, dt);
    }

    /// How far it got, and whether it is stuck.
    fn after(&mut self, now: &mut Now, before: [i32; 2], wants: bool, dt: f32) {
        let cell = self.body.cell;
        let by = [cell[0] - before[0], cell[1] - before[1]];
        let shift = flat(by) * PITCH;
        for p in [
            &mut self.anchor,
            &mut self.last,
            &mut self.spot,
            &mut self.was.0,
        ] {
            *p -= shift;
        }
        let at = self.body.feet();
        self.tally.metres += f64::from(level(at - self.last).length().min(5.0));
        if by != [0, 0] {
            self.tally.crossed += 1;
            self.day.tries = 0;
            self.runs_up = None;
            self.steps.clear();
            self.trail.clear();
            self.beat.clear();
            self.paced = None;
        }
        self.stands(now, dt);
        let [fell, freed] = self.body.put_back();
        if fell + freed > self.fell {
            self.fell = fell + freed;
            self.tally.fell += 1;
            // Where it is too narrow to ride it would only fall again.
            if self.body.mount.is_some() {
                self.day.by = Travels::Runs;
            }
            self.says(
                now,
                "was put back after a fall, or out of a hole, to where it stands now",
            );
            self.trail.clear();
            self.beat.clear();
            self.forget();
            self.fails(now, "");
        }
        if at.distance(self.anchor) > GETS_ON {
            (self.anchor, self.still, self.told) = (at, 0.0, false);
            self.before = 0.0;
        } else if wants {
            self.still += dt;
        }
        self.tally.longest = self.tally.longest.max(self.still);
        if self.still >= STUCK && !self.told {
            (self.told, self.tally.stuck) = (true, self.tally.stuck + 1);
            let what = self
                .script
                .front()
                .map_or("nothing", Todo::name)
                .to_string();
            let to = match self.script.front() {
                Some(Todo::Along(p, _)) => p
                    .get(self.leg)
                    .map_or(String::new(), |p| format!(" on the way to {p:.1}")),
                _ => String::new(),
            };
            let deck = self.deck_by(now);
            self.says(now, &format!("STUCK, {what}{to}{deck}"));
        }
        let turns = |secs: f32| (secs / TURNS) as u32;
        if turns(self.still) > turns((self.still - dt).max(0.0)) {
            self.turns_back(now);
        }
        if self.still < LEAVES && !self.wants_out {
            return;
        }
        let sees = |cell, at| {
            let at = WorldPos::new(cell, at);
            now.people.iter().any(|p| p.from(at).length() < SEEN)
        };
        if self.is_placed {
            self.is_lost = true;
        } else if !sees(cell, at) {
            // Where nobody sees it come, either.
            let new = (0..12).find_map(|_| {
                let n = (self.rng.roll() * 1000.0) as usize;
                let body = Self::comes_in(&mut self.rng, now.world, n);
                (!sees(body.cell, body.feet())).then_some(body)
            });
            let Some(new) = new else { return };
            self.tally.left += 1;
            self.says(now, "leaves and comes in anew");
            self.body = new;
            self.day = Day::at(self.body.cell);
            self.trail.clear();
            self.beat.clear();
            (self.traps, self.wants_out) = (0, false);
            self.fell = 0;
            self.forget();
            (self.still, self.before, self.told) = (0.0, 0.0, false);
            self.steps.clear();
            (self.paced, self.stood) = (None, 0.0);
            self.anchor = self.body.feet();
            (self.spot, self.was) = (self.anchor, (self.anchor, 0.0));
        }
    }

    /// It gives up what it was about, and goes back by where it came from.
    fn turns_back(&mut self, now: &mut Now) {
        let at = self.body.feet();
        if let (Some(Todo::Along(p, _)), Some(kind)) =
            (self.script.front(), now.world.kind(self.body.cell))
            && let Some(&to) = p.get(self.leg)
        {
            now.finder
                .ask(self.number, kind, Ask::Shut { from: at, to });
        }
        self.tally.turned += 1;
        self.forget();
        self.fails(now, "it got nowhere");
        let back = self.way_back();
        self.script.extend(back);
    }

    /// Its last steps the other way round, if there are any.
    fn way_back(&mut self) -> Option<Todo> {
        let (at, trail) = (self.body.feet(), std::mem::take(&mut self.trail));
        let back = trail.into_iter().rev().filter(|p| p.distance(at) > APART);
        let back: Vec<Vec3> = back.collect();
        (!back.is_empty()).then_some(Todo::Along(back, Pace::Walks(0.9)))
    }

    /// There is no way on from here: it leaves, as if it had been stuck for long. As long as somebody sees it, it goes to
    /// and fro rather than stand there.
    pub(crate) fn goes_away(&mut self) {
        self.wants_out = true;
        let next = self.back_and_forth().unwrap_or(Todo::Wait(1.0, None));
        self.script.push_back(next);
    }

    /// The same stretch each time: its last steps, taken anew at each turn, would get shorter until none are left.
    fn back_and_forth(&mut self) -> Option<Todo> {
        let at = self.body.feet();
        let is_near = |p: Option<&Vec3>| p.is_some_and(|p| p.distance(at) < 2.0 * APART);
        if is_near(self.beat.last()) {
            self.beat.reverse();
        } else if !is_near(self.beat.first()) {
            self.beat.clear();
        }
        if self.beat.len() < 2 {
            let Some(Todo::Along(back, _)) = self.way_back() else {
                self.beat.clear();
                return None;
            };
            self.beat = std::iter::once(at).chain(back).collect();
        }
        Some(Todo::Along(self.beat[1..].to_vec(), Pace::Walks(0.9)))
    }

    /// For how long it stands, whatever for, whether it gets anywhere, and what its last steps were.
    fn stands(&mut self, now: &mut Now, dt: f32) {
        let at = self.body.feet();
        self.was.1 += dt;
        if self.was.1 >= 1.0 {
            self.moves = at.distance(self.was.0) > 0.4;
            self.was = (at, 0.0);
        }
        if self.rests() || at.distance(self.spot) > STANDS {
            (self.spot, self.stood) = (at, 0.0);
        } else {
            self.stood += dt;
            if self.stood >= STUCK && self.stood - dt < STUCK {
                let what = match self.script.front() {
                    _ if self.asked.is_some() && self.ahead == 0 => "waits for a way",
                    Some(t) => t.name(),
                    None => "does nothing",
                };
                self.says(now, &format!("STANDS for {STUCK} s, {what}"));
            }
            self.tally.stood = self.tally.stood.max(self.stood);
        }
        let b = &self.body;
        if b.climbs() || b.is_carried() {
            self.trail.clear();
            self.beat.clear();
        } else if (b.stands() || b.swims())
            && self.trail.back().is_none_or(|p| p.distance(at) > APART)
        {
            self.trail.push_back(at);
            if self.trail.len() > TRAIL {
                self.trail.pop_front();
            }
        }
        if b.climbs() || b.swims() || b.is_carried() {
            self.steps.clear();
            self.paced = None;
        } else if self.paced.is_none()
            && b.stands()
            && self.steps.back().is_none_or(|p| off_by(*p, at) > APART)
        {
            self.steps.push_back(at);
            if self.steps.len() > STEPS {
                self.steps.pop_front();
            }
        }
    }

    /// To and fro on its last steps, as people do who wait. `home`: to the last of them, and then nothing.
    fn paces(&mut self, home: bool, time: f64) -> Option<Wish> {
        let last = self.steps.len().checked_sub(1).filter(|n| *n > 1)?;
        if self.body.rides() || !self.body.stands() {
            return None;
        }
        let at = self.body.feet();
        let (mut i, mut ahead, mut since) = self.paced.unwrap_or((last, false, time));
        if time - since > 2.0 {
            // It can't get back there. How long it has been in one place says nothing here: it turns all the time.
            self.steps.clear();
            self.paced = None;
            return None;
        }
        ahead |= home;
        if off_by(self.steps[i], at) < 0.35 {
            if home && i == last {
                self.paced = Some((i, true, time));
                return None;
            }
            ahead = if i == last { false } else { ahead || i == 0 };
            i = if ahead { i + 1 } else { i - 1 };
            since = time;
        }
        self.paced = Some((i, ahead, since));
        let way = level(self.steps[i] - at).normalize_or_zero() * SLOWLY;
        Some(Wish {
            way,
            look: way.normalize_or_zero(),
            ..Wish::default()
        })
    }

    fn greet(&mut self, now: &mut Now) {
        if self.waves.is_some_and(|w| now.time > w.0) {
            self.waves = None;
        }
        let b = &self.body;
        // From the saddle, too: then it rides on.
        let free = b.stands() && !b.climbs() && !b.swims() && !b.is_carried();
        let doing = matches!(
            self.script.front(),
            Some(Todo::Along(..) | Todo::Cross(..) | Todo::Wait(..) | Todo::Rest(_))
        );
        self.known.retain(|k| now.time - k.1 < KNOWS);
        // Nobody stands for ever because so many come by.
        if !free || !doing || self.waves.is_some() || self.stood > STUCK * 0.6 {
            return;
        }
        let new =
            |o: &&(u32, Vec3)| o.1.length() < GREETS && !self.known.iter().any(|k| k.0 == o.0);
        let Some(&(who, off)) = now.others.iter().find(new) else {
            return;
        };
        self.known.push_back((who, now.time));
        self.waves = Some((now.time + WAVES, off));
        self.tally.waved += 1;
    }

    /// The lift carries it, or it stands over the deck where the ground is no more than a step higher: at a stop the
    /// deck may rest a hair under that. Once the lift goes, that is over at once if it doesn't take it along.
    fn is_aboard(&self, lift: &Lift, kind: Option<usize>, now: &Now) -> bool {
        let deck = kind.and_then(|k| now.touch.deck(k as u32, lift.number));
        self.body.is_carried()
            || deck.is_some_and(|p| {
                let own = p.turn.inverse() * (self.body.feet() - p.pos);
                let is_over = own.clamp(lift.ends[0], lift.ends[1]).with_y(own.y) == own;
                is_over && (own.y - self.deck).abs() <= UP
            })
    }

    /// Chooses where to get on and off a lift.
    fn takes(&mut self, number: usize, ways: &Arc<Vec<Option<Vec<Vec3>>>>, now: &mut Now) {
        self.script.clear();
        let world = now.world;
        let Some(lift) = world
            .kind(self.body.cell)
            .and_then(|k| world.kinds[k].spots.lifts.get(number))
        else {
            return;
        };
        let good: Vec<usize> = (0..ways.len()).filter(|i| ways[*i].is_some()).collect();
        // Where only the lift leads nobody can go to get on, and nobody gets off.
        let known = world
            .kind(self.body.cell)
            .and_then(|k| now.finder.ways_of(k));
        let on_foot = |i: usize| {
            let it = What::Lift(number as u16, i as u8);
            known.is_none_or(|w| w.places.iter().any(|p| p.what == it))
        };
        let starts = good.iter().filter(|i| on_foot(**i));
        let Some(clock) = now.clock else { return };
        // The one at which it is time soonest, if it walks there at once.
        let at = self.body.feet();
        let far = |i: &usize| {
            let start = ways[*i].as_ref().map_or(at, |w| w[0]);
            (*i, f64::from(start.distance(at)) / 3.5 + 1.0)
        };
        let far: Vec<(usize, f64)> = starts.map(far).collect();
        let Some(on) = soonest(lift, &far, clock) else {
            // It isn't its fault, and another time it may come sooner.
            self.day.now = None;
            return;
        };
        // The next stop where one can get off, and which is another place.
        let count = lift.stops.len();
        let off = (1..count).map(|i| (on + i) % count).find(|i| {
            let far = lift.stops[*i].pose.pos.distance(lift.stops[on].pose.pos);
            far > 2.0 && good.contains(i)
        });
        let Some(off) = off else {
            return self.fails(now, "it leads nowhere else");
        };
        let (Some(mut get_on), Some(mut get_off)) = (ways[on].clone(), ways[off].clone()) else {
            return;
        };
        let middle = lift.stops[on].pose.pos;
        self.deck = get_on.last().map_or(0.0, |p| p.y - middle.y);
        get_off.reverse();
        let long = |w: &[Vec3]| w.windows(2).map(|p| p[0].distance(p[1])).sum::<f32>();
        let [first, last] = [&get_on, &get_off].map(|w| f64::from(long(w) / 4.5) + 0.5);
        let goal = Goal {
            at: get_on[0],
            near: 0.8,
            level: true,
        };
        let pace = Pace::Walks(0.9);
        self.script.extend([
            Todo::Way(goal, pace, 20_000),
            Todo::At(number, on, first, true),
            Todo::Along(get_on.clone(), pace),
        ]);
        if on_foot(off) {
            self.script.extend([
                Todo::At(number, off, last, false),
                Todo::Along(get_off, pace),
            ]);
        } else {
            // It has been there, and rides on until it is back where it got on.
            get_on.reverse();
            self.script.extend([
                Todo::At(number, off, 0.0, false),
                Todo::At(number, on, first, false),
                Todo::Along(get_on, pace),
            ]);
        }
        if let Some((thing, _)) = self.day.now {
            self.script.push_back(Todo::Did(thing));
        }
    }

    fn asks(&mut self, now: &Now, ask: Ask) {
        let Some(kind) = now.world.kind(self.body.cell) else {
            return;
        };
        now.finder.ask(self.number, kind, ask);
        self.asked = Some(0.0);
        self.tally.asked += 1;
    }

    fn does(&mut self, todo: Option<Todo>, now: &mut Now) -> Goes {
        let Some(todo) = todo else { return Goes::Rests };
        // Where nobody is near it does nothing that needs the ground.
        let needs = matches!(
            todo,
            Todo::Swim(_) | Todo::Lift(_) | Todo::At(..) | Todo::Push(_)
        );
        if needs && self.body.glides() {
            self.day.now = None;
            return Goes::Fails("");
        }
        let at = self.body.feet();
        let since = self.began.map_or(0.0, |b| now.time - b.0);
        if !matches!(
            todo,
            Todo::Way(_, Pace::Rides(_), _) | Todo::Along(_, Pace::Rides(_)) | Todo::Cross(..)
        ) {
            self.body.mount = None;
        }
        match todo {
            Todo::Way(goal, pace, most) | Todo::View(goal, pace, most) => {
                let need = Need {
                    rides: matches!(pace, Pace::Rides(_)),
                    most,
                };
                self.asks(
                    now,
                    Ask::Way {
                        from: at,
                        goal,
                        need,
                    },
                );
                Goes::Rests
            }
            Todo::Swim(within) => {
                self.asks(now, Ask::Swim { from: at, within });
                Goes::Rests
            }
            Todo::Lift(number) => {
                self.asks(now, Ask::Lift { number });
                Goes::Rests
            }
            Todo::Along(points, pace) => self.along(&points, pace, now),
            Todo::Cross(side, pace) => {
                if let Pace::Rides(m) = pace {
                    self.body.mount = Some(m);
                }
                let over = self.began.is_some_and(|b| b.1 != self.body.cell);
                let ahead = flat(side);
                // Seen from the middle of the cell that it is in.
                let far = at.dot(ahead);
                if over && far > 8.0 - PITCH * 0.5 {
                    if matches!(pace, Pace::Rides(_)) {
                        self.tally.rode += 1;
                    }
                    return Goes::Done;
                }
                if since > 25.0 {
                    return Goes::Fails("doesn't get through the gate");
                }
                let aside = at - ahead * far;
                let way = (ahead * 4.0 - level(aside) * 0.5).normalize_or_zero();
                Goes::On(self.dodges(way * 0.8, false))
            }
            Todo::Wait(secs, look) => {
                if let Some(p) = look {
                    let by = p - at;
                    self.body.looks = by.x.atan2(by.z);
                }
                if since > f64::from(secs) {
                    Goes::Done
                } else {
                    Goes::Rests
                }
            }
            Todo::Rest(secs) => {
                let by = -at;
                self.body.looks = by.x.atan2(by.z);
                if since > f64::from(secs) {
                    self.tally.rested += 1;
                    return Goes::Done;
                }
                // The way on is there by then.
                if let (None, Some(&Todo::Way(goal, pace, most))) = (self.asked, self.script.get(1))
                {
                    let need = Need {
                        rides: matches!(pace, Pace::Rides(_)),
                        most,
                    };
                    let from = at;
                    self.asks(now, Ask::Way { from, goal, need });
                    self.ahead = 1;
                }
                Goes::Rests
            }
            Todo::Did(thing) => {
                self.tally.did[thing as usize] += 1;
                self.day.left = self.day.left.saturating_sub(1);
                self.day.now = None;
                Goes::Done
            }
            Todo::Up(l) => self.up(&l, since),
            Todo::Down(l) => self.down(&l, since),
            Todo::At(number, stop, needs, gets_on) => {
                let kind = now.world.kind(self.body.cell);
                let lift = kind.and_then(|k| now.world.kinds[k].spots.lifts.get(number));
                let (Some(lift), Some(clock)) = (lift, now.clock) else {
                    return Goes::Fails("the lift isn't known");
                };
                let s = &lift.stops[stop];
                let part = clock.rem_euclid(lift.period);
                if since > lift.period * 1.5 + 10.0 {
                    return Goes::Fails("the lift never comes, or not for long enough");
                }
                let lead = if gets_on { EARLY } else { f64::INFINITY };
                let wait = opens(s, lift.period, part, needs, lead);
                // It has come a moment too late, and the next round may be minutes away.
                if gets_on && wait > PATIENCE {
                    return Goes::Fails("the lift has just left");
                }
                // Not on it any more, or not yet.
                if !gets_on && since > 3.0 && !self.is_aboard(lift, kind, now) {
                    return Goes::Fails("isn't on the lift");
                }
                let ready = if !gets_on {
                    None
                } else {
                    self.paces(wait <= 4.0, now.time)
                };
                match ready {
                    Some(w) => Goes::On(w),
                    None if wait <= 0.0 => Goes::Done,
                    None => Goes::Rests,
                }
            }
            Todo::Push(n) => {
                // Somebody else may have pushed it away meanwhile.
                let Some(place) = now.crates.get(n).filter(|p| p.distance(at) < 4.0) else {
                    return Goes::Fails("the crate is gone");
                };
                let by = level(*place - at);
                // Whoever leans on what doesn't give, with things all round, is soon taken for one in a hole.
                let is_held = since > 1.0 && (!self.moves || at.distance(self.last) < 0.01);
                if is_held || since > 3.5 {
                    return if place.distance(self.day.crate_at) > 0.3 {
                        Goes::Done
                    } else {
                        Goes::Fails("the crate doesn't move")
                    };
                }
                let way = by.normalize_or(Vec3::Z);
                // It may stand against a wall, and that isn't its fault.
                (self.still, self.before) = (0.0, 0.0);
                Goes::On(Wish {
                    way: way * 0.6,
                    ..Wish::default()
                })
            }
        }
    }

    /// The way it wants to go, and what it tries if it doesn't get on.
    fn dodges(&mut self, way: Vec3, run: bool) -> Wish {
        let mut wish = Wish {
            way,
            run,
            look: way.normalize_or_zero(),
            ..Wish::default()
        };
        // Each new way gets its own time: else whoever has stood for long would only ask on and on.
        let still = self.still - self.before;
        if still < DODGES {
            self.jumped = false;
            return wish;
        }
        // In turns to the left and to the right, as people do round a post.
        let turn = (still - DODGES) / 1.5;
        if turn.fract() < 0.53 {
            let ahead = way.normalize_or_zero();
            let side = Vec3::new(ahead.z, 0.0, -ahead.x);
            let sign = if (turn as u32).is_multiple_of(2) {
                1.0
            } else {
                -1.0
            };
            wish.way = (side * sign + ahead * 0.3).normalize_or_zero();
        }
        if still > JUMPS && !self.jumped {
            (self.jumped, wish.jump) = (true, true);
        }
        wish
    }

    fn along(&mut self, points: &[Vec3], pace: Pace, now: &mut Now) -> Goes {
        let at = self.body.feet();
        let mount = if let Pace::Rides(m) = pace {
            Some(m)
        } else {
            None
        };
        // Who has got nowhere on horseback goes on on foot.
        let was_on = self.body.mount.is_some();
        self.body.mount = mount.filter(|_| self.tries == 0);
        if self.body.mount.is_none() || was_on {
            self.runs_up = None;
        } else if level(at - *self.runs_up.get_or_insert(at)).length() < RUNS_UP {
            self.body.mount = None;
        }
        let rides = self.body.mount.is_some();
        let near = if rides { 1.6 } else { 0.35 };
        while let Some(&to) = points.get(self.leg) {
            let by = level(to - at);
            let from = if self.leg == 0 {
                at
            } else {
                points[self.leg - 1]
            };
            let passed = by.dot(level(to - from)) <= 0.0 && by.length() < 2.0 + near;
            if by.length() > near && !passed {
                break;
            }
            self.leg += 1;
        }
        let Some(&to) = points.get(self.leg) else {
            return if points.last().is_some_and(|p| (p.y - at.y).abs() > 3.0) {
                Goes::Fails("comes out on another floor")
            } else {
                Goes::Done
            };
        };
        let from = if self.leg == 0 {
            at
        } else {
            points[self.leg - 1]
        };
        let line = level(to - from);
        let part = (level(at - from).dot(line) / line.length_squared().max(0.01)).clamp(0.0, 1.0);
        let off = at - from.lerp(to, part);
        let astray = level(off).length() > if rides { 9.0 } else { 3.5 } || off.y.abs() > 5.0;
        if astray && self.body.stands() || self.still - self.before > ASKS_ANEW {
            if self.tries >= 3 {
                return Goes::Fails(if astray { "goes astray" } else { "" });
            }
            // Another way to the same place, and never again by this one.
            self.tries += 1;
            if let (false, Some(kind)) = (astray, now.world.kind(self.body.cell)) {
                now.finder
                    .ask(self.number, kind, Ask::Shut { from: at, to });
            }
            let goal = Goal {
                at: points[points.len() - 1],
                near: 1.0,
                level: true,
            };
            self.script.pop_front();
            self.script.push_front(Todo::Way(goal, pace, 20_000));
            self.began = None;
            return Goes::Rests;
        }
        let by = level(to - at);
        let ahead = by.normalize_or_zero();
        let Some(m) = self.body.mount else {
            let (part, run) = match pace {
                Pace::Walks(p) => (p, false),
                Pace::Runs => (1.0, true),
                Pace::Rides(_) => (1.0, false),
            };
            let mut wish = self.dodges(ahead * part, run);
            // Out of deep water one swims at full speed.
            if self.body.swims() {
                wish.way = wish.way.normalize_or_zero();
            }
            return Goes::On(wish);
        };
        // As fast as it can still take the next corner.
        let next = points
            .get(self.leg + 1)
            .map_or(Vec3::ZERO, |n| level(*n - to).normalize_or_zero());
        let corner = match ahead.dot(next) {
            c if c > 0.95 => 14.0,
            c if c > 0.7 => 7.0,
            _ => 3.5,
        };
        let most = (corner * corner + 2.0 * BRAKES * by.length())
            .sqrt()
            .min(RIDES);
        let push = match m.paces {
            // It has four paces and nothing between them.
            Some([_, trot, canter, _]) => match most {
                v if v >= canter => 1.0,
                v if v >= trot => 0.6,
                _ => 0.3,
            },
            None => (most / m.fastest).clamp(0.12, 1.0),
        };
        let gallops = m.paces.is_some_and(|p| most >= p[3]);
        Goes::On(self.dodges(ahead * push, gallops))
    }

    fn up(&mut self, l: &Ladder, since: f64) -> Goes {
        let at = self.body.feet();
        let free = !self.body.climbs();
        if free && self.body.stands() && at.y > l.head.y - 0.4 {
            return Goes::Done;
        }
        if since > 6.0 + f64::from(l.head.y - l.foot.y) {
            return Goes::Fails("doesn't get up");
        }
        let to = level(l.foot - at);
        let aside = to - l.out * to.dot(l.out);
        let way = (-l.out + aside * if free { 2.0 } else { 0.0 }).normalize_or_zero();
        Goes::On(Wish {
            way,
            ..Wish::default()
        })
    }

    fn down(&mut self, l: &Ladder, since: f64) -> Goes {
        let at = self.body.feet();
        let free = !self.body.climbs();
        if free && self.body.stands() && at.y < l.foot.y + 0.6 {
            return Goes::Done;
        }
        if since > 9.0 + f64::from(l.head.y - l.foot.y) {
            return Goes::Fails("doesn't get down");
        }
        let to = level(l.head - at);
        let aside = to - l.out * to.dot(l.out);
        let high = at.y > l.head.y - 0.3;
        // From where it got off beside it or behind it, it comes back until it is well over its head.
        let beyond = (at - l.head).dot(l.out);
        self.returns = free && high && beyond > if self.returns { -0.3 } else { 0.35 };
        let ahead = if self.returns { -l.out } else { l.out };
        let way = (ahead + aside * if free { 2.0 } else { 0.0 }).normalize_or_zero();
        Goes::On(Wish {
            way,
            ..Wish::default()
        })
    }

    /// Told while it waves.
    pub fn stance(&self) -> Option<Stance> {
        self.waves.map(|_| Stance::Waves)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::made;
    use touch::BOARD;

    /// Bots of a small world without a server, by a clock of its own.
    struct Play {
        world: Arc<World>,
        touch: Touch,
        finder: Finder,
        time: f64,
        log: Vec<String>,
        people: Vec<WorldPos>,
        places: Places,
    }
    impl Play {
        fn new(world: World) -> Play {
            let world = Arc::new(world);
            Play {
                touch: world.touch(true),
                finder: Finder::new(world.clone(), 1.0),
                world,
                time: 0.0,
                log: Vec::new(),
                people: Vec::new(),
                places: Places::default(),
            }
        }
        fn go(&mut self, bot: &mut Bot) {
            self.time += 0.05;
            self.touch.set_time(self.time);
            // Its clock stands still while it waits, so that a slow computer changes nothing.
            let answer = bot
                .asked
                .is_some()
                .then(|| self.finder.answers.recv().unwrap());
            let mut now = Now {
                world: &self.world,
                touch: &mut self.touch,
                finder: &self.finder,
                time: self.time,
                clock: Some(self.time),
                others: &[],
                crates: &[],
                people: &self.people,
                places: &mut self.places,
                log: &mut self.log,
            };
            if let Some((_, answer)) = answer {
                bot.hear(answer, &mut now);
            }
            bot.go(&mut now, 0.05);
        }
    }

    fn at(world: &World, x: f32, y: f32, z: f32) -> Bot {
        let mut bot = Bot::new(3, world);
        bot.body = Body::new([0, 0], Vec3::new(x, y, z));
        bot.anchor = bot.body.feet();
        bot
    }

    #[test]
    fn it_walks_runs_and_rides_to_where_it_wants() {
        let mut play = Play::new(made::yard());
        let to = Vec3::new(0.0, 2.0, 40.0);
        for pace in [Pace::Walks(0.6), Pace::Runs, Pace::Rides(&BOARD)] {
            let mut bot = at(&play.world, -10.0, 0.1, 0.0);
            let goal = Goal {
                at: to,
                near: 1.0,
                level: true,
            };
            bot.script.push_back(Todo::Way(goal, pace, 20_000));
            let mut ticks = 0;
            while bot.body.feet().distance(to) > 2.5 {
                play.go(&mut bot);
                ticks += 1;
                assert!(
                    ticks < 1200,
                    "{pace:?}: {:?} {:?}",
                    bot.body.feet(),
                    play.log
                );
            }
            assert!(
                bot.tally.longest < 2.0 && bot.tally.stuck == 0,
                "{pace:?}: {:?}",
                bot.tally
            );
        }
    }

    #[test]
    fn out_of_deep_water_and_into_it_goes_on_foot_who_wants_to_ride() {
        let mut play = Play::new(made::ponds("horse"));
        let horse = play.world.kinds[0].steed().expect("a horse");
        let (dry, pond) = (Vec3::new(0.0, 0.0, 40.0), Vec3::new(10.0, 0.15, 0.0));
        for (from, to) in [(pond, dry), (dry, pond)] {
            for mount in [horse, &BOARD] {
                let mut bot = at(&play.world, from.x, from.y + 0.1, from.z);
                let goal = Goal {
                    at: to,
                    near: 1.0,
                    level: true,
                };
                let way = Todo::Way(goal, Pace::Rides(mount), 40_000);
                bot.script.push_back(way);
                let mut ticks = 0;
                while bot.body.feet().distance(to) > 2.5 {
                    play.go(&mut bot);
                    ticks += 1;
                    let at = bot.body.feet();
                    assert!(ticks < 1200, "to {to}: {at:?} {:?}", play.log);
                    let deep = (at.x - 10.0).abs() < 4.0 && at.z.abs() < 19.0;
                    assert!(!deep || !bot.body.rides(), "to {to}: {at:?}");
                }
            }
        }
    }

    #[test]
    fn who_stands_over_a_deck_that_rests_under_the_floor_rides_up_again() {
        let mut play = Play::new(made::hoist());
        let mut bot = at(&play.world, 0.0, 10.1, 0.0);
        // Down to the floor, where it stands for 10 s, and up again.
        bot.script.push_back(Todo::At(0, 1, 0.0, false));
        bot.script.push_back(Todo::At(0, 2, 1.0, false));
        let (mut low, mut ticks) = (f32::MAX, 0);
        while !bot.script.is_empty() && ticks < 20 * 60 {
            play.go(&mut bot);
            low = low.min(bot.body.feet().y);
            ticks += 1;
        }
        let high = bot.body.feet().y;
        assert!(low < 0.1 && high > 9.5, "{low} {high} {:?}", play.log);
    }

    #[test]
    fn who_stands_beside_a_deck_that_rests_is_not_on_it() {
        let mut play = Play::new(made::hoist());
        // It has just come down.
        play.time = 17.0;
        let mut bot = at(&play.world, 2.0, 0.1, 0.0);
        bot.script.push_back(Todo::At(0, 2, 1.0, false));
        for _ in 0..20 * 5 {
            play.go(&mut bot);
        }
        let told = |l: &String| l.contains("isn't on the lift");
        assert!(play.log.iter().any(told), "{:?}", play.log);
    }

    #[test]
    fn who_finds_no_way_on_and_is_seen_goes_to_and_fro() {
        let mut play = Play::new(made::world(&made::floor()));
        let mut bot = at(&play.world, 0.0, 0.1, 0.0);
        // Nobody gets to the next cell, and it came from the south.
        bot.day.to = [1, 0];
        bot.trail = (0..6)
            .map(|i| Vec3::new(0.0, 0.0, i as f32 - 6.0))
            .collect();
        play.people = vec![WorldPos::new([0, 0], Vec3::new(30.0, 0.0, 0.0))];
        // Long enough that a stretch which gets shorter at each turn would be used up.
        for turn in 0..12 {
            let (mut low, mut high) = (f32::MAX, f32::MIN);
            for _ in 0..20 * 20 {
                play.go(&mut bot);
                let z = bot.body.feet().z;
                (low, high) = (low.min(z), high.max(z));
            }
            assert!(high - low > 2.0, "{turn}: {low} {high} {:?}", play.log);
        }
        assert_eq!(bot.tally.left, 0, "{:?}", play.log);
    }

    #[test]
    fn it_flies_with_a_wind_that_goes_its_way_and_walks_back_under_it() {
        let mut play = Play::new(made::windy());
        for (from, to, flies) in [(-25.0, 45.0, true), (45.0, -25.0, false)] {
            let mut bot = at(&play.world, 0.0, 0.1, from);
            let to = Vec3::new(0.0, 0.0, to);
            let goal = Goal {
                at: to,
                near: 1.0,
                level: true,
            };
            bot.script.push_back(Todo::Way(goal, Pace::Runs, 40_000));
            let (mut ticks, mut air) = (0, 0);
            while bot.body.feet().distance(to) > 2.5 {
                play.go(&mut bot);
                ticks += 1;
                air += usize::from(!bot.body.stands());
                assert!(ticks < 1200, "{:?} {:?}", bot.body.feet(), play.log);
            }
            assert_eq!(air > 40, flies, "{air} of {ticks} in the air");
        }
    }

    #[test]
    fn it_gets_on_only_when_it_faces_its_way() {
        let mut play = Play::new(made::yard());
        let mut bot = at(&play.world, -10.0, 0.1, 0.0);
        // It has come from there, and looks the other way.
        bot.body.looks = 0.0;
        let way = vec![bot.body.feet(), Vec3::new(-10.0, 0.0, -20.0)];
        bot.script.push_back(Todo::Along(way, Pace::Rides(&BOARD)));
        let mut rode = 0;
        while !bot.script.is_empty() && rode < 1000 {
            play.go(&mut bot);
            let far = bot.body.feet() + Vec3::X * 10.0;
            assert!(far.x.abs() < 0.3, "{far:?}");
            if bot.body.rides() {
                rode += 1;
                assert!(far.z < 0.5 - RUNS_UP, "{far:?}");
            }
        }
        assert!((5..1000).contains(&rode), "{rode}");
    }

    #[test]
    fn one_meets_more_than_one_figure_and_on_a_phone_too() {
        let world = made::yard();
        let touch = world.touch(true);
        for people in [6, 20] {
            let all = (0..people).map(|n| Bot::new(n, &world).me(&touch).choice);
            let all: Vec<Choice> = all.collect();
            let own = all.iter().filter(|c| **c == Choice::Zones).count();
            assert_eq!(own, people / 2);
            let mut far: Vec<usize> = all
                .iter()
                .filter_map(|c| match c {
                    Choice::Always(who) => Some(who.number()),
                    _ => None,
                })
                .collect();
            far.sort_unstable();
            far.dedup();
            // As many as any place needs of those who don't live there.
            assert!(far.len() >= 3, "{all:?}");
        }
    }

    #[test]
    fn who_is_locked_in_says_so_and_comes_in_anew() {
        let mut all = made::floor();
        for (a, b) in [
            ([-1.0, 1.0], [1.0, 1.4]),
            ([-1.0, -1.4], [1.0, -1.0]),
            ([-1.4, -1.4], [-1.0, 1.4]),
            ([1.0, -1.4], [1.4, 1.4]),
        ] {
            all.extend(made::block([a[0], -1.0, a[1]], [b[0], 9.0, b[1]]));
        }
        let mut play = Play::new(made::world(&all));
        let mut bot = at(&play.world, 0.0, 0.1, 0.0);
        // As long as somebody could see it go it stays, and tries.
        play.people = vec![WorldPos::new([0, 0], Vec3::new(30.0, 0.0, 0.0))];
        for _ in 0..20 * 40 {
            play.go(&mut bot);
        }
        assert!(
            bot.tally.left == 0 && bot.body.feet().length() < 2.0,
            "{:?} {:?}",
            bot.tally,
            play.log
        );
        play.people.clear();
        for _ in 0..20 {
            play.go(&mut bot);
        }
        assert!(bot.tally.left == 1, "{:?} {:?}", bot.tally, play.log);
        let told = |l: &String| l.contains("leaves") && l.contains("in made");
        assert!(play.log.iter().any(told), "{:?}", play.log);
    }

    #[test]
    fn who_gets_nowhere_goes_back_by_where_it_came_from() {
        let mut all = made::floor();
        all.extend(made::block([-6.0, -1.0, 10.0], [6.0, 9.0, 11.0]));
        let mut play = Play::new(made::world(&all));
        let mut bot = at(&play.world, 0.0, 0.1, 0.0);
        // A way through a wall, as if the net had a hole there.
        let way = (0..30).map(|i| Vec3::new(0.0, 0.0, i as f32)).collect();
        bot.script.push_back(Todo::Along(way, Pace::Walks(1.0)));
        for _ in 0..20 * 60 {
            play.go(&mut bot);
        }
        let t = &bot.tally;
        assert!(t.left == 0 && t.stuck == 0, "{t:?} {:?}", play.log);
        assert!(t.longest < STUCK, "{t:?} {:?}", play.log);
    }

    #[test]
    fn who_stands_where_its_crate_was_steps_back_though_somebody_looks_on() {
        let mut play = Play::new(made::world(&made::floor()));
        play.people = vec![WorldPos::new([0, 0], Vec3::new(20.0, 0.0, 0.0))];
        let mut bot = at(&play.world, 0.0, 0.1, 0.0);
        bot.trail = (0..6)
            .map(|i| Vec3::new(i as f32 - 6.0, 0.0, 0.0))
            .collect();
        // The net still has the crate where the bot stands.
        let goal = Goal {
            at: Vec3::new(30.0, 0.0, 0.0),
            near: 1.0,
            level: true,
        };
        bot.script.push_back(Todo::Way(goal, Pace::Runs, 1000));
        bot.asked = Some(0.0);
        let mut now = Now {
            world: &play.world,
            touch: &mut play.touch,
            finder: &play.finder,
            time: play.time,
            clock: None,
            others: &[],
            crates: &[],
            people: &play.people,
            places: &mut play.places,
            log: &mut play.log,
        };
        bot.hear(Answer::Way(Found::Shut(0)), &mut now);
        for _ in 0..20 * 3 {
            play.go(&mut bot);
        }
        assert!(bot.body.feet().x < -3.0, "{:?}", bot.body.feet());
        assert!(bot.tally.left == 0, "{:?} {:?}", bot.tally, play.log);
    }

    #[test]
    fn who_has_stood_for_long_still_walks_the_next_way() {
        for still in [12.5, 13.1] {
            let mut play = Play::new(made::world(&made::floor()));
            let mut bot = at(&play.world, 0.0, 0.1, 0.0);
            // Somebody sees it, or it would have left before.
            play.people = vec![WorldPos::new([0, 0], Vec3::new(30.0, 0.0, 0.0))];
            (bot.still, bot.told) = (still, true);
            for _ in 0..20 * 60 {
                play.go(&mut bot);
            }
            assert!(bot.tally.metres > 30.0, "{:?}", bot.tally);
            assert_eq!(bot.tally.left, 0);
        }
    }

    #[test]
    fn it_looks_about_and_rests_and_begins_again() {
        let mut play = Play::new(made::world(&made::floor()));
        let mut bot = at(&play.world, 0.0, 0.1, 0.0);
        let (mut rested, mut moved, mut all) = (0, 0, 0);
        for _ in 0..20 * 400 {
            play.go(&mut bot);
            rested += u32::from(bot.rests());
            moved += u32::from(bot.moves);
            all += 1;
        }
        let t = &bot.tally;
        assert!(
            t.did[Thing::View as usize] > 3 && t.rested > 1,
            "{t:?} {:?}",
            play.log
        );
        assert!(t.stood < STUCK && t.left == 0, "{t:?} {:?}", play.log);
        assert!(
            moved * 2 > all - rested,
            "{moved} of {all}, {rested} rested"
        );
    }

    #[test]
    fn who_waits_walks_to_and_fro() {
        let mut play = Play::new(made::world(&made::floor()));
        let mut bot = at(&play.world, 0.0, 0.1, 0.0);
        bot.steps = (0..6)
            .map(|i| Vec3::new(i as f32 - 5.0, 0.0, 0.0))
            .collect();
        let mut far = 0.0f32;
        for i in 0..20 * 20 {
            let wish = bot.paces(false, f64::from(i) * 0.05).unwrap_or_default();
            bot.body.go(&mut play.touch, &play.world, wish, 0.05);
            far = far.max(-bot.body.feet().x);
            assert!(bot.body.feet().x.abs() < 6.0);
        }
        assert!(far > 4.0, "{far}");
        for i in 0..20 * 6 {
            let time = 20.0 + f64::from(i) * 0.05;
            let Some(w) = bot.paces(true, time) else {
                break;
            };
            bot.body.go(&mut play.touch, &play.world, w, 0.05);
        }
        assert!(bot.body.feet().length() < 0.6, "{:?}", bot.body.feet());
    }

    #[test]
    fn it_waves_once_at_who_comes_near() {
        let mut play = Play::new(made::world(&made::floor()));
        let mut bot = at(&play.world, 0.0, 0.1, 0.0);
        for _ in 0..20 {
            play.go(&mut bot);
        }
        bot.forget();
        bot.script.push_back(Todo::Wait(60.0, None));
        for _ in 0..200 {
            play.time += 0.05;
            let mut now = Now {
                world: &play.world,
                touch: &mut play.touch,
                finder: &play.finder,
                time: play.time,
                clock: None,
                others: &[(5, Vec3::new(3.0, 0.0, 0.0))],
                crates: &[],
                people: &[],
                places: &mut play.places,
                log: &mut play.log,
            };
            bot.go(&mut now, 0.05);
        }
        assert_eq!(bot.tally.waved, 1);
        assert!(!bot.waves());
        assert!((bot.body.looks - std::f32::consts::FRAC_PI_2).abs() < 0.01);
    }
}
