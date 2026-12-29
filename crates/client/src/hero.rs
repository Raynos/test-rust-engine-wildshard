//! Somebody seen from behind while on foot: the spirit, or the hero of the zone one is in (`change.rs`), or whom
//! `?hero=` and `engine2.hero()` say. Loads them once the player is let in, plays them by how the walker moves,
//! turns one into the other, and says from where to look. With `?hero=0` nothing here does anything.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use glam::{Quat, Vec2, Vec3};
use gpu::device::Gpu;
use gpu::hero::{DIPS, HeroPainter, Part, Stand, Tools};
use gpu::js::{message, obj, set};
use gpu::pools::Pools;
use gpu::renderer::Renderer;
use hero::{Climb, Follow, Hero, Holds, LENS, Look, Motion, Player};
use js_sys::Uint8Array;
use touch::How;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{DedicatedWorkerGlobalScope, Response};

use crate::camera::WorldPos;
use crate::change::{Place, Worn, ahead};
use crate::due::HURRIES;
use crate::feet::Feet;
use crate::fetcher::refusal;
use crate::floats::floats;
use crate::moves::Moves;
use crate::others::Other;
use crate::params::Choice;
use crate::pause::{Pause, after_break};
use crate::ready;
use crate::reused::{Reused, Room};
use crate::steeds::{Steed, ride_of};
use crate::steps::{let_go, sleep};
use crate::under::{Seen, Under};
use crate::who::Who;

/// Something this many metres off, on the way to the sun, still lays its shadow on it.
pub const SUN: f32 = 80.0;
/// Seconds in which it goes from the sun into a shadow.
pub const EASE: f32 = 0.12;
/// Seconds in which the zone's baked light follows the ground.
pub const BAKED: f32 = 0.35;
/// How much of the sky gets under a roof, until the ground there is in view.
const UNDER_ROOF: f32 = 0.55;


/// What `engine2.hero()` says.
pub const HAVE: [&str; 4] = ["off", "loading", "on", "failed"];
pub const LOADS: usize = 1;
const ON: usize = 2;
pub const GONE: usize = 3;

#[derive(Default)]
enum State {
    /// Nobody has asked for it.
    #[default]
    Off,
    /// A request or the card is at work.
    Busy,
    /// Here, but not on the card yet.
    Here,
    Ready,
}

enum News {
    /// The file laid out, and what is in it.
    File(Room, Box<Result<Hero, String>>),
    Painter(Box<HeroPainter>),
    Failed(String),
}
type Inbox = Rc<RefCell<Option<News>>>;

/// Where to look from, in place of the eyes.
#[derive(Clone, Copy, Debug)]
pub struct Seat {
    pub at: WorldPos,
    pub turn: Quat,
    pub fov: f32,
}

/// How somebody is on foot in this frame.
pub struct OnFoot<'a> {
    pub feet: &'a Feet,
    pub eyes: WorldPos,
    pub yaw: f32,
    pub turn: Quat,
    /// The picture's width by its height.
    pub aspect: f32,
    /// The space of the zone they are in, and the way to its sun.
    pub light: (u32, Vec3),
    /// Seconds since they began to wave.
    pub waves: Option<f32>,
}

/// One of the `SEATS`: somebody's body, here or on its way.
#[derive(Default)]
pub struct Body {
    who: Option<Who>,
    state: State,
    inbox: Inbox,
    /// The file laid out, and what is in it, until it goes to the card. For another card it is fetched once more: the
    /// files of three bodies and a mount are up to 7 MB, and a card is seldom lost.
    read: Option<(Room, Result<Hero, String>)>,
    /// It has the `Moves` too.
    learnt: bool,
}

