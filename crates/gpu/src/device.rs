//! Opens the graphics card and watches for it being lost.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use js_sys::{JsString, Object};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{GpuAdapter, GpuDevice, GpuErrorFilter, GpuQueue, GpuShaderModule};

use crate::js::{get, list, message, now_ms, obj, set};
use crate::machine::{self, Ours};
use crate::rows::{Card, PoolSizes, Setup, TILES_PER_LAYER};
use crate::wgsl::{HAZE_READ, SUN_READ, TEX_READ, stays};
use format::zone::Blocks;

const KEPT_ERRORS: usize = 8;

/// How long to wait before each try for a card, in milliseconds. After its graphics process died
/// the browser needs a moment to start another.
const PAUSES: [i32; 5] = [0, 500, 1_000, 2_000, 4_000];
/// An iPhone's graphics process may die as the page comes back. A worker that had a card then never gets another: asked for up to 60 s,
/// each time it was refused within 1 ms, while a new page had one after 2 to 5 ms. So two refusals as quick as that are enough.
const AT_ONCE_MS: f64 = 50.0;

/// What helps when the browser gives us no card, although it knows WebGPU.
pub const NO_CARD: &str = "no graphics card is available. Either the browser's graphics process \
    crashed, or its graphics acceleration is off";

/// The page and the app have more words for whoever reads "ASTC" here.
const NO_BLOCKS: &str = "this graphics card can read neither ASTC nor BC7 textures";

/// How the error begins when the card has too little memory.
pub const NO_ROOM: &str = "the graphics card has no room for the pools";
const NEED: &str = "the pools need ";

/// Whether smaller pools may help against this error.
pub fn too_large(error: &str) -> bool {
    error.contains(NO_ROOM) || error.contains(NEED)
}

const REFUSED: &str = "the graphics card refused to open";

/// This page gets no card, or no answer from one. Another page may.
pub fn is_refused(error: &str) -> bool {
    [NO_CARD, REFUSED, NO_ANSWER].iter().any(|e| error.contains(e))
}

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

#[cfg(not(target_arch = "wasm32"))]
use stand::hand::call_after;

#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_name = setTimeout)]
    fn call_after(f: &js_sys::Function, ms: i32);
}

/// Settles after so many milliseconds.
fn after(ms: i32) -> js_sys::Promise {
    js_sys::Promise::new(&mut |done, _| call_after(&done, ms))
}

/// Waits without holding up the frames.
pub async fn sleep(ms: i32) {
    if ms > 0 {
        let _ = JsFuture::from(after(ms)).await;
    }
}

/// Is the page hidden, and is it on a phone, so that nothing should go to the card? iOS stops the drawing worker in the middle of
/// whatever it does there, and an iPhone 13 never woke it again. Whoever draws knows it, see `hides`. It holds on until they
/// have noticed themselves that the page is back, and asked the card.
pub fn is_hidden() -> bool {
    HIDDEN.with_borrow(|hidden| hidden.as_ref().is_some_and(|f| f()))
}

/// From now on `hidden` says so.
pub fn hides(hidden: impl Fn() -> bool + 'static) {
    HIDDEN.set(Some(Box::new(hidden)));
}

/// Whoever says by name what the card refuses. The browser's own words name nothing: "destination texture is not valid".
#[derive(Clone)]
pub(crate) struct Names {
    device: GpuDevice,
    errors: Rc<RefCell<ErrorLog>>,
}
impl Names {
    /// Does it, and writes the name before whatever the card says about it. The world goes on meanwhile.
    pub fn by<T>(&self, name: &'static str, job: impl FnOnce() -> T) -> T {
        self.device.push_error_scope(GpuErrorFilter::Validation);
        self.device.push_error_scope(GpuErrorFilter::OutOfMemory);
        let done = job();
        let answers = [self.device.pop_error_scope(), self.device.pop_error_scope()];
        let errors = self.errors.clone();
        spawn_local(async move {
            for answer in answers {
                // A card that is lost gives no answer, and says so elsewhere.
                if let Ok(e) = JsFuture::from(answer).await
                    && !e.is_null()
                    && !e.is_undefined()
                {
                    errors.borrow_mut().add(format!("{name}: {}", message(&e)));
                }
            }
        });
        done
    }
}

