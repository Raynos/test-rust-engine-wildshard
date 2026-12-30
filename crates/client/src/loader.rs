//! The workers that load zones. They fetch and unpack; the drawing worker only ever gets
//! pages and tiles that can go straight to the graphics card. Each worker has some of the zones
//! for itself, so that they needn't share memory.
//!
//! Of a zone's file only the front comes at the start, without the far groups that lie in its middle. They and the
//! rest come in pieces: `fetcher` in the first of these workers gets them for all and writes them
//! to disk, `order` says in which order, and `kept` has them. A question that needs a piece that
//! isn't there yet waits here for it, while others are answered.
//!
//! Where a zone has no `.tables` file that fits, this worker works them out from its pages, which it
//! then loads first, one after another. Without a world file nobody knows which version of a zone is
//! meant: then its whole file is fetched at once (`store.rs`).

use std::cell::{Cell, RefCell};
use std::collections::{HashMap, VecDeque};
use std::rc::{Rc, Weak};

use gpu::js::{get, message, now_ms, obj};
use js_sys::{Array, Float64Array, Function, Promise, Uint8Array, Uint32Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, future_to_promise, spawn_local};
use web_sys::{
    DedicatedWorkerGlobalScope, MessageChannel, MessageEvent, MessagePort,
    ReadableStreamDefaultReader, Response,
};

use format::Shard;
use format::zone::Blocks;

use crate::breath::on_breath;
use crate::brief;
use crate::closing::{Closing, Next, ROOM};
use crate::desk::Key;
use crate::fetcher::{Fetcher, eye_in, pieces_out, refusal, says, tells};
use crate::front::{self, Start, Way};
use crate::hands::{Hands, Split};
use crate::jobs::{Jobs, Ready};
use crate::kept::{FRONT, Keeper, Kept, Reader, TABLES, sealed, sealed_from, unsealed};
use crate::layout::{self, KindFile, Layout};
use crate::links::{Links, Making};
use crate::moved;
use crate::order::Cutter;
use crate::packed::{Message, to_message};
use crate::patches;
use crate::pause::Pause;
use crate::pieces::{Ask, PACKS, PACKS_IN_MEMORY, Pieces, pages_of, unpacked, unpacked_words};
use crate::plan::Wrong;
use crate::ready;
use crate::shelf;
use crate::spots::{Spots, clumps_in};
use crate::stash::Stash;
use crate::steps::{self, Steps, Watch, let_go, part_in, sleep, within};
use crate::store::{self, Hash};
use crate::tally::Tally;
use crate::world::opened_out;
use crate::zone::{Body, Facts, Zone};

/// In place of a number of tiles: asks for solid shapes.
pub const SOLID: u32 = u32::MAX;
/// In place of a number of tiles: asks for the map of a field, cut into the card's blocks. Which of them
/// may stand at place 7.
pub const MAP: u32 = u32::MAX - 1;
/// Beside the bits that name near pages, or alone for a group: they come packed, `format::tight`. A group has 16 pages at most.
pub const TIGHT: u32 = 1 << 31;

/// What the last part of an answer says.
fn is_map(ask: &Array) -> JsValue {
    (ask.get(4).as_f64() == Some(MAP as f64)).into()
}

/// Between two words to the loading screen about the same file, in milliseconds.
const TELL_MS: f64 = 50.0;
/// Before each new try of a download that broke off.
const PAUSES: [i32; 3] = [1_000, 2_000, 4_000];
/// After those the player is told that it goes on when the line is back. It asks again so often
/// whatever the page does: another worker's bytes may have made the page think that all is well.
const LATER_MS: i32 = 10_000;
/// A download that brings nothing for this long has broken off, whatever the browser says.
const QUIET_MS: i32 = 15_000;
/// The first tries give up much sooner: a phone may lose a request without a word, and the next one
/// goes on where it stopped. How long the answer may take to begin, and then a piece of it. These
/// tries don't count, so a slow line gets as long as before until the player is told.
const EARLY_MS: [[i32; 2]; 3] = [[5_000, 5_000], [10_000, 10_000], [20_000, QUIET_MS]];
/// The first worker has this long to say what is on disk. After that a zone's front is loaded.
const PLACES_MS: i32 = 20_000;
/// How a server's refusal ends, before its number.
const STATUS: &str = "status ";
/// So often a worker tells the fetcher which pieces were used. After so many times it asks again for
/// what it still waits for, in case a word was lost.
const TEND_MS: i32 = 250;
const REMIND: u32 = 40;
/// The drawing worker asks whether this one still lives, and that is the answer.
pub const ALIVE: &str = "alive";

/// After so many points this worker does without a file that only helps. A line that breaks gives
/// one, because without it nothing else comes either. A server that says no or nothing gives two.
const HELP_TRIES: usize = 4;
/// How often a zone that has to wait for room looks for it.
const FULL_MS: i32 = 50;
/// So often may a file come from its start in one download.
const STARTS: usize = 3;

/// After so long a pause that the server asked for, a worker that hears nothing asks again by itself.
const ALONE_MS: i32 = 180_000;

/// The fetcher hears of the bytes that a worker loads itself each time it's so many.
const TELL_BYTES: f64 = 1e6;

thread_local! {
    /// To the fetcher.
    static LINE: RefCell<Option<MessagePort>> = const { RefCell::new(None) };
    /// While the visit has downloaded too much: all that wait until it may go on.
    static STOPPED: Gate = const { RefCell::new(None) };
    /// The same while the server has asked for a pause. What is under way comes to its end.
    static PAUSED: Gate = const { RefCell::new(None) };
    /// How often it has asked this worker.
    static PAUSES_ASKED: Cell<u32> = const { Cell::new(0) };
}

/// While it is shut: all that wait before it.
type Gate = RefCell<Option<Vec<Function>>>;

fn is_stopped() -> bool {
    STOPPED.with_borrow(Option::is_some)
}

/// Shuts a gate or opens it. All that waited look again: see `may_load`.
fn shut(gate: &Gate, shut: bool) {
    let waiting = gate.replace(shut.then(Vec::new));
    for go in waiting.into_iter().flatten() {
        let _ = go.call0(&JsValue::NULL);
    }
}

/// Waits as long as nothing may be loaded.
async fn may_load() {
    let wait = |gate: &Gate| {
        let mut gate = gate.borrow_mut();
        let all = gate.as_mut()?;
        Some(Promise::new(&mut |go, _| all.push(go)))
    };
    while let Some(go) = STOPPED.with(wait).or_else(|| PAUSED.with(wait)) {
        let _ = JsFuture::from(go).await;
    }
}

/// The server has asked for a pause. The fetcher tells all workers when it's over. Should it never do that, this one
/// goes on by itself.
fn refused(kind: usize, url: &str, asked: f64) {
    PAUSED.with(|p| shut(p, true));
    let say = Array::of4(
        &says::REFUSED.into(),
        &(kind as u32).into(),
        &asked.into(),
        &url.into(),
    );
    LINE.with_borrow(|line| {
        if let Some(line) = line {
            let _ = line.post_message(&say);
        }
    });
    let times = PAUSES_ASKED.get() + 1;
    PAUSES_ASKED.set(times);
    spawn_local(async move {
        let _ = JsFuture::from(sleep(ALONE_MS + (asked.min(600.0) * 1000.0) as i32)).await;
        if PAUSES_ASKED.get() == times {
            PAUSED.with(|p| shut(p, false));
        }
    });
}

/// What one request of this worker costs. The fetcher hears of it while it comes, so that a file
/// that never opens counts too.
struct Cost {
    zone: Option<usize>,
    tables: bool,
    requests: f64,
    bytes: f64,
}

impl Cost {
    fn new(steps: &Steps, url: &str) -> Cost {
        Cost {
            zone: steps.zone(),
            tables: url.ends_with(".tables"),
            requests: 1.0,
            bytes: 0.0,
        }
    }

    fn add(&mut self, bytes: u32) {
        self.bytes += bytes as f64;
        if self.bytes >= TELL_BYTES {
            self.tell();
        }
    }

    fn tell(&mut self) {
        let sums = [self.requests, self.bytes];
        (self.requests, self.bytes) = (0.0, 0.0);
        // Without a zone it's the world file.
        let zone = self.zone.map_or(u32::MAX, |z| z as u32);
        let say = Array::of3(
            &says::LOADED.into(),
            &zone.into(),
            &(self.tables as u32).into(),
        );
        for n in sums {
            say.push(&n.into());
        }
        LINE.with_borrow(|line| {
            if let Some(line) = line {
                let _ = line.post_message(&say);
            }
        });
    }
}

impl Drop for Cost {
    fn drop(&mut self) {
        self.tell();
    }
}

enum Broken {
    /// Trying again may help.
    Now(String),
    /// The same, but nobody has said anything is wrong: it only took too long.
    Quiet(String),
    ForGood(String),
    /// Nobody may load anything for now.
    Stopped,
    /// The server wants a pause, of so many seconds or 0 if it doesn't say.
    Refused(f64),
}

/// Where a download goes.
pub trait Sink {
    /// Bytes so far.
    fn size(&self) -> u64;
    /// What came so far belongs to an older version. `size` is how long the new one will be.
    fn start_over(&mut self, size: Option<u64>) -> Result<(), String>;
    /// Nobody uses `bytes` after this, so whoever has copied them lets them go: see `let_go`.
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String>;
    /// Only the start of the file is wanted.
    fn only_start(&self) -> bool {
        false
    }
    /// It goes to disk with the zone's pieces, so the browser's cache needn't have it as well.
    fn is_kept_elsewhere(&self) -> bool {
        self.only_start()
    }
    /// It comes beside another file, and only that one counts on the loading screen.
    fn is_aside(&self) -> bool {
        false
    }
    fn is_enough(&self) -> bool {
        false
    }
    /// The next request ends before this byte. It may take more than one, and `size` may jump over what isn't
    /// wanted: then what still comes of that request is left out.
    fn until(&self) -> Option<u64> {
        None
    }
    /// Bytes that came, for the loading screen.
    fn came(&self) -> u64 {
        self.size()
    }
    /// It helps, but this worker can do without: nobody waits long for it, or hears that it broke.
    fn is_help(&self) -> bool {
        false
    }
}

/// For small files.
impl Sink for Vec<u8> {
    fn size(&self) -> u64 {
        self.len() as u64
    }
    fn start_over(&mut self, size: Option<u64>) -> Result<(), String> {
        Vec::clear(self);
        self.reserve(size.unwrap_or(0) as usize);
        Ok(())
    }
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String> {
        let at = self.len();
        self.resize(at + bytes.length() as usize, 0);
        bytes.copy_to(&mut self[at..]);
        let_go(bytes);
        Ok(())
    }
}

/// A small file, in the parts it came in until all is there. A list that grows stands in memory twice,
/// and a worker's memory never shrinks.
#[derive(Default)]
struct InParts {
    all: Vec<Uint8Array>,
    size: usize,
}

impl Sink for InParts {
    fn size(&self) -> u64 {
        self.size as u64
    }
    fn start_over(&mut self, _: Option<u64>) -> Result<(), String> {
        self.all.drain(..).for_each(|part| let_go(&part));
        self.size = 0;
        Ok(())
    }
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String> {
        self.size += bytes.length() as usize;
        self.all.push(bytes.clone());
        Ok(())
    }
}

impl InParts {
    /// The file in one piece, still in the browser's memory.
    fn joined(self) -> Uint8Array {
        let whole = Uint8Array::new_with_length(self.size as u32);
        let mut at = 0;
        for part in self.all {
            whole.set(&part, at);
            at += part.length();
            let_go(&part);
        }
        whole
    }

    /// The file from its start, with zeros up to a whole word at the end.
    fn whole(self) -> Vec<u32> {
        let mut words = vec![0u32; self.size.div_ceil(4)];
        let mut rest = bytemuck::cast_slice_mut::<u32, u8>(&mut words);
        for part in self.all {
            let to = rest.split_off_mut(..part.length() as usize);
            part.copy_to(to.expect_throw("the sizes add up"));
            let_go(&part);
        }
        words
    }
}

/// The first request for a front. The list of its parts is in there, and says what else to ask for.
const FIRST_PART: u64 = 32 << 10;

/// Where the first answer ends for a zone file: what is left out begins within it, and that far it comes along.
fn first_stop(hole: &std::ops::Range<usize>) -> usize {
    hole.start.max(hole.end.min(FIRST_PART as usize))
}

