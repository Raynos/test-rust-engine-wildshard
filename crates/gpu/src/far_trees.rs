//! Trees far away as pictures: `cook::fars` takes them, `place` in `cut_copies.wgsl` says which copies wear one, and all
//! are one draw. Their number and size are fixed, whatever stands in the zone.

use crate::rows::{ModelRow, PartShape};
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

/// What a model is known by: its own ball, and the ball and error of each of its groups, the coarsest first. Another cook of
/// the zone gives a model another number, but the same key only if it is the same model.
pub fn key(ball: [f32; 4], groups: impl Iterator<Item = ([f32; 4], f32)>) -> u64 {
    let mut last = None;
    let own = groups.filter(|g| last.replace(*g) != Some(*g)).flat_map(|(b, e)| [b[0], b[1], b[2], b[3], e]);
    ball.into_iter().chain(own).flat_map(|v| v.to_bits().to_le_bytes()).fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ b as u64).wrapping_mul(0x0000_0100_0000_01b3))
}

/// Words before the kinds, and of each kind: three sizes, how many models, and their keys.
pub const FIRST: usize = 14;
pub const EACH: usize = 32;
pub const MODELS: usize = 14;

/// A file of pictures, as `cook::fars::bake` writes it.
pub struct File {
    /// Of which zone.
    pub zone: String,
    pub tile: [u32; 2],
    pub sides: u32,
    pub levels: u32,
    pub above: f32,
    /// The middle's height, half the width, half the height.
    pub sizes: Vec<[f32; 3]>,
    /// The keys of each kind's models. The first carries the picture, and the others stay away while the tree wears it.
    pub models: Vec<Vec<u64>>,
    pub bytes: Vec<u8>,
    /// Where the pictures begin.
    pub at: usize,
}

impl File {
    pub fn read(bytes: Vec<u8>) -> Result<Self, String> {
        if bytes.len() < 4 + FIRST * 4 || &bytes[..4] != b"PIC2" {
            return Err("no file of pictures".into());
        }
        let word = |i: usize| u32::from_le_bytes(std::array::from_fn(|k| bytes[4 + i * 4 + k]));
        let number = |i: usize| f32::from_bits(word(i));
        let many = word(0) as usize;
        let kind = |k: usize| FIRST + k * EACH;
        if many > 32 || bytes.len() < 4 + kind(many) * 4 {
            return Err("a file of pictures that ends too soon".into());
        }
        let zone = String::from_utf8_lossy(&bytes[28..60]).trim_end_matches('\0').to_string();
        let long = |i: usize| word(i) as u64 | (word(i + 1) as u64) << 32;
        let out = File {
            zone,
            tile: [word(1), word(2)],
            sides: word(3),
            levels: word(4),
            above: number(5),
            sizes: (0..many).map(|k| std::array::from_fn(|i| number(kind(k) + i))).collect(),
            models: (0..many).map(|k| (0..(word(kind(k) + 3) as usize).min(MODELS)).map(|i| long(kind(k) + 4 + i * 2)).collect()).collect(),
            at: 4 + kind(many) * 4,
            bytes,
        };
        let pixels: usize = (0..out.levels).map(|l| ((out.tile[0] * out.sides) >> l) as usize * (out.tile[1] >> l) as usize * many).sum();
        if out.bytes.len() != out.at + pixels * 10 {
            return Err("a file of pictures of the wrong size".into());
        }
        Ok(out)
    }

    /// What `ModelRow::tree` gets on top for each model of the zone. An error if a single one that the pictures were taken of
    /// isn't there, or is there twice: then they are of another cook, and a tree would wear the picture of another.
    pub fn marks(&self, models: &[ModelRow], parts: &[PartShape]) -> Result<Vec<u32>, String> {
        let groups = |m: &ModelRow| parts.iter().skip(m.first_part as usize).take(m.parts as usize).map(|p| (p.sphere, p.error));
        self.marks_of(&models.iter().map(|m| key(m.sphere, groups(m))).collect::<Vec<_>>())
    }

    pub fn marks_of(&self, keys: &[u64]) -> Result<Vec<u32>, String> {
        let mut out = vec![0; keys.len()];
        for (k, list) in self.models.iter().enumerate() {
            for (i, own) in list.iter().enumerate() {
                let mut found = (0..keys.len()).filter(|&m| keys[m] == *own);
                let (Some(m), None) = (found.next(), found.next()) else {
                    return Err(format!("the pictures of {}'s trees are of another file: model {i} of kind {k} isn't there just once", self.zone));
                };
                if out[m] != 0 {
                    return Err(format!("the pictures of {}'s trees have a model in two kinds", self.zone));
                }
                out[m] = if i == 0 { k as u32 + 1 } else { AWAY } << 8;
            }
        }
        Ok(out)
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
        /// Why the zone that is here doesn't wear them.
        pub refused: std::cell::Cell<Option<String>>,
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
            for s in &file.sizes {
                head.extend([s[0].to_bits(), s[1].to_bits(), s[2].to_bits(), 0]);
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
            Ok(Self { pipeline: done.pop().expect_throw("a pipeline").unchecked_into(), own: bound, list: list_of, file, refused: Default::default() })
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

#[cfg(test)]
mod tests {
    use super::*;

    fn a_file(models: Vec<Vec<u64>>) -> File {
        File { zone: "a-wood".into(), tile: [1, 1], sides: 1, levels: 1, above: 0.0, sizes: vec![[1.0; 3]; models.len()], models, bytes: vec![], at: 0 }
    }

    #[test]
    fn pictures_go_by_what_a_model_is_and_never_by_its_number() {
        let f = a_file(vec![vec![11, 12], vec![21, 22, 23]]);
        let [away, first, second] = [AWAY << 8, 1 << 8, 2 << 8];
        assert_eq!(f.marks_of(&[0, 11, 12, 21, 22, 23]).unwrap(), [0, first, away, second, away, away]);
        assert_eq!(f.marks_of(&[23, 5, 22, 21, 6, 12, 11]).unwrap(), [away, 0, away, second, 0, away, first], "another order");
        assert!(f.marks_of(&[0, 11, 12, 21, 22]).is_err(), "one is missing");
        assert!(f.marks_of(&[0, 11, 12, 21, 22, 23, 11]).is_err(), "one is there twice");
        assert!(a_file(vec![vec![11], vec![11]]).marks_of(&[11]).is_err(), "two kinds want one");
    }

    #[test]
    fn a_key_sees_the_groups_but_not_their_pages() {
        let (ball, a, b) = ([0.0, 1.0, 0.0, 2.0], ([1.0; 4], 0.5), ([2.0; 4], 0.1));
        let of = |g: &[([f32; 4], f32)]| key(ball, g.iter().copied());
        assert_eq!(of(&[a, a, b]), of(&[a, b]), "a group of two pages is one group");
        assert_ne!(of(&[a, b]), of(&[a]));
        assert_ne!(of(&[a, b]), of(&[b, a]));
        assert_ne!(of(&[a]), key([0.0, 1.0, 0.0, 2.1], [a].into_iter()));
    }
}
