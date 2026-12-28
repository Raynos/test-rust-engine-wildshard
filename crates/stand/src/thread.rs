//! A thread as a browser's worker: it does one thing after another, and is told by messages.
//!
//! What it does next, in this order: what was put off (`soon`), futures that can go on, the next
//! picture, one message, one timer. Then it waits for whatever comes first.

use std::cell::{Cell, OnceCell, RefCell};
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::pin::Pin;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, LazyLock, Mutex, MutexGuard, OnceLock, PoisonError, Weak};
use std::task::{Context, Wake, Waker};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use crate::aside::Gift;
use crate::bytes::{Buffer, Of, View, Words, buffer_of};
use crate::card::Canvas;
use crate::value::{Array, Function, JsCast, JsValue, Kind, Object, V, sort};

type Said = Result<JsValue, JsValue>;

/// When the program's clock read 0, and what time it was then, in milliseconds since 1970. That was
/// just before anybody asked: the engine takes a time of 0 for never.
static START: LazyLock<(Instant, f64)> = LazyLock::new(|| {
    let before = Duration::from_millis(1);
    let unix = (SystemTime::now() - before).duration_since(UNIX_EPOCH);
    (
        Instant::now() - before,
        unix.map_or(0.0, |t| t.as_secs_f64() * 1000.0),
    )
});

/// Milliseconds since the program began. All threads have the same clock.
pub fn now_ms() -> f64 {
    START.0.elapsed().as_secs_f64() * 1000.0
}
/// Milliseconds since 1970, on the same clock.
pub fn unix_ms() -> f64 {
    START.1 + now_ms()
}
pub(crate) fn clock_start() -> f64 {
    START.1
}

fn number() -> u64 {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    NEXT.fetch_add(1, Ordering::Relaxed)
}

/// What comes to a thread from others.
pub(crate) enum Mail {
    /// What a promise settles with.
    Settle(u64, Box<dyn FnOnce() -> Said + Send>),
    /// A letter lies at this end of a channel.
    Letter(u64),
    Do(Box<dyn FnOnce() + Send>),
}

#[derive(Default)]
pub(crate) struct Inbox {
    /// Whoever holds this one may take `ready` and the canvas's beat, and nothing else. So nobody rings, puts or
    /// nudges while holding one of those two.
    mail: Mutex<VecDeque<Mail>>,
    /// Futures that can go on.
    ready: Mutex<VecDeque<u64>>,
    bell: Condvar,
    is_over: AtomicBool,
    /// Rings somebody who waits in another way, such as a window's own loop.
    ring: OnceLock<Box<dyn Fn() + Send + Sync>>,
}
impl Inbox {
    pub fn put(&self, m: Mail) {
        self.mail.lock().unwrap().push_back(m);
        self.wake();
    }
    /// Has the thread look again whether there is something to do.
    pub fn nudge(&self) {
        // The lock is the one that the waiting thread sleeps on.
        drop(self.mail.lock().unwrap());
        self.wake();
    }
    pub fn hang(&self) {
        let _mail = self.mail.lock().unwrap();
        loop {
            std::thread::park();
        }
    }
    fn wake(&self) {
        self.bell.notify_one();
        if let Some(ring) = self.ring.get() {
            ring();
        }
    }
    fn end(&self) {
        self.is_over.store(true, Ordering::Relaxed);
        self.nudge();
    }
}

struct Task {
    id: u64,
    inbox: Arc<Inbox>,
}
impl Wake for Task {
    fn wake(self: Arc<Self>) {
        self.inbox.ready.lock().unwrap().push_back(self.id);
        self.inbox.nudge();
    }
}

type Future = Pin<Box<dyn std::future::Future<Output = ()>>>;
type Awaited = Box<dyn FnOnce(Said)>;

struct Timer {
    id: i32,
    every: Option<Duration>,
    f: Rc<dyn Fn()>,
}

#[derive(Default)]
struct Home {
    inbox: Arc<Inbox>,
    soon: RefCell<VecDeque<Box<dyn FnOnce()>>>,
    tasks: RefCell<HashMap<u64, Future>>,
    awaited: RefCell<HashMap<u64, Awaited>>,
    timers: RefCell<BTreeMap<(Instant, u64), Timer>>,
    /// Those that somebody listens at.
    ports: RefCell<HashMap<u64, JsValue>>,
    frame: RefCell<Option<Function>>,
    frame_at: Cell<Option<Instant>>,
    /// The number of the screen's beat that had its picture, and the time that one was given.
    beat: Cell<u64>,
    told: Cell<f64>,
    canvas: RefCell<Option<Arc<Canvas>>>,
}

