//! The two ways in: the page calls `page_main`, and each worker calls `worker_main`.

use std::cell::RefCell;

use gpu::js::{get, obj};
use js_sys::Array;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{
    Blob, BlobPropertyBag, DedicatedWorkerGlobalScope, Response, Url, Worker, WorkerOptions,
    WorkerType,
};

fn report_panics() {
    std::panic::set_hook(Box::new(|info| {
        web_sys::console::error_1(&info.to_string().into());
    }));
}

#[cfg_attr(feature = "page", wasm_bindgen)]
pub fn page_main() -> Result<(), JsValue> {
    report_panics();
    crate::page::start()
}

/// `data` is the message that `spawn_worker` sent.
#[cfg_attr(feature = "page", wasm_bindgen)]
pub async fn worker_main(data: JsValue) {
    report_panics();
    match get(&data, "role").as_string().as_deref() {
        Some("draw") => crate::draw::start(data).await,
        Some("zone") => crate::loader::start(&data).await,
        Some("shaders") => crate::source::start(&data),
        _ => {}
    }
}

/// One that `web/index.html` has started for this part before the code was here.
fn begun(role: &str) -> Option<Worker> {
    let list = get(&get(&js_sys::global(), "begun"), role);
    list.dyn_into::<Array>().ok()?.shift().dyn_into().ok()
}

/// `worker.js` as it was when this page began.
struct Script {
    text: String,
    /// The same with a line before it, as a blob.
    address: String,
    /// A worker from that blob didn't start, so the browser seems not to take it.
    is_refused: bool,
}

thread_local! {
    static SCRIPT: RefCell<Option<Script>> = const { RefCell::new(None) };
}

/// The text of `worker.js`. `cache` as `fetch` has it.
async fn script(cache: &str) -> Result<Option<String>, JsValue> {
    let scope: DedicatedWorkerGlobalScope = js_sys::global().dyn_into()?;
    let how = obj(&[("cache", cache.into())]);
    let answer = scope.fetch_with_str_and_init("./worker.js", how.unchecked_ref());
    let answer: Response = JsFuture::from(answer).await?.dyn_into()?;
    let text = JsFuture::from(answer.text()?).await?.as_string();
    Ok(text.filter(|_| answer.ok()))
}

/// Keeps the text of `worker.js` for loaders that start later in the visit. By then the server may have the next
/// release, whose script doesn't fit the engine that runs here. Returns whether there is one now.
pub async fn keep_script() -> Result<bool, JsValue> {
    let text = script("force-cache").await?; // it came a moment ago
    // `web/worker.js` itself imports the rest, which nobody can do from a blob. `build.sh` puts all into one file.
    let text = text.filter(|t| !t.contains("from \"./client.js\""));
    let Some(text) = text else { return Ok(false) };
    // Addresses in the engine are as seen from the page.
    let base = get(&get(&js_sys::global(), "location"), "href");
    let base = String::from(js_sys::JSON::stringify(&base)?);
    let first = format!(
        "{{ const all = self.fetch.bind(self); self.fetch = (url, how) => \
         all(typeof url === \"string\" ? new URL(url, {base}) : url, how); }}\n"
    );
    let parts = Array::of2(&first.into(), &text.as_str().into());
    let kind = BlobPropertyBag::new();
    kind.set_type("text/javascript");
    let blob = Blob::new_with_str_sequence_and_options(&parts, &kind)?;
    let kept = Script {
        text,
        address: Url::create_object_url_with_blob(&blob)?,
        is_refused: false,
    };
    SCRIPT.set(Some(kept));
    Ok(true)
}

/// The next loaders come from the server again: the browser doesn't take what was kept.
pub fn refuse_script() {
    SCRIPT.with_borrow_mut(|s| s.iter_mut().for_each(|s| s.is_refused = true));
}

/// Whether the next loader gets a script that fits this engine. What was kept does. If the browser refuses that, the
/// server's has to be the same still.
pub async fn script_fits() -> bool {
    let ours = SCRIPT.with_borrow(|s| {
        let refused = s.as_ref().filter(|s| s.is_refused);
        refused.map(|s| s.text.clone())
    });
    match ours {
        None => true,
        Some(ours) => matches!(script("no-cache").await, Ok(Some(now)) if now == ours),
    }
}

/// Starts a worker from `web/worker.js`, sharing the code that is already compiled.
pub fn spawn_worker(
    role: &str,
    fields: &[(&str, JsValue)],
    transfer: &Array,
) -> Result<Worker, JsValue> {
    let worker = match begun(role) {
        Some(worker) => worker,
        None => {
            let options = WorkerOptions::new();
            options.set_type(WorkerType::Module);
            options.set_name(role);
            // The other workers all start with the page.
            let kept = SCRIPT.with_borrow(|s| {
                let taken = s.as_ref().filter(|s| role == "zone" && !s.is_refused);
                taken.map(|s| s.address.clone())
            });
            Worker::new_with_options(kept.as_deref().unwrap_or("./worker.js"), &options)?
        }
    };
    let mut all = vec![("role", role.into()), ("module", wasm_bindgen::module())];
    all.extend(fields.iter().map(|(k, v)| (*k, v.clone())));
    worker.post_message_with_transfer(&obj(&all), transfer)?;
    Ok(worker)
}
