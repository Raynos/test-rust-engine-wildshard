//! The workers that load zones, as the drawing worker sees them: it starts them, asks them, hears their
//! answers and finds out when one has died. All but the first can be replaced: what was asked and not
//! answered is asked anew, and only a report says so. The first one downloads and writes to disk for all,
//! so without it loading can't go on.

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use gpu::js::{get, message, obj};
use js_sys::{Array, Function, Uint32Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{MessageChannel, MessageEvent, MessagePort, Worker};

use crate::lives::Lives;
use crate::loader::ALIVE;
use crate::params::Params;
use crate::spawn_worker;

/// More would only wait for the same disk, network and processor. `Now::LoaderMs` has a place for each.
pub const LOADERS: u32 = 4;
/// So often another worker takes over from the same loader. After that the trouble lies elsewhere.
///
/// None for now: 2 once the run on the graphics card in which loaders die is right.
const AGAIN: u32 = 0;
/// A question that is open for so many seconds while nothing comes over the line waits for the loaders alone.
/// Even the slowest phone answers all that it is asked at once in less. The streamer gives one up after 4.
const STUCK_S: f64 = 3.0;
/// How often somebody looks for such questions, in seconds.
const STUCK_LOOK_S: f64 = 0.5;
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
    shares: u32,
    /// Where they leave work for each other.
    board: JsValue,
    /// Makes ways to the loading screen, if there is one.
    steps: Option<Box<dyn Fn() -> MessagePort>>,
}

