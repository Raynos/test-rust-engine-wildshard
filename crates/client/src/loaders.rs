//! The workers that load zones, as the drawing worker sees them: it starts them, asks them, hears their
//! answers and finds out when one has died. All but the first can be replaced: the first one does its work until
//! another one is there, what was asked and not answered is asked anew, and only a report says so. The first one
//! downloads and writes to disk for all, so without it loading can't go on. It is also the one that stays when the
//! others end for lack of work: `rest` says when. Both ways are one, and `hands` has the test of it.

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use gpu::js::{get, message, now_ms, obj};
use js_sys::{Array, Function, Uint32Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{MessageChannel, MessageEvent, MessagePort, Worker};

use crate::hands::{Answer, Asked, Book, Hands, Split, Word};
use crate::lives::Lives;
use crate::loader::ALIVE;
use crate::params::Params;
use crate::rest::{self, Rest, Turn};
use crate::spawn_worker;

/// More would only wait for the same disk, network and processor. `Now::LoaderMs` has a place for each.
pub const LOADERS: u32 = 4;
/// So often another worker starts in the place of the same loader. After that the trouble lies elsewhere, and the first
/// one keeps its work.
const AGAIN: u32 = 2;
/// A question that is open for so many seconds while nothing comes over the line waits for the loaders alone.
/// Even the slowest phone answers all that it is asked at once in less. The streamer gives one up after 4.
const STUCK_S: f64 = 3.0;
/// How often somebody looks for such questions, in seconds.
const STUCK_LOOK_S: f64 = 0.5;
/// A question that is open for so many seconds may be lost, whatever comes over the line. Its loader is asked whether it still
/// has it, and again after as many. That costs a message, and only what it hasn't is asked anew.
const SEEK_S: f64 = 5.0;
/// Loaders start again one after another, so many seconds apart: each costs a picture a little time.
const APART_S: f64 = 0.1;
/// Room for so many open questions from the start.
const ROOM: usize = 2048;

/// The workers that load the zones, before there is a graphics card to put them on.
pub struct Loading {
    start: Start,
    workers: Vec<Worker>,
    /// What each says once its zones are open: see `loader::start`. Refused if it fails.
    pub first: Array,
    /// What they said after that, before there was a [`Loaders`], and who said it.
    later: Later,
}

type Later = Rc<RefCell<Vec<(usize, JsValue)>>>;

/// What every loader is told at its start.
struct Start {
    world: JsValue,
    /// `Params::made`, for the names of the tables.
    made: String,
    zones: Array,
    copies: i32,
    packs: Option<u32>,
    gap: Option<u32>,
    gently: bool,
    /// `Params::way`.
    way: u32,
    /// `Params::knows`.
    stands: bool,
    /// `Params::dense`.
    dense: f32,
    /// `Params::ends`.
    ends: f32,
    /// `Params::rides`.
    along: bool,
    shares: u32,
    /// Where they leave work for each other.
    board: JsValue,
    /// Makes ways to the loading screen, if there is one.
    steps: Option<Box<dyn Fn(u32) -> MessagePort>>,
    /// `Params::rests`, where they can. The app's threads never end, so there nobody asks.
    #[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
    rests: Option<f64>,
}

impl Start {
    /// `line` leads to the first loader, and that one has the other ends of all, in `lines`.
    fn spawn(&self, share: u32, line: Option<MessagePort>, lines: Array) -> Result<Worker, String> {
        let port = self.steps.as_ref().map(|more| more(share));
        let given = lines
            .iter()
            .chain(port.iter().chain(&line).map(JsValue::from));
        let given: Array = given.collect();
        let fields = [
            ("world", self.world.clone()),
            ("made", self.made.as_str().into()),
            ("zones", self.zones.clone().into()),
            ("copies", self.copies.into()),
            ("packs", self.packs.into()),
            ("gap", self.gap.into()),
            ("gently", self.gently.into()),
            ("way", self.way.into()),
            ("stands", self.stands.into()),
            ("dense", self.dense.into()),
            ("ends", self.ends.into()),
            ("along", self.along.into()),
            ("share", share.into()),
            ("shares", self.shares.into()),
            ("steps", port.into()),
            ("line", line.into()),
            ("lines", lines.into()),
            ("board", self.board.clone()),
        ];
        spawn_worker("zone", &fields, &given).map_err(|e| message(&e))
    }
}

impl Loading {
    /// Loads what the address asks for: a world file, or a few zones side by side.
    /// The loaders say on the port `steps` how far they are, if there is one.
    pub fn start(p: &Params, steps: &JsValue) -> Result<Loading, String> {
        let world = p.world.as_ref();
        let shares = world.map_or(p.zones.len() as u32, |_| LOADERS);
        let shares = shares.clamp(1, p.loaders.unwrap_or(LOADERS));
        let start = Start {
            world: world.map_or(JsValue::NULL, |w| p.beside(w, "wsworld").into()),
            made: p.made.clone(),
            zones: p.zones.iter().map(|z| JsValue::from_str(z)).collect(),
            copies: p.copies,
            packs: p.packs,
            gap: p.gap,
            gently: p.gently.unwrap_or(false),
            way: p.way.unwrap_or(0),
            stands: p.knows(),
            dense: p.dense.unwrap_or(0.0),
            ends: p.ends.unwrap_or(1.0),
            along: p.rides(),
            shares,
            board: crate::jobs::board(shares),
            steps: steps.dyn_ref::<MessagePort>().map(split),
            // The app's threads share one memory, and without a world file the first one can't do it all.
            rests: p
                .rests
                .filter(|&s| s > 0.0 && world.is_some() && cfg!(target_arch = "wasm32")),
        };
        let (mut workers, first) = (Vec::new(), Array::new());
        let later = Later::default();
        // The first one downloads for all, and has a way to each of the others.
        let more = (1..start.shares).map(|_| MessageChannel::new());
        let lines = more.collect::<Result<Vec<_>, _>>();
        let lines = lines.map_err(|e| message(&e))?;
        for share in 0..start.shares {
            let line = share.checked_sub(1).map(|i| lines[i as usize].port2());
            let all: Array = match share {
                0 => lines.iter().map(|l| l.port1()).collect(),
                _ => Array::new(),
            };
            let worker = start.spawn(share, line, all)?;
            let later = later.clone();
            let on = move |said| later.borrow_mut().push((share as usize, said));
            first.push(&opened(&worker, share, on, LOOKS));
            workers.push(worker);
        }
        Ok(Loading {
            start,
            workers,
            first,
            later,
        })
    }
}

/// So often a loader that opens its zones is asked whether it lives, in milliseconds.
const LOOK_MS: i32 = 5_000;
/// One that hasn't said a word after so many times won't. A page that was asleep has only missed them.
const LOOKS: u32 = 6;
/// The same for one that starts again and hasn't even begun. Nothing has to be downloaded for that.
const LOOKS_AGAIN: u32 = 2;

/// Settles with the message that a loader sends once its zones are open. Without somebody who
/// listens for errors, one that fails for lack of memory would leave the page waiting for ever. `begins`: after so
/// many looks it has to have begun. `on` gets what it says that has nothing to do with that: it may answer questions of
/// other loaders' zones before its own are open.
fn opened(
    worker: &Worker,
    share: u32,
    on: impl Fn(JsValue) + 'static,
    begins: u32,
) -> js_sys::Promise {
    let on = Rc::new(on);
    js_sys::Promise::new(&mut |done, refuse| {
        let on = on.clone();
        let fail = Rc::new(move |why: &str| {
            let text = format!("loader {share} {why}");
            let _ = refuse.call1(&JsValue::NULL, &text.into());
        });
        // Times it was asked since it last said anything. None: its zones are open.
        let silent = Rc::new(Cell::new(Some(0)));
        let started = Rc::new(Cell::new(false));
        let (failed, here, heard) = (fail.clone(), started.clone(), silent.clone());
        worker.set_onmessage(Some(&gpu::js::callback(move |e| {
            let data = get(&e, "data");
            here.set(true);
            heard.set(heard.get().map(|_| 0));
            let word = match () {
                _ if data == ALIVE || !get(&data, "started").is_undefined() => Word::Lives,
                // Only this one names all zones. Those that open later come as `{kinds}` alone.
                _ if Array::is_array(&get(&data, "names")) => Word::Opens,
                _ => Word::Other,
            };
            if let Some(why) = get(&data, "error").as_string() {
                return failed(&format!("stopped: {why}"));
            }
            match word {
                Word::Lives => {}
                Word::Other => on(data),
                Word::Opens => {
                    heard.set(None);
                    let _ = done.call1(&JsValue::NULL, &data);
                }
            }
        })));
        let failed = fail.clone();
        worker.set_onerror(Some(&gpu::js::callback(move |e| {
            let why = get(&e, "message").as_string();
            let why = why.filter(|w| !w.is_empty());
            failed(&format!(
                "broke: {}",
                why.unwrap_or("no reason given".into())
            ));
        })));
        let worker = worker.clone();
        spawn_local(async move {
            while let Some(times) = silent.get() {
                let most = if started.get() { LOOKS } else { begins };
                if times >= most {
                    let s = most * LOOK_MS as u32 / 1000;
                    return match started.get() {
                        true => fail(&format!("broke: not a word for {s} s")),
                        false => fail(&format!("didn't start within {s} s")),
                    };
                }
                let _ = worker.post_message(&ALIVE.into());
                silent.set(Some(times + 1));
                gpu::device::sleep(LOOK_MS).await;
            }
        });
    })
}

/// Makes a port for each loader. All of them lead to `to`, and hear everything it says.
fn split(to: &MessagePort) -> Box<dyn Fn(u32) -> MessagePort> {
    let ours: Rc<RefCell<HashMap<u32, MessagePort>>> = Rc::default();
    let (all, out) = (ours.clone(), to.clone());
    let down = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        for p in all.borrow().values() {
            let _ = p.post_message(&e.data());
        }
    });
    to.set_onmessage(Some(down.as_ref().unchecked_ref()));
    down.forget(); // lives as long as the worker
    let up = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        let _ = out.post_message(&e.data());
    });
    let hear = up.into_js_value().unchecked_into::<Function>();
    Box::new(move |share| {
        let both = MessageChannel::new().expect_throw("a browser with workers has channels");
        both.port1().set_onmessage(Some(&hear));
        if let Some(old) = ours.borrow_mut().insert(share, both.port1()) {
            old.close();
        }
        both.port2()
    })
}

