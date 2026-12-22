//! The workers that load zones. They fetch and unpack; the drawing worker only ever gets
//! pages and tiles that can go straight to the graphics card. Each worker has some of the zones
//! for itself, so that they needn't share memory.
//!
//! For now they fetch whole files at once, into the browser's store on disk (`store.rs`).

use std::cell::RefCell;

use gpu::js::{get, message, now_ms, obj};
use js_sys::{Array, Promise, Uint8Array, Uint32Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{
    AbortController, DedicatedWorkerGlobalScope, MessageEvent, MessagePort,
    ReadableStreamDefaultReader, Response,
};

use crate::layout::{self, KindFile};
use crate::steps::{self, LATE, Steps, late, race, within};
use crate::store;
use crate::zone::Zone;

/// In place of a number of tiles: asks for solid shapes.
pub const SOLID: u32 = u32::MAX;

/// Between two words to the loading screen about the same file, in milliseconds.
const TELL_MS: f64 = 50.0;
/// Before each new try of a download that broke off. After the last one only the player can go on.
const PAUSES: [i32; 3] = [1_000, 2_000, 4_000];
/// A download that brings nothing for this long has broken off, whatever the browser says. It's
/// noticed after twice that at the latest.
const QUIET_MS: i32 = 15_000;

enum Broken {
    /// Trying again may help.
    Now(String),
    ForGood(String),
}

/// Where a download goes.
pub trait Sink {
    /// Bytes so far.
    fn size(&self) -> u64;
    /// What came so far belongs to an older version. `size` is how long the new one will be.
    fn start_over(&mut self, size: Option<u64>) -> Result<(), String>;
    fn add(&mut self, bytes: &Uint8Array) -> Result<(), String>;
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
        Ok(())
    }
}

/// Loads a file, and goes on where it stopped if the connection breaks.
async fn fetch(
    scope: &DedicatedWorkerGlobalScope,
    url: &str,
    steps: &Steps,
    file: &mut dyn Sink,
) -> Result<(), String> {
    let (mut version, mut tries) = (None, 0);
    loop {
        let before = file.size();
        let why = match fetch_on(scope, url, steps, file, &mut version).await {
            Ok(()) => return Ok(()),
            Err(Broken::ForGood(e)) => return Err(e),
            Err(Broken::Now(e)) => format!("{url}: {e}"),
        };
        if file.size() > before {
            tries = 0;
        }
        let pause = PAUSES.get(tries).copied().unwrap_or(0);
        if pause == 0 && !steps.watched() {
            return Err(why);
        }
        let broken = [("why", why.into()), ("wait", pause.into())];
        steps.tell("broken", obj(&broken).into());
        steps.pause(pause).await;
        tries = if pause == 0 { 0 } else { tries + 1 };
    }
}

/// Adds the rest of a file to what is there of it.
async fn fetch_on(
    scope: &DedicatedWorkerGlobalScope,
    url: &str,
    steps: &Steps,
    file: &mut dyn Sink,
    version: &mut Option<String>,
) -> Result<(), Broken> {
    let stop = AbortController::new().map_err(|e| Broken::ForGood(message(&e)))?;
    let done = fetch_until(scope, url, steps, file, version, &stop).await;
    if done.is_err() {
        // Otherwise a request that nobody waits for any more would keep its connection.
        stop.abort();
    }
    done
}