thread_local! {
    static HOME: Home = Home::default();
    static GLOBAL: OnceCell<JsValue> = const { OnceCell::new() };
}

pub(crate) fn inbox() -> Arc<Inbox> {
    HOME.with(|h| h.inbox.clone())
}
/// Does it after what is being done now, and before any message.
pub(crate) fn soon(f: impl FnOnce() + 'static) {
    HOME.with(|h| h.soon.borrow_mut().push_back(Box::new(f)));
}
/// Does it in its turn, with messages in between.
pub(crate) fn later(f: impl FnOnce() + 'static) {
    let f = RefCell::new(Some(f));
    timer(Duration::ZERO, None, move || {
        if let Some(f) = f.take() {
            f();
        }
    });
}
pub(crate) fn run(f: Future) {
    let id = number();
    HOME.with(|h| {
        h.tasks.borrow_mut().insert(id, f);
        h.inbox.ready.lock().unwrap().push_back(id);
    });
}
pub(crate) fn await_from_elsewhere(then: impl FnOnce(Said) + 'static) -> u64 {
    let ticket = number();
    HOME.with(|h| h.awaited.borrow_mut().insert(ticket, Box::new(then)));
    ticket
}
fn timer(after: Duration, every: Option<Duration>, f: impl Fn() + 'static) -> i32 {
    let n = number();
    let (id, f) = (n as i32, Rc::new(f) as Rc<dyn Fn()>);
    let at = (Instant::now() + after, n);
    HOME.with(|h| h.timers.borrow_mut().insert(at, Timer { id, every, f }));
    id
}

fn poll(id: u64) {
    // Taken out meanwhile, because it may start others.
    let Some(mut task) = HOME.with(|h| h.tasks.borrow_mut().remove(&id)) else {
        return;
    };
    let waker = Waker::from(Arc::new(Task { id, inbox: inbox() }));
    let done = task.as_mut().poll(&mut Context::from_waker(&waker));
    if done.is_pending() {
        HOME.with(|h| h.tasks.borrow_mut().insert(id, task));
    }
}

/// Everything that goes before the next message.
fn settle_down() {
    loop {
        if let Some(f) = HOME.with(|h| h.soon.borrow_mut().pop_front()) {
            f();
        } else if let Some(id) = HOME.with(|h| h.inbox.ready.lock().unwrap().pop_front()) {
            poll(id);
        } else {
            return;
        }
    }
}

/// One round of what a thread does. False if there was nothing to do.
fn round() -> bool {
    settle_down();
    let mut did = picture();
    settle_down();
    crate::card::look();
    if let Some(m) = HOME.with(|h| h.inbox.mail.lock().unwrap().pop_front()) {
        did = true;
        match m {
            Mail::Do(f) => f(),
            Mail::Settle(ticket, make) => {
                if let Some(then) = HOME.with(|h| h.awaited.borrow_mut().remove(&ticket)) {
                    then(make());
                }
            }
            Mail::Letter(id) => {
                let port = HOME.with(|h| h.ports.borrow().get(&id).cloned());
                if let Some(port) = port {
                    open_letter(&port);
                }
            }
        }
        settle_down();
    }
    let due = HOME.with(|h| {
        let mut timers = h.timers.borrow_mut();
        let first = timers.first_entry()?;
        (first.key().0 <= Instant::now()).then(|| first.remove())
    });
    if let Some(t) = due {
        did = true;
        (t.f)();
        if let Some(every) = t.every {
            let at = (Instant::now() + every, number());
            HOME.with(|h| h.timers.borrow_mut().insert(at, t));
        }
        settle_down();
    }
    did
}

/// A screen that says nothing for so long shows nothing. Then pictures come by our own clock.
const SILENCE: Duration = Duration::from_millis(100);

/// When the next picture is to be drawn. None: nobody wants one.
fn picture_at() -> Option<Instant> {
    HOME.with(|h| {
        h.frame.borrow().as_ref()?;
        let now = Instant::now();
        let own = h.frame_at.get().unwrap_or(now);
        let canvas = h.canvas.borrow();
        Some(match canvas.as_ref().and_then(|c| c.last_beat()) {
            Some((n, _)) if n != h.beat.get() => now,
            Some((_, at)) => own.max(at + SILENCE),
            None => own,
        })
    })
}

