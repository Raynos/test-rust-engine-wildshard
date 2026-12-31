//! Makes zone pipelines in the background and hands them over when they are safe to draw.
//!
//! `scheduler.rs` decides; this file talks to the browser. The browser answers through
//! callbacks that only put a note in an inbox. The frame loop empties the inbox, so all
//! the real work happens at one known place in the frame.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::rc::Rc;

use js_sys::{Function, JsString};
use wasm_bindgen::prelude::*;
use web_sys::{GpuPipelineLayout, GpuRenderPipeline};

use crate::device::Gpu;
use crate::js::{Answer, callback, get, list, message, now_ms, obj, set, with_halves};
use crate::scheduler::*;
use crate::wgsl::{Alpha, Uses, Variant, comes_softly};

/// Finished jobs waiting to be read. At most one can finish its hidden draw in each frame.
const JOB_LOG: usize = 64;

/// What happened to one group, for the reports. Times are `performance.now()` values.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct JobRecord {
    pub content: u64,
    pub asked: f64,
    pub started: f64,
    pub finished: f64,
    pub ready: f64,
    /// Our own time spent starting and finishing it, in milliseconds.
    pub start_cost: f32,
    pub finish_cost: f32,
    pub start_frame: u64,
    pub warm_frame: u64,
    pub ok: bool,
}

struct Done {
    job: usize,
    result: Result<GpuRenderPipeline, JsValue>,
    at: f64,
}

struct Job {
    ticket: Option<Ticket>,
    on_ok: Function,
    on_err: Function,
}

type Inbox = Rc<RefCell<Vec<Done>>>;

/// Stands in for `Variant::bits` in the key of a sky.
const SKY: u8 = 8;
/// From this bit on a key's variant has `Uses::bits`.
const USES: u8 = 4;

/// A pipeline descriptor that is used again and again, with only the module changed.
pub(crate) struct WorldDescriptor {
    pub whole: js_sys::Object,
    vertex: js_sys::Object,
    fragment: js_sys::Object,
}

impl WorldDescriptor {
    /// Its two entry points, for `world_stages`.
    pub const ENTRIES: [&str; 2] = ["vs", "fs"];

    pub fn set_modules(&self, [vertex, fragment]: &[web_sys::GpuShaderModule; 2]) {
        set(&self.vertex, "module", vertex);
        set(&self.fragment, "module", fragment);
    }

    /// Lets go of the last module. Safari keeps all that it read of one for as long as anybody holds it.
    fn forget_module(&self) {
        set(&self.vertex, "module", &JsValue::UNDEFINED);
        set(&self.fragment, "module", &JsValue::UNDEFINED);
    }

    pub fn new(gpu: &Gpu, layout: &GpuPipelineLayout, variant: Variant) -> Self {
        let mut target = vec![("format", JsValue::from(gpu.light_format))];
        // See-through things keep the alpha of what is behind them, which is `ZoneRow::look`.
        let add = |src: &str, dst: &str| {
            obj(&[
                ("color", blend_add(src, dst).into()),
                ("alpha", blend_add("zero", "one").into()),
            ])
            .into()
        };
        match variant.alpha {
            Alpha::Solid | Alpha::Mask => {}
            Alpha::Blend => target.push(("blend", add("src-alpha", "one-minus-src-alpha"))),
            Alpha::Add => target.push(("blend", add("src-alpha", "one"))),
        }
        let solid = matches!(variant.alpha, Alpha::Solid | Alpha::Mask);
        let cull = if variant.double_sided { "none" } else { "back" };
        Self::with(gpu, layout, target, cull, depth_state(solid, "greater"))
    }

    /// The sky covers whatever nothing else has.
    /// Several blend by the constant the pass sets; alpha is `Looks::sky` in all of them.
    pub fn sky(gpu: &Gpu, layout: &GpuPipelineLayout) -> Self {
        let blend = obj(&[
            ("color", blend_add("constant", "one-minus-constant").into()),
            ("alpha", blend_add("one", "zero").into()),
        ]);
        let target = vec![
            ("format", JsValue::from(gpu.light_format)),
            ("blend", blend.into()),
        ];
        Self::with(gpu, layout, target, "none", depth_state(false, "equal"))
    }