/// Settles once the page isn't hidden, see `is_hidden`.
pub async fn seen() {
    while is_hidden() {
        sleep(HIDDEN_MS).await;
    }
}
const HIDDEN_MS: i32 = 100;

thread_local! {
    /// The page is back, and the card hasn't answered yet: see `Renderer::is_back`.
    static WAKING: Cell<bool> = const { Cell::new(false) };
    static HIDDEN: RefCell<Option<Box<dyn Fn() -> bool>>> = const { RefCell::new(None) };
}
pub(crate) fn wakes(on: bool) {
    WAKING.set(on);
}

/// May anything go to the card now?
pub fn may_go() -> bool {
    !WAKING.get() && !is_hidden()
}

/// Settles once something may go to the card. For whatever is sent between the pictures.
pub async fn free() {
    while !may_go() {
        sleep(HIDDEN_MS).await;
    }
}

/// How the message begins when the card says nothing for too long: a new page may help.
pub const NO_ANSWER: &str = "the graphics card hasn't answered";

/// What the card says to this, or an error if it says nothing for so many times `REST_MS`. Several short waits, because
/// after a sleep of the computer the clock rings before the card can have answered. The outer error is the silence.
pub(crate) async fn heard(
    answer: js_sys::Promise,
    waits: u32,
) -> Result<Result<JsValue, JsValue>, String> {
    for _ in 0..waits {
        let both = js_sys::Array::of2(&answer, &after(REST_MS));
        let first = JsFuture::from(js_sys::Promise::race(&both)).await;
        // The clock says `undefined`, and the card never does.
        if !matches!(&first, Ok(v) if v.is_undefined()) {
            return Ok(first);
        }
    }
    Err(no_answer(waits))
}

/// Does a new device do what it was sent? While the page is hidden that time doesn't count.
async fn answers(done: js_sys::Promise) -> bool {
    for _ in 0..NEW_LOOKS {
        let (began, both) = (now_ms(), js_sys::Array::of2(&done, &after(NEW_LOOK_MS)));
        let _ = JsFuture::from(js_sys::Promise::race(&both)).await;
        // Both say `undefined`, so only the time tells which it was.
        if now_ms() - began < NEW_LOOK_MS as f64 * 0.9 {
            return true;
        }
        seen().await;
    }
    false
}
const NEW_LOOKS: u32 = 10;
const NEW_LOOK_MS: i32 = 500;

fn no_answer(waits: u32) -> String {
    format!("{NO_ANSWER} for {} seconds", waits * REST_MS as u32 / 1000)
}

/// `Gpu::rest` waits no longer than that. It only keeps work from piling up, and a browser may lose the answer.
const REST_MS: i32 = 10_000;
/// But so many times in a row without any answer is a card that does nothing. While a page starts, nobody else would
/// notice that: each wait is news to its loading screen.
const MOST_SILENT: u32 = 3;

pub struct Gpu {
    pub device: GpuDevice,
    pub queue: GpuQueue,
    pub name: String,
    pub has_timestamps: bool,
    /// Shaders may use half floats, if they begin with `enable f16;`. Every Apple chip can.
    pub has_f16: bool,
    /// Its memory is the computer's, with a small one of its own for the picture it draws.
    pub is_apple: bool,
    /// What the pictures' tiles come in.
    pub blocks: Blocks,
    /// What the world is drawn into before tone mapping.
    pub light_format: &'static str,
    /// For pictures that need no alpha.
    pub(crate) small_format: &'static str,
    pub canvas_format: String,
    pub setup: Setup,
    /// So often the browser was asked for a card until this one came.
    pub tries: u32,
    /// So many pages lie in the first of two buffers, 0 if there is only one, and whether that comes late: `PoolSizes::first_piece`.
    pub(crate) first_piece: (u32, bool),
    /// So many of the pages asked for does it get: `PoolSizes::on`.
    pub(crate) pages: u32,
    /// Those are fewer, because it can't take the others later.
    pub(crate) too_narrow: bool,
    lost: Rc<Cell<bool>>,
    lost_reason: Rc<RefCell<String>>,
    /// The longest the card has kept us waiting for something we sent, in milliseconds.
    pub(crate) longest_wait: Rc<Cell<f64>>,
    /// How often in a row `rest` got no answer.
    silent: Cell<u32>,
    pub errors: Rc<RefCell<ErrorLog>>,
    pub(crate) made: Made,
}