/// Has the next picture drawn if it is time for one.
fn picture() -> bool {
    if picture_at().is_none_or(|at| at > Instant::now()) {
        return false;
    }
    let canvas = HOME.with(|h| h.canvas.borrow().clone());
    let began = Instant::now();
    if let Some(c) = &canvas
        && !c.begin()
    {
        // Nobody can see it.
        HOME.with(|h| {
            h.frame_at.set(Some(began + SILENCE));
            if let Some((n, _)) = canvas.as_ref().and_then(|c| c.last_beat()) {
                h.beat.set(n);
            }
        });
        return true;
    }
    // It may have waited there for the card, so only now is it known for which beat this one is.
    let beat = canvas.as_ref().and_then(|c| c.last_beat());
    let is_new = |n: u64| HOME.with(|h| h.beat.replace(n)) != n;
    let time = match beat {
        // The beats are even, and so is how the world moves from one picture to the next.
        Some((n, at)) if is_new(n) => at.saturating_duration_since(START.0).as_secs_f64() * 1000.0,
        _ => now_ms(),
    };
    let time = HOME.with(|h| {
        h.told.set(time.max(h.told.get()));
        h.told.get()
    });
    let period = canvas.as_ref().map_or(crate::card::PERIOD, |c| c.period());
    let f = HOME.with(|h| {
        let due = h.frame_at.get().unwrap_or(began);
        // One that comes late doesn't make the next ones come faster.
        let next = (due + period).max(began + period / 2);
        h.frame_at.set(Some(next));
        h.frame.take()
    });
    if let Some(f) = f {
        let _ = f.call1(&JsValue::UNDEFINED, &time.into());
    }
    if let Some(c) = &canvas {
        c.present();
    }
    true
}

/// Until when there is nothing to do, unless something comes.
fn next_due() -> Option<Instant> {
    HOME.with(|h| {
        let timer = h.timers.borrow().first_key_value().map(|t| t.0.0);
        let card = crate::card::next_look();
        [timer, picture_at(), card].into_iter().flatten().min()
    })
}

/// Does what there is to do now, for a thread that also waits for other things. Returns until when
/// it may sleep if nothing comes; `ring_with` tells it when something does.
pub fn pump() -> Option<Instant> {
    while round() {}
    next_due()
}
/// Called from any thread when something comes for this one.
pub fn ring_with(ring: impl Fn() + Send + Sync + 'static) {
    let _ = inbox().ring.set(Box::new(ring));
}

/// Goes on until `is_done`, or until somebody ends this thread.
pub fn live(is_done: impl Fn() -> bool) {
    let inbox = inbox();
    while !is_done() && !inbox.is_over.load(Ordering::Relaxed) {
        if round() {
            continue;
        }
        let until = next_due();
        let mail = inbox.mail.lock().unwrap();
        let is_idle = mail.is_empty()
            && inbox.ready.lock().unwrap().is_empty()
            // A beat that came just now has rung already.
            && picture_at().is_none_or(|at| at > Instant::now())
            && !inbox.is_over.load(Ordering::Relaxed);
        if !is_idle {
            continue;
        }
        match until {
            None => drop(inbox.bell.wait(mail).unwrap()),
            Some(until) => {
                let left = until.saturating_duration_since(Instant::now());
                drop(inbox.bell.wait_timeout(mail, left).unwrap());
            }
        }
    }
}

// Messages.

/// A value on its way to another thread.
pub enum Parcel {
    Undefined,
    Null,
    Bool(bool),
    Num(f64),
    Str(Arc<str>),
    List(Vec<Parcel>),
    Fields(Vec<(Arc<str>, Parcel)>),
    Bytes(Vec<u8>),
    Shared(Arc<[AtomicU64]>),
    /// Which numbers, over what, from where and how long.
    #[doc(hidden)]
    View(u8, Box<Parcel>, usize, usize),
    #[doc(hidden)]
    Port(Letterbox),
    Canvas(Arc<Canvas>),
    /// See `aside::give`.
    #[doc(hidden)]
    Gift(Box<dyn std::any::Any + Send>),
    /// The same buffer as the one packed as this.
    Again(usize),
}
/// An end of a channel on its way.
pub struct Letterbox(Arc<End>);

const LISTS: [Of; 5] = [Of::U8, Of::I32, Of::U32, Of::F32, Of::F64];