async fn fetch_until(
    scope: &DedicatedWorkerGlobalScope,
    url: &str,
    steps: &Steps,
    file: &mut dyn Sink,
    version: &mut Option<String>,
    stop: &AbortController,
) -> Result<(), Broken> {
    let now = |e: JsValue| Broken::Now(message(&e));
    let ask = match &*version {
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
    gpu::js::set(&ask, "signal", &stop.signal());
    let again = steps.again();
    let response = scope.fetch_with_str_and_init(url, ask.unchecked_ref());
    let response = race(&[response, again.clone(), late(2 * QUIET_MS)]).await;
    let response = response.map_err(now)?;
    if response == LATE {
        let text = format!("no answer for {} s", 2 * QUIET_MS / 1000);
        return Err(Broken::Now(text));
    }
    let response = response.dyn_into::<Response>();
    let response = response.map_err(|_| Broken::Now("asked again".into()))?;
    let status = response.status();
    if status == 416 {
        file.start_over(None).map_err(Broken::ForGood)?;
        return Err(Broken::Now("there is more of it here than there".into()));
    }
    if !response.ok() {
        let text = format!("{url}: status {status}");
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
    if status != 206 {
        let size = head("content-length").and_then(|s| s.parse().ok());
        file.start_over(size).map_err(Broken::ForGood)?;
    }
    let Some(body) = response.body() else {
        return Ok(());
    };
    let reader: ReadableStreamDefaultReader = body.get_reader().unchecked_into();
    let (mut told, mut heard) = (0.0, now_ms());
    let mut limit = late(QUIET_MS);
    loop {
        let read = reader.read();
        let part = loop {
            let part = race(&[read.clone(), again.clone(), limit.clone()]).await;
            let part = part.map_err(now)?;
            if part != LATE {
                break part;
            }
            let quiet = now_ms() - heard;
            if quiet >= QUIET_MS as f64 {
                let text = format!("nothing came for {:.0} s", quiet / 1000.0);
                return Err(Broken::Now(text));
            }
            limit = late(QUIET_MS);
        };
        if part.is_string() {
            return Err(Broken::Now("asked again".into()));
        }
        heard = now_ms();
        let Ok(bytes) = get(&part, "value").dyn_into::<Uint8Array>() else {
            return Ok(());
        };
        file.add(&bytes).map_err(Broken::ForGood)?;
        let time = now_ms();
        if time - told >= TELL_MS {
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

/// What the `tables` program wrote for a zone. Without it the page works that out itself.
async fn tables(scope: &DedicatedWorkerGlobalScope, name: &str) -> Option<Vec<u8>> {
    let asked = scope.fetch_with_str(&format!("./data/{name}.tables"));
    let response = within(&asked, 2 * QUIET_MS).await.ok()??;
    let response: Response = response.dyn_into().ok()?;
    if !response.ok() {
        return None;
    }
    let body = within(&response.array_buffer().ok()?, 2 * QUIET_MS).await;
    let body = body.ok()??;
    Some(Uint8Array::new(&body).to_vec())
}

/// The first loader tells the others which files there are, so that only one of them has to load
/// the world file.
fn tell_files(others: &JsValue, files: &[KindFile]) {
    let rows = files.iter().map(|f| {
        let hash = f.hash.map(|h| Uint8Array::from(&h[..]));
        Array::of2(&f.name.as_str().into(), &hash.into())
    });
    let rows: Array = rows.collect();
    for port in others.dyn_ref::<Array>().into_iter().flat_map(|a| a.iter()) {
        let _ = port.unchecked_ref::<MessagePort>().post_message(&rows);
    }
}

async fn hear_files(from: &MessagePort) -> Vec<KindFile> {
    let heard = Promise::new(&mut |done, _| from.set_onmessage(Some(&done)));
    let heard = JsFuture::from(heard).await.unwrap_or_default();
    let rows: Array = get(&heard, "data").unchecked_into();
    let file = |row: JsValue| {
        let row: Array = row.unchecked_into();
        let hash = row.get(1).dyn_into::<Uint8Array>().ok();
        KindFile {
            name: row.get(0).as_string().unwrap_or_default(),
            hash: hash.and_then(|h| h.to_vec().try_into().ok()),
        }
    };
    rows.iter().map(file).collect()
}

async fn open(
    scope: &DedicatedWorkerGlobalScope,
    data: &JsValue,
) -> Result<(Vec<Option<Zone>>, JsValue), String> {
    let n = |name| get(data, name).as_f64().unwrap_or(0.0) as usize;
    let (share, shares) = (n("share"), n("shares").max(1));
    let steps = Steps::new(get(data, "steps"), share);
    let (files, layout) = match get(data, "world").as_string() {
        Some(_) if share > 0 => {
            steps.at("waiting for the list of zones");
            let from: MessagePort = get(data, "files").unchecked_into();
            (hear_files(&from).await, None)
        }
        Some(url) => {
            steps.at("loading the world file");
            let mut file = Vec::new();
            fetch(scope, &url, &steps, &mut file).await?;
            steps.tell("world", (file.len() as f64).into());
            let world = layout::from_world(&file).map_err(|e| format!("{url}: {e}"))?;
            tell_files(&get(data, "others"), &world.0);
            (world.0, Some(world.1))
        }
        None => {
            let names: Array = get(data, "zones").unchecked_into();
            let names = names.iter().filter_map(|n| n.as_string());
            let files: Vec<_> = names.map(|name| KindFile { name, hash: None }).collect();
            let side = get(data, "copies").as_f64().unwrap_or(1.0) as i32;
            let layout = layout::shuffled(side, files.len() as u32);
            (files, Some(layout))
        }
    };
    let mut zones = Vec::new();
    let kinds = Array::new();
    let names: Array = files.iter().map(|f| JsValue::from_str(&f.name)).collect();
    if share == 0 {
        steps.tell("kinds", names.into());
    }
    for (kind, KindFile { name, hash }) in files.iter().enumerate() {
        if kind % shares != share {
            zones.push(None);
            continue;
        }
        steps.about(kind);
        let url = format!("./data/{name}.wshard");
        steps.at(&format!("looking for {name} on the disk"));
        let (body, cached) = match store::find(hash.as_ref()).await {
            Some(body) => (body, true),
            None => loop {
                steps.at(&format!("making room for {name} on the disk"));
                let mut file = store::Filling::new(hash.as_ref()).await;
                steps.at(&format!("loading {name}"));
                fetch(scope, &url, &steps, &mut file).await?;
                if let Some(why) = file.refused.take() {
                    steps.tell("not_kept", why.into());
                }
                let cached = steps::cached(&response_url(scope, &url)).await;
                steps.at(&format!("opening {name} for reading"));
                if let Some(body) = file.done().await? {
                    break (body, cached);
                }
            },
        };
        let fetched = [
            ("bytes", (body.size() as f64).into()),
            ("cached", cached.into()),
        ];
        steps.tell("fetched", obj(&fetched).into());
        steps.at(&format!("asking for the tables of {name}"));
        let tables = tables(scope, name).await;
        steps.at(&format!("unpacking {name}"));
        let zone = Zone::open(body, tables.as_deref());
        let (zone, facts, codes) = zone.map_err(|e| format!("{url}: {e}"))?;
        if hash.is_some_and(|h| h != zone.hash()) {
            return Err(format!(
                "{url} has changed since this world was made: cook the world again"
            ));
        }
        let groups = codes.iter().map(|c| JsValue::from(steps::group_name(c)));
        let shaders = groups.collect::<Array>().into();
        let codes: Array = codes.iter().map(|c| JsValue::from_str(c)).collect();
        let facts = Uint8Array::from(&facts.to_bytes()[..]);
        let fields = [
            ("kind", (kind as u32).into()),
            ("name", name.as_str().into()),
            ("facts", facts.into()),
            ("codes", codes.into()),
        ];
        kinds.push(&obj(&fields));
        zones.push(Some(zone));
        steps.tell("opened", obj(&[("shaders", shaders)]).into());
    }
    if share == 0 {
        steps.at("clearing up on the disk");
        let wanted: Vec<_> = files.iter().filter_map(|f| f.hash).collect();
        store::tidy(&wanted).await;
    }
    steps.at("ready");
    let layout = layout.map(|l| Uint32Array::from(&l.to_words()[..]));
    let answer = obj(&[("kinds", kinds.into()), ("layout", layout.into())]);
    Ok((zones, answer.into()))
}

/// `share` of `shares` says which of the zones are this worker's.
///
/// Sends `{started}` at once, and later `{kinds: [{kind, name, facts, codes}], layout}` or
/// `{error}`. Only the first loader sends a layout. After that each message
/// `[turn, ticket, kind, what, tiles, near]` is answered with `[turn, ticket, bytes]`, or without
/// `bytes` if the file is broken there. `what` is a group if `tiles` is 0, and otherwise the
/// first of so many texture tiles. If `near` isn't 0, it is the near pages of that group which
/// are wanted, with a bit for each page that has one. With `SOLID` for `tiles`, `what` is what
/// `Zone::solid` takes.
pub async fn start(data: &JsValue) {
    let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
    let _ = scope.post_message(&obj(&[("started", true.into())]));
    let (zones, answer) = match open(&scope, data).await {
        Ok(all) => all,
        Err(e) => {
            let _ = scope.post_message(&obj(&[("error", e.into())]));
            return;
        }
    };
    let zones = RefCell::new(zones);
    let out = scope.clone();
    let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        let ask: Array = e.data().unchecked_into();
        let n = |i| ask.get(i).as_f64().unwrap_or(0.0) as u32;
        let mut zones = zones.borrow_mut();
        let zone = zones.get_mut(n(2) as usize).and_then(Option::as_mut);
        let bytes = match (zone, n(4)) {
            (None, _) => Err("no such zone".into()),
            (Some(z), 0) if n(5) != 0 => z.near_pages(n(3), n(5)),
            (Some(z), 0) => z.answer(n(3)),
            (Some(z), SOLID) => z.solid(n(3)),
            (Some(z), tiles) => z.tiles(n(3), tiles),
        };
        match bytes {
            Ok(bytes) => {
                let bytes = Uint8Array::from(&bytes[..]);
                let answer = Array::of3(&ask.get(0), &ask.get(1), &bytes);
                let _ = out.post_message_with_transfer(&answer, &Array::of1(&bytes.buffer()));
            }
            Err(e) => {
                web_sys::console::error_1(&e.into());
                let _ = out.post_message(&Array::of2(&ask.get(0), &ask.get(1)));
            }
        }
    });
    scope.set_onmessage(Some(on_message.as_ref().unchecked_ref()));
    on_message.forget(); // lives as long as the worker
    let _ = scope.post_message(&answer);
}