/// Pipelines that whoever comes later takes as they are, by their names: all heroes and all crowds are drawn alike.
pub(crate) type Made = Rc<RefCell<std::collections::HashMap<String, JsValue>>>;

/// What `web/worker.js` asked for before this code was here. An adapter opens only one device, so
/// this gives it once.
fn early_adapter() -> Option<js_sys::Promise> {
    let global = js_sys::global();
    let asked = get(&global, "earlyAdapter").dyn_into().ok()?;
    set(&global, "earlyAdapter", &JsValue::UNDEFINED);
    Some(asked)
}

/// What is different here in every text that reads the world: `Gpu::texts`.
#[derive(Clone, Copy)]
pub(crate) struct Texts {
    first_piece: u32,
    sunless: bool,
    low: bool,
    one_mip: bool,
    tight: bool,
    /// `wgsl::THIN`, and `wgsl::thinner` from 2 on. The sun's picture takes it back.
    pub thin: u32,
    /// `wgsl::signs`.
    signs: bool,
    /// `Setup::parts`.
    parts: bool,
}

/// `wgsl::for_graphics` with the page's own strings.
fn for_graphics(code: JsString, low: bool) -> JsString {
    let find = |word: &str, from: usize| usize::try_from(code.index_of(word, from as i32)).ok();
    match stays(low, code.length() as usize, find) {
        Some(parts) => parts.into_iter().fold("".into(), |all: JsString, p| all.concat(&code.slice(p.start as u32, p.end as u32))),
        None => code,
    }
}

/// A module of any shader that reads the world, as this card needs it.
pub(crate) fn world_module(device: &GpuDevice, texts: Texts, code: JsValue) -> GpuShaderModule {
    let [module] = modules_of(device, texts, code, [None]);
    module
}

/// One for each stage of a pipeline: with `Setup::parts` what draws its corners is the same text in most zones, whatever their
/// surfaces do. Without it all stages have the same module.
pub(crate) fn world_stages<const N: usize>(device: &GpuDevice, texts: Texts, code: JsValue, entries: [&str; N]) -> [GpuShaderModule; N] {
    let named = entries.each_ref().map(std::slice::from_ref);
    modules_of(device, texts, code, named.map(Some))
}

fn modules_of<const N: usize>(device: &GpuDevice, texts: Texts, code: JsValue, each: [Option<&[&str]>; N]) -> [GpuShaderModule; N] {
    let text = world_text(texts, code);
    let made = |code: JsValue| device.create_shader_module(obj(&[("code", code)]).unchecked_ref());
    match text.as_string().filter(|_| texts.parts) {
        Some(text) => {
            let mut last: Option<(String, GpuShaderModule)> = None;
            crate::parts::only_each(&text, each).map(|text| match &last {
                Some((same, module)) if *same == text => module.clone(),
                _ => {
                    let module = made(text.as_str().into());
                    last = Some((text, module.clone()));
                    module
                }
            })
        }
        None => {
            let module = made(text);
            each.map(|_| module.clone())
        }
    }
}

fn world_text(texts: Texts, code: JsValue) -> JsValue {
    // With the page's own strings: a zone's texts are none of ours, and a phone copies none for this.
    let less = |code: JsString, lines: &[(&str, &str)]| lines.iter().fold(code, |code, (from, to)| code.replace(from, to));
    let code = match code.dyn_into::<JsString>() {
        Ok(code) => {
            let code = if texts.tight { less(code, &[(crate::wgsl::POINTS[0], crate::wgsl::POINTS[1])]) } else { code };
            let read = Some(&code).filter(|c| texts.signs && crate::wgsl::FAR_LOOKS.iter().any(|t| c.includes(t, 0))).and_then(|c| crate::wgsl::signs(&String::from(c)));
            let code = read.map_or(code, JsString::from);
            let code = if texts.thin > 0 && code.includes(crate::wgsl::THIN[0].0, 0) {
                let half = crate::wgsl::HALF[1 + code.includes(crate::wgsl::HALVES[2], 0) as usize];
                let more = crate::wgsl::thinner(texts.thin, |text| code.includes(text, 0));
                crate::wgsl::THIN.iter().chain(more).fold(code.clone(), |code, (from, to)| code.replace(&from.replace(crate::wgsl::HALF[0], half), &to.replace(crate::wgsl::HALF[0], half)))
            } else {
                code
            };
            let code = if texts.sunless { less(code, &SUN_READ) } else { code };
            let code = if texts.low { less(code, &HAZE_READ) } else { code };
            let code = if texts.one_mip { less(code, &[TEX_READ]) } else { code };
            for_graphics(code, texts.low).into()
        }
        Err(other) => other,
    };
    match code.as_string().filter(|_| texts.first_piece > 0) {
        Some(code) => crate::wgsl::in_two(&code, texts.first_piece).into(),
        None => code,
    }
}