    fn with(
        gpu: &Gpu,
        layout: &GpuPipelineLayout,
        target: Vec<(&str, JsValue)>,
        cull: &str,
        depth: js_sys::Object,
    ) -> Self {
        let vertex = obj(&[("entryPoint", "vs".into())]);
        let fragment = obj(&[
            ("entryPoint", "fs".into()),
            ("targets", list(&[&obj(&target)])),
        ]);
        let shape = obj(&[
            ("topology", "triangle-list".into()),
            ("cullMode", cull.into()),
        ]);
        let whole = obj(&[
            ("layout", layout.into()),
            ("vertex", (&vertex).into()),
            ("fragment", (&fragment).into()),
            ("primitive", shape.into()),
            ("depthStencil", depth.into()),
            (
                "multisample",
                obj(&[("count", gpu.setup.samples.into())]).into(),
            ),
        ]);
        WorldDescriptor {
            whole,
            vertex,
            fragment,
        }
    }
}

pub(crate) fn blend_add(src: &str, dst: &str) -> js_sys::Object {
    obj(&[
        ("srcFactor", src.into()),
        ("dstFactor", dst.into()),
        ("operation", "add".into()),
    ])
}

pub(crate) fn depth_state(write: bool, compare: &str) -> js_sys::Object {
    obj(&[
        ("format", "depth32float".into()),
        ("depthWriteEnabled", write.into()),
        ("depthCompare", compare.into()),
    ])
}

/// Everything that belongs to one device, so losing it replaces all of this at once.
struct Browser {
    device: web_sys::GpuDevice,
    /// One for each `Variant::bits`, then the sky's.
    descriptors: Vec<WorldDescriptor>,
    texts: crate::device::Texts,
    halves: bool,
    jobs: Vec<Job>,
    inbox: Inbox,
}

impl Browser {
    fn new(gpu: &Gpu, layout: &GpuPipelineLayout, outstanding: usize) -> Browser {
        let inbox: Inbox = Rc::new(RefCell::new(Vec::with_capacity(outstanding)));
        let make_job = |job| {
            let (ok, err) = (inbox.clone(), inbox.clone());
            Job {
                ticket: None,
                on_ok: callback(move |p: JsValue| {
                    let result = Ok(p.unchecked_into());
                    ok.borrow_mut().push(Done {
                        job,
                        result,
                        at: now_ms(),
                    });
                }),
                on_err: callback(move |e: JsValue| {
                    err.borrow_mut().push(Done {
                        job,
                        result: Err(e),
                        at: now_ms(),
                    });
                }),
            }
        };
        let descriptor = |bits| WorldDescriptor::new(gpu, layout, Variant::from_bits(bits));
        Browser {
            device: gpu.device.clone(),
            descriptors: (0..SKY)
                .map(descriptor)
                .chain([WorldDescriptor::sky(gpu, layout)])
                .collect(),
            texts: gpu.texts(),
            halves: gpu.has_f16,
            jobs: (0..outstanding).map(make_job).collect(),
            inbox,
        }
    }
}

/// What the manager did this frame.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Work {
    pub started: bool,
    pub finished: u8,
    pub became_ready: u8,
}

pub struct PipelineManager {
    scheduler: Scheduler,
    browser: Browser,
    /// One place for each scheduler entry.
    pipelines: Box<[Option<GpuRenderPipeline>]>,
    code: Box<[Option<JsString>]>,
    /// What is cut out was painted before, and changes over softly: `wgsl::comes_softly`.
    pub(crate) softly: bool,
    records: Box<[JobRecord]>,
    /// Hidden draws the graphics card hasn't finished, with the submit they went in.
    warming: Vec<(Ticket, u64)>,
    log: VecDeque<JobRecord>,
    last_error: Option<String>,
    /// Nobody flies yet, so a frame may be late.
    hurries: bool,
    /// None is started: the first picture does without, and each would stand in its way.
    held: bool,
    /// The painted look does without them, so none is made while the helper is gone: see [`PipelineManager::is_alone`].
    spares: bool,
    /// What `makers.js` was last told: see [`PipelineManager::says_due`].
    due: bool,
}