impl Body {
    /// The next step towards having it. Returns what went wrong, once.
    pub fn load(
        &mut self,
        (gpu, pools): (&Gpu, &Pools),
        files: &Reused,
        to: &mut Option<HeroPainter>,
        url: String,
        soon: bool,
    ) -> Option<String> {
        let news = self.inbox.borrow_mut().take();
        match news {
            Some(News::File(bytes, read)) => {
                self.read = Some((bytes, *read));
                self.state = State::Here;
            }
            Some(News::Painter(p)) => {
                (*to, self.state) = (Some(*p), State::Ready);
                self.learnt = false;
            }
            Some(News::Failed(why)) => return Some(format!("no hero: {why}")),
            None => {}
        }
        match self.state {
            State::Off => {
                self.state = State::Busy;
                let (inbox, files) = (self.inbox.clone(), files.clone());
                spawn_local(async move {
                    let news = match again(&url, soon, None).await {
                        Ok(file) => {
                            let bytes = lay(file, &files);
                            let read = move || (read(&bytes), bytes);
                            let (read, bytes) = ready::aside(read).await;
                            News::File(bytes, Box::new(read))
                        }
                        Err(e) => News::Failed(e),
                    };
                    *inbox.borrow_mut() = Some(news);
                });
            }
            State::Here => {
                let Some((bytes, read)) = self.read.take() else {
                    self.state = State::Off;
                    return None;
                };
                self.state = State::Busy;
                let made = read.and_then(|h| Ok((Tools::new(gpu, pools, &h, &bytes)?, h)));
                let inbox = self.inbox.clone();
                spawn_local(async move {
                    let made = match made {
                        Ok((tools, hero)) => HeroPainter::new(tools, hero, &bytes).await,
                        Err(e) => Err(e),
                    };
                    let painter = |p| News::Painter(Box::new(p));
                    *inbox.borrow_mut() = Some(made.map_or_else(News::Failed, painter));
                });
            }
            _ => {}
        }
        None
    }

    /// Nothing of it is on its way.
    pub fn rests(&self) -> bool {
        matches!(self.state, State::Off | State::Ready)
    }
}

/// So many of all heroes are here at once, however many there are.
const SEATS: usize = gpu::hero::SEATS;

#[derive(Default)]
pub struct Walks {
    bodies: [Body; SEATS],
    /// Every body's file lies in the same memory, one after the other.
    files: Reused,
    moves: Moves,
    /// Those that can't be had, a bit for each `Who`. Where one is wanted, somebody else goes on.
    failed: Vec<Who>,
    place: Place,
    /// Who was wanted in the last frame.
    wanted: Who,
    /// Goes on from frame to frame while on foot.
    now: Option<Now>,
    horse: Horse,
}
/// The horse, or what else a zone has to ride. He comes under whoever calls him.
#[derive(Default)]
struct Horse {
    /// Which one `body` is.
    steed: Option<&'static Steed>,
    body: Body,
    failed: bool,
    under: Under,
    /// How much sun gets to one that stands alone.
    sun: f32,
}
struct Now {
    worn: Worn,
    /// By seat: those that one sees.
    players: [Option<Player>; SEATS],
    follow: Follow,
    sun: f32,
    /// Metres that the waves lift it.
    floats: f32,
}

/// Further away than this, in metres, one figure looks much like another.
const TOLD_APART: f32 = 150.0;

/// Whoever of the others may have a seat that is left. First the spirit, who stands in for all who have none, then
/// those near `at` who sit already, then the nearest there, and then those further away.
fn crowd_wants(
    wants: &mut [Option<Who>; SEATS],
    others: &[Other],
    at: WorldPos,
    hero_of: impl Fn([i32; 2]) -> Option<Who>,
    seated: impl Fn(Who) -> bool,
) {
    if others.is_empty() {
        return;
    }
    let of = |o: &Other| match o.choice {
        Choice::Nobody => None,
        Choice::Always(who) => Some(who),
        Choice::Zones => hero_of(o.at.cell),
    };
    let mut next = Some(Who::SPIRIT);
    while let Some(who) = next {
        if !wants.contains(&Some(who)) {
            let Some(empty) = wants.iter_mut().find(|w| w.is_none()) else {
                return;
            };
            *empty = Some(who);
        }
        let new = others.iter().filter_map(|o| {
            let who = of(o).filter(|who| !wants.contains(&Some(*who)))?;
            let far = o.at.from(at).length();
            Some((who, (far > TOLD_APART, !seated(who), far)))
        });
        let less = |a: (bool, bool, f32), b: (bool, bool, f32)| {
            (a.0.cmp(&b.0))
                .then(a.1.cmp(&b.1))
                .then(a.2.total_cmp(&b.2))
        };
        next = new.min_by(|a, b| less(a.1, b.1)).map(|n| n.0);
    }
}