impl Card {
    /// Of what `web/worker.js` asked for, which `Gpu::open` still opens. None if nobody asked, or nothing came.
    pub async fn asked() -> Option<Card> {
        let asked = get(&js_sys::global(), "earlyAdapter").dyn_into().ok()?;
        let adapter = heard(asked, 1).await.ok()?.ok()?;
        if adapter.is_null() {
            return None;
        }
        let adapter: GpuAdapter = adapter.unchecked_into();
        let vendor = adapter.info().vendor().to_lowercase();
        // A browser may keep the name to itself. Among computers only Apple's chips read ASTC.
        let apple = vendor.contains("apple")
            || (vendor.is_empty() && adapter.features().has("texture-compression-astc"));
        Some(Card { apple })
    }
}

impl Gpu {
    /// What `world_module` needs to know. Whoever makes shaders later keeps it.
    pub(crate) fn texts(&self) -> Texts {
        Texts { first_piece: self.first_piece.0, sunless: self.setup.sunless, low: self.setup.low, one_mip: self.setup.one_mip(), tight: self.setup.tight, thin: self.setup.thin, signs: self.setup.signs, parts: self.setup.parts }
    }

    /// With `alpha` the light target can carry `ZoneRow::look` in its alpha. Tries for some
    /// seconds if there is no card.
    pub async fn open(
        sizes: &PoolSizes,
        errors: Rc<RefCell<ErrorLog>>,
        alpha: bool,
        setup: Setup,
    ) -> Result<Gpu, String> {
        let gpu = get(&get(&js_sys::global(), "navigator"), "gpu");
        if gpu.is_undefined() {
            machine::tell(None, None);
            // Browsers hide WebGPU from pages that came over plain http.
            return Err(if get(&js_sys::global(), "isSecureContext").is_truthy() {
                "this browser has no WebGPU".into()
            } else {
                "this address isn't secure: WebGPU needs https, or localhost".into()
            });
        }
        let gpu: web_sys::Gpu = gpu.unchecked_into();
        let mut found = Err(NO_CARD.into());
        let mut at_once = 0;
        for (n, pause) in PAUSES.into_iter().enumerate() {
            sleep(pause).await;
            let asked = now_ms();
            found = Self::try_open(&gpu, sizes, &errors, alpha, setup).await;
            at_once += (now_ms() - asked < AT_ONCE_MS && matches!(&found, Err(e) if e == NO_CARD)) as u32;
            if setup.slept && at_once == 2 {
                break;
            }
            if let Ok(gpu) = &mut found {
                gpu.tries = n as u32 + 1;
            }
            // After a sleep a new one may be as silent as the last, and then only a new page helps.
            if let (true, Ok(gpu)) = (setup.slept, &found)
                && !answers(gpu.queue.on_submitted_work_done().unchecked_into()).await
            {
                gpu.device.destroy();
                return Err(format!("{NO_ANSWER} after a sleep, and neither has a new device"));
            }
            // Nothing but a missing card gets better by waiting.
            if !matches!(&found, Err(e) if e == NO_CARD || setup.slept && e.contains(REFUSED)) {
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
        setup: Setup,
    ) -> Result<Gpu, String> {
        let adapter = match early_adapter() {
            Some(asked) => asked,
            None => {
                let ask = obj(&[("powerPreference", "high-performance".into())]);
                let asked = gpu.request_adapter_with_options(ask.unchecked_ref());
                asked.unchecked_into()
            }
        };
        let adapter = heard(adapter, MOST_SILENT)
            .await?
            .map_err(|_| NO_CARD)?;
        if adapter.is_null() {
            machine::tell(None, None);
            return Err(NO_CARD.into());
        }
        let adapter: GpuAdapter = adapter.unchecked_into();
        let binds = get(&adapter.limits(), "maxStorageBufferBindingSize").as_f64().unwrap_or(0.0);
        let buffers = get(&adapter.limits(), "maxStorageBuffersPerShaderStage").as_f64().unwrap_or(0.0);
        let late = setup.late && !setup.lacks.has("limits");
        let whole = sizes.pages;
        let sizes = &sizes.on(binds, buffers, late);
        let first_piece = sizes.first_piece(binds, buffers, late);
        let in_two = first_piece.0 > 0;
        machine::tell(Some(&adapter), None);

        let has = |name: &str| adapter.features().has(name) && !setup.lacks.has(name);
        // The files hold ASTC, so that costs least. Whoever loads makes BC7 from it for a card that reads only that.
        let (blocks, reads) = if has("texture-compression-astc") {
            (Blocks::Astc, "texture-compression-astc")
        } else if has("texture-compression-bc") {
            (Blocks::Bc7, "texture-compression-bc")
        } else {
            return Err(NO_BLOCKS.into());
        };
        let has_timestamps = setup.clock && has("timestamp-query");
        let small_light = has("rg11b10ufloat-renderable");
        let has_f16 = has("shader-f16");
        let mut features = vec![JsValue::from(reads)];
        if has_timestamps {
            features.push("timestamp-query".into());
        }
        if small_light {
            features.push("rg11b10ufloat-renderable".into());
        }
        if has_f16 {
            features.push("shader-f16".into());
        }

        let biggest = sizes.biggest(first_piece.0);
        let needs = [
            ("maxBufferSize", biggest),
            ("maxStorageBufferBindingSize", biggest),
            (
                "maxTextureArrayLayers",
                sizes.tiles.div_ceil(TILES_PER_LAYER) as f64,
            ),
            // Several steps use all eight that every card has.
            ("maxStorageBuffersPerShaderStage", 8.0 + in_two as u32 as f64),
        ];
        let limits = Object::new();
        for (name, need) in needs {
            let least: f64 = match name {
                "maxTextureArrayLayers" => 256.0,
                "maxBufferSize" => 268_435_456.0,
                _ => 134_217_728.0,
            };
            let have = get(&adapter.limits(), name).as_f64().unwrap_or(0.0);
            let have = if setup.lacks.has("limits") { least } else { have };
            if have < need {
                return Err(format!("{NEED}{name} of {need}, but it is {have} here"));
            }
            // Never ask for less than the default, or other limits could trip over it.
            let default: f64 = match name {
                "maxTextureArrayLayers" => 256.0,
                "maxStorageBuffersPerShaderStage" => 8.0,
                _ => 268_435_456.0,
            };
            set(&limits, name, &need.max(default.min(have)).into());
        }
        // Sent before the card is opened, since that may go wrong.
        let helps = ["shader-f16", "rg11b10ufloat-renderable"];
        let without = helps.into_iter().filter(|f| !has(f)).collect();
        machine::tell(Some(&adapter), Some(Ours { blocks, sizes, in_two, without }));
        let ask = obj(&[
            (
                "requiredFeatures",
                list(&features.iter().collect::<Vec<_>>()),
            ),
            ("requiredLimits", limits.into()),
        ]);
        let asked = adapter.request_device_with_descriptor(ask.unchecked_ref());
        let device = heard(asked.unchecked_into(), MOST_SILENT)
            .await?
            .map_err(|e| format!("{REFUSED}: {}", message(&e)))?;
        let device: GpuDevice = device.unchecked_into();
        // `fresh` comes last, so the helpers get its changed texts.
        let around = [(setup.makers, include_str!("makers.js")), (setup.fresh, include_str!("fresh.js"))];
        for (number, code) in around.into_iter().filter(|a| a.0 > 0) {
            js_sys::Function::new_with_args("device, number, anyway", code)
                .call3(&JsValue::NULL, &device, &number.into(), &crate::js::ANYWAY.into())
                .map_err(|e| message(&e))?;
        }

        if setup.makers > 0 {
            // For `makers.js`, which asks and then reads `rests`.
            let to = device.clone();
            let looks = Closure::<dyn FnMut()>::new(move || set(&to, "rests", &(!may_go()).into()));
            set(&device, "looks", looks.as_ref());
            looks.forget(); // lives as long as the device
        }

        let lost = Rc::new(Cell::new(false));
        let lost_reason = Rc::new(RefCell::new(String::new()));
        let (l, r) = (lost.clone(), lost_reason.clone());
        let on_lost = Closure::once_into_js(move |info: JsValue| {
            if l.replace(true) {
                return; // a test said why already
            }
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
        // Firefox names no card.
        let is_apples = match info.vendor().as_str() {
            "" => blocks == Blocks::Astc,
            vendor => vendor == "apple",
        };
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
            tries: 1,
            queue: device.queue(),
            device,
            name,
            has_timestamps,
            has_f16,
            is_apple: is_apples && !setup.lacks.has("apple"),
            blocks,
            light_format: if alpha { "rgba16float" } else { small_format },
            small_format,
            canvas_format,
            setup,
            first_piece,
            pages: sizes.pages,
            too_narrow: late && sizes.pages < whole,
            lost,
            lost_reason,
            longest_wait: Rc::default(),
            silent: Cell::default(),
            errors: errors.clone(),
            made: Made::default(),
        })
    }

    pub(crate) fn names(&self) -> Names {
        Names { device: self.device.clone(), errors: self.errors.clone() }
    }

    /// From here to `had_room`, note whether the card has memory for what is made.
    pub(crate) fn watch_room(&self) {
        self.device.push_error_scope(GpuErrorFilter::OutOfMemory);
    }

    /// The same for something that comes while pictures are drawn, and that nobody has to have. No word is a no.
    pub(crate) fn room_said(&self) -> impl Future<Output = bool> + use<> {
        let asked = self.device.pop_error_scope();
        async move { matches!(heard(asked.unchecked_into(), MOST_SILENT).await, Ok(Ok(e)) if e.is_null() || e.is_undefined()) }
    }

    pub(crate) async fn had_room(&self, bytes: f64) -> Result<(), String> {
        let asked = self.device.pop_error_scope();
        let refused = heard(asked.unchecked_into(), MOST_SILENT).await?;
        if refused.is_ok_and(|e| !e.is_null() && !e.is_undefined()) {
            let mb = (bytes / 1048576.0).ceil();
            return Err(format!("{NO_ROOM} of {mb} MB"));
        }
        Ok(())
    }

    pub fn longest_wait(&self) -> f64 {
        self.longest_wait.get()
    }

    /// Waits until the card has done everything it was sent, or says nothing for `REST_MS`. Returns the milliseconds
    /// that took.
    pub async fn rest(&self) -> Result<f64, String> {
        let began = now_ms();
        let both = js_sys::Array::of2(&self.queue.on_submitted_work_done(), &after(REST_MS));
        let _ = JsFuture::from(js_sys::Promise::race(&both)).await;
        let ms = now_ms() - began;
        self.longest_wait.set(self.longest_wait.get().max(ms));
        let silent = if ms < REST_MS as f64 * 0.99 { 0 } else { self.silent.get() + 1 };
        self.silent.set(silent);
        match self.lost() {
            Some(why) => Err(format!("the graphics card was lost: {why}")),
            None if silent >= MOST_SILENT => Err(no_answer(silent)),
            None => Ok(ms),
        }
    }

    /// The phone slept, so whatever is under way may never be answered: `makers.js` asks for it again. Without helpers nobody does.
    pub fn woke(&self) {
        if let Some(again) = get(&self.device, "woke").dyn_ref::<js_sys::Function>() {
            let _ = again.call0(&JsValue::NULL);
        }
    }

    /// For tests: the device goes away, as if for this reason.
    pub fn lose(&self, reason: Option<&str>) {
        if let Some(reason) = reason {
            *self.lost_reason.borrow_mut() = reason.into();
            self.lost.set(true);
        }
        self.device.destroy();
    }

    /// Waits until the browser says that a destroyed device is gone, but not for ever, and takes our ear off it.
    pub(crate) async fn is_gone(&self) {
        let _ = heard(get(&self.device, "lost").unchecked_into(), 1).await;
        set(&self.device, "onuncapturederror", &JsValue::NULL);
    }

    /// Why the graphics card went away, if it did.
    pub fn lost(&self) -> Option<String> {
        self.lost.get().then(|| self.lost_reason.borrow().clone())
    }
}