pub struct Loaders {
    start: Start,
    /// Each has every so-many-th kind of zone.
    workers: RefCell<Vec<Worker>>,
    lives: RefCell<Lives>,
    /// How often each was replaced.
    replaced: RefCell<Vec<u32>>,
    /// Whom each question went to that has no answer yet.
    asked: RefCell<Book<Array>>,
    /// Seconds, without those in which the page slept.
    clock: Cell<f64>,
    looked: Cell<f64>,
    /// How many questions were stuck so far, and for how many seconds the worst was.
    stuck: Cell<(u32, f64)>,
    /// Kinds that a loader has opened and said so.
    open: RefCell<HashSet<u32>>,
    hear: Box<dyn Fn(usize, JsValue)>,
    /// What all were told last.
    told: RefCell<JsValue>,
    /// One died that nobody can replace.
    is_over: Cell<bool>,
    rest: RefCell<Rest>,
    /// Who has ended because there was nothing to do, until it is there again.
    hands: Hands,
    /// Those of them that start next, how many are just starting, and when the last one began.
    due: RefCell<Vec<usize>>,
    starting: Cell<u32>,
    started_at: Cell<f64>,
    /// Something was asked since the last frame.
    is_asked: Cell<bool>,
}

impl Loaders {
    /// `hear` gets whatever they say from here on, and who said it. `open`: the kinds that are open.
    /// `owner`: as the first loader has split them, see `Split`.
    pub fn new(
        l: Loading,
        open: impl Iterator<Item = u32>,
        owner: Vec<u8>,
        hear: impl Fn(usize, JsValue) + 'static,
    ) -> Rc<Loaders> {
        let count = l.workers.len();
        let all = Rc::new(Loaders {
            start: l.start,
            workers: RefCell::new(l.workers),
            lives: RefCell::new(Lives::new(count)),
            replaced: RefCell::new(vec![0; count]),
            asked: RefCell::new(Book::new(ROOM)),
            clock: Cell::default(),
            looked: Cell::default(),
            stuck: Cell::default(),
            open: RefCell::new(open.collect()),
            hear: Box::new(hear),
            told: RefCell::new(JsValue::UNDEFINED),
            is_over: Cell::default(),
            rest: RefCell::new(Rest::new(None)),
            hands: Hands::new(Split::told(count, owner)),
            due: RefCell::default(),
            starting: Cell::default(),
            started_at: Cell::default(),
            is_asked: Cell::default(),
        });
        // Without a script that fits for the whole visit nobody could start again, so then nobody ends.
        #[cfg(target_arch = "wasm32")]
        if all.start.rests.is_some() && count > 1 {
            let me = all.clone();
            spawn_local(async move {
                if let Ok(true) = crate::start::keep_script().await {
                    me.rest.replace(Rest::new(me.start.rests));
                }
            });
        }
        (0..count).for_each(|i| all.listen(i));
        for (i, said) in l.later.take() {
            all.says(i, said);
        }
        all
    }

