//! Somebody seen from behind while on foot: the spirit, or Rook with `?hero=1` or `engine2.hero("rook")`. Loads
//! them once the player is let in, plays them by how the walker moves, and says from where to look. With
//! `?hero=0` nothing here does anything.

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
use crate::feet::Feet;
use crate::params::Who;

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

#[derive(Default)]
pub struct Walks {
    /// Who is wanted. Until they are here, whoever was here before goes on.
    who: Who,
    state: State,
    inbox: Inbox,
    file: Rc<Vec<u8>>,
    /// Goes on from frame to frame while on foot.
    now: Option<Now>,
}
struct Now {
    player: Player,
    follow: Follow,
    sun: f32,
}

impl Walks {
    /// Every frame once the player is let in: takes the next step towards having it. Returns what went
    /// wrong, once. `soon`: the player waits for it.
    pub fn load(&mut self, r: &mut Renderer, who: Who, soon: bool) -> Option<String> {
        if who != self.who {
            // The browser keeps the file of the one before, for the way back.
            let now = self.now.take();
            *self = Self {
                who,
                now,
                ..Self::default()
            };
        }
        let news = self.inbox.borrow_mut().take();
        match news {
            Some(News::File(file)) => (self.file, self.state) = (Rc::new(file), State::Here),
            Some(News::Painter(p)) => {
                if let Some(now) = &mut self.now {
                    now.player = Player::new(p.hero(), now.player.yaw());
                }
                (r.hero, self.state) = (Some(*p), State::Ready);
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

    /// The card was lost, and with it all that was on it. Answers from the old one go nowhere.
    pub fn new_card(&mut self) {
        self.inbox = Inbox::default();
        self.state = match self.state {
            State::Failed => State::Failed,
            _ if self.file.is_empty() => State::Off,
            _ => State::Here,
        };
    }

    /// The place in `HAVE`, for who is wanted.
    pub fn have(&self, wanted: Option<Who>) -> usize {
        let Some(who) = wanted else { return 0 };
        if who != self.who {
            return LOADS;
        }
        match self.state {
            State::Failed => 3,
            State::Ready => 2,
            _ => LOADS,
        }
    }

    /// Nobody is on foot, or they don't want to see anybody.
    pub fn leave(&mut self, r: &mut Renderer) {
        self.now = None;
        if let Some(painter) = &mut r.hero {
            painter.stand(&r.pools, None, |_, _| {});
        }
    }

    /// Goes on for `dt` seconds. None: nobody is on foot, or the hero isn't here, so look from the eyes.
    pub fn go(&mut self, r: &mut Renderer, on_foot: Option<OnFoot>, dt: f32) -> Option<Seat> {
        let Some(o) = on_foot else {
            self.leave(r);
            return None;
        };
        let painter = r.hero.as_mut()?;
        // The body faces +z without a turn, the camera -z.
        let ahead = o.yaw + std::f32::consts::PI;
        let first = self.now.is_none();
        let now = self.now.get_or_insert_with(|| Now {
            player: Player::new(painter.hero(), ahead),
            follow: Follow::new(),
            sun: 1.0,
        });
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
        now.player.go(painter.hero(), motion, dt);

        // Solid things count from the middle of the cell that the feet keep, until they look round again.
        let base = o.feet.middle();
        let feet = o.eyes.moved(Vec3::NEG_Y * EYES);
        let at = feet.from(base);
        let look = Look {
            feet: at,
            velocity: motion.velocity,
            turn: o.turn,
            aspect: o.aspect,
            water: painter.water().filter(|_| !first),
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
        let stand = Stand {
            feet: feet.pos,
            from_camera: feet.from(eye),
            yaw: now.player.yaw(),
            space,
            light: [now.sun, sky],
            follow: if first {
                1.0
            } else {
                1.0 - (-dt / BAKED).exp()
            },
            feet_lit,
            to_sun,
            shows: shot.shows,
            board: if now.player.rides() { DIPS } else { 0.0 },
        };
        let player = &now.player;
        painter.stand(&r.pools, Some(stand), |hero, bones| {
            player.matrices(hero, bones)
        });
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
