//! Trees far away as pictures: `cook::fars` takes them, `place` in `cut_copies.wgsl` says which copies wear one, and all
//! are one draw. Their number and size are fixed, whatever stands in the zone.

use crate::wgsl::{Alpha, group};

/// Copies that may wear a picture at once.
pub const ROOM: u32 = 8192;
/// Bytes before the rows: `FarTrees` in far_trees.wgsl.
pub const HEAD: u32 = 32 + 32 * 16;
/// In `ModelRow::tree`, from bit 8 on: 1 + the kind whose picture a model carries, or this for a model that stays away
/// while its tree wears one.
pub const AWAY: u32 = 255;

pub fn code() -> String {
    format!("const FAR_SIDES = 8.0;\n{}{}", group(&[], Alpha::Solid), include_str!("wgsl/far_trees.wgsl"))
}

/// A file of pictures, as `cook::fars::bake` writes it.
pub struct File {
    pub tile: [u32; 2],
    pub sides: u32,
    pub levels: u32,
    pub above: f32,
    /// The middle's height, half the width, half the height.
    pub sizes: Vec<[f32; 3]>,
    pub carriers: Vec<u32>,
    pub others: Vec<Vec<u32>>,
    pub bytes: Vec<u8>,
    /// Where the pictures begin.
    pub at: usize,
}

impl File {
    pub fn read(bytes: Vec<u8>) -> Result<Self, String> {
        if bytes.len() < 28 || &bytes[..4] != b"PIC1" {
            return Err("no file of pictures".into());
        }
        let word = |i: usize| u32::from_le_bytes(std::array::from_fn(|k| bytes[4 + i * 4 + k]));
        let number = |i: usize| f32::from_bits(word(i));
        let many = word(0) as usize;
        let kind = |k: usize| 6 + k * 16;
        if many > 32 || bytes.len() < 4 + kind(many) * 4 {
            return Err("a file of pictures that ends too soon".into());
        }
        let out = File {
            tile: [word(1), word(2)],
            sides: word(3),
            levels: word(4),
            above: number(5),
            sizes: (0..many).map(|k| std::array::from_fn(|i| number(kind(k) + i))).collect(),
            carriers: (0..many).map(|k| word(kind(k) + 3)).collect(),
            others: (0..many).map(|k| (0..word(kind(k) + 4).min(11) as usize).map(|i| word(kind(k) + 5 + i)).collect()).collect(),
            at: 4 + kind(many) * 4,
            bytes,
        };
        let pixels: usize = (0..out.levels).map(|l| ((out.tile[0] * out.sides) >> l) as usize * (out.tile[1] >> l) as usize * many).sum();
        if out.bytes.len() != out.at + pixels * 10 {
            return Err("a file of pictures of the wrong size".into());
        }
        Ok(out)
    }

