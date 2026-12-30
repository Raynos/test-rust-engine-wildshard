//! The way in for a program of its own, in the place of the page: it starts the drawing worker, tells
//! it what the player does, and hears what it says. The program itself is in `crates/app`.

use std::cell::Cell;
use std::sync::{Arc, Mutex, PoisonError};

use gpu::js::{get, obj};
use js_sys::{Array, Float64Array};
use stand::Canvas;
use wasm_bindgen::prelude::*;
use web_sys::{MessageEvent, Worker};

/// Why a server ends a line.
pub use net::Why;

use crate::camera::keys;
use crate::flight::Pose;
use crate::params::Asked;
use crate::report::{FrameRow, Now};
use crate::shared::{In, Shared};
use crate::who::{Called, Who};

/// Which code made the tables that this engine takes. Another number, and a world doesn't fit it.
pub const FITS: &str = concat!(env!("TABLES_MADE_BY"), "-", env!("KINDS_MADE_BY"));

/// In a browser each worker has a memory of its own and counts in it. Here all threads share one.
pub mod alloc {
    pub fn count() -> u64 {
        0
    }
    pub fn memory_bytes() -> usize {
        0
    }
}

/// The page's second store, for a visit without a disk: a browser's cache. A program always has a disk.
pub mod stash {
    use web_sys::DedicatedWorkerGlobalScope;

    pub enum Stash {}

    pub async fn sweep(_: &DedicatedWorkerGlobalScope) {}

    impl Stash {
        pub async fn open(_: &DedicatedWorkerGlobalScope) -> Option<Stash> {
            None
        }
        pub async fn put(&self, _: usize, _: u32, _: &[u8]) -> bool {
            match *self {}
        }
        pub async fn read(&self, _: usize, _: &[u32]) -> Vec<Option<Vec<u8>>> {
            match *self {}
        }
    }
}

/// What loading took of the drawing thread's time. See `budget`.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Loading {
    pub pictures: u64,
    /// Milliseconds: of all of them together, and of the worst one.
    pub all: f64,
    pub worst: f64,
    /// Pictures of which it took more than it may.
    pub over: u64,
}
static LOADING: Mutex<Loading> = Mutex::new(Loading {
    pictures: 0,
    all: 0.0,
    worst: 0.0,
    over: 0,
});
/// Once a picture.
pub(crate) fn loading_took(ms: f64) {
    let mut l = LOADING.lock().unwrap_or_else(PoisonError::into_inner);
    l.pictures += 1;
    l.all += ms;
    l.worst = l.worst.max(ms);
    l.over += u64::from(ms > crate::budget::MS);
}
/// Since this was last asked.
pub fn loading() -> Loading {
    std::mem::take(&mut *LOADING.lock().unwrap_or_else(PoisonError::into_inner))
}

/// Starts a thread for one part of the engine.
pub fn spawn_worker(
    role: &str,
    fields: &[(&str, JsValue)],
    transfer: &Array,
) -> Result<Worker, JsValue> {
    let worker = web_sys::spawn(role, |data| Box::pin(play(data)))?;
    let mut all = vec![("role", role.into())];
    all.extend(fields.iter().map(|(k, v)| (*k, v.clone())));
    worker.post_message_with_transfer(&obj(&all), transfer)?;
    Ok(worker)
}

async fn play(data: JsValue) {
    match get(&data, "role").as_string().as_deref() {
        Some("draw") => {
            stand::hurry();
            crate::draw::start(data).await
        }
        Some("zone") => crate::loader::start(&data).await,
        Some("shaders") => crate::source::start(&data),
        _ => {}
    }
}

/// What the engine says.
#[derive(Clone, Debug)]
pub enum Said {
    /// It can't go on.
    Error(String),
    /// Anything else that it has a word for: its name and the text.
    Word(String, String),
    /// The request with this number is done.
    Done(u32),
}

/// The words that may be of use to somebody.
const WORDS: [&str; 14] = [
    "offer",
    "talk_look",
    "talk",
    "warning",
    "silent",
    "nobody",
    "lost",
    "again",
    "gpu_error",
    "machine",
    "card",
    "pools",
    "known",
    "zones",
];

/// Pieces of loading that have one name.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pieces {
    pub name: &'static str,
    pub count: u64,
    /// Milliseconds: of all of them together, and of the longest.
    pub all: f64,
    pub worst: f64,
}
static PIECES: Mutex<Vec<Pieces>> = Mutex::new(Vec::new());
pub(crate) fn piece_took(name: &'static str, ms: f64) {
    let mut all = PIECES.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(p) = all.iter_mut().find(|p| p.name == name) {
        (p.count, p.all, p.worst) = (p.count + 1, p.all + ms, p.worst.max(ms));
        return;
    }
    let (count, worst) = (1, ms);
    all.push(Pieces {
        name,
        count,
        all: ms,
        worst,
    });
}
/// Since this was last asked, the one with the longest piece first.
pub fn pieces() -> Vec<Pieces> {
    let mut all = std::mem::take(&mut *PIECES.lock().unwrap_or_else(PoisonError::into_inner));
    all.sort_by(|a, b| b.worst.total_cmp(&a.worst));
    all
}