/// The front of a zone's file. In a shard its coarse look comes behind it. In a zone file that lies in the middle
/// of the front, and is left out: those packs come as pieces like all others, when it is their turn.
struct Front<'a> {
    steps: &'a Steps,
    /// See `Pieces::cut`.
    packs: u32,
    /// Of a zone file without what is left out.
    bytes: Vec<u8>,
    /// For a zone file: what is left out, and whether that lies behind us.
    way: Option<Way>,
    passed: bool,
    /// The start of what is left out, as far as the first request brought it along.
    ahead: Vec<u8>,
    /// Its fields of plants wait.
    bare: bool,
    /// The front once it is here, and how many bytes are wanted in all.
    start: Option<(Start, Pieces)>,
    front: usize,
    wanted: u64,
}

impl Front<'_> {
    fn look(&mut self) -> Result<(), String> {
        if self.start.is_some() {
            return Ok(());
        }
        if self.way.is_none() {
            self.way = front::way(&self.bytes).map_err(|e| e.to_string())?;
            if let Some(way) = self.way.as_mut().filter(|_| self.bare) {
                way.end = way.plants.unwrap_or(way.end);
            }
        }
        if let Some(Way { hole, end, .. }) = &self.way {
            if !self.passed && self.bytes.len() >= first_stop(hole) {
                // Where the answer goes on, what lies behind them may be here too.
                let along = self.bytes.drain(hole.start..hole.end.min(self.bytes.len()));
                self.ahead = along.collect();
                self.passed = true;
            }
            let all = hole.start + end - hole.end;
            if !self.passed || self.bytes.len() < all {
                // A list that doubles as it grows would take up to twice as much.
                self.bytes.reserve_exact(all - self.bytes.len().min(all));
                return Ok(());
            }
            self.bytes.truncate(all);
            let start = Start::of_cut(&self.bytes)?;
            let pieces = Pieces::cut(&start, self.packs)?;
            (self.front, self.wanted) = (all, *end as u64);
            self.steps.tell("size", (start.size as f64).into());
            self.start = Some((start, pieces));
            return Ok(());
        }
        let front = front::front_len(&self.bytes).map_err(|e| e.to_string())?;
        let Some((front, bytes)) = front.and_then(|n| Some((n, self.bytes.get(..n)?))) else {
            return Ok(());
        };
        let start = Start::of(bytes)?;
        let pieces = Pieces::cut(&start, self.packs)?;
        (self.front, self.wanted) = (front, pieces.first_end(front as u64));
        self.steps.tell("size", (start.size as f64).into());
        self.start = Some((start, pieces));
        Ok(())
    }
}

impl Sink for Front<'_> {
    fn size(&self) -> u64 {
        let hole = self.way.as_ref().filter(|_| self.passed);
        let left_out = hole.map_or(0, |w| w.hole.len());
        (self.bytes.len() + left_out) as u64
    }
    fn start_over(&mut self, _: Option<u64>) -> Result<(), String> {
        (self.bytes, self.start) = (Vec::new(), None);
        (self.way, self.passed, self.ahead) = (None, false, Vec::new());
        Ok(())
    }
    fn until(&self) -> Option<u64> {
        // Always up to somewhere, or an answer would bring far groups that nobody has asked for.
        let here = self.bytes.len() as u64;
        Some(match &self.way {
            _ if self.start.is_some() => self.wanted,
            Some(way) if self.passed => way.end as u64,
            Some(way) => first_stop(&way.hole) as u64,
            None if here < FIRST_PART => FIRST_PART,
            None => match front::front_len(&self.bytes) {
                Ok(Some(front)) => front as u64,
                _ => here + FIRST_PART,
            },
        })
    }
    fn came(&self) -> u64 {
        self.bytes.len() as u64
    }
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String> {
        self.bytes.add(bytes)?;
        self.look()
    }
    fn only_start(&self) -> bool {
        true
    }
    fn is_enough(&self) -> bool {
        self.start.is_some() && self.size() >= self.wanted
    }
}

/// The pages of a zone, whose tables are worked out as they come.
struct Pages<'a> {
    loader: &'a Loader,
    kind: usize,
    shard: &'a Shard<'a>,
    making: Making,
    cutter: Cutter,
}

impl Sink for Pages<'_> {
    fn size(&self) -> u64 {
        self.cutter.at()
    }
    fn start_over(&mut self, _: Option<u64>) -> Result<(), String> {
        self.cutter.start_over();
        Ok(())
    }
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String> {
        let held = bytes.to_vec();
        let_go(bytes);
        let mut done = Ok(());
        self.cutter.add(&held, |i, piece| {
            if done.is_ok() {
                done = self.making.add(self.shard, i, piece);
            }
            if done.is_ok() {
                self.loader.keep(self.kind, i as u32, piece);
            }
        });
        done
    }
    fn only_start(&self) -> bool {
        true
    }
    fn is_enough(&self) -> bool {
        self.cutter.is_done()
    }
}

/// Works out the tables of a zone from its pages. Those that aren't here are loaded, and go to disk.
async fn make_tables(
    loader: &Loader,
    steps: &Steps,
    kind: usize,
    url: &str,
    start: &Start,
    kept: &Rc<Kept>,
) -> Result<Vec<u8>, String> {
    let shard = start.shard()?;
    let mut making = Making::new(&shard);
    let count = kept.pieces.of_pages();
    let mut from = 0;
    while from < count && kept.has(from) {
        let p = &kept.pieces.list[from];
        let mut bytes = vec![0; p.len as usize];
        let read = kept.read(p.at, &mut bytes);
        if read
            .and_then(|()| making.add(&shard, from, &bytes))
            .is_err()
        {
            break; // damaged on the disk: it comes anew with the others
        }
        from += 1;
    }
    let mut pages = Pages {
        loader,
        kind,
        shard: &shard,
        making,
        cutter: Cutter::of(from..count, &kept.pieces.list),
    };
    if from < count {
        fetch(&loader.scope, url, steps, &mut pages).await?;
    }
    if !pages.is_enough() {
        return Err("its pages end too early".into());
    }
    let links = pages.making.end(&shard)?;
    Ok(links.to_bytes(&start.hash))
}

/// Loads a file, and goes on where it stopped if the connection breaks.
async fn fetch(
    scope: &DedicatedWorkerGlobalScope,
    url: &str,
    steps: &Steps,
    file: &mut dyn Sink,
) -> Result<(), String> {
    let (mut whole, mut tries, mut early) = (None, 0, 0);
    let (mut again, mut starts, mut pause) = (false, 1, Pause::default());
    loop {
        let before = file.size();
        let limits = EARLY_MS
            .get(early)
            .copied()
            .unwrap_or([2 * QUIET_MS, QUIET_MS]);
        may_load().await;
        let (old, state) = (starts, (&mut whole, &mut starts));
        let done = fetch_on(scope, url, steps, file, state, limits, again).await;
        again = true;
        if file.size() > before && starts == old {
            (tries, early) = (0, 0);
        }
        let why = match done {
            Err(Broken::Quiet(e)) if file.is_help() && tries >= HELP_TRIES / 2 => {
                return Err(format!("{url}: {e}"));
            }
            Err(Broken::Quiet(_)) if file.is_help() => {
                tries += HELP_TRIES / 2;
                continue;
            }
            Err(Broken::Now(e)) if file.is_help() => {
                tries += points(&e);
                if tries >= HELP_TRIES {
                    return Err(format!("{url}: {e}"));
                }
                steps.pause(PAUSES[tries - 1]).await;
                continue;
            }
            // One part of it is here, and the next one is asked for.
            Ok(()) if !file.is_enough() && file.until().is_some() => {
                if file.size() > before || starts != old {
                    continue;
                }
                format!("{url}: an answer without anything in it")
            }
            Ok(()) => return Ok(()),
            Err(Broken::ForGood(e)) => return Err(e),
            Err(Broken::Stopped) => continue,
            // Nothing is wrong with the file, so this was no try.
            Err(Broken::Refused(asked)) if let Some(kind) = steps.zone() => {
                refused(kind, url, asked);
                continue;
            }
            // The world file: before that is here nobody could tell the others.
            Err(Broken::Refused(asked)) => {
                let wait = pause.again(asked, js_sys::Math::random());
                steps.tell("slower", obj(&[("wait", wait.into())]).into());
                let _ = JsFuture::from(sleep((wait * 1000.0) as i32)).await;
                steps.tell("faster", JsValue::NULL);
                continue;
            }
            Err(Broken::Quiet(e)) if early < EARLY_MS.len() => {
                early += 1;
                steps.at(&format!("asking again for {url}: {e}"));
                continue;
            }
            Err(Broken::Now(e) | Broken::Quiet(e)) => format!("{url}: {e}"),
        };
        let pause = PAUSES.get(tries).copied().unwrap_or(0);
        if pause == 0 && !steps.watched() {
            return Err(why);
        }
        let broken = [("why", why.into()), ("wait", pause.into())];
        steps.tell("broken", obj(&broken).into());
        steps.pause(if pause == 0 { LATER_MS } else { pause }).await;
        tries += 1;
    }
}

/// A file comes from its start again. That can't go on for ever.
fn start_over(
    file: &mut dyn Sink,
    url: &str,
    starts: &mut usize,
    size: Option<u64>,
) -> Result<(), Broken> {
    *starts += 1;
    if *starts > STARTS {
        let why = format!("{url} came {STARTS} times and never whole");
        return Err(Broken::ForGood(why));
    }
    file.start_over(size).map_err(Broken::ForGood)
}

/// See `HELP_TRIES`.
fn points(why: &str) -> usize {
    1 + why.contains(STATUS) as usize
}

/// Adds the rest of a file to what is there of it. Changes how long the whole file is, if the server says so, and how
/// often it came from its start.
///
/// A file with another length is another file. The server's marks (ETag, Last-Modified) say nothing: GitHub Pages keeps
/// each file on several servers, each with marks of its own, and which one answers changes every few minutes.
async fn fetch_on(
    scope: &DedicatedWorkerGlobalScope,
    url: &str,
    steps: &Steps,
    file: &mut dyn Sink,
    (whole, starts): (&mut Option<u64>, &mut usize),
    [first, quiet]: [i32; 2],
    again: bool,
) -> Result<(), Broken> {
    // Ends the request when it goes, also where only the start of a file was wanted.
    let watch = Watch::new(Some(steps), first).map_err(|e| Broken::ForGood(message(&e)))?;
    let ended = || {
        watch.why().map(if watch.is_quiet() {
            Broken::Quiet
        } else {
            Broken::Now
        })
    };
    let failed = |e: JsValue| ended().unwrap_or_else(|| Broken::Now(message(&e)));
    let until = file.until();
    let range = |from: u64| match until {
        Some(end) => format!("bytes={from}-{}", end - 1),
        None => format!("bytes={from}-"),
    };
    // Asked for a part, no server packs the file for the way. What is there may even have come with an earlier visit:
    // `Filling::done` checks whether it all fits together.
    let ask = if file.size() > 0 || file.only_start() {
        obj(&[(
            "headers",
            obj(&[("Range", range(file.size()).into())]).into(),
        )])
    } else {
        obj(&[])
    };
    gpu::js::set(&ask, "signal", &watch.signal());
    // A second request must not wait for the one that was lost, in the browser or the service worker.
    if again || file.is_kept_elsewhere() {
        gpu::js::set(&ask, "cache", &"no-store".into());
    }
    let mut cost = Cost::new(steps, url);
    let response = JsFuture::from(scope.fetch_with_str_and_init(url, ask.unchecked_ref())).await;
    let response = response.map_err(failed)?;
    let response: Response = response.unchecked_into();
    let status = response.status();
    if status == 416 {
        // With the version that is here it has nothing more to give, because all of it is here.
        let whole = response.headers().get("content-range").ok().flatten();
        let whole = whole.and_then(|r| r.strip_prefix("bytes */")?.parse().ok());
        let lacks = until.is_some_and(|end| file.size() < end);
        if whole == Some(file.size()) && !lacks {
            return Ok(());
        }
        start_over(file, url, starts, None)?;
        let why = match lacks {
            true => "it ends too early there",
            false => "there is more of it here than there",
        };
        return Err(Broken::Now(why.into()));
    }
    if let Some(asked) = refusal(&response) {
        return Err(Broken::Refused(asked));
    }
    if !response.ok() {
        let text = format!("{url}: {STATUS}{status}");
        let passing = status >= 500;
        return Err(if passing {
            Broken::Now(text)
        } else {
            Broken::ForGood(text)
        });
    }
    let head = |name| response.headers().get(name).ok().flatten();
    let size = head("content-length").filter(|_| head("content-encoding").is_none());
    let mut size: Option<u64> = size.and_then(|s| s.parse().ok());
    // Anything but a part is the whole file, perhaps a newer one.
    if status != 206 {
        *whole = size;
    }
    if status != 206 && file.size() == 0 {
        file.start_over(size).map_err(Broken::ForGood)?;
    } else if status != 206 {
        start_over(file, url, starts, size)?;
    } else if let Some(part) = head("content-range") {
        size = match part_in(&part) {
            Some((from, whole)) if from == file.size() => whole,
            _ => {
                start_over(file, url, starts, None)?;
                return Err(Broken::Now("another part than was asked for".into()));
            }
        };
        if file.size() > 0 && steps::is_another(*whole, size) {
            *whole = None;
            start_over(file, url, starts, None)?;
            return Err(Broken::Now("the server has another file now".into()));
        }
        *whole = size.or(*whole);
    } else {
        size = None;
    }
    let Some(body) = response.body() else {
        return Ok(());
    };
    let reader: ReadableStreamDefaultReader = body.get_reader().unchecked_into();
    watch.reads(&reader, quiet);
    let mut told = 0.0;
    // How far the answer is in the file. The whole file also brings what is left out.
    let mut at = if status == 206 { file.size() } else { 0 };
    loop {
        // With its last byte here, a file is whole, whatever becomes of the line.
        let is_whole = size == Some(file.size());
        let part = match JsFuture::from(reader.read()).await {
            Err(_) if is_whole => return Ok(()),
            part => part.map_err(failed)?,
        };
        if let Some(why) = ended().filter(|_| !is_whole) {
            return Err(why);
        }
        watch.heard();
        let Ok(bytes) = get(&part, "value").dyn_into::<Uint8Array>() else {
            return match size.is_some_and(|size| file.size() < size) {
                true => Err(Broken::Now("the answer ends too early".into())),
                false => Ok(()),
            };
        };
        cost.add(bytes.length());
        let (len, skip) = (bytes.length(), file.size().saturating_sub(at));
        at += len as u64;
        if skip >= len as u64 {
            let_go(&bytes);
        } else {
            let bytes = match skip {
                0 => bytes,
                skip => bytes.slice(skip as u32, len),
            };
            file.add(&bytes).map_err(Broken::ForGood)?;
        }
        // Its last byte, or it goes on elsewhere.
        let is_over = |end| file.size() >= end || file.size() != at;
        if file.is_enough() || status == 206 && until.is_some_and(is_over) {
            // Read to its end, or the browser takes it for one that was broken off.
            if status == 206 && until.is_some_and(|end| at >= end) {
                let _ = JsFuture::from(reader.read()).await;
            }
            return Ok(());
        }
        if is_stopped() && size != Some(file.size()) {
            return Err(Broken::Stopped);
        }
        let time = now_ms();
        if time - told >= TELL_MS && !file.is_aside() {
            told = time;
            steps.tell("bytes", (file.came() as f64).into());
        }
    }
}