/// Whoever is worn keeps their seat until the new one is there. If the others filled all the rest, the new one would
/// wait until they are gone, so one of the others gives theirs up. `comes`: has no seat yet, and can be had at all.
fn room_for_new(wants: &mut [Option<Who>; SEATS], worn: Option<Who>, comes: impl Fn(Who) -> bool) {
    let new = wants[0].filter(|who| comes(*who));
    if let (Some(_), Some(worn)) = (new, worn)
        && !wants.contains(&Some(worn))
    {
        wants[SEATS - 1] = Some(worn);
    }
}

/// An empty seat, or that of somebody who isn't wanted and whom nobody sees.
fn free_seat(
    bodies: &[Body; SEATS],
    wants: &[Option<Who>],
    worn: impl Fn(Who) -> bool,
) -> Option<usize> {
    let idle = |b: &Body| (b.who).is_some_and(|w| !wants.contains(&Some(w)) && !worn(w));
    let empty = bodies.iter().position(|b| b.who.is_none());
    empty.or_else(|| bodies.iter().position(idle))
}

/// The seat that somebody has.
fn seat(bodies: &[Body; SEATS], who: Who) -> Option<usize> {
    bodies.iter().position(|b| b.who == Some(who))
}

impl Walks {
    /// Every frame once the player is let in: finds out who is wanted there, and takes the next step towards
    /// having them, and then whoever may be wanted soon. Whoever isn't gives up their seat for that. Returns what went
    /// wrong, once. `way`: where one is, and metres a second. `soon`: the player waits for it. `others`: whom one sees
    /// of everybody else. They get the seats that are left.
    #[allow(clippy::too_many_arguments)]
    pub fn load(
        &mut self,
        r: &mut Renderer,
        choice: Choice,
        way: (WorldPos, Vec3),
        hero_of: impl Fn([i32; 2]) -> Option<Who>,
        soon: bool,
        others: &[Other],
    ) -> Option<String> {
        let (at, velocity) = way;
        let mut wants = [None; SEATS];
        match choice {
            Choice::Nobody => {}
            Choice::Always(who) => wants[0] = Some(who),
            Choice::Zones => {
                let who = self.place.who(at, self.now.is_none(), &hero_of);
                wants[0] = Some(who);
                let here = |who| seat(&self.bodies, who).is_some();
                let next = ahead(at, velocity, &hero_of, here, others.is_empty());
                // The spirit is always among them: every road wants it.
                let mut most = 1;
                for who in [Some(Who::SPIRIT)].into_iter().chain(next).flatten() {
                    if most < SEATS && !wants.contains(&Some(who)) {
                        wants[most] = Some(who);
                        most += 1;
                    }
                }
            }
        }
        if let Some(who) = wants[0] {
            self.wanted = who;
        }
        let seated = |who| seat(&self.bodies, who).is_some();
        let worn = self.now.as_ref().map(|n| n.worn.who());
        room_for_new(&mut wants, worn, |who| !seated(who) && !self.failed(who));
        crowd_wants(&mut wants, others, at, &hero_of, seated);
        // Nobody begins to come to a place that is passed in a moment.
        let calm = soon || velocity.length() < HURRIES;
        let mut wrong = None;
        // One begins after the other, but what is on its way comes in any case.
        let mut rests = true;
        for who in wants.into_iter().flatten() {
            if self.failed(who) {
                continue;
            }
            let own = seat(&self.bodies, who);
            let own = own.or_else(|| self.free(r, &wants, who).filter(|_| rests && calm));
            let Some(own) = own else { continue };
            let body = &mut self.bodies[own];
            if rests || !body.rests() {
                let card = (&r.gpu, &r.pools);
                let soon = soon && Some(who) == wants[0];
                let why = body.load(card, &self.files, &mut r.heroes[own], who.url(), soon);
                if why.is_some() {
                    self.failed.push(who);
                    *body = Body::default();
                    wrong = why;
                }
            }
            rests &= body.rests();
        }
        // The moves of others last, and one body in a frame.
        if rests && calm && wrong.is_none() {
            wrong = self.learn(r);
        }
        wrong
    }

