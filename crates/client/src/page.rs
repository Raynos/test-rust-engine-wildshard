//! The page itself: hands the canvas to the drawing worker, passes on the mouse and keys,
//! shows the overlay, and answers scripts through `window.engine2`.

use std::cell::{Cell, RefCell};
use std::rc::Rc;

use gpu::js::{get, now_ms, obj, set};
use gpu::rows::CELL_METRES;
use js_sys::{Array, Float64Array, Function, Object, Promise};
use wasm_bindgen::prelude::*;
use web_sys::{
    Document, HtmlCanvasElement, HtmlElement, ImageBitmap, KeyboardEvent, MessageEvent, MouseEvent,
    OffscreenCanvas, OffscreenCanvasRenderingContext2d, Window, Worker,
};

use crate::camera::keys;
use crate::params::Asked;
use crate::params::Params;
use crate::report::{self, Facts, FrameRow, JobRow, Now, STATES, frame, job};
use crate::asleep::{Cure, Flight, LOOK_MS, Next, Pictures, Seen, Watch};
use crate::shared::{In, Shared, UNDER_WAY};
use crate::spawn_worker;
use crate::who::Called;

/// How often it is looked whether the player still waits for solid shapes.
const WAITS_MS: i32 = 100;
/// Milliseconds between two looks whether the picture has to go dark. A wind goes 1.5 m in that time.
const DARK_MS: i32 = 50;
/// A card that isn't open again after so many looks won't be: 30 s. Then only a new page helps.
const REOPEN_LOOKS: u32 = 120;
/// So long after an error in the drawing worker it is looked whether it has drawn so many pictures more.
const AFTER_ERROR_MS: i32 = 1000;
const GOES_ON: f64 = 3.0;
const OVERLAY_MS: i32 = 250;
/// Where `web/live.js` writes the milliseconds to the server and back, or -1.
const LATENCY: u32 = 13;
/// How long leaving the page may wait for the graphics card, in milliseconds.
const LEAVE_MS: f64 = 250.0;
/// The same where the page itself says when it goes, and nothing has to stand still for it.
const LEAVE_WELL_MS: f64 = 1_500.0;
/// So long the browser then has to take back the memory.
const TAKE_BACK_MS: i32 = 200;

struct Page {
    window: Window,
    shared: Shared,
    query: String,
    card: RefCell<String>,
    /// What the browser says about the machine, a line for each fact.
    machine: RefCell<String>,
    /// The size of the pools, by name.
    pools: RefCell<String>,
    /// The same while the page starts, for `START_MARK`.
    starts: RefCell<Option<String>>,
    /// The names of the kinds of zone, a line for each.
    zones: RefCell<String>,
    error: RefCell<String>,
    lost: RefCell<String>,
    hidden: Cell<u32>,
    /// How often it came back into view, and whether the drawing worker is known not to answer any more.
    returns: Cell<u32>,
    is_dead: Cell<bool>,
    /// The pictures there were when the card was last opened anew, until more have come.
    remade: Cell<Option<f64>>,
    gpu_errors: RefCell<Vec<String>>,
    warnings: RefCell<Vec<String>>,
    /// What E does where one stands. Empty: nothing.
    offers: RefCell<String>,
    worker: RefCell<Option<Worker>>,
    /// Promises we gave out: a number, the scenario's name, and how to settle it. Number 0
    /// is `ready`.
    open: RefCell<Vec<Open>>,
    next_id: Cell<u32>,
    /// Requests made before the worker could take them.
    early: RefCell<Option<Vec<JsValue>>>,
    /// Of the numbers in the corner only the first line: pictures a second, the longest, and the way to the server and back.
    is_short: Cell<bool>,
    /// So many frames there were when the page was last seen again. What lies before tells nothing of how it runs.
    seen_from: Cell<usize>,
    /// How the line to the others stands: `web/live.js` says what is where.
    line: RefCell<Option<js_sys::Int32Array>>,
    /// Seconds in flight without a picture, whatever the drawing worker says.
    stands: Cell<f64>,
    /// Whether the numbers show in the corner.
    numbers: Cell<bool>,
}

/// The bare name of a kind of zone by its number, counted from 1. `names` has a line for each.
fn kind_name(names: &str, number: f64) -> Option<&str> {
    let name = names.lines().nth((number as usize).wrapping_sub(1))?;
    let bare = ["all-", "ten-"].iter().find_map(|p| name.strip_prefix(p));
    Some(bare.unwrap_or(name))
}

struct Open {
    id: u32,
    scenario: String,
    resolve: Function,
    reject: Function,
}

impl Page {
    /// Phones close a browser that was put away without a word. So while nobody sees the page, its end says nothing of its size.
    fn mark_start(&self) {
        let hidden = self.window.document().is_some_and(|d| d.hidden());
        match &*self.starts.borrow() {
            Some(_) if hidden => marks(&self.window, "removeItem", &[START_MARK]),
            Some(name) => marks(&self.window, "setItem", &[START_MARK, name]),
            None => JsValue::NULL,
        };
    }

    /// Stops all that draws and loads and gives its memory back, for a page that then loads itself again. In the same tab the old
    /// one's memory else still counts while the new one starts, and on an iPhone 13 both together were too much. Nothing can be
    /// drawn after it.
    fn leave(&self) -> Promise {
        let (worker, shared) = (self.worker.borrow().clone(), self.shared.clone());
        wasm_bindgen_futures::future_to_promise(async move {
            if let Some(worker) = worker {
                let _ = worker.post_message(&obj(&[("leave", true.into())]));
                let until = now_ms() + LEAVE_WELL_MS;
                while shared.get(Now::Gone) == 0.0 && now_ms() < until {
                    gpu::device::sleep(20).await;
                }
                worker.terminate(); // and with it the loaders, which are its own
                gpu::device::sleep(TAKE_BACK_MS).await;
            }
            Ok(JsValue::UNDEFINED)
        })
    }

    fn promise(&self, id: u32, scenario: String) -> Promise {
        Promise::new(&mut |resolve, reject| {
            self.open.borrow_mut().push(Open {
                id,
                scenario: scenario.clone(),
                resolve,
                reject,
            });
        })
    }

    /// Sends a request to the drawing worker, and gives a promise of its answer.
    fn ask(&self, scenario: String, fields: &[(&str, JsValue)]) -> JsValue {
        let id = self.next_id.get() + 1;
        self.next_id.set(id);
        let promise = self.promise(id, scenario);
        if !self.error.borrow().is_empty() {
            self.fail(&self.error.borrow());
            return promise.into();
        }
        let mut all = vec![("id", id.into())];
        all.extend(fields.iter().map(|(k, v)| (*k, v.clone())));
        self.send(obj(&all).into());
        promise.into()
    }

    fn send(&self, message: JsValue) {
        match (&mut *self.early.borrow_mut(), &*self.worker.borrow()) {
            (Some(early), _) => early.push(message),
            (None, Some(w)) => drop(w.post_message(&message)),
            _ => {}
        }
    }

    /// True while the engine is drawing frames.
    fn flying(&self) -> bool {
        self.early.borrow().is_none() && matches!(self.shared.get(Now::State) as u32, 0..=2)
    }

    /// The player is in the world, whether or not all of it is there: the state says "loading" until then. Without a menu the engine
    /// lets one in by itself.
    fn is_in_world(&self) -> bool {
        let menu = get(&self.window, "menu");
        let mode = get(&menu, "mode").dyn_into::<Function>();
        match mode.ok().and_then(|f| f.call0(&menu).ok()).and_then(|m| m.as_string()).as_deref() {
            None | Some("gone") => self.shared.get(Now::FliesAt) > 0.0 || self.shared.get(Now::State) != crate::draw::LOADING,
            Some(mode) => ["flying", "touring", "map", "paused", "measuring"].contains(&mode),
        }
    }

    fn send_panel(&self, panel: &Panel, text: &[(String, &str)], is_short: bool) {
        let window = self.window.inner_width().ok().and_then(|w| w.as_f64());
        let width = self.shared.get(Now::Width);
        let scale = panel.scale(width, window.unwrap_or(width));
        let (Ok(picture), Some(worker)) = (panel.picture(text, scale, is_short),&*self.worker.borrow())
        else {
            return;
        };
        // Without an edge it isn't drawn.
        let shown = self.numbers.get() as u8 as f64;
        let edge = (Panel::EDGE * scale).round() * shown;
        let message = obj(&[("panel", (&picture).into()), ("edge", edge.into())]);
        let _ = worker.post_message_with_transfer(&message, &Array::of1(&picture));
    }

    fn take_open(&self, id: u32) -> Option<Open> {
        let mut open = self.open.borrow_mut();
        let i = open.iter().position(|o| o.id == id)?;
        Some(open.remove(i))
    }

    fn fail(&self, why: &str) {
        let error = js_sys::Error::new(why);
        for o in self.open.take() {
            let _ = o.reject.call1(&JsValue::NULL, &error);
        }
    }

