//! The way in for a program of its own, in the place of the page: it starts the drawing worker, tells
//! it what the player does, and hears what it says. The program itself is in `crates/app`.

use std::cell::Cell;
use std::sync::Arc;

use gpu::js::{get, obj};
use js_sys::{Array, Float64Array};
use stand::Canvas;
use wasm_bindgen::prelude::*;
use web_sys::{MessageEvent, Worker};

use crate::camera::keys;
use crate::flight::Pose;
use crate::report::{FrameRow, Now, frame};
use crate::shared::{In, Shared};

/// In a browser each worker has a memory of its own and counts in it. Here all threads share one.
pub mod alloc {
    pub fn count() -> u64 {
        0
    }
    pub fn memory_bytes() -> usize {
        0
    }
}

/// Starts a thread for one part of the engine.
pub fn spawn_worker(
    role: &str,
    fields: &[(&str, JsValue)],
    transfer: &Array,
) -> Result<Worker, JsValue> {
    let worker = web_sys::spawn(role, |data| Box::pin(play(data)))?;
    let mut all = vec![("role", role.into())];
    all.extend(fields.iter().map(|(k, v)| (*k, v.clone())));
    worker.post_message_with_transfer(&obj(&all), transfer)?;
    Ok(worker)
}

async fn play(data: JsValue) {
    match get(&data, "role").as_string().as_deref() {
        Some("draw") => crate::draw::start(data).await,
        Some("zone") => crate::loader::start(&data).await,
        Some("shaders") => crate::source::start(&data),
        _ => {}
    }
}

/// What the engine says.
#[derive(Clone, Debug)]
pub enum Said {
    /// It can't go on.
    Error(String),
    /// Anything else that it has a word for: its name and the text.
    Word(String, String),
    /// The request with this number is done.
    Done(u32),
}

/// The words that may be of use to somebody.
const WORDS: [&str; 10] = [
    "warning",
    "lost",
    "again",
    "gpu_error",
    "machine",
    "card",
    "pools",
    "known",
    "seed",
    "zones",
];

/// The running engine, as the thread sees it that started it.
pub struct Engine {
    shared: Shared,
    worker: Worker,
    held: Cell<i32>,
}

/// The key that has this name in a browser.
fn key_bit(code: &str) -> i32 {
    match code {
        "KeyW" => keys::FORWARD,
        "KeyS" => keys::BACK,
        "KeyA" => keys::LEFT,
        "KeyD" => keys::RIGHT,
        "KeyQ" => keys::DOWN,
        "KeyE" => keys::UP,
        "ShiftLeft" | "ShiftRight" => keys::RUN,
        "Space" => keys::JUMP,
        _ => 0,
    }
}

impl Engine {
    /// `query` is what would stand behind the `?` of the page's address: see `web/README.md`.
    pub fn start(
        canvas: &Arc<Canvas>,
        size: [u32; 2],
        query: &str,
        mut hear: impl FnMut(Said) + 'static,
    ) -> Result<Engine, String> {
        let shared = Shared::new();
        shared.store(In::Width, size[0] as i32);
        shared.store(In::Height, size[1] as i32);
        let fields = [
            ("canvas", canvas.to_js()),
            ("shared", shared.to_js()),
            ("query", query.into()),
        ];
        let worker = spawn_worker("draw", &fields, &Array::new());
        let worker = worker.map_err(|e| gpu::js::message(&e))?;
        let (to, from) = std::sync::mpsc::channel();
        let failed = to.clone();
        let on_message = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
            let data = e.data();
            let text = |name| get(&data, name).as_string();
            if let Some(why) = text("error") {
                let _ = to.send(Said::Error(why));
            } else if let Some(why) = text("refused") {
                let _ = to.send(Said::Word("refused".into(), why));
            } else if let Some(id) = get(&data, "id").as_f64() {
                let _ = to.send(Said::Done(id as u32));
            } else {
                for name in WORDS {
                    if let Some(t) = text(name) {
                        let _ = to.send(Said::Word(name.into(), t));
                    }
                }
            }
            from.try_iter().for_each(&mut hear);
        });
        worker.set_onmessage(Some(on_message.as_ref().unchecked_ref()));
        on_message.forget(); // lives as long as the worker
        worker.set_onerror(Some(&gpu::js::callback(move |e| {
            let why = gpu::js::message(&e);
            let _ = failed.send(Said::Error(format!("the drawing thread broke: {why}")));
        })));
        Ok(Engine {
            shared,
            worker,
            held: Cell::new(0),
        })
    }

    /// A key goes down or up. `code` is its name in a browser, such as `KeyW`.
    pub fn key(&self, code: &str, is_down: bool) {
        let bit = key_bit(code);
        let held = self.held.get();
        self.held
            .set(if is_down { held | bit } else { held & !bit });
        self.shared.store(In::Keys, self.held.get());
        let counts = match code {
            "KeyN" => In::Noclip,
            "KeyF" => In::Walk,
            "KeyB" => In::Board,
            "Space" => In::Jump,
            _ => return,
        };
        if is_down {
            self.shared.add(counts, 1);
        }
    }

    /// All keys are up: somebody else has the keyboard now.
    pub fn let_go(&self) {
        self.held.set(0);
        self.shared.store(In::Keys, 0);
    }

    /// The mouse has moved by so many points.
    pub fn look(&self, right: i32, down: i32) {
        self.shared.add(In::LookX, right);
        self.shared.add(In::LookY, down);
    }

    /// Hundredths of a wheel's step, above 0 for ahead.
    pub fn wheel(&self, by: i32) {
        self.shared.add(In::Wheel, by.clamp(-300, 300));
    }

    /// The window has so many real pixels now.
    pub fn resize(&self, size: [u32; 2]) {
        self.shared.store(In::Width, size[0] as i32);
        self.shared.store(In::Height, size[1] as i32);
    }

    /// Puts the camera there, and says `Said::Done(id)` once the picture is as good as it gets.
    pub fn go(&self, id: u32, pose: &Pose) {
        let poses = Float64Array::from(&pose[..]);
        let ask = obj(&[("id", id.into()), ("poses", poses.into())]);
        let _ = self.worker.post_message(&ask);
    }

    /// Wind, water and light stand still, so that two pictures can be compared.
    pub fn hold_still(&self, id: u32) {
        let mode = obj(&[
            ("id", id.into()),
            ("mode", (1 << 12).into()),
            ("detailFrom", Float64Array::from(&[][..]).into()),
        ]);
        let _ = self.worker.post_message(&mode);
    }

    /// Gives the card back in good order. `Now::Gone` says when that is done.
    pub fn leave(&self) {
        let _ = self.worker.post_message(&obj(&[("leave", true.into())]));
    }

    pub fn now(&self, n: Now) -> f64 {
        self.shared.get(n)
    }

    /// The picture has to be black: the air carries somebody through rock.
    pub fn is_dark(&self) -> bool {
        self.now(Now::Dark) == 1.0
    }

    /// How it stands with the body that is seen on foot.
    pub fn hero(&self) -> &'static str {
        crate::hero::HAVE[self.now(Now::Hero) as usize]
    }

    /// The last so many frames: see `report::frame` for what stands where.
    pub fn frames(&self, last: usize) -> Vec<FrameRow> {
        let to = self.now(Now::Frames) as usize;
        let from = to.saturating_sub(last);
        Shared::rows(&self.shared.frames, frame::ROWS, from, to).1
    }
}
