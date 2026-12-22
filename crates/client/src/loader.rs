//! The worker that loads zones. It fetches and unpacks; the drawing worker only ever gets
//! pages and tiles that can go straight to the graphics card.
//!
//! For now it fetches whole files at once, because `stream::real` wants to see all of one.

use std::cell::RefCell;

use gpu::js::{get, message, obj};
use js_sys::{Array, Uint8Array, Uint32Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{DedicatedWorkerGlobalScope, MessageEvent, Response};

use crate::layout::{self, KindFile};
use crate::zone::Zone;

/// In place of a number of tiles: asks for solid shapes.
pub const SOLID: u32 = u32::MAX;

async fn fetch(scope: &DedicatedWorkerGlobalScope, url: &str) -> Result<Vec<u8>, String> {
    let response = JsFuture::from(scope.fetch_with_str(url)).await;
    let response: Response = response.map_err(|e| message(&e))?.unchecked_into();
    if !response.ok() {
        return Err(format!("{url}: status {}", response.status()));
    }
    let body = response.array_buffer().map_err(|e| message(&e))?;
    let body = JsFuture::from(body).await.map_err(|e| message(&e))?;
    Ok(Uint8Array::new(&body).to_vec())
}

async fn open(
    scope: &DedicatedWorkerGlobalScope,
    data: &JsValue,
) -> Result<(Vec<Zone>, JsValue), String> {
    let (files, layout) = match get(data, "world").as_string() {
        Some(url) => {
            let file = fetch(scope, &url).await?;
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
    for KindFile { name, hash } in &files {
        let url = format!("./data/{name}.wshard");
        let file = fetch(scope, &url).await?;
        let (zone, facts, codes) = Zone::open(&file).map_err(|e| format!("{url}: {e}"))?;
        if hash.is_some_and(|h| h != zone.hash()) {
            return Err(format!(
                "{url} has changed since this world was made: cook the world again"
            ));
        }
        let codes: Array = codes.iter().map(|c| JsValue::from_str(c)).collect();
        let facts = Uint8Array::from(&facts.to_bytes()[..]);
        let fields = [
            ("name", name.as_str().into()),
            ("facts", facts.into()),
            ("codes", codes.into()),
        ];
        kinds.push(&obj(&fields));
        zones.push(zone);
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