impl Start {
    /// `line` leads to the first loader, and that one has the other ends of all, in `lines`. `instead`: why
    /// the one before it is gone.
    fn spawn(
        &self,
        share: u32,
        line: Option<MessagePort>,
        lines: Array,
        instead: Option<&str>,
    ) -> Result<Worker, String> {
        let port = self.steps.as_ref().map(|more| more());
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
            ("share", share.into()),
            ("shares", self.shares.into()),
            ("steps", port.into()),
            ("line", line.into()),
            ("lines", lines.into()),
            ("board", self.board.clone()),
            ("instead", instead.into()),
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
        let start = Start {
            world: world.map_or(JsValue::NULL, |w| p.beside(w, "wsworld").into()),
            made: p.made.clone(),
            zones: p.zones.iter().map(|z| JsValue::from_str(z)).collect(),
            copies: p.copies,
            packs: p.packs,
            gap: p.gap,
            gently: p.gently.unwrap_or(false),
            shares: shares.clamp(1, p.loaders.unwrap_or(LOADERS)),
            board: crate::jobs::board(),
            steps: steps.dyn_ref::<MessagePort>().map(split),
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
            let worker = start.spawn(share, line, all, None)?;
            first.push(&opened(&worker, share, later.clone()));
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

/// Settles with the message that a loader sends once its zones are open. Without somebody who
/// listens for errors, one that fails for lack of memory would leave the page waiting for ever.
fn opened(worker: &Worker, share: u32, later: Later) -> js_sys::Promise {
    js_sys::Promise::new(&mut |done, refuse| {
        let later = later.clone();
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
            if data == ALIVE {
                return;
            }
            if let Some(why) = get(&data, "error").as_string() {
                failed(&format!("stopped: {why}"));
            } else if heard.get().is_none() {
                later.borrow_mut().push((share as usize, data));
            } else if get(&data, "started").is_undefined() {
                heard.set(None);
                let _ = done.call1(&JsValue::NULL, &data);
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
                if times >= LOOKS {
                    let s = LOOKS * LOOK_MS as u32 / 1000;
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

/// Makes more ports that all lead to `to`, and hear everything it says.
fn split(to: &MessagePort) -> Box<dyn Fn() -> MessagePort> {
    let ours: Rc<RefCell<Vec<MessagePort>>> = Rc::default();
    let (all, out) = (ours.clone(), to.clone());
    let down = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        for p in all.borrow().iter() {
            let _ = p.post_message(&e.data());
        }
    });
    to.set_onmessage(Some(down.as_ref().unchecked_ref()));
    down.forget(); // lives as long as the worker
    let up = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        let _ = out.post_message(&e.data());
    });
    let hear = up.into_js_value().unchecked_into::<Function>();
    Box::new(move || {
        let both = MessageChannel::new().expect_throw("a browser with workers has channels");
        both.port1().set_onmessage(Some(&hear));
        ours.borrow_mut().push(both.port1());
        both.port2()
    })
}

/// A question by its turn and its ticket.
type Question = (u32, u32);

struct Asked {
    /// The loader that it went to.
    of: usize,
    ask: Array,
    /// On the loaders' `clock`.
    at: f64,
    /// It is counted among the stuck ones.
    is_stuck: bool,
}

pub struct Loaders {
    start: Start,
    /// Each has every so-many-th kind of zone.
    workers: RefCell<Vec<Worker>>,
    lives: RefCell<Lives>,
    /// How often each was replaced.
    replaced: RefCell<Vec<u32>>,
    /// Whom each question went to that has no answer yet.
    asked: RefCell<HashMap<Question, Asked>>,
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
}

impl Loaders {
    /// `hear` gets whatever they say from here on, and who said it. `open`: the kinds that are open.
    pub fn new(
        l: Loading,
        open: impl Iterator<Item = u32>,
        hear: impl Fn(usize, JsValue) + 'static,
    ) -> Rc<Loaders> {
        let count = l.workers.len();
        let all = Rc::new(Loaders {
            start: l.start,
            workers: RefCell::new(l.workers),
            lives: RefCell::new(Lives::new(count)),
            replaced: RefCell::new(vec![0; count]),
            asked: RefCell::new(HashMap::with_capacity(ROOM)),
            clock: Cell::default(),
            looked: Cell::default(),
            stuck: Cell::default(),
            open: RefCell::new(open.collect()),
            hear: Box::new(hear),
            told: RefCell::new(JsValue::UNDEFINED),
            is_over: Cell::default(),
        });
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
            let asked = self.asked.borrow_mut().remove(&(n(0), n(1)));
            // Its bytes would keep others from lying where the card can read them.
            if cfg!(feature = "native") && asked.is_none() {
                return; // nobody waits for it any more
            }
        } else if let Some(kinds) = get(&said, "kinds").dyn_ref::<Array>() {
            // One without its plants counts only when they are there, so whoever takes over opens it anew.
            let kinds = kinds.iter().filter(|k| !get(k, "bare").is_truthy());
            let kinds = kinds.filter_map(|k| get(&k, "kind").as_f64());
            self.open.borrow_mut().extend(kinds.map(|k| k as u32));
        }
        (self.hear)(i, said);
    }

    /// Sends a question about a kind of zone, as `loader::start` has it, to whoever has that kind.
    pub fn ask(&self, kind: u32, ask: Array) {
        let workers = self.workers.borrow();
        let i = kind as usize % workers.len();
        // One that is starting hears nothing yet. It gets all of them as soon as it can.
        if self.lives.borrow().is_there(i) {
            let _ = workers[i].post_message(&ask);
        }
        let n = |i| ask.get(i).as_f64().unwrap_or(0.0) as u32;
        let mut asked = self.asked.borrow_mut();
        let key = (n(0), n(1));
        let asked_now = Asked {
            of: i,
            ask,
            at: self.clock.get(),
            is_stuck: false,
        };
        asked.insert(key, asked_now);
    }

    /// Something for the first one, which downloads.
    pub fn tell_first(&self, news: &JsValue) {
        let _ = self.workers.borrow()[0].post_message(news);
    }

    /// A question that was asked already has another rank now. Whoever takes over later hears only that one.
    pub fn sooner(&self, [turn, ticket]: [u32; 2], rank: f32) {
        if let Some(a) = self.asked.borrow().get(&(turn, ticket)) {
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
        if let Some(a) = self.asked.borrow_mut().remove(&(turn, ticket)) {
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
        let (mut count, mut longest) = self.stuck.get();
        let workers = self.workers.borrow();
        let mut late = vec![Vec::new(); workers.len()];
        for (key, a) in self.asked.borrow_mut().iter_mut() {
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

    /// Nobody waits any more for what was asked before this turn.
    pub fn forget(&self, turn: u32) {
        self.asked.borrow_mut().retain(|q, _| q.0 >= turn);
    }

    /// `dt` seconds have passed, and something `comes` over the line or not. Returns why loading can't go on, once.
    pub fn look_after(self: &Rc<Self>, dt: f32, comes: bool) -> Option<String> {
        self.clock.set(self.clock.get() + dt as f64);
        self.look_for_stuck(comes);
        for i in self.lives.borrow_mut().pass(dt) {
            let _ = self.workers.borrow()[i].post_message(&ALIVE.into());
        }
        if self.is_over.get() {
            return None;
        }
        let (i, why) = self.lives.borrow_mut().dead()?;
        // Without a world file nobody downloads for the others, and none can be replaced.
        let may = i > 0 && self.start.world.is_string();
        if !may || self.replaced.borrow()[i] == AGAIN {
            self.is_over.set(true);
            return Some(why);
        }
        self.replaced.borrow_mut()[i] += 1;
        if let Err(e) = self.replace(i, &why) {
            self.lives.borrow_mut().broke(i, &e);
        }
        None
    }

    fn replace(self: &Rc<Self>, i: usize, why: &str) -> Result<(), String> {
        web_sys::console::warn_1(&format!("{why}: another one takes over").into());
        let old = self.workers.borrow()[i].clone();
        old.set_onmessage(None);
        old.set_onerror(None);
        old.terminate();
        let line = MessageChannel::new().map_err(|e| message(&e))?;
        let worker = self
            .start
            .spawn(i as u32, Some(line.port2()), Array::new(), Some(why))?;
        let open = self.open.borrow().iter().copied().collect::<Vec<_>>();
        let news = obj(&[
            ("line", line.port1().into()),
            ("share", (i as u32).into()),
            ("open", Uint32Array::from(&open[..]).into()),
        ]);
        let sent =
            self.workers.borrow()[0].post_message_with_transfer(&news, &Array::of1(&line.port1()));
        sent.map_err(|e| message(&e))?;
        let begun = JsFuture::from(opened(&worker, i as u32, Later::default()));
        self.workers.borrow_mut()[i] = worker;
        let me = self.clone();
        spawn_local(async move {
            if let Err(e) = begun.await {
                return me.lives.borrow_mut().broke(i, &message(&e));
            }
            me.listen(i);
            me.lives.borrow_mut().heard(i);
            let worker = me.workers.borrow()[i].clone();
            let _ = worker.post_message(&me.told.borrow());
            for a in me.asked.borrow().values().filter(|a| a.of == i) {
                let _ = worker.post_message(&a.ask);
            }
        });
        Ok(())
    }
}
