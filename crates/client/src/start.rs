//! The two ways in: the page calls `page_main`, and each worker calls `worker_main`.

use gpu::js::{get, obj};
use js_sys::Array;
use wasm_bindgen::prelude::*;
use web_sys::{Worker, WorkerOptions, WorkerType};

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
            Worker::new_with_options("./worker.js", &options)?
        }
    };
    let mut all = vec![("role", role.into()), ("module", wasm_bindgen::module())];
    all.extend(fields.iter().map(|(k, v)| (*k, v.clone())));
    worker.post_message_with_transfer(&obj(&all), transfer)?;
    Ok(worker)
}
