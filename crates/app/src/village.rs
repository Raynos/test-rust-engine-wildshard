//! Who lives in the world when there is no server: what `web/life/village.js` is for the page. The engine starts it by
//! that name once the picture is whole. It plays the server for `crates/client/src/live.rs`, on a thread of its own and
//! without any network.
//!
//! Whatever goes wrong here ends this thread, and the world is as empty as it would be without it. If they can't come
//! at all, it says why.

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

use bots::life::{Eyes, Life, Zone};
use client::camera::WorldPos;
use client::pieces::unpacked;
use glam::Vec3;
use stand::{
    Closure, DedicatedWorkerGlobalScope, Float32Array, Function, Int32Array, JsCast, JsValue,
    Reflect, Uint8Array, global, unix_ms,
};
use touch::Ask;

use crate::people::{CALLED, Line, SAID};

const WANTED: u32 = 4;
const THERE: u32 = 5;
/// Milliseconds without a new picture after which they stand still, as the player does: else their server would take
/// the player for gone, for good.
const UNSEEN: f64 = 2000.0;
/// Milliseconds after which something is asked for again: the engine may have lost its card, and the question.
const AGAIN: f64 = 10_000.0;

/// Before the engine starts.
pub fn use_it() {
    stand::use_script("./village.js", |first| {
        Box::pin(async move { begin(&first) })
    });
}

fn get(of: &JsValue, name: &str) -> JsValue {
    Reflect::get(of, &name.into()).unwrap_or_default()
}
fn number(of: &JsValue, name: &str) -> f64 {
    get(of, name).as_f64().unwrap_or(0.0)
}
fn bytes(of: &JsValue, name: &str) -> Vec<u8> {
    get(of, name).unchecked_into::<Uint8Array>().to_vec()
}
/// Records that may begin anywhere in memory.
fn records<T: bytemuck::AnyBitPattern>(bytes: &[u8]) -> Vec<T> {
    let all = bytes.chunks_exact(size_of::<T>());
    all.map(bytemuck::pod_read_unaligned).collect()
}
fn callback(f: impl FnMut(JsValue) + 'static) -> Function {
    let f: Closure<dyn FnMut(JsValue)> = Closure::new(f);
    f.into_js_value().unchecked_into()
}

fn begin(first: &JsValue) {
    let scope: DedicatedWorkerGlobalScope = global().unchecked_into();
    // What the engine has said and nobody has read yet.
    let news = Rc::<RefCell<Vec<JsValue>>>::default();
    let to = news.clone();
    let hears = callback(move |e| to.borrow_mut().push(get(&e, "data")));
    scope.set_onmessage(Some(&hears));

    let mut village = match Village::new(first, news, scope.clone()) {
        Ok(v) => v,
        Err(why) => {
            // The engine tells it to whoever writes a report.
            let _ = scope.post_message(&why.as_str().into());
            return Line::of(first).set(THERE, -1);
        }
    };
    let every = number(first, "every");
    let timer = Rc::new(RefCell::new(None));
    let (own, its) = (timer.clone(), scope.clone());
    let ticks = callback(move |_| {
        if village.tick(every) {
            return;
        }
        village.line.set(THERE, -1);
        if let Some(id) = own.borrow_mut().take() {
            its.clear_timeout_with_handle(id);
        }
    });
    let id = scope.set_interval_with_callback_and_timeout_and_arguments_0(&ticks, every as i32);
    *timer.borrow_mut() = id.ok();
}

struct Village {
    life: Life,
    line: Line,
    news: Rc<RefCell<Vec<JsValue>>>,
    scope: DedicatedWorkerGlobalScope,
    eyes: Float32Array,
    /// Milliseconds since 1970 at the time 0.
    began: f64,
    names: Vec<String>,
    /// The world's winds, water and carries, and the ways in all zones.
    texts: [String; 3],
    ways: Vec<u8>,
    zones: Vec<JsValue>,
    /// The engine's number of each zone, by the number here.
    kinds: HashMap<u32, u32>,
    /// What the engine was asked for: its number of the zone, which shape, and when.
    open: HashMap<[u32; 2], f64>,
    said: Vec<u8>,
    /// How often the player had a new name, and the last own word that was heard.
    called: i32,
    spoke: i32,
    asks_at: f64,
    asked: u32,
    last: f64,
    /// The newest own word, and since when it is that.
    drawn: (i32, f64),
}

impl Village {
    fn new(
        first: &JsValue,
        news: Rc<RefCell<Vec<JsValue>>>,
        scope: DedicatedWorkerGlobalScope,
    ) -> Result<Village, String> {
        let line = Line::of(first);
        let world = get(first, "world").as_string().unwrap_or_default();
        // As they go online, most of them are packed.
        let read = |end: &str| {
            let name = format!("{world}.{end}");
            let path = stand::path_of(&name).ok_or("no such file")?;
            let bytes = std::fs::read(path).map_err(|e| format!("{name}: {e}"))?;
            unpacked(bytes).map_err(|e| format!("{name}: {e}"))
        };
        let text = |end| String::from_utf8(read(end).unwrap_or_default()).unwrap_or_default();
        let (names, cells) = server::yards::plan(&read("wsworld")?).map_err(|e| e.to_string())?;
        let of = |n: &String| n.trim_end_matches(".wshard").to_string();
        let names: Vec<String> = names.iter().map(of).collect();
        let (began, seed) = (number(first, "began"), number(first, "seed") as u32);
        let mut life = Life::new(&names, cells, began, seed);
        life.meet(&text("traits"));
        life.hear(&line.hello).map_err(|_| "it ended at once")?;
        Ok(Village {
            life,
            news,
            scope,
            eyes: get(first, "eyes").unchecked_into(),
            began,
            names,
            texts: ["winds", "water", "carries"].map(&text),
            ways: read("ways")?,
            zones: Vec::new(),
            kinds: HashMap::new(),
            open: HashMap::new(),
            said: vec![0; bots::line::ROOM.min(line.place as usize)],
            called: 0,
            spoke: 0,
            asks_at: 0.0,
            asked: 0,
            last: f64::NEG_INFINITY,
            drawn: (0, f64::NEG_INFINITY),
            line,
        })
    }
    fn now(&self) -> f64 {
        unix_ms() - self.began
    }