impl PipelineManager {
    pub(crate) fn new(gpu: &Gpu, layout: &GpuPipelineLayout, limits: Limits) -> Self {
        PipelineManager {
            scheduler: Scheduler::new(limits),
            browser: Browser::new(gpu, layout, limits.outstanding),
            pipelines: vec![None; limits.table].into(),
            code: vec![None; limits.table].into(),
            softly: false,
            records: vec![JobRecord::default(); limits.table].into(),
            warming: Vec::with_capacity(limits.live),
            log: VecDeque::with_capacity(JOB_LOG),
            last_error: None,
            hurries: true,
            held: false,
            spares: false,
            due: false,
        }
    }

    /// Asks for a group of shaders to be ready by `deadline`, in seconds on the
    /// `performance.now()` clock. `code` is the whole module from `wgsl::group`. It stays a
    /// JavaScript string, so nothing is copied through WebAssembly on the drawing thread.
    pub fn request(
        &mut self,
        content: u64,
        variant: Variant,
        uses: Uses,
        code: &JsString,
        deadline: f64,
    ) -> Result<Handle, RequestError> {
        self.request_as(content, variant.bits() | uses.bits() << USES, code, deadline)
    }

    /// The same for a sky, whose `code` is from `wgsl::sky`.
    pub fn request_sky(
        &mut self,
        content: u64,
        uses: Uses,
        code: &JsString,
        deadline: f64,
    ) -> Result<Handle, RequestError> {
        self.request_as(content, SKY | uses.bits() << USES, code, deadline)
    }

    fn request_as(
        &mut self,
        content: u64,
        kind: u8,
        code: &JsString,
        deadline: f64,
    ) -> Result<Handle, RequestError> {
        let known = self.scheduler.find(content, kind).is_some();
        let h = self.scheduler.request(content, kind, deadline)?;
        if !known {
            let i = h.index();
            self.pipelines[i] = None;
            self.code[i] = Some(code.clone());
            self.records[i] = JobRecord {
                content,
                asked: now_ms(),
                ..Default::default()
            };
        }
        Ok(h)
    }

    /// Call it as the camera turns, so the soonest needed group always goes first.
    pub fn set_deadline(&mut self, h: Handle, deadline: f64) {
        self.scheduler.set_deadline(h, deadline);
    }

    /// From now on somebody flies: no more at once than a frame can stand beside it. `few`: half as many, for the browser's memory
    /// grows with each that it translates, and a jump asks for up to thirty.
    pub fn make_way(&mut self, few: bool) {
        let most = Limits::default().outstanding / (1 + few as usize);
        let now = self.scheduler.limits().outstanding;
        self.scheduler.set_outstanding(now.min(most));
        self.hurries = false;
        self.says_flies();
    }

    /// For `makers.js`: whether pictures want to be drawn between two shaders that this card has to make itself.
    pub(crate) fn says_flies(&self) {
        crate::js::set(&self.browser.device, "flies", &(!self.hurries).into());
    }

    /// Starts none until this is said again with `false`. What is under way goes on.
    pub fn hold(&mut self, on: bool) {
        self.held = on;
        self.spares |= on;
    }

    /// The card that draws would make the next one itself, and all pictures would wait for that: 1 to 5 s on an iPhone. `makers.js`
    /// says so until a second helper has failed too.
    fn is_alone(&self) -> bool {
        self.spares && self.scheduler.counts().queued > 0 && get(&self.browser.device, "alone").is_truthy()
    }

    pub fn cancel(&mut self, h: Handle) {
        if self.scheduler.state(h) != State::Dropped {
            self.scheduler.cancel(h);
            self.release(h.index());
        }
    }

    /// What it draws and its whole module, once it draws.
    pub(crate) fn ready(&self, h: Handle) -> Option<(u64, &JsString)> {
        let key = self.scheduler.key(h)?;
        let ready = self.scheduler.state(h) == State::Ready;
        ready.then_some((key.content, self.code[h.index()].as_ref()?))
    }

