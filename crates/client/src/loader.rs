//! The workers that load zones. They fetch and unpack; the drawing worker only ever gets
//! pages and tiles that can go straight to the graphics card. Each worker has some of the zones
//! for itself, so that they needn't share memory.
//!
//! Of a zone's file only the front comes at the start, with the zone's coarse look behind it. The
//! rest comes in pieces: `fetcher` in the first of these workers gets them for all and writes them
//! to disk, `order` says in which order, and `kept` has them. A question that needs a piece that
//! isn't there yet waits here for it, while others are answered.
//!
//! Where a zone has no `.tables` file that fits, this worker works them out from its pages, which it
//! then loads first, one after another. Without a world file nobody knows which version of a zone is
//! meant: then its whole file is fetched at once (`store.rs`).

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::{Rc, Weak};

use format::{Root, Shard};
use gpu::js::{get, message, now_ms, obj};
use js_sys::{Array, Float64Array, Function, Promise, Uint8Array, Uint32Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, future_to_promise, spawn_local};
use web_sys::{
    DedicatedWorkerGlobalScope, MessageChannel, MessageEvent, MessagePort,
    ReadableStreamDefaultReader, Response,
};

use crate::fetcher::{Fetcher, eye_in, pieces_out, says, tells};
use crate::kept::{FRONT, Keeper, Kept, Reader, TABLES, sealed, unsealed};
use crate::layout::{self, KindFile, Layout};
use crate::links::Making;
use crate::order::Cutter;
use crate::openings::{Openings, ROOM};
use crate::packed::{message_of, to_message};
use crate::pieces::{Ask, Pieces, unpacked, unpacked_words};
use crate::steps::{self, Steps, Watch, let_go, part_in, within};
use crate::store::{self, Hash};
use crate::tally::Tally;
use crate::zone::{Body, Facts, Unpacker, Zone};

/// In place of a number of tiles: asks for solid shapes.
pub const SOLID: u32 = u32::MAX;
/// In place of a number of tiles: asks for the map of a field, cut into the card's blocks.
pub const MAP: u32 = u32::MAX - 1;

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
/// So often may a file come from its start in one download.
const STARTS: usize = 3;

/// The fetcher hears of the bytes that a worker loads itself each time it's so many.
const TELL_BYTES: f64 = 1e6;

thread_local! {
    /// To the fetcher.
    static LINE: RefCell<Option<MessagePort>> = const { RefCell::new(None) };
    /// While the visit has downloaded too much: all that wait until it may go on.
    static STOPPED: RefCell<Option<Vec<Function>>> = const { RefCell::new(None) };
}

fn is_stopped() -> bool {
    STOPPED.with_borrow(Option::is_some)
}

fn set_stopped(stopped: bool) {
    let waiting = STOPPED.replace(stopped.then(Vec::new));
    for go in waiting.into_iter().flatten() {
        let _ = go.call0(&JsValue::NULL);
    }
}

/// Waits as long as nothing may be loaded.
async fn may_load() {
    while is_stopped() {
        let go = Promise::new(&mut |go, _| {
            STOPPED.with_borrow_mut(|all| all.iter_mut().for_each(|all| all.push(go.clone())));
        });
        let _ = JsFuture::from(go).await;
    }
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

/// `bytes` at an address that records can start at.
fn aligned(bytes: &[u8]) -> Vec<u32> {
    let mut words = vec![0u32; bytes.len().div_ceil(4)];
    bytemuck::cast_slice_mut(&mut words)[..bytes.len()].copy_from_slice(bytes);
    words
}

/// The front of a zone's file, and its coarse look behind it.
struct Front<'a> {
    steps: &'a Steps,
    bytes: Vec<u8>,
    /// Bytes of the front, and of all that is wanted.
    sizes: Option<[u64; 2]>,
}

impl Front<'_> {
    fn look(&mut self) -> Result<(), format::Error> {
        if self.sizes.is_some() || self.bytes.len() < 16 {
            return Ok(());
        }
        let root = Root::len_from_prefix(&self.bytes)?;
        let Some(root) = self.bytes.get(..root) else {
            return Ok(());
        };
        let root = aligned(root);
        let root = Root::parse(bytemuck::cast_slice(&root))?;
        let front = root.front_len();
        let Some(bytes) = self.bytes.get(..front as usize) else {
            return Ok(());
        };
        let words = aligned(bytes);
        let shard = Shard::parse_front(&bytemuck::cast_slice(&words)[..bytes.len()])?;
        let end = Pieces::of(&shard).map_or(front, |p| p.first_end(front));
        let whole = shard.root.header.file_len.get();
        self.sizes = Some([front, end]);
        self.steps.tell("size", (whole as f64).into());
        Ok(())
    }
}