    fn learn(&mut self, r: &mut Renderer) -> Option<String> {
        let new = |b: &Body| matches!(b.state, State::Ready) && !b.learnt;
        let own = self.bodies.iter().position(new)?;
        let Some(teachers) = self.moves.teachers() else {
            return self.moves.load();
        };
        self.bodies[own].learnt = true;
        let painter = r.heroes[own].as_mut()?;
        painter.learn(teachers);
        let player = self.now.as_mut().and_then(|n| n.players[own].as_mut());
        if let Some(player) = player {
            player.looks_again(painter.hero());
        }
        None
    }

    fn failed(&self, who: Who) -> bool {
        self.failed.contains(&who)
    }

    /// A seat for somebody new.
    fn free(&mut self, r: &mut Renderer, wants: &[Option<Who>], who: Who) -> Option<usize> {
        let worn = |who| (self.now.as_ref()).is_some_and(|n| n.worn.part(who).is_some());
        let own = free_seat(&self.bodies, wants, worn)?;
        // With the painters goes all that they have on the card, and with the inbox whatever is still on its way.
        r.heroes[own] = None;
        r.others[own].clear();
        r.crowds[own] = None;
        self.bodies[own] = Body {
            who: Some(who),
            ..Default::default()
        };
        Some(own)
    }

    /// The next step towards having the horse, once somebody wants him. Returns what went wrong, once.
    pub fn load_horse(
        &mut self,
        r: &mut Renderer,
        wanted: bool,
        steed: &'static Steed,
    ) -> Option<String> {
        let horse = &mut self.horse;
        if wanted && !horse.is(steed) {
            // Only one of them is on the card.
            r.mount = None;
            *horse = Horse {
                steed: Some(steed),
                ..Default::default()
            };
        }
        // After a failure he is asked for again when he is called again.
        horse.failed &= wanted;
        if horse.failed || !wanted && horse.body.rests() {
            return None;
        }
        let card = (&r.gpu, &r.pools);
        let why = (horse.body).load(card, &self.files, &mut r.mount, steed.url.into(), true)?;
        (horse.failed, horse.body) = (true, Body::default());
        Some(why)
    }
    /// The place in `HAVE`, once he is wanted.
    pub fn have_horse(&self, steed: &'static Steed) -> usize {
        match self.horse.body.state {
            _ if !self.horse.is(steed) => LOADS,
            _ if self.horse.failed => GONE,
            State::Ready => ON,
            _ => LOADS,
        }
    }

    /// The card was lost, and with it all that was on it. Answers from the old one go nowhere.
    pub fn new_card(&mut self) {
        for body in (self.bodies.iter_mut()).chain([&mut self.horse.body]) {
            body.inbox = Inbox::default();
            body.state = if body.read.is_none() {
                State::Off
            } else {
                State::Here
            };
        }
    }

    /// Where the bodies' files go. Those of others' mounts go there too.
    pub fn files(&self) -> &Reused {
        &self.files
    }

    /// The place in `HAVE`. Where the zones say who one is, somebody else goes on until that one comes.
    pub fn have(&self, choice: Choice) -> usize {
        let ready = |b: &Body| matches!(b.state, State::Ready);
        let of = |who: Who| match seat(&self.bodies, who) {
            _ if self.failed(who) => 3,
            Some(own) if ready(&self.bodies[own]) => ON,
            _ => LOADS,
        };
        match choice {
            Choice::Nobody => 0,
            Choice::Always(who) => of(who),
            Choice::Zones if self.bodies.iter().any(ready) => ON,
            Choice::Zones => of(self.wanted).min(of(Who::SPIRIT)),
        }
    }

    /// Who has each seat, once their body is on the card and has learnt all that it ever will: whoever is drawn
    /// like it knows the same clips.
    pub fn seated(&self) -> [Option<Who>; SEATS] {
        std::array::from_fn(|i| {
            let b = &self.bodies[i];
            let learnt = b.learnt || self.moves.over();
            b.who.filter(|_| matches!(b.state, State::Ready) && learnt)
        })
    }

    /// Metres that the waves lift whoever is on foot or rides, as drawn.
    pub fn lifted(&self) -> f32 {
        self.now.as_ref().map_or(0.0, |n| n.floats)
    }

    /// The height of the water around whoever is on foot, in metres of the zone's cell.
    pub fn water(&self, r: &Renderer) -> Option<f32> {
        let who = self.now.as_ref()?.worn.who();
        r.heroes[seat(&self.bodies, who)?].as_ref()?.water()
    }