    /// What `ModelRow::tree` gets on top for a model.
    pub fn mark(&self, model: u32) -> u32 {
        let carried = self.carriers.iter().position(|&m| m == model).map(|k| k as u32 + 1);
        carried.unwrap_or(if self.others.iter().flatten().any(|&m| m == model) { AWAY } else { 0 }) << 8
    }
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use card::FarTrees;

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod card {
    use super::*;
    use crate::device::Gpu;
    use crate::gently::Order;
    use crate::hero::{FRAGMENT, Maker, VERTEX, one_by_one, whole};
    use crate::js::{FrameQueue, list, message, obj};
    use crate::pipelines::depth_state;
    use crate::pools::Pools;
    use js_sys::{Array, Object, Uint8Array};
    use wasm_bindgen::prelude::*;
    use web_sys::{GpuBindGroup, GpuBuffer, GpuRenderPassEncoder, GpuRenderPipeline};

    pub struct Needs(Maker, web_sys::GpuQueue, GpuBuffer, web_sys::GpuBindGroupLayout);

    pub struct FarTrees {
        pipeline: GpuRenderPipeline,
        own: GpuBindGroup,
        list: GpuBuffer,
        pub file: File,
    }

    impl FarTrees {
        /// `whole_at`: from so many metres on a tree is nothing but its picture.
        pub async fn new(needs: Needs, file: File, whole_at: f32) -> Result<Self, String> {
            let Needs(make, queue, list_of, world) = needs;
            let t = &make;
            let many = file.sizes.len() as u32;
            let mut from = file.at;
            let mut texture = |format: &str, each: u32| -> Result<JsValue, String> {
                let size = Array::of3(&(file.tile[0] * file.sides).into(), &file.tile[1].into(), &many.into());
                let d = obj(&[
                    ("label", "far trees".into()),
                    ("size", size.into()),
                    ("format", format.into()),
                    ("mipLevelCount", file.levels.into()),
                    ("usage", (0x2 | 0x4).into()), // COPY_DST | TEXTURE_BINDING
                ]);
                let made = t.device.create_texture(d.unchecked_ref()).map_err(|e| message(&e))?;
                for level in 0..file.levels {
                    let [w, h] = [(file.tile[0] * file.sides) >> level, file.tile[1] >> level];
                    let to = obj(&[("texture", (&made).into()), ("mipLevel", level.into())]);
                    let lies = obj(&[("bytesPerRow", (w * each).into()), ("rowsPerImage", h.into())]);
                    let size: Object = Array::of3(&w.into(), &h.into(), &many.into()).unchecked_into();
                    let bytes = (w * h * each * many) as usize;
                    queue.unchecked_ref::<FrameQueue>().write_texture(&to, &Uint8Array::from(&file.bytes[from..from + bytes]), &lies, &size).map_err(|e| message(&e))?;
                    from += bytes;
                }
                let d = obj(&[("dimension", "2d-array".into())]);
                Ok(made.create_view_with_descriptor(d.unchecked_ref()).map_err(|e| message(&e))?.into())
            };
            let views = [texture("rgba8unorm", 4)?, texture("rgba8unorm", 4)?, texture("rg8unorm", 2)?];
            let mut head = vec![4u32, 0, 0, 0, whole_at.to_bits(), ROOM, file.above.to_bits(), 0];
            for (s, &c) in file.sizes.iter().zip(&file.carriers) {
                head.extend([s[0].to_bits(), s[1].to_bits(), s[2].to_bits(), c]);
            }
            queue.write_buffer_with_f64_and_u8_slice(&list_of, 0.0, bytemuck::cast_slice(&head)).map_err(|e| message(&e))?;
            let picture = || obj(&[("viewDimension", "2d-array".into())]);
            let own = t.layout(&[
                (VERTEX, "buffer", obj(&[("type", "read-only-storage".into())])),
                (FRAGMENT, "texture", picture()),
                (FRAGMENT, "texture", picture()),
                (FRAGMENT, "texture", picture()),
                (FRAGMENT, "sampler", Object::new()),
            ])?;
            let smooth = t.sampler(&[("mipmapFilter", "linear".into())]);
            let [a, b, c] = views;
            let bound = t.bind(&own, &[whole(&list_of), a, b, c, smooth]);
            let order = Order::new("far trees", || {
                let m = t.module(&code());
                let d = obj(&[
                    ("layout", t.layouts(&[&world, &own])),
                    ("vertex", obj(&[("module", (&m).into()), ("entryPoint", "vs_far_tree".into())]).into()),
                    ("fragment", obj(&[("module", (&m).into()), ("entryPoint", "fs_far_tree".into()), ("targets", list(&[&obj(&[("format", t.light.into())])]))]).into()),
                    ("primitive", obj(&[("topology", "triangle-strip".into())]).into()),
                    ("depthStencil", depth_state(true, "greater").into()),
                    ("multisample", obj(&[("count", t.samples.into())]).into()),
                ]);
                t.start(&d, m)
            });
            let mut done = one_by_one(vec![order]).await?;
            Ok(Self { pipeline: done.pop().expect_throw("a pipeline").unchecked_into(), own: bound, list: list_of, file })
        }

        /// What the file needs of the renderer, so that nothing of that is borrowed while it waits.
        pub fn needs(gpu: &Gpu, pools: &Pools) -> Needs {
            Needs(Maker::new(gpu), gpu.queue.clone(), pools.far_trees.clone(), pools.world_layout.clone())
        }

        /// In the world's pass, with the world's own group in place.
        pub fn draw(&self, main: &GpuRenderPassEncoder) {
            main.set_pipeline(&self.pipeline);
            main.set_bind_group(1, Some(&self.own));
            main.draw_indirect_with_u32(&self.list, 0);
        }
    }
}
