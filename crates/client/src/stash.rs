//! A second store for a visit without a disk. Safari's private windows give a page no files, but they do give it
//! the browser's cache (the Cache API), which they keep in memory outside the page and drop with the window. What
//! came over the line once is read from there when it is needed again. Where there is no such cache, or when it
//! fails, everything comes over the line as before.
//!
//! With a disk nobody opens this.

use std::cell::Cell;

use gpu::js::{get, now_ms, obj};
use js_sys::{Array, Promise, Uint8Array};
use wasm_bindgen::prelude::*;
use web_sys::{Cache, CacheStorage, DedicatedWorkerGlobalScope, Response, ResponseInit};

use crate::steps::{let_go, within};

/// Its name begins so, and goes on with when it was made: another window may have one too.
const NAME: &str = "pieces-";
/// One that was left behind goes after so many milliseconds. A private window leaves none.
const OLD_MS: f64 = 86_400_000.0;
/// This share of what the browser allows is filled.
const SHARE: f64 = 0.8;
/// After so many failures nobody asks it any more.
const FAILS: u32 = 3;
/// It has this long for each answer: to give something back, and to take something in.
const PATIENCE_MS: [i32; 2] = [8_000, 30_000];

pub struct Stash {
    cache: Cache,
    /// Bytes that may still go in.
    room: Cell<f64>,
    fails: Cell<u32>,
}

fn caches(scope: &DedicatedWorkerGlobalScope) -> Option<CacheStorage> {
    let caches = get(scope, "caches");
    caches.is_object().then(|| caches.unchecked_into())
}

/// None if it fails or takes too long.
async fn told(what: &Promise) -> Option<JsValue> {
    within(what, PATIENCE_MS[0]).await.ok().flatten()
}

/// Not a real address: nobody ever asks a server for it.
fn address(kind: usize, piece: u32) -> String {
    format!("https://pieces.invalid/{kind}/{piece}")
}

/// Throws away what an earlier visit left behind, which only a window without a disk that isn't private does.
pub async fn sweep(scope: &DedicatedWorkerGlobalScope) {
    let Some(caches) = caches(scope) else { return };
    let Some(names) = told(&caches.keys()).await else {
        return;
    };
    for name in Array::from(&names).iter().filter_map(|n| n.as_string()) {
        let made = name.strip_prefix(NAME).and_then(|t| t.parse::<f64>().ok());
        if made.is_some_and(|t| now_ms() - t > OLD_MS) {
            let _ = told(&caches.delete(&name)).await;
        }
    }
}

impl Stash {
    pub async fn open(scope: &DedicatedWorkerGlobalScope) -> Option<Stash> {
        let caches = caches(scope)?;
        let cache = caches.open(&format!("{NAME}{}", now_ms()));
        let cache = told(&cache).await?;
        let estimate = scope.navigator().storage().estimate().ok()?;
        let estimate = told(&estimate).await?;
        let [allowed, used] = ["quota", "usage"].map(|k| get(&estimate, k).as_f64().unwrap_or(0.0));
        let stash = Stash {
            cache: cache.unchecked_into(),
            room: Cell::new(allowed * SHARE - used),
            fails: Cell::new(0),
        };
        // It has to give back what it was given, or it isn't there.
        let kept = stash.put(0, u32::MAX, &[1, 2, 3]).await;
        let back = stash.read(0, &[u32::MAX]).await;
        (kept && back == [Some(vec![1, 2, 3])]).then_some(stash)
    }

    fn failed(&self) {
        self.fails.set(self.fails.get() + 1);
    }

    /// Says whether it is there now.
    pub async fn put(&self, kind: usize, piece: u32, bytes: &[u8]) -> bool {
        let len = bytes.len() as f64;
        if self.fails.get() >= FAILS || self.room.get() < len {
            return false;
        }
        self.room.set(self.room.get() - len);
        let how: ResponseInit = obj(&[("status", 200.into())]).unchecked_into();
        let body = Uint8Array::from(bytes);
        let answer = Response::new_with_opt_buffer_source_and_init(Some(&body), &how);
        let Ok(answer) = answer else { return false };
        let put = self.cache.put_with_str(&address(kind, piece), &answer);
        let put = within(&put, PATIENCE_MS[1]).await;
        let kept = put.is_ok_and(|p| p.is_some());
        if !kept {
            // The browser allows less than it said. What is in there can still be read.
            self.room.set(0.0);
        }
        kept
    }

    /// Each of these with its bytes, if it is still there.
    pub async fn read(&self, kind: usize, pieces: &[u32]) -> Vec<Option<Vec<u8>>> {
        let none = || vec![None; pieces.len()];
        if self.fails.get() >= FAILS {
            return none();
        }
        let found = Array::new();
        for &p in pieces {
            found.push(&self.cache.match_with_str(&address(kind, p)));
        }
        let Some(found) = told(&Promise::all(&found)).await else {
            self.failed();
            return none();
        };
        let bytes = Array::new();
        for answer in Array::from(&found).iter() {
            let body = answer.dyn_into::<Response>().ok();
            let body = body.and_then(|a| a.array_buffer().ok());
            bytes.push(&body.map_or(JsValue::NULL, JsValue::from));
        }
        let Some(bytes) = told(&Promise::all(&bytes)).await else {
            self.failed();
            return none();
        };
        let one = |b: JsValue| {
            b.is_object().then(|| {
                let b = Uint8Array::new(&b);
                let held = b.to_vec();
                let_go(&b);
                held
            })
        };
        Array::from(&bytes).iter().map(one).collect()
    }
}
