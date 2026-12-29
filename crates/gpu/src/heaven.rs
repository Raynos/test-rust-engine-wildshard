//! The clouds of the world's one sky, as a picture on the card: `wgsl/heaven.wgsl` reads it. It is part of the page and belongs to
//! no zone, so it is there with the first picture and wherever one flies. `tools/shaders/heaven.ts` marches through them.

use crate::device::Gpu;
use crate::gently::{HERO, Order};
use crate::hero::{HALVE, Maker};
use crate::js::{FrameQueue, get, list, message, obj};
use crate::layouts::Painter;
use js_sys::{Array, Function, Promise, Reflect, Uint8Array};
use wasm_bindgen::{JsCast, JsValue};
use wasm_bindgen_futures::JsFuture;
use web_sys::{GpuRenderPipeline, GpuTexture};

/// Four grey pictures below each other, which lose nothing to each other's colours: 4,096 x 640 each, and half as large each way.
const LARGE: &[u8] = include_bytes!("heaven/heaven.webp");
const SMALL: &[u8] = include_bytes!("heaven/heaven-low.webp");
const FORMAT: &str = "rgba8unorm";
/// Rows that go to the card at once, 5 MiB: as much as the picture of a hero, so both find room in the same memory.
const STRIP: usize = 320;
/// Copied to, read, and drawn to.
const USES: [u32; 2] = [0x2 | 0x4 | 0x10, 0x4 | 0x10];

/// Puts the four into one.
pub const JOIN: &str = "
@group(0) @binding(0) var whole: texture_2d<f32>;
@group(0) @binding(1) var smoothly: sampler;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(whole));
  let one = at.xy / size;
  return vec4f(textureSampleLevel(whole, smoothly, one, 0.0).r, textureSampleLevel(whole, smoothly, one + vec2f(0.0, 0.25), 0.0).r,
    textureSampleLevel(whole, smoothly, one + vec2f(0.0, 0.5), 0.0).r, textureSampleLevel(whole, smoothly, one + vec2f(0.0, 0.75), 0.0).r);
}";

/// The picture with all its smaller sizes: 14 MB, or 3.5 with low graphics.
pub(crate) async fn clouds(gpu: &Gpu) -> Result<GpuTexture, String> {
    let make = Maker::new(gpu);
    let global = js_sys::global();
    let blob: Function = get(&global, "Blob").unchecked_into();
    let bytes = Array::of1(&Uint8Array::from(if gpu.setup.low { SMALL } else { LARGE }));
    let blob = Reflect::construct(&blob, &Array::of2(&bytes, &obj(&[("type", "image/webp".into())]))).map_err(|e| message(&e))?;
    let how = obj(&[("premultiplyAlpha", "none".into()), ("colorSpaceConversion", "none".into())]);
    let read: Function = get(&global, "createImageBitmap").unchecked_into();
    let read: Promise = read.call2(&global, &blob, &how).map_err(|e| message(&e))?.unchecked_into();

    let layout = make.layout(&Painter::Halve.group("", false, 0))?;
    let order = |name: &'static str, code: &'static str| {
        let (make, layout) = (&make, &layout);
        Order::new(name, move || {
            let m = make.module(code);
            let target = obj(&[("format", FORMAT.into())]);
            let f = obj(&[("module", (&m).into()), ("targets", list(&[&target]))]);
            let d = obj(&[("layout", make.layouts(&[layout])), ("vertex", obj(&[("module", (&m).into())]).into()), ("fragment", f.into())]);
            make.start(&d, m)
        })
    };
    let done = make.one_by_one(HERO, vec![order("clouds, joined", JOIN), order("clouds, halved", HALVE)]).await?;
    let [join, halve]: [GpuRenderPipeline; 2] = [0, 1].map(|i: usize| done[i].clone().unchecked_into());

    let bitmap = JsFuture::from(read).await.map_err(|e| message(&e))?;
    let side = |name| get(&bitmap, name).as_f64().unwrap_or(1.0) as u32;
    let (w, h) = (side("width"), side("height"));
    let texture = |label: &str, h: u32, mips: u32, uses: u32| {
        let d = obj(&[
            ("label", label.into()),
            ("size", Array::of2(&w.into(), &h.into()).into()),
            ("mipLevelCount", mips.into()),
            ("format", FORMAT.into()),
            ("usage", uses.into()),
        ]);
        let (device, names) = (&make.device, gpu.names());
        names.by("clouds", || device.create_texture(d.unchecked_ref())).map_err(|e| message(&e))
    };
    let mips = (h / 4).ilog2().min(7) + 1;
    let (apart, clouds) = (texture("clouds, apart", h, 1, USES[0])?, texture("clouds", h / 4, mips, USES[1])?);
    // In strips, each once the one before is on the card. Chrome puts a picture's numbers into memory that the page shares with the
    // graphics process, as much as one copy needs, and never gives it back: whole, this picture left 42 MiB there, in strips 6.
    for y in (0..h).step_by(STRIP) {
        let at = Array::of2(&0.into(), &y.into());
        let from = obj(&[("source", bitmap.clone()), ("origin", at.clone().into())]);
        let to = obj(&[("texture", (&apart).into()), ("origin", at.into())]);
        let size = Array::of2(&w.into(), &(h - y).min(STRIP as u32).into());
        gpu.queue.unchecked_ref::<FrameQueue>().copy_picture(&from, &to, &size).map_err(|e| message(&e))?;
        gpu.rest().await?;
    }
    let smooth = make.sampler(&[]);
    let encoder = make.device.create_command_encoder();
    let mip = |t: &GpuTexture, n: u32| -> Result<JsValue, String> {
        let d = obj(&[("baseMipLevel", n.into()), ("mipLevelCount", 1.into())]);
        Ok(t.create_view_with_descriptor(d.unchecked_ref()).map_err(|e| message(&e))?.into())
    };
    for n in 0..mips {
        let (from, how) = if n == 0 { (mip(&apart, 0)?, &join) } else { (mip(&clouds, n - 1)?, &halve) };
        let target = obj(&[("view", mip(&clouds, n)?), ("loadOp", "clear".into()), ("storeOp", "store".into())]);
        let d = obj(&[("colorAttachments", list(&[&target]))]);
        let pass = encoder.begin_render_pass(d.unchecked_ref()).map_err(|e| message(&e))?;
        pass.set_pipeline(how);
        pass.set_bind_group(0, Some(&make.bind(&layout, &[from, smooth.clone()])));
        pass.draw(3);
        pass.end();
    }
    gpu.queue.submit(&[encoder.finish()]);
    apart.destroy();
    // 42 MB of numbers would else wait for the browser to look for garbage.
    if let Ok(close) = get(&bitmap, "close").dyn_into::<Function>() {
        let _ = close.call0(&bitmap);
    }
    Ok(clouds)
}