/// The whole address, as the browser's own list of files has it.
fn response_url(scope: &DedicatedWorkerGlobalScope, url: &str) -> String {
    let base = scope.location().href();
    web_sys::Url::new_with_base(url, &base).map_or(url.into(), |u| u.href())
}

/// The `.tables` of a zone, on their way beside its front, or a small file of the world.
#[derive(Default)]
struct Tables {
    bytes: InParts,
    /// Nobody can do without them.
    must_come: bool,
    /// The browser isn't to give what it has: our store keeps the file, or its name doesn't say what is in it.
    anew: bool,
}

impl Sink for Tables {
    fn size(&self) -> u64 {
        self.bytes.size()
    }
    fn start_over(&mut self, size: Option<u64>) -> Result<(), String> {
        self.bytes.start_over(size)
    }
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String> {
        self.bytes.add(bytes)
    }
    fn is_kept_elsewhere(&self) -> bool {
        self.anew
    }
    fn is_aside(&self) -> bool {
        true
    }
    fn is_help(&self) -> bool {
        !self.must_come
    }
}

/// How many bytes of zones all loaders together may keep open, and the kinds that it never closes.
pub fn near_out(room: u32, kinds: &[u32]) -> JsValue {
    let all: Vec<u32> = std::iter::once(room).chain(kinds.iter().copied()).collect();
    Uint32Array::from(&all[..]).into()
}

/// None if the message is something else.
fn near_in(data: &JsValue) -> Option<(u64, Vec<u32>)> {
    let mut all = data.dyn_ref::<Uint32Array>()?.to_vec();
    let room = *all.first()?;
    Some((room as u64, all.split_off(1)))
}

/// Begins to load what the `tables` program wrote for a zone. Null if there is no such file.
fn ask_for_tables(loader: &Loader, steps: &Steps, name: &str, must_come: bool) -> Promise {
    let url = crate::params::beside(&loader.made, name, "tables");
    let tables = Tables {
        must_come,
        anew: true,
        ..Tables::default()
    };
    ask_beside(&loader.scope, steps, url, tables)
}

/// The same for a small file of the world. Our store has no place for it: the browser and the service worker keep it. That
/// is only safe online, where a name never has other bytes than before. In a working folder it does.
fn ask_for_help(loader: &Loader, steps: &Steps, url: String, must_come: bool) -> Promise {
    let file = Tables {
        must_come,
        anew: loader.made.is_empty(),
        ..Tables::default()
    };
    ask_beside(&loader.scope, steps, url, file)
}

fn ask_beside(
    scope: &DedicatedWorkerGlobalScope,
    steps: &Steps,
    url: String,
    mut file: Tables,
) -> Promise {
    let (scope, steps) = (scope.clone(), steps.clone());
    future_to_promise(async move {
        match fetch(&scope, &url, &steps, &mut file).await {
            Ok(_) => Ok(file.bytes.joined().into()),
            Err(e) if e.ends_with(&format!("{STATUS}404")) => Ok(JsValue::NULL),
            Err(e) => Err(e.into()),
        }
    })
}

/// What zones say of themselves, as `Told::read` takes it. Each text comes with the name of its zone, or without if
/// it has those of a whole world.
async fn traits_of(said: Vec<(Option<String>, Promise)>) -> String {
    let mut all = String::new();
    for (zone, asked) in said {
        let text = match tables(asked).await {
            Ok(Some(bytes)) => String::from_utf8_lossy(&bytes).into_owned(),
            // Loud, because everything still works, only that no zone looks like itself.
            other => {
                let why = other.err().unwrap_or_else(|| "it is missing".into());
                let (whose, by) = match &zone {
                    Some(name) => (&name[..], "`wshard traits`"),
                    None => ("the world", "the program `tables`"),
                };
                let text = format!("no light of its own for {whose}: its .traits: {why}. It is made by {by}.");
                web_sys::console::error_1(&text.into());
                continue;
            }
        };
        if let Some(name) = zone {
            all += &format!("zone {name}\n");
        }
        all += &text;
    }
    all
}

async fn tables(asked: Promise) -> Result<Option<Vec<u8>>, String> {
    Ok(outside(asked).await?.map(|bytes| bytes.to_vec()))
}

/// The same, left in the browser's memory. A city's tables are 15 MB, and what this worker's own memory once grows by it
/// never gives back.
async fn outside(asked: Promise) -> Result<Option<Uint8Array>, String> {
    let said = JsFuture::from(asked).await.map_err(|e| message(&e))?;
    Ok(said.dyn_into::<Uint8Array>().ok())
}

/// What `sealed` cut, put together in the browser's memory.
fn from_disk(first: u32, part: impl Fn(u32) -> Option<Vec<u8>>) -> Option<Message> {
    let mut all: Option<Uint8Array> = None;
    let len = unsealed(first, part, |room, at, bytes| {
        let all = all.get_or_insert_with(|| Uint8Array::new_with_length(room as u32));
        // One that says another number of parts than the first is cut off, and then its checksums don't help it.
        let to = (at + bytes.len()).min(all.length() as usize);
        if at < to {
            all.subarray(at as u32, to as u32).copy_from(&bytes[..to - at]);
        }
    })?;
    Some(Message::new(all?.subarray(0, len as u32)))
}

pub struct Held {
    pub zone: Zone,
    /// The zone's number in jobs. Nobody else gives out the same.
    pub id: u32,
    /// None: the whole file is here.
    pub kept: Option<Rc<Kept>>,
    /// What it takes of this worker's memory, about.
    bytes: u64,
}

struct Opened {
    held: Held,
    facts: Facts,
    codes: Codes,
    /// Bytes that it took, how many the whole file has, and whether they were here already.
    bytes: u64,
    size: u64,
    cached: bool,
    /// The start of a piece that came along with the front, and where in the file that is.
    ahead: Option<(u64, Vec<u8>)>,
    /// Where its models stand, for the fetcher: `Spots::to_words`.
    spots: Option<Vec<u32>>,
}

/// The shaders of a zone for whoever draws, and what each is called. They were megabytes in this worker's own memory, which
/// never shrinks, so they leave it before the costs come.
struct Codes {
    texts: Array,
    groups: Array,
}

impl Codes {
    fn of(codes: Vec<String>) -> Codes {
        let (texts, groups) = (Array::new(), Array::new());
        for c in codes {
            groups.push(&JsValue::from(steps::group_name(&c)));
            texts.push(&JsValue::from_str(&c));
        }
        Codes { texts, groups }
    }
}

/// Lets messages in between two parts of long work.
async fn pause() {
    let _ = JsFuture::from(sleep(0)).await;
}

/// Milliseconds until plants that couldn't be had are asked for again.
const DRESS_AGAIN_MS: i32 = 10_000;

/// Milliseconds between two signs of life in long work.
const BREATH_MS: f64 = 1_000.0;

/// In the middle of work no message is heard, so it is said without being asked.
fn say_alive() {
    thread_local!(static SAID: Cell<f64> = const { Cell::new(0.0) });
    let now = js_sys::Date::now();
    if (now - SAID.get()).abs() >= BREATH_MS {
        SAID.set(now);
        let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
        let _ = scope.post_message(&ALIVE.into());
    }
}

/// A zone that was opened without its fields of plants.
struct Bare {
    kind: usize,
    /// Its front, as far as it is here, without the coarse look. Not in this worker's own memory, where it would stay for good.
    bytes: Message,
    links: Rc<Links>,
    hash: Hash,
    kept: Rc<Kept>,
}

/// Brings the fields of a zone that was opened without them. Returns the zone and its facts anew.
async fn bring_plants(loader: &Loader, bare: &Bare, name: &str) -> Result<(Zone, Facts), String> {
    let (url, kind) = (crate::params::zone(&loader.made, name), bare.kind);
    let mut bytes = vec![0; bare.bytes.size() as usize];
    bare.bytes.read(0, &mut bytes)?;
    let way = front::way(&bytes).map_err(|e| e.to_string())?;
    let mut file = Front {
        steps: &loader.steps,
        packs: loader.packs.get(),
        bytes,
        way,
        passed: true,
        ahead: Vec::new(),
        bare: false,
        start: None,
        front: 0,
        wanted: 0,
    };
    fetch(&loader.scope, &url, &loader.steps, &mut file).await?;
    let start = file.start.map(|s| s.0);
    let start = start.ok_or_else(|| format!("{url} ends too early"))?;
    if start.hash != bare.hash {
        return Err(changed(&url));
    }
    for (number, part) in sealed(FRONT, &file.bytes) {
        loader.keep(kind, number, &part);
    }
    let opened = Zone::again(start, Box::new(bare.kept.clone()), bare.links.clone(), [loader.dense, loader.ends]);
    let (zone, facts, _) = opened.map_err(|e| format!("{url}: {e}"))?;
    Ok((zone, facts))
}