impl Sink for Front<'_> {
    fn size(&self) -> u64 {
        self.bytes.len() as u64
    }
    fn start_over(&mut self, _: Option<u64>) -> Result<(), String> {
        (self.bytes, self.sizes) = (Vec::new(), None);
        Ok(())
    }
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String> {
        self.bytes.add(bytes)?;
        self.look().map_err(|e| e.to_string())
    }
    fn only_start(&self) -> bool {
        true
    }
    fn is_enough(&self) -> bool {
        self.sizes.is_some_and(|s| self.size() >= s[1])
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
    kept: &Rc<Kept>,
) -> Result<Vec<u8>, String> {
    let front = kept.front();
    let words = aligned(&front);
    let shard = Shard::parse_front(&bytemuck::cast_slice(&words)[..front.len()]);
    let shard = shard.map_err(|e| e.to_string())?;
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
    Ok(links.to_bytes(&shard.root.header.root_hash))
}

/// Loads a file, and goes on where it stopped if the connection breaks. Returns which version
/// of the file it is, as `steps::version` has it.
async fn fetch(
    scope: &DedicatedWorkerGlobalScope,
    url: &str,
    steps: &Steps,
    file: &mut dyn Sink,
) -> Result<Option<String>, String> {
    let (mut version, mut tries, mut early) = (None, 0, 0);
    let (mut again, mut starts) = (false, 1);
    loop {
        let before = file.size();
        let limits = EARLY_MS
            .get(early)
            .copied()
            .unwrap_or([2 * QUIET_MS, QUIET_MS]);
        may_load().await;
        let (old, state) = (starts, (&mut version, &mut starts));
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
            Ok(()) => return Ok(version),
            Err(Broken::ForGood(e)) => return Err(e),
            Err(Broken::Stopped) => continue,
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

/// Adds the rest of a file to what is there of it. Changes which version that is, and how often it
/// came from its start.
async fn fetch_on(
    scope: &DedicatedWorkerGlobalScope,
    url: &str,
    steps: &Steps,
    file: &mut dyn Sink,
    (version, starts): (&mut Option<String>, &mut usize),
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
    let ask = match &*version {
        // Asked for a part, no server packs the file for the way.
        _ if file.size() == 0 && file.only_start() => {
            obj(&[("headers", obj(&[("Range", "bytes=0-".into())]).into())])
        }
        _ if file.size() == 0 => obj(&[]),
        // Without a version, what is there came with an earlier visit: `Filling::done` checks
        // whether it all fits together.
        version => {
            let headers = obj(&[("Range", format!("bytes={}-", file.size()).into())]);
            if let Some(v) = version {
                gpu::js::set(&headers, "If-Range", &v.as_str().into());
            }
            obj(&[("headers", headers.into())])
        }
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
        start_over(file, url, starts, None)?;
        return Err(Broken::Now("there is more of it here than there".into()));
    }
    if !response.ok() {
        let text = format!("{url}: {STATUS}{status}");
        let passing = status >= 500 || status == 429;
        return Err(if passing {
            Broken::Now(text)
        } else {
            Broken::ForGood(text)
        });
    }
    let head = |name| response.headers().get(name).ok().flatten();
    // Anything but a part is the whole file, perhaps a newer one.
    if status != 206 || version.is_none() {
        *version = steps::version(head("etag"), head("last-modified"));
    }
    let size = head("content-length").filter(|_| head("content-encoding").is_none());
    let mut size: Option<u64> = size.and_then(|s| s.parse().ok());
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
    } else {
        size = None;
    }
    let Some(body) = response.body() else {
        return Ok(());
    };
    let reader: ReadableStreamDefaultReader = body.get_reader().unchecked_into();
    watch.reads(&reader, quiet);
    let mut told = 0.0;
    loop {
        let part = JsFuture::from(reader.read()).await.map_err(failed)?;
        if let Some(why) = ended() {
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
        file.add(&bytes).map_err(Broken::ForGood)?;
        if file.is_enough() {
            return Ok(());
        }
        if is_stopped() {
            return Err(Broken::Stopped);
        }
        let time = now_ms();
        if time - told >= TELL_MS && !file.is_aside() {
            told = time;
            steps.tell("bytes", (file.size() as f64).into());
        }
    }
}

/// The whole address, as the browser's own list of files has it.
fn response_url(scope: &DedicatedWorkerGlobalScope, url: &str) -> String {
    let base = scope.location().href();
    web_sys::Url::new_with_base(url, &base).map_or(url.into(), |u| u.href())
}

/// The `.tables` of a zone, on their way beside its front.
#[derive(Default)]
struct Tables(Vec<u8>);

impl Sink for Tables {
    fn size(&self) -> u64 {
        self.0.len() as u64
    }
    fn start_over(&mut self, size: Option<u64>) -> Result<(), String> {
        self.0.start_over(size)
    }
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String> {
        self.0.add(bytes)
    }
    fn is_kept_elsewhere(&self) -> bool {
        true
    }
    fn is_aside(&self) -> bool {
        true
    }
    fn is_help(&self) -> bool {
        true
    }
}

/// How many bytes of zones one worker may keep open, and the kinds that it never closes.
pub fn near_out(room: u32, kinds: &[u32]) -> JsValue {
    let all: Vec<u32> = std::iter::once(room).chain(kinds.iter().copied()).collect();
    Uint32Array::from(&all[..]).into()
}

/// None if the message is something else.
fn near_in(data: &JsValue) -> Option<(u64, Vec<u32>)> {
    let mut all = data.dyn_ref::<Uint32Array>()?.to_vec();
    let room = all.first().copied()?;
    Some((room as u64, all.split_off(1)))
}

/// Begins to load what the `tables` program wrote for a zone. Null if there is no such file.
fn ask_for_tables(scope: &DedicatedWorkerGlobalScope, steps: &Steps, name: &str) -> Promise {
    let (scope, steps) = (scope.clone(), steps.clone());
    let url = format!("./data/{name}.tables");
    future_to_promise(async move {
        let mut file = Tables::default();
        match fetch(&scope, &url, &steps, &mut file).await {
            Ok(_) => Ok(Uint8Array::from(&file.0[..]).into()),
            Err(e) if e.ends_with(&format!("{STATUS}404")) => Ok(JsValue::NULL),
            Err(e) => Err(e.into()),
        }
    })
}

async fn tables(asked: Promise) -> Result<Option<Vec<u8>>, String> {
    let said = JsFuture::from(asked).await.map_err(|e| message(&e))?;
    Ok(said.dyn_ref::<Uint8Array>().map(Uint8Array::to_vec))
}

struct Held {
    zone: Zone,
    /// None: the whole file is here.
    kept: Option<Rc<Kept>>,
    /// What it takes of this worker's memory, about.
    bytes: u64,
}

struct Opened {
    held: Held,
    facts: Facts,
    codes: Vec<String>,
    /// Bytes that it took, how many the whole file has, and whether they were here already.
    bytes: u64,
    size: u64,
    cached: bool,
    /// See `steps::version`.
    version: Option<String>,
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
    let url = format!("./data/{name}.wshard");
    // From an earlier visit.
    let old = unsealed(FRONT, on_disk).and_then(|front| {
        let words = aligned(&front);
        let shard = Shard::parse_front(&bytemuck::cast_slice(&words)[..front.len()]).ok()?;
        let pieces = Pieces::of(&shard).ok()?;
        let head = &shard.root.header;
        let size = head.file_len.get();
        (head.root_hash == *hash).then_some((front, pieces, size))
    });
    let old_tables = unsealed(TABLES, on_disk);
    let ask_now = old_tables
        .is_none()
        .then(|| ask_for_tables(scope, steps, name));
    let cached = old.is_some();
    let (kept, bytes, version) = match old {
        Some((front, pieces, size)) => {
            let kept = Kept::new(kind, reader.clone(), pieces, size, &front);
            let mut bytes = front.len() as u64;
            for (&number, &(at, len)) in there.iter().filter(|p| *p.0 < FRONT) {
                kept.place(number, Some(at));
                let first = kept
                    .pieces
                    .list
                    .get(number as usize)
                    .is_some_and(|p| p.first);
                bytes += if first { len as u64 } else { 0 };
            }
            (kept, bytes, None)
        }
        None => {
            let mut file = Front {
                steps,
                bytes: Vec::new(),
                sizes: None,
            };
            steps.at(&format!("loading the front of {name}"));
            let version = fetch(scope, &url, steps, &mut file).await?;
            let [front, _] = file.sizes.ok_or_else(|| format!("{url} ends too early"))?;
            let (front, came) = file.bytes.split_at(front as usize);
            let words = aligned(front);
            let shard = Shard::parse_front(&bytemuck::cast_slice(&words)[..front.len()]);
            let shard = shard.map_err(|e| format!("{url}: {e}"))?;
            if shard.root.header.root_hash != *hash {
                return Err(changed(&url));
            }
            let size = shard.root.header.file_len.get();
            let kept = Kept::new(kind, reader.clone(), Pieces::of(&shard)?, size, front);
            for (number, part) in sealed(FRONT, front) {
                loader.keep(kind, number, &part);
            }
            for (i, p) in (0..).zip(&kept.pieces.list) {
                let at = (p.at - front.len() as u64) as usize;
                let Some(piece) = came.get(at..at + p.len as usize) else {
                    break;
                };
                // A damaged one is found when it is read, and fetched again.
                loader.keep(kind, i, piece);
                loader.remember(kind, i, piece.to_vec());
            }
            (kept, file.bytes.len() as u64, version)
        }
    };
    let kept = Rc::new(kept);
    let links = Cell::new(0);
    let open = |tables: &[u8]| {
        let tables = unpacked(tables.to_vec())?;
        links.set(tables.len() as u64);
        Zone::open(
            Box::new(kept.clone()),
            Some(&tables),
            loader.unpacker.clone(),
        )
    };
    let mut opened = old_tables.and_then(|t| open(&t).ok());
    if opened.is_none() {
        let asked = ask_now.unwrap_or_else(|| ask_for_tables(scope, steps, name));
        steps.at(&format!("loading the tables of {name}"));
        // They may be missing, or belong to another version of the file or of this page.
        let came = tables(asked)
            .await
            .and_then(|t| t.ok_or("there are none".into()));
        let fits = came.and_then(|t| Ok((open(&t)?, t)));
        let (all, tables) = match fits {
            Ok(all) => all,
            Err(e) => {
                web_sys::console::warn_1(&format!("the tables of {url}: {e}").into());
                steps.at(&format!("working out the tables of {name}"));
                let tables = make_tables(loader, steps, kind, &url, &kept).await;
                let tables = tables.map_err(|e| format!("{url}: {e}"))?;
                (open(&tables).map_err(|e| format!("{url}: {e}"))?, tables)
            }
        };
        for (number, part) in sealed(TABLES, &tables) {
            loader.keep(kind, number, &part);
        }
        opened = Some(all);
    }
    kept.is_open();
    let (zone, facts, codes) = opened.ok_or("no tables")?;
    Ok(Opened {
        size: kept.size(),
        held: Held {
            bytes: zone.shard().root.front_len() + links.get(),
            zone,
            kept: Some(kept),
        },
        facts,
        codes,
        bytes,
        cached,
        version,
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
    let url = format!("./data/{name}.wshard");
    let (scope, unpacker) = (&loader.scope, loader.unpacker.clone());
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
    let tables = tables(ask_for_tables(scope, steps, name)).await;
    let tables = tables.ok().flatten();
    let tables = tables.and_then(|t| unpacked(t).ok());
    steps.at(&format!("unpacking {name}"));
    let zone = Zone::open(body, tables.as_deref(), unpacker);
    let (zone, facts, codes) = zone.map_err(|e| format!("{url}: {e}"))?;
    Ok(Opened {
        held: Held {
            bytes: zone.shard().root.front_len() + tables.map_or(0, |t| t.len() as u64),
            zone,
            kept: None,
        },
        size: bytes,
        facts,
        codes,
        bytes,
        cached,
        version: None,
    })
}

/// A question that waits for pieces of the file.
struct Waiting {
    ask: Array,
    kind: usize,
    missing: Vec<usize>,
}

/// By number of a piece: its place on disk, and how long it is.
type Places = HashMap<u32, (u64, u32)>;

/// One loading worker.
struct Loader {
    me: Weak<Loader>,
    scope: DedicatedWorkerGlobalScope,
    steps: Steps,
    /// All files of the world.
    kinds: RefCell<Vec<KindFile>>,
    /// A world file vouches for them, so they come in pieces.
    in_pieces: Cell<bool>,
    /// Those that are open. `openings` says which.
    zones: RefCell<HashMap<usize, Held>>,
    openings: RefCell<Openings>,
    /// Questions about zones that aren't open, and whether one is being opened.
    shut: RefCell<Vec<Array>>,
    is_opening: Cell<bool>,
    waiting: RefCell<Vec<Waiting>>,
    reader: Rc<Reader>,
    unpacker: Rc<RefCell<Unpacker>>,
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

    fn remember(&self, kind: usize, piece: u32, bytes: Vec<u8>) {
        let gone = self.reader.remember((kind as u32, piece), bytes);
        let zones = self.zones.borrow();
        for (kind, piece) in gone {
            let (kind, piece) = (kind as usize, piece as usize);
            let zone = zones.get(&kind);
            let kept = zone.and_then(|z| z.kept.as_ref());
            if kept.is_some_and(|k| !k.has(piece)) {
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
            let zone = zones.get(&kind);
            zone.and_then(|z| z.kept.clone())
        };
        match n(0) as u32 {
            tells::CAME => {
                let (kind, pieces) = (n(1), list(2));
                let Some(kept) = kept(kind) else {
                    return;
                };
                let bytes = said.get(5).unchecked_into::<Uint8Array>().to_vec();
                let mut from = 0;
                for ((&piece, at), len) in pieces.iter().zip(places(3)).zip(list(4)) {
                    if let Some(at) = place(at) {
                        kept.place(piece, Some(at));
                        continue;
                    }
                    let to = from + len as usize;
                    if let Some(bytes) = bytes.get(from..to) {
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
            tells::STOPPED => set_stopped(n(1) == 1),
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

    fn hear_ask(&self, ask: &Array) {
        let n = |i| ask.get(i).as_f64().unwrap_or(0.0) as u32;
        let (kind, what) = (n(2) as usize, n(3));
        let wants = match (n(4), n(5)) {
            (0, 0) => Ask::Group(what),
            (0, near) => Ask::Near(what, near),
            (SOLID, _) => Ask::Solid(what),
            (tiles, _) => Ask::Tiles(what, tiles),
        };
        let mut zones = self.zones.borrow_mut();
        let Some(Held { zone, kept, .. }) = zones.get_mut(&kind) else {
            return self.open_for(ask);
        };
        self.openings.borrow_mut().used(kind as u32);
        if n(4) == MAP {
            // It lies in the front, so it is always here.
            let map = zone.map(what);
            let bytes = map.map(|m| message_of(m.bytes(), |out| m.pack(out)));
            return self.send(ask, bytes);
        }
        let wait = |missing| {
            let ask = ask.clone();
            self.waiting
                .borrow_mut()
                .push(Waiting { ask, kind, missing });
        };
        if let Some(kept) = kept {
            let needs = match kept.pieces.needs(zone.shard(), &wants) {
                Ok(needs) => needs,
                Err(e) => return self.answer(ask, Err(e)),
            };
            let missing: Vec<usize> = needs.iter().copied().filter(|&p| !kept.has(p)).collect();
            if !missing.is_empty() {
                let rank = ask.get(6).as_f64().unwrap_or(0.0);
                self.tell_line(says::WANT, kind, Some(rank), &missing);
                return wait(missing);
            }
            let mut used = self.used.borrow_mut();
            used.extend(needs.into_iter().map(|p| (kind, p)));
            kept.nothing_read();
        }
        let bytes = match wants {
            Ask::Group(group) => zone.answer(group),
            Ask::Near(group, which) => zone.near_pages(group, which),
            Ask::Tiles(first, count) => zone.tiles(first, count),
            Ask::Solid(what) => zone.solid(what),
        };
        let wrong = kept.as_ref().filter(|_| bytes.is_err());
        if let Some((piece, place)) = wrong.and_then(|k| k.was_wrong()) {
            // The fetcher finds out whether it only moved, and gives it up after a few times.
            let place = place.map_or(-1.0, |p| p as f64);
            let (kind_, piece_) = ((kind as u32).into(), (piece as u32).into());
            let say = Array::of4(&says::DAMAGED.into(), &kind_, &piece_, &place.into());
            let _ = self.line.post_message(&say);
            self.tell_line(says::WANT, kind, Some(0.0), &[piece]);
            return wait(vec![piece]);
        }
        self.answer(ask, bytes);
    }

    /// Closes what was unused longest until there is room for a zone. One that somebody waits for
    /// stays.
    fn make_room(&self, coming: usize) {
        let waits = |kind: u32| {
            let waiting = self.waiting.borrow();
            waiting.iter().any(|w| w.kind == kind as usize)
        };
        let next = || self.openings.borrow_mut().to_close(coming as u32, waits);
        while let Some(kind) = next() {
            self.zones.borrow_mut().remove(&(kind as usize));
        }
    }

    fn is_open(&self, kind: usize, zone: Held, began: f64) {
        // Without a hash it can't be found on disk again, so it stays.
        if self.kinds.borrow()[kind].hash.is_some() {
            let mut openings = self.openings.borrow_mut();
            openings.opened(kind as u32, zone.bytes, began, now_ms());
        }
        self.zones.borrow_mut().insert(kind, zone);
    }

    /// Opens the zone that this question is about, and answers it then.
    fn open_for(&self, ask: &Array) {
        let kind = ask.get(2).as_f64().unwrap_or(-1.0);
        if !(0.0..self.kinds.borrow().len() as f64).contains(&kind) {
            return self.answer(ask, Err("no such zone".into()));
        }
        self.shut.borrow_mut().push(ask.clone());
        if let (false, Some(me)) = (self.is_opening.replace(true), self.me.upgrade()) {
            spawn_local(async move {
                while let Some(kind) = me.next_shut() {
                    me.open_again(kind).await;
                }
                me.is_opening.set(false);
            });
        }
    }

    /// Zones close to the camera first, and then what is needed soonest.
    fn next_shut(&self) -> Option<usize> {
        let (shut, openings) = (self.shut.borrow(), self.openings.borrow());
        let of = |ask: &Array| {
            let n = |i| ask.get(i).as_f64().unwrap_or(0.0);
            (!openings.is_near(n(2) as u32), n(6), n(2) as usize)
        };
        let first = shut.iter().map(of);
        let first = first.min_by(|a, b| a.0.cmp(&b.0).then(a.1.total_cmp(&b.1)));
        first.map(|f| f.2)
    }

    async fn open_again(&self, kind: usize) {
        let began = now_ms();
        self.make_room(kind);
        let file = self.kinds.borrow()[kind].clone();
        let opened = open_kind(self, kind, &file).await;
        let is_its = |a: &mut Array| a.get(2).as_f64() == Some(kind as f64);
        let asks: Vec<Array> = self.shut.borrow_mut().extract_if(.., is_its).collect();
        match opened {
            Ok(opened) => {
                self.is_open(kind, opened.held, began);
                asks.iter().for_each(|ask| self.hear_ask(ask));
            }
            Err(e) => asks.iter().for_each(|ask| self.answer(ask, Err(e.clone()))),
        }
    }

    fn answer(&self, ask: &Array, bytes: Result<Vec<u8>, String>) {
        self.send(ask, bytes.map(|b| Uint8Array::from(&b[..])));
    }

    /// Gives the bytes away. The last part of an answer says that it is a map.
    fn send(&self, ask: &Array, bytes: Result<Uint8Array, String>) {
        match bytes {
            Ok(bytes) => {
                let answer = Array::of4(&ask.get(0), &ask.get(1), &bytes, &is_map(ask));
                let only = Array::of1(&bytes.buffer());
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

/// Opens the disk for writing, and tells the loading screen if there is none or little of it.
async fn keeper(files: &[KindFile], steps: &Steps) -> Option<Keeper> {
    let hashes: Vec<Hash> = files.iter().map(|f| f.hash.unwrap_or_default()).collect();
    match Keeper::open(&hashes, files.iter().map(|f| f.size).sum()).await {
        Ok((keeper, short)) => {
            if let Some(bytes) = short {
                steps.tell("short", (bytes as f64).into());
            }
            Some(keeper)
        }
        Err(why) => {
            steps.tell("not_kept", why.into());
            None
        }
    }
}

/// The files of the world for the other workers, whether pieces are kept on disk, and the kinds round
/// the place where the flight begins.
fn files_out(files: &[KindFile], disk: bool, near: &[u32]) -> JsValue {
    let names: Array = files.iter().map(|f| JsValue::from_str(&f.name)).collect();
    let hashes = files.iter().flat_map(|f| f.hash.unwrap_or_default());
    let hashes = Uint8Array::from(&hashes.collect::<Vec<u8>>()[..]);
    let hashes = ("hashes", hashes.into());
    let near = ("near", Uint32Array::from(near).into());
    obj(&[("names", names.into()), hashes, ("disk", disk.into()), near]).into()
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

fn hear(port: &MessagePort, mut take: impl FnMut(&JsValue) + 'static) {
    let hear = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| take(&e.data()));
    port.set_onmessage(Some(hear.as_ref().unchecked_ref()));
    hear.forget(); // lives as long as the worker
}

/// Opens one zone.
async fn open_kind(loader: &Loader, kind: usize, file: &KindFile) -> Result<Opened, String> {
    let (steps, name) = (&loader.steps, &file.name);
    steps.about(kind);
    let opened = match file.hash.as_ref().filter(|_| loader.in_pieces.get()) {
        Some(hash) => open_front(loader, steps, kind, name, hash).await?,
        None => open_whole(loader, steps, name, file.hash.as_ref()).await?,
    };
    if file.hash.is_some_and(|h| h != opened.held.zone.hash()) {
        return Err(changed(&format!("./data/{name}.wshard")));
    }
    Ok(opened)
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
    let world = get(data, "world").as_string();
    // The page only says where the camera is once all have opened.
    let mut near = Vec::new();
    let (files, layout) = match &world {
        Some(url) if share == 0 => {
            steps.at("loading the world file");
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
            steps.at("opening the disk");
            let keeper = keeper(&files, &steps).await;
            near = layout.kinds_near([0, 0]);
            let said = files_out(&files, keeper.is_some(), &near);
            for port in &lines[1..] {
                let _ = port.post_message(&said);
            }
            if keeper.is_some() {
                loader.reader.open().await;
            }
            let (scope, steps) = (scope.clone(), steps.clone());
            let mut names: Vec<_> = files.iter().map(|f| (f.name.clone(), f.size)).collect();
            names.push(("the world file".into(), world_size));
            let tally = Tally::new(names.into_iter());
            fetcher = Some(Fetcher::start(scope, steps, places, lines, keeper, tally));
            (files, Some(layout))
        }
        Some(_) => {
            steps.at("waiting for the list of zones");
            let said = JsFuture::from(files).await.map_err(|e| message(&e))?;
            if get(&said, "disk").is_truthy() {
                steps.at("opening the disk");
                loader.reader.open().await;
            }
            near = get(&said, "near").unchecked_into::<Uint32Array>().to_vec();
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
            let side = get(data, "copies").as_f64().unwrap_or(1.0) as i32;
            let layout = layout::shuffled(side, files.len() as u32);
            (files, (share == 0).then_some(layout))
        }
    };
    let (kinds, given) = (Array::new(), Array::new());
    let names: Array = files.iter().map(|f| JsValue::from_str(&f.name)).collect();
    if share == 0 {
        if world.is_some() {
            steps.tell("parts", true.into());
        }
        steps.tell("kinds", names.into());
    }
    let room = ROOM[0] as u64 / shares as u64;
    let mut openings = Openings::new(files.len(), room);
    openings.look_from(room, near);
    loader.openings.replace(openings);
    loader.in_pieces.set(world.is_some());
    loader.kinds.replace(files.clone());
    for (kind, file) in files.iter().enumerate() {
        if kind % shares != share {
            continue;
        }
        let began = now_ms();
        loader.make_room(kind);
        let name = &file.name;
        let url = format!("./data/{name}.wshard");
        let opened = open_kind(loader, kind, file).await?;
        let fetched = [
            ("bytes", (opened.bytes as f64).into()),
            ("size", (opened.size as f64).into()),
            ("cached", opened.cached.into()),
        ];
        steps.tell("fetched", obj(&fetched).into());
        let groups = opened.codes.iter();
        let groups = groups.map(|c| JsValue::from(steps::group_name(c)));
        let shaders = groups.collect::<Array>().into();
        let codes: Array = opened.codes.iter().map(|c| JsValue::from_str(c)).collect();
        let facts = to_message(|out| opened.facts.pack(out));
        given.push(&facts.buffer());
        let fields = [
            ("kind", (kind as u32).into()),
            ("name", name.as_str().into()),
            ("facts", facts.into()),
            ("codes", codes.into()),
        ];
        kinds.push(&obj(&fields));
        // What `keep` was given may not be on disk yet, but it is in memory.
        let pieces = match &opened.held.kept {
            Some(k) => &k.pieces.list[..],
            None => &[],
        };
        let has = |i| opened.held.kept.as_ref().is_some_and(|k| k.has(i));
        let here: Vec<u8> = (0..pieces.len()).map(|i| has(i) as u8).collect();
        let add = Array::of5(
            &says::ADD.into(),
            &(kind as u32).into(),
            &url.as_str().into(),
            &opened.version.into(),
            &pieces_out(pieces),
        );
        add.push(&Uint8Array::from(&here[..]));
        loader.is_open(kind, opened.held, began);
        if world.is_some() {
            let _ = loader.line.post_message(&add);
        }
        steps.tell("opened", obj(&[("shaders", shaders)]).into());
    }
    steps.at("ready");
    // Empty from all but the first worker.
    let layout = to_message(|out| layout.iter().for_each(|l| l.pack(out)));
    given.push(&layout.buffer());
    let answer = obj(&[("kinds", kinds.into()), ("layout", layout.into())]);
    Ok((answer.into(), given, fetcher))
}

/// `share` of `shares` says which of the zones are this worker's. `line` is its way to the first
/// worker; the first one has the other ends of all of them, in `lines`.
///
/// Sends `{started}` at once, and later `{kinds: [{kind, name, facts, codes}], layout}` or
/// `{error}`; the layout is empty from all but the first worker. After that each message
/// `[turn, ticket, kind, what, tiles, near, rank]` is answered with `[turn, ticket, bytes, is_map]`,
/// or without `bytes` if the file is broken there. That can take as long as the download of a piece,
/// and answers come in any order; the least `rank` is fetched first. `what` is a group if `tiles`
/// is 0, and otherwise the first of so many texture tiles. If `near` isn't 0, it is the near pages
/// of that group which are wanted, with a bit for each page that has one. With `SOLID` for
/// `tiles`, `what` is what `Zone::solid` takes, and with `MAP` it is a field.
///
/// What `near_out` makes says which zones stay open whatever happens.
///
/// The first worker also takes what `eye_out` makes, and sends four numbers now and then while
/// something comes: bytes a second, bytes missing of the coarse looks, 1 if nothing at all is
/// missing, and seconds until an answer begins.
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
        kinds: RefCell::default(),
        in_pieces: Cell::default(),
        openings: RefCell::new(Openings::new(0, 0)),
        shut: RefCell::default(),
        is_opening: Cell::new(false),
        zones: RefCell::default(),
        waiting: RefCell::default(),
        reader: Rc::default(),
        unpacker: Rc::default(),
        line,
        files: RefCell::default(),
        asked: RefCell::default(),
        used: RefCell::default(),
        tended: Cell::default(),
    });
    LINE.set(Some(loader.line.clone()));
    let l = loader.clone();
    // The list of files may come before anybody waits for it, so it is waited for first.
    let files = Promise::new(&mut |go, _| drop(loader.files.borrow_mut().replace(go)));
    hear(&loader.line, move |said| l.hear_line(said));
    let (answer, given, fetcher) = match open(&loader, data, lines, files).await {
        Ok(all) => all,
        Err(e) => {
            let _ = scope.post_message(&obj(&[("error", e.into())]));
            return;
        }
    };
    let l = loader.clone();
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
            return loader.openings.borrow_mut().look_from(room, near);
        }
        match (eye_in(&e.data()), &fetcher) {
            (Some((eye, speed)), Some(fetcher)) => fetcher.look_from(eye, speed),
            _ => loader.hear_ask(&e.data().unchecked_into()),
        }
    });
    scope.set_onmessage(Some(on_message.as_ref().unchecked_ref()));
    on_message.forget(); // lives as long as the worker
    let _ = scope.post_message_with_transfer(&answer, &given);
    if get(data, "share").as_f64() == Some(0.0) {
        store::tidy().await; // nobody waits for that
    }
}