    /// Loads the page once more, because it can't go on. Too often in a minute, and it says so.
    fn again(&self, why: &str, within_ms: f64) {
        self.again_as("The graphics card was lost", why, within_ms);
    }

    fn again_as(&self, what: &str, why: &str, within_ms: f64) {
        if !self.loads_again(what, why, "error", AGAIN_MARK, MANY_AGAIN, within_ms) {
            self.stops(what, why);
        }
    }

    /// No card any more after a sleep. An iPhone's page then got none in five tries over 7.5 s: Safari's graphics process had gone. By
    /// `fresh.html` the next page gets a new process.
    fn no_card(&self, why: &str) {
        let what = "After a sleep this page got no graphics card any more";
        if !self.loads_again(what, why, "slept", STILL_MARK, MANY_STILL, STILL_MS) {
            self.gives_up(why);
        }
    }

    /// The whole screen says why it can't go on.
    fn stops(&self, what: &str, why: &str) {
        self.gives_up(&format!(
            "{what}: {why}. Please close other programs and tabs, \
             and load the page again."
        ));
    }

    fn gives_up(&self, text: &str) {
        if let Ok(loading) = get(&self.window, "loadingScreen").dyn_into::<Function>() {
            let _ = loading.call1(&JsValue::NULL, &obj(&[("error", text.into())]));
        }
        self.shared.put(Now::State, crate::draw::FAILED);
        self.error.replace(text.into());
        self.fail(text);
    }

    /// The same for a picture that stands still. After the second time in five minutes the player decides: one line with a button, over
    /// the picture as it is. `how` is for `web/states.js`: "slept" or "stood".
    fn again_for_pictures(&self, how: &str, why: &str) {
        if self.loads_again("The picture stood still", why, how, STILL_MARK, MANY_STILL, STILL_MS) {
            return;
        }
        if !self.is_in_world() {
            self.stops("This page came to a standstill", why);
        } else {
            web_sys::console::warn_1(&format!("The picture stands still, and it was loaded again {MANY_STILL} times already: {why}").into());
            self.warnings.borrow_mut().push(why.into());
            self.tell_states("gaveUp", "");
        }
    }

    fn tell_states(&self, name: &str, what: &str) {
        let states = get(&self.window, "states");
        if let Ok(tell) = get(&states, name).dyn_into::<Function>() {
            let _ = tell.call1(&states, &what.into());
        }
    }

    /// Loads the page again, unless that was so `many` times within so many milliseconds. Says whether it does. `how`: what
    /// `web/states.js` says about it. After a sleep it goes by `fresh.html`, for a new process of the browser's.
    fn loads_again(&self, what: &str, why: &str, how: &str, mark: &str, many: usize, within_ms: f64) -> bool {
        let now = js_sys::Date::now();
        let before = store(&self.window, "sessionStorage", "getItem", &[mark]);
        let mut times: Vec<f64> = before
            .as_string()
            .unwrap_or_default()
            .split(' ')
            .filter_map(|t| t.parse().ok())
            .filter(|t| now - t < AGAIN_SLOW_MS)
            .collect();
        if times.iter().filter(|t| now - **t < within_ms).count() < many {
            times.push(now);
            let times: Vec<String> = times.iter().map(f64::to_string).collect();
            let with = [mark, &times.join(" ")];
            store(&self.window, "sessionStorage", "setItem", &with);
            // Without a store nobody could count, and it would go on for ever.
            let kept = store(&self.window, "sessionStorage", "getItem", &[mark]);
            if kept.as_string().as_deref() == Some(with[1]) {
                web_sys::console::warn_1(&format!("Loading the page again: {why}").into());
                let loading = get(&self.window, "loadingScreen");
                if let Ok(tell) = get(&loading, "reloads").dyn_into::<Function>() {
                    let _ = tell.call1(&loading, &format!("{what}: {why}").into());
                }
                // The next page goes on where this one was, and says why.
                self.tell_states("stood", how);
                // The word has to be on the screen before the page goes.
                // It never waits for a word of the worker: one that hangs in a call to the graphics card hears no goodbye. That one is ended
                // first, so that its memory comes back. The new load has a timer of its own, set before that.
                let (window, dead) = (self.window.clone(), self.is_dead.get().then(|| self.worker.take()).flatten());
                let wait = SAYS_MS + if dead.is_some() { TAKE_BACK_MS } else { 0 };
                let fresh = how == "slept";
                later(&self.window, wait, move || match fresh {
                    true => wasm_bindgen_futures::spawn_local(goes_fresh(window.clone())),
                    false => drop(window.location().reload()),
                });
                if let Some(worker) = dead {
                    later(&self.window, SAYS_MS, move || worker.terminate());
                }
                return true;
            }
        }
        false
    }

    /// The worker's answer to a request.
    fn answered(&self, id: u32, data: &JsValue) {
        let Some(o) = self.take_open(id) else { return };
        if let Some(why) = get(data, "refused").as_string() {
            let _ = o.reject.call1(&JsValue::NULL, &js_sys::Error::new(&why));
            return;
        }
        let n = |name| get(data, name).as_f64().unwrap_or(0.0);
        let mut value = JsValue::UNDEFINED;
        if !get(data, "pages").is_undefined() {
            value = data.clone();
        }
        if let Some(finished) = get(data, "finished").as_bool() {
            let mut errors = self.gpu_errors.borrow().clone();
            let lost = self.lost.borrow();
            if !lost.is_empty() {
                errors.push(format!("device lost: {lost}"));
            }
            let text = report::played(
                &report::Played {
                    scenario: &o.scenario,
                    finished,
                    seconds: n("seconds"),
                    frames: n("frames"),
                    late_shaders: n("late"),
                    most_pipelines: n("pipelines"),
                    adapter: &self.card.borrow(),
                    errors: &errors,
                },
                &self.shared.now.to_vec(),
                (crate::draw::FOV_Y as f64).to_degrees().round(),
            );
            value = js_sys::JSON::parse(&text).unwrap_or(JsValue::NULL);
        }
        let _ = o.resolve.call1(&JsValue::NULL, &value);
    }

    fn frames(&self, from: usize, to: usize) -> (usize, Vec<FrameRow>) {
        Shared::rows(&self.shared.frames, self.shared.frames_kept(), from, to)
    }

    fn results(&self, brief: bool) -> String {
        let now = |n| self.shared.get(n) as usize;
        let end = |to: usize, all: usize| if to == 0 { all } else { to };
        let (first_frame, mut frames) = match now(Now::State) {
            0 => (0, Vec::new()),
            _ => self.frames(now(Now::From), end(now(Now::To), now(Now::Frames))),
        };
        let (_, mut jobs): (_, Vec<JobRow>) = Shared::rows(
            &self.shared.jobs,
            job::ROWS,
            now(Now::FromJob),
            end(now(Now::ToJob), now(Now::Jobs)),
        );
        let performance = self.window.performance();
        let time_origin = performance.map_or(0.0, |p| p.time_origin());
        // The worker's clock started later than the page's.
        let later = self.shared.get(Now::ClockStart) - time_origin;
        let times = [frame::RAF, frame::START, frame::SUBMIT, frame::DONE];
        report::shift(&mut frames, &times, later);
        let times = [job::ASKED, job::STARTED, job::FINISHED, job::READY];
        report::shift(&mut jobs, &times, later);
        report::results(&Facts {
            now: &self.shared.now.to_vec(),
            first_frame,
            frames: &frames,
            jobs: &jobs,
            texts: &[
                ("query", self.query.clone()),
                ("card", self.card.borrow().clone()),
                ("machine", self.machine.borrow().clone()),
                ("pools", self.pools.borrow().clone()),
                (
                    "browser",
                    self.window.navigator().user_agent().unwrap_or_default(),
                ),
                ("error", self.error.borrow().clone()),
                ("device_lost", self.lost.borrow().clone()),
            ],
            time_origin,
            warnings: &self.warnings.borrow(),
            hidden: self.hidden.get(),
            brief,
        })
    }

    /// The zone the camera is in and the one it looks at, so that anybody can say where
    /// something is wrong.
    fn zones(&self) -> String {
        let now = |n| self.shared.get(n);
        let names = self.zones.borrow();
        let name = |n| kind_name(&names, now(n)).unwrap_or("no zone");
        format!(
            "{} {:.0} {:.0}   ahead {} {:.0} {:.0}",
            name(Now::ZoneHere),
            now(Now::CellX),
            now(Now::CellZ),
            name(Now::ZoneAhead),
            now(Now::AheadX),
            now(Now::AheadZ),
        )
    }

