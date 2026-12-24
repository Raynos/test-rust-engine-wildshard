//! Somebody seen from behind while on foot: the spirit, or the hero of the zone one is in (`change.rs`), or whom
//! `?hero=` and `engine2.hero()` say. Loads them once the player is let in, plays them by how the walker moves,
//! turns one into the other, and says from where to look. With `?hero=0` nothing here does anything.

use std::cell::RefCell;
use std::rc::Rc;

use glam::{Quat, Vec3};
use gpu::hero::{DIPS, HeroPainter, Part, Stand, Tools};
use gpu::js::{message, obj};
use gpu::renderer::Renderer;
use hero::{Climb, Follow, Hero, LENS, Look, Motion, Player, Ride};
use js_sys::Uint8Array;
use touch::EYES;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{DedicatedWorkerGlobalScope, Response};

use crate::camera::WorldPos;
use crate::change::{Place, Worn, ahead};
use crate::feet::Feet;
use crate::floats::floats;
use crate::moves::Moves;
use crate::params::Choice;
use crate::who::Who;

/// Something this many metres off, on the way to the sun, still lays its shadow on it.
const SUN: f32 = 80.0;
/// Seconds in which it goes from the sun into a shadow.
const EASE: f32 = 0.12;
/// Seconds in which the zone's baked light follows the ground.
const BAKED: f32 = 0.35;
/// How much of the sky gets under a roof, until the ground there is in view.
const UNDER_ROOF: f32 = 0.55;

/// Faster than this, in metres a second, one only flies past. A board does 40.
const HURRIES: f32 = 60.0;

/// What `engine2.hero()` says.
pub const HAVE: [&str; 4] = ["off", "loading", "on", "failed"];
pub const LOADS: usize = 1;
const ON: usize = 2;

#[derive(Default)]
enum State {
    /// Nobody has asked for it.
    #[default]
    Off,
    /// A request or the card is at work.
    Busy,
    /// Here, but not on this card.
    Here,
    Ready,
}

enum News {
    File(Vec<u8>),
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
}

/// One of the `SEATS`: somebody's body, here or on its way.
#[derive(Default)]
struct Body {
    who: Option<Who>,
    state: State,
    inbox: Inbox,
    file: Rc<Vec<u8>>,
    /// It has the `Moves` too.
    learnt: bool,
}