    /// Nobody is on foot, or they don't want to see anybody.
    pub fn leave(&mut self, r: &mut Renderer) {
        self.now = None;
        self.horse.under = Under::default();
        for painter in r.heroes.iter_mut().flatten().chain(&mut r.mount) {
            painter.stand(&r.pools, None, |_, _| {});
        }
    }

    /// Goes on for `dt` seconds. None: nobody is on foot, or no hero is here, so look from the eyes.
    /// `takes`: seconds in which one body turns into another.
    pub fn go(
        &mut self,
        r: &mut Renderer,
        on_foot: Option<OnFoot>,
        dt: f32,
        takes: f32,
    ) -> Option<Seat> {
        let Some(o) = on_foot else {
            self.leave(r);
            return None;
        };
        let bodies = &self.bodies;
        let here = |who| seat(bodies, who).is_some_and(|s| r.heroes[s].is_some());
        let first = self.now.is_none();
        match &mut self.now {
            Some(now) => {
                if !now.worn.go(self.wanted, here, dt, takes) {
                    self.leave(r);
                    return None;
                }
            }
            None => {
                self.now = Some(Now {
                    worn: Worn::new(self.wanted, here)?,
                    players: Default::default(),
                    follow: Follow::new(),
                    sun: 1.0,
                    floats: 0.0,
                });
            }
        }
        let now = self.now.as_mut()?;
        let (pools, heroes) = (&r.pools, &mut r.heroes);
        let mut motion = Motion {
            velocity: o.feet.velocity(),
            on_ground: o.feet.stands(),
            again: o.feet.jumped_again(),
            glides: o.feet.glides(),
            swims: o.feet.swims(),
            waves: o.waves,
            ..Default::default()
        };
        // The ground under the feet, or under the hooves.
        let ground = o.eyes.moved(Vec3::NEG_Y * o.feet.over());
        let on_horse = o.feet.is_on_horse();
        let ride = o.feet.riding().map(ride_of);
        // A ship that they have left stays where it is.
        let left =
            (o.feet.left_ship()).filter(|s| self.horse.steed.is_some_and(|h| h.mount == s.0));
        let rides = match left {
            Some((_, at, riding, _)) => Some((ride_of(riding), at)),
            None => ride.filter(|_| on_horse).map(|r| (r, ground)),
        };
        let mount = r.mount.as_ref().map(|p| p.hero());
        if let (Some(r), true) = (o.feet.riding(), on_horse) {
            motion.trim = [-r.helm, r.sail];
        }
        let goes = left.map_or(motion, |(_, _, riding, velocity)| Motion {
            velocity,
            on_ground: true,
            trim: [-riding.helm, 0.0],
            ..Default::default()
        });
        let seen = Seen {
            near: true,
            far: None,
        };
        if o.feet.took() {
            self.horse.under.is_there();
        }
        motion.sits = (self.horse.steed)
            .and_then(|steed| (self.horse.under).go(mount, steed, seen, rides, goes, dt))
            .filter(|_| on_horse);
        if !on_horse {
            motion.ride = ride;
            motion.climb = o.feet.climbing().map(|c| Climb {
                yaw: c.into.x.atan2(c.into.z),
                ahead: c.edge[0],
                holds: match c.how {
                    How::Ledge => Holds::Edge(c.edge[1]),
                    How::Ladder => Holds::Rungs(c.part * c.high),
                    How::Wall => Holds::Wall(Vec2::new(-c.speed[1], c.speed[0])),
                },
            });
        }

        // A ship that turns under them turns them too, and a lift takes the camera along.
        let [turned, lifted] = o.feet.moved_by_it();
        now.follow.rise(lifted);
        for player in now.players.iter_mut().flatten() {
            player.turn_by(turned);
        }

        // Who comes takes over the step from who was there, and what is known of the water.
        let mut comes = [false; SEATS];
        // What of each seat's body is there now.
        let parts: [Option<Part>; SEATS] =
            std::array::from_fn(|i| self.bodies[i].who.and_then(|who| now.worn.part(who)));
        for i in 0..SEATS {
            if now.players[i].is_some() || parts[i].is_none() {
                continue;
            }
            let was = (0..SEATS).find(|&k| k != i && now.players[k].is_some());
            let was = was.and_then(|k| now.players[k].as_ref().zip(heroes[k].as_ref()));
            let water = was.and_then(|(_, p)| p.water());
            let hero = heroes[i].as_ref()?.hero();
            let player = match was {
                Some((player, p)) => player.becomes(p.hero(), hero),
                // The body faces +z without a turn, the camera -z.
                None => Player::new(hero, o.yaw + std::f32::consts::PI),
            };
            (now.players[i], comes[i]) = (Some(player), true);
            heroes[i].as_mut()?.told_of_water(water);
        }
        for i in 0..SEATS {
            if parts[i].is_some() {
                now.players[i]
                    .as_mut()?
                    .go(heroes[i].as_ref()?.hero(), motion, dt);
                continue;
            }
            now.players[i] = None;
            if let Some(painter) = &mut heroes[i] {
                painter.stand(pools, None, |_, _| {});
            }
        }

        // Solid things count from the middle of the cell that the feet keep, until they look round again.
        let base = o.feet.middle();
        let feet = ground;
        let water = heroes[seat(&self.bodies, now.worn.who())?]
            .as_ref()?
            .water();
        let swims_at = feet.from(base);
        let still = (o.feet.under_water(swims_at)).filter(|_| motion.swims == Some(false));
        let afloat = o.feet.is_afloat();
        // A boat's ground is the still water.
        let still = if afloat { Some(0.0) } else { still };
        let off = still.zip(water).map(|(up, high)| high - feet.pos.y - up);
        let was = now.floats;
        now.floats = floats(now.floats, off, dt);
        // Not into the ground or a jetty.
        let lift = Vec3::Y * now.floats;
        let part_up = match o.feet.sweep(0.25, swims_at + Vec3::Y * 0.9, lift) {
            Some(hit) if now.floats != 0.0 => hit.part,
            _ => 1.0,
        };
        let feet = feet.moved(lift * part_up);
        if afloat {
            let climbs = (now.floats - was) / dt.max(1e-3);
            (self.horse.under).goes_with_waves(feet, climbs, motion.velocity, dt);
        }
        let at = feet.from(base);
        let look = Look {
            feet: at
                + Vec3::Y
                    * match self.horse.steed {
                        Some(s) if on_horse => s.higher,
                        _ => 0.0,
                    },
            velocity: motion.velocity,
            turn: o.turn,
            aspect: o.aspect,
            // Who dives is looked at from under the water.
            water: water.filter(|_| !first && !o.feet.dives()),
            within: (o.feet.dives()).then(|| o.feet.water_round(at)).flatten(),
            fast: match motion.sits {
                Some(s) if on_horse => {
                    let [least, more] = self.horse.steed.map_or([0.0; 2], |s| s.farther);
                    least + more * s.fast
                }
                _ => motion.ride.map_or(0.0, |r| r.speed),
            },
        };
        let shot = now.follow.go(look, dt, |from, way| {
            o.feet.looks(LENS, from, way).map_or(1.0, |h| h.part)
        });
        let eye = base.moved(shot.eye);

        let ease = 1.0 - (-dt / EASE).exp();
        let (space, to_sun) = o.light;
        let chest = at + Vec3::Y * 1.2;
        let lit = o.feet.sweep(0.05, chest, to_sun * SUN).is_none();
        now.sun += (lit as u8 as f32 - now.sun) * ease;
        let low = at + Vec3::Y * 0.15;
        let feet_lit = o.feet.sweep(0.05, low, to_sun * SUN).is_none();
        let sky = 1.0 + (UNDER_ROOF - 1.0) * now.follow.roof();
        let (mut its_sun, mut its_feet_lit) = (now.sun, feet_lit);
        if let Some((_, ship, ..)) = left {
            let deck = ship.from(base) + Vec3::Y * 1.5;
            its_feet_lit = o.feet.sweep(0.05, deck, to_sun * SUN).is_none();
            its_sun = self.horse.sun + (its_feet_lit as u8 as f32 - self.horse.sun) * ease;
        }
        self.horse.sun = its_sun;
        for i in 0..SEATS {
            let (Some(player), Some(mut part)) = (&now.players[i], parts[i]) else {
                continue;
            };
            if on_horse {
                // From then on their shadow is in his.
                part.shade *= 1.0 - self.horse.under.shows;
            }
            let stand = Stand {
                feet: feet.pos,
                from_camera: feet.from(eye),
                yaw: player.yaw(),
                space,
                light: [now.sun, sky],
                follow: if comes[i] {
                    1.0
                } else {
                    1.0 - (-dt / BAKED).exp()
                },
                feet_lit,
                to_sun,
                shows: shot.shows,
                board: match (player.rides(), afloat) {
                    (true, _) => DIPS,
                    // The still water is at their feet, or a little below.
                    (_, true) => -DIPS,
                    _ => 0.0,
                },
                lifted: lift.y * part_up,
                part,
                other: false,
            };
            heroes[i]
                .as_mut()?
                .stand(pools, Some(stand), |hero, bones| {
                    player.matrices(hero, bones)
                });
        }
        r.ridden = on_horse;
        if let Some(painter) = &mut r.mount {
            let (player, stands) = (&self.horse.under.player, self.horse.under.stands);
            let clears = self.horse.steed.map_or(0.0, |s| s.clears);
            painter.clear(o.eyes.from(eye), clears);
            let shown = if left.is_some() { 1.0 } else { shot.shows };
            let stand = player.as_ref().zip(stands).map(|(p, (at, yaw))| {
                let stand = Stand {
                    feet: at.pos,
                    from_camera: at.from(eye),
                    yaw,
                    space,
                    light: [its_sun, sky],
                    follow: 1.0 - (-dt / BAKED).exp(),
                    feet_lit: its_feet_lit,
                    to_sun,
                    shows: shown * self.horse.under.shows,
                    board: 0.0,
                    lifted: 0.0,
                    part: Part::ALL,
                    other: false,
                };
                (p, stand)
            });
            let tilt = self.horse.under.tilt;
            painter.stand(pools, stand.map(|s| s.1), |hero, bones| {
                if let Some((player, _)) = stand {
                    player.matrices_on(hero, tilt, bones);
                }
            });
        }
        Some(Seat {
            at: eye,
            turn: shot.turn,
            fov: shot.fov,
        })
    }
}

