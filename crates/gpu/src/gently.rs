//! Starting without holding up the graphics card.
//!
//! Chrome's own window waits for the card too, and Chrome ends its graphics process when that takes
//! too long. So whatever is large at the start goes in pieces, and each piece waits until the card
//! has done the last. The page hears of each piece, so that its loading screen always moves.

use std::cell::{Cell, OnceCell, RefCell};
use std::rc::Rc;

use js_sys::{Array, Promise};
use wasm_bindgen::prelude::*;
use wasm_bindgen_futures::{JsFuture, spawn_local};
use web_sys::{GpuBuffer, GpuShaderModule, GpuTexture};

use crate::device::{Gpu, heard};
use crate::js::{message, now_ms, obj, piece, post};
use crate::pipelines::compile_messages;
use crate::pools::{COPY_DST, COPY_SRC, buffer};
use crate::rows::TILES_PER_LAYER;

/// Bytes handed to the card at once.
pub const LOT: f64 = 8.0 * 1024.0 * 1024.0;
/// Pipelines that compile side by side.
const SIDE_BY_SIDE: usize = 4;

/// One of the engine's own pipelines, still to be started.
pub(crate) struct Order<'a> {
    pub name: String,
    pub start: Box<dyn FnOnce() -> (Promise, GpuShaderModule) + 'a>,
}

impl<'a> Order<'a> {
    pub fn new(
        name: impl Into<String>,
        start: impl FnOnce() -> (Promise, GpuShaderModule) + 'a,
    ) -> Self {
        Order {
            name: name.into(),
            start: Box::new(start),
        }
    }
}

/// One of the engine's own pipelines, once it is there.
#[derive(Clone, Default)]
pub(crate) struct Later(Rc<OnceCell<JsValue>>);

impl Later {
    pub fn get<T: JsCast>(&self) -> Option<&T> {
        self.0.get().map(|p| p.unchecked_ref())
    }

    pub fn is_there(&self) -> bool {
        self.0.get().is_some()
    }
}

/// One that no picture waits for, made beside everything else. What goes wrong with it costs nobody a picture: it never comes.
pub(crate) fn beside(order: Order<'static>) -> Later {
    let to = Later::default();
    let (there, (promise, _module)) = (to.clone(), (order.start)());
    spawn_local(async move {
        match JsFuture::from(promise).await {
            Ok(p) => drop(there.0.set(p)),
            Err(e) => post(&obj(&[("helper", format!("{} never comes: {}", order.name, message(&e)).into())])),
        }
    });
    to
}

/// When one of them is made, if not all are made before anything else.
#[derive(Clone, Copy, PartialEq)]
pub(crate) enum When {
    /// No picture without it.
    First,
    /// A picture lacks something until it is there.
    Rest,
    /// Something stands in for it, so no picture lacks anything, and if this never comes, that does for good. `makers.js` never has
    /// the card that draws make it (`SPARE`).
    Better,
}

/// So `makers.js` knows the description of a pipeline that is [`When::Better`].
pub(crate) const SPARE: &str = "spare";

/// How soon `makers.js` has a pipeline made: in its description, or on the device while somebody asks. Without it, 0, it waits for all
/// that have it. Nothing of this is in a shader's text.
pub(crate) const SOON: &str = "soon";
/// It changes the whole picture: plants, and the final colours.
pub(crate) const PICTURE: u32 = 4;
/// The player's own hero. After it, as 2, come the shaders of the zone that the camera is in: `PipelineManager::says_due`.
pub(crate) const HERO: u32 = 3;
/// Whoever else is to be seen: a zone's people, the other players and their names.
pub(crate) const OTHERS: u32 = 1;

