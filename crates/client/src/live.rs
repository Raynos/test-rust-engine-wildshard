//! Others who have the page open too, from the server on this computer. `web/live.js` is a worker that holds
//! the connection; both write into memory that they share, so nothing here ever waits, and a frame only reads
//! what has come and works out where everybody is.
//!
//! Only a page from this computer asks for it, and only from a server that says it can, or a page that was built
//! for a server (`people::SERVER`). Anywhere else, and without such a server, the page has inhabitants of its own:
//! `web/life/folk.js` plays the server for them, in the same way and without any network. As soon as a real
//! server answers they go, one after the other and where the player doesn't see it.

use glam::Vec3;
use gpu::js::{CLOCK_START, callback, get, now_ms, obj, set};
use js_sys::{Atomics, Float32Array, Float64Array, Int32Array, SharedArrayBuffer, Uint8Array};
use net::{Answer, Ask, Called, Hello, Mine, Name, News, Things};
use std::cell::{Cell, RefCell};
use std::collections::VecDeque;
use std::rc::Rc;
use wasm_bindgen::prelude::*;
use web_sys::{DedicatedWorkerGlobalScope, Event, Worker, WorkerOptions};

use crate::camera::WorldPos;
use crate::others::Other;
use crate::params::beside;
use crate::pause::after_break;
use crate::people::{Decks, Me, People, SERVER, Said, may_ask};
use crate::report::heard;
use crate::world::World;

/// Counters: messages that have come, own states that were written, and 1 to never connect again.
const CAME: u32 = 0;
const SAID: u32 = 1;
const STOP: u32 = 2;
/// How often one had a new name.
const CALLED: u32 = 3;
/// How many inhabitants there should be, and how many there are: -1 if their worker broke, -2 if there can't be any.
const WANTED: u32 = 4;
const THERE: u32 = 5;
/// 1: there is no server here.
const NOBODY: u32 = 6;
/// Why the server doesn't let this page in: 1 for another release, 2 if it is full.
const WHY: u32 = 7;
/// How the line stands: 1 calls, 2 is there, 3 waits for the next try, 4 there is no server. This and what follows is for the player's
/// eyes, and `web/states.js` reads it: `web/live.js` says what is where.
const STATE: u32 = 8;
const NO_SERVER: i32 = 4;
/// The worker counts here for as long as it lives.
const BEAT: u32 = 16;
const COUNTERS: u32 = 20;
/// Messages that are kept, each in a place of this many bytes. A second's worth is 20.
const PLACES: u32 = 32;
const PLACE: u32 = 8192;
const _: () = assert!(News::MOST_BYTES <= PLACE as usize);
const _: () = assert!(Things::MOST_BYTES <= PLACE as usize);
/// More than this many behind, the page was asleep, and begins anew with the last.
const BEHIND: i32 = PLACES as i32 - 8;
/// Own states, so that the one that is being sent isn't written over.
const SAYS: u32 = 4;
/// Each has its length in the first byte.
const SAY: u32 = 64;
const _: () = assert!(Mine::MOST_BYTES < SAY as usize);
/// The message with one's own name, its length in the first byte.
const NAME: u32 = 1 + Called::MOST_BYTES as u32;
/// The cell of the camera, its place in there, and where it looks.
const EYES: u32 = 8;

/// So many inhabitants a world has, and one on a phone, and milliseconds between two of their steps.
const PEOPLE: [i32; 2] = [20, 6];
const EVERY: [u32; 2] = [50, 100];
/// They come once nothing else is on its way, or after so many seconds, since that may never be.
const WAITS: f64 = 20.0;
/// On a phone they are fewer when a picture takes longer than this, on average over so many seconds.
const SLOW: f32 = 1.0 / 56.0;
const LOOKS: f32 = 2.0;
/// If it is as slow without them for so many seconds, it isn't their fault.
const WITHOUT: f32 = 10.0;
/// A server that has said nothing for so many milliseconds is gone.
const GONE: f64 = 10_000.0;
/// The line's worker is dead when it hasn't counted for so many seconds of flight. A new one comes then, and if it dies at once again and
/// again, each later than the last.
const DEAD: f32 = 10.0;
/// No picture counts for more seconds than that: after a pause of all of them nobody has died.
const PICTURE: f32 = 0.25;
/// In `Other::id`: this page's own.
const OWN: u32 = 1 << 29;

