//! The worker that loads a zone. It fetches and unpacks; the drawing worker only ever gets
//! pages that can go straight to the graphics card.
//!
//! For now it fetches the whole file at once, because `stream::real` wants to see all of it.

use std::cell::RefCell;

use gpu::js::{get, message, obj};
use js_sys::{Array, Uint8Array};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{DedicatedWorkerGlobalScope, MessageEvent, Response};

use crate::zone::Zone;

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

/// Sends `{facts, codes}` once, or `{error}`. After that each message `[turn, ticket, group]`
/// is answered with `[turn, ticket, bytes]`, or without `bytes` if the page is broken.
pub async fn start(data: &JsValue) {
    let scope: DedicatedWorkerGlobalScope = js_sys::global().unchecked_into();
    let url = get(data, "url").as_string().unwrap_or_default();
    let opened = match fetch(&scope, &url).await {
        Ok(file) => Zone::open(&file).map_err(|e| format!("{url}: {e}")),
        Err(e) => Err(e),
    };
    let (zone, facts, codes) = match opened {
        Ok(all) => all,
        Err(e) => {
            let _ = scope.post_message(&obj(&[("error", e.into())]));
            return;
        }
    };
    let zone = RefCell::new(zone);
    let out = scope.clone();
    let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
        let ask: Array = e.data().unchecked_into();
        let group = ask.get(2).as_f64().unwrap_or(-1.0) as u32;
        match zone.borrow_mut().answer(group) {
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
    let codes: Array = codes.iter().map(|c| JsValue::from_str(c)).collect();
    let facts = Uint8Array::from(&facts.to_bytes()[..]);
    let _ = scope.post_message(&obj(&[("facts", facts.into()), ("codes", codes.into())]));
}