    /// False: it is over.
    fn tick(&mut self, every: f64) -> bool {
        if self.line.is_over() {
            return false;
        }
        let at = self.now();
        // An app that nobody sees draws nothing and says nothing. Then they stand still too. The clock goes on, as a
        // server's would.
        let n = self.line.count(SAID);
        if n != self.drawn.0 {
            self.drawn = (n, at);
        }
        if at - self.last < every * 0.5 || at - self.drawn.1 > UNSEEN {
            return true;
        }
        self.last = at;
        self.hear();
        self.ask_again(at);
        let wanted = self.line.count(WANTED).max(0);
        self.life.should_be(wanted as usize);
        if self.speak(at, n).is_none() {
            return false;
        }
        // Not `at`: a zone that was opened in this tick took its time, and the clock would jump back by that.
        self.life.go(self.now(), self.sight());
        loop {
            match self.life.tell(&mut self.said) {
                Ok(Some(len)) => self.line.put(&self.said[..len]),
                Ok(None) => break,
                Err(_) => return false,
            }
        }
        self.want(at);
        self.line.set(THERE, self.life.people() as i32);
        true
    }

    /// Solid shapes that have come, and one zone.
    fn hear(&mut self) {
        for v in self.news.take() {
            if get(&v, "zone").as_string().is_some() {
                self.zones.push(v);
                continue;
            }
            let [kind, what] = ["kind", "what"].map(|n| number(&v, n) as u32);
            if self.open.remove(&[kind, what]).is_none() {
                continue;
            }
            let has = !get(&v, "words").is_undefined();
            let words = has.then(|| records::<u32>(&bytes(&v, "words")));
            for (&zone, _) in self.kinds.iter().filter(|k| *k.1 == kind) {
                self.life.bring(ask(zone, what), words.as_deref());
            }
        }
        if !self.zones.is_empty() {
            let zone = self.zones.remove(0);
            self.settle(&zone);
        }
    }
    /// A zone is loaded. None: nobody goes there.
    fn settle(&mut self, z: &JsValue) -> Option<()> {
        let name = get(z, "zone").as_string()?;
        let here = self.names.iter().position(|n| *n == name)?;
        let ways = bots::ways::one(&self.ways, &name)?;
        let (movers, keys) = (records(&bytes(z, "movers")), records(&bytes(z, "keys")));
        let is_open = self.life.open(&Zone {
            number: here,
            root: bytes(z, "root").try_into().ok()?,
            texts: self.texts.each_ref().map(String::as_str),
            movers: &movers,
            keys: &keys,
            ways,
        });
        if is_open {
            self.kinds.insert(here as u32, number(z, "kind") as u32);
        }
        Some(())
    }

    /// One's own name if it is new, what time it is, and where one is. None: the other side has ended.
    fn speak(&mut self, at: f64, n: i32) -> Option<()> {
        let names = self.line.count(CALLED);
        if names != self.called {
            self.called = names;
            self.life.hear(&self.line.own_name()).ok()?;
        }
        if at >= self.asks_at {
            // What time is it? Often at first.
            self.asks_at = at + if self.asked < 10 { 100.0 } else { 1000.0 };
            self.asked += 1;
            self.life.hear(&self.line.what_time()).ok()?;
        }
        if n != self.spoke {
            self.spoke = n;
            self.life.hear(&self.line.own(n)).ok()?;
        }
        Some(())
    }
    /// Where the camera is, and where it looks.
    fn sight(&self) -> Option<Eyes> {
        let eyes = self.eyes.to_vec();
        let &[x, z, a, b, c, d, e, f] = &eyes[..] else {
            return None;
        };
        Some(Eyes {
            at: WorldPos::new([x as i32, z as i32], Vec3::new(a, b, c)),
            ahead: Vec3::new(d, e, f),
        })
    }

    /// Asks the engine for the solid shapes that they need.
    fn want(&mut self, at: f64) {
        while let Some(a) = self.life.wants() {
            let (zone, what) = match a {
                Ask::Tables { zone } => (zone, 0),
                Ask::Page { zone, page } => (zone, page + 1),
            };
            match self.kinds.get(&zone) {
                None => self.life.bring(a, None),
                Some(&kind) => {
                    self.open.insert([kind, what], at);
                    self.post([kind, what]);
                }
            }
        }
    }
    /// "It can't be had" would hold for good, so what was lost is asked once more.
    fn ask_again(&mut self, at: f64) {
        let mut late = Vec::new();
        for (what, since) in &mut self.open {
            if at - *since > AGAIN {
                *since = at;
                late.push(*what);
            }
        }
        late.into_iter().for_each(|what| self.post(what));
    }
    fn post(&self, what: [u32; 2]) {
        let said = Int32Array::from(&what.map(|n| n as i32)[..]);
        let _ = self.scope.post_message(&said.into());
    }
}

/// A solid shape as two numbers: the zone, and 0 for its tables or the number of a page and 1.
fn ask(zone: u32, what: u32) -> Ask {
    match what.checked_sub(1) {
        None => Ask::Tables { zone },
        Some(page) => Ask::Page { zone, page },
    }
}