/// What earlier starts told about the card. Whoever keeps it hands it to the next one: `share`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Before {
    /// The last text of `Said::Word("known", _)`.
    pub known: Option<String>,
    /// The size, from `Said::Word("pools", _)`, with which a start ended before its picture was there.
    pub died: Option<String>,
}

/// The running engine, as the thread sees it that started it.
pub struct Engine {
    shared: Shared,
    worker: Worker,
    held: Cell<i32>,
    /// The kinds of zone in this world, a line for each, once they are known.
    zones: Arc<Mutex<String>>,
}

/// Where the player is.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Place {
    /// The bare name of the zone's kind, or nothing.
    pub kind: String,
    /// In metres from the middle of the cell, to the right and to the back.
    pub at: [f64; 2],
    /// The same from the middle of the world.
    pub world: [f64; 2],
}

/// The key that has this name in a browser.
fn key_bit(code: &str) -> i32 {
    match code {
        "KeyW" => keys::FORWARD,
        "KeyS" => keys::BACK,
        "KeyA" => keys::LEFT,
        "KeyD" => keys::RIGHT,
        "KeyQ" => keys::DOWN,
        "KeyE" => keys::UP,
        "ShiftLeft" | "ShiftRight" => keys::RUN,
        "Space" => keys::JUMP,
        _ => 0,
    }
}

