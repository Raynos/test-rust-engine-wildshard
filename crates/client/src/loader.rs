//! The worker that loads zones. It fetches and unpacks; the drawing worker only ever gets
//! pages and tiles that can go straight to the graphics card.
//!
//! For now it fetches whole files at once, because `stream::real` wants to see all of one.

use std::cell::RefCell;

use gpu::js::{get, message, now_ms, obj};
use js_sys::{Array, Promise, Uint8Array, Uint32Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{DedicatedWorkerGlobalScope, MessageEvent, ReadableStreamDefaultReader, Response};

use crate::layout::{self, KindFile};
use crate::steps::{self, Steps};
use crate::zone::Zone;

/// In place of a number of tiles: asks for solid shapes.
pub const SOLID: u32 = u32::MAX;

/// Between two words to the loading screen about the same file, in milliseconds.
const TELL_MS: f64 = 50.0;
/// Before each new try of a download that broke off. After the last one only the player can go on.
const PAUSES: [i32; 3] = [1_000, 2_000, 4_000];

enum Broken {
    /// Trying again may help.
    Now(String),
    ForGood(String),
}

/// Loads a file, and goes on where it stopped if the connection breaks.
async fn fetch(
    scope: &DedicatedWorkerGlobalScope,
    url: &str,
    steps: &Steps,
) -> Result<Vec<u8>, String> {
    let (mut file, mut version, mut tries) = (Vec::new(), None, 0);
    loop {
        let before = file.len();
        let why = match fetch_on(scope, url, steps, &mut file, &mut version).await {
            Ok(()) => return Ok(file),
            Err(Broken::ForGood(e)) => return Err(e),
            Err(Broken::Now(e)) => format!("{url}: {e}"),
        };
        if file.len() > before {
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
    file: &mut Vec<u8>,
    version: &mut Option<String>,
) -> Result<(), Broken> {
    let now = |e: JsValue| Broken::Now(message(&e));
    let ask = match version {
        Some(v) if !file.is_empty() => obj(&[(
            "headers",
            obj(&[
                ("Range", format!("bytes={}-", file.len()).into()),
                ("If-Range", v.as_str().into()),
            ])
            .into(),
        )]),
        _ => obj(&[]),
    };
    let again = steps.again();
    let first = |p: Promise| JsFuture::from(Promise::race(&Array::of2(&p, &again)));
    let response = first(scope.fetch_with_str_and_init(url, ask.unchecked_ref())).await;
    let response = response.map_err(now)?.dyn_into::<Response>();
    let response = response.map_err(|_| Broken::Now("asked again".into()))?;
    let status = response.status();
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
    if status != 206 {
        file.clear();
        *version = steps::version(head("etag"), head("last-modified"));
        let size = head("content-length").and_then(|s| s.parse().ok());
        file.reserve(size.unwrap_or(0));
    }
    let Some(body) = response.body() else {
        return Ok(());
    };
    let reader: ReadableStreamDefaultReader = body.get_reader().unchecked_into();
    let mut told = 0.0;
    loop {
        let part = first(reader.read()).await.map_err(now)?;
        if part.is_string() {
            drop(reader.cancel());
            return Err(Broken::Now("asked again".into()));
        }
        let Ok(bytes) = get(&part, "value").dyn_into::<Uint8Array>() else {
            return Ok(());
        };
        let at = file.len();
        file.resize(at + bytes.length() as usize, 0);
        bytes.copy_to(&mut file[at..]);
        let time = now_ms();
        if time - told >= TELL_MS {
            told = time;
            steps.tell("bytes", (file.len() as f64).into());
        }
    }
}

/// The whole address, as the browser's own list of files has it.
fn response_url(scope: &DedicatedWorkerGlobalScope, url: &str) -> String {
    let base = scope.location().href();
    web_sys::Url::new_with_base(url, &base).map_or(url.into(), |u| u.href())
}

async fn open(
    scope: &DedicatedWorkerGlobalScope,
    data: &JsValue,
) -> Result<(Vec<Zone>, JsValue), String> {
    let steps = Steps::new(get(data, "steps"));
    let (files, layout) = match get(data, "world").as_string() {
        Some(url) => {
            let file = fetch(scope, &url, &steps).await?;
            steps.tell("world", (file.len() as f64).into());
            layout::from_world(&file).map_err(|e| format!("{url}: {e}"))?
        }
        None => {
            let names: Array = get(data, "zones").unchecked_into();
            let names = names.iter().filter_map(|n| n.as_string());
            let files: Vec<_> = names.map(|name| KindFile { name, hash: None }).collect();
            let side = get(data, "copies").as_f64().unwrap_or(1.0) as i32;
            let layout = layout::shuffled(side, files.len() as u32);
            (files, layout)
        }
    };
    let mut zones = Vec::new();
    let kinds = Array::new();
    let names: Array = files.iter().map(|f| JsValue::from_str(&f.name)).collect();
    steps.tell("kinds", names.into());
    for KindFile { name, hash } in &files {
        let url = format!("./data/{name}.wshard");
        let file = fetch(scope, &url, &steps).await?;
        let cached = steps::cached(&response_url(scope, &url)).await;
        let fetched = [
            ("bytes", (file.len() as f64).into()),
            ("cached", cached.into()),
        ];
        steps.tell("fetched", obj(&fetched).into());
        let (zone, facts, codes) = Zone::open(&file).map_err(|e| format!("{url}: {e}"))?;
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
            ("name", name.as_str().into()),
            ("facts", facts.into()),
            ("codes", codes.into()),
        ];
        kinds.push(&obj(&fields));
        zones.push(zone);
        steps.tell("opened", obj(&[("shaders", shaders)]).into());
    }
    let layout = Uint32Array::from(&layout.to_words()[..]);
    let answer = obj(&[("kinds", kinds.into()), ("layout", layout.into())]);
    Ok((zones, answer.into()))
}

/// Sends `{kinds: [{name, facts, codes}], layout}` once, or `{error}`. After that each message
/// `[turn, ticket, kind, what, tiles, near]` is answered with `[turn, ticket, bytes]`, or without
/// `bytes` if the file is broken there. `what` is a group if `tiles` is 0, and otherwise the
/// first of so many texture tiles. If `near` isn't 0, it is the near pages of that group which
/// are wanted, with a bit for each page that has one. With `SOLID` for `tiles`, `what` is what
/// `Zone::solid` takes.
pub async fn start(data: &JsValue) {
    let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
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
        let bytes = match (zones.get_mut(n(2) as usize), n(4)) {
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