struct Packing<'a> {
    given: &'a [JsValue],
    /// Buffers so far.
    seen: Vec<JsValue>,
}
impl Packing<'_> {
    fn pack(&mut self, v: &JsValue) -> Result<Parcel, JsValue> {
        let o = match &v.0 {
            V::Undefined => return Ok(Parcel::Undefined),
            V::Null => return Ok(Parcel::Null),
            V::Bool(b) => return Ok(Parcel::Bool(*b)),
            V::Num(n) => return Ok(Parcel::Num(*n)),
            V::Str(s) => return Ok(Parcel::Str(s.clone())),
            V::Obj(o) => o,
        };
        let is_given = || self.given.contains(v);
        match &o.kind {
            Kind::Plain => {
                let all = v.fields().into_iter();
                let all = all.map(|(k, v)| Ok((k, self.pack(&v)?)));
                Ok(Parcel::Fields(all.collect::<Result<_, JsValue>>()?))
            }
            Kind::List(l) => {
                let all = l
                    .borrow()
                    .iter()
                    .map(|v| self.pack(v))
                    .collect::<Result<_, _>>();
                Ok(Parcel::List(all?))
            }
            Kind::Call(_) => Err("a function can't be sent".into()),
            Kind::Host(_) => {
                if let Some(i) = self.seen.iter().position(|s| s == v) {
                    return Ok(Parcel::Again(i));
                }
                if let Some(g) = v.as_host::<Gift>() {
                    let it = g.0.take().ok_or("it was given away already")?;
                    return Ok(Parcel::Gift(it));
                }
                if let Some(b) = v.as_host::<Buffer>() {
                    self.seen.push(v.clone());
                    let bytes = if self.given.contains(v) {
                        b.0.take()
                    } else {
                        b.0.borrow().clone()
                    };
                    return Ok(Parcel::Bytes(bytes));
                }
                if let Some(w) = v.as_host::<Words>() {
                    self.seen.push(v.clone());
                    return Ok(Parcel::Shared(w.clone()));
                }
                if let Some(w) = v.as_host::<View>() {
                    let of = LISTS.iter().position(|l| *l == w.of).unwrap_or(0) as u8;
                    let buffer = Box::new(self.pack(&w.buffer)?);
                    return Ok(Parcel::View(of, buffer, w.at, w.len));
                }
                if let Some(c) = v.as_host::<Arc<Canvas>>() {
                    return Ok(Parcel::Canvas(c.clone()));
                }
                match v.as_host::<Port>() {
                    Some(p) if is_given() => {
                        p.leave();
                        Ok(Parcel::Port(Letterbox(p.end.clone())))
                    }
                    _ => Err("this can't be sent".into()),
                }
            }
        }
    }
}

fn pack(v: &JsValue, given: &[JsValue]) -> Result<Parcel, JsValue> {
    let seen = Vec::new();
    Packing { given, seen }.pack(v)
}

fn unpack(p: Parcel, seen: &mut Vec<JsValue>) -> JsValue {
    match p {
        Parcel::Undefined => JsValue::UNDEFINED,
        Parcel::Null => JsValue::NULL,
        Parcel::Bool(b) => b.into(),
        Parcel::Num(n) => n.into(),
        Parcel::Str(s) => s.into(),
        Parcel::List(all) => {
            let all = all.into_iter().map(|p| unpack(p, seen));
            all.collect::<Array>().into()
        }
        Parcel::Fields(all) => {
            let to = JsValue::from(Object::new());
            for (k, p) in all {
                to.set_field(k, unpack(p, seen));
            }
            to
        }
        Parcel::Bytes(b) => {
            let b = buffer_of(b);
            seen.push(b.clone());
            b
        }
        Parcel::Shared(w) => {
            let w = JsValue::host(w);
            seen.push(w.clone());
            w
        }
        Parcel::View(of, buffer, at, len) => {
            let (of, buffer) = (LISTS[of as usize], unpack(*buffer, seen));
            JsValue::host(View {
                of,
                buffer,
                at,
                len,
            })
        }
        Parcel::Port(Letterbox(end)) => Port::over(end, Sort::Port),
        Parcel::Canvas(c) => JsValue::host(c),
        Parcel::Gift(it) => JsValue::host(Gift(RefCell::new(Some(it)))),
        Parcel::Again(i) => seen[i].clone(),
    }
}

enum Letter {
    Message(Parcel),
    Error(String),
}