    /// Where the player is, as of the last frame, or null while there is no world. It only reads shared
    /// memory, so anybody may ask in every frame.
    fn place(&self) -> JsValue {
        let now = |n| self.shared.get(n);
        if !self.flying() || now(Now::Frames) == 0.0 {
            return JsValue::NULL;
        }
        let pitch = CELL_METRES as f64;
        let [(cx, x), (cz, z)] = [Now::WorldX, Now::WorldZ].map(|n| {
            let cell = (now(n) / pitch).round();
            (cell, now(n) - cell * pitch)
        });
        let names = self.zones.borrow();
        let kind = kind_name(&names, now(Now::KindHere));
        obj(&[
            ("x", x.into()),
            ("y", now(Now::WorldY).into()),
            ("z", z.into()),
            ("heading", now(Now::Heading).into()),
            ("pitch", now(Now::Pitch).into()),
            ("cell", Array::of2(&cx.into(), &cz.into()).into()),
            ("kind", kind.map_or(JsValue::NULL, JsValue::from)),
            ("walking", (now(Now::Way) == 2.0).into()),
            ("riding", (now(Now::Rides) == 1.0).into()),
            ("clock", now(Now::Clock).into()),
            (
                "water",
                Some(now(Now::WaterHere)).filter(|h| *h > -1e5).into(),
            ),
            ("lifted", now(Now::Lifted).into()),
            (
                "offers",
                Some(self.offers.borrow().as_str()).filter(|w| !w.is_empty()).into(),
            ),
            ("eye", {
                let [x, y, z] = [Now::EyeX, Now::EyeY, Now::EyeZ].map(|n| now(n).into());
                Array::of3(&x, &y, &z).into()
            }),
            ("dark", (now(Now::Dark) == 1.0).into()),
            ("swims", now(Now::Swims).into()),
            ("mount", now(Now::Mount).into()),
            // What the buttons on a phone go by: whether what is ridden goes up and down, or jumps, and what would come.
            ("rides", report::ride_word(now(Now::Mount) as u8).into()),
            ("steed", {
                let n = now(Now::Steed);
                (n >= 0.0).then(|| crate::steeds::Steed::told(n as u8).map_or("", |s| s.name)).into()
            }),
            ("people", (now(Now::Others) + 1.0).into()),
        ])
        .into()
    }

    /// How the player moves, and what each key does.
    fn moves(&self) -> String {
        report::moves(|n| self.shared.get(n))
    }

    /// The loading screen's ear, from `web/loading.js`, if that screen is there. It hears all the
    /// worker says, and may ask for the numbers of the moment and the shaders that were made.
    fn loading(self: &Rc<Self>) -> Option<Function> {
        let ear: Function = get(&self.window, "loadingScreen").dyn_into().ok()?;
        let p = self.clone();
        let (seen, longest) = (Cell::new(0), Cell::new(0.0f64));
        let counts = Closure::<dyn FnMut() -> JsValue>::new(move || {
            let all = p.shared.get(Now::Frames) as usize;
            let (_, rows) = p.frames(seen.replace(all).saturating_sub(1), all);
            for w in rows.windows(2) {
                longest.set(longest.get().max(w[1][frame::RAF] - w[0][frame::RAF]));
            }
            let fields = [
                ("frames", Now::Sent),
                ("waiting", Now::Queued),
                ("compiling", Now::Compiling),
                ("warming", Now::Warming),
                ("shaders", Now::Ready),
                ("failed", Now::Failed),
                ("making", Now::Making),
                ("pages", Now::Pages),
                ("tiles", Now::Tiles),
                ("coming", Now::PagesWaiting),
                ("lists", Now::Lists),
                ("width", Now::Width),
                ("height", Now::Height),
                ("poolBytes", Now::PoolBytes),
                ("targetBytes", Now::TargetBytes),
                ("wasmBytes", Now::WasmBytes),
                ("passes", Now::Frames),
                ("beats", Now::Beat),
                ("pass", Now::Pass),
                ("sentBytes", Now::Written),
                ("cardWait", Now::LongestWait),
                ("listsFull", Now::ListsFull),
                ("crowded", Now::Crowded),
                ("crowdedFrom", Now::CrowdedFrom),
                ("roomsShort", Now::ModelRoomsShort),
            ];
            let numbers = fields.map(|(name, n)| (name, p.shared.get(n).into()));
            let numbers = obj(&numbers);
            set(&numbers, "longest", &longest.get().into());
            numbers.into()
        });
        set(&ear, "counts", counts.as_ref());
        counts.forget(); // lives as long as the page
        let p = self.clone();
        let jobs = Closure::<dyn FnMut(u32) -> JsValue>::new(move |from: u32| {
            let all = p.shared.get(Now::Jobs) as usize;
            let (_, rows): (_, Vec<JobRow>) =
                Shared::rows(&p.shared.jobs, job::ROWS, (from as usize).min(all), all);
            let made = rows.iter().map(|r| {
                let ms = r[job::FINISHED] - r[job::STARTED];
                Array::of3(
                    &r[job::WHICH].into(),
                    &ms.into(),
                    &(r[job::OK] == 1.0).into(),
                )
            });
            made.collect::<Array>().into()
        });
        set(&ear, "jobs", jobs.as_ref());
        jobs.forget();
        Some(ear)
    }

    /// Milliseconds to the server and back, while there is a line that answers.
    fn latency(&self) -> Option<i32> {
        let line = self.line.borrow();
        let ms = line.as_ref()?.get_index(LATENCY);
        (ms >= 0).then_some(ms)
    }

    /// Pictures a second over the last 2 s and the longest wait for one in 5 s, as the long table has them, but only since the page is
    /// seen again. None: nothing was drawn since.
    fn pace(&self) -> Option<(f64, f64)> {
        let all = self.shared.get(Now::Frames) as usize;
        let (_, rows) = self.frames(all.saturating_sub(600).max(self.seen_from.get()), all);
        let recent = &rows[rows.len().saturating_sub(121)..];
        let gap = |w: &[FrameRow]| w[1][frame::RAF] - w[0][frame::RAF];
        let gaps = report::spread(recent.windows(2).map(gap));
        let worst = report::spread(rows.windows(2).map(gap)).max;
        (gaps.n > 0 && gaps.mean > 0.0).then(|| (1000.0 / gaps.mean, worst))
    }

    /// The one line, each part with its colour.
    fn short_text(&self) -> Vec<(String, &'static str)> {
        let (pace, latency) = (self.pace(), self.latency());
        let fps = pace.map_or("-- fps".into(), |(fps, worst)| format!("{fps:.0} fps   longest {worst:.0} ms"));
        let line = latency.map_or("line --".into(), |ms| format!("line {ms} ms"));
        vec![(fps, report::pace_colour(pace)), (line, report::line_colour(latency))]
    }