/// The most milliseconds that each of `heard::STEPS` ever took.
#[derive(Default)]
struct Watch {
    last: Cell<f64>,
    most: [Cell<f64>; heard::STEPS.len()],
}
impl Watch {
    fn begin(&self) {
        self.last.set(now_ms());
    }
    /// All since the last call was this step.
    fn was(&self, step: usize) {
        let now = now_ms();
        self.most[step].update(|m| m.max(now - self.last.get()));
        self.last.set(now);
    }
}

struct Line {
    /// Kept, or the browser may end it.
    _worker: Worker,
    counters: Int32Array,
    /// When each message came, in milliseconds since 1970, and how long it is.
    times: Float64Array,
    lengths: Int32Array,
    mine: Uint8Array,
    news: Uint8Array,
    name: Uint8Array,
}

/// Either server: what it says, and what is known by that.
struct Side {
    line: Line,
    read: i32,
    people: People,
    /// When it last said something, and at first when it was asked.
    heard: f64,
    /// It knows the player's name.
    is_told: bool,
}

/// The page's own inhabitants.
struct Home {
    side: Side,
    eyes: Float32Array,
    /// Kinds of zones that they know of.
    zones: Vec<u32>,
    /// Solid shapes that they need: the kind of zone, and which one.
    asks: Rc<RefCell<VecDeque<[u32; 2]>>>,
    /// So many there should be, and what the last pictures took: seconds, and how many.
    people: i32,
    took: [f32; 2],
    /// Seconds for which nobody has been there although it is slow, and whether that has shown whose fault it isn't.
    without: f32,
    is_free: bool,
    /// Somebody has been there, so what broke wasn't the line.
    lived: bool,
}

#[derive(Default)]
enum Folk {
    /// Since when it could have come.
    #[default]
    Waits,
    Since(f64),
    Here(Box<Home>),
    /// Their worker didn't start, for want of a line perhaps. It is tried again at this time.
    Rests(f64),
    /// It can't work, and isn't tried again.
    Failed,
}

/// What the inhabitants need of the page.
pub struct Around<'a> {
    pub world: &'a World,
    /// The world file's name.
    pub name: Option<&'a str>,
    /// `Params::made`
    pub made: &'a str,
    pub eyes: WorldPos,
    pub ahead: Vec3,
    pub is_phone: bool,
    /// The picture is whole, and nothing is on its way.
    pub is_quiet: bool,
    /// Seconds of this picture, and by which everything moves.
    pub dt: f32,
    pub clock: f64,
}

#[derive(Default)]
pub struct Live {
    /// None inside: this page doesn't ask.
    server: Option<Option<Side>>,
    folk: Folk,
    /// So many times in a row their worker didn't start.
    broke: usize,
    page: Vec<u8>,
    name: Option<Name>,
    others: Vec<Other>,
    /// Whose crates counted last: a real server's, or the page's own.
    decided: Option<bool>,
    watch: Watch,
    /// How far the line's worker had counted, for how many seconds it hasn't since, and how often it was replaced.
    pulse: (i32, f32),
    deaths: usize,
}

fn scope() -> DedicatedWorkerGlobalScope {
    js_sys::global().unchecked_into()
}

/// The line to the others. The page gets its counters, to tell the player how it stands.
fn call_server(now: f64, refused: bool) -> Option<Side> {
    let (line, _) = Line::open("live", &[], refused).ok()?;
    let _ = scope().post_message(&obj(&[("line", (&line.counters).into())]));
    Some(Side::new(line, now))
}