impl Engine {
    /// `query` is what would stand behind the `?` of the page's address: see `web/README.md`.
    pub fn start(
        canvas: &Arc<Canvas>,
        size: [u32; 2],
        query: &str,
        before: &Before,
        mut hear: impl FnMut(Said) + 'static,
    ) -> Result<Engine, String> {
        let shared = Shared::new(crate::report::frame::ROWS_OF_TESTS);
        shared.store(In::Width, size[0] as i32);
        shared.store(In::Height, size[1] as i32);
        let mut fields = vec![
            ("canvas", canvas.to_js()),
            ("shared", shared.to_js()),
            ("query", query.into()),
        ];
        for (name, text) in [("known", &before.known), ("died", &before.died)] {
            fields.extend(text.as_ref().map(|t| (name, t.as_str().into())));
        }
        let worker = spawn_worker("draw", &fields, &Array::new());
        let worker = worker.map_err(|e| gpu::js::message(&e))?;
        let (to, from) = std::sync::mpsc::channel();
        let failed = to.clone();
        let zones = Arc::<Mutex<String>>::default();
        let names = zones.clone();
        let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
            let data = e.data();
            let text = |name| get(&data, name).as_string();
            if let Some(why) = text("error") {
                let _ = to.send(Said::Error(why));
            } else if let Some(why) = text("refused") {
                let _ = to.send(Said::Word("refused".into(), why));
            } else if let Some(id) = get(&data, "id").as_f64() {
                let _ = to.send(Said::Done(id as u32));
            } else {
                for name in WORDS {
                    if let Some(t) = text(name) {
                        if name == "zones" {
                            names
                                .lock()
                                .unwrap_or_else(PoisonError::into_inner)
                                .clone_from(&t);
                        }
                        let _ = to.send(Said::Word(name.into(), t));
                    }
                }
            }
            from.try_iter().for_each(&mut hear);
        });
        worker.set_onmessage(Some(on_message.as_ref().unchecked_ref()));
        on_message.forget(); // lives as long as the worker
        worker.set_onerror(Some(&gpu::js::callback(move |e| {
            let why = gpu::js::message(&e);
            let _ = failed.send(Said::Error(format!("the drawing thread broke: {why}")));
        })));
        Ok(Engine {
            shared,
            worker,
            held: Cell::new(0),
            zones,
        })
    }

    /// A key goes down or up. `code` is its name in a browser, such as `KeyW`.
    pub fn key(&self, code: &str, is_down: bool) {
        let bit = key_bit(code);
        let held = self.held.get();
        self.held
            .set(if is_down { held | bit } else { held & !bit });
        self.shared.store(In::Keys, self.held.get());
        if is_down && self.shared.answers(code) {
            return;
        }
        let counts = match code {
            "KeyN" => In::Noclip,
            "KeyF" => In::Walk,
            "KeyB" => In::Board,
            "KeyH" => In::Horse,
            "KeyV" => In::Wave,
            "KeyE" => In::Use,
            "Hush" => In::Hush,
            "KeyP" => In::Autopilot,
            "Space" => In::Jump,
            _ => return,
        };
        if is_down {
            self.shared.add(counts, 1);
        }
    }

    /// All keys are up: somebody else has the keyboard now.
    pub fn let_go(&self) {
        self.held.set(0);
        self.shared.store(In::Keys, 0);
    }

    /// The mouse has moved by so many points.
    pub fn look(&self, right: i32, down: i32) {
        self.shared.add(In::LookX, right);
        self.shared.add(In::LookY, down);
    }

    /// Hundredths of a wheel's step, above 0 for ahead.
    pub fn wheel(&self, by: i32) {
        self.shared.add(In::Wheel, by.clamp(-300, 300));
    }

    /// The window has so many real pixels now, and so many of them make a point.
    pub fn resize(&self, size: [u32; 2], ratio: f64) {
        self.shared.store(In::Ratio, (ratio * 100.0).round() as i32);
        self.shared.store(In::Width, size[0] as i32);
        self.shared.store(In::Height, size[1] as i32);
    }

    /// Puts the camera there, and says `Said::Done(id)` once the picture is as good as it gets.
    pub fn go(&self, id: u32, pose: &Pose) {
        let poses = Float64Array::from(&pose[..]);
        let ask = obj(&[("id", id.into()), ("poses", poses.into())]);
        let _ = self.worker.post_message(&ask);
    }

    /// Flies along these poses, whose first number is the second at which one is there, and round again
    /// `laps` times. `Said::Done(id)` comes at the end, or when something else is asked for.
    pub fn play(&self, id: u32, poses: &[Pose], laps: f64, lap_seconds: f64) {
        let poses = Float64Array::from(poses.as_flattened());
        let ask = obj(&[
            ("id", id.into()),
            ("poses", poses.into()),
            ("laps", laps.into()),
            ("lapSeconds", lap_seconds.into()),
        ]);
        let _ = self.worker.post_message(&ask);
    }
    /// The camera is the player's again, where it is now.
    pub fn stop(&self) {
        let _ = self.worker.post_message(&obj(&[("stop", true.into())]));
    }

    /// For tests: wind, water and light stand still if `is_still`, so that two pictures can be compared, and
    /// the world is drawn at `size` of the window's points each way instead of what the card can do.
    pub fn test(&self, id: u32, is_still: bool, size: Option<f64>) {
        let mode = obj(&[
            ("id", id.into()),
            ("mode", (u32::from(is_still) << 12).into()),
            ("size", size.unwrap_or(0.0).into()),
            ("detailFrom", Float64Array::from(&[][..]).into()),
        ]);
        let _ = self.worker.post_message(&mode);
    }

    /// Ends it at once, for good: it can't go on, and another one takes its place.
    pub fn end(&self) {
        self.worker.terminate();
    }

    /// Gives the card back in good order. `Now::Gone` says when that is done.
    pub fn leave(&self) {
        let _ = self.worker.post_message(&obj(&[("leave", true.into())]));
    }

    pub fn now(&self, n: Now) -> f64 {
        self.shared.get(n)
    }

    /// The picture has to be black: the air carries somebody through rock.
    pub fn is_dark(&self) -> bool {
        self.now(Now::Dark) == 1.0
    }

    /// None while there is no picture of the world.
    pub fn place(&self) -> Option<Place> {
        if self.now(Now::Frames) == 0.0 || self.now(Now::CanFly) == 0.0 {
            return None;
        }
        let world = [Now::WorldX, Now::WorldZ].map(|n| self.now(n));
        let pitch = f64::from(gpu::rows::CELL_METRES);
        let names = self.zones.lock().unwrap_or_else(PoisonError::into_inner);
        let kind = (self.now(Now::KindHere) as usize).wrapping_sub(1);
        let kind = names.lines().nth(kind).unwrap_or_default();
        let bare = ["all-", "ten-"].iter().find_map(|p| kind.strip_prefix(p));
        Some(Place {
            kind: bare.unwrap_or(kind).into(),
            at: world.map(|v| v - (v / pitch).round() * pitch),
            world,
        })
    }

    /// The middle of the picture as `Params::at` takes it: cell, metres in it, and the way it looks.
    /// None while there is no picture of the world.
    pub fn pose(&self) -> Option<Pose> {
        self.place()?;
        let pitch = f64::from(gpu::rows::CELL_METRES);
        let [x, y, z] = [Now::WorldX, Now::WorldY, Now::WorldZ].map(|n| self.now(n));
        let [cx, cz] = [x, z].map(|v| (v / pitch).round());
        let looks = [Now::Heading, Now::Pitch].map(|n| self.now(n));
        let (x, z) = (x - cx * pitch, z - cz * pitch);
        Some([0.0, cx, cz, x, y, z, looks[0], looks[1]])
    }

    /// How fast the mouse turns the camera. 1 is as planned.
    pub fn mouse_speed(&self, times: f64) {
        self.shared
            .store(In::MouseSpeed, (times * 100.0).round().max(1.0) as i32);
    }

    /// A still picture lies over the engine's own: no hand moves the camera, all loads at full width, and `go` is done once the street stands.
    pub fn unseen(&self, is: bool) {
        self.shared.store(In::Unseen, is as i32);
    }

    /// What others read over one's head from now on. Returns what the rules leave of it, or nothing if
    /// nobody may be called that.
    pub fn call_me(&self, name: &str) -> Option<String> {
        let name = net::Name::of(name).filter(|n| !n.is_a_bots())?;
        self.shared.call(&name);
        Some(name.as_str().into())
    }

    /// Whom one is on foot: `auto`, or a hero's name. False if nobody can be called that. Whom the world doesn't have,
    /// or hasn't told of yet, is the zone's own until it has.
    pub fn be(&self, who: &str) -> bool {
        let choice = match who {
            "0" => Some(Asked::Nobody),
            "auto" => Some(Asked::Zones),
            name => Called::of(name).map(Asked::Always),
        };
        if let Some(c) = choice {
            self.shared.store(In::Hero, c.number() as i32);
        }
        choice.is_some()
    }

    /// Whom one is on foot, as `be` takes it.
    pub fn who(&self) -> &'static str {
        match Asked::numbered(self.shared.load(In::Hero) as usize) {
            Some(Asked::Nobody) => "0",
            Some(Asked::Always(called)) => called.who().map_or("auto", Who::name),
            Some(Asked::Zones) | None => "auto",
        }
    }

    /// Shows the next one on foot, and says who that is: whoever lives in the zone, nobody, and each hero.
    pub fn next_hero(&self) -> &'static str {
        let next = match Asked::numbered(self.shared.load(In::Hero) as usize) {
            // From nobody it goes back to the zone's own.
            Some(Asked::Nobody) => Err("The hero of each zone"),
            Some(Asked::Always(c)) => Ok(c.who().map_or(0, |who| who.number() + 1)),
            Some(Asked::Zones) | None => Ok(0),
        };
        let next = next.and_then(|n| Who::nth(n).ok_or("Nobody"));
        let wish = match next {
            Ok(who) => Called::of(who.name()).map_or(Asked::Zones, Asked::Always),
            Err("Nobody") => Asked::Nobody,
            Err(_) => Asked::Zones,
        };
        self.shared.store(In::Hero, wish.number() as i32);
        next.map_or_else(|words| words, Who::name)
    }

    /// What the player waits for, or why a key did nothing. The page has the same words: see `say_waits` and
    /// `say_why` in `page.rs`.
    pub fn hint(&self) -> Option<&'static str> {
        let is = |n: Now| self.now(n) as u32;
        Some(match is(Now::Way) {
            _ if is(Now::WalkRefused) == 1 => {
                "This zone has no solid shapes yet. You can't walk here."
            }
            _ if is(Now::SolidWaits) == 3 => crate::feet::no_ground(false),
            way if is(Now::SolidWaits) > 0 => {
                crate::feet::waits_for(way, is(Now::SolidWaits) == 2, false)
            }
            _ if is(Now::BoardWaits) == 1 => "The hoverboard is on its way.",
            _ if is(Now::HorseWaits) == 1 => "Your ride is on its way.",
            _ if is(Now::HorseWaits) == 2 => "Your ride can't come: its file isn't here.",
            _ if is(Now::HorseWaits) == 3 => "No room to get off here.",
            _ if is(Now::HorseWaits) == 4 => "No mount here.",
            _ => return None,
        })
    }

    /// Somebody has come to the end of the world and wanted to go on.
    pub fn is_at_end(&self) -> bool {
        self.now(Now::AtEnd) == 1.0
    }

    /// Why a key that was just pressed can change nothing. A moment has to pass before the engine knows.
    pub fn why(&self) -> Option<&'static str> {
        let is = |n: Now| self.now(n) as u32;
        (is(Now::Way) == 1 && is(Now::SolidHere) == 1)
            .then_some("This zone has no solid shapes yet. You still fly through everything.")
    }

    /// How it stands with the body that is seen on foot.
    pub fn hero(&self) -> &'static str {
        crate::hero::HAVE[self.now(Now::Hero) as usize]
    }

    /// The last so many frames: see `report::frame` for what stands where.
    pub fn frames(&self, last: usize) -> Vec<FrameRow> {
        let to = self.now(Now::Frames) as usize;
        let from = to.saturating_sub(last);
        Shared::rows(&self.shared.frames, self.shared.frames_kept(), from, to).1
    }
}
