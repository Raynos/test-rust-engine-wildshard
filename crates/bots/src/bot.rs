//! What a bot is up to. It has a list of things to do, does one after the other, and thinks of new ones when there is
//! none left: a stroll, a run along the road, the next zone, a ladder, a lift, a swim, a crate, the others in the
//! village. It never does more than push the keys: the body is the player's.

use crate::Rng;
use crate::body::Body;
use crate::data::{Ladder, PITCH, World};
use crate::finder::{Answer, Ask, Finder};
use crate::paths::{Found, Goal, Need};
use client::steeds::Steed;
use client::who::Who;
use glam::Vec3;
use net::Stance;
use std::collections::VecDeque;
use std::sync::Arc;
use touch::{BOARD, Mount, OnWater, Touch, Wish};

/// Seconds in one place, while it wants to get on, that count as stuck; and those after which it gives up what it
/// was about, and after which it comes in anew elsewhere, as somebody would who loads the page again.
pub const STUCK: f32 = 10.0;
const GIVES_UP: f32 = 16.0;
const LEAVES: f32 = 26.0;
/// Metres from where it was that count as getting on.
const GETS_ON: f32 = 1.5;
/// Tries to get round something on its way after so many seconds, jumps, and asks for another way.
const DODGES: f32 = 0.8;
const JUMPS: f32 = 1.8;
const ASKS_ANEW: f32 = 3.0;
/// It gathers with the others so many seconds at the start of each round.
const ROUND: f64 = 900.0;
const GATHERS: f64 = 170.0;
/// Somebody this near is waved at, for so long, and not again for a while. In metres and seconds.
const GREETS: f32 = 7.0;
const WAVES: f64 = 2.4;
const KNOWS: f64 = 120.0;
/// Nobody rides faster among people, in metres a second.
const RIDES: f32 = 22.0;
const BRAKES: f32 = 6.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Pace {
    /// This part of the walking speed.
    Walks(f32),
    Runs,
    Rides(&'static Mount),
}

/// One thing to do. All places are in the metres of the cell that it is in.
#[derive(Clone, Debug)]
enum Todo {
    Way(Goal, Pace, usize),
    Swim(f32),
    Along(Vec<Vec3>, Pace),
    /// Over the edge of the cell, through the gate on that side.
    Cross([i32; 2], Pace),
    Wait(f32, Option<Vec3>),
    Up(Ladder),
    Down(Ladder),
    /// A ride on this lift.
    Lift(usize),
    /// Until the lift is at a stop with enough time left to get on, or off.
    At(usize, usize, f64),
    /// Against this crate, wherever it is now.
    Push(usize),
}

impl Todo {
    fn name(&self) -> &'static str {
        match self {
            Todo::Way(_, Pace::Rides(_), _) | Todo::Along(_, Pace::Rides(_)) => "rides",
            Todo::Way(..) | Todo::Along(..) => "walks",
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
    pub climbed: u32,
    pub rode: u32,
    pub lifted: u32,
    pub swam: u32,
    pub pushed: u32,
    pub waved: u32,
    pub gathered: u32,
    pub stuck: u32,
    /// It came in anew elsewhere.
    pub left: u32,
    pub fell: u32,
    /// Ways that it asked for, and those that weren't there.
    pub asked: u32,
    pub no_way: u32,
    /// The longest time in one place while it wanted to get on, and for which it waited for a way.
    pub longest: f32,
    pub waited: f32,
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
    /// The nearest other person: their number, and where they are seen from this bot's feet.
    pub other: Option<(u32, Vec3)>,
    /// Where the crates of its cell are, by their number.
    pub crates: &'a [Vec3],
    pub log: &'a mut Vec<String>,
}

pub struct Bot {
    pub number: usize,
    pub body: Body,
    pub tally: Tally,
    rng: Rng,
    script: VecDeque<Todo>,
    /// The first of the script has begun: when, and in which cell.
    began: Option<(f64, [i32; 2])>,
    /// Seconds that it has waited for a way, if it does.
    asked: Option<f32>,
    /// So many answers come that it doesn't want any more.
    stale: u32,
    /// How often it has asked for another way to the same place.
    tries: u8,
    /// How far along its way it is.
    leg: usize,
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
    gathered: i64,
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

const SIDES: [[i32; 2]; 4] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

fn level(v: Vec3) -> Vec3 {
    v.with_y(0.0)
}
fn flat(side: [i32; 2]) -> Vec3 {
    Vec3::new(side[0] as f32, 0.0, side[1] as f32)
}
/// The middle of a gate, a little inside.
fn gate(side: [i32; 2], inside: f32) -> Vec3 {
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
            body,
            tally: Tally::default(),
            rng,
            script: VecDeque::new(),
            began: None,
            asked: None,
            stale: 0,
            tries: 0,
            leg: 0,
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
            gathered: -1,
        }
    }

    /// At a gate of one of the cells.
    fn comes_in(rng: &mut Rng, world: &World, n: usize) -> Body {
        let cell = world.allowed[n % world.allowed.len()];
        let side = SIDES[(n + n / 4) % 4];
        let aside = Vec3::new(flat(side).z, 0.0, flat(side).x) * rng.upto(-3.0, 3.0);
        Body::new(cell, gate(side, rng.upto(5.0, 9.0)) + aside + Vec3::Y * 0.3)
    }

    pub fn waves(&self) -> bool {
        self.waves.is_some()
    }

    /// Drops all that it was about.
    fn forget(&mut self) {
        self.script.clear();
        self.began = None;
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
        let first = self.script.pop_front();
        self.began = None;
        match (first, answer) {
            (Some(Todo::Way(goal, pace, _)), Answer::Way(found)) => {
                self.found(found, pace, Some(goal), now)
            }
            (Some(Todo::Swim(_)), Answer::Way(found)) => {
                if matches!(found, Found::Way(_)) {
                    self.tally.swam += 1;
                }
                self.found(found, Pace::Walks(1.0), None, now);
            }
            (Some(Todo::Lift(number)), Answer::Lift(ways)) => self.takes(number, &ways, now),
            _ => self.script.clear(),
        }
    }

    fn found(&mut self, found: Found, pace: Pace, goal: Option<Goal>, now: &mut Now) {
        match found {
            Found::Way(points) => self.script.push_front(Todo::Along(points, pace)),
            // As near as it got is a walk, too, but what was to come there can't be done.
            Found::Near(points) => {
                self.script.clear();
                self.script.push_front(Todo::Along(points, pace));
            }
            Found::Shut(places) => {
                self.tally.no_way += 1;
                self.script.clear();
                // Ground that leads nowhere at all is a trap, or the net has a hole there.
                if places < 40 {
                    let to = goal.map_or(String::new(), |g| format!(" to {:.1}", g.at));
                    self.says(
                        now,
                        &format!("finds no way{to}, only {places} places round it"),
                    );
                    // After a few of them it leaves.
                    self.still = self.still.max(STUCK) + 4.0;
                }
            }
            Found::Nothing => self.script.clear(),
        }
    }

    fn says(&self, now: &mut Now, what: &str) {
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
            (now.time, cell)
        });
        let mut wish = Wish::default();
        let mut wants = false;
        if self.waves.is_none() && self.asked.is_none() {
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
                }
                Goes::Fails(why) => {
                    if !why.is_empty() {
                        let what = self.script.front().map_or("", Todo::name);
                        self.says(now, &format!("{what}, but {why}"));
                    }
                    self.script.clear();
                    self.began = None;
                }
            }
        }
        if let Some((_, to)) = self.waves {
            self.body.looks = to.x.atan2(to.z);
        }
        self.last = self.body.feet();
        let before = self.body.cell;
        self.body.go(now.touch, now.world, wish, dt);
        self.after(now, before, wants, dt);
    }

    /// How far it got, and whether it is stuck.
    fn after(&mut self, now: &mut Now, before: [i32; 2], wants: bool, dt: f32) {
        let cell = self.body.cell;
        let by = [cell[0] - before[0], cell[1] - before[1]];
        let shift = flat(by) * PITCH;
        (self.anchor, self.last) = (self.anchor - shift, self.last - shift);
        let at = self.body.feet();
        self.tally.metres += f64::from(level(at - self.last).length().min(5.0));
        if by != [0, 0] {
            self.tally.crossed += 1;
        }
        let [fell, freed] = self.body.put_back();
        if fell + freed > self.fell {
            self.fell = fell + freed;
            self.tally.fell += 1;
            self.says(
                now,
                "was put back after a fall, or out of a hole, to where it stands now",
            );
            self.forget();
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
            self.says(now, &format!("STUCK, {what}{to}"));
        }
        if self.still >= GIVES_UP && self.still - dt < GIVES_UP {
            self.forget();
        }
        if self.still >= LEAVES {
            self.tally.left += 1;
            let n = (self.rng.roll() * 1000.0) as usize;
            self.says(now, "leaves and comes in anew");
            self.body = Self::comes_in(&mut self.rng, now.world, n);
            self.fell = 0;
            self.forget();
            (self.still, self.before, self.told) = (0.0, 0.0, false);
            self.anchor = self.body.feet();
        }
    }

    fn greet(&mut self, now: &mut Now) {
        if self.waves.is_some_and(|w| now.time > w.0) {
            self.waves = None;
        }
        let b = &self.body;
        let free = b.stands() && !b.rides() && !b.climbs() && !b.swims() && !b.is_carried();
        let doing = matches!(self.script.front(), Some(Todo::Along(..) | Todo::Wait(..)));
        self.known.retain(|k| now.time - k.1 < KNOWS);
        let Some((who, off)) = now
            .other
            .filter(|o| free && doing && self.waves.is_none() && o.1.length() < GREETS)
        else {
            return;
        };
        if self.known.iter().any(|k| k.0 == who) {
            return;
        }
        self.known.push_back((who, now.time));
        self.waves = Some((now.time + WAVES, off));
        self.tally.waved += 1;
    }

    /// What next?
    fn think(&mut self, now: &mut Now) {
        let (cell, world) = (self.body.cell, now.world);
        self.began = None;
        self.tries = 0;
        let Some(kind) = world.kind(cell).filter(|_| world.is_allowed(cell)) else {
            // It got out of where bots are.
            self.still = LEAVES;
            return self.script.push_back(Todo::Wait(1.0, None));
        };
        let zone = &world.kinds[kind];
        if let Some(clock) = now.clock {
            let round = (clock / ROUND) as i64;
            if clock.rem_euclid(ROUND) < GATHERS
                && self.gathered != round
                && self.gather(now, zone.name.starts_with("village"))
            {
                if zone.name.starts_with("village") {
                    self.gathered = round;
                }
                return;
            }
        }
        let spots = &zone.spots;
        let has = |b: bool, w: f32| if b { w } else { 0.0 };
        let water = world.water_of(kind).is_some();
        let weights = [
            3.0, // a stroll
            1.5, // along the road
            3.0, // the next zone
            has(!spots.ladders.is_empty(), 2.0),
            has(!spots.lifts.is_empty() && now.clock.is_some(), 2.0),
            has(water, 1.5),
            has(!spots.crates.is_empty(), 1.5),
            1.0, // a rest
        ];
        let mut left = self.rng.roll() * weights.iter().sum::<f32>();
        let pick = weights.iter().position(|w| {
            left -= w;
            left < 0.0
        });
        let pace = Pace::Walks(self.rng.upto(0.35, 0.9));
        match pick.unwrap_or(7) {
            0 => {
                let (turn, far) = (
                    self.rng.upto(0.0, std::f32::consts::TAU),
                    self.rng.upto(20.0, 90.0),
                );
                let most = Vec3::splat(PITCH * 0.5 - 8.0);
                let at = (self.body.feet() + Vec3::new(turn.sin(), 0.0, turn.cos()) * far)
                    .clamp(-most, most);
                self.walks(at, pace, 2.0, 4000);
                self.rests();
            }
            1 => {
                let along = self.rng.upto(-0.45, 0.45) * PITCH;
                let at = if self.rng.roll() < 0.5 {
                    Vec3::X
                } else {
                    Vec3::Z
                } * along;
                let pace = if self.rng.roll() < 0.5 {
                    Pace::Runs
                } else {
                    pace
                };
                self.walks(at, pace, 5.0, 30_000);
                self.rests();
            }
            2 => {
                let open = |s: &&[i32; 2]| world.is_allowed([cell[0] + s[0], cell[1] + s[1]]);
                let sides: Vec<[i32; 2]> = SIDES.iter().filter(open).copied().collect();
                if let Some(&side) = self.rng.one(&sides) {
                    self.crosses(side, &zone.name);
                }
            }
            3 => {
                if let Some(&l) = self.rng.one(&spots.ladders) {
                    let goal = Goal {
                        at: l.foot + l.out * 0.9,
                        near: 0.6,
                        level: true,
                    };
                    self.script.push_back(Todo::Way(goal, pace, 20_000));
                    self.script.push_back(Todo::Up(l));
                    self.rests();
                    self.script.push_back(Todo::Down(l));
                }
            }
            4 => {
                let n = (self.rng.roll() * spots.lifts.len() as f32) as usize;
                self.script.push_back(Todo::Lift(n));
            }
            5 => {
                self.script.push_back(Todo::Swim(120.0));
                self.script.push_back(Todo::Swim(20.0));
                self.script.push_back(Todo::Wait(3.0, None));
            }
            6 => {
                let n = (self.rng.roll() * now.crates.len() as f32) as usize;
                if let Some(&at) = now.crates.get(n) {
                    let turn = self.rng.upto(0.0, std::f32::consts::TAU);
                    let aside = Vec3::new(turn.sin(), 0.0, turn.cos()) * 1.5;
                    let goal = Goal {
                        at: at + aside,
                        near: 0.7,
                        level: true,
                    };
                    self.script.push_back(Todo::Way(goal, pace, 12_000));
                    self.script.push_back(Todo::Push(n));
                }
            }
            _ => self.rests(),
        }
        if self.script.is_empty() {
            self.rests();
        }
    }

    fn rests(&mut self) {
        let secs = self.rng.upto(2.0, 9.0);
        self.script.push_back(Todo::Wait(secs, None));
    }

    fn walks(&mut self, at: Vec3, pace: Pace, near: f32, most: usize) {
        let goal = Goal {
            at,
            near,
            level: false,
        };
        self.script.push_back(Todo::Way(goal, pace, most));
    }

    /// Rides to a gate and through it: the zone's own mount, or the board.
    fn crosses(&mut self, side: [i32; 2], zone: &str) {
        let board = self.rng.roll() < 0.4;
        let steed = Steed::of(Who::of_zone(zone), |s| {
            s.mount.water != OnWater::Floats && s.mount.flies.is_none()
        });
        let pace = if board {
            Pace::Rides(&BOARD)
        } else {
            Pace::Rides(steed.mount)
        };
        let goal = Goal {
            at: gate(side, 2.0),
            near: 2.5,
            level: true,
        };
        self.script.push_back(Todo::Way(goal, pace, 60_000));
        self.script.push_back(Todo::Cross(side, pace));
    }

    /// To the village, or into the ring there. Whether there is one.
    fn gather(&mut self, now: &Now, is_there: bool) -> bool {
        let cell = self.body.cell;
        if is_there {
            let turn = self.number as f32 * 2.4;
            let at = Vec3::new(turn.sin(), 0.0, turn.cos()) * self.rng.upto(5.0, 9.0);
            self.walks(at, Pace::Walks(0.8), 1.5, 30_000);
            let secs = self.rng.upto(40.0, 80.0);
            self.script.push_back(Todo::Wait(secs, Some(Vec3::ZERO)));
            self.tally.gathered += 1;
            return true;
        }
        let far = |c: &[i32; 2]| (c[0] - cell[0]).abs() + (c[1] - cell[1]).abs();
        let is_village = |c: &&[i32; 2]| {
            let k = now.world.kind(**c);
            k.is_some_and(|k| now.world.kinds[k].name.starts_with("village"))
        };
        let Some(to) = now
            .world
            .allowed
            .iter()
            .filter(is_village)
            .min_by_key(|c| far(c))
        else {
            return false;
        };
        let nearer = |s: &&[i32; 2]| {
            let c = [cell[0] + s[0], cell[1] + s[1]];
            now.world.is_allowed(c) && (to[0] - c[0]).abs() + (to[1] - c[1]).abs() < far(to)
        };
        let Some(&side) = SIDES.iter().find(nearer) else {
            return false;
        };
        let name = now
            .world
            .kind(cell)
            .map_or("", |k| &now.world.kinds[k].name);
        self.crosses(side, name);
        true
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
        let Some(&on) = self.rng.one(&good) else {
            return;
        };
        // The next stop where one can get off, and which is another place.
        let count = lift.stops.len();
        let off = (1..count).map(|i| (on + i) % count).find(|i| {
            let far = lift.stops[*i].pose.pos.distance(lift.stops[on].pose.pos);
            far > 2.0 && good.contains(i)
        });
        let Some(off) = off else { return };
        let (Some(get_on), Some(mut get_off)) = (ways[on].clone(), ways[off].clone()) else {
            return;
        };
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
            Todo::At(number, on, first),
            Todo::Along(get_on, pace),
            Todo::At(number, off, last),
            Todo::Along(get_off, pace),
        ]);
        self.rests();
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
        let at = self.body.feet();
        let since = self.began.map_or(0.0, |b| now.time - b.0);
        if !matches!(
            todo,
            Todo::Way(_, Pace::Rides(_), _) | Todo::Along(_, Pace::Rides(_)) | Todo::Cross(..)
        ) {
            self.body.mount = None;
        }
        match todo {
            Todo::Way(goal, pace, most) => {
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
            Todo::Up(l) => self.up(&l, since),
            Todo::Down(l) => self.down(&l, since),
            Todo::At(number, stop, needs) => {
                let kind = now.world.kind(self.body.cell);
                let lift = kind.and_then(|k| now.world.kinds[k].spots.lifts.get(number));
                let (Some(lift), Some(clock)) = (lift, now.clock) else {
                    return Goes::Fails("the lift isn't known");
                };
                let s = &lift.stops[stop];
                let part = clock.rem_euclid(lift.period);
                // At the end of its round it may stand on into the next one.
                let time = |p: f64| p >= s.from + 0.3 && p + needs < s.until;
                if time(part) || time(part + lift.period) {
                    self.tally.lifted += u32::from(self.body.is_carried());
                    return Goes::Done;
                }
                if since > lift.period * 1.5 + 10.0 {
                    return Goes::Fails("the lift never comes, or not for long enough");
                }
                Goes::Rests
            }
            Todo::Push(n) => {
                // Somebody else may have pushed it away meanwhile.
                let Some(place) = now.crates.get(n).filter(|p| p.distance(at) < 4.0) else {
                    return Goes::Done;
                };
                let by = level(*place - at);
                if since > 3.5 {
                    self.tally.pushed += 1;
                    return Goes::Done;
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
        self.body.mount = mount.filter(|_| self.tries == 0);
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
            self.tally.climbed += 1;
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

    /// Bots of a small world without a server, by a clock of its own.
    struct Play {
        world: Arc<World>,
        touch: Touch,
        finder: Finder,
        time: f64,
        log: Vec<String>,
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
                clock: Some(self.time + ROUND * 0.5),
                other: None,
                crates: &[],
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
        for _ in 0..20 * 200 {
            play.go(&mut bot);
            if bot.tally.left > 0 {
                break;
            }
        }
        assert!(
            bot.tally.stuck > 0 && bot.tally.left == 1,
            "{:?} {:?}",
            bot.tally,
            play.log
        );
        assert!(
            play.log
                .iter()
                .any(|l| l.contains("STUCK") && l.contains("in made")),
            "{:?}",
            play.log
        );
    }

    #[test]
    fn who_has_stood_for_long_still_walks_the_next_way() {
        for still in [12.5, 13.1] {
            let mut play = Play::new(made::world(&made::floor()));
            let mut bot = at(&play.world, 0.0, 0.1, 0.0);
            (bot.still, bot.told) = (still, true);
            for _ in 0..20 * 60 {
                play.go(&mut bot);
            }
            assert!(bot.tally.metres > 30.0, "{:?}", bot.tally);
            assert_eq!(bot.tally.left, 0);
        }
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
                other: Some((5, Vec3::new(3.0, 0.0, 0.0))),
                crates: &[],
                log: &mut play.log,
            };
            bot.go(&mut now, 0.05);
        }
        assert_eq!(bot.tally.waved, 1);
        assert!(!bot.waves());
        assert!((bot.body.looks - std::f32::consts::FRAC_PI_2).abs() < 0.01);
    }
}