/// Opens a zone from the front of its file.
async fn open_front(
    loader: &Loader,
    steps: &Steps,
    kind: usize,
    name: &str,
    hash: &Hash,
) -> Result<Opened, String> {
    let (scope, reader) = (&loader.scope, &loader.reader);
    steps.at(&format!("asking what is on disk of {name}"));
    let (there, given) = loader.places(kind).await?;
    let on_disk = |number: u32| match there.get(&number) {
        Some(&(at, len)) => reader.part(at, len),
        None => given.get(&number).cloned(),
    };
    let url = crate::params::zone(&loader.made, name);
    // From an earlier visit.
    let old = from_disk(FRONT, on_disk).and_then(|cut| {
        let len = cut.size();
        let start = Start::of_cut(&cut).ok()?;
        let pieces = Pieces::cut(&start, loader.packs.get()).ok()?;
        (start.hash == *hash).then_some((start, pieces, len))
    });
    let old_tables = from_disk(TABLES, on_disk);
    let ask_now = old_tables
        .is_none()
        .then(|| ask_for_tables(loader, steps, name, false));
    let cached = old.is_some();
    let (mut rest, mut ahead) = (None, None);
    let (start, kept, bytes) = match old {
        Some((start, pieces, mut bytes)) => {
            let kept = Kept::new(kind, reader.clone(), pieces, start.size);
            for (&number, &(at, len)) in there.iter().filter(|p| *p.0 < FRONT) {
                kept.place(number, Some(at));
                let first = kept
                    .pieces
                    .list
                    .get(number as usize)
                    .is_some_and(|p| p.first);
                bytes += if first { len as u64 } else { 0 };
            }
            (start, kept, bytes)
        }
        None => {
            let mut file = Front {
                steps,
                packs: loader.packs.get(),
                bytes: Vec::new(),
                way: None,
                passed: false,
                ahead: Vec::new(),
                bare: loader.bare.borrow().contains(&kind),
                start: None,
                front: 0,
                wanted: 0,
            };
            steps.at(&format!("loading the front of {name}"));
            fetch(scope, &url, steps, &mut file).await?;
            let (start, pieces) = file.start.ok_or_else(|| format!("{url} ends too early"))?;
            if start.hash != *hash {
                return Err(changed(&url));
            }
            let kept = Kept::new(kind, reader.clone(), pieces, start.size);
            let mut bytes = file.bytes.len() as u64;
            if !start.lacks_plants() {
                // Only a zone file has something to cut out, and that one came without it.
                for (number, part) in sealed(FRONT, &file.bytes[..file.front]) {
                    loader.keep(kind, number, &part);
                }
            }
            // Of a shard's pieces the first ones came along.
            let along = file.way.is_none().then_some(&kept.pieces.list);
            for (i, p) in (0..).zip(along.into_iter().flatten()) {
                let Some(piece) = file
                    .bytes
                    .get(p.at as usize..p.at as usize + p.len as usize)
                else {
                    break;
                };
                // A damaged one is found when it is read, and fetched again.
                loader.keep(kind, i, piece);
                loader.remember(kind, i, piece.to_vec());
            }
            if let Some(way) = &file.way {
                let from = way.hole.start as u64;
                let mut cutter = Cutter::from(from, &kept.pieces.list);
                cutter.add(&file.ahead, |i, piece| {
                    bytes += piece.len() as u64;
                    loader.keep(kind, i as u32, piece);
                    loader.remember(kind, i as u32, piece.to_vec());
                });
                ahead = cutter.begun();
            }
            // On disk goes only a whole one.
            rest = start.lacks_plants().then(|| Message::new(Uint8Array::from(&file.bytes[..])));
            (start, kept, bytes)
        }
    };
    let kept = Rc::new(kept);
    pause().await;
    let groups = start.groups()?;
    // Their end is two thirds of them, and is read only once the front is gone from memory.
    let fits = |tables: &Rc<Message>| Links::begin(tables.reader(), hash, groups);
    // None: they lie on disk already.
    let mut fresh = None;
    let (links, later) = match old_tables.and_then(|t| fits(&Rc::new(t)).ok()) {
        Some(both) => both,
        None => {
            let asked = ask_now.unwrap_or_else(|| ask_for_tables(loader, steps, name, false));
            steps.at(&format!("loading the tables of {name}"));
            // They may be missing, or belong to another version of the file or of this page.
            let came = |t: Option<Uint8Array>| t.map(|t| Rc::new(Message::new(t))).ok_or("there are none".into());
            let with = |t: Rc<Message>| Ok((fits(&t)?, t));
            let mut all = outside(asked).await.and_then(came).and_then(with);
            if let (Err(e), Some(_)) = (&all, &start.today) {
                // Its packs lie in no order that tables could be worked out in on the way.
                web_sys::console::warn_1(&format!("the tables of {url}: {e}").into());
                let asked = ask_for_tables(loader, steps, name, true);
                all = outside(asked).await.and_then(came).and_then(with);
                all = all.map_err(|e| format!("the tables of {url}: {e}"));
                all.as_ref().map_err(String::clone)?;
            }
            let (both, tables) = match all {
                Ok(all) => all,
                Err(e) => {
                    web_sys::console::warn_1(&format!("the tables of {url}: {e}").into());
                    steps.at(&format!("working out the tables of {name}"));
                    let tables = make_tables(loader, steps, kind, &url, &start, &kept).await;
                    let tables = tables.map_err(|e| format!("{url}: {e}"))?;
                    let tables = Rc::new(Message::new(Uint8Array::from(&tables[..])));
                    (fits(&tables).map_err(|e| format!("{url}: {e}"))?, tables)
                }
            };
            fresh = Some(tables);
            both
        }
    };
    pause().await;
    // The line has the pieces already if it was open before.
    let tells = loader.stands && !loader.closing.borrow().was_open(kind as u32);
    let models = tells.then(|| kept.pieces.models(&start)).transpose()?;
    let opened = Zone::begin(start, Box::new(kept.clone()), links, [loader.dense, loader.ends]);
    let (mut zone, mut facts, codes, ground) = opened.map_err(|e| format!("{url}: {e}"))?;
    let codes = Codes::of(codes);
    pause().await;
    let end = match later.end() {
        Some(end) => end,
        None => {
            web_sys::console::warn_1(&format!("the tables of {url} are broken: once more").into());
            let came = outside(ask_for_tables(loader, steps, name, true)).await?;
            let tables = Rc::new(Message::new(came.ok_or_else(|| format!("{url} has no tables"))?));
            let (_, later) = fits(&tables).map_err(|e| format!("the tables of {url}: {e}"))?;
            fresh = Some(tables);
            later.end().ok_or_else(|| format!("the tables of {url} end too early"))?
        }
    };
    if let Some(tables) = fresh {
        // They are whole: `end` has read all of them.
        let read = |at: usize, out: &mut [u8]| drop(tables.read(at as u64, out));
        for (number, part) in sealed_from(TABLES, tables.size() as usize, read) {
            loader.keep(kind, number, &part);
        }
    }
    zone.finish(&mut facts, ground, end);
    let clumps = clumps_in(&facts.costs);
    let spots = models.zip(clumps).map(|(m, c)| Spots::of(c, &m).to_words());
    if let Some(bytes) = rest {
        let bare = Bare {
            kind,
            bytes,
            links: zone.links(),
            hash: *hash,
            kept: kept.clone(),
        };
        // It may have been open before, and closed.
        let mut ones = loader.bare_ones.borrow_mut();
        ones.retain(|b| b.kind != kind);
        ones.push_back(bare);
    }
    Ok(Opened {
        size: kept.size(),
        held: Held {
            bytes: zone.bytes(),
            id: loader.jobs.new_zone(),
            zone,
            kept: Some(kept),
        },
        facts,
        codes,
        bytes,
        cached,
        ahead,
        spots,
    })
}

fn changed(url: &str) -> String {
    format!("{url} has changed since this world was made: cook the world again")
}

/// Opens a zone from its whole file.
async fn open_whole(
    loader: &Loader,
    steps: &Steps,
    name: &str,
    hash: Option<&Hash>,
) -> Result<Opened, String> {
    let url = crate::params::zone(&loader.made, name);
    let scope = &loader.scope;
    steps.at(&format!("looking for {name} on the disk"));
    let (body, cached) = match store::find(hash).await {
        Some(body) => (body, true),
        None => loop {
            steps.tell("whole", JsValue::NULL);
            steps.at(&format!("making room for {name} on the disk"));
            let mut file = store::Filling::new(hash).await?;
            steps.at(&format!("loading {name}"));
            fetch(scope, &url, steps, &mut file).await?;
            let cached = steps::cached(&response_url(scope, &url)).await;
            steps.at(&format!("opening {name} for reading"));
            if let Some(body) = file.done().await? {
                break (body, cached);
            }
        },
    };
    let bytes = body.size();
    steps.at(&format!("loading the tables of {name}"));
    let tables = tables(ask_for_tables(loader, steps, name, false)).await;
    let tables = tables.ok().flatten();
    steps.at(&format!("unpacking {name}"));
    let zone = Zone::open(body, tables.as_deref());
    let (zone, facts, codes) = zone.map_err(|e| format!("{url}: {e}"))?;
    let codes = Codes::of(codes);
    Ok(Opened {
        held: Held {
            bytes: zone.bytes(),
            id: loader.jobs.new_zone(),
            zone,
            kept: None,
        },
        ahead: None,
        spots: None,
        size: bytes,
        facts,
        codes,
        bytes,
        cached,
    })
}

/// The turn and the ticket of a question.
pub fn question(ask: &Array) -> Key {
    [0, 1].map(|i| ask.get(i).as_f64().unwrap_or(0.0) as u32)
}

/// A question that waits for pieces of the file.
struct Waiting {
    key: Key,
    ask: Array,
    kind: usize,
    missing: Vec<usize>,
}

/// By number of a piece: its place on disk, and how long it is.
type Places = HashMap<u32, (u64, u32)>;

/// Whether all loaders work on the answers of a shard too, or only the one that has it open. A zone file's
/// are always shared: they take longer to make.
const SHARE_SHARDS: bool = option_env!("SHARE_SHARDS").is_some();

/// One loading worker.
pub struct Loader {
    pub me: Weak<Loader>,
    pub scope: DedicatedWorkerGlobalScope,
    pub steps: Steps,
    /// `Params::made`
    made: String,
    /// All files of the world, and whether a world file vouches for them, so that they come in pieces.
    all: RefCell<Vec<KindFile>>,
    in_pieces: Cell<bool>,
    /// How many bytes a piece has: see `Pieces::cut`.
    packs: Cell<u32>,
    /// Tells the fetcher where models stand: `Params::stands`.
    stands: bool,
    /// `Params::dense`.
    dense: f32,
    /// `Params::ends`.
    ends: f32,
    /// Those that are open here, by kind, and which of them to close.
    pub zones: RefCell<HashMap<usize, Held>>,
    closing: RefCell<Closing>,
    /// The zones to open, one after another, and the one that is being opened.
    to_open: RefCell<VecDeque<usize>>,
    /// Until one can fly, these open without their fields of plants. Those that did wait here for the rest.
    bare: RefCell<Vec<usize>>,
    bare_ones: RefCell<VecDeque<Bare>>,
    /// The first answer is out. Before that no other zone is opened.
    has_begun: Cell<bool>,
    opening: Cell<Option<usize>>,
    /// Pieces of that one that found another place on disk meanwhile, or none.
    moved: RefCell<Vec<(u32, Option<u64>)>>,
    /// Those that the server doesn't give, as far as is known.
    missing: RefCell<Vec<usize>>,
    /// Questions about zones that aren't open yet.
    shut: RefCell<Vec<Array>>,
    waiting: RefCell<Vec<Waiting>>,
    reader: Rc<Reader>,
    pub jobs: Jobs,
    /// To the fetcher, in the first of the workers.
    line: MessagePort,
    /// Takes the list of files, which the first worker sends to the others.
    files: RefCell<Option<Function>>,
    /// Takes the places of this zone's pieces. Zones are opened one after another.
    asked: RefCell<Option<(usize, Function)>>,
    /// Kind and piece of what was used since the fetcher was last told.
    used: RefCell<Vec<(usize, usize)>>,
    /// Counts the times that `tend` was called.
    tended: Cell<u32>,
    /// How many loaders there are. In the first one, a bit for each of the others that does its own work: once they
    /// have ended the first one does it all (see `rest`), and gives it back when they are there again.
    split: RefCell<Split>,
    others: Cell<u32>,
    /// The fetcher's, in the first loader.
    hands: RefCell<Option<Rc<Hands>>>,
}

impl Loader {
    /// Everything of a zone that is on disk, and bytes of it if this worker can't read them there.
    async fn places(&self, kind: usize) -> Result<(Places, HashMap<u32, Vec<u8>>), String> {
        let come = Promise::new(&mut |go, _| drop(self.asked.borrow_mut().replace((kind, go))));
        let blind = !self.reader.has_disk();
        let say = Array::of3(&says::WHERE.into(), &(kind as u32).into(), &blind.into());
        let _ = self.line.post_message(&say);
        let said = within(&come, PLACES_MS).await.map_err(|e| message(&e))?;
        let Some(said) = said else {
            web_sys::console::warn_1(&format!("zone {kind}: no word from the disk").into());
            return Ok(Default::default());
        };
        let said: Array = said.into();
        let [pieces, lens] = [2, 4].map(|i| said.get(i).unchecked_into::<Uint32Array>().to_vec());
        let places = said.get(3).unchecked_into::<Float64Array>().to_vec();
        let bytes = said.get(5).unchecked_into::<Uint8Array>().to_vec();
        let (mut there, mut given, mut rest) = (Places::default(), HashMap::new(), &bytes[..]);
        for ((i, at), len) in pieces.into_iter().zip(places).zip(lens) {
            if at >= 0.0 {
                there.insert(i, (at as u64, len));
            } else if let Some((part, after)) = rest.split_at_checked(len as usize) {
                given.insert(i, part.to_vec());
                rest = after;
            }
        }
        Ok((there, given))
    }