/// Has the engine's own pipelines made: all of them before `make` returns, or `aside` of everything else. Then the first
/// picture needs only some, and the world comes in meanwhile. That is for where a helper makes them (`Setup::makers`), for
/// without one each would stop whatever else goes to the card.
#[derive(Default)]
pub(crate) struct Making {
    aside: bool,
    /// Those of `When::First` that aren't there yet.
    misses: Rc<Cell<usize>>,
    firsts: usize,
    rest: Vec<(Order<'static>, Later, When)>,
    /// What went wrong aside.
    wrong: Rc<RefCell<Option<String>>>,
    /// Whether the look that all zones share is made with the world's air, `Uses::air`. It is asked when that look is ordered:
    /// where it comes with the rest, the world has said by then whether any zone wants it.
    pub air: Rc<Cell<bool>>,
}

impl Making {
    pub fn new(aside: bool, air: bool) -> Making {
        Making { aside, air: Rc::new(Cell::new(air)), ..Making::default() }
    }

    pub fn is_aside(&self) -> bool {
        self.aside
    }

    /// `before` are there already, of `all`.
    pub async fn make(&mut self, orders: Vec<(When, Order<'static>)>, before: usize, all: usize) -> Result<Vec<Later>, String> {
        if !self.aside {
            let done = compile(orders.into_iter().map(|o| o.1).collect(), before, all).await?;
            return Ok(done.into_iter().map(|p| Later(Rc::new(OnceCell::from(p)))).collect());
        }
        let mut comes = Vec::new();
        for (when, order) in orders {
            let to = Later::default();
            comes.push(to.clone());
            match when {
                When::First => {
                    self.firsts += 1;
                    self.misses.set(self.misses.get() + 1);
                    self.start(order, to, when);
                }
                When::Rest | When::Better => self.rest.push((order, to, when)),
            }
        }
        piece("pipeline", "all that a picture needs", 0, self.firsts, 0.0, 0.0);
        Ok(comes)
    }

    fn start(&self, order: Order<'static>, to: Later, when: When) {
        let first = when == When::First;
        let (misses, wrong, firsts) = (self.misses.clone(), self.wrong.clone(), self.firsts);
        let (promise, module) = (order.start)();
        let began = now_ms();
        spawn_local(async move {
            if when == When::Better {
                // It may take as long as it likes, and what goes wrong costs nobody a picture.
                match JsFuture::from(promise).await {
                    Ok(p) => drop(to.0.set(p)),
                    Err(e) => post(&obj(&[("helper", format!("{} stays short: {}", order.name, message(&e)).into())])),
                }
                return;
            }
            // Without a helper the later ones come one by one, with pictures in between.
            let waits = if first { COMPILE_WAITS } else { REST_WAITS };
            let made = match heard(promise, waits).await {
                Ok(Ok(p)) => {
                    let _ = to.0.set(p);
                    Ok(())
                }
                Ok(Err(e)) => Err(format!("{}: {}\n{}", order.name, message(&e), compile_messages(&module).await)),
                Err(e) => Err(e),
            };
            if let Err(e) = made {
                wrong.borrow_mut().get_or_insert(e);
            } else if first {
                misses.set(misses.get() - 1);
                let there = firsts.max(misses.get()) - misses.get();
                piece("pipeline", &order.name, there, firsts, 0.0, now_ms() - began);
            }
        });
    }

    /// Everything without which there is no picture.
    pub fn can_draw(&self) -> bool {
        self.misses.get() == 0
    }

    /// One more of the rest, asked for before `go_on`, or after it: then with the next one.
    pub fn later(&mut self, order: Order<'static>) -> Later {
        let to = Later::default();
        self.rest.push((order, to.clone(), When::Rest));
        to
    }

    /// From now on the rest is made too.
    pub fn go_on(&mut self) {
        for (order, to, when) in std::mem::take(&mut self.rest) {
            self.start(order, to, when);
        }
    }

    pub fn wrong(&self) -> Option<String> {
        self.wrong.borrow_mut().take()
    }
}

/// A shader may take long on a slow machine: 90 s, and then the card won't answer any more.
const COMPILE_WAITS: u32 = 9;
const REST_WAITS: u32 = 60;

/// Compiles them a few at a time. `before` have been compiled already, of `all`.
pub(crate) async fn compile(
    orders: Vec<Order<'_>>,
    before: usize,
    all: usize,
) -> Result<Vec<JsValue>, String> {
    let (mut done, mut orders) = (Vec::new(), orders.into_iter());
    loop {
        let lot = orders.by_ref().take(SIDE_BY_SIDE);
        let lot: Vec<_> = lot.map(|o| (o.name, now_ms(), (o.start)())).collect();
        if lot.is_empty() {
            return Ok(done);
        }
        for (name, began, (promise, module)) in lot {
            match heard(promise, COMPILE_WAITS).await? {
                Ok(p) => done.push(p),
                Err(e) => {
                    let detail = compile_messages(&module).await;
                    return Err(format!("{name}: {}\n{detail}", message(&e)));
                }
            }
            let n = before + done.len();
            piece("pipeline", &name, n, all, 0.0, now_ms() - began);
        }
    }
}

/// Has the card clear each buffer, one after another. Otherwise the first frame would do that for
/// all of them at once, and their memory would have to be found while Chrome's window waits.
pub(crate) async fn first_use(gpu: &Gpu, buffers: &[(&str, &GpuBuffer)]) -> Result<(), String> {
    for (i, (name, b)) in buffers.iter().enumerate() {
        crate::device::free().await;
        let encoder = gpu.device.create_command_encoder();
        encoder.clear_buffer(b);
        gpu.queue.submit(&[encoder.finish()]);
        let ms = gpu.rest().await?;
        piece("pool", name, i + 1, buffers.len(), b.size(), ms);
    }
    Ok(())
}

/// The same for the texture of all tiles, a lot of its layers at a time.
pub(crate) fn empty_tiles(gpu: &Gpu, bytes: u64) -> Result<GpuBuffer, String> {
    buffer(gpu, "empty tiles", bytes, COPY_SRC | COPY_DST)
}

/// Writes `nothing` into so many layers from the first on.
pub(crate) fn empty_layers(gpu: &Gpu, tiles: &GpuTexture, nothing: &GpuBuffer, layer_bytes: u32, [first, count]: [u32; 2]) -> Result<(), String> {
    let origin = obj(&[("z", first.into())]);
    let from = obj(&[
        ("buffer", nothing.into()),
        ("bytesPerRow", (layer_bytes / (tiles.height() / 4)).into()),
        ("rowsPerImage", (tiles.height() / 4).into()),
    ]);
    let to = obj(&[("texture", tiles.into()), ("origin", origin.into())]);
    let size = Array::of3(&tiles.width().into(), &tiles.height().into(), &count.into());
    let encoder = gpu.device.create_command_encoder();
    encoder
        .copy_buffer_to_texture_with_gpu_extent_3d_dict(from.unchecked_ref(), to.unchecked_ref(), size.unchecked_ref())
        .map_err(|e| message(&e))?;
    gpu.queue.submit(&[encoder.finish()]);
    Ok(())
}

pub(crate) async fn first_use_of_tiles(
    gpu: &Gpu,
    tiles: &GpuTexture,
    layer_bytes: u32,
) -> Result<(), String> {
    let layers = tiles.depth_or_array_layers();
    let at_once = (LOT as u32 / layer_bytes).min(layers);
    let bytes = at_once as u64 * layer_bytes as u64;
    let nothing = empty_tiles(gpu, bytes)?;
    let of = layers.div_ceil(at_once) as usize;
    for (i, first) in (0..layers).step_by(at_once as usize).enumerate() {
        let count = at_once.min(layers - first);
        crate::device::free().await;
        empty_layers(gpu, tiles, &nothing, layer_bytes, [first, count])?;
        let ms = gpu.rest().await?;
        let name = format!("{} tiles", count * TILES_PER_LAYER);
        let bytes = count as f64 * layer_bytes as f64;
        piece("tiles", &name, i + 1, of, bytes, ms);
    }
    nothing.destroy();
    Ok(())
}