/// One end of a channel between two threads, or between two places on one.
struct End {
    id: u64,
    /// What came and wasn't read, and who listens.
    letters: Mutex<(VecDeque<Letter>, Option<Arc<Inbox>>)>,
    other: OnceLock<Weak<End>>,
}
impl End {
    fn pair() -> [Arc<End>; 2] {
        let new = || {
            Arc::new(End {
                id: number(),
                letters: Mutex::default(),
                other: OnceLock::new(),
            })
        };
        let both = [new(), new()];
        for (a, b) in [(0, 1), (1, 0)] {
            let _ = both[a].other.set(Arc::downgrade(&both[b]));
        }
        both
    }
    fn send(&self, l: Letter) {
        if let Some(to) = self.other.get().and_then(Weak::upgrade) {
            let mut letters = to.letters.lock().unwrap();
            letters.0.push_back(l);
            if let Some(inbox) = &letters.1 {
                inbox.put(Mail::Letter(to.id));
            }
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Sort {
    Port,
    Worker,
    /// The whole thread, as it sees whoever started it.
    Scope,
}

/// What stands behind ports, workers and a worker's own scope.
struct Port {
    end: Arc<End>,
    sort: Sort,
    on_message: RefCell<Option<Function>>,
    on_error: RefCell<Option<Function>>,
    /// For a worker: its thread.
    thread: OnceCell<Arc<Inbox>>,
}
impl Port {
    fn over(end: Arc<End>, sort: Sort) -> JsValue {
        JsValue::host(Port {
            end,
            sort,
            on_message: RefCell::default(),
            on_error: RefCell::default(),
            thread: OnceCell::new(),
        })
    }
    /// Nobody listens here any more. What comes stays until somebody does.
    fn leave(&self) {
        self.end.letters.lock().unwrap().1 = None;
        HOME.with(|h| h.ports.borrow_mut().remove(&self.end.id));
    }
}
fn port(v: &JsValue) -> &Port {
    v.as_host().expect("a port")
}

fn listen(v: &JsValue, f: Option<&Function>) {
    let p = port(v);
    let was = p.on_message.replace(f.cloned()).is_some();
    if f.is_none() {
        return p.leave();
    }
    if !was {
        HOME.with(|h| h.ports.borrow_mut().insert(p.end.id, v.clone()));
        let mut letters = p.end.letters.lock().unwrap();
        let inbox = inbox();
        for _ in 0..letters.0.len() {
            inbox.put(Mail::Letter(p.end.id));
        }
        letters.1 = Some(inbox);
    }
}

fn open_letter(v: &JsValue) {
    let p = port(v);
    let letter = p.end.letters.lock().unwrap().0.pop_front();
    let event = JsValue::from(Object::new());
    let (event, to) = match letter {
        None => return,
        Some(Letter::Message(m)) => {
            let data = unpack(m, &mut Vec::new());
            (event.with("data", data), p.on_message.borrow().clone())
        }
        Some(Letter::Error(e)) => (event.with("message", e), p.on_error.borrow().clone()),
    };
    if let Some(f) = to {
        let _ = f.call1(v, &event);
    }
}

fn post(v: &JsValue, what: &JsValue, given: &[JsValue]) -> Result<(), JsValue> {
    port(v).end.send(Letter::Message(pack(what, given)?));
    Ok(())
}

fn is(v: &JsValue, sort: Sort) -> bool {
    v.as_host::<Port>().is_some_and(|p| p.sort == sort)
}
sort!(MessagePort: Object, |v| is(v, Sort::Port));
sort!(Worker: Object, |v| is(v, Sort::Worker));
sort!(DedicatedWorkerGlobalScope: Object, |v| is(v, Sort::Scope));
sort!(MessageEvent: Object, |v| v.is_object());
sort!(Event: Object, |v| v.is_object());
impl Event {
    /// Nobody else hears of it here.
    pub fn prevent_default(&self) {}
}

macro_rules! posts {
    ($($name:ident)*) => {$(
        impl $name {
            pub fn post_message(&self, v: &JsValue) -> Result<(), JsValue> {
                post(self.as_ref(), v, &[])
            }
            pub fn post_message_with_transfer(&self, v: &JsValue, given: &JsValue) -> Result<(), JsValue> {
                post(self.as_ref(), v, &given.unchecked_ref::<Array>().to_vec())
            }
            pub fn post_message_with_transferable(&self, v: &JsValue, given: &JsValue) -> Result<(), JsValue> {
                self.post_message_with_transfer(v, given)
            }
            pub fn set_onmessage(&self, f: Option<&Function>) {
                listen(self.as_ref(), f);
            }
            pub fn set_onerror(&self, f: Option<&Function>) {
                port(self.as_ref()).on_error.replace(f.cloned());
            }
        }
    )*};
}
posts!(MessagePort Worker DedicatedWorkerGlobalScope);
impl MessagePort {
    /// For good in a browser. Here it only stops listening, and what still comes is read by nobody.
    pub fn close(&self) {
        port(self.as_ref()).leave();
    }
}

impl MessageEvent {
    pub fn data(&self) -> JsValue {
        self.field("data")
    }
}

pub struct MessageChannel([MessagePort; 2]);
impl MessageChannel {
    pub fn new() -> Result<MessageChannel, JsValue> {
        let ends = End::pair();
        Ok(MessageChannel(
            ends.map(|e| Port::over(e, Sort::Port).into()),
        ))
    }
    pub fn port1(&self) -> MessagePort {
        self.0[0].clone()
    }
    pub fn port2(&self) -> MessagePort {
        self.0[1].clone()
    }
}

thread_local! {
    /// The threads that this one has started. They end with it, as in a browser.
    static CHILDREN: RefCell<Vec<Arc<Inbox>>> = const { RefCell::new(Vec::new()) };
}

/// What a worker does with the first message it gets.
pub type Main = fn(JsValue) -> Future;

/// Starts a thread that waits for its first message.
pub fn spawn(name: &str, main: Main) -> Result<Worker, JsValue> {
    let [ours, theirs] = End::pair();
    let worker = Port::over(ours, Sort::Worker);
    let (tell, told) = std::sync::mpsc::channel();
    let body = move || {
        let _ = tell.send(inbox());
        let end = theirs.clone();
        let ran = std::panic::catch_unwind(move || {
            let scope = Port::over(theirs, Sort::Scope);
            GLOBAL.with(|g| g.set(furnish(scope.clone())).ok());
            let own = scope.clone();
            let first = JsValue::call(move |_, with| {
                listen(&own, None);
                let event = with.first().cloned().unwrap_or_default();
                run(main(event.field("data")));
                Ok(JsValue::UNDEFINED)
            });
            listen(&scope, Some(&first.into()));
            live(|| false);
        });
        CHILDREN.with(|c| c.take().iter().for_each(|i| i.end()));
        if let Err(why) = ran {
            let why = why
                .downcast_ref::<String>()
                .cloned()
                .or_else(|| why.downcast_ref::<&str>().map(|s| s.to_string()));
            end.send(Letter::Error(why.unwrap_or_default()));
        }
    };
    let thread = std::thread::Builder::new()
        .name(name.into())
        .stack_size(8 << 20)
        .spawn(body);
    thread.map_err(|e| JsValue::from(e.to_string()))?;
    let inbox = told.recv().map_err(|e| JsValue::from(e.to_string()))?;
    CHILDREN.with(|c| c.borrow_mut().push(inbox.clone()));
    let _ = port(&worker).thread.set(inbox);
    Ok(worker.into())
}

/// The scripts of workers that the program has something of its own for.
static SCRIPTS: Mutex<Vec<(&str, Main)>> = Mutex::new(Vec::new());

/// Before any thread asks for it: a worker with this script runs `main`.
pub fn use_script(url: &'static str, main: Main) {
    held(&SCRIPTS).push((url, main));
}
fn script(url: &str) -> Option<Main> {
    held(&SCRIPTS).iter().find(|s| s.0 == url).map(|s| s.1)
}
fn held<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

#[derive(Default)]
pub struct WorkerOptions(RefCell<String>);
impl WorkerOptions {
    pub fn new() -> WorkerOptions {
        WorkerOptions::default()
    }
    pub fn set_name(&self, name: &str) {
        self.0.replace(name.into());
    }
}

impl Worker {
    pub fn new_with_options(url: &str, options: &WorkerOptions) -> Result<Worker, JsValue> {
        let main = script(url).ok_or_else(|| JsValue::from(format!("no script {url}")))?;
        spawn(&options.0.borrow(), main)
    }
    /// The thread stops after what it is doing now.
    pub fn terminate(&self) {
        if let Some(t) = port(self.as_ref()).thread.get() {
            t.end();
        }
    }
}

/// What everybody finds by name.
fn furnish(scope: JsValue) -> JsValue {
    let plain = || JsValue::from(Object::new());
    let nothing = || JsValue::call(|_, _| Ok(JsValue::UNDEFINED));
    // A file from this machine's own disk was here before, and that is what is asked here.
    let entries = JsValue::call(move |_, _| {
        let entry = JsValue::from(Object::new())
            .with("encodedBodySize", 1e9)
            .with("transferSize", 0);
        Ok(Array::of1(&entry).into())
    });
    let mut navigator = plain()
        .with("gpu", crate::card::gpu())
        .with("deviceMemory", crate::memory_gb())
        .with("hardwareConcurrency", crate::cores());
    if let Some(storage) = crate::files::storage() {
        navigator = navigator.with("storage", storage);
    }
    let blob = JsValue::call(|_, with| {
        let parts = with.first().cloned().unwrap_or_default();
        Ok(crate::Blob::new_with_blob_sequence(&parts)?.into())
    });
    let picture = JsValue::call(|_, with| {
        let blob = with.first().and_then(|v| v.dyn_ref::<crate::Blob>());
        let read = match blob {
            Some(b) => crate::card::picture(b),
            None => crate::Promise::done(Err("no blob".into())),
        };
        Ok(read.into())
    });
    scope
        .with("Blob", blob)
        .with("createImageBitmap", picture)
        .with("navigator", navigator)
        .with("isSecureContext", true)
        .with("crossOriginIsolated", true)
        .with("SharedArrayBuffer", nothing())
        .with("Atomics", plain().with("waitAsync", nothing()))
        .with("performance", plain().with("getEntriesByName", entries))
}

/// This thread's own scope.
pub fn global() -> Object {
    let here = GLOBAL.with(|g| {
        let new = || {
            // A thread that nobody started as a worker has nobody to talk to.
            let [end, _] = End::pair();
            furnish(Port::over(end, Sort::Scope))
        };
        g.get_or_init(new).clone()
    });
    here.into()
}
pub(crate) fn post_to_starter(v: &JsValue) {
    let _ = post(&global(), v, &[]);
}

impl DedicatedWorkerGlobalScope {
    pub fn set_timeout_with_callback_and_timeout_and_arguments_0(
        &self,
        f: &Function,
        ms: i32,
    ) -> Result<i32, JsValue> {
        let f = f.clone();
        Ok(after(ms, move || drop(f.call0(&JsValue::UNDEFINED))))
    }
    pub fn set_timeout_with_callback_and_timeout_and_arguments_1(
        &self,
        f: &Function,
        ms: i32,
        with: &JsValue,
    ) -> Result<i32, JsValue> {
        let (f, with) = (f.clone(), with.clone());
        Ok(after(ms, move || {
            drop(f.call1(&JsValue::UNDEFINED, &with));
        }))
    }
    pub fn set_interval_with_callback_and_timeout_and_arguments_0(
        &self,
        f: &Function,
        ms: i32,
    ) -> Result<i32, JsValue> {
        let (f, every) = (f.clone(), Duration::from_millis(ms.max(1) as u64));
        Ok(timer(every, Some(every), move || {
            drop(f.call0(&JsValue::UNDEFINED));
        }))
    }
    pub fn clear_timeout_with_handle(&self, id: i32) {
        HOME.with(|h| h.timers.borrow_mut().retain(|_, t| t.id != id));
    }
    /// Nothing happens here that a listener could hear: see `set_onmessage` for messages.
    pub fn add_event_listener_with_callback(&self, _: &str, _: &Function) -> Result<(), JsValue> {
        Ok(())
    }
    pub fn request_animation_frame(&self, f: &Function) -> Result<i32, JsValue> {
        HOME.with(|h| h.frame.replace(Some(f.clone())));
        Ok(0)
    }
    /// Only one is ever open, so its number says nothing.
    pub fn cancel_animation_frame(&self, _: i32) -> Result<(), JsValue> {
        HOME.with(|h| h.frame.replace(None));
        Ok(())
    }
    pub fn location(&self) -> WorkerLocation {
        WorkerLocation
    }
}
fn after(ms: i32, f: impl Fn() + 'static) -> i32 {
    timer(Duration::from_millis(ms.max(0) as u64), None, f)
}
pub(crate) fn call_after(f: &Function, ms: i32) {
    let f = f.clone();
    after(ms, move || drop(f.call0(&JsValue::UNDEFINED)));
}

/// This thread draws on this canvas: its pictures come when the canvas can take one.
pub(crate) fn draws_on(c: Arc<Canvas>) {
    c.drawn_by(inbox());
    HOME.with(|h| h.canvas.replace(Some(c)));
}

/// Tells the system that a person sees at once if this thread comes late: it goes before others, on the
/// fast cores.
pub fn hurry() {
    #[cfg(target_os = "macos")]
    {
        unsafe extern "C" {
            fn pthread_set_qos_class_self_np(class: u32, less: i32) -> i32;
        }
        /// `QOS_CLASS_USER_INTERACTIVE` of <sys/qos.h>.
        const FIRST: u32 = 0x21;
        // SAFETY: it only takes numbers, and changes nothing but this thread.
        let refused = unsafe { pthread_set_qos_class_self_np(FIRST, 0) };
        debug_assert_eq!(refused, 0);
    }
}

pub struct WorkerLocation;
impl WorkerLocation {
    pub fn href(&self) -> String {
        "app:/".into()
    }
    /// The engine looks for other people on this computer only, and only if the program can ask for them.
    pub fn hostname(&self) -> String {
        let asks = script("./live.js").is_some();
        if asks { "localhost" } else { "" }.into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Asks for a picture, and says when it was drawn for, if it was.
    fn drawn() -> Option<f64> {
        let time = Rc::new(Cell::new(None));
        let to = time.clone();
        let f = JsValue::call(move |_, with| {
            to.set(with.first().and_then(JsValue::as_f64));
            Ok(JsValue::UNDEFINED)
        });
        HOME.with(|h| h.frame.replace(Some(f.unchecked_into())));
        while round() {}
        time.get()
    }

    #[test]
    fn pictures_come_with_the_beats_of_the_screen() {
        let canvas = Canvas::new(None, [16, 16], Duration::from_millis(1));
        draws_on(canvas.clone());
        assert!(drawn().is_some(), "without a screen by our own clock");
        std::thread::sleep(Duration::from_millis(5));
        let first = Instant::now();
        canvas.beat(first);
        let one = drawn().expect("a beat");
        assert!(drawn().is_none(), "no second one for the same beat");
        // Drawn late, but for the time of the beat.
        let long = Duration::from_millis(8);
        std::thread::sleep(long * 2);
        canvas.beat(first + long);
        let two = drawn().expect("the next beat");
        assert!((two - one - 8.0).abs() < 1e-6, "{one} {two}");
        // Two beats while one picture was drawn are one picture.
        canvas.beat(first + long * 2);
        canvas.beat(first + long * 3);
        let three = drawn().expect("the last of both");
        assert!((three - two - 16.0).abs() < 1e-6, "{two} {three}");
        assert!(drawn().is_none());
        // The screen went off.
        std::thread::sleep(SILENCE + long * 3);
        assert!(drawn().expect("by our own clock again") > three);
    }

    #[test]
    fn a_beat_wakes_the_thread_that_draws() {
        let canvas = Canvas::new(None, [16, 16], Duration::from_secs(9));
        draws_on(canvas.clone());
        canvas.beat(Instant::now());
        assert!(drawn().is_some());
        let is_drawn = Rc::new(Cell::new(false));
        let done = is_drawn.clone();
        let f = JsValue::call(move |_, _| {
            done.set(true);
            Ok(JsValue::UNDEFINED)
        });
        HOME.with(|h| h.frame.replace(Some(f.unchecked_into())));
        let began = Instant::now();
        let screen = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(20));
            canvas.beat(Instant::now());
        });
        live(|| is_drawn.get());
        assert!(began.elapsed() < SILENCE);
        screen.join().unwrap();
    }

    #[test]
    fn a_beat_and_the_thread_that_draws_never_wait_for_each_other() {
        const BEATS: u64 = 200_000;
        let canvas = Canvas::new(None, [16, 16], Duration::from_secs(9));
        let (tell, told) = std::sync::mpsc::channel();
        let (theirs, over) = (canvas.clone(), tell.clone());
        std::thread::spawn(move || {
            draws_on(theirs.clone());
            // Always wants the next picture, as the engine does.
            fn again() {
                let f = JsValue::call(|_, _| {
                    again();
                    Ok(JsValue::UNDEFINED)
                });
                HOME.with(|h| h.frame.replace(Some(f.unchecked_into())));
            }
            again();
            live(|| theirs.last_beat().is_some_and(|b| b.0 >= BEATS));
            let _ = tell.send("draws");
        });
        std::thread::spawn(move || {
            for _ in 0..BEATS {
                canvas.beat(Instant::now());
            }
            let _ = over.send("beats");
        });
        for _ in 0..2 {
            let ended = told.recv_timeout(Duration::from_secs(20));
            assert!(ended.is_ok(), "they wait for each other");
        }
    }
}