impl Body {
    /// The next step towards having it. Returns what went wrong, once.
    fn load(&mut self, r: &mut Renderer, seat: usize, soon: bool) -> Option<String> {
        let who = self.who?;
        let news = self.inbox.borrow_mut().take();
        match news {
            Some(News::File(file)) => (self.file, self.state) = (Rc::new(file), State::Here),
            Some(News::Painter(p)) => {
                (r.heroes[seat], self.state) = (Some(*p), State::Ready);
                self.learnt = false;
            }
            Some(News::Failed(why)) => return Some(format!("no hero: {why}")),
            None => {}
        }
        match self.state {
            State::Off => {
                self.state = State::Busy;
                let inbox = self.inbox.clone();
                spawn_local(async move {
                    let news = fetch(&who.url(), soon)
                        .await
                        .map_or_else(News::Failed, News::File);
                    *inbox.borrow_mut() = Some(news);
                });
            }
            State::Here => {
                self.state = State::Busy;
                let made = Hero::read(&self.file)
                    .map_err(|e| e.to_string())
                    .and_then(|h| Ok((Tools::new(&r.gpu, &r.pools, &h, &self.file)?, h)));
                let (inbox, file) = (self.inbox.clone(), self.file.clone());
                spawn_local(async move {
                    let made = match made {
                        Ok((tools, hero)) => HeroPainter::new(tools, hero, &file).await,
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
    fn rests(&self) -> bool {
        matches!(self.state, State::Off | State::Ready)
    }
}

/// So many of all heroes are here at once, however many there are.
const SEATS: usize = gpu::hero::SEATS;

#[derive(Default)]
pub struct Walks {
    bodies: [Body; SEATS],
    moves: Moves,
    /// Those that can't be had, a bit for each `Who`. Where one is wanted, somebody else goes on.
    failed: u32,
    place: Place,
    /// Who was wanted in the last frame.
    wanted: Who,
    /// Goes on from frame to frame while on foot.
    now: Option<Now>,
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

/// The seat that somebody has.
fn seat(bodies: &[Body; SEATS], who: Who) -> Option<usize> {
    bodies.iter().position(|b| b.who == Some(who))
}

impl Walks {
    /// Every frame once the player is let in: finds out who is wanted there, and takes the next step towards
    /// having them, and then whoever may be wanted soon. Whoever isn't gives up their seat for that. Returns what went
    /// wrong, once. `way`: where one is, and metres a second. `soon`: the player waits for it.
    pub fn load(
        &mut self,
        r: &mut Renderer,
        choice: Choice,
        way: (WorldPos, Vec3),
        hero_of: impl Fn([i32; 2]) -> Option<Who>,
        soon: bool,
    ) -> Option<String> {
        let (at, velocity) = way;
        let mut wants = [None; SEATS];
        match choice {
            Choice::Nobody => return None,
            Choice::Always(who) => wants[0] = Some(who),
            Choice::Zones => {
                let who = self.place.who(at, self.now.is_none(), &hero_of);
                wants[0] = Some(who);
                let here = |who| seat(&self.bodies, who).is_some();
                let next = ahead(at, velocity, &hero_of, here);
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
        self.wanted = wants[0]?;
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
                let why = body.load(r, own, soon && who == self.wanted);
                if why.is_some() {
                    self.failed |= 1 << who.number();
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
        self.failed & 1 << who.number() != 0
    }

    /// A seat for somebody new: an empty one, or that of somebody who isn't wanted and whom nobody sees.
    fn free(&mut self, r: &mut Renderer, wants: &[Option<Who>], who: Who) -> Option<usize> {
        let worn = |who| (self.now.as_ref()).is_some_and(|n| n.worn.part(who).is_some());
        let empty = self.bodies.iter().position(|b| b.who.is_none());
        let own = empty.or_else(|| {
            let idle = |b: &Body| b.who.is_some_and(|w| !wants.contains(&Some(w)) && !worn(w));
            self.bodies.iter().position(idle)
        })?;
        // With the painter goes all that it has on the card, and with the inbox whatever is still on its way.
        r.heroes[own] = None;
        self.bodies[own] = Body {
            who: Some(who),
            ..Default::default()
        };
        Some(own)
    }

    /// The card was lost, and with it all that was on it. Answers from the old one go nowhere.
    pub fn new_card(&mut self) {
        for body in &mut self.bodies {
            body.inbox = Inbox::default();
            body.state = if body.file.is_empty() {
                State::Off
            } else {
                State::Here
            };
        }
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

    /// The height of the water around whoever is on foot, in metres of the zone's cell.
    pub fn water(&self, r: &Renderer) -> Option<f32> {
        let who = self.now.as_ref()?.worn.who();
        r.heroes[seat(&self.bodies, who)?].as_ref()?.water()
    }

    /// Nobody is on foot, or they don't want to see anybody.
    pub fn leave(&mut self, r: &mut Renderer) {
        self.now = None;
        for painter in r.heroes.iter_mut().flatten() {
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
        let motion = Motion {
            velocity: o.feet.velocity(),
            on_ground: o.feet.stands(),
            again: o.feet.jumped_again(),
            glides: o.feet.glides(),
            swims: o.feet.swims(),
            ride: o.feet.riding().map(|r| Ride {
                yaw: r.yaw,
                bank: r.bank,
                speed: r.speed,
                low: r.low,
                face: r.face,
            }),
            climb: o.feet.climbing().map(|c| Climb {
                yaw: c.into.x.atan2(c.into.z),
            }),
        };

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
        let feet = o.eyes.moved(Vec3::NEG_Y * EYES);
        let water = heroes[seat(&self.bodies, now.worn.who())?]
            .as_ref()?
            .water();
        let swims_at = feet.from(base);
        let still = (o.feet.under_water(swims_at)).filter(|_| motion.swims == Some(false));
        let off = still.zip(water).map(|(up, high)| high - feet.pos.y - up);
        now.floats = floats(now.floats, off, dt);
        // Not into the ground or a jetty.
        let lift = Vec3::Y * now.floats;
        let part = match o.feet.sweep(0.25, swims_at + Vec3::Y * 0.9, lift) {
            Some(hit) if now.floats != 0.0 => hit.part,
            _ => 1.0,
        };
        let feet = feet.moved(lift * part);
        let at = feet.from(base);
        let look = Look {
            feet: at,
            velocity: motion.velocity,
            turn: o.turn,
            aspect: o.aspect,
            // Who dives is looked at from under the water.
            water: water.filter(|_| !first && motion.swims != Some(true)),
            fast: motion.ride.map_or(0.0, |r| r.speed),
        };
        let shot = now.follow.go(look, dt, |from, way| {
            o.feet.sweep(LENS, from, way).map_or(1.0, |h| h.part)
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
        for i in 0..SEATS {
            let (Some(player), Some(part)) = (&now.players[i], parts[i]) else {
                continue;
            };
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
                board: if player.rides() { DIPS } else { 0.0 },
                part,
            };
            heroes[i]
                .as_mut()?
                .stand(pools, Some(stand), |hero, bones| {
                    player.matrices(hero, bones)
                });
        }
        Some(Seat {
            at: eye,
            turn: shot.turn,
            fov: shot.fov,
        })
    }
}

/// After everything that the world still wants, unless the player waits for it.
pub async fn fetch(url: &str, soon: bool) -> Result<Vec<u8>, String> {
    let text = |e: JsValue| message(&e);
    let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
    let ask = obj(&[("priority", if soon { "high" } else { "low" }.into())]);
    let response = JsFuture::from(scope.fetch_with_str_and_init(url, ask.unchecked_ref()))
        .await
        .map_err(text)?;
    let response: Response = response.unchecked_into();
    if !response.ok() {
        return Err(format!("{url}: status {}", response.status()));
    }
    let bytes = response.array_buffer().map_err(text)?;
    let bytes = JsFuture::from(bytes).await.map_err(text)?;
    Ok(Uint8Array::new(&bytes).to_vec())
}
