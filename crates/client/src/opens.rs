//! A loader opens a crowd's file for the drawing worker. For a moment that takes twenty times the file's bytes, and a worker's
//! memory never gets smaller again: the drawing worker would keep 70 MB until the visit ends. A loader has such room from the
//! zones it opened, gives it back when it rests, and no picture waits for it.
//!
//! The question is `{ crowd: the file, to: a port }`, and the answer comes on that port: the corners, the indexes, the
//! movements, then `Read::numbers` and the file again. Or a text that says what is wrong with the file.

use gpu::bodies::Read;
use gpu::js::{get, message, obj};
use js_sys::{Array, Float64Array, Promise, Uint8Array};
use wasm_bindgen::prelude::*;
use web_sys::{MessageChannel, MessageEvent, MessagePort};

use crate::steps::{let_go, within};

/// A loader that hasn't answered by then has ended, or has too much to do.
const WAITS_MS: i32 = 8_000;

/// What a loader does with the question. False: it is another one.
pub fn hear(said: &JsValue) -> bool {
    let Ok(file) = get(said, "crowd").dyn_into::<Uint8Array>() else {
        return false;
    };
    let Ok(to) = get(said, "to").dyn_into::<MessagePort>() else {
        return true;
    };
    match Read::new(&file.to_vec()) {
        Ok(mut read) => {
            let numbers = read.numbers();
            let body = &read.shown.body;
            let parts = [&body.corners[..], bytemuck::cast_slice(&body.indexes), read.moves.parted().0].map(Uint8Array::from);
            let all: Array = parts.iter().map(JsValue::from).collect();
            all.push(&Float64Array::from(&numbers[..]));
            all.push(&file);
            let given: Array = parts.iter().chain([&file]).map(|b| JsValue::from(b.buffer())).collect();
            let _ = to.post_message_with_transferable(&all, &given);
        }
        Err(why) => {
            let _ = to.post_message(&why.into());
        }
    }
    true
}

/// `send` gives a question to a loader, and says whether one is there. None: nobody has opened the file, and it is gone.
pub async fn opened(file: Uint8Array, send: impl FnOnce(&JsValue, &Array) -> bool) -> Result<Option<Read>, String> {
    let way = MessageChannel::new().map_err(|e| message(&e))?;
    let (here, there) = (way.port1(), way.port2());
    let ask = obj(&[("crowd", (&file).into()), ("to", (&there).into())]);
    if !send(&ask, &Array::of2(&file.buffer(), &there)) {
        return Ok(None);
    }
    let port = here.clone();
    let answer = Promise::new(&mut |done, _| {
        let hear = Closure::once_into_js(move |e: MessageEvent| {
            let _ = done.call1(&JsValue::NULL, &e.data());
        });
        port.set_onmessage(Some(hear.unchecked_ref()));
    });
    let said = within(&answer, WAITS_MS).await;
    here.close();
    let Some(said) = said.map_err(|e| message(&e))? else {
        return Ok(None);
    };
    let Ok(all) = said.clone().dyn_into::<Array>() else {
        return Err(said.as_string().unwrap_or_else(|| "a loader's answer has no words".into()));
    };
    let bytes = |i| all.get(i).unchecked_into::<Uint8Array>();
    let (corners, indexes, moves, file) = (bytes(0), bytes(1), bytes(2), bytes(4));
    let numbers = all.get(3).unchecked_into::<Float64Array>().to_vec();
    let small = file.to_vec();
    let_go(&file);
    let packed = moves.to_vec();
    let_go(&moves);
    Read::joined(&small, &numbers, packed, [corners, indexes]).map(Some)
}