    fn listen(self: &Rc<Self>, i: usize) {
        let worker = self.workers.borrow()[i].clone();
        let me = self.clone();
        worker.set_onmessage(Some(&gpu::js::callback(move |e| {
            me.lives.borrow_mut().heard(i);
            let said = get(&e, "data");
            if said != ALIVE {
                me.says(i, said);
            }
        })));
        let me = self.clone();
        worker.set_onerror(Some(&gpu::js::callback(move |e| {
            let why = get(&e, "message").as_string();
            let why = why.filter(|w| !w.is_empty());
            let why = why.unwrap_or("no reason given".into());
            me.lives.borrow_mut().broke(i, &why);
        })));
    }

    fn says(&self, i: usize, said: JsValue) {
        if let Some(answer) = said.dyn_ref::<Array>() {
            let n = |i| answer.get(i).as_f64().unwrap_or(0.0) as u32;
            match self.asked.borrow_mut().answered((n(0), n(1))) {
                Answer::Second => return,
                // Its bytes would keep others from lying where the card can read them.
                Answer::Nobodys if cfg!(feature = "native") => return,
                _ => {}
            }
        } else if let Some(kinds) = get(&said, "kinds").dyn_ref::<Array>() {
            // One without its plants counts only when they are there, so whoever takes over opens it anew.
            let kinds = kinds.iter().filter(|k| !get(k, "bare").is_truthy());
            let kinds = kinds.filter_map(|k| get(&k, "kind").as_f64());
            self.open.borrow_mut().extend(kinds.map(|k| k as u32));
        } else if let Some(may) = get(&said, "may_rest").as_bool() {
            return self.rest.borrow_mut().may(may);
        } else if let Ok(lost) = get(&said, "lost").dyn_into::<Uint32Array>() {
            return self.ask_again(i, &lost.to_vec());
        }
        (self.hear)(i, said);
    }

