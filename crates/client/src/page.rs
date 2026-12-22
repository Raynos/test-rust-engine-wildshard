//! The page itself: hands the canvas to the drawing worker, passes on the mouse and keys,
//! shows the overlay, and answers scripts through `window.engine2`.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use gpu::js::{get, set};
use js_sys::{Array, Object};
use wasm_bindgen::prelude::*;
use web_sys::{
    Document, HtmlCanvasElement, HtmlElement, KeyboardEvent, MessageEvent, MouseEvent, Window,
};

use crate::camera::keys;
use crate::params::Params;
use crate::report::{self, Facts, FrameRow, JobRow, Now, STATES, frame, job};
use crate::shared::{In, Shared};
use crate::spawn_worker;

const OVERLAY_MS: i32 = 250;

struct Page {
    window: Window,
    shared: Shared,
    query: String,
    seed: RefCell<String>,
    card: RefCell<String>,
    error: RefCell<String>,
    lost: RefCell<String>,
    hidden: Cell<u32>,
}

impl Page {
    fn frames(&self, from: usize, to: usize) -> (usize, Vec<FrameRow>) {
        Shared::rows(&self.shared.frames, frame::ROWS, from, to)
    }

    fn results(&self, brief: bool) -> String {
        let now = |n| self.shared.get(n) as usize;
        let end = |to: usize, all: usize| if to == 0 { all } else { to };
        let (first_frame, frames) = match now(Now::State) {
            0 => (0, Vec::new()),
            _ => self.frames(now(Now::From), end(now(Now::To), now(Now::Frames))),
        };
        let (_, jobs): (_, Vec<JobRow>) = Shared::rows(
            &self.shared.jobs,
            job::ROWS,
            now(Now::FromJob),
            end(now(Now::ToJob), now(Now::Jobs)),
        );
        let performance = self.window.performance();
        report::results(&Facts {
            now: &self.shared.now.to_vec(),
            first_frame,
            frames: &frames,
            jobs: &jobs,
            texts: &[
                ("query", self.query.clone()),
                ("seed", self.seed.borrow().clone()),
                ("card", self.card.borrow().clone()),
                (
                    "browser",
                    self.window.navigator().user_agent().unwrap_or_default(),
                ),
                ("error", self.error.borrow().clone()),
                ("device_lost", self.lost.borrow().clone()),
            ],
            time_origin: performance.map_or(0.0, |p| p.time_origin()),
            hidden: self.hidden.get(),
            brief,
        })
    }

    fn overlay_text(&self) -> String {
        let now = |n| self.shared.get(n);
        let state = STATES[(now(Now::State) as usize).min(4)];
        if !self.error.borrow().is_empty() {
            return format!("{state}\n{}", self.error.borrow());
        }
        let all = now(Now::Frames) as usize;
        let (_, rows) = self.frames(all.saturating_sub(600), all);
        let recent = &rows[rows.len().saturating_sub(121)..];
        let gap = |w: &[FrameRow]| w[1][frame::RAF] - w[0][frame::RAF];
        let gaps = report::spread(recent.windows(2).map(gap));
        let worst = report::spread(rows.windows(2).map(gap)).max;
        let cpu = report::spread(recent.iter().map(|r| r[frame::CPU]));
        let known = || recent.iter().filter(|r| r[frame::GPU] >= 0.0);
        let gpu = report::spread(known().map(|r| r[frame::GPU]));
        let triangles = report::spread(known().map(|r| r[frame::TRIANGLES])).p50;
        let mb = |n| now(n) / 1_048_576.0;
        let camera = if now(Now::Autopilot) == 1.0 {
            "autopilot"
        } else {
            "free"
        };
        format!(
            "{state}   {:.0} x {:.0}\n\
             fps     {:6.1}   worst {worst:5.1} ms in 5 s\n\
             gpu     {:6.2} ms   p99 {:5.2}\n\
             cpu     {:6.2} ms   p99 {:5.2}\n\
             drawn   {:6.2} M triangles of {:.2}\n\
             shaders {:6.0} ready  {:.0} compiling  {:.0} warming  {:.0} waiting\n\
             \x20       {:6.0} done  {:.0} late  {:.0} failed  {:.0} dropped\n\
             memory  {:6.0} MB pools  {:.0} screen  {:.0} wasm\n\
             camera  {camera}  {:.0} m up  {:.0} m/s  cell {:.0} {:.0}",
            now(Now::Width),
            now(Now::Height),
            1000.0 / gaps.mean,
            gpu.p50,
            gpu.p99,
            cpu.p50,
            cpu.p99,
            triangles / 1e6,
            now(Now::SceneTriangles) / 1e6,
            now(Now::Ready),
            now(Now::Compiling),
            now(Now::Warming),
            now(Now::Queued),
            now(Now::Jobs),
            now(Now::Late),
            now(Now::Failed),
            now(Now::Evicted),
            mb(Now::PoolBytes),
            mb(Now::TargetBytes),
            mb(Now::WasmBytes),
            now(Now::HeightAbove),
            now(Now::Speed),
            now(Now::CellX),
            now(Now::CellZ),
        )
    }
}

