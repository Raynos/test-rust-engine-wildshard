//! Opens the graphics card and watches for it being lost.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use js_sys::Object;
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::JsFuture;
use web_sys::{GpuAdapter, GpuDevice, GpuQueue};

use crate::js::{get, list, message, now_ms, obj, set};
use crate::rows::{PAGE_BYTES, PoolSizes, TILES_PER_LAYER};

const KEPT_ERRORS: usize = 8;

/// How long to wait before each try for a card, in milliseconds. After its graphics process died
/// the browser needs a moment to start another.
const PAUSES: [i32; 5] = [0, 500, 1_000, 2_000, 4_000];

/// What helps when the browser gives us no card, although it knows WebGPU.
pub const NO_CARD: &str = "Chrome's graphics process crashed. \
    Quit Chrome completely (Cmd+Q) and open this page again.";

/// Errors the browser reported, newest dropped once a few are kept.
#[derive(Default)]
pub struct ErrorLog {
    pub count: u32,
    pub first: Vec<String>,
}

impl ErrorLog {
    pub fn add(&mut self, text: String) {
        self.count += 1;
        if self.first.len() < KEPT_ERRORS {
            web_sys::console::error_1(&JsValue::from_str(&text));
            self.first.push(text);
        }
    }
}

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_name = setTimeout)]
    fn call_after(f: &js_sys::Function, ms: i32);
}

async fn sleep(ms: i32) {
    if ms > 0 {
        let wait = js_sys::Promise::new(&mut |done, _| call_after(&done, ms));
        let _ = JsFuture::from(wait).await;
    }
}

pub struct Gpu {
    pub device: GpuDevice,
    pub queue: GpuQueue,
    pub name: String,
    pub has_timestamps: bool,
    /// What the world is drawn into before tone mapping.
    pub light_format: &'static str,
    /// For pictures that need no alpha.
    pub(crate) small_format: &'static str,
    pub canvas_format: String,
    /// Samples a pixel of the world is drawn with: 1, or 4 for smooth edges.
    pub samples: u32,
    lost: Rc<Cell<bool>>,
    lost_reason: Rc<RefCell<String>>,
    /// The longest the card has kept us waiting for something we sent, in milliseconds.
    pub(crate) longest_wait: Rc<Cell<f64>>,
    pub errors: Rc<RefCell<ErrorLog>>,
}

impl Gpu {
    /// With `alpha` the light target can carry `ZoneRow::look` in its alpha. Tries for some
    /// seconds if there is no card.
    pub async fn open(
        sizes: &PoolSizes,
        errors: Rc<RefCell<ErrorLog>>,
        alpha: bool,
        samples: u32,
    ) -> Result<Gpu, String> {
        let gpu = get(&get(&js_sys::global(), "navigator"), "gpu");
        if gpu.is_undefined() {
            return Err("this browser has no WebGPU".into());
        }
        let gpu: web_sys::Gpu = gpu.unchecked_into();
        let mut found = Err(NO_CARD.into());
        for pause in PAUSES {
            sleep(pause).await;
            found = Self::try_open(&gpu, sizes, &errors, alpha, samples).await;
            // Nothing but a missing card gets better by waiting.
            if !matches!(&found, Err(e) if e == NO_CARD) {
                break;
            }
        }
        found
    }