    /// Loader `i` has nothing of these questions, though nobody has heard an answer.
    fn ask_again(&self, i: usize, lost: &[u32]) {
        let (workers, mut asked) = (self.workers.borrow(), self.asked.borrow_mut());
        let mut count = 0;
        for &[turn, ticket] in lost.as_chunks().0 {
            let again = asked.again((turn, ticket), i, &self.hands, self.clock.get());
            if let Some((to, ask)) = again {
                let _ = workers[to].post_message(&ask);
                count += 1;
            }
        }
        if count > 0 {
            let says = format!("{count} questions to loader {i} were lost, and are asked again");
            web_sys::console::warn_1(&says.into());
        }
    }

    /// Asks the loaders whether they still have what has been open for long.
    fn seek(&self) {
        let workers = self.workers.borrow();
        let long = self
            .asked
            .borrow_mut()
            .to_seek(self.clock.get(), SEEK_S, workers.len());
        for (worker, keys) in workers.iter().zip(&long).filter(|l| !l.1.is_empty()) {
            let keys: Vec<u32> = keys
                .iter()
                .flat_map(|&(turn, ticket)| [turn, ticket])
                .collect();
            let _ = worker.post_message(&obj(&[("seek", Uint32Array::from(&keys[..]).into())]));
        }
    }