impl Horse {
    fn is(&self, steed: &'static Steed) -> bool {
        self.steed.is_some_and(|s| std::ptr::eq(s, steed))
    }
}

thread_local! {
    /// The loaders wait because the server has asked for a pause, so this worker does too.
    pub static PAUSED: Cell<bool> = const { Cell::new(false) };
}

fn read(file: &[u8]) -> Result<Hero, String> {
    Hero::read(file).map_err(|e| e.to_string())
}

/// A file as it came, in the browser's memory. The browser would keep it until it tidies up, a whole file of every zone
/// that one has been in, so it goes as soon as nobody has it.
struct Came(Uint8Array);
impl Drop for Came {
    fn drop(&mut self) {
        let_go(&self.0);
    }
}

/// Copies a file into this worker's own memory.
fn lay(came: Came, files: &Reused) -> Room {
    let long = came.0.length() as usize;
    let mut bytes = files.take(long);
    bytes.resize(long, 0);
    came.0.copy_to(&mut bytes);
    bytes
}

/// After everything that the world still wants, unless the player waits for it. While the line is gone, or the server has
/// a fault, it asks again now and then: an error means that the file can't be had at all.
pub async fn fetch(url: &str, soon: bool) -> Result<Vec<u8>, String> {
    Ok(again(url, soon, None).await?.0.to_vec())
}
/// The same, but not brought into this worker's memory.
#[cfg(target_arch = "wasm32")]
pub async fn fetch_there(url: &str) -> Result<Uint8Array, String> {
    let mut came = again(url, false, None).await?;
    Ok(std::mem::replace(&mut came.0, Uint8Array::new_with_length(0)))
}
/// The same for a part of it, or as much of that as there is.
/// One try. None: the line broke, or the server had a fault.
pub async fn fetch_part(url: &str, part: std::ops::Range<u64>) -> Result<Option<Vec<u8>>, String> {
    Ok(once(url, false, Some(&part)).await?.map(|b| b.0.to_vec()))
}
async fn again(url: &str, soon: bool, part: Option<std::ops::Range<u64>>) -> Result<Came, String> {
    let mut breaks = 0;
    loop {
        if let Some(file) = once(url, soon, part.as_ref()).await? {
            return Ok(file);
        }
        let wait = after_break(breaks, js_sys::Math::random());
        let _ = JsFuture::from(sleep((wait * 1000.0) as i32)).await;
        breaks += 1;
    }
}