    /// Gives a piece to the fetcher, to put it on disk.
    fn keep(&self, kind: usize, number: u32, bytes: &[u8]) {
        let bytes = Uint8Array::from(bytes);
        let (what, kind) = (says::KEEP.into(), (kind as u32).into());
        let say = Array::of4(&what, &kind, &number.into(), &bytes);
        let only = Array::of1(&bytes.buffer());
        let _ = self.line.post_message_with_transferable(&say, &only);
    }

    /// Whether pieces are kept on this visit, on disk or in the second store. Said before the first zone opens.
    fn keeps_on(&self, kept: bool, asked: Option<f64>) {
        let usual = if kept { PACKS } else { PACKS_IN_MEMORY };
        self.packs.set(asked.map_or(usual, |kb| (kb as u32) << 10));
    }

    fn remember(&self, kind: usize, piece: u32, bytes: Vec<u8>) {
        self.tell_gone(self.reader.remember((kind as u32, piece), bytes));
    }

    /// Tells the fetcher what went from memory and isn't on disk either.
    fn tell_gone(&self, gone: Vec<(u32, u32)>) {
        let zones = self.zones.borrow();
        for (kind, piece) in gone {
            let (kind, piece) = (kind as usize, piece as usize);
            let is_gone = match zones.get(&kind) {
                Some(zone) => zone.kept.as_ref().is_some_and(|k| !k.has(piece)),
                None => self.closing.borrow().was_open(kind as u32),
            };
            if is_gone {
                self.tell_line(says::GONE, kind, None, &[piece]);
            }
        }
    }

    fn hear_line(&self, said: &JsValue) {
        let Some(said) = said.dyn_ref::<Array>() else {
            if let Some(go) = self.files.borrow_mut().take() {
                let _ = go.call1(&JsValue::NULL, said);
            }
            return;
        };
        let n = |i| said.get(i).as_f64().unwrap_or(0.0) as usize;
        let list = |i| said.get(i).unchecked_into::<Uint32Array>().to_vec();
        let places = |i| said.get(i).unchecked_into::<Float64Array>().to_vec();
        let place = |p: f64| (p >= 0.0).then_some(p as u64);
        let kept = |kind: usize| {
            let zones = self.zones.borrow();
            zones.get(&kind).and_then(|z| z.kept.clone())
        };
        match n(0) as u32 {
            tells::CAME => {
                let (kind, pieces) = (n(1), list(2));
                let kept = kept(kind);
                // A closed zone asks for its places when it opens again.
                let opens = self.opening.get() == Some(kind);
                let bytes = said.get(5).unchecked_into::<Uint8Array>().to_vec();
                let mut from = 0;
                for ((&piece, at), len) in pieces.iter().zip(places(3)).zip(list(4)) {
                    if let Some(at) = place(at) {
                        match &kept {
                            Some(kept) => kept.place(piece, Some(at)),
                            None if opens => self.moved.borrow_mut().push((piece, Some(at))),
                            None => {}
                        }
                        continue;
                    }
                    let to = from + len as usize;
                    if let Some(bytes) = bytes.get(from..to) {
                        self.reader.comes_by_hand();
                        self.remember(kind, piece, bytes.to_vec());
                    }
                    from = to;
                }
                self.has_come(kind, &pieces);
            }
            tells::BROKEN => {
                let (kind, piece) = (n(1), n(2));
                let mut lost = Vec::new();
                self.waiting.borrow_mut().retain(|w| {
                    let stays = w.kind != kind || !w.missing.contains(&piece);
                    if !stays {
                        lost.push(w.ask.clone());
                    }
                    stays
                });
                // The fetcher has said so in the console, once. The streamer asks again and again.
                lost.iter().for_each(|ask| self.refuse(ask));
            }
            // It may have died since that was said.
            tells::BACK if self.hands.borrow().as_ref().is_some_and(|h| h.has_ended(n(1))) => {}
            tells::BACK => self.gives_back(n(1)),
            tells::STOPPED => STOPPED.with(|s| shut(s, n(1) == 1)),
            tells::PAUSED => PAUSED.with(|p| shut(p, n(1) == 1)),
            tells::OPEN => {
                let kind = n(1);
                self.bare.borrow_mut().retain(|&k| k != kind);
                if n(2) == 1 {
                    self.bare.borrow_mut().push(kind);
                }
                self.open_later(n(1));
            }
            tells::PLANTS => {
                self.bare.borrow_mut().clear();
                if self.opening.get().is_none() && self.to_open.borrow().is_empty() {
                    self.open_all();
                }
            }
            tells::PLACES => {
                // One that comes too late is about a zone that nobody asks for any more.
                let asked = self.asked.borrow_mut().take_if(|a| a.0 == n(1));
                if let Some((_, go)) = asked {
                    let _ = go.call1(&JsValue::NULL, said);
                }
            }
            tells::LEFT => {
                for ((kind, piece), at) in list(2).into_iter().zip(list(3)).zip(places(4)) {
                    if let Some(kept) = kept(kind as usize) {
                        kept.place(piece, place(at));
                    } else if self.opening.get() == Some(kind as usize) {
                        self.moved.borrow_mut().push((piece, place(at)));
                    }
                }
                let block = (n(1) as u32).into();
                let _ = self
                    .line
                    .post_message(&Array::of2(&says::RESTED.into(), &block));
            }
            _ => {}
        }
    }

    /// Answers what waited for these pieces and for no others.
    fn has_come(&self, kind: usize, pieces: &[u32]) {
        let mut ready = Vec::new();
        self.waiting.borrow_mut().retain_mut(|w| {
            if w.kind == kind {
                w.missing.retain(|&p| !pieces.contains(&(p as u32)));
            }
            if w.missing.is_empty() {
                ready.push(w.ask.clone());
            }
            !w.missing.is_empty()
        });
        ready.iter().for_each(|ask| self.hear_ask(ask));
    }

    fn tell_line(&self, what: u32, kind: usize, rank: Option<f64>, pieces: &[usize]) {
        let say = Array::of2(&what.into(), &(kind as u32).into());
        if let Some(rank) = rank {
            say.push(&rank.into());
        }
        for &p in pieces {
            say.push(&(p as u32).into());
        }
        let _ = self.line.post_message(&say);
    }

    pub fn hear_ask(&self, ask: &Array) {
        let n = |i| ask.get(i).as_f64().unwrap_or(0.0) as u32;
        let (kind, what) = (n(2) as usize, n(3));
        if self.is_others(kind) {
            return self.let_go(ask); // the page has asked that one too
        }
        let wants = match (n(4), n(5)) {
            (0, near) if near & !TIGHT == 0 => Ask::Group(what, near == TIGHT),
            (0, near) => Ask::Near(what, near & !TIGHT, near & TIGHT != 0),
            (SOLID, _) => Ask::Solid(what),
            (tiles, 0) => Ask::Tiles(what, tiles, Blocks::Astc),
            (tiles, _) => Ask::Tiles(what, tiles, Blocks::Bc7),
        };
        let mut zones = self.zones.borrow_mut();
        if !zones.contains_key(&kind) && kind < self.all.borrow().len() {
            drop(zones);
            self.shut.borrow_mut().push(ask.clone());
            return self.open_later(kind);
        }
        let Some(Held { zone, kept, .. }) = zones.get_mut(&kind) else {
            return self.answer(ask, Err("no such zone".into()));
        };
        self.closing.borrow_mut().used(kind as u32, now_ms());
        if n(4) == MAP {
            // It lies in the front, so it is always here.
            let map = zone.map(what);
            let made = map.and_then(|m| {
                let Ok(which) = ask.get(7).dyn_into::<Uint32Array>() else {
                    return Ok(ready::packed(m.bytes(), |out| m.pack(out)));
                };
                let which = which.to_vec();
                let bytes = patches::bytes_of(&m, &which).ok_or("no such block of a map")?;
                Ok(ready::packed(bytes, |out| patches::pack_some(&m, &which, out)))
            });
            return self.send(ask, made);
        }
        let wait = |missing| {
            let (key, ask) = (question(ask), ask.clone());
            let wait = Waiting {
                key,
                ask,
                kind,
                missing,
            };
            self.waiting.borrow_mut().push(wait);
        };
        let mut place = 0;
        if let Some(kept) = kept {
            let needs = match kept.pieces.needs(zone.rows(), &wants) {
                Ok(needs) => needs,
                Err(e) => return self.answer(ask, Err(e)),
            };
            if !self.take_on(ask, kind, kept, &needs) {
                return self.jobs.ring(); // see `take_more`
            }
            let missing: Vec<usize> = needs.iter().copied().filter(|&p| !kept.has(p)).collect();
            if !missing.is_empty() {
                let rank = ask.get(6).as_f64().unwrap_or(0.0);
                self.tell_line(says::WANT, kind, Some(rank), &missing);
                return wait(missing);
            }
            let first = needs.iter().map(|&p| kept.pieces.list[p].at).min();
            place = first.unwrap_or(0);
            let mut used = self.used.borrow_mut();
            used.extend(needs.into_iter().map(|p| (kind, p)));
        }
        if let Ask::Solid(what) = wants {
            if let Some(kept) = kept {
                kept.nothing_read();
            }
            let bytes = zone.solid(what);
            let kept = kept.clone().filter(|_| bytes.is_err());
            let Some(piece) = kept.as_ref().and_then(|k| k.last_read()) else {
                return self.answer(ask, bytes.as_deref().map_err(String::clone));
            };
            drop(zones);
            return self.is_damaged(ask, kind, piece, kept.as_deref());
        }
        let shares = zone.today().is_some() || SHARE_SHARDS;
        let pages = pages_of(zone.rows(), &wants).map_or(0, |p| p.len() as u32);
        drop(zones);
        if self.jobs.is_given_up(kind, wants) {
            return self.refuse_left(ask, kind, wants);
        }
        match shares {
            true => self.jobs.push(Ready::new(ask, kind, wants, place, pages)),
            false => self.jobs.time(|| self.make(ask, kind, &wants)),
        }
    }

    /// Another loader works on this kind again, and this one no longer.
    fn is_others(&self, kind: usize) -> bool {
        self.others.get() >> self.split.borrow().of(kind) & 1 == 1
    }

    /// The other loaders have ended. `open`: the kinds that the page knows to be open. They open here once somebody
    /// asks about them.
    fn does_all(&self, open: &[u32]) {
        self.others.set(0);
        self.jobs.others_ended();
        self.knows(open);
    }

    /// Loader `share` has died, and this one has its kinds until another one is there in its place.
    fn does_for(&self, share: usize, open: &[u32]) {
        self.others.set(self.others.get() & !(1 << share));
        self.jobs.one_ended(share);
        self.knows(open);
    }

    /// The page and the fetcher have all they need of these kinds. So when they open here, nobody hears of it.
    fn knows(&self, open: &[u32]) {
        let mut closing = self.closing.borrow_mut();
        open.iter().for_each(|&kind| closing.takes_over(kind));
    }

    /// This loader has just started, others had ended before, and now it gets its kinds. The fetcher hears it from here,
    /// before any wish: see `hands`.
    fn is_here_again(&self, open: &[u32]) {
        self.knows(open);
        let here = Array::of3(&says::HERE.into(), &0.into(), &Uint32Array::from(open));
        let _ = self.line.post_message(&here);
    }

    /// Loader `share` is there again. The page asks it all that is still open of its kinds, so nothing of them stays
    /// here: the fetcher tells only that one when their pieces move.
    fn gives_back(&self, share: usize) {
        self.others.set(self.others.get() | 1 << share);
        let split = self.split.borrow().clone();
        let is_its = |kind: usize| split.of(kind) == share;
        let of = |a: &Array| a.get(2).as_f64().unwrap_or(0.0) as usize;
        let mut asks = self.jobs.drop_those(is_its);
        let mut waiting = self.waiting.borrow_mut();
        asks.extend(waiting.extract_if(.., |w| is_its(w.kind)).map(|w| w.ask));
        drop(waiting);
        asks.extend(self.shut.borrow_mut().extract_if(.., |a| is_its(of(a))));
        asks.iter().for_each(|ask| self.let_go(ask));
        let opening = self.opening.get();
        self.to_open.borrow_mut().retain(|&k| !is_its(k) || opening == Some(k));
        self.bare_ones.borrow_mut().retain(|b| !is_its(b.kind));
        self.zones.borrow_mut().retain(|&k, _| !is_its(k));
        let mut closing = self.closing.borrow_mut();
        closing.gives_back(|k| is_its(k as usize));
        self.jobs.has_open(closing.bytes());
    }