    /// Sends a question about a kind of zone, as `loader::start` has it, to whoever has that kind.
    pub fn ask(&self, kind: u32, ask: Array) {
        let workers = self.workers.borrow();
        let i = self.hands.of(kind as usize);
        self.is_asked.set(true);
        // One that is starting hears nothing yet. It gets all of them as soon as it can.
        if self.lives.borrow().is_there(i) {
            let _ = workers[i].post_message(&ask);
        }
        let n = |i| ask.get(i).as_f64().unwrap_or(0.0) as u32;
        let mut asked = self.asked.borrow_mut();
        let key = (n(0), n(1));
        let asked_now = Asked {
            of: i,
            kind: kind as usize,
            ask,
            at: self.clock.get(),
            sought: self.clock.get(),
            is_stuck: false,
        };
        asked.open.insert(key, asked_now);
    }

    /// Work without a number, for the last that is there: with two of them that one has the largest zones, so it has the room, and
    /// gives it back. False: it didn't go out.
    #[cfg(target_arch = "wasm32")]
    pub fn hand(&self, work: &JsValue, given: &Array) -> bool {
        let workers = self.workers.borrow();
        let there = (0..workers.len()).rev().find(|&i| self.lives.borrow().is_there(i) && !self.hands.has_ended(i));
        self.is_asked.set(true); // so nobody ends in the next moment
        there.is_some_and(|i| workers[i].post_message_with_transfer(work, given).is_ok())
    }

    /// Something for the first one, which downloads.
    pub fn tell_first(&self, news: &JsValue) {
        let _ = self.workers.borrow()[0].post_message(news);
    }

    /// A question that was asked already has another rank now. Whoever takes over later hears only that one.
    pub fn sooner(&self, [turn, ticket]: [u32; 2], rank: f32) {
        if let Some(a) = self.asked.borrow().open.get(&(turn, ticket)) {
            a.ask.set(6, rank.into());
            if self.lives.borrow().is_there(a.of) {
                let news = Array::of3(&turn.into(), &ticket.into(), &rank.into());
                let _ = self.workers.borrow()[a.of].post_message(&news);
            }
        }
    }

    /// Something for all of them. Whoever takes over later hears the last of it too.
    pub fn tell_all(&self, news: JsValue) {
        for w in &*self.workers.borrow() {
            let _ = w.post_message(&news);
        }
        self.told.replace(news);
    }

    /// Nobody waits for this answer any more.
    pub fn give_up(&self, turn: u32, ticket: u32) {
        if let Some(a) = self.asked.borrow_mut().open.remove(&(turn, ticket)) {
            let _ =
                self.workers.borrow()[a.of].post_message(&Array::of2(&turn.into(), &ticket.into()));
        }
    }

    /// Counts questions that wait although nothing has to be downloaded for them, and has the page put that
    /// into its report. `comes`: something comes over the line.
    fn look_for_stuck(&self, comes: bool) {
        let now = self.clock.get();
        if now - self.looked.get() < STUCK_LOOK_S {
            return;
        }
        self.looked.set(now);
        self.seek();
        let (mut count, mut longest) = self.stuck.get();
        let workers = self.workers.borrow();
        let mut late = vec![Vec::new(); workers.len()];
        for (key, a) in self.asked.borrow_mut().open.iter_mut() {
            // What came over the line until now may be what it waited for.
            if comes {
                a.at = now;
            }
            let time = now - a.at;
            if time >= STUCK_S {
                if !std::mem::replace(&mut a.is_stuck, true) {
                    count += 1;
                    late[a.of].extend([key.0, key.1]);
                }
                longest = longest.max(time);
            }
        }
        self.stuck.set((count, longest));
        // Each says for the report where they lie. What it has answered by then has waited for the worker itself.
        let mut is_new = false;
        for (worker, late) in workers.iter().zip(&late).filter(|l| !l.1.is_empty()) {
            let late = Uint32Array::from(&late[..]);
            let _ = worker.post_message(&obj(&[("late", late.into())]));
            is_new = true;
        }
        if is_new {
            let stuck = Array::of2(&count.into(), &longest.into());
            let _ = workers[0].post_message(&obj(&[("stuck", stuck.into())]));
        }
    }