/// None: the line broke, or the server had a fault.
async fn once(url: &str, soon: bool, part: Option<&std::ops::Range<u64>>) -> Result<Option<Came>, String> {
    let text = |e: JsValue| message(&e);
    let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
    let ask = obj(&[("priority", if soon { "high" } else { "low" }.into())]);
    if let Some(p) = part {
        let range = format!("bytes={}-{}", p.start, p.end - 1);
        set(&ask, "headers", &obj(&[("Range", range.into())]));
    }
    let mut pause = Pause::default();
    let response: Response = loop {
        while PAUSED.get() {
            let _ = JsFuture::from(sleep(500)).await;
        }
        let response = scope.fetch_with_str_and_init(url, ask.unchecked_ref());
        let Ok(response) = JsFuture::from(response).await else {
            return Ok(None);
        };
        let response: Response = response.unchecked_into();
        // The server wants a pause. Nothing is wrong with the file, so nobody hears of it.
        let Some(asked) = refusal(&response) else {
            break response;
        };
        let wait = pause.again(asked, js_sys::Math::random());
        let _ = JsFuture::from(sleep((wait * 1000.0) as i32)).await;
    };
    match response.status() {
        500.. => return Ok(None),
        _ if response.ok() => {}
        status => return Err(format!("{url}: status {status}")),
    }
    let bytes = response.array_buffer().map_err(text)?;
    let bytes = JsFuture::from(bytes).await.ok();
    // Some servers send all of it whatever they are asked.
    let (whole, all) = (response.status() != 206, bytes.map(|b| Uint8Array::new(&b)));
    Ok(all.map(|b| {
        Came(match part.filter(|_| whole) {
            Some(p) => b.subarray(p.start as u32, p.end.min(b.length().into()) as u32),
            None => b,
        })
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Whoever changes who they are, with somebody of a third kind beside them: who is wanted then, and the seat that
    /// is left for somebody new.
    fn change(
        new: Who,
        worn: Who,
        beside: Who,
        failed: impl Fn(Who) -> bool,
    ) -> ([Option<Who>; SEATS], Option<usize>) {
        let bodies = [worn, Who::SPIRIT, beside].map(|who| Body {
            who: Some(who),
            ..Default::default()
        });
        let at = WorldPos::new([0, 0], Vec3::ZERO);
        let other = Other {
            id: 1,
            choice: Choice::Always(beside),
            at: WorldPos::new([0, 0], Vec3::new(0.0, 0.0, -5.0)),
            velocity: Vec3::ZERO,
            yaw: 0.0,
            on_ground: true,
            stance: Default::default(),
            waves: None,
            name: None,
            steed: None,
            ride: None,
            empty: false,
            shows: 1.0,
        };
        let seated = |who| seat(&bodies, who).is_some();
        let mut wants = [None; SEATS];
        wants[0] = Some(new);
        room_for_new(&mut wants, Some(worn), |who| !seated(who) && !failed(who));
        crowd_wants(&mut wants, &[other], at, |_| None, seated);
        (wants, free_seat(&bodies, &wants, |who| who == worn))
    }

    #[test]
    fn with_others_beside_one_somebody_new_still_gets_a_seat() {
        let [a, b, c] = [2, 3, 4].map(Who::made_up);
        // Not that of the one who is worn until then, nor the spirit's.
        assert_eq!(change(a, b, c, |_| false).1, Some(2));
    }

    #[test]
    fn whoever_cannot_be_had_takes_nobodys_seat_for_good() {
        let [a, b, c] = [2, 3, 4].map(Who::made_up);
        let (wants, _) = change(a, b, c, |who| who == a);
        assert_eq!(wants, [Some(a), Some(Who::SPIRIT), Some(c)]);
    }

    #[test]
    fn whoever_has_a_seat_already_takes_nobody_elses() {
        let [b, c] = [3, 4].map(Who::made_up);
        let mut wants = [Some(c), None, None];
        room_for_new(&mut wants, Some(b), |who| who != c);
        assert_eq!(wants, [Some(c), None, None]);
    }
}