/// The inhabitants have ended, or never came. The world goes on without them, but not without a word.
fn nobody(why: &str) {
    thread_local!(static SAID: RefCell<String> = RefCell::default());
    let text = format!("Nobody lives in this world: {why}");
    // Once for each reason, however often it is tried.
    if SAID.replace(text.clone()) == text {
        return;
    }
    let _ = scope().post_message(&obj(&[("nobody", text.as_str().into())]));
}

/// The address of a small script that fetches this one and runs it, for a browser that refuses it as a worker: `anyway.js`.
fn anyway(script: &str) -> Result<String, JsValue> {
    let page = get(&get(&js_sys::global(), "location"), "href");
    let own = web_sys::Url::new_with_base(script, &page.as_string().unwrap_or_default())?.href();
    let text = format!("const address = {own:?};\n{}", gpu::js::ANYWAY);
    let how = web_sys::BlobPropertyBag::new();
    how.set_type("text/javascript");
    let parts = js_sys::Array::of1(&text.into());
    let blob = web_sys::Blob::new_with_str_sequence_and_options(&parts, &how)?;
    web_sys::Url::create_object_url_with_blob(&blob)
}

impl Line {
    /// `script`: whose worker it is. `more` goes to it, too. Also gives the eyes, which only the inhabitants need.
    /// `refused`: the browser has just refused that script, so it goes the other way. Nobody is told before both have failed.
    fn open(script: &str, more: &[(&str, JsValue)], refused: bool) -> Result<(Line, Float32Array), JsValue> {
        let sizes = [
            COUNTERS * 4,
            EYES * 4,
            PLACES * 8,
            PLACES * 4,
            SAYS * SAY,
            PLACES * PLACE,
            NAME,
        ];
        let memory = SharedArrayBuffer::new(sizes.iter().sum());
        let mut at = 0;
        let [counters, eyes, times, lengths, mine, news, name] = sizes.map(|size| {
            at += size;
            at - size
        });
        let ints = |at, n| Int32Array::new_with_byte_offset_and_length(&memory, at, n);
        let line = Line {
            _worker: {
                let options = WorkerOptions::new();
                options.set_name(script);
                let own = format!("./{script}.js");
                let address = if refused { anyway(&own)? } else { own };
                Worker::new_with_options(&address, &options)?
            },
            counters: ints(counters, COUNTERS),
            times: Float64Array::new_with_byte_offset_and_length(&memory, times, PLACES),
            lengths: ints(lengths, PLACES),
            mine: Uint8Array::new_with_byte_offset_and_length(&memory, mine, SAYS * SAY),
            news: Uint8Array::new_with_byte_offset_and_length(&memory, news, PLACES * PLACE),
            name: Uint8Array::new_with_byte_offset_and_length(&memory, name, NAME),
        };
        // An error there is no reason to stop the engine: unheard, it would reach the page. Nobody comes from there.
        let counters = line.counters.clone();
        let tells = script == "folk" && refused;
        let heard = callback(move |e| {
            if tells {
                let why = get(&e, "message").as_string();
                nobody(why.as_deref().unwrap_or("its worker didn't start"));
            }
            e.unchecked_into::<Event>().prevent_default();
            let _ = Atomics::store(&counters, THERE, -1);
        });
        line._worker.set_onerror(Some(&heard));
        let eyes = Float32Array::new_with_byte_offset_and_length(&memory, eyes, EYES);
        let first = obj(&[
            ("counters", (&line.counters).into()),
            ("times", (&line.times).into()),
            ("lengths", (&line.lengths).into()),
            ("mine", (&line.mine).into()),
            ("news", (&line.news).into()),
            ("name", (&line.name).into()),
            ("place", PLACE.into()),
            ("says", SAYS.into()),
            ("ask", Ask::KIND.into()),
            ("answer", Answer { time: 0, sent: 0.0 }.write()[0].into()),
            ("server", SERVER.into()),
            ("tick", net::TICK_MS.into()),
            ("hello", Uint8Array::from(&Hello::with(crate::who::print()).write()[..]).into()),
            ("eyes", (&eyes).into()),
        ]);
        for (name, value) in more {
            set(&first, name, value);
        }
        line._worker.post_message(&first)?;
        Ok((line, eyes))
    }