    /// Ends the loaders that nobody needs, and starts them again. `hurry`: see `rest::Now`.
    fn look_who_rests(self: &Rc<Self>, dt: f64, hurry: bool) {
        if !self.rest.borrow().is_on() {
            return;
        }
        let clock = self.clock.get();
        let now = {
            let asked = &self.asked.borrow().open;
            let since = asked.values().map(|a| a.at).fold(clock, f64::min);
            // One that is starting counts as work, so nobody ends before it is there.
            let is_starting = self.starting.get() > 0 || !self.due.borrow().is_empty();
            rest::Now {
                open: asked.len(),
                longest: clock - since,
                asked: self.is_asked.take(),
                hurry: hurry || is_starting,
            }
        };
        let turn = self.rest.borrow_mut().pass(dt, now);
        match turn {
            Some(Turn::Ask) => self.tell_first(&obj(&[("may_rest", true.into())])),
            Some(Turn::End) => self.end_others(),
            Some(Turn::Start) => {
                let count = self.workers.borrow().len();
                let all = (1..count).rev().filter(|&i| self.hands.has_ended(i));
                self.due.borrow_mut().extend(all);
            }
            None => {}
        }
    }

    /// The next one of those that are to start, if it is time for it.
    fn start_next(self: &Rc<Self>) {
        let clock = self.clock.get();
        if clock - self.started_at.get() < APART_S {
            return;
        }
        let next = self.due.borrow_mut().pop();
        if let Some(i) = next {
            self.started_at.set(clock);
            self.start_again(i);
        }
    }

    fn kinds_open(&self) -> JsValue {
        let open = self.open.borrow().iter().copied().collect::<Vec<_>>();
        Uint32Array::from(&open[..]).into()
    }

    /// No question is open now, so none of them has anything in its hands.
    fn end_others(&self) {
        for (i, worker) in self.workers.borrow().iter().enumerate().skip(1) {
            worker.set_onmessage(None);
            worker.set_onerror(None);
            worker.terminate();
            self.hands.ends(i);
            self.lives.borrow_mut().ended(i);
        }
        self.asked.borrow_mut().others_ended();
        self.tell_first(&obj(&[("ended", self.kinds_open())]));
        web_sys::console::debug_1(&"all loaders but one have ended".into());
    }

    /// Until it is there, the first one goes on with its work.
    fn start_again(self: &Rc<Self>, i: usize) {
        self.starting.set(self.starting.get() + 1);
        let me = self.clone();
        spawn_local(async move {
            #[cfg(target_arch = "wasm32")]
            let fits = crate::start::script_fits().await;
            #[cfg(not(target_arch = "wasm32"))]
            let fits = true;
            let begun = match fits {
                true => me.spawn_again(i),
                false => Err("the server has another release now".into()),
            };
            let begun = match begun {
                Ok(begun) => begun.await.map_err(|e| message(&e)),
                Err(e) => Err(e),
            };
            me.starting.set(me.starting.get() - 1);
            match begun {
                Ok(_) => me.is_there_again(i),
                Err(e) => me.didnt_start(i, &e),
            }
        });
    }