    /// Nothing waits to be made, and nothing is being made.
    pub(crate) fn rests(&self) -> bool {
        let c = self.scheduler.counts();
        c.queued + c.compiling + c.warming == 0
    }

    pub fn state(&self, h: Handle) -> State {
        self.scheduler.state(h)
    }

    /// The name and the code of a group that is there or coming.
    pub(crate) fn code(&self, h: Handle) -> Option<(u64, &JsString)> {
        let name = self.scheduler.key(h)?.content;
        Some((name, self.code[h.index()].as_ref()?))
    }

    /// The pipeline, if it is ready, marked as used this frame.
    pub fn draw_with(&mut self, h: Handle, frame: u64) -> Option<&GpuRenderPipeline> {
        if self.scheduler.state(h) != State::Ready {
            return None;
        }
        self.scheduler.touch(h, frame);
        self.pipelines[h.index()].as_ref()
    }

    pub fn scheduler(&self) -> &Scheduler {
        &self.scheduler
    }

    /// How many compiles the browser has finished, with those that wait for the next frame.
    pub fn heard(&self) -> u64 {
        self.scheduler.totals().finished + self.browser.inbox.borrow().len() as u64
    }

    /// The oldest finished job nobody has read yet. Read them every frame: only the last
    /// 64 are kept.
    pub fn next_record(&mut self) -> Option<JobRecord> {
        self.log.pop_front()
    }

    pub fn last_error(&self) -> Option<&str> {
        self.last_error.as_deref()
    }

    fn release(&mut self, i: usize) {
        self.pipelines[i] = None;
        self.code[i] = None;
    }

    fn record(&mut self, r: JobRecord) {
        if self.log.len() == JOB_LOG {
            self.log.pop_front();
        }
        self.log.push_back(r);
    }

    /// Once a frame: takes in finished compiles and hidden draws, then starts at most one
    /// compile. `submits_done` counts the submits the graphics card has finished.
    pub(crate) fn update(&mut self, frame: u64, submits_done: u64) -> Work {
        let mut work = Work::default();
        loop {
            let next = self.browser.inbox.borrow_mut().pop();
            let Some(done) = next else { break };
            self.take_in(done);
            work.finished += 1;
        }
        while self.warming.first().is_some_and(|w| w.1 <= submits_done) {
            let (ticket, _) = self.warming.remove(0);
            let now = now_ms();
            if self.scheduler.warmed(ticket, frame, now / 1000.0) {
                let i = ticket.handle.index();
                self.records[i].ready = now;
                self.records[i].ok = true;
                self.record(self.records[i]);
                work.became_ready += 1;
            }
        }
        work
    }

    fn take_in(&mut self, done: Done) {
        let begin = now_ms();
        let Some(ticket) = self.browser.jobs[done.job].ticket.take() else {
            return;
        };
        let i = ticket.handle.index();
        match self.scheduler.finish(ticket, done.result.is_ok()) {
            Finish::Keep => {
                self.pipelines[i] = done.result.ok();
                self.records[i].finished = done.at;
                self.records[i].finish_cost = (now_ms() - begin) as f32;
            }
            Finish::Stale => {}
            Finish::Failed => {
                let error = done.result.err().unwrap_or(JsValue::UNDEFINED);
                self.last_error = Some(message(&error));
                self.record(JobRecord {
                    finished: done.at,
                    ..self.records[i]
                });
                self.release(i);
            }
        }
    }

    /// Starts one compile if any is due, or all that may run at once while nobody flies yet.
    pub(crate) fn start(&mut self, frame: u64) -> bool {
        let waits = self.held || self.is_alone();
        self.says_due(!waits);
        if waits {
            return false;
        }
        let any = self.start_one(frame);
        while any && self.hurries && self.start_one(frame) {}
        any
    }

    /// For `makers.js`: whether the zone that the camera is in lacks some of its shaders. They are wanted now, and those of all others
    /// later, by how far they are (`wanted_at` in the client).
    fn says_due(&mut self, may: bool) {
        let due = may && self.scheduler.is_due(now_ms() / 1000.0);
        if std::mem::replace(&mut self.due, due) != due {
            set(&self.browser.device, "due", &due.into());
        }
    }