    fn count(&self, which: u32) -> i32 {
        Atomics::load(&self.counters, which).unwrap_or(0)
    }
}

impl Side {
    fn new(line: Line, now: f64) -> Side {
        Side {
            line,
            read: 0,
            people: People::default(),
            heard: now,
            is_told: false,
        }
    }

    /// Hears what has come, and says how things are here.
    fn go(&mut self, now: f64, me: &Me, page: &mut [u8], name: Option<Name>, watch: &Watch) {
        let Side { line, people, .. } = self;
        let began = CLOCK_START.with(|v| *v);
        people.began = began;
        let mut came = line.count(CAME);
        while self.read != came {
            if came.wrapping_sub(self.read) > BEHIND {
                people.begin();
                self.read = came.wrapping_sub(1);
            }
            let place = self.read as u32 % PLACES;
            let len = (line.lengths.get_index(place) as usize).min(page.len());
            let from = place * PLACE;
            let bytes = line.news.subarray(from, from + len as u32);
            bytes.copy_to(&mut page[..len]);
            let when = line.times.get_index(place) - began;
            came = line.count(CAME);
            if came.wrapping_sub(self.read) >= PLACES as i32 {
                continue; // written over meanwhile
            }
            self.read = self.read.wrapping_add(1);
            self.heard = now;
            if people.hear(&page[..len], when, me.at.cell) == Said::OtherVersion {
                let _ = Atomics::store(&line.counters, STOP, 1);
            }
        }

        watch.was(heard::NEWS);
        if let Some(name) = name.filter(|_| !self.is_told) {
            self.is_told = true;
            let mut b = [0; Called::MOST_BYTES];
            let len = Called { name }.write(&mut b);
            line.name.set_index(0, len as u8);
            line.name.subarray(1, 1 + len as u32).copy_from(&b[..len]);
            let _ = Atomics::add(&line.counters, CALLED, 1);
        }

        let said = line.count(SAID).wrapping_add(1);
        let at = said as u32 % SAYS * SAY;
        let mut own = [0; Mine::MOST_BYTES];
        let len = people.say(me, now, &mut own);
        line.mine.set_index(at, len as u8);
        line.mine
            .subarray(at + 1, at + 1 + len as u32)
            .copy_from(&own[..len]);
        let _ = Atomics::store(&line.counters, SAID, said);
        watch.was(heard::SAYS);
    }

    /// It is there: its time is known, and it still speaks.
    fn answers(&self, now: f64) -> bool {
        self.people.time(now).is_some() && now - self.heard < GONE
    }
}