    /// Closes what was unused longest until there is room, for a zone that opens if one does. False: it has to
    /// wait. Without a disk, what is closed is downloaded again.
    fn make_room(&self, coming: Option<usize>) -> bool {
        if !self.in_pieces.get() {
            return true;
        }
        let is_busy = |kind: u32| {
            let kind = kind as usize;
            self.waiting.borrow().iter().any(|w| w.kind == kind) || self.jobs.waits(kind)
        };
        let (coming, now) = (coming.map(|k| k as u32), now_ms());
        loop {
            let others = self.jobs.others_have_open();
            let mut closing = self.closing.borrow_mut();
            let next = closing.next(coming, others, now, is_busy);
            self.jobs.has_open(closing.bytes());
            drop(closing);
            match next {
                Next::Close(kind) => drop(self.zones.borrow_mut().remove(&(kind as usize))),
                next => return next == Next::Go,
            }
        }
    }

    /// The zone to open next: one that somebody asks about, or else the one that was named first.
    fn next_to_open(&self) -> Option<usize> {
        let (all, shut) = (self.to_open.borrow(), self.shut.borrow());
        let is_asked = |kind: &&usize| {
            let its = Some(**kind as f64);
            shut.iter().any(|a| a.get(2).as_f64() == its)
        };
        all.iter().find(is_asked).or(all.front()).copied()
    }

    /// Opens a zone that nobody needed at the start or that was closed, once it is its turn.
    fn open_later(&self, kind: usize) {
        let begun = self.has_begun.get();
        let is_open = self.zones.borrow().contains_key(&kind);
        let is_none = begun && kind >= self.all.borrow().len();
        if is_open
            || is_none
            || self.opening.get() == Some(kind)
            || self.to_open.borrow().contains(&kind)
        {
            return;
        }
        let is_first = self.opening.get().is_none() && self.to_open.borrow().is_empty();
        self.to_open.borrow_mut().push_back(kind);
        if begun && is_first {
            self.open_all();
        }
    }

    /// Opens one after another what is named in `to_open`.
    fn open_all(&self) {
        let Some(me) = self.me.upgrade() else {
            return;
        };
        spawn_local(async move {
            loop {
                if let Some(kind) = me.next_to_open() {
                    me.open_one(kind).await;
                    continue;
                }
                let next = match me.bare.borrow().is_empty() {
                    true => me.bare_ones.borrow_mut().pop_front(),
                    false => None,
                };
                match next {
                    Some(bare) => me.dress(bare).await,
                    None => return,
                }
            }
        });
    }

    /// Brings the plants of a zone that was opened without them.
    async fn dress(&self, bare: Bare) {
        let kind = bare.kind;
        let name = self.all.borrow()[kind].name.clone();
        self.opening.set(Some(kind));
        self.steps.about(kind);
        let done = bring_plants(self, &bare, &name).await;
        self.opening.set(None);
        // While this went on, nobody could open it.
        let is_its = |a: &Array| a.get(2).as_f64() == Some(kind as f64);
        if !self.zones.borrow().contains_key(&kind) && self.shut.borrow().iter().any(is_its) {
            self.to_open.borrow_mut().push_back(kind);
        }
        let (zone, facts) = match done {
            Ok(done) => done,
            Err(e) => {
                web_sys::console::warn_1(&e.into());
                return self.dress_later(bare);
            }
        };
        let hash = zone.hash();
        // It may have been closed meanwhile, and be open again with all it has.
        let mut zones = self.zones.borrow_mut();
        if let Some(held) = zones.get_mut(&kind).filter(|h| h.zone.lacks_plants()) {
            let more = zone.bytes().saturating_sub(held.zone.bytes());
            held.zone = zone;
            held.bytes += more;
            let mut closing = self.closing.borrow_mut();
            closing.grown(kind as u32, more);
            self.jobs.has_open(closing.bytes());
        }
        drop(zones);
        let (facts, given) = ready::facts_out(facts);
        let dressed = opened_out(kind, &name, hash, facts, &Array::new(), false);
        let kinds = ("kinds", Array::of1(&dressed).into());
        let _ = self
            .scope
            .post_message_with_transfer(&obj(&[kinds]), &Array::of1(&given));
    }

    /// The plants couldn't be had now. Until they come nobody else gets their seat.
    fn dress_later(&self, bare: Bare) {
        let Some(me) = self.me.upgrade() else { return };
        spawn_local(async move {
            let _ = JsFuture::from(sleep(DRESS_AGAIN_MS)).await;
            // Opened anew meanwhile, it stands there already.
            let mut ones = me.bare_ones.borrow_mut();
            if ones.iter().all(|b| b.kind != bare.kind) {
                ones.push_back(bare);
            }
            drop(ones);
            if me.opening.get().is_none() && me.to_open.borrow().is_empty() {
                me.open_all();
            }
        });
    }

    /// Opens the zone whose turn it is, and answers who asked about it.
    async fn open_one(&self, kind: usize) {
        let (again, began) = (self.closing.borrow().was_open(kind as u32), now_ms());
        let opened = self.open_kind(kind).await;
        self.to_open.borrow_mut().retain(|&k| k != kind);
        let is_its = |a: &mut Array| a.get(2).as_f64() == Some(kind as f64);
        let asks: Vec<Array> = self.shut.borrow_mut().extract_if(.., is_its).collect();
        if self.is_others(kind) {
            // Its own loader came back meanwhile, and opens it by itself.
            self.zones.borrow_mut().remove(&kind);
            let mut closing = self.closing.borrow_mut();
            closing.gives_back(|k| k as usize == kind);
            return self.jobs.has_open(closing.bytes());
        }
        match opened {
            Ok(_) if again => {
                self.steps.tell("reopened", (now_ms() - began).into());
                asks.iter().for_each(|ask| self.hear_ask(ask));
            }
            Ok((opened, given)) => {
                if self.missing.borrow().contains(&kind) {
                    self.missing.borrow_mut().retain(|&k| k != kind);
                    self.steps.tell("back", self.address(kind));
                }
                let kinds = ("kinds", Array::of1(&opened).into());
                let given = Array::of1(&given);
                let _ = self
                    .scope
                    .post_message_with_transfer(&obj(&[kinds]), &given);
                asks.iter().for_each(|ask| self.hear_ask(ask));
            }
            Err(e) => {
                match again {
                    true => web_sys::console::warn_1(&e.into()),
                    false => self.is_missing(kind, e),
                }
                asks.iter().for_each(|ask| self.refuse(ask));
            }
        }
    }

    /// A zone that couldn't be opened for the first time. The fetcher names it again after a while.
    fn is_missing(&self, kind: usize, why: String) {
        web_sys::console::warn_1(&why.as_str().into());
        self.tell_line(says::FAILED, kind, None, &[]);
        if !self.missing.borrow().contains(&kind) {
            self.missing.borrow_mut().push(kind);
            self.steps.about(kind);
            let changed = obj(&[("url", self.address(kind)), ("why", why.into())]);
            self.steps.tell("changed", changed.into());
        }
    }

    fn address(&self, kind: usize) -> JsValue {
        crate::params::zone(&self.made, &self.all.borrow()[kind].name).into()
    }

    /// What the drawing worker has to know of a zone, and what of that goes to it for good.
    async fn open_kind(&self, kind: usize) -> Result<(JsValue, JsValue), String> {
        while !self.make_room(Some(kind)) {
            let _ = JsFuture::from(sleep(FULL_MS)).await;
        }
        self.moved.borrow_mut().clear();
        self.opening.set(Some(kind));
        let opened = self.open_now(kind).await;
        self.opening.set(None);
        if opened.is_err() {
            self.closing.borrow_mut().failed();
        }
        opened
    }

    /// Opens a zone. The first time it tells the fetcher of its pieces, and the page how far it is.
    async fn open_now(&self, kind: usize) -> Result<(JsValue, JsValue), String> {
        let (steps, in_pieces) = (&self.steps, self.in_pieces.get());
        let KindFile { name, hash, .. } = self.all.borrow()[kind].clone();
        steps.about(kind);
        let url = crate::params::zone(&self.made, &name);
        let opened = match hash.as_ref().filter(|_| in_pieces) {
            Some(hash) => open_front(self, steps, kind, &name, hash).await?,
            None => open_whole(self, steps, &name, hash.as_ref()).await?,
        };
        let again = self.closing.borrow().was_open(kind as u32);
        let fetched = [
            ("bytes", (opened.bytes as f64).into()),
            ("size", (opened.size as f64).into()),
            ("cached", opened.cached.into()),
        ];
        if !again {
            steps.tell("fetched", obj(&fetched).into());
        }
        if hash.is_some_and(|h| h != opened.held.zone.hash()) {
            return Err(changed(&url));
        }
        let Codes { texts, groups } = opened.codes;
        let shaders = groups.into();
        let lacks = opened.held.zone.lacks_plants();
        let (facts, given) = ready::facts_out(opened.facts);
        let said = opened_out(kind, &name, opened.held.zone.hash(), facts, &texts, lacks);
        if let Some(kept) = &opened.held.kept {
            for (piece, place) in self.moved.take() {
                kept.place(piece, place);
            }
        }
        // What `keep` was given may not be on disk yet, but it is in memory.
        let pieces = match &opened.held.kept {
            Some(k) => &k.pieces.list[..],
            None => &[],
        };
        let has = |i| opened.held.kept.as_ref().is_some_and(|k| k.has(i));
        let here: Vec<u8> = (0..pieces.len()).map(|i| has(i) as u8).collect();
        let spots = opened.spots.as_ref().map(|words| Uint32Array::from(&words[..]));
        let add = Array::of5(
            &says::ADD.into(),
            &(kind as u32).into(),
            &url.as_str().into(),
            &spots.into(),
            &pieces_out(pieces),
        );
        add.push(&Uint8Array::from(&here[..]));
        if let Some((at, begun)) = &opened.ahead {
            add.push(&(*at as f64).into());
            add.push(&Uint8Array::from(&begun[..]));
        }
        let bytes = opened.held.bytes;
        let mut closing = self.closing.borrow_mut();
        closing.opened(kind as u32, bytes, now_ms());
        self.jobs.has_open(closing.bytes());
        drop(closing);
        self.zones.borrow_mut().insert(kind, opened.held);
        if again {
            return Ok((said.into(), given));
        }
        if in_pieces {
            let _ = self.line.post_message(&add);
        }
        steps.tell("opened", obj(&[("shaders", shaders)]).into());
        Ok((said.into(), given))
    }

    /// An answer couldn't be made.
    pub fn failed(&self, ask: &Array, kind: usize, wrong: Wrong) {
        let zones = self.zones.borrow();
        let Some(held) = zones.get(&kind) else {
            drop(zones);
            return self.hear_ask(ask); // it was closed meanwhile
        };
        let kept = held.kept.clone();
        let piece = |k: &Rc<Kept>| k.pieces.at(wrong.at?, 1).map(|p| p.0);
        if let Some(piece) = kept.as_ref().and_then(piece) {
            drop(zones);
            if kept.as_ref().is_some_and(|k| !k.has(piece)) {
                return self.hear_ask(ask); // it went before its turn came
            }
            return self.is_damaged(ask, kind, piece, kept.as_deref());
        }
        if wrong.at.is_some() {
            held.zone.is_broken();
        }
        drop(zones);
        self.answer(ask, Err(wrong.why));
    }

    /// A piece isn't what it should be. The question waits until it has come again.
    fn is_damaged(&self, ask: &Array, kind: usize, piece: usize, kept: Option<&Kept>) {
        // The fetcher finds out whether it only moved, and gives it up after a few times.
        let place = kept.and_then(|k| k.forget(piece));
        let place = place.map_or(-1.0, |p| p as f64);
        let (kind_, piece_) = ((kind as u32).into(), (piece as u32).into());
        let say = Array::of4(&says::DAMAGED.into(), &kind_, &piece_, &place.into());
        let _ = self.line.post_message(&say);
        self.tell_line(says::WANT, kind, Some(0.0), &[piece]);
        self.waiting.borrow_mut().push(Waiting {
            key: question(ask),
            ask: ask.clone(),
            kind,
            missing: vec![piece],
        });
    }