    /// Settles when it is there.
    fn spawn_again(self: &Rc<Self>, i: usize) -> Result<JsFuture, String> {
        let began = now_ms();
        let line = MessageChannel::new().map_err(|e| message(&e))?;
        let share = i as u32;
        let worker = self.start.spawn(share, Some(line.port2()), Array::new())?;
        let me = self.clone();
        let begun = opened(&worker, share, move |said| me.says(i, said), LOOKS_AGAIN);
        self.workers.borrow_mut()[i] = worker;
        let news = obj(&[("line", line.port1().into()), ("share", share.into())]);
        let sent =
            self.workers.borrow()[0].post_message_with_transfer(&news, &Array::of1(&line.port1()));
        sent.map_err(|e| message(&e))?;
        let took = now_ms() - began;
        web_sys::console::debug_1(&format!("loader {i} starts again, {took:.2} ms").into());
        Ok(begun.into())
    }

    /// It takes its kinds back, with all that is open of them. It tells the first one itself: see `hands`.
    fn is_there_again(self: &Rc<Self>, i: usize) {
        let began = now_ms();
        self.listen(i);
        self.lives.borrow_mut().heard(i);
        self.hands.is_there(i);
        let workers = self.workers.borrow();
        let _ = workers[i].post_message(&self.told.borrow());
        let _ = workers[i].post_message(&obj(&[("known", self.kinds_open())]));
        for ask in self.asked.borrow_mut().goes_back(&self.hands, i) {
            let _ = workers[i].post_message(&ask);
        }
        let took = now_ms() - began;
        web_sys::console::debug_1(&format!("loader {i} is there again, {took:.2} ms").into());
    }

    /// Everything goes on without it, only slower.
    fn didnt_start(&self, i: usize, why: &str) {
        web_sys::console::warn_1(&format!("loader {i} didn't start again: {why}").into());
        let worker = &self.workers.borrow()[i];
        worker.set_onmessage(None);
        worker.set_onerror(None);
        worker.terminate();
        self.due.borrow_mut().clear();
        self.rest.borrow_mut().failed();
        #[cfg(target_arch = "wasm32")]
        crate::start::refuse_script();
    }

    /// Nobody waits any more for what was asked before this turn.
    pub fn forget(&self, turn: u32) {
        self.asked.borrow_mut().forget(turn);
    }

    /// `dt` seconds have passed, and something `comes` over the line or not. Returns why loading can't go on, once: the
    /// first loader has died, or one that nobody can do without.
    /// `hurry`: see `rest::Now`.
    pub fn look_after(self: &Rc<Self>, dt: f32, comes: bool, hurry: bool) -> Option<String> {
        self.clock.set(self.clock.get() + dt as f64);
        self.look_for_stuck(comes);
        for i in self.lives.borrow_mut().pass(dt) {
            let _ = self.workers.borrow()[i].post_message(&ALIVE.into());
        }
        if self.is_over.get() {
            return None;
        }
        self.look_who_rests(dt as f64, hurry);
        let dead = self.lives.borrow_mut().dead();
        if let Some((i, why)) = dead {
            // Without a world file nobody downloads for the others. The app's threads can't be ended from outside.
            let may = i > 0 && self.start.world.is_string() && cfg!(target_arch = "wasm32");
            if !may {
                self.is_over.set(true);
                return Some(why);
            }
            self.has_died(i, &why);
        }
        self.start_next();
        None
    }

    /// The first loader does its work from here on, and then another one starts in its place, as after a rest.
    fn has_died(&self, i: usize, why: &str) {
        web_sys::console::warn_1(&format!("{why}: the first loader has its work").into());
        let workers = self.workers.borrow();
        workers[i].set_onmessage(None);
        workers[i].set_onerror(None);
        workers[i].terminate();
        self.hands.ends(i);
        let gone = [("gone", (i as u32).into()), ("open", self.kinds_open()), ("why", why.into())];
        let _ = workers[0].post_message(&obj(&gone));
        for ask in self.asked.borrow_mut().goes_over(&self.hands, i, self.clock.get()) {
            let _ = workers[0].post_message(&ask);
        }
        let times = &mut self.replaced.borrow_mut()[i];
        if *times < AGAIN {
            *times += 1;
            self.due.borrow_mut().push(i);
        }
    }
}