fn listen<E: wasm_bindgen::convert::FromWasmAbi + 'static>(
    target: &web_sys::EventTarget,
    name: &str,
    f: impl FnMut(E) + 'static,
) {
    let f = Closure::<dyn FnMut(E)>::new(f);
    let _ = target.add_event_listener_with_callback(name, f.as_ref().unchecked_ref());
    f.forget(); // lives as long as the page
}

fn key_bit(code: &str) -> i32 {
    match code {
        "KeyW" => keys::FORWARD,
        "KeyS" => keys::BACK,
        "KeyA" => keys::LEFT,
        "KeyD" => keys::RIGHT,
        "KeyQ" => keys::DOWN,
        "KeyE" => keys::UP,
        _ => 0,
    }
}

fn controls(document: &Document, window: &Window, canvas: &HtmlCanvasElement, shared: &Shared) {
    let held = Rc::new(Cell::new(0));
    let (h, s) = (held.clone(), shared.clone());
    listen(window, "keydown", move |e: KeyboardEvent| {
        if e.meta_key() || e.ctrl_key() || e.alt_key() || e.repeat() {
            return;
        }
        if e.code() == "KeyP" {
            s.add(In::Autopilot, 1);
        }
        h.set(h.get() | key_bit(&e.code()));
        s.store(In::Keys, h.get());
    });
    let (h, s) = (held.clone(), shared.clone());
    listen(window, "keyup", move |e: KeyboardEvent| {
        h.set(h.get() & !key_bit(&e.code()));
        s.store(In::Keys, h.get());
    });
    // Switching away hides the key-up, which would leave the camera flying.
    let s = shared.clone();
    listen(window, "blur", move |_: web_sys::Event| {
        held.set(0);
        s.store(In::Keys, 0);
    });
    let ignore = Closure::<dyn FnMut(JsValue)>::new(|_| {});
    let (c, d) = (canvas.clone(), document.clone());
    listen(canvas, "click", move |_: MouseEvent| {
        if d.pointer_lock_element().is_none() {
            // Chrome gives a promise, and refuses in some windows. Dragging still works then.
            let ask: js_sys::Function = get(&c, "requestPointerLock").unchecked_into();
            if let Ok(p) = ask.call0(&c)
                && let Ok(p) = p.dyn_into::<js_sys::Promise>()
            {
                let _ = p.catch(&ignore);
            }
        }
    });
    let (s, d) = (shared.clone(), document.clone());
    listen(document, "mousemove", move |e: MouseEvent| {
        let dragging = e.buttons() & 1 != 0;
        if dragging || d.pointer_lock_element().is_some() {
            s.add(In::LookX, e.movement_x());
            s.add(In::LookY, e.movement_y());
        }
    });
    let s = shared.clone();
    let wheel = Closure::<dyn FnMut(web_sys::WheelEvent)>::new(move |e: web_sys::WheelEvent| {
        e.prevent_default();
        s.add(In::Wheel, (-e.delta_y()).clamp(-300.0, 300.0) as i32);
    });
    let options = web_sys::AddEventListenerOptions::new();
    options.set_passive(false);
    let _ = canvas.add_event_listener_with_callback_and_add_event_listener_options(
        "wheel",
        wheel.as_ref().unchecked_ref(),
        &options,
    );
    wheel.forget();
}

/// Keeps the worker told of the canvas's size in real screen pixels.
fn watch_size(window: &Window, canvas: &HtmlCanvasElement, shared: &Shared) -> Result<(), JsValue> {
    let ratio = window.device_pixel_ratio();
    shared.store(
        In::Width,
        (canvas.client_width() as f64 * ratio).round() as i32,
    );
    shared.store(
        In::Height,
        (canvas.client_height() as f64 * ratio).round() as i32,
    );
    let (s, w) = (shared.clone(), window.clone());
    let on_size = Closure::<dyn FnMut(Array)>::new(move |entries: Array| {
        let entry = entries.get(0);
        let exact = get(&get(&entry, "devicePixelContentBoxSize"), "0");
        let (width, height) = if exact.is_undefined() {
            let css = get(&entry, "contentRect");
            let side = |n| get(&css, n).as_f64().unwrap_or(0.0) * w.device_pixel_ratio();
            (side("width"), side("height"))
        } else {
            let side = |n| get(&exact, n).as_f64().unwrap_or(0.0);
            (side("inlineSize"), side("blockSize"))
        };
        s.store(In::Width, width.round() as i32);
        s.store(In::Height, height.round() as i32);
    });
    let observer = web_sys::ResizeObserver::new(on_size.as_ref().unchecked_ref())?;
    let options = web_sys::ResizeObserverOptions::new();
    options.set_box(web_sys::ResizeObserverBoxOptions::DevicePixelContentBox);
    observer.observe_with_options(canvas, &options);
    on_size.forget();
    Ok(())
}