    /// Whether this loader works on a question now. If not, it does so later.
    fn take_on(&self, ask: &Array, kind: usize, kept: &Kept, needs: &[usize]) -> bool {
        if !self.reader.needs_memory() {
            return true;
        }
        let piece = |&p: &usize| ((kind as u32, p as u32), kept.pieces.list[p].len as usize);
        let rank = ask.get(6).as_f64().unwrap_or(0.0);
        let pieces = needs.iter().map(piece).collect();
        let mut desk = self.reader.desk.borrow_mut();
        desk.take_on(question(ask), rank, pieces, ask.clone())
    }

    /// Goes on with questions that had to wait, as far as there is room, or if they are more urgent than some
    /// whose pieces haven't come.
    pub fn take_more(&self) {
        let desk = &self.reader.desk;
        loop {
            let next = || desk.borrow_mut().take_next();
            while let Some(ask) = next() {
                self.hear_ask(&ask);
            }
            let mut waiting = self.waiting.borrow_mut();
            let waits = |key: &Key| waiting.iter().any(|w| w.key == *key);
            let Some(key) = desk.borrow_mut().give_way(waits) else {
                return;
            };
            waiting.retain(|w| w.key != key);
        }
    }

    /// The question has its answer, or all that this takes is on the board.
    pub fn let_go(&self, ask: &Array) {
        if self.reader.desk.borrow_mut().let_go(question(ask)) {
            self.jobs.ring();
        }
    }

    /// Nobody waits for this answer any more. If it is being made already, it comes all the same.
    fn forget(&self, key: Key) {
        let mut waiting = self.waiting.borrow_mut();
        let count = waiting.len();
        waiting.retain(|w| w.key != key);
        let mut desk = self.reader.desk.borrow_mut();
        desk.forget(key);
        if waiting.len() < count && desk.let_go(key) {
            self.jobs.ring();
        }
    }

    /// An older question is more urgent now, or less. If its bytes are here already, that changes nothing.
    fn sooner(&self, key: Key, rank: &JsValue) {
        for w in self.waiting.borrow().iter().filter(|w| w.key == key) {
            w.ask.set(6, rank.clone());
            self.tell_line(says::WANT, w.kind, rank.as_f64(), &w.missing);
        }
    }

    /// Where a question is that has no answer yet: it waits for its zone to open, for room, for the line or for somebody to
    /// make the answer. None: it isn't open here any more.
    fn place_of(&self, key: Key) -> Option<usize> {
        let is_shut = self.shut.borrow().iter().any(|a| question(a) == key);
        let is_asked = self.waiting.borrow().iter().any(|w| w.key == key);
        match () {
            _ if is_shut => Some(0),
            _ if is_asked => Some(2),
            _ if self.reader.desk.borrow().is_later(key) => Some(1),
            _ if self.jobs.has(key) => Some(3),
            _ => None,
        }
    }

    /// The page still waits for these. It hears which of them aren't open here: `Loaders::ask_again`.
    fn seek(&self, all: &[u32]) {
        let keys = all.as_chunks::<2>().0;
        let lost = keys.iter().filter(|key| self.place_of(**key).is_none());
        let lost: Vec<u32> = lost.flatten().copied().collect();
        if !lost.is_empty() {
            let lost = Uint32Array::from(&lost[..]);
            let _ = self.scope.post_message(&obj(&[("lost", lost.into())]));
        }
    }

    /// Puts into the page's report how many of these questions wait for their zone to open, for room, for the line and
    /// for somebody to make the answer. The last number are those that aren't open here any more.
    fn tell_late(&self, late: &[u32]) {
        let mut at = [0u32; 5];
        for key in late.as_chunks::<2>().0 {
            at[self.place_of(*key).unwrap_or(4)] += 1;
        }
        self.steps.tell("waited", js_sys::Float64Array::from(&at.map(f64::from)[..]).into());
    }

    pub fn answer(&self, ask: &Array, bytes: Result<&[u8], String>) {
        // Solid shapes aren't for the card.
        let is_solid = ask.get(4).as_f64() == Some(SOLID as f64);
        let made = bytes.map(|bytes| match is_solid {
            true => {
                let bytes = Uint8Array::from(bytes);
                let only = Array::of1(&bytes.buffer());
                (bytes.into(), only)
            }
            false => ready::to_send(bytes),
        });
        self.send(ask, made);
    }

    /// Sends what was made, with what is given away for it. The last part of an answer says that it is a map.
    fn send(&self, ask: &Array, made: Result<(JsValue, Array), String>) {
        self.let_go(ask);
        match made {
            Ok((made, only)) => {
                let worked = self.jobs.worked().into();
                let answer = Array::of5(&ask.get(0), &ask.get(1), &made, &is_map(ask), &worked);
                let _ = self.scope.post_message_with_transfer(&answer, &only);
            }
            Err(e) => {
                web_sys::console::error_1(&e.into());
                self.refuse(ask);
            }
        }
    }

    /// An answer with nothing in it.
    fn refuse(&self, ask: &Array) {
        self.let_go(ask);
        let (none, is_map) = (JsValue::UNDEFINED, is_map(ask));
        let answer = Array::of4(&ask.get(0), &ask.get(1), &none, &is_map);
        let _ = self.scope.post_message(&answer);
    }

    /// Tells the fetcher every now and then what was used, so that it stays on disk.
    fn tend(&self) {
        let mut used = std::mem::take(&mut *self.used.borrow_mut());
        used.sort_unstable();
        used.dedup();
        for same in used.chunk_by(|a, b| a.0 == b.0) {
            let pieces: Vec<usize> = same.iter().map(|u| u.1).collect();
            self.tell_line(says::USED, same[0].0, None, &pieces);
        }
        self.make_room(None);
        self.tended.set(self.tended.get().wrapping_add(1));
        if self.tended.get().is_multiple_of(REMIND) {
            for w in &*self.waiting.borrow() {
                let rank = w.ask.get(6).as_f64().unwrap_or(0.0);
                self.tell_line(says::WANT, w.kind, Some(rank), &w.missing);
            }
        }
    }
}

/// Where each kind of zone stands, in metres from the middle of the world.
fn places(kinds: usize, layout: &Layout) -> Vec<Vec<[f32; 3]>> {
    let mut all = vec![Vec::new(); kinds];
    for p in &layout.places {
        let [x, z] = p.cell.map(|c| c as f32 * gpu::rows::CELL_METRES);
        all[p.kind as usize].push([x, 0.0, z]);
    }
    all
}

/// Opens the disk for writing, and tells the loading screen if there is none or little of it. Without one,
/// pieces are kept in memory.
async fn keeper(files: &[KindFile], packs: u32, steps: &Steps) -> Keeper {
    let hashes: Vec<Hash> = files.iter().map(|f| f.hash.unwrap_or_default()).collect();
    // For whoever comes back from release 25 or before, with the two lines below: see there.
    let old = moved::old_files(&hashes).await;
    let bytes = files.iter().map(|f| f.size).sum();
    match Keeper::open(&shelf::names(&hashes, packs), bytes, !old.is_empty()).await {
        Ok((mut keeper, short)) => {
            moved::take_over(&mut keeper, old, &hashes, steps).await;
            keeper.is_moved();
            if let Some(bytes) = short {
                steps.tell("short", (bytes as f64).into());
            }
            keeper
        }
        Err(why) => {
            steps.tell("not_kept", why.into());
            Keeper::in_memory(&hashes)
        }
    }
}

/// The files of the world for the other workers, whether pieces are kept on disk, whether they are kept at all, and
/// which kinds to open at the start.
fn files_out(files: &[KindFile], kept: [bool; 2], now: &[u32], has_list: bool, split: &Split) -> JsValue {
    let names: Array = files.iter().map(|f| JsValue::from_str(&f.name)).collect();
    let hashes = files.iter().flat_map(|f| f.hash.unwrap_or_default());
    let hashes = Uint8Array::from(&hashes.collect::<Vec<u8>>()[..]);
    let hashes = ("hashes", hashes.into());
    let now = ("now", Uint32Array::from(now).into());
    let [disk, kept] = [("disk", kept[0].into()), ("kept", kept[1].into())];
    let list = ("list", has_list.into());
    let owner = ("owner", Uint8Array::from(split.owner()).into());
    obj(&[("names", names.into()), hashes, disk, kept, now, list, owner]).into()
}

fn files_in(said: &JsValue) -> Vec<KindFile> {
    let hashes = get(said, "hashes").unchecked_into::<Uint8Array>().to_vec();
    let names: Array = get(said, "names").unchecked_into();
    let names = names.iter().filter_map(|n| n.as_string());
    let file = |(name, hash): (String, &Hash)| KindFile {
        name,
        hash: Some(*hash),
        size: 0,
    };
    names.zip(hashes.as_chunks().0).map(file).collect()
}

pub fn hear(port: &MessagePort, mut take: impl FnMut(&JsValue) + 'static) {
    let hear = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| take(&e.data()));
    port.set_onmessage(Some(hear.as_ref().unchecked_ref()));
    hear.forget(); // lives as long as the worker
}