    async fn try_open(
        gpu: &web_sys::Gpu,
        sizes: &PoolSizes,
        errors: &Rc<RefCell<ErrorLog>>,
        alpha: bool,
        samples: u32,
    ) -> Result<Gpu, String> {
        let ask = obj(&[("powerPreference", "high-performance".into())]);
        let adapter = JsFuture::from(gpu.request_adapter_with_options(ask.unchecked_ref()));
        let adapter: JsValue = adapter.await.map_err(|_| NO_CARD)?.into();
        if adapter.is_null() {
            return Err(NO_CARD.into());
        }
        let adapter: GpuAdapter = adapter.unchecked_into();

        let has = |name: &str| adapter.features().has(name);
        if !has("texture-compression-astc") {
            return Err("this graphics card can't read ASTC textures".into());
        }
        let has_timestamps = has("timestamp-query");
        let small_light = has("rg11b10ufloat-renderable");
        let mut features = vec![JsValue::from("texture-compression-astc")];
        if has_timestamps {
            features.push("timestamp-query".into());
        }
        if small_light {
            features.push("rg11b10ufloat-renderable".into());
        }

        let biggest = (sizes.pages as f64 * PAGE_BYTES as f64).max(sizes.indices as f64 * 4.0);
        let needs = [
            ("maxBufferSize", biggest),
            ("maxStorageBufferBindingSize", biggest),
            (
                "maxTextureArrayLayers",
                sizes.tiles.div_ceil(TILES_PER_LAYER) as f64,
            ),
        ];
        let limits = Object::new();
        for (name, need) in needs {
            let have = get(&adapter.limits(), name).as_f64().unwrap_or(0.0);
            if have < need {
                return Err(format!(
                    "the pools need {name} of {need}, but it is {have} here"
                ));
            }
            // Never ask for less than the default, or other limits could trip over it.
            let default: f64 = if name == "maxTextureArrayLayers" {
                256.0
            } else {
                268_435_456.0
            };
            set(&limits, name, &need.max(default.min(have)).into());
        }
        let ask = obj(&[
            (
                "requiredFeatures",
                list(&features.iter().collect::<Vec<_>>()),
            ),
            ("requiredLimits", limits.into()),
        ]);
        let device = JsFuture::from(adapter.request_device_with_descriptor(ask.unchecked_ref()))
            .await
            .map_err(|e| message(&e))?;
        let device: GpuDevice = device.unchecked_into();

        let lost = Rc::new(Cell::new(false));
        let lost_reason = Rc::new(RefCell::new(String::new()));
        let (l, r) = (lost.clone(), lost_reason.clone());
        let on_lost = Closure::once_into_js(move |info: JsValue| {
            l.set(true);
            let reason = get(&info, "reason").as_string().unwrap_or_default();
            *r.borrow_mut() = format!("{reason}: {}", message(&info));
        });
        let lost_promise: js_sys::Promise = get(&device, "lost").unchecked_into();
        let then: js_sys::Function = get(&lost_promise, "then").unchecked_into();
        then.call1(&lost_promise, &on_lost)
            .map_err(|e| message(&e))?;

        let log = errors.clone();
        let on_error = Closure::<dyn FnMut(JsValue)>::new(move |event: JsValue| {
            log.borrow_mut().add(message(&get(&event, "error")));
        });
        set(&device, "onuncapturederror", on_error.as_ref());
        on_error.forget(); // lives as long as the device

        let info = adapter.info();
        let name = format!("{} {}", info.vendor(), info.architecture());
        let small_format = if small_light {
            "rg11b10ufloat"
        } else {
            "rgba16float"
        };
        let canvas_format = js_sys::Function::from(get(gpu, "getPreferredCanvasFormat"))
            .call0(gpu)
            .ok()
            .and_then(|f| f.as_string())
            .unwrap_or_else(|| "bgra8unorm".into());
        Ok(Gpu {
            queue: device.queue(),
            device,
            name,
            has_timestamps,
            light_format: if alpha { "rgba16float" } else { small_format },
            small_format,
            canvas_format,
            samples,
            lost,
            lost_reason,
            longest_wait: Rc::default(),
            errors: errors.clone(),
        })
    }

    pub fn longest_wait(&self) -> f64 {
        self.longest_wait.get()
    }

    /// Waits until the card has done everything it was sent. Returns the milliseconds that took.
    pub async fn rest(&self) -> Result<f64, String> {
        let began = now_ms();
        let _ = JsFuture::from(self.queue.on_submitted_work_done()).await;
        let ms = now_ms() - began;
        self.longest_wait.set(self.longest_wait.get().max(ms));
        match self.lost() {
            Some(why) => Err(format!("the graphics card was lost: {why}")),
            None => Ok(ms),
        }
    }

    /// Why the graphics card went away, if it did.
    pub fn lost(&self) -> Option<String> {
        self.lost.get().then(|| self.lost_reason.borrow().clone())
    }
}