/// `window.engine2`, for scripts. `web/README.md` documents it.
fn publish(page: &Rc<Page>) {
    let api = Object::new();
    let p = page.clone();
    let results = Closure::<dyn FnMut(JsValue) -> JsValue>::new(move |brief: JsValue| {
        js_sys::JSON::parse(&p.results(brief.is_truthy())).unwrap_or(JsValue::NULL)
    });
    set(&api, "results", results.as_ref());
    results.forget();
    let p = page.clone();
    let state = Closure::<dyn FnMut() -> JsValue>::new(move || {
        STATES[(p.shared.get(Now::State) as usize).min(4)].into()
    });
    set(&api, "state", state.as_ref());
    state.forget();
    let p = page.clone();
    let reset = Closure::<dyn FnMut()>::new(move || {
        p.shared.put(Now::State, 0.0);
        p.shared.add(In::Reset, 1);
    });
    set(&api, "reset", reset.as_ref());
    reset.forget();
    set(&page.window, "engine2", &api);
}

pub fn start() -> Result<(), JsValue> {
    let window = web_sys::window().ok_or("no window")?;
    let document = window.document().ok_or("no document")?;
    let overlay: HtmlElement = document
        .get_element_by_id("overlay")
        .ok_or("no overlay")?
        .unchecked_into();
    let isolated = get(&window, "crossOriginIsolated").is_truthy();
    if !isolated {
        let text = "This page needs shared memory. Open it through the engine's own server.";
        overlay.set_text_content(Some(text));
        return Err(text.into());
    }
    let shared = Shared::new();
    let query = window.location().search()?;
    let page = Rc::new(Page {
        shared: shared.clone(),
        query: query.clone(),
        seed: RefCell::default(),
        card: RefCell::default(),
        error: RefCell::default(),
        lost: RefCell::default(),
        hidden: Cell::new(document.hidden() as u32),
        window: window.clone(),
    });
    publish(&page);

    let canvas: HtmlCanvasElement = document
        .get_element_by_id("view")
        .ok_or("no canvas")?
        .unchecked_into();
    watch_size(&window, &canvas, &shared)?;
    controls(&document, &window, &canvas, &shared);
    let (p, d) = (page.clone(), document.clone());
    listen(&document, "visibilitychange", move |_: web_sys::Event| {
        p.hidden.set(p.hidden.get() + d.hidden() as u32);
    });

    let off = canvas.transfer_control_to_offscreen()?;
    let worker = spawn_worker(
        "draw",
        &[
            ("canvas", (&off).into()),
            ("shared", shared.to_js()),
            ("query", query.as_str().into()),
        ],
        &Array::of1(&off),
    )?;
    let p = page.clone();
    listen(&worker, "message", move |e: MessageEvent| {
        let text = |name| get(&e.data(), name).as_string();
        for (name, place) in [
            ("seed", &p.seed),
            ("card", &p.card),
            ("error", &p.error),
            ("lost", &p.lost),
        ] {
            if let Some(t) = text(name) {
                *place.borrow_mut() = t;
            }
        }
    });
    let p = page.clone();
    listen(&worker, "error", move |e: web_sys::Event| {
        let text = get(&e, "message")
            .as_string()
            .unwrap_or("the drawing worker failed".into());
        p.error.replace(text);
        p.shared.put(Now::State, 3.0);
    });

    let show = Params::parse(&query).map_or(true, |p| p.overlay);
    if show {
        // The text changes at the start of a frame. Changed at a random moment, it made one
        // frame late every time in some page loads.
        let write = Closure::<dyn FnMut()>::new(move || {
            overlay.set_text_content(Some(&page.overlay_text()));
        });
        let w = window.clone();
        let tick = Closure::<dyn FnMut()>::new(move || {
            let _ = w.request_animation_frame(write.as_ref().unchecked_ref());
        });
        window.set_interval_with_callback_and_timeout_and_arguments_0(
            tick.as_ref().unchecked_ref(),
            OVERLAY_MS,
        )?;
        tick.forget();
    } else {
        overlay.remove();
    }
    Ok(())
}