    /// Call it after the frame is submitted. Measured in
    /// headless Chrome 159 on 2026-12-22: started before the submit, 10 of about 240 starts
    /// made the frame late; started after it, 4 of 720, the same rate as other frames.
    fn start_one(&mut self, frame: u64) -> bool {
        let begin = now_ms();
        let Some(job) = self.browser.jobs.iter().position(|j| j.ticket.is_none()) else {
            return false;
        };
        let Some(start) = self.scheduler.next_start(frame) else {
            return false;
        };
        if let Some(old) = start.evict {
            self.release(old.index());
        }
        let h = start.ticket.handle;
        let i = h.index();
        let key = self.scheduler.key(h).expect_throw("just started");
        let code = self.code[i]
            .as_ref()
            .expect_throw("a queued group has code");
        let uses = Uses::from_bits(key.variant >> USES);
        let code = uses
            .changes()
            .fold(code.clone(), |code, (from, to)| code.replace(from, to));
        let is_cut_out = key.variant & SKY == 0 && Variant::from_bits(key.variant & 7).alpha == Alpha::Mask;
        let code = match self.softly && is_cut_out {
            true => comes_softly().iter().fold(code, |code, (from, to)| code.replace(from, to)),
            false => code,
        };
        let b = &mut self.browser;
        let modules = crate::device::world_stages(&b.device, b.texts, with_halves(b.halves, code).into(), WorldDescriptor::ENTRIES);
        let d = &b.descriptors[(key.variant & ((1 << USES) - 1)) as usize];
        d.set_modules(&modules);
        // So `makers.js` knows that it is a zone's own.
        set(&b.device, "zone", &true.into());
        let promise = b
            .device
            .create_render_pipeline_async(d.whole.unchecked_ref());
        set(&b.device, "zone", &false.into());
        d.forget_module();
        let answer: Answer = promise.unchecked_into();
        answer.tell(&b.jobs[job].on_ok, &b.jobs[job].on_err);
        b.jobs[job].ticket = Some(start.ticket);
        let r = &mut self.records[i];
        r.started = begin;
        r.start_frame = frame;
        r.start_cost = (now_ms() - begin) as f32;
        true
    }

    /// The group that gets its hidden first draw in this frame.
    pub(crate) fn next_warm(&mut self, frame: u64) -> Option<(Ticket, &GpuRenderPipeline)> {
        let ticket = self.scheduler.next_warm()?;
        let i = ticket.handle.index();
        self.records[i].warm_frame = frame;
        self.pipelines[i].as_ref().map(|p| (ticket, p))
    }

    /// The hidden draw went to the graphics card in submit number `submit`.
    pub(crate) fn warm_submitted(&mut self, ticket: Ticket, submit: u64) {
        self.warming.push((ticket, submit));
    }

    /// Moves to a new device. Groups to `blame` stay off, and the rest compile again: one after
    /// another if the last device went away by itself.
    pub(crate) fn change_device(
        &mut self,
        gpu: &Gpu,
        layout: &GpuPipelineLayout,
        frame: u64,
        blame: Blame,
        gently: bool,
    ) -> usize {
        let off = self.scheduler.lose_device(frame, blame);
        if gently {
            self.scheduler.set_outstanding(1);
        }
        let fresh = Browser::new(gpu, layout, self.scheduler.limits().outstanding);
        self.browser = fresh;
        self.due = false; // the new device knows of nothing
        self.warming.clear();
        self.pipelines.fill(None);
        off
    }
}

/// Reads a shader's own compile messages. Slow, so only for reporting a failure.
pub async fn compile_messages(module: &web_sys::GpuShaderModule) -> String {
    let ask: js_sys::Function = get(module, "getCompilationInfo").unchecked_into();
    let Ok(promise) = ask.call0(module) else {
        return String::new();
    };
    let promise: js_sys::Promise = promise.unchecked_into();
    let Ok(Ok(info)) = crate::device::heard(promise, 1).await else {
        return String::new();
    };
    let all: js_sys::Array = get(&info, "messages").unchecked_into();
    all.iter()
        .map(|m| message(&m))
        .collect::<Vec<_>>()
        .join("\n")
}