/// Where the inhabitants find what they need of the world, by its ending. Online each file has a name of its own.
fn files_of(world: &str, made: &str) -> [(&'static str, String); 6] {
    ["wsworld", "ways", "traits", "winds", "water", "carries"].map(|end| (end, beside(made, world, end)))
}

impl Home {
    fn open(now: f64, a: &Around, refused: bool) -> Result<Home, JsValue> {
        let phone = usize::from(a.is_phone);
        // Their clock goes on from the page's, or all lifts would jump.
        let began = CLOCK_START.with(|v| *v) + now - a.clock * 1000.0;
        let world = a.name.unwrap_or_default();
        let files = files_of(world, a.made);
        let files = files.each_ref().map(|(end, at)| (*end, at.as_str().into()));
        let more = [
            ("world", world.into()),
            ("files", obj(&files).into()),
            ("began", began.into()),
            ("every", EVERY[phone].into()),
            ("phone", a.is_phone.into()),
            ("seed", (began as u64 as u32).into()),
        ];
        let (line, eyes) = Line::open("folk", &more, refused)?;
        let asks = Rc::<RefCell<VecDeque<[u32; 2]>>>::default();
        let to = asks.clone();
        let hears = callback(move |e| {
            let data = get(&e, "data");
            if let Some(why) = data.as_string() {
                return nobody(&why);
            }
            let said = Int32Array::new(&data);
            to.borrow_mut()
                .push_back([0, 1].map(|i| said.get_index(i) as u32));
        });
        line._worker.set_onmessage(Some(&hears));
        Ok(Home {
            side: Side::new(line, now),
            eyes,
            zones: Vec::new(),
            asks,
            people: PEOPLE[phone],
            took: [0.0; 2],
            without: 0.0,
            is_free: !a.is_phone,
            lived: false,
        })
    }

    /// Tells them where the player is, and of one zone that is open now and wasn't.
    fn tell(&mut self, a: &Around) {
        let (at, to) = (a.eyes, a.ahead);
        let all = [
            at.cell[0] as f32,
            at.cell[1] as f32,
            at.pos.x,
            at.pos.y,
            at.pos.z,
            to.x,
            to.y,
            to.z,
        ];
        self.eyes.copy_from(&all);
        for (x, z) in (-1..=1).flat_map(|x| (-1..=1).map(move |z| (x, z))) {
            let cell = [at.cell[0] + x, at.cell[1] + z];
            let Some(kind) = a.world.kind_at(cell).filter(|k| !self.zones.contains(k)) else {
                continue;
            };
            let Some((name, root, movers, keys)) = a.world.file_of(kind) else {
                continue;
            };
            self.zones.push(kind);
            let bytes = |b: &[u8]| -> JsValue { Uint8Array::from(b).into() };
            let zone = obj(&[
                ("zone", name.into()),
                ("kind", kind.into()),
                ("root", bytes(&root[..16])),
                ("movers", bytes(bytemuck::cast_slice(movers))),
                ("keys", bytes(bytemuck::cast_slice(keys))),
            ]);
            let _ = self.side.line._worker.post_message(&zone);
            break;
        }
        if let Some([kind, what]) = self.asks.borrow_mut().pop_front() {
            let ask = match what.checked_sub(1) {
                None => touch::Ask::Tables { zone: kind },
                Some(page) => touch::Ask::Page { zone: kind, page },
            };
            a.world.ask_solid_for_folk(ask);
        }
    }

    /// On a phone the pictures come first: fewer of them, down to none. If it is as slow then, it wasn't them.
    fn yields(&mut self, dt: f32) {
        if self.is_free || dt > 0.25 {
            return;
        }
        self.took = [self.took[0] + dt, self.took[1] + 1.0];
        if self.took[0] < LOOKS {
            return;
        }
        let is_slow = self.took[0] / self.took[1] > SLOW;
        let took = std::mem::take(&mut self.took)[0];
        if is_slow && self.people > 0 {
            self.people = if self.people > 2 { self.people / 2 } else { 0 };
        } else if self.people == 0 && self.side.line.count(THERE) == 0 {
            self.without = if is_slow { self.without + took } else { 0.0 };
            if self.without > WITHOUT {
                (self.people, self.is_free) = (PEOPLE[1] / 2, true);
            }
        }
    }
}

impl Live {
    /// One's own name from now on. The rules are `Name::of`'s, and the server looks once more.
    pub fn call(&mut self, name: Name) {
        self.name = Some(name);
        for side in self.sides() {
            side.is_told = false;
        }
    }

    fn sides(&mut self) -> impl Iterator<Item = &mut Side> {
        let home = match &mut self.folk {
            Folk::Here(h) => Some(&mut h.side),
            _ => None,
        };
        self.server.iter_mut().flatten().chain(home)
    }

    /// See `heard::STEPS`.
    pub fn most(&self) -> [f64; heard::STEPS.len()] {
        std::array::from_fn(|i| self.watch.most[i].get())
    }

    /// Everybody else at the time of this frame, on this worker's clock. Call it once a frame, as soon as the
    /// player is let in.
    pub fn go(&mut self, now: f64, me: &Me, decks: Decks, around: &Around) {
        self.watch.begin();
        if self.server.is_none() {
            let is_here = may_ask(&scope().location().hostname());
            self.server = Some(is_here.then(|| call_server(now, false)).flatten());
        }
        self.look_after_line(now, around.dt);
        self.page.resize(PLACE as usize, 0);
        self.watch.was(heard::OPENS);
        let server = self.server.as_ref().and_then(Option::as_ref);
        let answers = server.is_some_and(|s| s.answers(now));
        // One that hasn't said anything yet may still do so.
        let none = server.is_none_or(|s| s.line.count(NOBODY) != 0 || now - s.heard > GONE);
        self.inhabit(now, around, answers, none);

        let (page, name) = (&mut self.page[..], self.name);
        self.others.clear();
        if let Some(Some(s)) = &mut self.server {
            s.go(now, me, page, name, &self.watch);
            self.others.extend(s.people.others(now, decks));
            self.watch.was(heard::PLACES);
        }
        if let Folk::Here(h) = &mut self.folk {
            h.side.go(now, me, page, name, &self.watch);
            let own = |o: &Other| Other {
                id: o.id | OWN,
                ..*o
            };
            // Who looks through a camera isn't among them, nor is the player's own ship.
            self.others
                .extend(h.side.people.others(now, decks).iter().map(own));
            self.watch.was(heard::PLACES);
        }
    }

    /// Everybody else, as `go` found them last.
    pub fn others(&self) -> &[Other] {
        &self.others
    }

    /// The worker of the line may die, or the browser refuse it. Without a word nobody would see anybody again until the next visit.
    fn look_after_line(&mut self, now: f64, dt: f32) {
        let Some(Some(s)) = &self.server else { return };
        let beat = s.line.count(BEAT);
        // Where there is no server, or another release, it has ended by itself.
        if beat != self.pulse.0 || s.line.count(STATE) == NO_SERVER {
            self.pulse = (beat, 0.0);
            return;
        }
        self.pulse.1 += dt.min(PICTURE);
        let broke = s.line.count(THERE) < 0;
        let rests = after_break(self.deaths, js_sys::Math::random()) as f32;
        if self.pulse.1 < rests + if broke { 0.0 } else { DEAD } {
            return;
        }
        s.line._worker.terminate();
        // One that never counted may have been refused. Then it comes the other way.
        let refused = broke && beat == 0 && self.deaths.is_multiple_of(2);
        self.deaths += 1;
        self.pulse = (0, 0.0);
        self.server = Some(call_server(now, refused));
    }

    /// What kept their worker from starting is gone: `loading.js` has a service worker again. So the next try is now.
    pub fn at_once(&mut self) {
        if let Folk::Rests(_) = self.folk {
            (self.folk, self.broke) = (Folk::Waits, 0);
        }
    }

    /// Whether the page has inhabitants of its own, and how many.
    fn inhabit(&mut self, now: f64, a: &Around, answers: bool, none: bool) {
        match &mut self.folk {
            Folk::Waits if none && a.name.is_some() => self.folk = Folk::Since(now),
            Folk::Rests(at) if now > *at => self.folk = Folk::Waits,
            Folk::Since(_) if answers => self.folk = Folk::Waits,
            Folk::Since(at) if a.is_quiet || now - *at > WAITS * 1000.0 => {
                self.folk = match Home::open(now, a, self.broke % 2 == 1) {
                    Ok(h) => Folk::Here(Box::new(h)),
                    Err(_) => {
                        nobody("no worker for them");
                        Folk::Failed
                    }
                };
                self.watch.was(heard::OPENS);
            }
            Folk::Here(h) => {
                h.yields(a.dt);
                let wanted = if answers { 0 } else { h.people };
                let counters = &h.side.line.counters;
                let _ = Atomics::store(counters, WANTED, wanted);
                let there = h.side.line.count(THERE);
                h.lived |= there > 0;
                if there < 0 || answers && there == 0 {
                    let _ = Atomics::store(counters, STOP, 1);
                    self.folk = if there == -1 && !h.lived {
                        // The first time it may only be that the browser refused it, so the other way is tried at once.
                        let wait = match self.broke {
                            0 => 0.0,
                            n => after_break(n - 1, js_sys::Math::random()),
                        };
                        self.broke += 1;
                        Folk::Rests(now + wait * 1000.0)
                    } else if there < 0 {
                        Folk::Failed
                    } else {
                        Folk::Waits
                    };
                    return;
                }
                h.tell(a);
                self.watch.was(heard::TELLS);
            }
            _ => {}
        }
    }

    /// A solid shape that the inhabitants have asked for: `World::ask_solid_for_folk`.
    pub fn solid(&self, ask: touch::Ask, bytes: Option<Uint8Array>) {
        let Folk::Here(h) = &self.folk else {
            return;
        };
        let (kind, what) = match ask {
            touch::Ask::Tables { zone } => (zone, 0),
            touch::Ask::Page { zone, page } => (zone, page + 1),
        };
        self.watch.begin();
        let words = bytes.map_or(JsValue::UNDEFINED, Into::into);
        let said = obj(&[
            ("kind", kind.into()),
            ("what", what.into()),
            ("words", words),
        ]);
        let _ = h.side.line._worker.post_message(&said);
        self.watch.was(heard::SHAPES);
    }

    fn known<R>(&self, f: impl Fn(&People) -> Option<R>) -> Option<R> {
        let home = match &self.folk {
            Folk::Here(h) => Some(&h.side),
            _ => None,
        };
        let server = self.server.iter().flatten();
        server.chain(home).find_map(|s| f(&s.people))
    }

    /// The server has said that this page can't come in: 1 for another release, 2 if it is full, or 0.
    pub fn refused(&self) -> i32 {
        let server = self.server.iter().flatten().next();
        server.map_or(0, |s| s.line.count(WHY))
    }

    /// See `People::yards`: a real server's as soon as it has said something about them, and never both.
    pub fn yards(&self, now: f64) -> Option<(f64, &[net::Yard])> {
        let home = match &self.folk {
            Folk::Here(h) => h.side.people.yards(now),
            _ => None,
        };
        let server = self.server.iter().flatten();
        server.filter_map(|s| s.people.yards(now)).next().or(home)
    }

    /// Whether from now on another one than before decides where the crates are. Ask once a frame, before `yards`.
    pub fn has_changed(&mut self, now: f64) -> bool {
        let sides = self.server.iter().flatten();
        let is_real = sides.filter_map(|s| s.people.yards(now)).next().is_some();
        if !is_real && self.yards(now).is_none() {
            return false;
        }
        self.decided
            .replace(is_real)
            .is_some_and(|was| was != is_real)
    }

    /// The server's clock at that time, in seconds, once it is known. Whatever has a path goes by it.
    pub fn time(&self, now: f64) -> Option<f64> {
        self.known(|p| p.time(now))
    }
}

#[cfg(test)]
mod tests {
    use super::files_of;

    /// As `online.ts` writes them into the page. Up to release 50 all names had one ending, and then for a day the inhabitants asked
    /// for a file that was called after the whole list.
    #[test]
    fn the_inhabitants_ask_for_the_names_that_the_files_have_online() {
        let made = "brasscap-2c32f5a7.carries brasscap-50.floor world-50.carries world-50.kinds world-aff08d5b.traits \
                    world-50.water world-0c3f2362.ways world-50.winds world-dbc3ed47.wsworld";
        let online = files_of("world", made).map(|(_, at)| at);
        let names = ["world-dbc3ed47.wsworld", "world-0c3f2362.ways", "world-aff08d5b.traits", "world-50.winds", "world-50.water", "world-50.carries"];
        assert_eq!(online, names.map(|n| format!("./data/{n}")));
        assert!(files_of("world", "").iter().all(|(end, at)| *at == format!("./data/world.{end}")));
    }
}
