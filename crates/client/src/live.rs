//! Others who have the page open too, from the server on this computer. `web/live.js` is a worker that holds
//! the connection; both write into memory that they share, so nothing here ever waits, and a frame only reads
//! what has come and works out where everybody is.
//!
//! Only a page from this computer asks for it, and only from a server that says it can. Anywhere else, and
//! without such a server, nothing happens at all.

use gpu::js::{CLOCK_START, callback, obj};
use js_sys::{Atomics, Float64Array, Int32Array, SharedArrayBuffer, Uint8Array};
use net::{Company, Hello, Mine, News, VERSION, Welcome};
use wasm_bindgen::prelude::*;
use web_sys::{DedicatedWorkerGlobalScope, Event, Worker, WorkerOptions};

use crate::others::Other;
use crate::people::{Me, other, state};

/// Counters: messages that have come, own states that were written, and 1 to never connect again.
const CAME: u32 = 0;
const SAID: u32 = 1;
const STOP: u32 = 2;
const COUNTERS: u32 = 16;
/// Messages that are kept, each in a place of this many bytes. A second's worth is 20.
const PLACES: u32 = 32;
const PLACE: u32 = 4096;
const _: () = assert!(News::MOST_BYTES <= PLACE as usize);
/// More than this many behind, the page was asleep, and begins anew with the last.
const BEHIND: i32 = PLACES as i32 - 8;
/// Own states, so that the one that is being sent isn't written over.
const SAYS: u32 = 4;

struct Line {
    /// Kept, or the browser may end it.
    _worker: Worker,
    counters: Int32Array,
    /// When each message came, in milliseconds since 1970, and how long it is.
    times: Float64Array,
    lengths: Int32Array,
    mine: Uint8Array,
    news: Uint8Array,
}

#[derive(Default)]
pub struct Live {
    /// None inside: this page doesn't ask.
    line: Option<Option<Line>>,
    read: i32,
    company: Company,
    yaw: Option<f32>,
    page: Vec<u8>,
    others: Vec<Other>,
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
            SAYS * 32,
            PLACES * PLACE,
        ];
        let memory = SharedArrayBuffer::new(sizes.iter().sum());
        let mut at = 0;
        let [counters, times, lengths, mine, news] = sizes.map(|size| {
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
            mine: Uint8Array::new_with_byte_offset_and_length(&memory, mine, SAYS * 32),
            news: Uint8Array::new_with_byte_offset_and_length(&memory, news, PLACES * PLACE),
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
            ("place", PLACE.into()),
            ("mineBytes", (Mine::BYTES as u32).into()),
            ("tick", net::TICK_MS.into()),
            (
                "hello",
                Uint8Array::from(&Hello { version: VERSION }.write()[..]).into(),
            ),
        ]))?;
        Ok(line)
    }

    fn count(&self, which: u32) -> i32 {
        Atomics::load(&self.counters, which).unwrap_or(0)
    }
}

impl Live {
    /// Everybody else at the time of this frame, on this worker's clock. Call it once a frame, as soon as the
    /// player is let in.
    pub fn go(&mut self, now: f64, me: &Me) -> &[Other] {
        self.others.clear();
        let line = self.line.get_or_insert_with(|| {
            let host = scope().location().hostname();
            let is_here = host == "localhost" || host == "127.0.0.1";
            self.page = vec![0; if is_here { PLACE as usize } else { 0 }];
            is_here.then(|| Line::open().ok()).flatten()
        });
        let Some(line) = line else {
            return &self.others;
        };
        let state = state(me, &mut self.yaw).settled();

        let began = CLOCK_START.with(|v| *v);
        let mut came = line.count(CAME);
        while self.read != came {
            if came.wrapping_sub(self.read) > BEHIND {
                self.company.clear();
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
            if let Some(news) = News::read(said) {
                self.company.hear(&news, when, state.cell);
            } else if let Some(welcome) = Welcome::read(said) {
                self.company.clear();
                if !welcome.fits() {
                    let _ = Atomics::store(&line.counters, STOP, 1);
                }
            }
        }

        let mine = Mine {
            watches: me.watches,
            heard: self.company.heard(),
            time: now as u64 as u32,
            state,
        };
        let said = line.count(SAID).wrapping_add(1);
        let at = said as u32 % SAYS * 32;
        line.mine
            .subarray(at, at + Mine::BYTES as u32)
            .copy_from(&mine.write());
        let _ = Atomics::store(&line.counters, SAID, said);

        self.others
            .extend(self.company.people(now).iter().map(other));
        &self.others
    }
}