/// Opens this worker's zones. Returns the first answer, what of it goes to the drawing worker and
/// doesn't stay here too, and the fetcher if it is here.
async fn open(
    loader: &Loader,
    data: &JsValue,
    lines: Vec<MessagePort>,
    files: Promise,
) -> Result<(JsValue, Array, Option<Rc<Fetcher>>), String> {
    let scope = &loader.scope;
    let n = |name| get(data, name).as_f64().unwrap_or(0.0) as usize;
    let (share, shares) = (n("share"), n("shares").max(1));
    let steps = loader.steps.clone();
    let mut fetcher = None;
    // The kinds that have to be open before the picture can begin, and those that the loading screen counts.
    let now: Vec<u32>;
    let mut near = None;
    let mut briefs = None;
    let mut has_list = false;
    let mut split = Split::even(shares);
    // The traits on their way: the world's, or of single zones, with their names.
    let mut said: Vec<(Option<String>, Promise)> = Vec::new();
    let world = get(data, "world").as_string();
    let (files, layout) = match &world {
        Some(url) if share == 0 => {
            steps.at("loading the world file");
            let list = ask_for_help(loader, &steps, crate::params::with(url, &loader.made, "kinds"), false);
            // What each zone says of itself. The first picture needs it.
            said.push((None, ask_for_help(loader, &steps, crate::params::with(url, &loader.made, "traits"), true)));
            let mut file = InParts::default();
            fetch(scope, url, &steps, &mut file).await?;
            let (size, world_size) = (file.size, file.size as u64);
            steps.tell("world", (world_size as f64).into());
            let odd = |e: String| format!("{url}: {e}");
            let (file, size) = unpacked_words(file.whole(), size).map_err(odd)?;
            let world = layout::from_world(&bytemuck::cast_slice(&file)[..size]);
            drop(file);
            let (files, layout) = world.map_err(odd)?;
            let places = places(files.len(), &layout);
            // Without the list, every kind has to be open before the world can be laid out.
            let hashes: Option<Vec<Hash>> = files.iter().map(|f| f.hash).collect();
            let list = tables(list).await.ok().flatten();
            let list = list.and_then(|l| unpacked(l).ok());
            briefs = list.filter(|l| {
                let all = brief::read(l).zip(hashes);
                all.is_some_and(|(all, h)| brief::is_about(&all, h.iter()))
            });
            if briefs.is_none() {
                // Loud, because everything still works, only much slower.
                let text = format!(
                    "SLOW START: {} is missing, or was made by another build or for other zones. All {} zones \
                     open at the start. Make it anew with this build's program `tables`.",
                    crate::params::with(url, &loader.made, "kinds"),
                    files.len()
                );
                web_sys::console::error_1(&text.into());
            }
            now = match briefs {
                Some(_) => layout.kind_at([0, 0]).into_iter().collect(),
                None => (0..files.len() as u32).collect(),
            };
            near = briefs.as_ref().map(|_| layout.kinds_round([0, 0]));
            has_list = briefs.is_some();
            steps.at("opening the disk");
            let packs = get(data, "packs").as_f64().map(|kb| (kb as u32) << 10);
            let keeper = keeper(&files, packs.unwrap_or(PACKS), &steps).await;
            let on_disk = keeper.is_on_disk();
            crate::stash::sweep(scope).await;
            let stash = match on_disk {
                true => None,
                false => Stash::open(scope).await,
            };
            if !on_disk {
                let how = if stash.is_some() {
                    "in the browser's cache"
                } else {
                    "nowhere"
                };
                web_sys::console::info_1(&format!("no disk: pieces are kept {how}").into());
            }
            let sizes: Vec<u64> = files.iter().map(|f| f.size).collect();
            split = Split::by_size(shares, &sizes);
            // What is kept somewhere may come in larger pieces.
            let kept = on_disk || stash.is_some();
            loader.keeps_on(kept, get(data, "packs").as_f64());
            for port in &lines[1..] {
                let said = files_out(&files, [on_disk, kept], &now, has_list, &split);
                let _ = port.post_message(&said);
            }
            // Whoever takes over later opens only what it is asked about.
            let known = files_out(&files, [on_disk, kept], &[], has_list, &split);
            if on_disk {
                loader.reader.open().await;
            }
            let (scope, steps) = (scope.clone(), steps.clone());
            let mut names: Vec<_> = files.iter().map(|f| (f.name.clone(), f.size)).collect();
            names.push(("the world file".into(), world_size));
            // The app has the world beside it.
            let tally = if cfg!(target_arch = "wasm32") {
                Tally::new(names.into_iter())
            } else {
                Tally::of_own_disk(names.into_iter())
            };
            fetcher = Some(Fetcher::start(
                scope,
                steps,
                places,
                lines,
                (keeper, stash),
                tally,
                (&now, known, split.clone(), ["gap", "way"].map(|k| get(data, k).as_f64()), ["gently", "along"].map(|k| get(data, k).is_truthy())),
            ));
            (files, Some(layout))
        }
        Some(_) => {
            steps.at("waiting for the list of zones");
            let said = JsFuture::from(files).await.map_err(|e| message(&e))?;
            let on_disk = get(&said, "disk").is_truthy();
            let kept = get(&said, "kept").is_truthy();
            loader.keeps_on(kept, get(data, "packs").as_f64());
            if on_disk {
                steps.at("opening the disk");
                loader.reader.open().await;
            }
            now = get(&said, "now").unchecked_into::<Uint32Array>().to_vec();
            has_list = get(&said, "list").is_truthy();
            split = Split::told(shares, get(&said, "owner").unchecked_into::<Uint8Array>().to_vec());
            (files_in(&said), None)
        }
        None => {
            let names: Array = get(data, "zones").unchecked_into();
            let names = names.iter().filter_map(|n| n.as_string());
            let file = |name| KindFile {
                name,
                hash: None,
                size: 0,
            };
            let files: Vec<_> = names.map(file).collect();
            // Online only the world has a file of them.
            let made = &loader.made;
            for f in files.iter().filter(|_| share == 0 && made.is_empty()) {
                let url = format!("./data/{}.traits", f.name);
                said.push((Some(f.name.clone()), ask_for_help(loader, &steps, url, true)));
            }
            if share == 0 && !made.is_empty() {
                let url = crate::params::beside(made, crate::params::WORLD, "traits");
                said.push((None, ask_for_help(loader, &steps, url, true)));
            }
            let side = get(data, "copies").as_f64().unwrap_or(1.0) as i32;
            let layout = layout::shuffled(side, files.len() as u32);
            now = (0..files.len() as u32).collect();
            (files, (share == 0).then_some(layout))
        }
    };
    let (kinds, given) = (Array::new(), Array::new());
    let names: Array = files.iter().map(|f| JsValue::from_str(&f.name)).collect();
    if share == 0 {
        if world.is_some() {
            steps.tell("parts", true.into());
        }
        steps.tell("kinds", names.clone().into());
        let near = near.as_deref().unwrap_or(&now);
        steps.tell("first", Uint32Array::from(near).into());
    }
    // The drawing worker says where the camera is once the first zones are open. Until then none of them closes.
    let closing = Closing::new(files.len(), shares, ROOM[0] as u64, now.clone());
    loader.closing.replace(closing);
    loader.split.replace(split.clone());
    loader.jobs.has_open(0); // another one may have been here before
    loader.in_pieces.set(world.is_some());
    loader.all.replace(files);
    for kind in now.into_iter().map(|k| k as usize) {
        if split.of(kind) == share {
            match loader.open_kind(kind).await {
                Ok((opened, facts)) => {
                    kinds.push(&opened);
                    given.push(&facts);
                }
                // The list says enough of it. Its far shape stands there until its file can be had.
                Err(e) if has_list => loader.is_missing(kind, e),
                Err(e) => return Err(e),
            }
        }
    }
    let traits = match share {
        0 => traits_of(said).await.into(),
        _ => JsValue::NULL,
    };
    steps.at("ready");
    // Empty from all but the first worker.
    let layout = to_message(|out| layout.iter().for_each(|l| l.pack(out)));
    given.push(&layout.buffer());
    let briefs = briefs.map(|b| Uint8Array::from(&b[..]));
    let answer = obj(&[
        ("kinds", kinds.into()),
        ("layout", layout.into()),
        ("briefs", briefs.into()),
        ("names", names.into()),
        ("owner", Uint8Array::from(split.owner()).into()),
        ("traits", traits),
    ]);
    Ok((answer.into(), given, fetcher))
}

/// `share` of `shares` says which of the zones are this worker's. `line` is its way to the first
/// worker; the first one has the other ends of all of them, in `lines`.
///
/// Sends `{started}` at once, and later `{kinds: [{kind, name, facts, codes}], layout, briefs, traits}` or
/// `{error}`; the layout is empty from all but the first worker, and the traits come only from that one. `kinds` is the one at the start if
/// there are `briefs`, the bytes of `name.kinds`, and else all. The others come one by one as `{kinds}`,
/// those near the player first. After that each message
/// `[turn, ticket, kind, what, tiles, near, rank]` is answered with `[turn, ticket, bytes, is_map, ms]`,
/// where `ms` is how long this worker has worked on answers since the last one, or without `bytes` if the file
/// is broken there. That can take as long as the download of a piece,
/// and answers come in any order; the least `rank` is fetched first. `what` is a group if `tiles`
/// is 0, and otherwise the first of so many texture tiles. If `near` isn't 0, it is the near pages
/// of that group which are wanted, with a bit for each page that has one; for tiles 1 asks for BC7. With `SOLID` for
/// `tiles`, `what` is what `Zone::solid` takes, and with `MAP` it is a field.
///
/// What `near_out` makes says which zones stay open whatever happens. `[turn, ticket]` says that nobody waits
/// for that answer any more; it may still come.
///
/// The others may end when there is little to do (`rest`). `{may_rest: true}` asks the first one whether they can,
/// and `{may_rest}` is its answer. `{ended: open}` says that they have, and `{gone, open, why}` that one has died:
/// the first one does its work then. `{line, share}` brings the way to one that
/// starts again. Once it is there it gets `{known: open}` from the page, before any question: it has its kinds back,
/// opens those of the list without a word, and tells the fetcher (`says::HERE`).
///
/// `[turn, ticket, rank]` is the new rank of a question that was asked earlier.
/// `{late: [turn, ticket, ..]}` are questions that have been open for long: see `Loader::tell_late`.
/// The first worker also takes `{stuck: [count, seconds]}` for the page's report, and what `eye_out` makes, and sends six numbers now and then while
/// something comes: bytes a second, bytes missing of the coarse looks, 1 if nothing at all is
/// missing, seconds until an answer begins, bytes missing of all that comes by itself, and how many
/// zones right beside the camera aren't open yet.
pub async fn start(data: &JsValue) {
    let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
    let _ = scope.post_message(&obj(&[("started", true.into())]));
    // Until the zones are open nobody asks for anything else.
    let own = scope.clone();
    let lives = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        if e.data() == ALIVE {
            let _ = own.post_message(&ALIVE.into());
        }
    });
    scope.set_onmessage(Some(lives.as_ref().unchecked_ref()));
    on_breath(say_alive);
    let mut lines: Vec<MessagePort> = Vec::new();
    let line = match get(data, "line").dyn_into::<MessagePort>() {
        Ok(port) => port,
        Err(_) => {
            let own = MessageChannel::new().expect_throw("a browser with workers has channels");
            lines.push(own.port1());
            own.port2()
        }
    };
    if let Ok(more) = get(data, "lines").dyn_into::<Array>() {
        lines.extend(more.iter().map(|p| p.unchecked_into::<MessagePort>()));
    }
    let share = get(data, "share").as_f64().unwrap_or(0.0) as usize;
    let loader = Rc::new_cyclic(|me| Loader {
        me: me.clone(),
        scope: scope.clone(),
        steps: Steps::new(get(data, "steps"), share),
        made: get(data, "made").as_string().unwrap_or_default(),
        all: RefCell::default(),
        closing: RefCell::default(),
        in_pieces: Cell::default(),
        packs: Cell::new(PACKS),
        stands: get(data, "stands").is_truthy(),
        dense: get(data, "dense").as_f64().unwrap_or(0.0) as f32,
        ends: get(data, "ends").as_f64().unwrap_or(1.0) as f32,
        to_open: RefCell::default(),
        bare: RefCell::default(),
        bare_ones: RefCell::default(),
        has_begun: Cell::default(),
        opening: Cell::default(),
        moved: RefCell::default(),
        missing: RefCell::default(),
        shut: RefCell::default(),
        zones: RefCell::default(),
        waiting: RefCell::default(),
        reader: Rc::default(),
        jobs: Jobs::new(data),
        line,
        files: RefCell::default(),
        asked: RefCell::default(),
        used: RefCell::default(),
        tended: Cell::default(),
        split: RefCell::new(Split::even(1)),
        others: Cell::default(),
        hands: RefCell::default(),
    });
    LINE.set(Some(loader.line.clone()));
    let l = loader.clone();
    // The list of files may come before anybody waits for it, so it is waited for first.
    let files = Promise::new(&mut |go, _| drop(loader.files.borrow_mut().replace(go)));
    hear(&loader.line, move |said| l.hear_line(said));
    loader.hear_jobs();
    let (answer, given, fetcher) = match open(&loader, data, lines, files).await {
        Ok(all) => all,
        Err(e) => {
            let _ = scope.post_message(&obj(&[("error", e.into())]));
            return;
        }
    };
    loader.hands.replace(fetcher.as_ref().map(|f| f.hands.clone()));
    let (l, first) = (loader.clone(), loader.clone());
    let save = Closure::<dyn FnMut()>::new(move || l.tend()).into_js_value();
    let _ =
        scope.set_interval_with_callback_and_timeout_and_arguments_0(save.unchecked_ref(), TEND_MS);
    let own = scope.clone();
    let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        if e.data() == ALIVE {
            let _ = own.post_message(&ALIVE.into());
            return;
        }
        if let Some((room, near)) = near_in(&e.data()) {
            return loader.closing.borrow_mut().look_from(room, near);
        }
        // Each message is known by its own form. Zones that are opened without a world have no fetcher, and
        // what is said to one means nothing there: it must never be taken for a question.
        if let Some((eye, speed, stage, still, shown)) = eye_in(&e.data()) {
            if let Some(fetcher) = &fetcher {
                fetcher.look_from(eye, speed, stage, still, &shown);
            }
            return;
        }
        if let Some(ask) = e.data().dyn_ref::<Array>() {
            return match ask.length() {
                2 => loader.forget(question(ask)),
                3 => loader.sooner(question(ask), &ask.get(2)),
                _ => loader.hear_ask(ask),
            };
        }
        #[cfg(target_arch = "wasm32")]
        if crate::opens::hear(&e.data()) {
            return;
        }
        let said = |name| get(&e.data(), name);
        if !said("stuck").is_undefined() {
            return loader.steps.tell("stuck", said("stuck"));
        }
        if let Ok(late) = said("late").dyn_into::<Uint32Array>() {
            return loader.tell_late(&late.to_vec());
        }
        let list = |name| said(name).dyn_into::<Uint32Array>().ok().map(|l| l.to_vec());
        if let Some(all) = list("seek") {
            return loader.seek(&all);
        }
        if let Some(open) = list("known") {
            return loader.is_here_again(&open);
        }
        let Some(fetcher) = &fetcher else { return };
        let number = |name| said(name).as_f64().map(|n| n as usize);
        if said("may_rest").is_truthy() {
            let may = obj(&[("may_rest", fetcher.may_rest().into())]);
            let _ = own.post_message(&may);
        } else if let Some(open) = list("ended") {
            loader.does_all(&open);
            fetcher.does_all(&open);
        } else if let Some(gone) = number("gone") {
            let open = list("open").unwrap_or_default();
            loader.does_for(gone, &open);
            fetcher.does_for(gone, &open);
            loader.steps.tell("replaced", said("why"));
        } else if let Some(share) = number("share") {
            fetcher.has_way(share, said("line").unchecked_into());
        }
    });
    scope.set_onmessage(Some(on_message.as_ref().unchecked_ref()));
    on_message.forget(); // lives as long as the worker
    let _ = scope.post_message_with_transfer(&answer, &given);
    first.has_begun.set(true);
    first.open_all();
    if share == 0 {
        store::tidy(&[]).await; // nobody waits for that
    }
}
