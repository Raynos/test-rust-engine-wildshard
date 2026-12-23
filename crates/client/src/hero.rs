//! Somebody seen from behind while on foot: the spirit, or the hero of the zone one is in (`change.rs`), or whom
//! `?hero=` and `engine2.hero()` say. Loads them once the player is let in, plays them by how the walker moves,
//! turns one into the other, and says from where to look. With `?hero=0` nothing here does anything.

use std::cell::RefCell;
use std::rc::Rc;

use glam::{Quat, Vec3};
use gpu::hero::{DIPS, HeroPainter, Stand, Tools};
use gpu::js::{message, obj};
use gpu::renderer::Renderer;
use hero::{Follow, Hero, LENS, Look, Motion, Player, Ride};
use js_sys::Uint8Array;
use touch::EYES;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{DedicatedWorkerGlobalScope, Response};

use crate::camera::WorldPos;
use crate::change::{Place, Worn, ahead};
use crate::feet::Feet;
use crate::params::{Choice, Who};

/// Something this many metres off, on the way to the sun, still lays its shadow on it.
const SUN: f32 = 80.0;
/// Seconds in which it goes from the sun into a shadow.
const EASE: f32 = 0.12;
/// Seconds in which the zone's baked light follows the ground.
const BAKED: f32 = 0.35;
/// How much of the sky gets under a roof, until the ground there is in view.
const UNDER_ROOF: f32 = 0.55;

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
    /// It can't be had. On foot one sees with one's own eyes, as ever.
    Failed,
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

/// One body on its way here.
#[derive(Default)]
struct Body {
    state: State,
    inbox: Inbox,
    file: Rc<Vec<u8>>,
}

impl Body {
    /// The next step towards having it. Returns what went wrong, once.
    fn load(&mut self, r: &mut Renderer, who: Who, soon: bool) -> Option<String> {
        let news = self.inbox.borrow_mut().take();
        match news {
            Some(News::File(file)) => (self.file, self.state) = (Rc::new(file), State::Here),
            Some(News::Painter(p)) => {
                (r.heroes[who as usize], self.state) = (Some(*p), State::Ready);
            }
            Some(News::Failed(why)) => {
                self.state = State::Failed;
                return Some(format!("no hero: {why}"));
            }
            None => {}
        }
        match self.state {
            State::Off => {
                self.state = State::Busy;
                let inbox = self.inbox.clone();
                spawn_local(async move {
                    let news = fetch(who.url(), soon)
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
        matches!(self.state, State::Off | State::Ready | State::Failed)
    }
}

#[derive(Default)]
pub struct Walks {
    /// By `Who`.
    bodies: [Body; 2],
    place: Place,
    /// Who was wanted in the last frame.
    wanted: Who,
    /// Goes on from frame to frame while on foot.
    now: Option<Now>,
}
struct Now {
    worn: Worn,
    /// By `Who`: those that one sees.
    players: [Option<Player>; 2],
    follow: Follow,
    sun: f32,
}

const ALL: [Who; 2] = [Who::Spirit, Who::Rook];

impl Walks {
    /// Every frame once the player is let in: finds out who is wanted there, and takes the next step towards
    /// having them, and then whoever may be wanted soon. Returns what went wrong, once. `soon`: the player
    /// waits for it.
    pub fn load(
        &mut self,
        r: &mut Renderer,
        choice: Choice,
        at: WorldPos,
        hero_of: impl Fn([i32; 2]) -> Option<Who>,
        soon: bool,
    ) -> Option<String> {
        let next;
        (self.wanted, next) = match choice {
            Choice::Nobody => return None,
            Choice::Always(who) => (who, None),
            Choice::Zones => match self.place.who(at, self.now.is_none(), &hero_of) {
                Who::Spirit => (Who::Spirit, ahead(at, hero_of)),
                hero => (hero, Some(Who::Spirit)),
            },
        };
        let (who, other) = (self.wanted, self.wanted.other());
        let wrong = self.bodies[who as usize].load(r, who, soon);
        // One begins after the other, but what is on its way comes in any case.
        let begins = next.is_some() && self.bodies[who as usize].rests();
        let body = &mut self.bodies[other as usize];
        if begins || !body.rests() {
            return wrong.or(body.load(r, other, false));
        }
        wrong
    }

    /// The card was lost, and with it all that was on it. Answers from the old one go nowhere.
    pub fn new_card(&mut self) {
        for body in &mut self.bodies {
            body.inbox = Inbox::default();
            body.state = match body.state {
                State::Failed => State::Failed,
                _ if body.file.is_empty() => State::Off,
                _ => State::Here,
            };
        }
    }

    /// The place in `HAVE`. Where the zones say who one is, the other goes on until that one comes.
    pub fn have(&self, choice: Choice) -> usize {
        let of = |who: Who| match self.bodies[who as usize].state {
            State::Failed => 3,
            State::Ready => ON,
            _ => LOADS,
        };
        match choice {
            Choice::Nobody => 0,
            Choice::Always(who) => of(who),
            Choice::Zones if of(self.wanted.other()) == ON => ON,
            Choice::Zones => of(self.wanted),
        }
    }

    /// The height of the water around whoever is on foot, in metres of the zone's cell.
    pub fn water(&self, r: &Renderer) -> Option<f32> {
        let who = self.now.as_ref()?.worn.who();
        r.heroes[who as usize].as_ref()?.water()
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
        let here = |who: Who| r.heroes[who as usize].is_some();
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
                    players: [None, None],
                    follow: Follow::new(),
                    sun: 1.0,
                });
            }
        }
        let now = self.now.as_mut()?;
        let (pools, heroes) = (&r.pools, &mut r.heroes);
        let motion = Motion {
            velocity: o.feet.velocity(),
            on_ground: o.feet.stands(),
            ride: o.feet.riding().map(|r| Ride {
                yaw: r.yaw,
                bank: r.bank,
                speed: r.speed,
                low: r.low,
                face: r.face,
            }),
        };

        // Who comes takes over the step from who was there, and what is known of the water.
        let mut comes = [false; 2];
        for who in ALL {
            let (i, k) = (who as usize, who.other() as usize);
            if now.players[i].is_some() || now.worn.part(who).is_none() {
                continue;
            }
            let was = now.players[k].as_ref().zip(heroes[k].as_ref());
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
        for who in ALL {
            let i = who as usize;
            if now.worn.part(who).is_some() {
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
        let at = feet.from(base);
        let water = heroes[now.worn.who() as usize].as_ref()?.water();
        let look = Look {
            feet: at,
            velocity: motion.velocity,
            turn: o.turn,
            aspect: o.aspect,
            water: water.filter(|_| !first),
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
        for who in ALL {
            let i = who as usize;
            let (Some(player), Some(part)) = (&now.players[i], now.worn.part(who)) else {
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
