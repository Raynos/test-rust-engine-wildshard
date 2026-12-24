//! Others who have the page open too, from the server on this computer. `web/live.js` is a worker that holds
//! the connection; both write into memory that they share, so nothing here ever waits, and a frame only reads
//! what has come and works out where everybody is.
//!
//! Only a page from this computer asks for it, and only from a server that says it can, or a page that was built
//! for a server (`people::SERVER`). Anywhere else, and without such a server, nothing happens at all.

use gpu::js::{CLOCK_START, callback, obj};
use js_sys::{Atomics, Float64Array, Int32Array, SharedArrayBuffer, Uint8Array};
use net::{Ask, Called, Hello, Mine, Name, News, Things};
use wasm_bindgen::prelude::*;
use web_sys::{DedicatedWorkerGlobalScope, Event, Worker, WorkerOptions};

use crate::others::Other;
use crate::people::{Decks, Me, People, SERVER, Said, may_ask};

/// Counters: messages that have come, own states that were written, and 1 to never connect again.
const CAME: u32 = 0;
const SAID: u32 = 1;
const STOP: u32 = 2;
/// How often one had a new name.
const CALLED: u32 = 3;
/// Why the server doesn't let this page in: 1 for another release, 2 if it is full.
const WHY: u32 = 7;
const COUNTERS: u32 = 16;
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

#[derive(Default)]
pub struct Live {
    /// None inside: this page doesn't ask.
    line: Option<Option<Line>>,
    read: i32,
    people: People,
    page: Vec<u8>,
    name: Option<Name>,
}

fn scope() -> DedicatedWorkerGlobalScope {
    js_sys::global().unchecked_into()
}

impl Line {
    fn open() -> Result<Line, JsValue> {
        let sizes = [
            COUNTERS * 4,
            PLACES * 8,
            PLACES * 4,
            SAYS * SAY,
            PLACES * PLACE,
            NAME,
        ];
        let memory = SharedArrayBuffer::new(sizes.iter().sum());
        let mut at = 0;
        let [counters, times, lengths, mine, news, name] = sizes.map(|size| {
            at += size;
            at - size
        });
        let ints = |at, n| Int32Array::new_with_byte_offset_and_length(&memory, at, n);
        let line = Line {
            _worker: {
                let options = WorkerOptions::new();
                options.set_name("live");
                Worker::new_with_options("./live.js", &options)?
            },
            counters: ints(counters, COUNTERS),
            times: Float64Array::new_with_byte_offset_and_length(&memory, times, PLACES),
            lengths: ints(lengths, PLACES),
            mine: Uint8Array::new_with_byte_offset_and_length(&memory, mine, SAYS * SAY),
            news: Uint8Array::new_with_byte_offset_and_length(&memory, news, PLACES * PLACE),
            name: Uint8Array::new_with_byte_offset_and_length(&memory, name, NAME),
        };
        // An error there is no reason to stop the engine: unheard, it would reach the page.
        let heard = callback(|e| e.unchecked_into::<Event>().prevent_default());
        line._worker.set_onerror(Some(&heard));
        line._worker.post_message(&obj(&[
            ("counters", (&line.counters).into()),
            ("times", (&line.times).into()),
            ("lengths", (&line.lengths).into()),
            ("mine", (&line.mine).into()),
            ("news", (&line.news).into()),
            ("name", (&line.name).into()),
            ("place", PLACE.into()),
            ("says", SAYS.into()),
            ("ask", Ask::KIND.into()),
            ("server", SERVER.into()),
            ("tick", net::TICK_MS.into()),
            (
                "hello",
                Uint8Array::from(&Hello::OURS.write()[..]).into(),
            ),
        ]))?;
        Ok(line)
    }

    fn count(&self, which: u32) -> i32 {
        Atomics::load(&self.counters, which).unwrap_or(0)
    }
}

impl Live {
    /// One's own name from now on. The rules are `Name::of`'s, and the server looks once more.
    pub fn call(&mut self, name: Name) {
        self.name = Some(name);
    }

    /// Everybody else at the time of this frame, on this worker's clock. Call it once a frame, as soon as the
    /// player is let in.
    pub fn go(&mut self, now: f64, me: &Me, decks: Decks) -> &[Other] {
        let line = self.line.get_or_insert_with(|| {
            let is_here = may_ask(&scope().location().hostname());
            self.page = vec![0; if is_here { PLACE as usize } else { 0 }];
            is_here.then(|| Line::open().ok()).flatten()
        });
        let Some(line) = line else {
            return &[];
        };

        let began = CLOCK_START.with(|v| *v);
        self.people.began = began;
        let mut came = line.count(CAME);
        while self.read != came {
            if came.wrapping_sub(self.read) > BEHIND {
                self.people.begin();
                self.read = came.wrapping_sub(1);
            }
            let place = self.read as u32 % PLACES;
            let len = (line.lengths.get_index(place) as usize).min(self.page.len());
            let from = place * PLACE;
            let bytes = line.news.subarray(from, from + len as u32);
            bytes.copy_to(&mut self.page[..len]);
            let when = line.times.get_index(place) - began;
            came = line.count(CAME);
            if came.wrapping_sub(self.read) >= PLACES as i32 {
                continue; // written over meanwhile
            }
            self.read = self.read.wrapping_add(1);
            let said = &self.page[..len];
            if self.people.hear(said, when, me.at.cell) == Said::OtherVersion {
                let _ = Atomics::store(&line.counters, STOP, 1);
            }
        }

        if let Some(name) = self.name.take() {
            let mut b = [0; Called::MOST_BYTES];
            let len = Called { name }.write(&mut b);
            line.name.set_index(0, len as u8);
            line.name.subarray(1, 1 + len as u32).copy_from(&b[..len]);
            let _ = Atomics::add(&line.counters, CALLED, 1);
        }

        let said = line.count(SAID).wrapping_add(1);
        let at = said as u32 % SAYS * SAY;
        let mut own = [0; Mine::MOST_BYTES];
        let len = self.people.say(me, now, &mut own);
        line.mine.set_index(at, len as u8);
        line.mine
            .subarray(at + 1, at + 1 + len as u32)
            .copy_from(&own[..len]);
        let _ = Atomics::store(&line.counters, SAID, said);

        self.people.others(now, decks)
    }

    /// The server has said that this page can't come in: 1 for another release, 2 if it is full, or 0.
    pub fn refused(&self) -> i32 {
        let line = self.line.iter().flatten().next();
        line.map_or(0, |l| l.count(WHY))
    }

    /// See `People::yards`.
    pub fn yards(&self, now: f64) -> Option<(f64, &[net::Yard])> {
        self.people.yards(now)
    }

    /// The server's clock at that time, in seconds, once it is known. Whatever has a path goes by it.
    pub fn time(&self, now: f64) -> Option<f64> {
        self.people.time(now)
    }
}
