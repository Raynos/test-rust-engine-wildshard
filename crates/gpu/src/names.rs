//! Names over heads. However many people are there, it is one draw of at most [`ROWS`] small pictures at the end of
//! the world's pass, behind whatever stands in front of them. Each name is painted once, into its row of one texture.

use bytemuck::{Pod, Zeroable};

/// So many at once.
pub const ROWS: usize = 30;
/// Pixels of a row in the texture, and how often it is there at half the size again.
pub const WIDE: u32 = 512;
pub const HIGH: u32 = 64;
pub const LEVELS: u32 = 3;

pub fn code() -> String {
    format!(
        "const NAMES = {ROWS}u;\nconst NAME_WIDE = {WIDE}u;\nconst NAME_HIGH = {HIGH}u;\n{}{}",
        include_str!("wgsl/world.wgsl"),
        include_str!("wgsl/names.wgsl")
    )
}

/// `NameRow` in names.wgsl.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct NameRow {
    /// The middle of its lower edge, as seen from the camera, and how much of it shows.
    pub at: [f32; 4],
    /// Its row, how much of the row's width it takes, and how high it is in pixels.
    pub look: [f32; 4],
}

/// From a painted row, white letters with a black edge on nothing, four bytes a pixel, to the texture's two: the
/// letters, and all of it. Then the same at half the size, and at a quarter.
pub fn levels(painted: &[u8]) -> [Vec<u8>; LEVELS as usize] {
    let whole = painted.as_chunks::<4>().0.iter();
    let mut last: Vec<u8> = whole
        .flat_map(|&[r, _, _, a]| [(u32::from(r) * u32::from(a) / 255) as u8, a])
        .collect();
    let mut wide = WIDE as usize;
    std::array::from_fn(|i| {
        if i > 0 {
            let at = |x: usize, y: usize, k: usize| u32::from(last[(y * wide + x) * 2 + k]);
            let half = |y: usize, x: usize, k: usize| {
                let sum = at(x, y, k) + at(x + 1, y, k) + at(x, y + 1, k) + at(x + 1, y + 1, k);
                ((sum + 2) / 4) as u8
            };
            let high = last.len() / 2 / wide;
            let less = (0..high)
                .step_by(2)
                .flat_map(|y| (0..wide).step_by(2).map(move |x| (y, x)))
                .flat_map(|(y, x)| [half(y, x, 0), half(y, x, 1)])
                .collect();
            last = less;
            wide /= 2;
        }
        last.clone()
    })
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use card::{NamesPainter, Tools};

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod card {
    use super::*;
    use crate::device::Gpu;
    use crate::gently::Order;
    use crate::hero::{FRAGMENT, Maker, VERTEX, one_by_one, whole};
    use crate::js::{FrameQueue, list, message, obj};
    use crate::pipelines::{blend_add, depth_state};
    use crate::pools::{COPY_DST, Pools, UNIFORM, buffer};
    use js_sys::{Array, Object, Uint8Array};
    use wasm_bindgen::prelude::*;
    use web_sys::{GpuBindGroup, GpuBuffer, GpuRenderPassEncoder, GpuRenderPipeline, GpuTexture};

    const TEXTURE_COPY_DST: u32 = 0x2;
    const SAMPLED: u32 = 0x4;

    pub struct NamesPainter {
        pipeline: GpuRenderPipeline,
        groups: [GpuBindGroup; 2],
        rows: GpuBuffer,
        picture: GpuTexture,
        many: u32,
    }
    impl Drop for NamesPainter {
        fn drop(&mut self) {
            self.rows.destroy();
            self.picture.destroy();
        }
    }

    /// What it needs of the renderer, so that nothing of that is borrowed while it waits.
    pub struct Tools {
        make: Maker,
        frame: GpuBuffer,
        rows: GpuBuffer,
    }
    impl Tools {
        pub fn new(gpu: &Gpu, pools: &Pools) -> Result<Self, String> {
            let bytes = (ROWS * size_of::<NameRow>()) as u64;
            Ok(Self {
                make: Maker::new(gpu),
                frame: pools.frame.clone(),
                rows: buffer(gpu, "names", bytes, UNIFORM | COPY_DST)?,
            })
        }
    }

    impl NamesPainter {
        /// Compiles its pipeline. It takes some frames, and holds none of them up.
        pub async fn new(tools: Tools) -> Result<Self, String> {
            let (t, plain) = (&tools.make, Object::new);
            let d = obj(&[
                ("label", "names".into()),
                (
                    "size",
                    Array::of2(&WIDE.into(), &(HIGH * ROWS as u32).into()).into(),
                ),
                ("format", "rg8unorm".into()),
                ("mipLevelCount", LEVELS.into()),
                ("usage", (TEXTURE_COPY_DST | SAMPLED).into()),
            ]);
            let picture = t
                .device
                .create_texture(d.unchecked_ref())
                .map_err(|e| message(&e))?;
            let seen = picture.create_view().map_err(|e| message(&e))?;
            let smooth = t.sampler(&[("mipmapFilter", "linear".into())]);
            let world = t.layout(&[(VERTEX, "buffer", plain())])?;
            let own = t.layout(&[
                (VERTEX, "buffer", plain()),
                (FRAGMENT, "texture", plain()),
                (FRAGMENT, "sampler", plain()),
            ])?;
            let groups = [
                t.bind(&world, &[whole(&tools.frame)]),
                t.bind(&own, &[whole(&tools.rows), seen.into(), smooth]),
            ];
            // Over what is behind it, which keeps its own look.
            let blend = obj(&[
                ("color", blend_add("one", "one-minus-src-alpha").into()),
                ("alpha", blend_add("zero", "one").into()),
            ]);
            let target = obj(&[("format", t.light.into()), ("blend", blend.into())]);
            let order = Order::new("names", || {
                let m = t.module(&code());
                let f = obj(&[
                    ("module", (&m).into()),
                    ("entryPoint", "fs_name".into()),
                    ("targets", list(&[&target])),
                ]);
                let d = obj(&[
                    ("layout", t.layouts(&[&world, &own])),
                    (
                        "vertex",
                        obj(&[("module", (&m).into()), ("entryPoint", "vs_name".into())]).into(),
                    ),
                    ("fragment", f.into()),
                    (
                        "primitive",
                        obj(&[("topology", "triangle-strip".into())]).into(),
                    ),
                    ("depthStencil", depth_state(false, "greater").into()),
                    ("multisample", obj(&[("count", t.samples.into())]).into()),
                ]);
                t.start(&d, m)
            });
            let mut done = one_by_one(vec![order]).await?;
            Ok(Self {
                pipeline: done.pop().expect_throw("a pipeline").unchecked_into(),
                groups,
                rows: tools.rows.clone(),
                picture,
                many: 0,
            })
        }

        /// Puts a name into its row, once.
        pub fn paint(&self, gpu: &Gpu, row: u32, painted: &[u8]) {
            let queue = gpu.queue.unchecked_ref::<FrameQueue>();
            for (level, bytes) in (0u32..).zip(levels(painted)) {
                let [wide, high] = [WIDE >> level, HIGH >> level];
                let to = obj(&[
                    ("texture", (&self.picture).into()),
                    ("mipLevel", level.into()),
                    ("origin", Array::of2(&0.into(), &(row * high).into()).into()),
                ]);
                let lies = obj(&[("bytesPerRow", (wide * 2).into())]);
                let size: Object = Array::of2(&wide.into(), &high.into()).unchecked_into();
                let _ = queue.write_texture(&to, &Uint8Array::from(&bytes[..]), &lies, &size);
            }
        }

        /// All that are there in the next frame, the furthest first.
        pub fn put(&mut self, pools: &Pools, rows: &[NameRow]) {
            self.many = rows.len().min(ROWS) as u32;
            if self.many > 0 {
                pools.write(&self.rows, 0, &rows[..self.many as usize]);
            }
        }

        /// Last in the world's pass: it leaves other groups there.
        pub fn draw(&self, main: &GpuRenderPassEncoder) {
            if self.many == 0 {
                return;
            }
            main.set_pipeline(&self.pipeline);
            for (i, group) in (0u32..).zip(&self.groups) {
                main.set_bind_group(i, Some(group));
            }
            main.draw_with_instance_count(4, self.many);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_painted_row_gets_smaller_without_getting_darker() {
        let mut painted = vec![0; (WIDE * HIGH * 4) as usize];
        // A white square on a black one that is half there.
        for y in 16..48 {
            for x in 100..200 {
                let white = (120..160).contains(&x);
                let at = (y * WIDE as usize + x) * 4;
                let v = if white { 255 } else { 0 };
                painted[at..at + 4].copy_from_slice(&[v, v, v, if white { 255 } else { 128 }]);
            }
        }
        let all = levels(&painted);
        for (i, l) in all.iter().enumerate() {
            let [wide, high] = [WIDE as usize >> i, HIGH as usize >> i];
            assert_eq!(l.len(), wide * high * 2);
            let at = |x: usize, y: usize| &l[(((y >> i) * wide) + (x >> i)) * 2..][..2];
            assert_eq!(at(140, 32), [255, 255]);
            assert_eq!(at(110, 32), [0, 128]);
            assert_eq!(at(300, 32), [0, 0]);
        }
    }
}