    /// What is missing in the picture, by why and by the three kinds of thing that most are missing of.
    fn left_out(&self) -> String {
        let now = |n| self.shared.get(n);
        let all = now(Now::Absent);
        if all <= 0.0 {
            return if all < 0.0 { "not counted" } else { "left out: 0" }.into();
        }
        let whys = [("not asked for", Now::MissingUnasked), ("on the way", Now::MissingComing), ("waiting", Now::MissingHeld), ("no room in the list", Now::MissingNoRoom)];
        let whys: Vec<_> = whys.iter().filter(|w| now(w.1) > 0.0).map(|w| format!("{} {}", now(w.1), w.0)).collect();
        let names = self.zones.borrow();
        let kinds = [Now::MissingMost, Now::MissingSecond, Now::MissingThird].map(now);
        let kinds: Vec<_> = kinds.iter().filter(|k| **k > 0.0).map(|k| {
            let (kind, k) = ((k / 2f64.powi(40)).floor(), k % 2f64.powi(40));
            format!("{} of {} {:.0}", k % 2f64.powi(24), kind_name(&names, kind).unwrap_or("a zone"), (k / 2f64.powi(24)).floor())
        }).collect();
        format!("left out: {all} ({}): {}", whys.join(", "), kinds.join(", "))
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
        let column = |c: usize| recent.iter().map(move |r| r[c]);
        let gpu = match report::spread(column(frame::GPU).filter(|v| *v >= 0.0)) {
            s if s.n > 0 => format!("{:6.2} ms   p99 {:5.2}", s.p50, s.p99),
            _ => "not timed".into(),
        };
        let triangles = report::spread(column(frame::TRIANGLES).filter(|v| *v > 0.0));
        let triangles = if triangles.n > 0 { triangles.p50 } else { 0.0 };
        let mb = |n| now(n) / 1_048_576.0;
        let camera = if now(Now::Autopilot) == 1.0 {
            "autopilot"
        } else {
            "free"
        };
        let (moves, zones, left) = (self.moves(), self.zones(), self.left_out());
        let line = self.latency();
        let line = line.map_or("no answer from a server".into(), |ms| format!("{ms} ms to the server and back"));
        let passes = if now(Now::Passes) == 2.0 { "2 passes" } else { "1 pass" };
        // Only the test scene knows how many there are in all.
        // More than twice what the list holds can't be drawn. Then the count is wrong, and detail is steered by it.
        let wrong = if triangles > 2.0 * now(Now::ListTriangles).max(1.0) { " RED: the list holds no half of that" } else { "" };
        let of = match now(Now::SceneTriangles) {
            0.0 => String::new(),
            all => format!(" of {:.2}", all / 1e6),
        };
        format!(
            "{state}   {:.0} x {:.0}\n\
             FPS     {:6.1}   worst {worst:5.1} ms in 5 s\n\
             gpu     {gpu}\n\
             cpu     {:6.2} ms   p99 {:5.2}\n\
             drawn   {:6.2} M triangles{of}{wrong}   {passes}\n\
             left    {left}\n\
             detail  land {:.0}%   copies {:.0}%   picture {:.0}%   own look {:.0} m\n\
             shaders {:6.0} ready  {:.0} compiling  {:.0} warming  {:.0} waiting\n\
             \x20       {:6.0} done  {:.0} late  {:.0} failed  {:.0} dropped\n\
             memory  {:6.0} MB pools  {:.0} screen  {:.0} wasm\n\
             camera  {camera}  {:.0} m up  {:.0} m/s\n\
             zone    {zones}\n\
             line    {line}\n\
             {moves}",
            now(Now::Width),
            now(Now::Height),
            1000.0 / gaps.mean,
            cpu.p50,
            cpu.p99,
            triangles / 1e6,
            now(Now::Quality) * now(Now::Shrunk) * 100.0,
            now(Now::CopyDetail) * 100.0,
            now(Now::Picture) * 100.0,
            now(Now::LiveReach),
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
        // `Up` is a button on a phone, which has another one for what E does.
        "KeyE" | "Up" => keys::UP,
        "ShiftLeft" | "ShiftRight" => keys::RUN,
        "Space" => keys::JUMP,
        _ => 0,
    }
}

/// Tells the player when a key could change nothing: a zone may have no solid shapes.
fn say_why(window: &Window, shared: &Shared) {
    let (w, shared) = (window.clone(), shared.clone());
    let look = move || {
        let is = |n: Now| shared.get(n) as u32;
        let text = match (is(Now::Way), is(Now::SolidHere)) {
            _ if is(Now::WalkRefused) == 1 => {
                "This zone has no solid shapes yet. You can't walk here."
            }
            (1, 1) => "This zone has no solid shapes yet. You still fly through everything.",
            _ => return,
        };
        note(&w, text);
    };
    // By then the drawing worker has taken the key, and has said what came of it.
    later(window, 150, look);
}

/// What the player waits for, on the screen for as long as they do.
fn say_waits(window: &Window, shared: &Shared) -> Result<(), JsValue> {
    let (w, shared, line) = (window.clone(), shared.clone(), RefCell::new(None));
    let line: RefCell<Option<(&str, web_sys::Element)>> = line;
    let (told, glass) = (Cell::new(false), is_phone(window));
    let look = Closure::<dyn FnMut()>::new(move || {
        if shared.get(Now::AtEnd) == 1.0 && !told.replace(true) {
            note(&w, "The world ends here.");
        }
        let (waits, way) = (shared.get(Now::SolidWaits), shared.get(Now::Way) as u32);
        let text = (waits > 0.0).then(|| crate::feet::waits_for(way, waits == 2.0, glass));
        let text = if waits == 3.0 { Some(crate::feet::no_ground(glass)) } else { text };
        let comes = shared.get(Now::BoardWaits) == 1.0;
        let text = text.or(comes.then_some("The hoverboard is on its way."));
        let text = text.or(match shared.get(Now::HorseWaits) as u32 {
            1 => Some("Your ride is on its way."),
            2 => Some("Your ride can't come: the graphics card or the server doesn't show it."),
            3 => Some("No room to get off here."),
            4 => Some("No mount here."),
            _ => None,
        });
        let line = &mut *line.borrow_mut();
        if line.as_ref().map(|(said, _)| *said) == text {
            return;
        }
        if let Some((_, old)) = line.take() {
            old.remove();
        }
        *line = text.and_then(|t| Some((t, line_on_screen(&w, "waits", t)?)));
    });
    window.set_interval_with_callback_and_timeout_and_arguments_0(
        look.as_ref().unchecked_ref(),
        WAITS_MS,
    )?;
    look.forget(); // lives as long as the page
    Ok(())
}

/// A black sheet over the picture while the air carries somebody through rock.
fn go_dark(window: &Window, shared: &Shared) -> Result<(), JsValue> {
    let (w, shared, sheet) = (window.clone(), shared.clone(), RefCell::new(None));
    let sheet: RefCell<Option<web_sys::Element>> = sheet;
    let was = Cell::new(false);
    let look = Closure::<dyn FnMut()>::new(move || {
        let dark = shared.get(Now::Dark) == 1.0;
        if dark == was.replace(dark) {
            return;
        }
        let mut sheet = sheet.borrow_mut();
        let sheet = match &*sheet {
            Some(s) => s,
            None => {
                let Some(s) = w.document().and_then(|d| {
                    let s = d.create_element("div").ok()?;
                    s.set_id("dark");
                    d.body()?.append_child(&s).ok()?;
                    Some(s)
                }) else {
                    return;
                };
                sheet.insert(s)
            }
        };
        let _ = sheet.set_attribute(
            "style",
            &format!(
                "position:fixed;inset:0;background:#000;pointer-events:none;z-index:1;\
                 opacity:{};transition:opacity {}ms linear",
                dark as u8,
                if dark { 120 } else { 350 },
            ),
        );
    });
    window.set_interval_with_callback_and_timeout_and_arguments_0(
        look.as_ref().unchecked_ref(),
        DARK_MS,
    )?;
    look.forget(); // lives as long as the page
    Ok(())
}

fn later(window: &Window, ms: i32, f: impl FnOnce() + 'static) {
    let f = Closure::once_into_js(f);
    let _ = window.set_timeout_with_callback_and_timeout_and_arguments_0(f.unchecked_ref(), ms);
}

/// A line on the screen for a few seconds.
fn note(window: &Window, text: &str) {
    if let Some(line) = line_on_screen(window, "note", text) {
        later(window, 5000, move || line.remove());
    }
}

/// In place of the last one with the same `id`.
fn line_on_screen(window: &Window, id: &str, text: &str) -> Option<web_sys::Element> {
    let document = window.document()?;
    if let Some(old) = document.get_element_by_id(id) {
        old.remove();
    }
    let line = document.create_element("div").ok()?;
    line.set_id(id);
    line.set_text_content(Some(text));
    let _ = line.set_attribute("role", "status");
    let _ = line.set_attribute(
        "style",
        "position:fixed;left:50%;bottom:12%;transform:translateX(-50%);padding:10px 18px;\
         font:15px/1.4 ui-monospace,Menlo,monospace;color:#fff;background:#000c;\
         border-radius:4px;pointer-events:none;z-index:15",
    );
    document.body()?.append_child(&line).ok()?;
    Some(line)
}

fn controls(document: &Document, window: &Window, canvas: &HtmlCanvasElement, shared: &Shared) {
    let held = Rc::new(Cell::new(0));
    let (h, s, w) = (held.clone(), shared.clone(), window.clone());
    listen(window, "keydown", move |e: KeyboardEvent| {
        if e.meta_key() || e.ctrl_key() || e.alt_key() || e.repeat() {
            return;
        }
        match e.code().as_str() {
            "KeyP" => s.add(In::Autopilot, 1),
            "KeyN" => {
                s.add(In::Noclip, 1);
                say_why(&w, &s);
            }
            "KeyF" => {
                s.add(In::Walk, 1);
                say_why(&w, &s);
            }
            "KeyB" => {
                s.add(In::Board, 1);
                say_why(&w, &s);
            }
            "KeyH" => {
                s.add(In::Horse, 1);
                say_why(&w, &s);
            }
            "KeyV" => s.add(In::Wave, 1),
            "KeyE" => s.add(In::Use, 1),
            // From talk.js: whoever listens has heard enough.
            "Hush" => s.add(In::Hush, 1),
            code if s.answers(code) => {}
            "Space" => {
                // Else the browser scrolls, or presses whatever was clicked last.
                e.prevent_default();
                s.add(In::Jump, 1);
            }
            _ => {}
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
        for place in [In::Keys, In::PushRight, In::PushAhead, In::PushUp] {
            s.store(place, 0);
        }
    });
    let ignore = Closure::<dyn FnMut(JsValue)>::new(|_| {});
    let (c, d) = (canvas.clone(), document.clone());
    listen(canvas, "click", move |e: MouseEvent| {
        // A touch has no place while the mouse is captured, so thumbs would do nothing.
        let finger = get(&e, "pointerType") == "touch";
        if !finger && d.pointer_lock_element().is_none() {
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
    listen(document, "pointerdown", move |_: MouseEvent| s.add(In::Touched, 1));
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
    let hundredths = |ratio: f64| (ratio * 100.0).round() as i32;
    shared.store(In::Ratio, hundredths(ratio));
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
        s.store(In::Ratio, hundredths(w.device_pixel_ratio()));
        s.store(In::Width, width.round() as i32);
        s.store(In::Height, height.round() as i32);
    });
    let observer = web_sys::ResizeObserver::new(on_size.as_ref().unchecked_ref())?;
    let options = web_sys::ResizeObserverOptions::new();
    options.set_box(web_sys::ResizeObserverBoxOptions::DevicePixelContentBox);
    // Safari knows no exact size, and throws at the question.
    let observe: Function = get(&observer, "observe").unchecked_into();
    if observe.call2(&observer, canvas, &options).is_err() {
        observer.observe(canvas);
    }
    on_size.forget();
    Ok(())
}

/// By `fresh.html` where `index.html` says that this helps, and otherwise as ever.
async fn goes_fresh(window: Window) {
    let asks = get(&window, "goesFresh").dyn_into::<Function>().ok();
    let asked = asks.and_then(|f| f.call0(&JsValue::NULL).ok()).and_then(|p| p.dyn_into::<js_sys::Promise>().ok());
    let yes = match asked {
        Some(p) => wasm_bindgen_futures::JsFuture::from(p).await.is_ok_and(|yes| yes.is_truthy()),
        None => false,
    };
    let goes = get(&window, "byFresh").dyn_into::<Function>();
    if !yes || !goes.is_ok_and(|f| f.call0(&JsValue::NULL).is_ok()) {
        let _ = window.location().reload();
    }
}

/// `phone.js` has decided it for the whole page. Only a page without it is asked here.
fn is_phone(window: &Window) -> bool {
    if let Some(said) = get(&get(window, "graphics"), "phone").as_bool() {
        return said;
    }
    let navigator = window.navigator();
    crate::params::is_phone(&navigator.user_agent().unwrap_or_default(), navigator.max_touch_points())
}

/// Draws the overlay's text into a picture for the engine to paint. While flying, nothing
/// in the page itself changes: measured on 2026-12-22, each change of page text could make
/// one frame late, over and over, depending on when in a frame its timer fell.
const TELL_OFF: u32 = 10;
struct Panel {
    canvas: OffscreenCanvas,
    context: OffscreenCanvasRenderingContext2d,
    /// Pixels of a screen for each of the page's own.
    ratio: f64,
    /// The page's own text is out of the way.
    hid: Cell<bool>,
}

impl Panel {
    /// Room for 22 lines: twelve of numbers, eight of how one moves and the keys, two of what is late. The dark ground
    /// ends below the last one.
    const SIZE: [f64; 2] = [440.0, 384.0];
    const EDGE: f64 = 8.0;

    fn new(window: &Window) -> Result<Panel, JsValue> {
        let ratio = window.device_pixel_ratio();
        let side = |i: usize| (Self::SIZE[i] * ratio).round() as u32;
        let canvas = OffscreenCanvas::new(side(0), side(1))?;
        // Kept in ordinary memory, so drawing text doesn't use the graphics card.
        let options = obj(&[("willReadFrequently", true.into())]);
        let context = canvas
            .get_context_with_context_options("2d", &options)?
            .ok_or("no 2D canvas")?
            .unchecked_into();
        Ok(Panel {
            canvas,
            context,
            ratio,
            hid: Cell::new(false),
        })
    }

    /// How large it's drawn on a canvas `width` pixels wide in a window of `window`: as large as the
    /// page's text, but never wider than half the picture.
    fn scale(&self, width: f64, window: f64) -> f64 {
        let half = width * 0.5 / (Self::SIZE[0] + Self::EDGE);
        (width / window.max(1.0)).min(half).clamp(0.25, self.ratio)
    }

    /// `text`: each part with its colour. In the short form they stand side by side, else below each other.
    fn picture(&self, text: &[(String, &str)], scale: f64, is_short: bool) -> Result<ImageBitmap, JsValue> {
        let c = &self.context;
        let [w, h] = Self::SIZE;
        c.set_transform(1.0, 0.0, 0.0, 1.0, 0.0, 0.0)?;
        c.clear_rect(0.0, 0.0, w * self.ratio, h * self.ratio);
        c.set_transform(scale, 0.0, 0.0, scale, 0.0, 0.0)?;
        c.set_font("12px ui-monospace, Menlo, monospace");
        let (wide, lines) = match is_short {
            true => {
                let wide = |(t, _): &(String, &str)| c.measure_text(t).map_or(0.0, |m| m.width() + 20.0);
                (text.iter().map(wide).sum::<f64>().min(w), 1)
            }
            false => (w, text.iter().flat_map(|(t, _)| t.lines()).count()),
        };
        c.set_fill_style_str("#000a");
        c.fill_rect(0.0, 0.0, wide, h.min(10.0 + lines as f64 * 17.0));
        let mut at = [10.0, 21.0];
        for (part, colour) in text {
            c.set_fill_style_str(colour);
            for line in part.lines() {
                c.fill_text(line, at[0], at[1])?;
                match is_short {
                    true => at[0] += c.measure_text(line)?.width() + 20.0,
                    false => at[1] += 17.0,
                }
            }
        }
        self.canvas.transfer_to_image_bitmap()
    }
}

/// `window.engine2`, for scripts. `web/README.md` documents it.
fn publish(page: &Rc<Page>) {
    let api = Object::new();
    set(&api, "version", &1.into());
    let ready = page.promise(0, String::new());
    // Without this, a page nobody watches would report the failure a second time.
    let quiet = Closure::<dyn FnMut(JsValue)>::new(|_| {});
    let _ = ready.catch(&quiet);
    quiet.forget();
    set(&api, "ready", &ready);

    let p = page.clone();
    let play = Closure::<dyn FnMut(JsValue) -> JsValue>::new(move |s: JsValue| {
        let poses: Array = Array::from(&get(&s, "poses"));
        let flat = Array::new();
        for pose in poses.iter() {
            for v in Array::from(&pose).iter() {
                flat.push(&v);
            }
        }
        let fields = [
            ("poses", Float64Array::new(&flat).into()),
            ("laps", get(&s, "laps").as_f64().unwrap_or(1.0).into()),
            ("lapSeconds", get(&s, "lapSeconds")),
        ];
        p.ask(get(&s, "name").as_string().unwrap_or_default(), &fields)
    });
    set(&api, "play", play.as_ref());
    play.forget();
    let p = page.clone();
    let stop = Closure::<dyn FnMut()>::new(move || p.send(obj(&[("stop", true.into())]).into()));
    set(&api, "stop", stop.as_ref());
    stop.forget();
    let p = page.clone();
    let inhabit = Closure::<dyn FnMut()>::new(move || p.send(obj(&[("inhabit", true.into())]).into()));
    set(&api, "inhabit", inhabit.as_ref());
    inhabit.forget(); // lives as long as the page
    let p = page.clone();
    let overlay = Closure::<dyn FnMut(bool)>::new(move |on: bool| p.numbers.set(on));
    set(&api, "overlay", overlay.as_ref());
    overlay.forget();
    let p = page.clone();
    let short = Closure::<dyn FnMut(bool)>::new(move |on: bool| p.is_short.set(on));
    set(&api, "short", short.as_ref());
    short.forget();
    let p = page.clone();
    let says = Closure::<dyn FnMut() -> String>::new(move || p.overlay_text());
    set(&api, "says", says.as_ref());
    says.forget();
    let p = page.clone();
    let clock = Closure::<dyn FnMut(bool)>::new(move |on: bool| {
        p.send(obj(&[("clock", on.into())]).into())
    });
    set(&api, "clock", clock.as_ref());
    clock.forget();
    let p = page.clone();
    let can_fly =
        Closure::<dyn FnMut() -> bool>::new(move || p.flying() && p.shared.get(Now::CanFly) == 1.0);
    set(&api, "canFly", can_fly.as_ref());
    can_fly.forget();
    let p = page.clone();
    let speed = Closure::<dyn FnMut(f64)>::new(move |factor: f64| {
        let hundredths = (factor.clamp(0.05, 10.0) * 100.0).round();
        p.shared.store(In::MouseSpeed, hundredths as i32);
    });
    set(&api, "mouseSpeed", speed.as_ref());
    speed.forget();
    let p = page.clone();
    let unseen = Closure::<dyn FnMut(bool, Option<bool>)>::new(move |is: bool, under_way: Option<bool>| {
        p.shared.store(In::Unseen, if is && under_way == Some(true) { UNDER_WAY } else { is as i32 });
    });
    set(&api, "unseen", unseen.as_ref());
    unseen.forget();
    // What others read over one's head. Where nobody is looked for, it isn't there.
    let host = page.window.location().hostname();
    if host.is_ok_and(|h: String| crate::people::may_ask(&h)) {
        let p = page.clone();
        let call = Closure::<dyn FnMut(String) -> Option<String>>::new(move |name: String| {
            // The rules cut it, and refuse what only bots may be called.
            let name = net::Name::of(&name).filter(|n| !n.is_a_bots())?;
            p.shared.call(&name);
            Some(name.as_str().to_string())
        });
        set(&api, "callMe", call.as_ref());
        call.forget();
    }
    let p = page.clone();
    let hero = Closure::<dyn FnMut(JsValue) -> JsValue>::new(move |on: JsValue| {
        let who = match on.as_string().as_deref() {
            Some("none") => Some(Asked::Nobody),
            Some("auto") => Some(Asked::Zones),
            Some(name) => Called::of(name).map(Asked::Always),
            None => None,
        };
        if let Some(who) = who {
            p.shared.store(In::Hero, who.number() as i32);
        }
        crate::hero::HAVE[p.shared.get(Now::Hero) as usize].into()
    });
    set(&api, "hero", hero.as_ref());
    hero.forget();
    let p = page.clone();
    let push = Closure::<dyn FnMut(f64, f64, f64)>::new(move |right: f64, ahead: f64, up: f64| {
        for (place, v) in [(In::PushRight, right), (In::PushAhead, ahead), (In::PushUp, up)] {
            // What isn't a number becomes 0.
            p.shared.store(place, (v.clamp(-1.0, 1.0) * 1000.0) as i32);
        }
    });
    set(&api, "push", push.as_ref());
    push.forget();
    let p = page.clone();
    let pose = Closure::<dyn FnMut(JsValue) -> JsValue>::new(move |pose: JsValue| {
        let poses = Float64Array::new(&pose).into();
        p.ask(String::new(), &[("poses", poses)])
    });
    set(&api, "pose", pose.as_ref());
    pose.forget();
    let p = page.clone();
    let mode = Closure::<dyn FnMut(JsValue) -> JsValue>::new(move |mode: JsValue| {
        let on = |name| get(&mode, name).is_truthy() as u32;
        let block = 16.0 * p.window.device_pixel_ratio() * on("counter") as f64;
        let n = |name| get(&mode, name).as_f64().unwrap_or(0.0) as u32;
        let grow = get(&mode, "grow").as_f64();
        let grow = grow.map_or(0, |g| 1 + (g.clamp(0.0, 1.0) * 100.0).round() as u32);
        let bits = on("counter")
            | on("holes") << 1
            | (n("hide") & 3) << 2
            | on("bare") << 4
            | n("within").min(80) << 5
            | on("still") << 12
            | on("showHidden") << 13
            | on("names") << 14
            | grow << 15
            | ((get(&mode, "paint") == "crowns") as u32) << 22
            | on("backs") << 23
            | on("gaps") << 24;
        let from = get(&mode, "detailFrom");
        let from = if from.is_object() {
            Array::from(&from)
        } else {
            Array::new()
        };
        p.ask(
            String::new(),
            &[
                ("mode", bits.into()),
                ("block", block.round().into()),
                ("size", get(&mode, "size")),
                ("stillAt", get(&mode, "stillAt")),
                ("sun", get(&mode, "sun")),
                ("sunEdge", get(&mode, "sunEdge")),
                ("frame", get(&mode, "frame")),
                ("detailFrom", Float64Array::new(&from).into()),
                ("air", Float64Array::new(&get(&mode, "air")).into()),
                // For trials of what loading costs: `App::hold`.
                ("hold", get(&mode, "hold")),
                ("send", get(&mode, "send")),
                ("lead", get(&mode, "lead")),
                ("behind", get(&mode, "behind")),
                ("swift", get(&mode, "swift")),
                ("early", get(&mode, "early")),
                ("small", get(&mode, "small")),
                ("between", get(&mode, "between")),
                ("repeat", get(&mode, "repeat")),
                ("skip", get(&mode, "skip")),
                ("keepNames", get(&mode, "keepNames")),
                ("passes", get(&mode, "passes")),
                ("writes", get(&mode, "writes")),
            ],
        )
    });
    set(&api, "testMode", mode.as_ref());
    mode.forget();
    let p = page.clone();
    let check = Closure::<dyn Fn() -> JsValue>::new(move || p.ask(String::new(), &[("checkPages", true.into())]));
    set(&api, "checkPages", check.as_ref());
    check.forget();
    let p = page.clone();
    let progress = Closure::<dyn FnMut() -> JsValue>::new(move || {
        let n = |n| JsValue::from(p.shared.get(n));
        obj(&[
            ("playing", (p.shared.get(Now::Playing) == 1.0).into()),
            ("t", n(Now::PlayTime)),
            ("lap", n(Now::Lap)),
            ("frames", n(Now::Sent)),
            ("sentBytes", n(Now::Written)),
            ("writes", n(Now::Writes)),
            ("wasmBytes", n(Now::WasmBytes)),
            ("way", n(Now::Way)),
            ("solidHere", n(Now::SolidHere)),
            ("solidPages", n(Now::SolidPages)),
            ("solidMissed", n(Now::SolidMissed)),
            ("solidMs", n(Now::SolidMs)),
            ("solidMsMost", n(Now::SolidMsMost)),
            ("held", n(Now::WalkHeld)),
            ("rescued", n(Now::WalkRescued)),
            ("stands", n(Now::Stands)),
            ("rides", n(Now::Rides)),
            ("horse", n(Now::Horse)),
            ("others", n(Now::Others)),
            ("pushed", n(Now::Pushed)),
            ("solidWaits", n(Now::SolidWaits)),
            (
                "cell",
                js_sys::Array::of2(&n(Now::CellX), &n(Now::CellZ)).into(),
            ),
            (
                "at",
                js_sys::Array::of3(&n(Now::X), &n(Now::Y), &n(Now::Z)).into(),
            ),
            ("speed", n(Now::Speed)),
            ("heading", n(Now::Heading)),
        ])
        .into()
    });
    set(&api, "progress", progress.as_ref());
    progress.forget();
    let p = page.clone();
    let place = Closure::<dyn FnMut() -> JsValue>::new(move || p.place());
    set(&api, "place", place.as_ref());
    place.forget();
    let p = page.clone();
    let results = Closure::<dyn FnMut(JsValue) -> JsValue>::new(move |brief: JsValue| {
        let out = js_sys::JSON::parse(&p.results(brief.is_truthy())).unwrap_or(JsValue::NULL);
        let phases = get(&get(&p.window, "loadingScreen"), "phases");
        if out.is_object()
            && let Ok(phases) = phases.dyn_into::<Function>()
        {
            set(
                &out,
                "phases",
                &phases.call0(&JsValue::NULL).unwrap_or_default(),
            );
        }
        out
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
    let stands = Closure::<dyn FnMut() -> f64>::new(move || p.stands.get());
    set(&api, "stands", stands.as_ref());
    let p = page.clone();
    let reopens = Closure::<dyn FnMut() -> bool>::new(move || p.remade.get().is_some());
    set(&api, "reopens", reopens.as_ref());
    reopens.forget();
    stands.forget();
    let p = page.clone();
    let reset = Closure::<dyn FnMut()>::new(move || {
        p.shared.put(Now::State, 0.0);
        p.shared.add(In::Reset, 1);
    });
    set(&api, "reset", reset.as_ref());
    reset.forget();
    let p = page.clone();
    let leave = Closure::<dyn FnMut() -> JsValue>::new(move || p.leave().into());
    set(&api, "leave", leave.as_ref());
    leave.forget();
    set(&page.window, "engine2", &api);
}

/// Holds the size of the pools while a page starts and can be seen. A page whose memory runs out can't take it away.
const START_MARK: &str = "engine2.starting";
/// How many visits in a row have ended like that. A finished picture takes it away.
const ENDS_MARK: &str = "engine2.ended";
/// Holds the size that a lost card left us with, or that has run well for a while.
const KNOWN_MARK: &str = "engine2.pools";
/// Holds how much detail held where the camera stood: `rests.rs`.
const RESTS_MARK: &str = "engine2.rests";
/// When this tab loaded itself again, and how often within how many milliseconds is enough.
const AGAIN_MARK: &str = "engine2.again";
const MANY_AGAIN: usize = 3;
const AGAIN_MS: f64 = 60_000.0;
/// The same for a picture that stands still, and for a card that is gone after a sleep: one count for both, whoever finds it.
const STILL_MARK: &str = "engine2.still";
const MANY_STILL: usize = 2;
const STILL_MS: f64 = 300_000.0;
const SAYS_MS: i32 = 50;
/// The same for a page that waited 30 s for its card each time.
const AGAIN_SLOW_MS: f64 = 600_000.0;

/// Calls the browser's small store for this address. Some pages may not have one, and then nothing
/// is remembered.
fn marks(window: &Window, call: &str, with: &[&str]) -> JsValue {
    store(window, "localStorage", call, with)
}

fn store(window: &Window, which: &str, call: &str, with: &[&str]) -> JsValue {
    let Ok(store) = js_sys::Reflect::get(window, &which.into()) else {
        return JsValue::NULL;
    };
    let with: Array = with.iter().map(|t| JsValue::from(*t)).collect();
    let call = get(&store, call).dyn_into::<js_sys::Function>();
    call.and_then(|f| f.apply(&store, &with))
        .unwrap_or(JsValue::NULL)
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
        let text = "This page has no shared memory. Open it through the engine's own server.";
        overlay.set_text_content(Some(text));
        return Err(text.into());
    }
    let query = Params::ours(&window.location().search()?).to_string();
    let shared = Shared::new(if query.contains("bench=") { frame::ROWS_OF_TESTS } else { frame::ROWS });
    let page = Rc::new(Page {
        shared: shared.clone(),
        query: query.clone(),
        card: RefCell::default(),
        machine: RefCell::default(),
        pools: RefCell::default(),
        starts: RefCell::default(),
        error: RefCell::default(),
        zones: RefCell::default(),
        lost: RefCell::default(),
        hidden: Cell::new(document.hidden() as u32),
        returns: Cell::new(0),
        is_dead: Cell::new(false),
        remade: Cell::new(None),
        window: window.clone(),
        gpu_errors: RefCell::default(),
        warnings: RefCell::default(),
        offers: RefCell::default(),
        worker: RefCell::default(),
        open: RefCell::default(),
        next_id: Cell::new(0),
        early: RefCell::new(Some(Vec::new())),
        is_short: Cell::new(false),
        seen_from: Cell::new(0),
        line: RefCell::default(),
        stands: Cell::new(0.0),
        // The menu switches them on when one flies.
        numbers: Cell::new(get(&window, "menuWorld").is_undefined()),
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
        p.mark_start();
        p.hidden.set(p.hidden.get() + d.hidden() as u32);
        p.returns.set(p.returns.get() + !d.hidden() as u32);
        p.seen_from.set(p.shared.get(Now::Frames) as usize + 1);
    });
    if is_phone(&window) {
        rests_unseen(&window, &document, &page);
    }

    // Awake again, says `phone.js`: what the card was asked for before may never be answered.
    let p = page.clone();
    listen(&window, "woke", move |_: web_sys::Event| {
        // Not with `send`: that keeps what is said while the page loads until all is there.
        if let Some(w) = &*p.worker.borrow() {
            let _ = w.post_message(&obj(&[("woke", true.into())]));
        }
    });

    // Still there: the last visit ended before its picture was finished, and not by being left.
    let died = marks(&window, "getItem", &[START_MARK]);
    let known = marks(&window, "getItem", &[KNOWN_MARK]);
    let before = marks(&window, "getItem", &[ENDS_MARK]).as_string().and_then(|n| n.parse::<u32>().ok());
    let ends = before.unwrap_or(0).saturating_add(u32::from(died.is_string()));
    if died.is_string() {
        marks(&window, "setItem", &[ENDS_MARK, &ends.to_string()]);
    }
    // Until this page has a size of its own.
    page.starts.replace(died.as_string());
    page.mark_start();
    let off = canvas.transfer_control_to_offscreen()?;
    let loading = page.loading();
    let steps = loading.as_ref().map(|l| get(l, "port"));
    // The file with all that is needed first, if there is one: `tools/pages/online.ts` names it.
    let begin = document.query_selector("meta[name=begin]")?;
    let begin = begin.and_then(|m| m.get_attribute("content"));
    // What the names of the world's files end in, if they have the release in them.
    let made = document.query_selector("meta[name=made]")?;
    let made = made.and_then(|m| m.get_attribute("content"));
    // Where the page before stood, if this one loaded itself again: `web/menu.js` says it.
    let at = get(&window, "startsAt");
    let at = Array::is_array(&at).then(|| Float64Array::new(&at));
    let passed = Array::of1(&off);
    if let Some(port) = &steps {
        passed.push(port);
    }
    let worker = spawn_worker(
        "draw",
        &[
            ("canvas", (&off).into()),
            ("hears", (Now::Heard as u32).into()),
            ("shared", shared.to_js()),
            ("query", query.as_str().into()),
            ("steps", steps.unwrap_or_default()),
            ("died", died),
            ("ends", (ends as f64).into()),
            ("known", known),
            ("rested", marks(&window, "getItem", &[RESTS_MARK])),
            ("phone", is_phone(&window).into()),
            ("low", get(&window, "lowGraphics")),
            ("picked", get(&window, "pickedGraphics")),
            ("begin", begin.into()),
            ("made", made.into()),
            ("at", at.into()),
        ],
        &passed,
    )?;
    page.worker.replace(Some(worker.clone()));
    let ear = loading.clone();
    let p = page.clone();
    listen(&worker, "message", move |e: MessageEvent| {
        if let Some(id) = get(&e.data(), "id").as_f64() {
            return p.answered(id as u32, &e.data());
        }
        // How the line to the others stands, in memory that its own worker writes: `web/states.js` reads it even when nobody draws.
        let line = get(&e.data(), "line");
        if line.is_object() {
            p.line.replace(line.clone().dyn_into().ok());
            return set(&get(&p.window, "engine2"), "line", &line);
        }
        if let Some(loading) = &loading {
            let _ = loading.call1(&JsValue::NULL, &e.data());
        }
        let text = |name| get(&e.data(), name).as_string();
        if let Some(t) = text("gpu_error") {
            // The first ones say what went wrong, and the numbers count them all.
            let mut errors = p.gpu_errors.borrow_mut();
            if errors.len() < 8 {
                errors.push(t);
            }
        }
        if let Some(t) = ["warning", "silent", "nobody"].into_iter().find_map(text) {
            web_sys::console::warn_1(&(&t).into());
            p.warnings.borrow_mut().push(t);
        }
        let (ready, sharp) = (text("ready").is_some(), get(&e.data(), "sharp"));
        if ready || sharp.is_truthy() {
            for message in p.early.take().unwrap_or_default() {
                p.send(message);
            }
        }
        // `ready` with `sharp: false` is for the player: scripts wait until all is there.
        if sharp.is_truthy() || (ready && sharp != JsValue::FALSE) {
            p.answered(0, &JsValue::UNDEFINED);
        }
        if let Some(word) = text("offer") {
            p.offers.replace(word);
        }
        if text("voice").is_some() {
            let voices = get(&p.window, "voices");
            if let Ok(hear) = get(&voices, "hear").dyn_into::<Function>() {
                let _ = hear.call1(&voices, &e.data());
            }
        }
        if text("call").is_some() {
            let voices = get(&p.window, "voices");
            if let Ok(call) = get(&voices, "call").dyn_into::<Function>() {
                let _ = call.call1(&voices, &e.data());
            }
        }
        for name in ["talk_look", "talk", "talk_voice"] {
            let talking = get(&p.window, "talking");
            if let (Some(t), Ok(hear)) = (text(name), get(&talking, "hear").dyn_into::<Function>()) {
                let _ = hear.call2(&talking, &name.into(), &t.into());
            }
        }
        if let Some(name) = text("known") {
            marks(&p.window, "setItem", &[KNOWN_MARK, &name]);
        }
        if let Some(all) = text("rested") {
            marks(&p.window, "setItem", &[RESTS_MARK, &all]);
        }
        if let Some(name) = text("pools") {
            p.starts.replace(Some(name));
            p.mark_start();
        }
        let is_whole = sharp.is_truthy() || (ready && sharp != JsValue::FALSE);
        if is_whole {
            marks(&p.window, "removeItem", &[ENDS_MARK]);
        }
        if is_whole || text("error").is_some() {
            p.starts.take();
            marks(&p.window, "removeItem", &[START_MARK]);
        }
        if let Some(why) = text("error") {
            p.fail(&why);
        }
        if let Some(why) = text("no_card") {
            p.no_card(&why);
        }
        if let Some(why) = text("again") {
            p.again(&why, AGAIN_MS);
        }
        if let Some(why) = text("unanswered") {
            p.again(&why, AGAIN_SLOW_MS);
        }
        for (name, place) in [
            ("card", &p.card),
            ("machine", &p.machine),
            ("pools", &p.pools),
            ("zones", &p.zones),
            ("error", &p.error),
            ("lost", &p.lost),
        ] {
            if let Some(t) = text(name) {
                let mut place = place.borrow_mut();
                if name == "lost" && !place.is_empty() {
                    *place += "\n";
                    *place += &t;
                } else {
                    *place = t;
                }
            }
        }
    });
    // The browser may keep a page that was left, with all its memory on the graphics card. So
    // the drawing worker gives that back first.
    let (gone, p) = (worker.clone(), page.clone());
    listen(&window, "pagehide", move |_: web_sys::Event| {
        p.starts.take();
        marks(&p.window, "removeItem", &[START_MARK]);
        if p.is_dead.get() {
            return gone.terminate();
        }
        let _ = gone.post_message(&obj(&[("leave", true.into())]));
        let until = now_ms() + LEAVE_MS;
        while p.shared.get(Now::Gone) == 0.0 && now_ms() < until {}
        gone.terminate();
    });
    let w = window.clone();
    listen(&window, "pageshow", move |e: web_sys::Event| {
        if get(&e, "persisted").is_truthy() {
            let _ = w.location().reload();
        }
    });
    let p = page.clone();
    listen(&worker, "error", move |e: web_sys::Event| {
        let text = get(&e, "message")
            .as_string()
            .unwrap_or("the drawing worker failed".into());
        // In flight one may lose a moment, but not the place. Often nothing more comes after an error, sometimes it goes on as if nothing were.
        if p.flying() && p.is_in_world() {
            let (p, drawn) = (p.clone(), p.shared.get(Now::Sent));
            web_sys::console::warn_1(&text.as_str().into());
            return later(&p.window.clone(), AFTER_ERROR_MS, move || {
                if p.shared.get(Now::Sent) < drawn + GOES_ON {
                    p.again_as("The engine stopped", &text, AGAIN_MS);
                } else {
                    p.warnings.borrow_mut().push(text);
                }
            });
        }
        if let Some(ear) = &ear {
            let _ = ear.call1(&JsValue::NULL, &obj(&[("error", text.as_str().into())]));
        }
        p.fail(&text);
        p.error.replace(text);
        p.shared.put(Now::State, 3.0);
    });

    watch_frames(&window, &document, &page)?;
    say_waits(&window, &page.shared)?;
    go_dark(&window, &page.shared)?;
    let show = Params::parse(&query).map_or(true, |p| p.overlay);
    if show {
        let panel = Panel::new(&window)?;
        // How often the picture is still told to lose them. Once isn't enough: what is said before
        // the engine draws, or while it starts again, is lost.
        let tell_off = Cell::new(TELL_OFF);
        let seen = document.clone();
        let tick = Closure::<dyn FnMut()>::new(move || {
            // Nobody reads them then, and Safari may lose a picture on its way to the worker.
            if seen.hidden() {
                return;
            }
            let on = page.numbers.get();
            if !on {
                overlay.set_hidden(true);
                if tell_off.get() > 0 && page.flying() {
                    tell_off.set(tell_off.get() - 1);
                    page.send_panel(&panel, &[], false); // now without an edge, so it goes
                }
                return;
            }
            tell_off.set(TELL_OFF);
            let is_short = page.is_short.get() && page.flying();
            let text = if is_short { page.short_text() } else { vec![(page.overlay_text(), "#fff")] };
            if page.flying() {
                if panel.hid.replace(true) {
                    page.send_panel(&panel, &text, is_short);
                } else {
                    overlay.set_hidden(true);
                }
            } else {
                panel.hid.set(false);
                overlay.set_hidden(false);
                overlay.set_text_content(Some(&text[0].0));
            }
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

/// While a phone's page is hidden, the drawing worker sends nothing to the card. After the home button it drew 69 more pictures on an
/// iPhone 13, then iOS stopped it in the middle of one, and it never woke. A message would come too late, so it is said in the memory
/// that both share. Not on computers: there a page may load in a tab that nobody sees.
fn rests_unseen(window: &Window, document: &Document, page: &Rc<Page>) {
    let (p, d) = (page.clone(), document.clone());
    let look = Rc::new(move |gone: bool| {
        let (gone, was) = (gone || d.hidden(), p.shared.load(In::Hidden));
        if gone != crate::draw::is_gone(was) {
            p.shared.store(In::Hidden, was + 1);
        }
        if let (false, Some(w)) = (gone, &*p.worker.borrow()) {
            let _ = w.post_message(&obj(&[("seen", true.into())]));
        }
    });
    look(false);
    let [seen, freeze, resume, hide, show] = [(); 5].map(|()| look.clone());
    listen(document, "visibilitychange", move |_: web_sys::Event| seen(false));
    listen(document, "freeze", move |_: web_sys::Event| freeze(true));
    listen(document, "resume", move |_: web_sys::Event| resume(false));
    listen(window, "pagehide", move |_: web_sys::Event| hide(true));
    listen(window, "pageshow", move |_: web_sys::Event| show(false));
}

/// When its graphics process has died, Chrome may never give the drawing worker a frame again, nor
/// show what it draws, while the page itself goes on. Only a new page helps then. The page can't
/// see why there are no frames, and a busy computer may hold them back for a while too.
fn watch_frames(window: &Window, document: &Document, page: &Rc<Page>) -> Result<(), JsValue> {
    let (d, p) = (document.clone(), page.clone());
    let watch = RefCell::new(Watch::default());
    // The worker's answers and the browser's frames when the last picture came: with them a report says which of the two still went on.
    let (pictures, began) = (RefCell::new(Pictures::default()), Cell::new([0.0; 2]));
    let opens = Cell::new(0);
    let ask: JsValue = obj(&[("awake", true.into())]).into();
    let look = Closure::<dyn FnMut()>::new(move || {
        let state = p.shared.get(Now::State);
        let waits = state == crate::draw::RESTARTING && !d.hidden();
        opens.set(if waits { opens.get() + 1 } else { 0 });
        if opens.get() == REOPEN_LOOKS {
            p.again("the graphics card went away and doesn't come back", AGAIN_SLOW_MS);
        }
        let seen = Seen {
            at: js_sys::Date::now(),
            beat: p.shared.get(Now::Beat),
            signs: p.shared.get(Now::Signs),
            answers: p.shared.get(Now::Asleep),
            loading: state == crate::draw::LOADING && p.shared.get(Now::FliesAt) == 0.0,
            hidden: d.hidden(),
        };
        // A worker that is only busy doesn't answer. One that does and has no frames is lost.
        let to_worker = |message: &JsValue| {
            if let Some(w) = &*p.worker.borrow() {
                let _ = w.post_message(message);
            }
        };
        let drawn = p.shared.get(Now::Sent);
        let before = if state == crate::draw::RESTARTING { Some(drawn) } else { p.remade.get() };
        p.remade.set(before.filter(|before| drawn < before + GOES_ON));
        let remakes = p.remade.get().is_some();
        let mut pictures = pictures.borrow_mut();
        let cure = pictures.look(Flight {
            at: seen.at,
            drawn: p.shared.get(Now::Sent),
            signs: seen.signs,
            heard: p.shared.get(Now::Heard),
            returns: p.returns.get(),
            // Each only grows, or begins anew with a new card.
            life: [Now::Beat, Now::Signs, Now::Written, Now::Asleep].map(|n| p.shared.get(n)).iter().sum(),
            busy: p.shared.get(Now::Making) >= 0.0,
            flew: p.shared.get(Now::FliesAt) > 0.0,
            remakes,
            runs: p.worker.borrow().is_some() && state != crate::draw::FAILED,
            flies: p.flying() && p.is_in_world(),
            hidden: seen.hidden,
        });
        p.stands.set(pictures.stands());
        if pictures.asks() {
            to_worker(&ask);
        }
        match cure {
            Cure::Nothing => {}
            Cure::Ask => to_worker(&obj(&[("draw", true.into())]).into()),
            Cure::Anew => {
                let (answers, beats) = (p.shared.get(Now::Heard) - began.get()[0], seen.beat - began.get()[1]);
                let why = format!("no picture for {:.0} s in flight, {answers} answers and {beats} frames meanwhile", pictures.stands());
                p.is_dead.set(answers == 0.0);
                return p.again_for_pictures("stood", &why);
            }
            Cure::Wake => {
                p.is_dead.set(true);
                // How often that hits a phone that was only busy, the reports have to tell.
                let making = p.shared.get(Now::Making);
                let when = if p.shared.get(Now::FliesAt) == 0.0 { "first load" } else if state == crate::draw::LOADING { "loading in flight" } else { "all is here" };
                let why = format!("the drawing worker didn't wake up after a return; {when}, shader group {making}, {:.0} s after the page began", now_ms() / 1000.0);
                return p.again_for_pictures("slept", &why);
            }
        }
        if pictures.stands() == 0.0 {
            began.set([p.shared.get(Now::Heard), seen.beat]);
        }
        let next = watch.borrow_mut().look(seen);
        match next {
            Next::Nothing => {}
            Next::Ask => {
                if let Some(w) = &*p.worker.borrow() {
                    let _ = w.post_message(&ask);
                }
            }
            Next::Lost if seen.loading => p.again_as(
                "This page came to a standstill while it was loading",
                "for a minute there was no new picture, and no shader was finished",
                AGAIN_SLOW_MS,
            ),
            Next::Lost => {
                p.again("the browser stopped asking for pictures, though the page still answers", AGAIN_MS)
            }
        }
    });
    window.set_interval_with_callback_and_timeout_and_arguments_0(
        look.as_ref().unchecked_ref(),
        LOOK_MS,
    )?;
    look.forget(); // lives as long as the page
    Ok(())
}
