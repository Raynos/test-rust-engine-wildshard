//! Starting without holding up the graphics card.
//!
//! Chrome's own window waits for the card too, and Chrome ends its graphics process when that takes
//! too long. So whatever is large at the start goes in pieces, and each piece waits until the card
//! has done the last. The page hears of each piece, so that its loading screen always moves.

use js_sys::{Array, Promise};
use wasm_bindgen::prelude::*;
use web_sys::{GpuBuffer, GpuShaderModule, GpuTexture};

use crate::device::{Gpu, heard};
use crate::js::{message, now_ms, obj, piece};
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

/// A shader may take long on a slow machine: 90 s, and then the card won't answer any more.
const COMPILE_WAITS: u32 = 9;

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
        let encoder = gpu.device.create_command_encoder();
        encoder.clear_buffer(b);
        gpu.queue.submit(&[encoder.finish()]);
        let ms = gpu.rest().await?;
        piece("pool", name, i + 1, buffers.len(), b.size(), ms);
    }
    Ok(())
}

/// The same for the texture of all tiles, a lot of its layers at a time.
pub(crate) async fn first_use_of_tiles(
    gpu: &Gpu,
    tiles: &GpuTexture,
    layer_bytes: u32,
) -> Result<(), String> {
    let layers = tiles.depth_or_array_layers();
    let at_once = (LOT as u32 / layer_bytes).min(layers);
    let bytes = at_once as u64 * layer_bytes as u64;
    let nothing = buffer(gpu, "empty tiles", bytes, COPY_SRC | COPY_DST)?;
    let of = layers.div_ceil(at_once) as usize;
    for (i, first) in (0..layers).step_by(at_once as usize).enumerate() {
        let count = at_once.min(layers - first);
        let origin = obj(&[("z", first.into())]);
        let from = obj(&[
            ("buffer", (&nothing).into()),
            ("bytesPerRow", (layer_bytes / (tiles.height() / 4)).into()),
            ("rowsPerImage", (tiles.height() / 4).into()),
        ]);
        let to = obj(&[("texture", tiles.into()), ("origin", origin.into())]);
        let size = Array::of3(&tiles.width().into(), &tiles.height().into(), &count.into());
        let encoder = gpu.device.create_command_encoder();
        encoder
            .copy_buffer_to_texture_with_gpu_extent_3d_dict(
                from.unchecked_ref(),
                to.unchecked_ref(),
                size.unchecked_ref(),
            )
            .map_err(|e| message(&e))?;
        gpu.queue.submit(&[encoder.finish()]);
        let ms = gpu.rest().await?;
        let name = format!("{} tiles", count * TILES_PER_LAYER);
        let bytes = count as f64 * layer_bytes as f64;
        piece("tiles", &name, i + 1, of, bytes, ms);
    }
    nothing.destroy();
    Ok(())
}
