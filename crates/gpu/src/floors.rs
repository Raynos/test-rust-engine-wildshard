//! The pictures of floors that the low graphics have on the card: `Setup::floors` and wgsl/floor.wgsl.

use js_sys::Array;
use wasm_bindgen::prelude::*;
use web_sys::GpuTexture;

use crate::device::Gpu;
use crate::js::{message, obj};
use crate::rows::FLOOR_LAYERS;
use format::coder::floor::{MIPS, SIZE, mips};
use format::coder::grain;

pub(crate) struct Floors {
    texture: GpuTexture,
    pub view: JsValue,
    grain: GpuTexture,
    pub grain_view: JsValue,
    /// Begins again at the edge.
    pub again: JsValue,
}

impl Floors {
    pub fn new(gpu: &Gpu) -> Result<Floors, String> {
        let [w, h] = SIZE.map(|s| JsValue::from(s as u32));
        let d = obj(&[
            ("label", "floors".into()),
            ("size", Array::of3(&w, &h, &FLOOR_LAYERS.into()).into()),
            ("mipLevelCount", (MIPS as u32).into()),
            ("format", "astc-4x4-unorm-srgb".into()),
            ("usage", (0x2 | 0x4).into()), // COPY_DST | TEXTURE_BINDING
        ]);
        let made = gpu.device.create_texture(d.unchecked_ref());
        let texture = made.map_err(|e| message(&e))?;
        let d = obj(&[("dimension", "2d-array".into())]);
        let view = texture.create_view_with_descriptor(d.unchecked_ref());
        let view = view.map_err(|e| message(&e))?.into();
        let [side, most] = [grain::SIDE, grain::MOST].map(|s| JsValue::from(s as u32));
        let of = obj(&[
            ("label", "grain".into()),
            ("size", Array::of3(&side, &side, &most).into()),
            ("mipLevelCount", (grain::SIDE.ilog2() + 1).into()),
            ("format", "r8unorm".into()),
            ("usage", (0x2 | 0x4).into()),
        ]);
        let grain = gpu.device.create_texture(of.unchecked_ref()).map_err(|e| message(&e))?;
        let grain_view = grain.create_view_with_descriptor(d.unchecked_ref()).map_err(|e| message(&e))?.into();
        let d = obj(&[
            ("magFilter", "linear".into()),
            ("minFilter", "linear".into()),
            ("mipmapFilter", "linear".into()),
            ("addressModeU", "repeat".into()),
            ("addressModeV", "repeat".into()),
            ("maxAnisotropy", 4.into()),
        ]);
        let again = gpu.device.create_sampler_with_descriptor(d.unchecked_ref()).into();
        Ok(Floors { texture, view, grain, grain_view, again })
    }

    /// `blocks`: those of `format::coder::floor::Floor`.
    pub fn write(&self, queue: &web_sys::GpuQueue, layer: u32, blocks: &[u8]) {
        assert!(layer < FLOOR_LAYERS);
        let mut rest = blocks;
        for (level, ([w, h], bytes)) in mips().enumerate() {
            let Some((mip, after)) = rest.split_at_checked(bytes) else { return };
            rest = after;
            let to = obj(&[
                ("texture", (&self.texture).into()),
                ("mipLevel", (level as u32).into()),
                ("origin", obj(&[("z", layer.into())]).into()),
            ]);
            let rows = obj(&[("bytesPerRow", (w as u32 * 4).into()), ("rowsPerImage", (h as u32 / 4).into())]);
            let size = obj(&[("width", (w as u32).into()), ("height", (h as u32).into())]);
            let _ = queue.write_texture_with_u8_slice_and_gpu_extent_3d_dict(
                to.unchecked_ref(),
                mip,
                rows.unchecked_ref(),
                size.unchecked_ref(),
            );
        }
    }

    /// One of the tiles of `format::coder::grain::Grain`.
    pub fn write_grain(&self, queue: &web_sys::GpuQueue, tile: u32, texels: &[u8]) {
        assert!((tile as usize) < grain::MOST);
        for (level, mip) in grain::mips(texels).iter().enumerate() {
            let side = (grain::SIDE >> level) as u32;
            let to = obj(&[
                ("texture", (&self.grain).into()),
                ("mipLevel", (level as u32).into()),
                ("origin", obj(&[("z", tile.into())]).into()),
            ]);
            let rows = obj(&[("bytesPerRow", side.into()), ("rowsPerImage", side.into())]);
            let size = obj(&[("width", side.into()), ("height", side.into())]);
            let _ = queue.write_texture_with_u8_slice_and_gpu_extent_3d_dict(
                to.unchecked_ref(),
                mip,
                rows.unchecked_ref(),
                size.unchecked_ref(),
            );
        }
    }

    pub fn bytes() -> u64 {
        let grain = (grain::SIDE * grain::SIDE * 4 / 3 * grain::MOST) as u64;
        grain + mips().map(|m| m.1 as u64).sum::<u64>() * FLOOR_LAYERS as u64
    }
}
